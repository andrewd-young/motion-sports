import * as THREE from 'three';
import { environment } from './graphics/environment';
import { golf } from './golf';
import { joinCode } from './join';
import { keep, take } from './keep';
import { phone } from './phone';
import type { Sport } from './sport';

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
  document.body.classList.add('baseball');
  switcher.href = '/';
  switcher.querySelector('span')!.textContent = 'Play golf';
}
// The last frame of the page before, to look at while this one loads. Each sport has its own.
const lastView = derby ? 'derby still' : 'still',
  cover = document.querySelector<HTMLImageElement>('#cover')!,
  still = take(lastView);
if (typeof still === 'string') cover.src = still;
else cover.hidden = derby;
// Whether a phone is here, or was as the last page closed.
let phoneHere = take('phone here') === true;
window.addEventListener('pagehide', () => {
  keep('phone here', phoneHere);
  keep(lastView, snapshot());
});
// Set once there is a frame to take.
let snapshot = () => still;
// Set once the scenery is ready. Nothing is sent or splashed before then.
let send: ReturnType<typeof phone>['show'] = () => undefined;
let test: ReturnType<typeof phone>['test'] = () => undefined;
let relight: (time: number) => () => void = () => () => undefined;
let splash: Awaited<ReturnType<typeof environment>>['splash'] = undefined;
// A phone that was here needs no code. It is back once the scenery is ready.
const showCode = joinCode(document.querySelector('#join')!);
showCode(!phoneHere);
// Building a venue holds the page up, so let this much be painted first.
const painted = new Promise<void>((resolve) => {
  const paint = () => requestAnimationFrame(() => setTimeout(resolve));
  cover.decode().then(paint, paint);
  // There are no frames in a tab out of sight.
  setTimeout(resolve, 1500);
});
const focus = new THREE.Vector3(),
  pose = new THREE.Quaternion();
// Golf sets its page up before the first paint, so a card from the last hole does not blink.
const create = derby ? (await import('./derby/game')).derby : golf;
const game: Sport = await create({
  scene,
  camera,
  focus,
  pose,
  showCode,
  phoneHere,
  painted,
  send: (state) => {
    send(state);
  },
  test: (frame) => {
    test(frame);
  },
  splash: (...where) => {
    splash?.(...where);
  },
  relight: (time) => relight(time),
});
const scenery = await environment(renderer, scene, camera, game.venue, game.weather);
splash = scenery.splash;
// Hold a picture of the old light over the page while the new is worked out, then fade it away.
relight = (time) => {
  const old = document.createElement('canvas');
  old.id = 'dissolve';
  old.width = canvas.width;
  old.height = canvas.height;
  // The canvas is empty between frames.
  scenery.draw(performance.now(), focus, game.hands, game.next());
  old.getContext('2d')!.drawImage(canvas, 0, 0);
  canvas.after(old);
  let rate = 1,
    fade: Animation | undefined;
  const paint = (then: () => void) => requestAnimationFrame(() => setTimeout(then));
  paint(() => {
    scenery.setTime?.(time);
    // The first frame after is slow.
    paint(() => {
      paint(() => {
        fade = old.animate(
          { opacity: [1, 0] },
          { duration: 3000, easing: 'ease-in-out', fill: 'forwards' },
        );
        fade.playbackRate = rate;
        fade.onfinish = () => {
          old.remove();
        };
      });
    });
  });
  return () => {
    rate = 8;
    fade?.updatePlaybackRate(rate);
  };
};

const readings = document.querySelector<HTMLElement>('#phone')!,
  shot = document.querySelector<HTMLElement>('#shot')!;
const link = phone(
  readings,
  {
    connect() {
      phoneHere = true;
      showCode(false);
      game.connect();
    },
    disconnect() {
      phoneHere = false;
      showCode(true);
      game.disconnect();
    },
    align() {
      game.align();
    },
    action(action) {
      game.action(action);
    },
    motion(motion, late) {
      game.motion(motion, late);
    },
  },
  pose,
);
send = link.show;
test = link.test;
// How well the phone is getting through, and what the last swing measured.
window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
  if (key === 'i' && !repeat && !metaKey && !ctrlKey)
    readings.hidden = shot.hidden = !(readings.hidden && shot.hidden);
});

// The first frames are slow and still finding their light, so hold still and show nothing.
let unseen = 3,
  previous = performance.now();
renderer.setAnimationLoop((time) => {
  const delta = unseen ? 0 : Math.max(0, time - previous) / 1000;
  previous = time;
  game.frame(delta, link.predict(time), phoneHere, time);
  scenery.draw(time, focus, game.hands, game.next());
  if (unseen && !--unseen) {
    canvas.classList.add('ready');
    // The phone may not come back, and then another can take its place.
    setTimeout(() => {
      if (!phoneHere || link.connected()) return;
      phoneHere = false;
      showCode(true);
    }, 3000);
    snapshot = () => {
      // The canvas is empty between frames.
      scenery.draw(performance.now(), focus, game.hands, game.next());
      return canvas.toDataURL('image/jpeg', 0.85);
    };
  }
});
