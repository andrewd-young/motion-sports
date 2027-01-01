import type { Motion } from 'shared/motion';

interface Trace {
  events: { at: number; name: string }[];
  motion: number[][];
}

const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

function say(text: string) {
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
function beep(audio: AudioContext) {
  const tone = new OscillatorNode(audio, { frequency: 880 }),
    volume = new GainNode(audio, { gain: 0.2 });
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.15);
}

// Development tool. Talks a player through a list of moves while recording the
// phone and the webcam, then has the dev server save both in recordings/.
// Every time in the trace is in milliseconds from the start of the video.
export function recorder(
  moves: [name: string, times: number][],
  // What to do before each.
  first = 'Get set and hold still.',
) {
  let session: AbortController | undefined;
  let trace: Trace | undefined;
  let start = 0;
  const now = () => Math.round((performance.now() - start) * 10) / 10;

  async function record(stopped: AbortSignal) {
    const label = document.createElement('output'),
      preview = document.createElement('video'),
      panel = document.createElement('div');
    panel.id = 'recorder';
    panel.append(preview, label);
    document.body.append(panel);
    const show = (text: string) => {
      label.textContent = text;
      say(text);
    };
    const audio = new AudioContext();
    let camera: MediaStream | undefined;
    try {
      label.textContent = 'Allow the camera to begin';
      camera = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720, frameRate: { ideal: 60 } },
      });
      stopped.throwIfAborted();
      preview.srcObject = camera;
      preview.muted = true;
      await preview.play();

      const video = new MediaRecorder(camera, { videoBitsPerSecond: 8_000_000 });
      const pieces: Blob[] = [];
      video.addEventListener('dataavailable', ({ data }) => pieces.push(data));
      const started = new Promise((resolve) => video.addEventListener('start', resolve));
      const ended = new Promise((resolve) => video.addEventListener('stop', resolve));
      video.start();
      await started;
      start = performance.now();
      const events: Trace['events'] = [],
        motion: Trace['motion'] = [];
      trace = { events, motion };

      const cancelled = new Promise((resolve) => stopped.addEventListener('abort', resolve));
      const pause = (seconds: number) => Promise.race([wait(seconds), cancelled]);
      show('Step back until your whole swing is in the picture, then stand ready to hit.');
      await pause(15);
      for (const [name, times] of moves)
        for (let i = 1; i <= times && !stopped.aborted; i++) {
          show(`${name}, ${i} of ${times}. ${first}`);
          events.push({ at: now(), name: `ready: ${name}` });
          await pause(4.5);
          if (stopped.aborted) break;
          label.textContent = `${name}: go`;
          events.push({ at: now(), name: `go: ${name}` });
          beep(audio);
          await pause(4.5);
        }
      trace = undefined;
      video.stop();
      await ended;

      label.textContent = 'Saving…';
      const name = new Date().toISOString().slice(0, 19).replace(/\D/g, '-');
      const type = video.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const files: [string, BodyInit][] = [
        [`${name}.${type}`, new Blob(pieces)],
        [
          `${name}.json`,
          JSON.stringify({
            columns: 'at, phone time, rotation rate xyz, acceleration xyz, orientation xyzw',
            events,
            motion,
          }),
        ],
      ];
      for (const [file, body] of files) {
        const response = await fetch(`/recordings/${file}`, { method: 'PUT', body });
        if (!response.ok) throw new Error(`could not save ${file}`);
      }
      show(`Saved ${motion.length} readings. Thank you.`);
    } catch (error) {
      show(`Recording failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      trace = undefined;
      camera?.getTracks().forEach((track) => {
        track.stop();
      });
      await wait(5);
      await audio.close();
      panel.remove();
      session = undefined;
    }
  }

  return {
    // Begin a session, or end the current one early and keep what it has.
    toggle() {
      if (session) session.abort();
      else {
        session = new AbortController();
        void record(session.signal);
      }
    },
    motion({ time, rotationRate, acceleration, orientation }: Motion) {
      trace?.motion.push([now(), time, ...rotationRate, ...acceleration, ...orientation]);
    },
    calibrated() {
      trace?.events.push({ at: now(), name: 'calibrate' });
    },
  };
}
