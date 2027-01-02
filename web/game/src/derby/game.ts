import type { Action, BatState, Call } from 'shared/derby/messages';
import * as T from 'three';
import { lighting } from '../graphics/lighting';
import { random } from '../graphics/random';
import { flightTrail } from '../graphics/trail';
import { keep, kept } from '../keep';
import type { Player } from '../party';
import type { Scene, Sport, SportContext } from '../sport';
import { askedTime } from '../time';
import { nextHour } from './hours';
import { derbyHud, feet, type Phase } from './hud';
import { derbyMatch, type DerbyMatch, type Match } from './match';
import { park } from './park';
import {
  drawnRadius,
  fence,
  hit,
  miss,
  pitches,
  radius,
  step,
  window as opening,
  type Result,
} from './rules';
import { benchTop, caught } from './stands';
import { batSwing, pitchAt } from './swing';
import './style.css';

// Metres the ball goes before the camera leaves the plate after it.
const leaving = 14;
// The camera never cuts.
const nowhere: T.Vector3[] = [];
// The most seconds off time that a hit can be.
const latest = 0.22;
const sides = ['left', 'center', 'right'];
// What to do about a miss.
const advice: Record<string, string> = {
  'No swing': 'Swing as it gets to you',
  'Too slow': 'Swing faster',
  Early: 'Swing later',
  Late: 'Swing sooner',
  'Too high': 'Swing lower',
  'Too low': 'Swing higher',
};
const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

export function derby(context: SportContext): Sport {
  const match = derbyMatch((context.saved ?? undefined) as Match | undefined),
    state = match.match;
  let playable: ReturnType<typeof derbyGame> | undefined;
  // The pitch they are at, from 1. Once it is over it is still theirs until the next turn.
  const pitchNow = () => {
    const taken = match.turn()?.results.length ?? 0;
    return Math.min(pitches.length, match.unplayed() ? taken + 1 : Math.max(1, taken));
  };
  return {
    match,
    describe() {
      const pitch = state.practice ? 'Practice' : `Pitch ${pitchNow()} of ${pitches.length}`,
        final = state.stage === 'final',
        standings = match.standings(),
        [far] = [...standings].sort((a, b) => b.longest - a.longest);
      return {
        at: pitch,
        heading: final ? 'Breakwater Park' : pitch,
        late: 'Next game',
        headline: final && !match.group() ? playable?.headline() : undefined,
        record:
          far?.longest && !state.practice
            ? { label: 'Longest', id: far.id, value: feet(far.longest) }
            : undefined,
        standings: standings.map(({ id, points: score, longest, done, ...row }) => ({
          id,
          place: row.place,
          tied: row.tied,
          score: state.practice ? '–' : `${score}`,
          detail: longest ? feet(longest) : '',
          summary: points(score) + (longest ? ` · Longest ${feet(longest)}` : ''),
          note: '',
          finished: done,
        })),
      };
    },
    open: context.begin,
    act(given, from) {
      const action = given as Action;
      if (action.do === 'pitch' && state.stage === 'play' && from.id === state.turn)
        playable?.pitch();
    },
    load() {
      const made = (playable = derbyGame(context, match));
      return Promise.resolve({
        ...made.scene,
        tools: import.meta.env.DEV
          ? async () => (await import('./tools')).derbyTools(made.phase, made.pitch)
          : undefined,
      });
    },
  };
}

// Joins the batter's swing, the ball, the park, the screen and the phone.
function derbyGame(
  {
    scene,
    camera,
    focus,
    party,
    send,
    changed,
    advance,
    splash,
    relight,
    lined,
    note,
  }: SportContext,
  match: DerbyMatch,
) {
  // A game that goes on after a reload does so at the same hour.
  const before = match.match.stage === 'lobby' ? null : (kept('hour') as number | null),
    asked = askedTime(21.5 * 60);
  let hour = asked ?? before ?? nextHour();
  keep('hour', hour);
  const { venue, machine, turnBeacon, dim, ball, bat, seats, fans, sparks, target } = park(scene);
  dim(lighting(hour).lamps);
  const trail = flightTrail(scene, step, radius),
    swing = batSwing(),
    hud = derbyHud();
  let phase: Phase = 'rest',
    // Whose turn it is.
    who: Player | undefined,
    call: Call | undefined,
    headline: string | undefined,
    // Whether the bat follows the phone yet.
    calibrated = false,
    // Whether the batter's phone is still to be told of a change, and seconds since it was.
    stale = true,
    age = 0;
  // How the phone is held, and how it was when the batter said they were ready. Then
  // whether it has moved since.
  const pose = new T.Quaternion();
  const tapped = new T.Quaternion();
  let raised = false,
    still = 0,
    last = -Infinity,
    // When the last reading from the phone came in.
    heard = -Infinity;
  let plate = 0,
    started = 0,
    // Seconds into the flight, which runs slower than the clock near the wall.
    flown = 0,
    // How fast the machine's wheels turn, in radians per second.
    turning = 0,
    // When the bat met the ball, and when the ball came to rest.
    struck = 0,
    rested = 0,
    flight: ReturnType<typeof caught> | undefined,
    pending: Result | undefined;
  const now = () => performance.now() / 1000,
    // How far the ball has gone.
    away = () => Math.hypot(ball.position.x, ball.position.z);
  const land = venue.top ?? venue.height,
    solid = (x: number, z: number) => Math.max(land(x, z), benchTop(x, z));
  const practising = () => !!match.match.practice,
    results = () => match.entry(who?.id)?.results ?? [],
    // How many they have had. One that is over does not count until the next turn.
    had = () => Math.max(0, results().length - Number(phase === 'result')),
    // Which pitch this is, from 0. Practice goes around them again and again.
    index = () => (practising() ? had() % pitches.length : Math.min(pitches.length - 1, had())),
    pitch = () => pitches[index()],
    final = () => !practising() && index() === pitches.length - 1,
    goal = () => `${practising() ? 'Aim for' : 'Bonus over'} ${sides[pitch().target + 1]}`;
  const kind = () => {
    const { duration } = pitch();
    return duration < 1.05 ? 'Fastball' : duration > 1.26 ? 'Changeup' : 'Standard';
  };
  function display() {
    stale = true;
    const last = final(),
      practice = practising();
    hud.show({
      phase,
      practice,
      who: match.group() ? who : undefined,
      pitch: index(),
      results: results(),
      kind: last ? 'Last pitch' : kind(),
      target: pitch().target,
      goal: goal(),
      note:
        phase === 'ready' || phase === 'align'
          ? practice
            ? ''
            : last
              ? 'Over the wall 2 · bonus 4'
              : 'Over the wall 1 · bonus 2'
          : phase === 'result' && call?.bonus
            ? practice
              ? 'On target'
              : 'Over the bonus section'
            : '',
      ask:
        phase === 'align'
          ? 'Hold still'
          : phase === 'pitch' && !released
            ? 'Bat back'
            : phase === 'ready' && !match.group()
              ? 'Tap I’m ready on your phone'
              : '',
      call,
      more: call?.points || call?.height ? where : '',
    });
  }
  // The side of the field the last ball went to.
  let where = '';
  function ready() {
    phase = 'ready';
    view();
    target(pitch().target);
    display();
  }
  let released = false;
  function pitchBall() {
    released = false;
    phase = 'pitch';
    plate = now() + 1.65 + pitch().duration;
    display();
    lined();
  }
  // The batter is ready, and now has to line up.
  function align() {
    if (phase !== 'ready') return;
    phase = 'align';
    still = 0;
    tapped.copy(pose);
    raised = false;
    last = -Infinity;
    started = now();
    hud.settled(0);
    display();
  }
  // `off` is how many seconds late the bat was, and `under` how far it met the ball beneath
  // its middle, if it did.
  function finish(played: Result, off?: number, under?: number) {
    // Practice keeps no score.
    const result = practising() ? { ...played, points: 0 } : played;
    const [from, to] = opening(pitch().target, who?.left),
      share = (seconds: number) => T.MathUtils.clamp(0.5 + seconds / (2 * latest), 0, 1);
    const missed = result.call === 'Miss';
    where = missed || result.call === 'Foul' ? '' : result.timing;
    call = {
      title: result.call === 'Home run' ? 'Home run!' : result.call,
      detail: missed ? (advice[result.timing] ?? '') : feet(result.distance),
      points: result.points,
      bonus: result.bonus,
      ...(off !== undefined && {
        timing: {
          at: share(off),
          from: share(from),
          to: share(to),
          word:
            off >= from && off <= to
              ? 'Just right'
              : (Math.min(Math.abs(off - from), Math.abs(off - to)) < 0.06 ? 'A little ' : '') +
                (off < from ? 'early' : 'late'),
        },
      }),
      ...(under !== undefined && {
        height: Math.abs(under) < 0.35 ? 'Right on it' : under > 0 ? 'Under it' : 'Over it',
      }),
    };
    if (call.timing) call.timing.word = call.timing.word.replace(/^./, (c) => c.toUpperCase());
    started = now();
    if (who) match.played(who.id, result);
    phase = 'result';
    // Alone, the only one to beat is yourself.
    if (match.over() && !match.group()) {
      const [{ points }] = match.standings(),
        best = kept('best derby') as number | null;
      headline = best !== null && points > best ? 'New best!' : undefined;
      keep('best derby', Math.max(points, best ?? 0));
    }
    display();
    changed();
    if (practising()) return;
    if (result.bonus) jackpot();
    if (result.points) celebrate(result.points, result.bonus);
    else if (result.call === 'Off the wall') fans.cheer(0.45);
  }
  // Over the orange: the ball's line turns gold, and a volley spreads from it to both sides.
  function jackpot() {
    trail.tint(0xffa60d);
    const { x, y, z } = ball.position,
      side = Math.atan2(x, -z),
      out = Math.hypot(x, z);
    sparks.start(x, y, z, 3.6, 0xffc21a, 0.7);
    for (let i = 1; i <= 8; i++) {
      const way = i % 2 ? 1 : -1,
        pair = Math.ceil(i / 2),
        angle = side + way * 0.055 * pair,
        away = out + 10 + 3 * pair;
      sparks.start(
        away * Math.sin(angle),
        y + 3 - 1.6 * pair,
        -away * Math.cos(angle),
        5.5,
        pair % 2 ? 0xff732e : 0xffc21a,
        1.1,
        0.09 * pair,
      );
    }
  }
  // Fireworks over the bay, more of them for the bonus section and the last pitch.
  function celebrate(points: number, golden = false) {
    fans.cheer(0.8 + 0.25 * points);
    // Nearer where the cliffs close in than over open water.
    const side = Math.atan2(ball.position.x, -ball.position.z),
      away = T.MathUtils.lerp(190, 124, T.MathUtils.smoothstep(Math.abs(side), 0.2, 0.34));
    for (let i = 0; i < 1 + 2 * points; i++) {
      const angle = side + (rand() - 0.5) * 0.62;
      sparks.start(
        away * Math.sin(angle),
        away * (0.16 + 0.15 * rand()),
        -away * Math.cos(angle),
        away * (0.06 + 0.05 * rand()),
        (golden ? [0xffc21a, 0xff732e] : [0xffc21a, 0xff732e, 0x4aa8ff, 0xffffff])[
          i % (golden ? 2 : 4)
        ],
        1.9,
        0.15 + 0.24 * i,
      );
    }
  }
  // The bat met the ball this many seconds ago. Catch up, rather than add that to the wait.
  function strike(
    error: number,
    speed: number,
    contact: { y: number; z: number; under: number },
    late: number,
  ) {
    const played = hit(index(), error, speed, solid, venue.waterline, contact, who?.left);
    const off = Math.round(1000 * error);
    if (import.meta.env.DEV)
      note(
        `${speed.toFixed(0)}°/s · ${Math.abs(off)} ms ${off < 0 ? 'early' : 'late'} · ${contact.under.toFixed(2)} under`,
      );
    if (!played.flight) {
      finish(played.result, error, contact.under);
      return;
    }
    // Nobody is there to catch it in practice.
    flight = practising() ? played.flight : caught(played.flight, seats);
    pending = played.result;
    met = [error, contact.under];
    phase = 'flight';
    started = now();
    struck = started - late;
    flown = late;
    gaze.set(0, 0.89, -4);
    trail.start(flight);
    ball.position.fromArray(flight.path);
    // Up at the crack of the bat, while the stands are still in view.
    fans.cheer(0.5);
    sparks.start(...ball.position.toArray(), 0.55, 0xffe2a8, 0.4);
    display();
  }
  target(0);
  let met: [off: number, under: number] = [0, 0];
  const spun = new T.Quaternion(),
    look = new T.Vector3(),
    gaze = new T.Vector3(),
    wanted = new T.Vector3(),
    rand = random('fireworks');
  function view() {
    camera.position.set(0, 2.05, 3.35);
    camera.lookAt(0, 0.89, -4);
    focus.set(0, 0, 0);
  }
  view();
  function resetBat() {
    const side = who?.left ? -1 : 1;
    bat.position.set(-0.74 * side, 1, 0.05);
    bat.rotation.set(0.5, 0, 0.45 * side);
  }
  resetBat();
  // Follow the ball. It leaves the bat at once and at its true speed, and slows only where it
  // just clears the wall or just does not.
  function fly(shot: NonNullable<typeof flight>, seconds: number, time: number) {
    const since = time - struck,
      gone = away(),
      moving = flown < shot.stopped;
    const near = shot.margin !== undefined && Math.abs(shot.margin) < 5,
      tense = near
        ? T.MathUtils.smoothstep(gone, fence - 18, fence - 10) *
          (1 - T.MathUtils.smoothstep(gone, fence, fence + 6))
        : 0,
      rate = 1 - 0.55 * tense;
    flown = Math.min(shot.stopped, flown + seconds * rate);
    const i = Math.min(Math.floor(flown / step), shot.path.length / 3 - 2);
    ball.position
      .fromArray(shot.path, 3 * i)
      .lerp(look.fromArray(shot.path, 3 * i + 3), flown / step - i);
    ball.quaternion
      .fromArray(shot.turns, 4 * i)
      .slerp(spun.fromArray(shot.turns, 4 * i + 4), flown / step - i);
    const { x, y, z } = ball.position;
    if (moving && flown >= shot.stopped) {
      rested = time;
      if (shot.wet) splash(x, z, 3.5);
      if (shot.catch) fans.cheer(0.9);
    }
    // Larger than life, to stay in sight from far behind.
    const size = Math.min(drawnRadius, 0.071 + flown * 0.4);
    ball.scale.setScalar(size);
    ball.position.y += size - radius;
    ball.visible = !shot.wet || flown < shot.stopped;
    // Seconds since a fan caught it.
    const held = shot.catch ? (flown < shot.stopped ? flown - shot.stopped : time - rested) : -9;
    if (shot.catch) fans.reach(shot.catch, held, ball.position, size);
    trail.update(flown < shot.stopped ? flown : shot.stopped + time - rested, ball.position, size);

    // From behind and a little above, so the bay and the skyline stay in view. Stop
    // short of the wall and rise, to look out over the edge. Go in close on a catch.
    const reach = Math.max(1, Math.hypot(x, z)),
      close = T.MathUtils.smoothstep(held, -0.7, 0.2),
      behind = T.MathUtils.lerp(Math.min(reach - 12, fence - 8), reach - 7, close),
      beyond = T.MathUtils.lerp(9, 2, close),
      over = T.MathUtils.smoothstep(reach, fence - 25, fence + 25);
    if (reach < leaving) wanted.set(0, 2.05 + y * 0.3, 3.35);
    else
      wanted.set(
        (x / reach) * behind,
        T.MathUtils.lerp(Math.max(T.MathUtils.lerp(2.4, 15, over), y * 0.9 + 3), y + 2.2, close),
        (z / reach) * behind,
      );
    camera.position.lerp(wanted, 1 - Math.exp(-5.5 * seconds));
    look.set(x + (x / reach) * beyond, Math.max(y, -6) + 0.4, z + (z / reach) * beyond);
    gaze.lerp(look, 1 - Math.exp(-9 * seconds));
    // A short knock on contact.
    const knock = 0.02 * Math.exp(-since * 16);
    camera.lookAt(
      look
        .copy(gaze)
        .add(wanted.set(Math.sin(since * 95), Math.cos(since * 80), 0).multiplyScalar(4 * knock)),
    );
    focus.set(x, Math.max(0, venue.height(x, z)), z);
    if (phase === 'flight') hud.distance(gone);
  }
  function bats(): BatState {
    return {
      // While resting there is nobody to send it to.
      phase: phase === 'rest' ? 'ready' : phase,
      pitch: (practising() ? had() : index()) + 1,
      kind: kind() + (final() ? ' · Double points' : ''),
      goal: goal(),
      released,
      call,
    };
  }
  // Nobody is batting. The ball goes away.
  function clear() {
    phase = 'rest';
    who = call = flight = undefined;
    trail.hide();
    display();
  }
  // When the sky changes after a game, and when the camera moves again once it has.
  let over = match.match.stage === 'final',
    changing = false,
    changes = 0,
    moves = -Infinity,
    hurry = () => {},
    // How far along the camera is as it looks around the park, in seconds.
    sway = 0;
  // Each game has the next time of day.
  function moveOn(time: number) {
    changing = false;
    moves = time;
    if (asked !== undefined) return;
    moves += 4;
    hour = nextHour(hour);
    keep('hour', hour);
    hurry = relight(hour);
    dim(lighting(hour).lamps);
  }
  // Change the sky once a game is over, before the next can start.
  function passTime(time: number) {
    const ended = match.match.stage === 'final' && !practising();
    if (ended && !over) {
      changing = true;
      moves = Infinity;
      // Fireworks come first.
      changes = time + (headline || match.group() ? 4.5 : 1.5);
    }
    // Too soon to have seen it change.
    if (changing && (!ended || time > changes)) moveOn(time);
    if (over && !ended) hurry();
    over = ended;
  }
  const wide = () => phase === 'rest' || match.match.stage !== 'play';
  display();

  const shown: Scene = {
    venue,
    weather: { time: hour, changes: asked === undefined, haze: 0.0006, clouds: 0.19 },
    hands: bat.position,
    next: () => nowhere,
    take(entry) {
      const player = party.get(entry?.id);
      flight = headline = undefined;
      trail.hide();
      const changed = player !== who;
      who = player;
      if (!who) {
        clear();
        return;
      }
      if (changed) {
        call = undefined;
        swing.hand(who.left);
        calibrated = false;
        resetBat();
      }
      ready();
    },
    phase: () =>
      phase === 'result' ? 'over' : phase === 'pitch' || phase === 'flight' ? 'moving' : 'ready',
    clear,
    tour: () => undefined,
    play: () => undefined,
    touring: () => match.match.stage !== 'play',
    refresh: display,
    hello() {
      stale = true;
    },
    showing: () => ({
      swing: phase === 'align' || phase === 'pitch' || phase === 'flight',
      between: match.group() && phase === 'result',
    }),
    hand(left) {
      swing.hand(left);
      resetBat();
    },
    align(phone) {
      pose.copy(phone);
      swing.calibrate(pose);
      calibrated = true;
      lined();
    },
    motion(phone, m, late) {
      pose.copy(phone);
      heard = now();
      if (phase === 'align') {
        const dt = m.time - last;
        last = m.time;
        // How high the top edge points, as a sine. A bat held out to the ball often dips.
        const height = 1 - 2 * (pose.x * pose.x + pose.z * pose.z),
          level = height > -0.8 && height < 0.5;
        raised ||= pose.angleTo(tapped) > 0.45;
        still = level && dt > 0 && dt < 100 && Math.hypot(...m.rotationRate) < 18 ? still + dt : 0;
        // Wait longer on a phone that has not moved since the tap. The player may still be
        // looking at it.
        const wait = raised ? 400 : 1500;
        hud.settled(still / wait);
        if (still >= wait) {
          swing.calibrate(pose);
          pitchBall();
        }
      } else if (phase === 'pitch') {
        const contact = swing.read(
          pose,
          m.time,
          heard - late - plate,
          pitch().duration,
          Math.hypot(...m.rotationRate),
        );
        if (contact) strike(contact.error, contact.speed, contact, Math.max(0, late));
      }
    },
    frame(delta, likely, at) {
      const time = at / 1000,
        seconds = Math.min(0.1, delta);
      // Ended early.
      if (match.match.stage !== 'play' && phase !== 'rest') clear();
      passTime(time);
      // Nobody comes to watch practice.
      fans.show(!practising());
      fans.update(seconds);
      turnBeacon(seconds);
      sparks.update(seconds);
      // The phone is told again now and then, in case a message was lost.
      age += delta;
      if ((stale || age > 1) && who?.connected && phase !== 'rest') {
        stale = false;
        age = 0;
        send({ bat: bats() }, who.slot);
      }
      // A phone that has gone gets the pitch again.
      if ((phase === 'align' || phase === 'pitch') && !who?.connected) {
        ready();
        // Or to someone else, if its player has left.
        if (!who || who.gone) advance();
      }
      machine.lamp.emissive.setHex(
        phase === 'pitch' &&
          time < plate - pitch().duration &&
          time > plate - pitch().duration - 0.48
          ? 0xffa800
          : 0,
      );
      // Up to speed for a pitch, and idling between them.
      turning = T.MathUtils.damp(turning, phase === 'pitch' ? 38 : 3, 2.5, seconds);
      const left = pitches.length - (practising() ? 0 : results().length);
      if (phase !== 'pitch' && phase !== 'flight') machine.feed(-Infinity, left);
      machine.spin(turning * seconds);
      if (!flight) ball.rotation.set(time * 4, 0, time * 2);
      const far = wide();
      bat.visible = !far && (!flight || away() < leaving);
      // A ball that was missed carries on past.
      const passing = phase === 'result' && time - plate < 0.3;
      ball.visible = phase === 'pitch' || passing;
      // Until the player has lined up, the bat is straight across whichever way they face.
      if (phase === 'align' && likely) {
        swing.calibrate(likely);
        calibrated = true;
      }
      if (calibrated && likely && !far) swing.draw(likely, bat, delta);
      if (far) {
        focus.set(0, 0, 0);
        // Hold still while the sky changes, or the old and the new would not line up.
        sway += seconds * T.MathUtils.smoothstep(time, moves, moves + 3);
        const turn = Math.sin(sway * 0.1);
        camera.position.set(9 * turn, 9 + 1.5 * Math.cos(sway * 0.13), 17);
        camera.lookAt(-14 - 12 * turn, 8, -90);
      } else if (phase === 'align') {
        if (time - started > 10) ready();
      } else if (phase === 'pitch') {
        const error = time - plate;
        if (error >= -pitch().duration && !released) {
          released = true;
          display();
        }
        ball.scale.setScalar(pitchAt(error, pitch().duration, ball.position));
        machine.feed(error + pitch().duration, left, ball);
        if (error > 0.35) {
          // A phone that went quiet gets the pitch again.
          if (time - heard > 0.5) ready();
          else {
            const why = swing.feedback();
            finish(miss(why), why === 'Early' ? -latest : why === 'Late' ? latest : undefined);
          }
        }
      } else if (phase === 'flight' && flight) {
        // Only from the strike on, which came part way through the first frame.
        fly(flight, T.MathUtils.clamp(time - started, 0, seconds), time);
        machine.feed(time - plate + pitch().duration, left, ball);
        if (flown >= flight.called && pending) finish(pending, ...met);
      } else if (phase === 'result') {
        if (flight) fly(flight, seconds, time);
        else if (passing) pitchAt(time - plate, pitch().duration, ball.position);
        // Longer for a home run, to see the fireworks.
        // A long roll need not hold up the next pitch.
        if (flight && flown < flight.stopped && time - started < 7) return;
        if (time - started <= (call?.points ? 3.4 : match.group() ? 2.6 : 1.9)) return;
        if (flight && time - rested < (flight.catch ? 2 : 0.8)) return;
        advance();
        if (match.match.stage === 'final' && (headline || match.group())) celebrate(4);
      }
    },
  };
  return {
    scene: shown,
    pitch: align,
    headline: () => headline,
    phase: () => phase,
  };
}
