import { golfDial, paceName, share, speedBar } from 'shared/golf/dial';
import { golfMap } from 'shared/golf/map';
import { sports } from 'shared/sports';
import { type HoleMap, type Practice, type Screen, type ShotState } from 'shared/golf/messages';
import {
  about,
  clubName,
  curveName,
  distance,
  missedBy,
  nextName,
  practiceKey,
  roundScore,
  scoreName,
  slopeName,
  toPar,
  turnName,
  windSpeed,
} from 'shared/golf/words';
import { badge, nameTag, type Person } from 'shared/party';
import { kept } from '../keep';
import { green, rollingPull } from './golfFlight';
import { holdStill, nextStep } from './golfPrompt';

const find = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const write = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

export interface Live {
  // Degrees the club is back from the ball.
  back: number;
  // How fast the club is turning now, as a share of what the putt needs.
  pace: number;
  // Whether the player has yet to hold still, and the share of that already done.
  waiting: boolean;
  settled: number;
  connected: boolean;
  // Whether nobody is playing just now, as while the camera shows off the hole.
  resting: boolean;
  // What the phone last said it shows.
  screen?: Screen;
}

const endings: Record<string, string> = {
  Green: 'On the green',
  Fairway: 'On the fairway',
  Rough: 'In the rough',
  Sand: 'In the sand',
};

// Everything golf draws over the scene, from the markup in index.html.
export function golfHud(
  // Whether this is the practice hole.
  practising: boolean,
) {
  const wind = find('#wind'),
    card = find('#card'),
    main = find('#main'),
    [number, toPin] = main.children as unknown as [HTMLElement, HTMLElement],
    firmness = find('#firmness'),
    mapBox = find<SVGSVGElement>('#map'),
    gauge = find('#gauge'),
    dialBox = find<SVGSVGElement>('#dial'),
    speed = find('#speed'),
    prompt = find('#prompt'),
    promptText = find('#prompt span'),
    ringBox = find('#prompt svg'),
    ring = find('#prompt circle + circle'),
    banner = find('#banner'),
    [headline, cost] = banner.children as unknown as [HTMLElement, HTMLElement],
    scorecard = find('#scorecard');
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
    resting = false,
    // Whether anyone has found the button that colors the green by height.
    found = kept('slopes') !== null,
    // Who is playing, when there is more than one.
    who: Person | undefined,
    named = '',
    progress = -1;

  function fill(heading: string, big: string, pin: boolean, middle: string, small: string) {
    const key = `${who?.number} ${who?.name} ${heading}`;
    if (key !== named) {
      named = key;
      find('#stroke').replaceChildren(
        ...(who ? [badge(who.number), nameTag(who.name), ' · '] : []),
        heading,
      );
    }
    main.hidden = !big;
    write(number, big);
    toPin.hidden = !pin;
    write(find('#club'), middle);
    write(find('#detail'), small);
  }

  function ready(now: ShotState, heading: string) {
    const club = clubName(now),
      lost = Math.round(100 * (1 - now.share));
    if (now.mode === 'practice') heading = 'Practice';
    if (result)
      fill(
        heading,
        distance(result.distance, now.putting),
        false,
        missedBy(result, now.putting),
        paceName(result),
      );
    else if (now.putting)
      fill(
        heading,
        distance(now.toPin, true),
        true,
        club,
        now.slope ? slopeName(now.slope, now.toPin) : '',
      );
    else
      fill(
        heading,
        distance(now.toPin),
        true,
        lost ? `${club} · ${now.lie} −${lost}%` : club,
        now.mode === 'swing' && now.practice
          ? `Practice went ${distance(now.practice.distance)}`
          : `Full swing ${about(now.distances.at(-1)!)}`,
      );
  }

  // Fill the map with the way from the ball to the pin, or as far as the club goes.
  // Once a ball is lost, show where that was too.
  function frameMap({ ball: [x, z], target, distances, phase, last }: ShotState) {
    if (!hole) return;
    const [pinX, pinZ] = hole.pin,
      reach = (distances.at(-1) ?? 0) / (Math.hypot(target[0] - x, target[1] - z) || 1);
    const xs = [x, pinX, x + reach * (target[0] - x)],
      zs = [z, pinZ, z + reach * (target[1] - z)];
    if (phase === 'stopped' && last?.penalty) {
      xs.push(last.penalty.at[0]);
      zs.push(last.penalty.at[1]);
    }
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

  // Nothing about the shot, to leave the view clear.
  function clear() {
    card.hidden = wind.hidden = gauge.hidden = banner.hidden = scorecard.hidden = true;
    mapBox.toggleAttribute('hidden', true);
  }

  function paint() {
    if (!state) return;
    if (resting) {
      clear();
      return;
    }
    const now = state,
      { phase, mode, putting, last } = now,
      playing = phase === 'ready',
      moving = phase === 'moving',
      swinging = playing && mode !== 'choose',
      // The stroke just played, shown while the ball moves.
      played = moving ? now.stroke : undefined,
      heading = who ? `Stroke ${stroke}` : `Par ${now.par} · Stroke ${stroke}`,
      penalty = phase === 'stopped' ? last?.penalty : undefined;
    if (playing) ready(now, heading);
    else if (moving) {
      const gone = Math.hypot(now.ball[0] - from[0], now.ball[1] - from[1]);
      const club = clubName(now),
        detail = played ? paceName(played) : '';
      // The distance counts up if the game reports the ball on its way.
      if (gone > 0.05)
        fill(
          heading,
          distance(gone, putting),
          false,
          `${club} · ${distance(now.toPin, putting)} to pin`,
          detail,
        );
      else fill(heading, '', false, club, detail);
    } else if (last)
      fill(
        heading,
        // The next shot is a putt from the green.
        distance(last.toPin, putting),
        true,
        // The banner says how a penalty ended.
        penalty
          ? penalty.next === 'again'
            ? 'Same spot again'
            : `${penalty.next === 'zone' ? 'Drop zone' : 'Drop'} · ${now.lie}`
          : (endings[last.ended] ?? last.ended),
        [last.putt ? '' : curveName(last), paceName(last)].filter(Boolean).join(' · '),
      );
    // Either the way being played, or how far the player has turned from it.
    write(
      find('#route'),
      !playing || result
        ? ''
        : now.turn
          ? `Aim ${turnName(now.turn)}`
          : mode === 'choose' && route
            ? route
            : '',
    );
    write(
      find('#slope-key'),
      !putting
        ? ''
        : now.slopes
          ? 'Red is high, blue is low'
          : playing && mode === 'choose' && !found
            ? 'Tap Slopes to see the breaks'
            : '',
    );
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
    write(wind.querySelector('span')!, windSpeed(now.wind.speed));
    wind.querySelector('svg')!.style.rotate = `${now.wind.toward}rad`;
    mapBox.toggleAttribute('hidden', !overview && !penalty);
    map.shot(now);

    dialBox.toggleAttribute('hidden', played?.putt ?? putting);
    // Only the speed of a putt matters, so it is measured as the putter moves. Any other
    // swing is told its speed afterward.
    speed.hidden = !putting && !result && !played;
    const measured = result ?? played;
    if (measured) setSpeed(share(measured));
    if (played) dial.back(played.backswing);
    gauge.hidden = !swinging && !moving;
    gauge.classList.toggle('struck', moving);
    const holed = phase === 'holed';
    // With others still playing, the scores are on the list.
    scorecard.hidden = !holed || !!who;
    banner.hidden = !holed && !penalty;
    banner.classList.toggle('penalty', !!penalty);
    write(cost, penalty ? '+1 stroke' : '');
    if (penalty) write(headline, last!.ended);
    if (holed) {
      write(headline, scoreName(now.strokes, now.par));
      write(scorecard.querySelector('h2')!, `${now.hole} · Par ${now.par}`);
      write(find('#strokes'), `${now.strokes}`);
      write(find('#to-par'), toPar(now.strokes, now.par));
      const total = find('#round');
      total.hidden = !now.round;
      if (now.round) {
        const [name, score] = roundScore(now.round);
        write(total.querySelector('span')!, name);
        write(total.querySelector('span + span')!, score);
      }
      write(find('#next'), practising ? sports.golf.play : nextName(now.round));
    }
  }

  function ask(live: Live) {
    if (!state) return '';
    return live.connected && !resting ? nextStep(state, live, !!result) : '';
  }

  return {
    map(next: HoleMap) {
      hole = next;
      map.hole(hole);
    },
    others: map.others,
    // Call when the shot changes. Name the player when there are several, and the route
    // while there is a choice of them.
    show(next: ShotState, player?: Person, way?: string) {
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
      } else if (next.phase === 'stopped' && next.last?.penalty) frameMap(next);
      state = next;
      found ||= next.slopes;
      who = player;
      route = way;
      paint();
    },
    // Call every frame. Touches the page only when what it shows has changed.
    frame(live: Live) {
      if (live.resting !== resting) {
        resting = live.resting;
        paint();
      }
      const swinging = state?.phase === 'ready' && state.mode !== 'choose';
      const text = ask(live),
        settling = text === holdStill;
      if (prompt.hidden !== !text) prompt.hidden = !text;
      write(promptText, text);
      if (ringBox.hasAttribute('hidden') === settling) ringBox.toggleAttribute('hidden', !settling);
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
        // A putt counts from a shorter stroke.
        const least = state?.putting ? 6 : 20;
        if (performance.now() - since > 800 && live.back < least / 2) returned = true;
        if (returned && live.back > least) {
          result = undefined;
          paint();
        }
      }
      if (state?.putting && !result) setSpeed(live.pace);
      dial.back(result ? result.backswing : live.back);
      map.back(result ? 0 : live.back);
    },
  };
}
