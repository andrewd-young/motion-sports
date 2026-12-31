import type { Action } from 'shared/golf/messages';
import * as THREE from 'three';
import { usualHaze } from './graphics/daylight';
import { environment } from './graphics/environment';
import { joinCode } from './join';
import { keep, take } from './keep';
import { phone } from './phone';
import { recorder } from './recorder';
import { putter } from './venues/golfFlight';
import { golfCourse } from './venues/golfCourse';
import { golfGame } from './venues/golfGame';
import type { Strike } from './venues/golfSwing';
import { golfMenu } from './venues/golfMenu';
import { holes, loadHole } from './venues/holes';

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

const address = new URL(location.href),
  asked = address.searchParams.get('hole') ?? '',
  playing = Object.hasOwn(holes, asked) ? asked : Object.keys(holes)[0];
// The last frame of the page before, to look at while this one loads.
const cover = document.querySelector<HTMLImageElement>('#cover')!,
  still = take('still');
if (typeof still === 'string') cover.src = still;
// Whether a phone is here, or was as the last page closed.
let phoneHere = take('phone here') === true;
window.addEventListener('pagehide', () => {
  keep('phone here', phoneHere);
  keep('still', snapshot());
});
// Set once there is a frame to take.
let snapshot = () => still;
// Set once the scenery is ready. Nothing is sent or splashed before then.
let send: ReturnType<typeof phone>['show'] = () => undefined;
// Whether to go on to the tee after a short look at the hole, as between holes of a round.
// Otherwise the camera shows it off until someone plays.
let goingOn = take('going on') === true;
// Every hole starts from a fresh page, which frees all that the last one used.
const openHole = (id: string, going: boolean) => {
  send({ loading: true });
  keep('going on', going);
  address.searchParams.set('hole', id);
  location.replace(address);
};
const course = golfCourse(Object.keys(holes), playing),
  menu = golfMenu(
    playing,
    openHole,
    () => {
      startPlay();
    },
    course.total(),
  );
const nextHole = () => {
  menu.open(course.next, true);
};
// Every way of leaving the tour for the tee comes through here. Until the scenery is
// ready, it only asks to go on.
let startPlay = () => {
  goingOn = true;
};
document.querySelector('#next')!.addEventListener('click', nextHole);
// A phone that was here needs no code. It is back once the scenery is ready.
const showCode = joinCode(document.querySelector('#join')!);
showCode(!phoneHere);
// Building a hole holds the page up, so let this much be painted first.
await new Promise((resolve) => {
  const paint = () => requestAnimationFrame(() => setTimeout(resolve));
  cover.decode().then(paint, paint);
  // There are no frames in a tab out of sight.
  setTimeout(resolve, 1500);
});
const hole = await loadHole(playing);
const focus = new THREE.Vector3();
let splash: Awaited<ReturnType<typeof environment>>['splash'] = undefined;
const game = golfGame(
  scene,
  hole,
  camera,
  focus,
  (state) => {
    send(state);
  },
  (...where) => {
    splash?.(...where);
  },
  course,
  nextHole,
);
const { play, club } = game;
play.tour();
// Clear the screen for the menu while the scenery loads.
game.frame(0, phoneHere);
const scenery = await environment(renderer, scene, camera, hole.venue, {
  time: hole.time ?? 8 * 60 + 30,
  haze: hole.haze ?? usualHaze,
  clouds: hole.clouds ?? 0.2,
  cloudBase: hole.cloudBase,
});
const { draw } = scenery;
splash = scenery.splash;

const shot = document.querySelector<HTMLElement>('#shot')!,
  readings = document.querySelector<HTMLElement>('#phone')!;
startPlay = () => {
  if (play.touring()) play.goToBall();
};
// Seconds to show off the hole before going on, and how many of them are left.
let intro = 10;
const { pose, predict, connected, show } = phone(readings, {
  connect() {
    phoneHere = true;
    showCode(false);
    // More may be joining, so leave the tour until someone plays.
    if (!play.touring()) play.goToBall();
  },
  disconnect() {
    phoneHere = false;
    showCode(true);
    game.setMode('choose');
  },
  // Line up a new phone however it is held, but wait for it to settle.
  align() {
    club.calibrate(pose);
    club.wait();
    swings.calibrated();
  },
  action(action) {
    // Every phone says hello by itself. Anything else is someone playing.
    if ((action as Action).do !== 'hello') startPlay();
    game.act(action as Action);
  },
  motion(motion, late) {
    const strike = club.read(pose, motion);
    if (strike) hit(strike, late);
    swings.motion(motion);
  },
});
send = show;
// Real swings to tune swing detection and the club's path against.
const swings = recorder([
  ['Full swing', 5],
  ['Half swing', 5],
  ['Putt', 5],
  ['Small wiggles over the ball, no swing', 3],
]);

function hit(strike: Strike, late = 0) {
  showCode(false);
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

// Playing without a phone, so clear the view of the ball.
function takeOver() {
  showCode(false);
  startPlay();
}
const steps: Record<string, Parameters<typeof game.step>> = {
  w: ['club', -1],
  s: ['club', 1],
  a: ['turn', -1],
  d: ['turn', 1],
};
window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey, target }) => {
  if (metaKey || ctrlKey) return;
  // Choices without a phone. Hold a key to keep going.
  if (key in steps) {
    takeOver();
    game.step(...steps[key]);
  }
  if (repeat) return;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const by = key === 'ArrowLeft' ? -1 : 1;
    if (play.touring()) menu.step(by);
    else game.route(by);
  }
  // On a button, Space presses it.
  if (key === ' ' && play.finished() && !(target instanceof HTMLButtonElement)) game.restart();
  // How well the phone is getting through, and what the last swing measured.
  if (key === 'i') readings.hidden = shot.hidden = !readings.hidden;
  if (!import.meta.env.DEV) return;
  if (key === '[' || key === ']') menu.step(key === '[' ? -1 : 1);
  // Views on keys 1 to 5. Key 6 returns to the ball, and 0 shows off the hole.
  const view = hole.views[Number(key) - 1];
  if (view) play.look(...view);
  if (key === '6') play.goToBall();
  if (key === '0') {
    goingOn = false;
    play.tour();
  }
  if (key === 'p') game.setMode('practice');
  if (key === 'r') swings.toggle();
  if (key === 't') sample();
});

// The first frames are slow and still finding their light, so hold still and show nothing.
let unseen = 3,
  previous = performance.now();
renderer.setAnimationLoop((time) => {
  const delta = unseen ? 0 : Math.max(0, time - previous) / 1000;
  previous = time;
  const likely = predict(time);
  if (likely) club.draw(likely, delta);
  intro -= delta;
  if (goingOn && intro <= 0 && !menu.choosing()) startPlay();
  play.update(delta);
  game.frame(delta, phoneHere);
  menu.show(play.touring());
  draw(time, focus, club.hands, play.next());
  if (unseen && !--unseen) {
    canvas.classList.add('ready');
    // The phone may not come back, and then another can take its place.
    setTimeout(() => {
      if (!phoneHere || connected()) return;
      phoneHere = false;
      showCode(true);
    }, 3000);
    snapshot = () => {
      // The canvas is empty between frames.
      draw(performance.now(), focus, club.hands, play.next());
      return canvas.toDataURL('image/jpeg', 0.85);
    };
  }
});
