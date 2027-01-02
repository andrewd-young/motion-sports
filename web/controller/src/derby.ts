import type { Action, BatState, State } from 'shared/derby/messages';
import { baseball } from 'shared/mascots';
import type { Room, Screens } from './room';

const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const write = (selector: string, text: string) => {
  const element = find(selector);
  if (element.textContent !== text) element.textContent = text;
};

// Baseball's screens. The player looks at the big screen to bat, so these say little.
export function derby(
  send: (action: Action) => void,
  changed: () => void,
  { group, mine, alone }: Room,
): Screens {
  let bat: BatState | undefined,
    // Whether the last pitch is still to be read.
    landed = false,
    // Whether they are being shown how to hold the phone, and whether they have been.
    holding = false,
    held = false;
  find('#bat .mascot').innerHTML = baseball;

  // Show how to hold the phone once, before the first pitch.
  function ready() {
    landed = false;
    holding = !held;
    if (held) send({ do: 'pitch' });
    changed();
  }
  find('#held').addEventListener('click', () => {
    held = true;
    ready();
  });
  find('#up').addEventListener('click', ready);
  find('#again-up').addEventListener('click', () => {
    if (alone()) ready();
    else {
      landed = false;
      changed();
    }
  });

  return {
    state(state: unknown) {
      // Nothing from one game is still to be read in the next.
      if (group()?.stage !== 'play') landed = holding = false;
      const next = (state as State).bat;
      if (!next) return;
      if (next.phase === 'result' && bat?.phase !== 'result') landed = !!next.call;
      else if (next.phase !== 'result' && next.phase !== 'ready') landed = holding = false;
      // A game that starts over has nothing left to read from the last.
      if (!next.call) landed = false;
      bat = next;
    },
    turn() {
      landed = holding = false;
      // What was said about the last turn is old.
      bat = undefined;
    },
    forget() {
      bat = undefined;
      landed = holding = false;
    },
    screen() {
      if (group()?.stage !== 'play') return;
      if (!mine()) return landed ? 'hit' : undefined;
      if (!bat) return;
      if (landed) return 'hit';
      if (bat.phase === 'result') return 'watch';
      if (bat.phase !== 'ready') return 'bat';
      return holding ? 'hold' : alone() ? 'bat' : 'turn';
    },
    call: () => (bat ? `Pitch ${bat.pitch} · ${bat.kind}` : ''),
    ready,
    paint(screen) {
      if (!bat) return;
      const { phase, pitch, kind, goal, released, call } = bat;
      if (screen === 'bat') {
        const [title, more] =
          phase === 'ready'
            ? [`Pitch ${pitch}`, `${kind} · ${goal}`]
            : phase === 'align'
              ? ['Hold still', 'Phone level, over the plate']
              : phase === 'pitch' && !released
                ? ['Bat back', 'Then watch the big screen']
                : phase === 'pitch'
                  ? ['Swing!', '']
                  : ['Look up!', ''];
        write('#bat h1', title);
        write('#bat p', more);
        find('#bat .stack').hidden = phase !== 'ready';
      }
      if (screen !== 'hit' || !call) return;
      const { title, detail, points, timing, height } = call;
      write('#hit h1', title);
      write('#hit p', [detail, points ? `+${points}` : ''].filter(Boolean).join(' · '));
      find('#measured').hidden = !timing;
      if (timing) {
        write('#timing-word', timing.word);
        find('#timing i').style.left = `${100 * timing.from}%`;
        find('#timing i').style.width = `${100 * (timing.to - timing.from)}%`;
        find('#timing b').style.left = `${100 * timing.at}%`;
      }
      find('#measured .height').hidden = !height;
      write('#measured .height span + span', height ?? '');
      // Alone, the next pitch is theirs too, so it can start from here.
      const solo = alone(),
        next = solo && phase === 'ready';
      write('#hit .next', next ? `Pitch ${pitch} · ${kind} · ${goal}` : '');
      write('#again-up', solo ? 'I’m ready' : 'Next');
      find('#again-up').hidden = solo && !next;
    },
  };
}
