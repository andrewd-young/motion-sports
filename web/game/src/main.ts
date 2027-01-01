import type { Sport } from './sport';
import * as THREE from 'three';

import { environment } from './graphics/environment';
import { joinCode } from './join';
import { phone } from './phone';
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.12, 1300);

// Before the scenery is built, because the water sizes its reflection to the view.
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

const derby = new URLSearchParams(location.search).get('sport') === 'derby';
const switcher = document.querySelector<HTMLAnchorElement>('#sport')!;
if (derby) {
  switcher.href = '/';
  switcher.querySelector('span')!.textContent = 'Play golf';
}
const focus = new THREE.Vector3(),
  pose = new THREE.Quaternion();
const readings = document.querySelector<HTMLElement>('#phone')!;
const joined = joinCode(document.querySelector('#join')!);
const create = derby ? (await import('./derby/game')).derby : (await import('./golf')).golf;
let send: ReturnType<typeof phone>['show'] = () => undefined;
const game: Sport = await create({
  scene,
  camera,
  focus,
  pose,
  joined,
  send: (state) => send(state),
  splash: (...args) => splash?.(...args),
});
const scenery = await environment(renderer, scene, camera, game.venue, game.weather);
const splash = scenery.splash;
const link = phone(readings, game, pose);
send = link.show;
window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
  if (key === 'i' && !repeat && !metaKey && !ctrlKey) readings.hidden = !readings.hidden;
});
// Neither sport says yet where its camera will cut to next.
const nowhere: THREE.Vector3[] = [];
let previous = performance.now();
renderer.setAnimationLoop((time) => {
  const delta = Math.max(0, time - previous) / 1000;
  previous = time;
  game.frame(delta, link.predict(time), link.connected());
  scenery.draw(time, focus, game.hands, nowhere);
});
