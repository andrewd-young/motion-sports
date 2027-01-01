import { baseball } from 'shared/derby';
import type { DerbyAction, DerbyState } from 'shared/derby';

export function derby(send: (action: DerbyAction) => void) {
  const panel = document.querySelector<HTMLElement>('#derby')!;
  panel.querySelector('h1')!.insertAdjacentHTML('beforebegin', baseball);
  const button = panel.querySelector('button')!;
  button.onclick = () => send({ do: 'pitch' });
  let current: DerbyState | undefined;
  return {
    hello() {
      send({ do: 'hello' });
    },
    // The computer's words do not depend on the phone's screen, and it never leaves for
    // another page mid-game.
    showing() {},
    loading: () => false,
    forget() {
      current = undefined;
    },
    state(value: unknown) {
      current = value as DerbyState;
    },
    screen() {
      return current ? 'derby' : undefined;
    },
    pose() {},
    paint() {
      if (!current) return;
      panel.querySelector('h1')!.textContent = current.title;
      panel.querySelector('p')!.textContent = current.detail;
      button.hidden = !current.button;
      button.textContent = current.button;
    },
  };
}
