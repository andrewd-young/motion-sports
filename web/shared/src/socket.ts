// The JSON messages described in crates/protocol/src/lib.rs.
export type Message =
  | { type: 'peers'; count: number }
  | { type: 'action'; action: unknown }
  | { type: 'state'; state: unknown }
  | { type: 'ping'; time: number }
  | { type: 'pong'; time: number };

interface Handlers {
  message: (message: Message) => void;
  motion?: (frame: ArrayBuffer) => void;
  closed: () => void;
}

// Open this site's socket and reopen it whenever it drops.
export function connect({ message, motion, closed }: Handlers) {
  let socket: WebSocket;
  function open() {
    const url = new URL('/api/socket', location.href);
    url.protocol = url.protocol.replace('http', 'ws');
    socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    socket.addEventListener('message', ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data !== 'string') {
        motion?.(data);
        return;
      }
      const received = JSON.parse(data) as Message;
      if (received.type === 'ping') send({ type: 'pong', time: received.time });
      else message(received);
    });
    socket.addEventListener('close', () => {
      closed();
      setTimeout(open, 1000);
    });
  }
  function send(message: Message) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }
  open();
  return {
    send,
    // Skip a frame rather than queue it behind a stalled network.
    sendMotion(frame: ArrayBuffer) {
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 500) socket.send(frame);
    },
  };
}
