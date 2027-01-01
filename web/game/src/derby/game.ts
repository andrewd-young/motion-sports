import type { DerbyState } from 'shared/derby';
import * as T from 'three';
import { random } from '../graphics/random';
import { flightTrail } from '../graphics/trail';
import type { Sport, SportContext } from '../sport';
import { park } from './park';
import { fence, hit, miss, pitches, score, step, type Result } from './rules';
import { derbyHud, feet, type Phase } from './hud';
import { batSwing, pitchAt } from './swing';
import './style.css';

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
  splash,
}: SportContext): Promise<Sport> {
  await painted;
  document.title = 'Home Run Derby · Motion Sports';
  const { venue, machine, ball, bat, fans, sparks, target } = park(scene);
  const trail = flightTrail(scene, step),
    swing = batSwing();
  const hud = derbyHud();
  const { button, prompt, cursor } = hud;
  let phase: Phase = 'intro',
    usingPhone = false,
    calibrated = false;
  let still = 0,
    last = -Infinity,
    // When the last reading from the phone came in.
    heard = -Infinity;
  const results: Result[] = [];
  let best = 0,
    plate = 0,
    started = 0,
    // Seconds into the flight, which runs slower or faster than the clock.
    flown = 0,
    // How fast the machine's wheels turn, in radians per second.
    turning = 0,
    // When the bat met the ball, when the ball came to rest, and when a swing without
    // a phone began.
    struck = 0,
    rested = 0,
    swung = -Infinity,
    flight: ReturnType<typeof hit>['flight'],
    pending: Result;
  let state: DerbyState;
  const now = () => performance.now() / 1000;
  const pitch = () => pitches[Math.min(results.length, pitches.length - 1)];
  function display(title: string, detail = '', button = '') {
    state = { sport: 'derby', title, detail, button };
    hud.show(phase, state, results, best);
    send(state);
  }
  function ready() {
    phase = 'ready';
    view();
    resetBat();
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
  let released = false;
  function pitchBall() {
    released = false;
    phase = 'pitch';
    plate = now() + (usingPhone ? 1.65 : 1.2) + pitch().duration;
    display('Bat back', 'Swing level');
  }
  function advance(phone = false) {
    if (!loaded) return;
    showCode(false);
    if (phase === 'intro' || phase === 'final') {
      results.length = 0;
      ready();
    } else if (phase === 'ready') {
      usingPhone = phone;
      if (phone) {
        phase = 'align';
        still = 0;
        last = -Infinity;
        started = now();
        display(
          'Hold level across the plate',
          'Point the top edge toward the plate. Hold still with both hands.',
        );
      } else pitchBall();
    }
  }
  function finish(result: Result) {
    phase = 'result';
    started = now();
    results.push(result);
    display(
      result.points ? `${result.call}  +${result.points}` : result.call,
      [result.timing, result.distance ? feet(result.distance) : '', result.bonus ? 'Bonus' : '']
        .filter(Boolean)
        .join(' · '),
    );
    if (result.points) celebrate(result.points);
    else if (result.call === 'Off the wall') fans.cheer(0.45);
  }
  // Fireworks over the bay, more of them for the bonus section and the last pitch.
  function celebrate(points: number) {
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
        [0xffc21a, 0xff732e, 0x4aa8ff, 0xffffff][i % 4],
        1.9,
        0.15 + 0.24 * i,
      );
    }
  }
  function strike(error: number, speed: number, contact?: { y: number; z: number; under: number }) {
    const shot = hit(results.length, error, speed, venue.height, venue.waterline, contact);
    if (!shot.flight) {
      finish(shot.result);
      return;
    }
    flight = shot.flight;
    pending = shot.result;
    phase = 'flight';
    started = struck = now();
    flown = 0;
    gaze.set(0, 0.89, -4);
    trail.start(flight);
    ball.position.fromArray(flight.path);
    sparks.start(...ball.position.toArray(), 0.55, 0xffe2a8, 0.4);
    display('');
  }
  prompt.onclick = () => {
    if (phase === 'ready') advance(false);
  };
  button.onclick = () => {
    button.blur();
    advance();
  };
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
  const intro = 'Six pitches. Over the wall, 1 point. Over the orange, 2.',
    loading = 'Loading…';
  display('Home Run Derby', intro, loading);
  button.disabled = true;
  const look = new T.Vector3(),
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
  // Follow the ball. It hangs on the bat for a moment, and slows where it only just
  // clears the wall or only just does not.
  function fly(shot: NonNullable<typeof flight>, seconds: number) {
    const time = now() - struck,
      away = Math.hypot(ball.position.x, ball.position.z),
      moving = flown < shot.stopped;
    const tense =
      shot.margin !== undefined &&
      Math.abs(shot.margin) < 5 &&
      away > fence - 16 &&
      away < fence + 4;
    const rate =
      phase === 'result' ? 1 : time < 0.07 ? 0 : tense ? 0.45 : Math.min(1.5, 0.5 + time * 1.6);
    flown = Math.min(shot.stopped, flown + seconds * rate);
    const i = Math.min(Math.floor(flown / step), shot.path.length / 3 - 2);
    ball.position
      .fromArray(shot.path, 3 * i)
      .lerp(look.fromArray(shot.path, 3 * i + 3), flown / step - i);
    const { x, y, z } = ball.position;
    if (moving && flown >= shot.stopped) {
      rested = now();
      if (shot.wet) splash(x, z, 3.5);
    }
    // Larger than life, to stay in sight from far behind.
    const size = Math.min(0.23, 0.071 + flown * 0.4);
    ball.scale.setScalar(size);
    if (flown >= shot.landed) ball.position.y += size;
    ball.visible = !shot.wet || flown < shot.stopped;
    trail.update(flown < shot.stopped ? flown : shot.stopped + now() - rested);

    // From behind and a little above, so the bay and the skyline stay in view. Stop
    // short of the wall and rise, to look out over the edge.
    const reach = Math.max(1, Math.hypot(x, z)),
      behind = Math.min(reach - 12, fence - 8),
      over = T.MathUtils.smoothstep(reach, fence - 25, fence + 25);
    if (reach < 14) wanted.set(0, 2.05 + y * 0.3, 3.35);
    else
      wanted.set(
        (x / reach) * behind,
        Math.max(T.MathUtils.lerp(2.4, 15, over), y * 0.9 + 3),
        (z / reach) * behind,
      );
    camera.position.lerp(wanted, 1 - Math.exp(-5.5 * seconds));
    look.set(x + (x / reach) * 9, Math.max(y, -6) + 0.4, z + (z / reach) * 9);
    gaze.lerp(look, 1 - Math.exp(-9 * seconds));
    // A short knock on contact.
    const knock = 0.02 * Math.exp(-time * 16);
    camera.lookAt(
      look
        .copy(gaze)
        .add(wanted.set(Math.sin(time * 95), Math.cos(time * 80), 0).multiplyScalar(4 * knock)),
    );
    focus.set(x, Math.max(0, venue.height(x, z)), z);
    if (phase === 'flight') hud.distance(feet(away));
  }
  return {
    venue,
    weather: { time: 17 * 60 + 15, haze: 0.0009, clouds: 0.19 },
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
    },
    action(action) {
      const command = (action as { do?: string }).do;
      if (command === 'hello') send(state);
      if (command === 'pitch') advance(true);
    },
    motion(m, late) {
      heard = now();
      if (phase === 'align') {
        const dt = m.time - last;
        last = m.time;
        const level = Math.abs(1 - 2 * (pose.x * pose.x + pose.z * pose.z)) < 0.56;
        still = level && dt > 0 && dt < 100 && Math.hypot(...m.rotationRate) < 18 ? still + dt : 0;
        if (still >= 400) {
          swing.calibrate(pose);
          pitchBall();
        }
      } else if (phase === 'pitch' && usingPhone) {
        const contact = swing.read(
          pose,
          m.time,
          now() - late - plate,
          pitch().duration,
          Math.hypot(...m.rotationRate),
        );
        if (contact) strike(contact.error, contact.speed, contact);
      }
    },
    frame(delta, likely) {
      const time = now(),
        seconds = Math.min(0.1, delta);
      fans.update(seconds);
      sparks.update(seconds);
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
      machine.spin(turning * seconds);
      ball.rotation.set(time * 4, 0, time * 2);
      const wide = phase === 'intro' || phase === 'final';
      bat.visible = !wide && (!flight || time - struck < 0.3);
      // A ball that was missed carries on past.
      const passing = phase === 'result' && time - plate < 0.3;
      ball.visible = phase === 'pitch' || passing;
      const tracking =
        calibrated && likely && (phase === 'ready' || phase === 'align' || usingPhone);
      if (tracking && !wide) swing.draw(likely, bat);
      // Follow through after a swing without a phone.
      if (!tracking && time - swung < 3 && (phase === 'flight' || phase === 'result'))
        bat.rotation.set(0, Math.min(2, (time - swung) * 9), -1.57);
      if (wide) {
        focus.set(0, 0, 0);
        const turn = Math.sin(time * 0.1);
        camera.position.set(9 * turn, 9 + 1.5 * Math.cos(time * 0.13), 17);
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
        if (error > 0.35) {
          // A phone that went quiet gets the pitch again.
          if (usingPhone && time - heard > 0.5) ready();
          else finish(miss(usingPhone ? swing.feedback() : 'No swing'));
        }
      } else if (phase === 'flight' && flight) {
        fly(flight, seconds);
        if (flown >= flight.called) finish(pending);
      } else if (phase === 'result') {
        if (flight) fly(flight, seconds);
        else if (passing) pitchAt(time - plate, pitch().duration, ball.position);
        // Longer for a home run, to see the fireworks.
        if (flight && flown < flight.stopped) return;
        if (time - started <= (results[results.length - 1].points ? 3.4 : 1.9)) return;
        if (flight && time - rested < 0.8) return;
        flight = undefined;
        trail.hide();
        if (results.length < pitches.length) ready();
        else {
          phase = 'final';
          const { points, homers, longest } = score(results);
          const record = points > best;
          best = Math.max(best, points);
          if (record) celebrate(4);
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
