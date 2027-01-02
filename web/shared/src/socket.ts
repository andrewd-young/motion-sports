import type { Signal } from './direct';

// The JSON messages described in crates/protocol/src/lib.rs.
export type Refusal = 'code' | 'full' | 'removed' | 'over' | 'wait' | 'old' | 'elsewhere' | 'name';
export interface Phone {
  slot: number;
  id: string;
  name: string;
  connected: boolean;
}
export type Message =
  | { type: 'host'; version: number; code?: string; key?: string }
  | { type: 'hosting'; code: string; key: string }
  | {
      type: 'join';
      version: number;
      code: string;
      id: string;
      name: string;
      slot?: number;
      new?: boolean;
    }
  | { type: 'joined'; slot: number; id: string }
  | { type: 'refused'; reason: Refusal; slot: number | null }
  | { type: 'roster'; phones: Phone[] }
  | { type: 'left'; id: string }
  | { type: 'game'; here: boolean }
  | { type: 'name'; name: string }
  | { type: 'leave' }
  | { type: 'remove'; id: string }
  | { type: 'action'; slot?: number; action: unknown }
  | { type: 'state'; slot?: number; state: unknown }
  | { type: 'signal'; slot?: number; signal: Signal }
  | { type: 'ping'; time: number }
  | { type: 'pong'; slot?: number; time: number };

// As in the protocol. The server turns away a page with another.
export const version = 1;

interface Handlers {
  // What to say first, every time the socket opens.
  greet: () => Message;
  message: (message: Message) => void;
  motion?: (frame: ArrayBuffer) => void;
  closed: () => void;
}

// Open this site's socket and reopen it whenever it drops, until told to stop.
export function connect({ greet, message, motion, closed }: Handlers) {
  let socket: WebSocket,
    stopped = false,
    timer = 0;
  function open() {
    const url = new URL('/api/socket', location.href);
    url.protocol = url.protocol.replace('http', 'ws');
    url.hash = '';
    const opened = (socket = new WebSocket(url));
    socket.binaryType = 'arraybuffer';
    socket.addEventListener('open', () => {
      send(greet());
    });
    socket.addEventListener('message', ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (stopped) return;
      if (typeof data !== 'string') {
        motion?.(data);
        return;
      }
      const received = JSON.parse(data) as Message;
      if (received.type === 'ping') send({ type: 'pong', time: received.time });
      else message(received);
    });
    socket.addEventListener('close', () => {
      if (stopped || socket !== opened) return;
      closed();
      timer = window.setTimeout(open, 1000);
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
    stop() {
      stopped = true;
      clearTimeout(timer);
      socket.close();
    },
  };
}
