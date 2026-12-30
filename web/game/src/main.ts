import * as THREE from 'three';
import { environment } from './graphics/environment';
import { phone } from './phone';
import { recorder } from './recorder';
import { golf, pin, tee, type Point } from './venues/golf';
import { golfCard } from './venues/golfCard';
import { golfClub } from './venues/golfClub';
import { putter } from './venues/golfFlight';
import { golfPlay } from './venues/golfPlay';
import { golfProps } from './venues/golfProps';
import type { Strike } from './venues/golfSwing';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.12, 1300);
const props = golfProps(scene);
const club = golfClub(scene);
const draw = await environment(renderer, scene, camera, golf, {
  time: 8 * 60 + 30,
  haze: 0.0012,
  clouds: 0.2,
});

// Demo views on keys 1 to 5: a point to stand at, eye height and a point to face.
// Key 6 returns to the ball.
const views: [from: Point, eye: number, to: Point][] = [
  [[tee[0] + 0.6, tee[1] + 5.5], 2.1, pin],
  [[-7, -78], 1.8, pin],
  [[-1, -141], 1.7, pin],
  [[21, -132.5], 1.9, [8, -154]],
  [[-6, -106], 17, [9, -154]],
];
const shot = document.querySelector<HTMLElement>('#shot')!,
  prompt = document.querySelector<HTMLElement>('#prompt')!;
const focus = new THREE.Vector3();
window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
  if (repeat || metaKey || ctrlKey) return;
  const view = views[Number(key) - 1];
  if (view) play.look(...view);
  if (key === '6') play.goToBall();
  if (key === ' ' && play.finished()) restart();
  if (import.meta.env.DEV && key === 'r') swings.toggle();
  if (import.meta.env.DEV && key === 't') sample();
});

// Real swings to tune swing detection and the club's path against.
const swings = recorder([
  ['Full swing', 5],
  ['Half swing', 5],
  ['Putt', 5],
  ['Small wiggles over the ball, no swing', 3],
]);
const play = golfPlay(scene, props, club, camera, focus, golfCard());
const { round } = play;
play.restart();
play.look(...views[0]);
function restart() {
  play.restart();
  shot.hidden = true;
}
function hit(strike: Strike) {
  if (!play.ready()) return;
  play.hit(strike);
  const { curve, speed, backswing } = strike;
  const shape = curve
    ? `${curve > 0 ? 'Slice' : 'Hook'} ${Math.abs(curve).toFixed(0)}°`
    : 'Straight';
  shot.textContent = `${shape} · ${speed.toFixed(0)}°/s · ${backswing.toFixed(0)}° backswing`;
  shot.hidden = false;
}
// Shots to try without a phone: straight, hook, slice and half swing, or on the
// green a putt at a good pace.
const samples: Strike[] = [
  { backswing: 240, speed: 700, curve: 0 },
  { backswing: 240, speed: 700, curve: -20 },
  { backswing: 240, speed: 700, curve: 20 },
  { backswing: 130, speed: 530, curve: 0 },
];
let nextSample = 0;
function sample() {
  const { club, full } = round.stance();
  if (play.finished()) restart();
  else if (club === putter) hit({ backswing: 60, speed: full, curve: 0 });
  else hit(samples[nextSample++ % samples.length]);
}
const { pose, connected } = phone(document.querySelector('#phone')!, {
  connect() {
    play.goToBall();
  },
  // Line up a new phone however it is held, but wait for it to settle.
  align() {
    club.calibrate(pose);
    club.wait();
    swings.calibrated();
  },
  calibrate() {
    club.calibrate(pose);
    // The phone's own way to play again, away from the keyboard.
    if (play.finished()) restart();
    swings.calibrated();
  },
  motion(motion) {
    const strike = club.update(pose, motion);
    if (strike) hit(strike);
    swings.motion(motion);
  },
});

function resize() {
  const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  // Bound the cost of the HDR buffers on high-density displays.
  renderer.setPixelRatio(Math.min(ratio, Math.sqrt(2_100_000 / (width * height))));
  renderer.setSize(width, height);
}
window.addEventListener('resize', resize);
resize();
let previous = performance.now();
renderer.setAnimationLoop((time) => {
  play.update(Math.max(0, time - previous) / 1000);
  previous = time;
  prompt.hidden = !connected() || !play.ready() || !club.waiting();
  draw(time, focus, club.hands);
});
