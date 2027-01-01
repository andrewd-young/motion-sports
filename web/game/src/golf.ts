import { loadHole } from './venues/holes';
import type { Action } from 'shared/golf/messages';
import { recorder } from './recorder';
import { putter } from './venues/golfFlight';
import { golfGame } from './venues/golfGame';
import type { Strike } from './venues/golfSwing';
import { usualHaze } from './graphics/daylight';
import type { Sport, SportContext } from './sport';
export async function golf({
  scene,
  camera,
  focus,
  send,
  splash,
  joined,
  pose,
}: SportContext): Promise<Sport> {
  if (import.meta.env.DEV) (await import('./holePicker')).holePicker();
  const hole = await loadHole(new URLSearchParams(location.search).get('hole'));
  const game = golfGame(scene, hole, camera, focus, send, splash);
  const { play, club } = game;
  play.look(...hole.views[0]);
  const shot = document.querySelector<HTMLElement>('#shot')!;
  // Real swings to tune swing detection and the club's path against.
  const swings = recorder([
    ['Full swing', 5],
    ['Half swing', 5],
    ['Putt', 5],
    ['Small wiggles over the ball, no swing', 3],
  ]);

  function hit(strike: Strike, late = 0) {
    joined();
    if (!game.strike(strike, late)) return;
    const { aim, curve, speed, backswing } = strike;
    const name = (value: number, right: string, left: string) =>
      Math.abs(value) < 0.5 ? [] : [`${value > 0 ? right : left} ${Math.abs(value).toFixed(0)}°`];
    const shape =
      [...name(aim, 'Right', 'Left'), ...name(curve, 'Slice', 'Hook')].join(' · ') || 'Straight';
    shot.textContent = `${shape} · ${speed.toFixed(0)}°/s · ${backswing.toFixed(0)}° backswing`;
  }
  // Shots to try without a phone: straight, hook, slice and half swing, or on the
  // green a putt at a good pace.
  const samples: Strike[] = [
    { backswing: 240, speed: 700, aim: 0, curve: 0 },
    { backswing: 240, speed: 700, aim: 0, curve: -20 },
    { backswing: 240, speed: 700, aim: 0, curve: 20 },
    { backswing: 130, speed: 530, aim: 0, curve: 0 },
  ];
  let nextSample = 0;
  function sample() {
    const { club, full } = play.round.stance();
    if (play.finished()) game.restart();
    else if (club === putter) hit({ backswing: 60, speed: full, aim: 0, curve: 0 });
    else hit(samples[nextSample++ % samples.length]);
  }

  const steps: Record<string, Parameters<typeof game.step>> = {
    w: ['club', -1],
    s: ['club', 1],
    a: ['turn', -1],
    d: ['turn', 1],
  };
  window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
    if (metaKey || ctrlKey) return;
    // Choices without a phone. Hold a key to keep going.
    if (key in steps) {
      // Playing without a phone, so clear the view of the ball.
      joined();
      game.step(...steps[key]);
    }
    if (repeat) return;
    // Demo views on keys 1 to 5. Key 6 returns to the ball.
    const view = hole.views[Number(key) - 1];
    if (view) play.look(...view);
    if (key === '6') play.goToBall();
    if (key === 'ArrowLeft') game.route(-1);
    if (key === 'ArrowRight') game.route(1);
    if (key === ' ' && play.finished()) game.restart();
    // How well the phone is getting through, and what the last swing measured.
    if (key === 'i') shot.hidden = !shot.hidden;
    if (import.meta.env.DEV && key === 'p') game.setMode('practice');
    if (import.meta.env.DEV && key === 'r') swings.toggle();
    if (import.meta.env.DEV && key === 't') sample();
  });

  return {
    venue: hole.venue,
    weather: {
      time: 8 * 60 + 30,
      haze: hole.haze ?? usualHaze,
      clouds: 0.2,
    },
    hands: club.hands,
    connect() {
      joined();
      play.goToBall();
    },
    disconnect() {
      game.setMode('choose');
    },
    // Line up a new phone however it is held, but wait for it to settle.
    align() {
      club.calibrate(pose);
      club.wait();
      swings.calibrated();
    },
    action(action) {
      game.act(action as Action);
    },
    motion(motion, late) {
      const strike = club.read(pose, motion);
      if (strike) hit(strike, late);
      swings.motion(motion);
    },
    frame(delta, likely, connected) {
      if (likely) club.draw(likely, delta);
      play.update(delta);
      game.frame(delta, connected);
    },
  };
}
