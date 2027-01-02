// A path straight from a phone to the game, usually over their own Wi-Fi, so that motion need
// not go by way of the server. They find each other with `signal` messages. It may never open,
// as on Wi-Fi that keeps devices apart, so motion always goes by the server as well, and the
// game takes whichever copy comes first.
export type Signal = { offer: string } | { answer: string } | { candidate: RTCIceCandidateInit };

// Late motion is worse than lost motion, so never send any again.
const channel = { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 };
// Milliseconds before a phone tries again, longer each time.
const again = [1000, 10_000, 60_000];
// Milliseconds for it to open. Most take two to four seconds, and a browser takes far longer
// to give up.
const patience = 8000;
// Most bytes to leave waiting. More is a stalled network.
const backlog = 500;

// One side of a path. What the other side says has to be taken in order.
function side(signal: (message: Signal) => void, ended: () => void) {
  // No outside server helps them find each other, so nobody else learns of them.
  const peer = new RTCPeerConnection(),
    motion = peer.createDataChannel('motion', channel);
  let turn = Promise.resolve();
  motion.binaryType = 'arraybuffer';
  peer.addEventListener('icecandidate', ({ candidate }) => {
    if (candidate?.candidate) signal({ candidate: candidate.toJSON() });
  });
  peer.addEventListener('connectionstatechange', () => {
    if (peer.connectionState === 'failed') ended();
  });
  return {
    peer,
    motion,
    // Do this next. It may fail if the other side has started over meanwhile.
    next(task: () => Promise<void>) {
      turn = turn.then(task).catch(console.warn);
    },
    close() {
      peer.close();
    },
  };
}

// The phone's side, which starts it. Call `open` whenever the game appears.
export function caller(signal: (message: Signal) => void) {
  let path: ReturnType<typeof side> | undefined,
    tries = 0,
    timer = 0;
  function close() {
    clearTimeout(timer);
    path?.close();
    path = undefined;
  }
  function start() {
    close();
    if (!('RTCPeerConnection' in globalThis)) return;
    const mine = (path = side(signal, ended));
    function ended() {
      if (path !== mine) return;
      close();
      if (tries < again.length) timer = window.setTimeout(start, again[tries++]);
    }
    timer = window.setTimeout(ended, patience);
    mine.motion.addEventListener('open', () => {
      if (path !== mine) return;
      clearTimeout(timer);
      tries = 0;
    });
    mine.next(async () => {
      await mine.peer.setLocalDescription();
      signal({ offer: mine.peer.localDescription!.sdp });
    });
  }
  return {
    open() {
      tries = 0;
      start();
    },
    hear(message: Signal) {
      const mine = path;
      if (!mine) return;
      mine.next(async () => {
        if ('answer' in message)
          await mine.peer.setRemoteDescription({ type: 'answer', sdp: message.answer });
        else if ('candidate' in message) await mine.peer.addIceCandidate(message.candidate);
      });
    },
    send(frame: ArrayBuffer) {
      const motion = path?.motion;
      if (motion?.readyState === 'open' && motion.bufferedAmount < backlog) motion.send(frame);
    },
    close,
  };
}

// The game's side, for one phone.
export function answerer(signal: (message: Signal) => void, read: (frame: ArrayBuffer) => void) {
  let path: ReturnType<typeof side> | undefined;
  function close() {
    path?.close();
    path = undefined;
  }
  return {
    hear(message: Signal) {
      if ('offer' in message) {
        close();
        path = side(signal, close);
        path.motion.addEventListener('message', ({ data }: MessageEvent<ArrayBuffer>) => {
          read(data);
        });
      }
      const mine = path;
      if (!mine) return;
      mine.next(async () => {
        if ('offer' in message) {
          await mine.peer.setRemoteDescription({ type: 'offer', sdp: message.offer });
          await mine.peer.setLocalDescription();
          signal({ answer: mine.peer.localDescription!.sdp });
        } else if ('candidate' in message) await mine.peer.addIceCandidate(message.candidate);
      });
    },
    close,
  };
}
