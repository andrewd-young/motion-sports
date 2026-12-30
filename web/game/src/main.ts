import * as THREE from 'three';
import { environment } from './graphics/environment';
import { golf, pin, tee, type Point } from './venues/golf';
import { golfProps } from './venues/golfProps';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.12, 1300);
golfProps(scene);
const draw = await environment(renderer, scene, camera, golf, {
  time: 8 * 60 + 30,
  haze: 0.0012,
  clouds: 0.2,
});

// Demo views on keys 1 to 5. Each stands at a point, at eye height, facing another.
const views: { from: Point; eye: number; to: Point }[] = [
  { from: [tee[0] + 0.6, tee[1] + 5.5], eye: 2.1, to: pin },
  { from: [-7, -78], eye: 1.8, to: pin },
  { from: [-1, -141], eye: 1.7, to: pin },
  { from: [21, -132.5], eye: 1.9, to: [8, -154] },
  { from: [-6, -106], eye: 17, to: [9, -154] },
];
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
window.addEventListener('keydown', ({ key }) => {
  if (views[Number(key) - 1]) look(Number(key) - 1);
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
renderer.setAnimationLoop((time) => {
  draw(time, focus);
});
