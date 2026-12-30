import * as THREE from 'three';
import { environment } from './graphics/environment';
import { phone } from './phone';
import { recorder } from './recorder';
import { golf, pin, tee, type Point } from './venues/golf';
import { golfClub } from './venues/golfClub';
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

// Demo views on keys 1 to 6. Each stands at a point, at eye height, facing another.
const views: { from: Point; eye: number; to: Point }[] = [
  { from: [tee[0] + 0.6, tee[1] + 5.5], eye: 2.1, to: pin },
  { from: [-7, -78], eye: 1.8, to: pin },
  { from: [-1, -141], eye: 1.7, to: pin },
  { from: [21, -132.5], eye: 1.9, to: [8, -154] },
  { from: [-6, -106], eye: 17, to: [9, -154] },
  // Behind the ball, close enough to watch the club.
  { from: [tee[0] - 0.4, tee[1] + 3.6], eye: 1.7, to: [tee[0] - 0.4, tee[1] - 1] },
];
const behindBall = 5;
const focus = new THREE.Vector3();
function look(index: number) {
  const { from, eye, to } = views[index];
  camera.position.set(from[0], golf.height(...from) + eye, from[1]);
  camera.lookAt(to[0], golf.height(...to) + 0.8, to[1]);
  // Keep the sharpest shadows a little way ahead of the player.
  const ahead = Math.min(28, camera.position.distanceTo(focus.set(to[0], 0, to[1])));
  camera.getWorldDirection(focus).multiplyScalar(ahead).add(camera.position);
  focus.y = golf.height(focus.x, focus.z);
}
look(0);
window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
  if (repeat || metaKey || ctrlKey) return;
  if (views[Number(key) - 1]) {
    play.unfollow();
    look(Number(key) - 1);
  }
  if (key === ' ' && play.finished()) teeUp();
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
const shot = document.querySelector<HTMLOutputElement>('#shot')!;
const play = golfPlay(scene, props, camera, (toPin) => {
  shot.textContent += ` · ${toPin.toFixed(1)} m to the pin · Space to play again`;
});
function teeUp() {
  play.reset();
  look(behindBall);
  shot.hidden = true;
}
function hit(strike: Strike) {
  if (!play.ready()) return;
  look(behindBall);
  play.hit(strike, focus);
  const { curve, speed, backswing } = strike;
  const shape = curve
    ? `${curve > 0 ? 'Slice' : 'Hook'} ${Math.abs(curve).toFixed(0)}°`
    : 'Straight';
  shot.textContent = `${shape} · ${speed.toFixed(0)}°/s · ${backswing.toFixed(0)}° backswing`;
  shot.hidden = false;
}
// Shots to try without a phone: straight, hook, slice, half swing and putt.
const samples: Strike[] = [
  { backswing: 240, speed: 700, curve: 0 },
  { backswing: 240, speed: 700, curve: -20 },
  { backswing: 240, speed: 700, curve: 20 },
  { backswing: 130, speed: 530, curve: 0 },
  { backswing: 60, speed: 250, curve: 0 },
];
let nextSample = 0;
function sample() {
  teeUp();
  hit(samples[nextSample++ % samples.length]);
}
const pose = phone(document.querySelector('#phone')!, {
  connect() {
    // A phone that drops out and rejoins should not take back a shot.
    if (play.ready()) teeUp();
  },
  calibrate() {
    club.calibrate(pose);
    // The phone's own way to play again, away from the keyboard.
    if (play.finished()) teeUp();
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
  play.update(Math.max(0, time - previous) / 1000, focus);
  previous = time;
  draw(time, focus, club.hands);
});
