import type { Motion } from 'shared/motion';
import type { Phone } from 'shared/socket';
import type { SportId } from 'shared/sports';
import './dev.css';
import { keep, kept } from './keep';
import { standIn, type phones } from './phone';
import type { Session } from './session';
import type { Scene, Tools } from './sport';

// Development tools, left out of the build that players get. They are off until the page is
// opened with ?dev or ` is pressed, so that the page otherwise works as it does for players.

const names = ['Mika', 'Theo', 'Ana', 'Sam', 'Priya', 'Leo', 'Zoe', 'Kai'];
const common = [
  ['N', 'add a player with no phone'],
  ['Shift N', 'take one away'],
  ['T', 'swing for whoever is up'],
] as const;

export function dev(
  game: Session,
  link: ReturnType<typeof phones>,
  sport: SportId,
  // The stand-ins have changed.
  changed: () => void,
) {
  let on = kept('dev') === true,
    count = (kept('stand-ins') as number | null) ?? 0,
    tools: Tools | undefined,
    measured = '';
  if (new URLSearchParams(location.search).has('dev')) keep('dev', (on = true));

  const panel = document.createElement('aside'),
    list = document.createElement('dl'),
    readings = document.createElement('output');
  panel.id = 'dev';
  panel.append('Dev · ` to hide', list, readings);
  document.body.append(panel);
  function paint() {
    panel.hidden = !on;
    list.replaceChildren(
      ...[...common, ...(tools?.keys ?? [])].flatMap(([key, does]) => {
        const name = document.createElement('dt'),
          what = document.createElement('dd');
        name.textContent = key;
        what.textContent = does;
        return [name, what];
      }),
    );
  }
  function read() {
    readings.textContent = [link.quality(), measured].filter(Boolean).join('\n');
  }
  setInterval(read, 500);
  paint();

  const people = (): Phone[] =>
    on
      ? names.slice(0, count).map((name, i) => ({
          slot: standIn + i,
          id: `stand-in ${i}`,
          name,
          connected: true,
        }))
      : [];
  function setCount(to: number) {
    const before = people();
    count = Math.min(names.length, Math.max(0, to));
    keep('stand-ins', count);
    for (const { id } of before.slice(count)) game.left(id);
    changed();
  }
  function swing() {
    if (!tools) return;
    if (!game.group().leader) setCount(1);
    if (game.stage() === 'lobby') game.open(sport);
    tools.swing((frame) => {
      // A swing ends on the phone it began on, whoever's turn it is by then.
      const slot = frame ? (game.who()?.slot ?? swinging) : swinging;
      if (slot === undefined) return;
      if (swinging !== undefined && swinging !== slot) link.test(swinging);
      swinging = frame && slot;
      link.test(slot, frame);
    });
  }
  let swinging: number | undefined;

  window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
    if (metaKey || ctrlKey) return;
    if (key === '`') {
      keep('dev', (on = !on));
      paint();
      if (count) {
        if (!on) for (let i = 0; i < count; i++) game.left(`stand-in ${i}`);
        changed();
      }
      return;
    }
    if (!on) return;
    if (tools?.press(key, repeat)) {
      paint();
      return;
    }
    if (repeat) return;
    if (key === 'n') setCount(count + 1);
    if (key === 'N') setCount(count - 1);
    if (key === 't') swing();
  });

  return {
    // Players without a phone, as the server would list them.
    standIns: people,
    // Returns whether this was one of them.
    remove(id: string) {
      if (!people().some((each) => each.id === id)) return false;
      setCount(count - 1);
      return true;
    },
    async ready(place: Scene) {
      tools = await place.tools?.();
      paint();
    },
    motion(motion: Motion) {
      tools?.motion(motion);
    },
    lined() {
      tools?.lined();
    },
    note(text: string) {
      measured = text;
      read();
    },
  };
}
