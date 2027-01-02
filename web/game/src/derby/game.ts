import type { DerbyState } from 'shared/derby';
import * as T from 'three';
import { lighting } from '../graphics/lighting';
import { random } from '../graphics/random';
import { flightTrail } from '../graphics/trail';
import { recorder } from '../recorder';
import type { Sport, SportContext } from '../sport';
import { testSwing } from '../testSwing';
import { askedTime } from '../time';
import { nextHour } from './hours';
import { park } from './park';
import { drawnRadius, fence, hit, miss, pitches, radius, score, step, type Result } from './rules';
import { derbyHud, feet, type Phase } from './hud';
import { benchTop, caught } from './stands';
import { batSwing, pitchAt } from './swing';
import { batPose, level, load, swings } from './testSwings';
import './style.css';

// Metres the ball goes before the camera leaves the plate after it.
const leaving = 14;
// The camera never cuts.
const nowhere: T.Vector3[] = [];
const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`;

export async function derby({
  scene,
  camera,
  pose,
  focus,
  showCode,
  painted,
  send,
  test: feed,
  splash,
  relight,
  phoneHere,
}: SportContext): Promise<Sport> {
  await painted;
  document.title = 'Home Run Derby · Motion Sports';
  const asked = askedTime(21.5 * 60);
  let hour = asked ?? nextHour();
  const { venue, machine, turnBeacon, dim, ball, bat, seats, fans, sparks, target } = park(scene);
  dim(lighting(hour).lamps);
  const trail = flightTrail(scene, step, radius),
    swing = batSwing();
  const hud = derbyHud();
  const { button, prompt, cursor } = hud;
  const shot = document.querySelector<HTMLElement>('#shot')!;
  // Real swings to tune the bat's path and the hit against.
  const recordings = recorder(
    [
      ['Full swing', 10],
      ['Easy swing', 5],
      ['High pitch', 3],
      ['Low pitch', 3],
      ['Waggle and load, no swing', 3],
    ],
    'Hold the bat still where you would meet the ball. At the beep, load and swing.',
  );
  // A swing to try without a phone. It goes through all that a real one does.
  const test = testSwing(feed, batPose);
  let chosen = 0,
    // One swing a pitch.
    swingSent = false;
  function swingTest() {
    if (phase === 'intro' || phase === 'final') advance();
    if (phase === 'ready') {
      advance(true);
      test.play(level);
    } else if (phase === 'pitch' && test.playing() && !swingSent) {
      swingSent = true;
      test.play(swings[chosen].keys);
    }
  }
  function chooseTest() {
    chosen = (chosen + 1) % swings.length;
    const { name, reach } = swings[chosen];
    shot.hidden = false;
    shot.textContent = `T: ${name}, at the plate ${Math.round(1000 * reach)} ms after the press`;
  }
  let phase: Phase = 'intro',
    usingPhone = false,
    calibrated = false;
  // How the phone was held when Pitch was tapped, and whether it has moved since.
  const tapped = new T.Quaternion();
  let raised = false,
    still = 0,
    last = -Infinity,
    // When the last reading from the phone came in.
    heard = -Infinity;
  const results: Result[] = [];
  let best = 0,
    plate = 0,
    started = 0,
    // Seconds into the flight, which runs slower than the clock near the wall.
    flown = 0,
    // How fast the machine's wheels turn, in radians per second.
    turning = 0,
    // When the bat met the ball, when the ball came to rest, and when a swing without
    // a phone began.
    struck = 0,
    rested = 0,
    swung = -Infinity,
    flight: ReturnType<typeof caught> | undefined,
    pending: Result;
  let state: DerbyState;
  const now = () => performance.now() / 1000,
    // How far the ball has gone.
    away = () => Math.hypot(ball.position.x, ball.position.z);
  const land = venue.top ?? venue.height,
    solid = (x: number, z: number) => Math.max(land(x, z), benchTop(x, z));
  const pitch = () => pitches[Math.min(results.length, pitches.length - 1)];
  function display(title: string, detail = '', button = '') {
    state = { sport: 'derby', title, detail, button };
    hud.show(phase, state, results, best, phoneHere);
    send(state);
  }
  function ready() {
    test.stop();
    phase = 'ready';
    view();
    const { target: side, duration } = pitch();
    target(side);
    const speed = duration < 1.05 ? 'Fastball' : duration > 1.26 ? 'Changeup' : 'Standard';
    const goal = ['Left · swing early', 'Center · on time', 'Right · swing late'][side + 1];
    display(
      results.length === pitches.length - 1 ? 'Double points!' : speed,
      results.length ? goal : goal + '. Point the top of your phone across the plate.',
      'Pitch',
    );
  }
  // When the sky changes after a round, and when the camera moves again once it has.
  let changes = 0,
    moves = Infinity,
    changing = false,
    hurry = () => {};
  // Each round has the next time of day.
  function moveOn() {
    changing = false;
    moves = now();
    if (asked !== undefined) return;
    moves += 4;
    hour = nextHour(hour);
    hurry = relight(hour);
    dim(lighting(hour).lamps);
  }
  let released = false;
  function pitchBall() {
    released = swingSent = false;
    phase = 'pitch';
    plate = now() + (usingPhone ? 1.65 : 1.2) + pitch().duration;
    if (test.playing()) test.play(load);
    display('Bat back', 'Swing through the ball');
  }
  function advance(phone = false) {
    if (!loaded) return;
    showCode(false);
    if (phase === 'intro' || phase === 'final') {
      results.length = 0;
      // Too soon to have seen it change.
      if (changing) moveOn();
      hurry();
      ready();
    } else if (phase === 'ready') {
      usingPhone = phone;
      if (phone) {
        phase = 'align';
        still = 0;
        tapped.copy(pose);
        raised = false;
        last = -Infinity;
        started = now();
        display(
          'Bat over the plate',
          'Point the top of the phone where you would meet the ball. Hold still.',
        );
      } else pitchBall();
    }
  }
  function finish(result: Result) {
    phase = 'result';
    started = now();
    results.push(result);
    display(
      result.points
        ? `${result.bonus ? 'Bonus homer' : result.call}  +${result.points}`
        : result.call,
      [result.timing, result.distance ? feet(result.distance) : ''].filter(Boolean).join(' · '),
    );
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
    contact?: { y: number; z: number; under: number },
    late = 0,
  ) {
    const played = hit(results.length, error, speed, solid, venue.waterline, contact);
    const off = Math.round(1000 * error);
    shot.textContent =
      `${speed.toFixed(0)}°/s · ${Math.abs(off)} ms ${off < 0 ? 'early' : 'late'}` +
      (contact ? ` · ${contact.under.toFixed(2)} under` : '');
    if (!played.flight) {
      finish(played.result);
      return;
    }
    flight = caught(played.flight, seats);
    pending = played.result;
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
    display('');
  }
  prompt.onclick = () => {
    if (phase === 'ready' && !phoneHere) advance(false);
  };
  button.onclick = () => {
    button.blur();
    advance();
  };
  window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
    if (!import.meta.env.DEV || repeat || metaKey || ctrlKey) return;
    if (key === 't') swingTest();
    if (key === 'T') chooseTest();
    if (key === 'r') recordings.toggle();
  });
  window.addEventListener('keydown', (event) => {
    if (event.key !== ' ' || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    if (event.repeat) return;
    if (phase === 'pitch' && !usingPhone) {
      // Nothing to swing at until the machine lets go.
      if (!released) return;
      swung = now();
      strike(swung - plate, 640);
    } else if (phase === 'align') ready();
    else advance();
  });
  target(0);
  let loaded = false;
  const intro = `${pitches.length} pitches`,
    loading = 'Loading…';
  button.disabled = true;
  display('Home Run Derby', intro, loading);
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
    bat.position.set(-0.74, 1, 0.05);
    bat.rotation.set(0.5, 0, 0.45);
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
    if (phase === 'flight') hud.distance(feet(gone));
  }
  return {
    venue,
    weather: { time: hour, changes: asked === undefined, haze: 0.0006, clouds: 0.19 },
    hands: bat.position,
    next: () => nowhere,
    connect() {
      send(state);
    },
    disconnect() {
      calibrated = false;
      if (usingPhone && (phase === 'align' || phase === 'pitch')) ready();
    },
    align() {
      swing.calibrate(pose);
      calibrated = true;
      recordings.calibrated();
    },
    action(action) {
      const command = (action as { do?: string }).do;
      if (command === 'hello') send(state);
      if (command === 'pitch') advance(true);
    },
    motion(m, late) {
      heard = now();
      recordings.motion(m);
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
        if (still >= (raised ? 400 : 1500)) {
          swing.calibrate(pose);
          recordings.calibrated();
          pitchBall();
        }
      } else if (phase === 'pitch' && usingPhone) {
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
    frame(delta, likely, connected, at) {
      const time = at / 1000,
        seconds = Math.min(0.1, delta);
      fans.update(seconds);
      turnBeacon(seconds);
      sparks.update(seconds);
      if (connected !== phoneHere) {
        phoneHere = connected;
        hud.show(phase, state, results, best, phoneHere);
      }
      if (!loaded) {
        loaded = true;
        button.disabled = false;
        display('Home Run Derby', intro, 'Step up');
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
      const left = pitches.length - results.length;
      if (phase !== 'pitch' && phase !== 'flight') machine.feed(-Infinity, left);
      machine.spin(turning * seconds);
      if (!flight) ball.rotation.set(time * 4, 0, time * 2);
      const wide = phase === 'intro' || phase === 'final';
      bat.visible = !wide && (!flight || away() < leaving);
      // A ball that was missed carries on past.
      const passing = phase === 'result' && time - plate < 0.3;
      ball.visible = phase === 'pitch' || passing;
      const tracking =
        calibrated && likely && (phase === 'ready' || phase === 'align' || usingPhone);
      // Until the player has lined up, the bat is straight across whichever way they face.
      if (phase === 'align' && likely) swing.calibrate(likely);
      if (tracking && !wide) swing.draw(likely, bat, delta);
      // Follow through after a swing without a phone.
      if (!tracking && time - swung < 3 && (phase === 'flight' || phase === 'result'))
        bat.rotation.set(0, T.MathUtils.clamp((time - swung) * 9, 0, 2), -1.57);
      if (wide) {
        focus.set(0, 0, 0);
        if (changing && time > changes) moveOn();
        // Ease off from a standstill, or the old sky and the new would not line up.
        const moved = Math.max(0, time - moves),
          sway = phase === 'final' ? (moved * moved) / (moved + 3) : time,
          turn = Math.sin(sway * 0.1);
        camera.position.set(9 * turn, 9 + 1.5 * Math.cos(sway * 0.13), 17);
        camera.lookAt(-14 - 12 * turn, 8, -90);
      } else if (phase === 'ready') {
        if (!tracking) resetBat();
      } else if (phase === 'align') {
        if (time - started > 10) ready();
      } else if (phase === 'pitch') {
        const error = time - plate;
        if (error >= -pitch().duration && !released) {
          released = true;
          display('Swing through the ball', 'Watch the computer.');
        }
        cursor.style.left = T.MathUtils.clamp(50 + (error * 100) / 0.68, 0, 100) + '%';
        ball.scale.setScalar(pitchAt(error, pitch().duration, ball.position));
        machine.feed(error + pitch().duration, left, ball);
        if (error > 0.35) {
          // A phone that went quiet gets the pitch again.
          if (usingPhone && time - heard > 0.5) ready();
          else finish(miss(usingPhone ? swing.feedback() : 'No swing'));
        }
      } else if (phase === 'flight' && flight) {
        // Only from the strike on, which came part way through the first frame.
        fly(flight, T.MathUtils.clamp(time - started, 0, seconds), time);
        machine.feed(time - plate + pitch().duration, left, ball);
        if (flown >= flight.called) finish(pending);
      } else if (phase === 'result') {
        if (flight) fly(flight, seconds, time);
        else if (passing) pitchAt(time - plate, pitch().duration, ball.position);
        // Longer for a home run, to see the fireworks.
        // A long roll need not hold up the next pitch.
        if (flight && flown < flight.stopped && time - started < 7) return;
        if (time - started <= (results[results.length - 1].points ? 3.4 : 1.9)) return;
        if (flight && time - rested < (flight.catch ? 2 : 0.8)) return;
        flight = undefined;
        trail.hide();
        if (results.length < pitches.length) ready();
        else {
          test.stop();
          phase = 'final';
          changing = true;
          moves = Infinity;
          const { points, homers, longest } = score(results);
          const record = points > best;
          best = Math.max(best, points);
          if (record) celebrate(4);
          // A record's fireworks come first.
          changes = time + (asked !== undefined ? 0 : record ? 4.5 : 1.5);
          display(
            record ? 'New best!' : 'Round over',
            `${count(points, 'point')} · ${count(homers, 'homer')} · Longest ${feet(longest)}`,
            'Play again',
          );
        }
      }
    },
  };
}
