import type { Quaternion } from 'shared/motion';
import { golfDial, paceName, share, speedBar } from 'shared/golf/dial';
import {
  fullBackswing,
  sizes,
  type Action,
  type HoleMap,
  type Mode,
  type Practice,
  type Screen,
  type ShotState,
  type State,
} from 'shared/golf/messages';
import {
  about,
  clubName,
  curveName,
  distance,
  isWood,
  missedBy,
  nextName,
  practiceKey,
  roundScore,
  scoreName,
  swingName,
  toPar,
  turnName,
  windSpeed,
} from 'shared/golf/words';
import { finish } from './aim';
import { liftDetector } from './lift';
import { aimMap } from './map';

const find = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const write = (selector: string, text: string) => {
  const element = find(selector);
  if (element.textContent !== text) element.textContent = text;
};
const press = (selector: string, action: () => void) => {
  find(selector).addEventListener('click', action);
};

// The number on an iron or a wood, or the initials of any other club.
const clubMark = (name: string) =>
  /^\d+/.exec(name)?.[0] ??
  name
    .split(' ')
    .map((word) => word[0]!.toUpperCase())
    .join('');

// How long the player's own choice stands before the game's word is taken for it.
const trust = 1000;
// Milliseconds between turns sent while a button is held. The game smooths over them.
const often = 50;
// Milliseconds to believe that the game is only loading a hole.
const loadsWithin = 30_000;

export type Choice = Partial<Pick<ShotState, 'club' | 'goal' | 'turn'>>;

// Golf's screens. The game keeps the state of play, and these show it and ask for changes.
export function golf(send: (action: Action) => void, changed: () => void) {
  let hole: HoleMap | undefined,
    sent: ShotState | undefined,
    // The player's choices, shown at once while the game catches up.
    choice: Choice = {},
    settle = 0,
    mapping = false,
    practice: Practice | undefined,
    seen: string | undefined,
    // Strokes when the last result was dealt with, and whether one is waiting to be read.
    counted: number | undefined,
    landed = false,
    shown: Screen | undefined,
    // When the game left for another hole, until it is back.
    left = -Infinity;
  const lift = liftDetector(),
    dial = golfDial(find('#dial')),
    setSpeed = speedBar(find('#speed')),
    map = aimMap((to) => {
      choice = {};
      send({ do: 'aim', to });
    });

  function current(): ShotState | undefined {
    if (!sent) return;
    const { club = sent.club, turn = sent.turn } = choice;
    // Another club's distances are not known until the game sends them.
    const distances = club === sent.club ? sent.distances : [];
    return { ...sent, club, turn, distances, target: finish(sent, turn, sent.meant) };
  }
  // Show a choice at once, and send it unless a newer one is about to follow.
  function aim(change: Choice, sending = true) {
    choice = { ...choice, ...change };
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      choice = {};
      changed();
    }, trust);
    if (sending) send({ do: 'aim', ...change });
    changed();
  }
  const mode = (mode: Mode) => {
    send({ do: 'mode', mode });
  };

  const loading = () => performance.now() - left < loadsWithin;
  function name(): Exclude<Screen, 'blocked'> | undefined {
    if (!sent || !hole || loading()) return;
    if (sent.phase === 'holed') return 'finished';
    if (sent.phase === 'moving') return 'grip';
    if (landed) return 'result';
    if (sent.mode !== 'choose') return practice ? 'practised' : 'grip';
    return mapping ? 'aim-map' : 'choose';
  }

  function drawClub(svg: Element, now: ShotState) {
    const name = clubName(now);
    svg.classList.toggle('putting', now.putting);
    svg.classList.toggle('driving', isWood(name));
    for (const mark of svg.querySelectorAll('text')) mark.textContent = clubMark(name);
  }
  const paint: Record<Exclude<Screen, 'blocked'>, (now: ShotState) => void> = {
    choose(now) {
      write('#to-pin', `${distance(now.toPin, now.putting)} to pin`);
      const slopes = find('#slopes');
      slopes.hidden = !now.putting;
      slopes.setAttribute('aria-pressed', `${now.slopes}`);
      write('#slopes', now.slopes ? 'Slopes on' : 'Slopes');
      write('#club-name', clubName(now));
      drawClub(find('#choose .club'), now);
      const longer = find<HTMLButtonElement>('#longer'),
        shorter = find<HTMLButtonElement>('#shorter');
      longer.style.visibility = shorter.style.visibility = now.putting ? 'hidden' : '';
      longer.disabled = now.club <= 0;
      shorter.disabled = now.club >= now.clubs.length - 1;
      find('#reach').hidden = now.putting;
      // Until the game sends another club's distances, leave the last one's.
      const full = now.distances.at(-1);
      if (full) write('#reach', `Full swing ${about(full)}`);
      const turn = turnName(now.turn);
      write('#compass text', turn);
      // The marks are 15° apart, or 5° for a putt, where small turns matter most. Past the
      // last there is no room, so only the words go on.
      const lean = now.putting ? 3 * now.turn : now.turn;
      find('#compass g').style.rotate = `${Math.max(-75, Math.min(75, lean))}deg`;
      find('#left').setAttribute('aria-description', turn);
      find('#right').setAttribute('aria-description', turn);
      find('#straight').style.visibility = now.turn ? '' : 'hidden';
    },
    'aim-map'(now) {
      write('#map-distance', now.putting ? distance(now.meant, true) : about(now.meant));
      write('#map-shot', clubName(now));
      drawClub(find('#aim-map .club'), now);
      find('#wind').hidden = now.wind.speed < 0.5;
      write('#wind span', windSpeed(now.wind.speed));
      find('#wind svg').style.rotate = `${now.wind.toward}rad`;
      map.draw(now);
    },
    grip(now) {
      const moving = now.phase === 'moving',
        practising = now.mode === 'practice';
      find('#grip').classList.toggle('moving', moving);
      write(
        '#grip h1',
        moving ? 'On its way' : now.waiting ? 'Hold still' : practising ? 'Practice' : 'Swing',
      );
      write('#hold-on', now.waiting ? 'Grip it like a club' : 'Hold on tight');
      write(
        '#grip-shot',
        `${clubName(now)} · ${now.putting ? distance(now.meant, true) : about(now.meant)}`,
      );
      write('#switch', practising ? 'Play shot' : 'Practice first');
    },
    practised(now) {
      if (!practice) return;
      write('#practised h1', distance(practice.distance, now.putting));
      write('#practised p', missedBy(practice, now.putting));
      // How far back a putt goes does not matter, only its speed.
      find('#dial').toggleAttribute('hidden', now.putting);
      dial.back(practice.backswing);
      setSpeed(share(practice));
      find('#speed').setAttribute('aria-label', paceName(practice));
    },
    result({ last, putting }) {
      if (!last) return;
      const { toPin, ended, penalty, putt, backswing, curve } = last;
      // The next shot is a putt from the green.
      write('#result h1', distance(toPin, putting));
      const pace = paceName(last);
      write(
        '#ended',
        `to pin${penalty ? ` · ${ended}, +1 stroke` : ''}${pace === 'Good power' ? '' : ` · ${pace}`}`,
      );
      find('#result .sheet').hidden = putt;
      if (putt) return;
      const size = sizes.reduce((best, size) =>
        Math.abs(fullBackswing * size - backswing) < Math.abs(fullBackswing * best - backswing)
          ? size
          : best,
      );
      const back = Math.min(1, backswing / fullBackswing);
      find('#went-back').setAttribute('stroke-dasharray', `${back} 9`);
      const bend = Math.max(-60, Math.min(60, 1.6 * curve));
      find('#flew').setAttribute('d', `M226 104Q226 54 ${226 + bend} 18`);
      find('#face').setAttribute('transform', `rotate(${0.6 * bend} 226 110)`);
      write('#swing-size', swingName(size));
      write('#shape', curveName(curve));
    },
    finished({ strokes, par, round }) {
      write('#finished h1', scoreName(strokes, par));
      write(
        '#finished p',
        `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'} · ${toPar(strokes, par)}`,
      );
      write('#round', round ? roundScore(round).join(' · ') : '');
      write('#next-hole', nextName(round));
    },
  };

  press('#longer', () => {
    aim({ club: current()!.club - 1 });
  });
  press('#shorter', () => {
    aim({ club: current()!.club + 1 });
  });
  press('#straight', () => {
    aim({ turn: 0 });
  });
  const around = (turn: number) => (turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn);
  for (const [button, way] of [
    ['#left', -1],
    ['#right', 1],
  ] as const) {
    let sentAt = 0;
    whileHeld(find(button), {
      // On to the next whole step, which is finer for a putt.
      step() {
        const { turn, putting } = current()!,
          size = putting ? 0.5 : 1;
        aim({ turn: around(way * size * (Math.floor((way * turn) / size + 1e-6) + 1)) });
      },
      // Slowly at first, to stay easy to stop.
      glide(held, seconds) {
        const { turn, putting } = current()!,
          rate = putting ? Math.min(15, 2 + 6 * held) : Math.min(45, 5 + 18 * held),
          now = performance.now(),
          sending = now - sentAt >= often;
        if (sending) sentAt = now;
        aim({ turn: around(turn + way * rate * seconds) }, sending);
      },
    });
  }

  press('#slopes', () => {
    send({ do: 'slopes', on: !sent?.slopes });
  });
  press('#open-map', () => {
    mapping = true;
    map.open(current()!);
    changed();
  });
  press('#map-back', () => {
    mapping = false;
    aim(map.before());
  });
  press('#aim-here', () => {
    mapping = false;
    changed();
  });

  press('#practise', () => {
    mode('practice');
  });
  press('#swing', () => {
    mode('swing');
  });
  press('#switch', () => {
    mode(sent?.mode === 'practice' ? 'swing' : 'practice');
  });
  press('#leave', () => {
    mode('choose');
  });
  press('#practise-again', () => {
    practice = undefined;
    changed();
  });
  press('#for-real', () => {
    mode('swing');
  });
  press('#redo', () => {
    send({ do: 'redo' });
  });
  press('#next', () => {
    landed = false;
    changed();
  });
  press('#next-hole', () => {
    send({ do: 'next' });
  });
  press('#play-again', () => {
    send({ do: 'restart' });
  });

  return {
    hello() {
      send({ do: 'hello' });
    },
    // Tell the game what the phone shows, so that its own words match.
    showing(screen: string) {
      send({ do: 'showing', screen: screen as Screen });
    },
    // Drop what a game said before it left.
    forget() {
      hole = sent = practice = seen = counted = undefined;
      landed = mapping = false;
      choice = {};
    },
    state(state: unknown) {
      const { map: seenHole, shot, loading } = state as State;
      if (loading) left = performance.now();
      if (seenHole) {
        hole = seenHole;
        map.hole(hole);
      }
      if (!shot) return;
      // The page that is leaving may have more to say, but nothing it said is kept.
      if (!sent) left = -Infinity;
      const before = sent;
      sent = shot;
      // Choices made for one shot mean nothing to the next.
      if (before && (before.strokes !== shot.strokes || shot.phase === 'moving')) {
        choice = {};
        mapping = false;
      }
      const key = practiceKey(shot.practice);
      if (shot.mode !== 'practice' || shot.phase !== 'ready' || !key) practice = undefined;
      else if (key !== seen && before?.mode === 'practice') practice = shot.practice;
      seen = key;
      if (shot.phase !== 'moving') {
        // After a page reload, only a ball that has just stopped is news.
        if (shot.strokes > (counted ?? (shot.phase === 'stopped' ? -1 : Infinity)))
          landed = !!shot.last;
        else if (shot.strokes < (counted ?? 0)) landed = false;
        if (shot.phase === 'ready' && shot.mode !== 'choose') landed = false;
        counted = shot.strokes;
      }
    },
    pose(orientation: Quaternion, time: number) {
      if (shown !== 'grip' || sent?.phase !== 'ready') return;
      if (lift.read(orientation, time)) mode('choose');
    },
    // Whether the game has gone only to load another hole.
    loading,
    // The screen to show, or none until the game has sent everything.
    screen: name,
    // Bring that screen up to date once it is on the page.
    paint() {
      const next = name(),
        now = current();
      if (next !== shown) lift.reset();
      shown = next;
      if (next && now) paint[next](now);
    },
  };
}

// Press once for one step, or hold to glide until let go, which ends on a whole step.
function whileHeld(
  button: HTMLElement,
  { step, glide }: { step: () => void; glide: (held: number, seconds: number) => void },
) {
  let timer = 0,
    frame = 0;
  // The button may leave the screen under the finger.
  const shown = () => !!button.offsetParent;
  const stop = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (frame && shown()) step();
    frame = 0;
  };
  button.addEventListener('pointerdown', ({ pointerId, button: which }) => {
    if (which) return;
    button.setPointerCapture(pointerId);
    stop();
    step();
    timer = window.setTimeout(() => {
      const start = performance.now();
      let last = start;
      const again = (now: number) => {
        if (!shown()) {
          stop();
          return;
        }
        // Asked for first, since gliding can change the screen.
        frame = requestAnimationFrame(again);
        glide((now - start) / 1000, Math.min(0.1, Math.max(0, now - last) / 1000));
        last = now;
      };
      frame = requestAnimationFrame(again);
    }, 300);
  });
  button.addEventListener('lostpointercapture', stop);
  // From a keyboard or screen reader. A tap was dealt with above.
  button.addEventListener('click', ({ detail }) => {
    if (!detail) step();
  });
}
