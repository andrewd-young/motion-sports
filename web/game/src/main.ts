import * as THREE from 'three';
import { environment } from './graphics/environment';
import { golf } from './venues/golf';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.18, 1300);
// Stand on the tee and look down the fairway.
camera.position.set(0, golf.height(0, 12) + 2.4, 12);
camera.lookAt(6, golf.height(6, -60) + 1, -60);

const focus = new THREE.Vector3(4, golf.height(4, -14), -14);
const draw = environment(renderer, scene, camera, golf, {
  time: 9 * 60,
  haze: 0.002,
  clouds: 0.2,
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
