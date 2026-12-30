import { golfDial, pace, speedBar } from 'shared/golf/dial';
import { golfMap } from 'shared/golf/map';
import { fullBackswing, type HoleMap, type Practice, type ShotState } from 'shared/golf/messages';
import {
  about,
  clubName,
  curveName,
  isPenalty,
  metres,
  missedBy,
  practiceKey,
  scoreName,
  slopeName,
  swingName,
} from 'shared/golf/words';
import { green, rollingPull } from './golfFlight';

const find = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const write = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

export interface Live {
  // Degrees the club is back from the ball.
  back: number;
  // Whether the player has yet to hold still, and the share of that already done.
  waiting: boolean;
  settled: number;
  connected: boolean;
}

const endings: Record<string, string> = {
  Green: 'On the green',
  Fairway: 'On the fairway',
  Rough: 'In the rough',
  Sand: 'In the sand',
};

// What a practice got wrong. Going back further than a full swing changes nothing, and
// only the speed of a putt matters.
function advice(practice: Practice, putting: boolean) {
  const word = pace(practice),
    speed = word === 'good' ? 'good speed' : `too ${word}`;
  if (putting) return speed[0].toUpperCase() + speed.slice(1);
  const off = Math.min(practice.backswing, fullBackswing) - practice.needed.backswing;
  if (Math.abs(off) <= 15)
    return word === 'good' ? 'Good backswing and speed' : `Good backswing, ${speed}`;
  return `${off < 0 ? 'Short' : 'Long'} backswing, ${speed}`;
}

// Everything golf draws over the scene, from the markup in index.html.
export function golfHud() {
  const wind = find('#wind'),
    card = find('#card'),
    main = find('#main'),
    [number, toPin] = main.children as unknown as [HTMLElement, HTMLElement],
    firmness = find('#firmness'),
    mapBox = find<SVGSVGElement>('#map'),
    gauge = find('#gauge'),
    dialBox = find<SVGSVGElement>('#dial'),
    speed = find('#speed'),
    still = find('#still'),
    ring = find('#still circle + circle'),
    waiting = find('#waiting'),
    banner = find('#banner'),
    scorecard = find('#scorecard'),
    lost = find('#lost');
  const map = golfMap(mapBox, true),
    dial = golfDial(dialBox),
    setSpeed = speedBar(speed.querySelector('svg')!);

  let hole: HoleMap | undefined,
    state: ShotState | undefined,
    route: string | undefined,
    // The stroke being played, and where from. Both change before the ball stops.
    stroke = 1,
    from: ShotState['ball'] = [0, 0],
    // The practice on show, and the last one seen, which is not shown again.
    result: Practice | undefined,
    seen: string | undefined,
    // When the result came, and whether the club has come back to the ball since.
    since = 0,
    returned = false,
    hadPhone = false,
    connected: boolean | undefined,
    progress = -1;

  function fill(heading: string, big: string, pin: boolean, middle: string, small: string) {
    write(find('#stroke'), heading);
    main.hidden = !big;
    write(number, big);
    toPin.hidden = !pin;
    write(find('#club'), middle);
    write(find('#detail'), small);
  }

  function ready(now: ShotState, heading: string) {
    const club = clubName(now),
      guide = about(now.meant),
      lost = Math.round(100 * (1 - now.share));
    if (now.mode === 'practice') heading = 'Practice';
    if (result)
      fill(heading, metres(result.distance), false, missedBy(result), advice(result, now.putting));
    else if (now.putting)
      fill(
        heading,
        metres(now.toPin),
        true,
        club,
        now.slope ? slopeName(now.slope, now.toPin) : '',
      );
    else if (now.mode === 'choose')
      fill(
        heading,
        metres(now.toPin),
        true,
        lost ? `${club} · ${now.lie} −${lost}%` : club,
        `${swingName(now.size)} · ${guide}`,
      );
    else
      fill(
        heading,
        swingName(now.size),
        false,
        club,
        now.mode === 'swing' && now.practice
          ? `Practice went ${metres(now.practice.distance)}`
          : guide.replace('~', 'About '),
      );
  }

  // Fill the map with the way from the ball to the pin, or as far as the club goes.
  function frameMap({ ball: [x, z], target, distances }: ShotState) {
    if (!hole) return;
    const [pinX, pinZ] = hole.pin,
      reach = (distances.at(-1) ?? 0) / (Math.hypot(target[0] - x, target[1] - z) || 1);
    const xs = [x, pinX, x + reach * (target[0] - x)],
      zs = [z, pinZ, z + reach * (target[1] - z)];
    const left = Math.min(...xs),
      right = Math.max(...xs),
      far = Math.min(...zs),
      near = Math.max(...zs);
    // Room at the sides for the names of the swings. The map is about half as wide as tall.
    const height = Math.max(40, 1.25 * (near - far), 2.6 * (right - left)),
      width = height / 2;
    map.view({
      left: (left + right - width) / 2,
      right: (left + right + width) / 2,
      far: (far + near - height) / 2,
      near: (far + near + height) / 2,
    });
  }

  function paint() {
    if (!state) return;
    const now = state,
      { phase, mode, putting, last } = now,
      playing = phase === 'ready',
      moving = phase === 'moving',
      swinging = playing && mode !== 'choose',
      heading = `Par ${now.par} · Stroke ${stroke}`;
    if (playing) ready(now, heading);
    else if (moving) {
      const gone = Math.hypot(now.ball[0] - from[0], now.ball[1] - from[1]);
      const club = clubName(now);
      // The distance counts up if the game reports the ball on its way.
      if (gone > 0.05) fill(heading, metres(gone), false, `${metres(now.toPin)} to pin`, club);
      else fill(heading, '', false, club, putting ? '' : swingName(now.size));
    } else if (last)
      fill(
        heading,
        metres(last.toPin),
        true,
        endings[last.ended] ?? last.ended,
        isPenalty(last.ended) ? '+1 stroke' : last.putt ? '' : curveName(last.curve),
      );
    write(find('#route'), playing && mode === 'choose' && route ? `${route} · ← → to change` : '');
    card.hidden = phase === 'holed' || (phase === 'stopped' && !last);

    firmness.hidden = !(playing && putting && !result);
    if (!firmness.hidden) {
      // Speed grows with the square root of how far a putt rolls. Climbing takes as much
      // again as rolling this much further.
      const length = now.meant + ((now.slope?.climb ?? 0) * rollingPull) / green.drag,
        x = 16 + 118 * Math.min(1, Math.sqrt(Math.max(0, length) / 36));
      find('#firmness path + path').setAttribute('d', `M${x - 12} 9H${x + 12}`);
    }

    const overview = !putting && (playing || moving);
    wind.hidden = !overview || swinging || now.wind.speed < 0.5;
    write(wind.querySelector('span')!, `${Math.round(now.wind.speed)} m/s`);
    wind.querySelector('svg')!.style.rotate = `${now.wind.toward}rad`;
    mapBox.toggleAttribute('hidden', !overview);
    map.shot(now);

    dialBox.toggleAttribute('hidden', putting);
    dial.target(now.size);
    speed.hidden = !result;
    if (result) setSpeed(result);
    gauge.hidden = !swinging || (putting && !result);

    const holed = phase === 'holed';
    banner.hidden = scorecard.hidden = !holed;
    if (holed) {
      write(banner, `${scoreName(now.strokes, now.par)}!`);
      write(scorecard.querySelector('h2')!, `${now.hole} · Par ${now.par}`);
      write(scorecard.querySelector('span')!, `${now.strokes}`);
    }
  }

  return {
    // Pressed to play the hole again.
    again: find<HTMLButtonElement>('#again'),
    map(next: HoleMap) {
      hole = next;
      map.hole(hole);
    },
    // Call when the shot changes. Name the route while there is a choice of them.
    show(next: ShotState, way?: string) {
      const key = practiceKey(next.practice),
        practising = next.phase === 'ready' && next.mode === 'practice';
      if (!practising || !key) result = undefined;
      else if (key !== seen && state?.mode === 'practice') {
        result = next.practice;
        since = performance.now();
        returned = false;
      }
      seen = key;
      if (next.phase === 'ready') {
        stroke = next.strokes + 1;
        from = next.ball;
        frameMap(next);
      }
      state = next;
      route = way;
      paint();
    },
    // Call every frame. Touches the page only when what it shows has changed.
    frame(live: Live) {
      if (live.connected !== connected) {
        connected = live.connected;
        hadPhone ||= connected;
        waiting.hidden = connected || hadPhone;
        lost.hidden = connected || !hadPhone;
      }
      const swinging = state?.phase === 'ready' && state.mode !== 'choose';
      const settling = swinging && live.waiting && live.connected;
      if (still.hidden === settling) still.hidden = !settling;
      if (settling) {
        const share = Math.round(100 * Math.min(1, Math.max(0, live.settled)));
        if (share !== progress) {
          progress = share;
          ring.setAttribute('visibility', share ? 'visible' : 'hidden');
          ring.setAttribute('stroke-dasharray', `${share} 999`);
        }
      }
      if (!swinging) {
        map.back(0);
        return;
      }
      if (result) {
        // Let the follow-through finish before taking a turn back as the next swing.
        if (performance.now() - since > 800 && live.back < 10) returned = true;
        if (returned && live.back > 20) {
          result = undefined;
          paint();
        }
      }
      dial.back(result ? result.backswing : live.back);
      map.back(result ? 0 : live.back);
    },
  };
}
