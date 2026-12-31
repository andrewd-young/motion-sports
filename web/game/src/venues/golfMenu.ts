import { keep, take } from '../keep';
import type { RoundTotal } from 'shared/golf/messages';
import { distance, roundScore } from 'shared/golf/words';
import { mapHeight, mapWidth, type HoleCard } from './golfCard';
import { holes } from './holes';

const ids = Object.keys(holes);
// Milliseconds to rest on a hole before its scenery loads, so that others can be passed by.
const settle = 700;
// Where the card on show is kept while the page loads again.
const kept = 'card';

function draw(name: string, attributes: Record<string, string | number>) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, `${value}`);
  return element;
}

// The tee and the flag, over the picture.
function drawMarks({ tee: [x, y], pin: [pinX, pinY] }: HoleCard) {
  return [
    draw('rect', { x: x - 4, y: y - 5, width: 8, height: 10, rx: 2 }),
    draw('path', { d: `M${pinX} ${pinY}v-18`, class: 'pole' }),
    draw('path', { d: `M${pinX} ${pinY - 18}l11 4l-11 4Z`, class: 'flag' }),
  ];
}

function slope(climb: number) {
  if (Math.abs(climb) < 1) return 'Level';
  return `${distance(Math.abs(climb), true)} ${climb > 0 ? 'up' : 'down'}`;
}

// The panel for choosing a hole, with its map. It starts at this hole, and opens another
// once the player rests on it. Playing one opens it to be
// played, if it is not open already. Any score so far shows below.
export function golfMenu(
  playing: string,
  open: (id: string, going: boolean) => void,
  play: () => void,
  total?: RoundTotal,
) {
  const panel = document.querySelector<HTMLElement>('#holes')!,
    find = <E extends Element = HTMLElement>(selector: string) => panel.querySelector<E>(selector)!;
  const map = find('.map'),
    picture = find('.map image'),
    marks = find('.map g'),
    all = find('nav');
  find('.round').textContent = total ? roundScore(total).join(' · ') : '';
  map.setAttribute('viewBox', `0 0 ${mapWidth} ${mapHeight}`);

  // Those that could not be drawn are here without a card.
  const cards = new Map<string, HoleCard | undefined>();
  let chosen = playing,
    timer = 0,
    // Whether it should show, and whether it has anything to.
    wanted = true,
    filled = false,
    // Once a hole is opening, no other may take its place.
    leaving = false;

  function paint() {
    ids.forEach((id, i) => {
      if (id === chosen) all.children[i].setAttribute('aria-current', 'true');
      else all.children[i].removeAttribute('aria-current');
    });
    const number = ids.indexOf(chosen),
      card = cards.get(chosen);
    find('h2 span').textContent = number ? `Hole ${number}` : 'Practice';
    // Until the card is ready, the last one stays, faded.
    panel.classList.toggle('waiting', !card);
    // Without a card to come, the buttons are still of use.
    filled ||= cards.has(chosen);
    panel.hidden = !wanted || !filled;
    if (!card) return;
    find('.name').textContent = card.name;
    find('.facts').textContent =
      `Par ${card.par} · ${distance(card.length)} · ${slope(card.climb)}`;
    map.setAttribute('aria-label', `Map of ${card.name}`);
    picture.setAttribute('href', card.picture);
    marks.replaceChildren(...drawMarks(card));
  }
  function choose(id: string) {
    if (id === chosen) return;
    chosen = id;
    clearTimeout(timer);
    paint();
    drawNext();
    rest();
  }
  // Open the hole chosen in a moment, once its card is ready to show meanwhile, if it can be drawn.
  function rest() {
    const id = chosen;
    clearTimeout(timer);
    if (leaving || !cards.has(id) || id === playing) return;
    timer = window.setTimeout(() => {
      openWith(id, false);
    }, settle);
  }
  // Its card goes along, to show while the hole loads.
  function openWith(id: string, going: boolean) {
    leaving = true;
    const card = cards.get(id);
    if (card) keep(kept, { id, card });
    open(id, going);
  }
  const step = (by: 1 | -1) => {
    choose(ids[(ids.indexOf(chosen) + by + ids.length) % ids.length]);
  };

  ids.forEach((id, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = i ? `${i}` : 'P';
    button.setAttribute('aria-label', i ? `Hole ${i}` : 'Practice');
    button.addEventListener('click', () => {
      choose(id);
    });
    all.append(button);
  });
  const [previous, next] = panel.querySelectorAll('h2 button');
  previous.addEventListener('click', () => {
    step(-1);
  });
  next.addEventListener('click', () => {
    step(1);
  });

  find('.play').addEventListener('click', () => {
    clearTimeout(timer);
    if (chosen === playing) play();
    else openWith(chosen, true);
  });

  const last = take(kept) as { id: string; card: HoleCard } | null;
  if (last?.id === playing) {
    cards.set(last.id, last.card);
    panel.classList.add('carried');
  }

  const worker = new Worker(new URL('./golfCards.worker.ts', import.meta.url), { type: 'module' });
  let drawing = false,
    others = false;
  // Draw the card of the hole chosen, then the others, nearest first.
  function drawNext() {
    if (drawing) return;
    const at = ids.indexOf(chosen),
      away = (id: string) => {
        const steps = Math.abs(ids.indexOf(id) - at);
        return Math.min(steps, ids.length - steps);
      };
    const [id] = ids
      .filter((id) => !cards.has(id) && (others || id === chosen))
      .sort((a, b) => away(a) - away(b)) as (string | undefined)[];
    if (!id) return;
    drawing = true;
    worker.postMessage(id);
  }
  worker.addEventListener(
    'message',
    ({ data: { id, card } }: MessageEvent<{ id: string; card?: HoleCard }>) => {
      drawing = false;
      cards.set(id, card);
      if (id === chosen) {
        paint();
        rest();
      }
      drawNext();
    },
  );
  // Without the worker there are no cards, but the holes still open.
  worker.addEventListener('error', () => {
    for (const id of ids) if (!cards.has(id)) cards.set(id, undefined);
    paint();
    rest();
  });
  drawNext();
  paint();

  return {
    // Look at the next hole, or the one before.
    step,
    open: openWith,
    // Whether another hole is chosen and about to open.
    choosing: () => chosen !== playing,
    // Call as often as every frame.
    show(on: boolean) {
      // The scenery is up, so there is time for the others.
      if (on && !others) {
        others = true;
        drawNext();
      }
      if (on === wanted) return;
      wanted = on;
      paint();
      // Playing this hole after all.
      if (!on) choose(playing);
    },
  };
}
