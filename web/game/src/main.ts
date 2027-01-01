import type { Action } from 'shared/golf/messages';
import * as THREE from 'three';
import { usualHaze } from './graphics/daylight';
import { environment } from './graphics/environment';
import { joinCode } from './join';
import { keep, kept, take } from './keep';
import { clearNotice, notice } from './notice';
import { party, type Player } from './party';
import { phones } from './phone';
import { golfBoard } from './venues/golfBoard';
import { putter } from './venues/golfFlight';
import { golfGame } from './venues/golfGame';
import { golfMatch, type Match } from './venues/golfMatch';
import type { Strike } from './venues/golfSwing';
import { golfMenu } from './venues/golfMenu';
import { holes, loadHole } from './venues/holes';

// Stop here for good, without more errors.
const stop = () => new Promise<never>(() => undefined);
const reload = (name: string) => ({
  name,
  press: () => {
    location.reload();
  },
});
// A phone that opened the computer's page.
if (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600) {
  notice('Open this on a computer', 'Then join with your phone');
  await stop();
}
if (!document.createElement('canvas').getContext('webgl2')) {
  notice('This browser can’t run the game', 'Try Chrome, Edge, Firefox or Safari');
  await stop();
}

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
canvas.addEventListener('webglcontextlost', () => {
  notice('The graphics stopped', 'Your round is saved', reload('Reload'));
});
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

const ids = Object.keys(holes),
  address = new URL(location.href),
  asked = address.searchParams.get('hole') ?? '',
  playing = Object.hasOwn(holes, asked) ? asked : ids[0];
// Who is here and how far they have got, carried from page to page.
const people = party((kept('party') ?? undefined) as Player[] | undefined),
  match = golfMatch((kept('match') ?? undefined) as Match | undefined);
// Another hole was asked for, so the round stops here.
if (match.hole() !== playing && !['lobby', 'pick'].includes(match.match.stage))
  Object.assign(match.match, { stage: 'pick', entries: [], turn: undefined });
function save() {
  keep('party', people.all());
  keep('match', match.match);
}

// The last frame of the page before, to look at while this one loads.
const cover = document.querySelector<HTMLImageElement>('#cover')!,
  still = take('still');
if (typeof still === 'string') cover.src = still;
window.addEventListener('pagehide', () => {
  save();
  // Last, since it may be too big to keep.
  keep('still', snapshot());
});
// Set once there is a frame to take.
let snapshot = () => still;

// There is no hole to play until its scenery is ready. People can come and go before then.
let game: ReturnType<typeof golfGame> | undefined = undefined;
// Every hole starts from a fresh page, which frees all that the last one used.
function openHole(id: string) {
  const { name, par } = menu.card(id) ?? {};
  link.show({ loading: { number: ids.indexOf(id), name, par } });
  save();
  address.searchParams.set('hole', id);
  location.replace(address);
}
const menu = golfMenu(playing, openHole, playHoles, nine);
menu.nine(match.match.nine);
function nine(on: boolean) {
  match.match.nine = on;
  menu.nine(on);
  changed();
}
function start() {
  if (match.match.stage !== 'lobby' || !people.leader()) return;
  match.match.stage = 'pick';
  changed();
}
// Play from this hole: all nine, or only this one, as for practice.
function playHoles(id = menu.chosen()) {
  if (!game || match.match.stage !== 'pick' || !people.leader()) return;
  const [, ...course] = ids,
    at = course.indexOf(id);
  game.begin(match.match.nine && at >= 0 ? [...course.slice(at), ...course.slice(0, at)] : [id]);
  save();
  openMatch();
}
// Go to the hole the match is at.
function openMatch() {
  if (match.hole() !== playing) menu.open(match.hole());
  else {
    game?.enter();
    game?.play.goToBall();
  }
}
// Leave the look around for the tee.
function goToTee() {
  if (match.match.stage === 'play' && game?.play.touring()) game.play.goToBall();
}
function changed() {
  save();
  game?.changed();
  board.people();
}
function toLobby() {
  Object.assign(match.match, { stage: 'lobby', entries: [], turn: undefined });
  people.forget();
  game?.play.tour();
  changed();
}

// Stop here, and show how everyone did, if there is anything to show.
function endRound() {
  if (match.match.entries.some(({ scores }) => Object.keys(scores).length)) {
    match.match.stage = 'final';
    changed();
  } else toLobby();
}

const board = golfBoard(people, match, {
  start,
  skip: () => game?.skip(),
  restart: () => game?.restart(),
  next: () => game?.next(),
  lobby: toLobby,
  end: endRound,
  remove(id) {
    link.remove(id);
  },
});
document.querySelector('#next')!.addEventListener('click', () => game?.next());

const shot = document.querySelector<HTMLElement>('#shot')!,
  readings = document.querySelector<HTMLElement>('#phone')!,
  showCode = joinCode();
let offline = 0;
const link = phones(readings, {
  open(code) {
    clearTimeout(offline);
    offline = 0;
    clearNotice();
    showCode(code);
  },
  closed() {
    // Most drops are over before anyone would notice.
    offline ||= window.setTimeout(() => {
      notice('Reconnecting…', match.match.stage === 'lobby' ? '' : 'Your round is saved');
    }, 2500);
  },
  refused(reason) {
    if (reason === 'elsewhere')
      notice('Open in another tab', 'The game moved there', reload('Play here'));
    else if (reason === 'old') notice('There is a new version', '', reload('Reload'));
    else notice('The server is full', 'Try again in a few minutes', reload('Try again'));
  },
  roster(phones) {
    people.sync(phones);
    changed();
  },
  left(id) {
    people.leave(id);
    match.leave(id);
    people.forget((each) => !!match.entry(each));
    if (match.match.stage !== 'lobby' && !people.all().some(({ gone }) => !gone)) toLobby();
    else changed();
  },
  // Line up a phone however it is held, but wait for it to settle.
  align(slot) {
    if (!game || game.who()?.slot !== slot) return;
    game.club.calibrate(link.pose(slot));
    game.club.wait();
    swings?.calibrated();
  },
  action(slot, action) {
    const player = people.at(slot);
    if (player) act(action as Action, player);
  },
  motion(slot, motion, late) {
    // Swings from anyone else do nothing.
    if (!game || game.who() !== people.at(slot)) return;
    const strike = game.club.read(link.pose(slot), motion);
    if (strike) hit(strike, late);
    swings?.motion(motion);
  },
});
function act(action: Action, player: Player) {
  const leads = player === people.leader() || (player === game?.who() && !match.group());
  switch (action.do) {
    case 'hand':
      // Said once, often before there is a hole to play.
      player.left = action.left === true;
      if (player === game?.who()) game.club.hand(player.left);
      save();
      break;
    case 'start':
      if (leads) start();
      break;
    case 'pick':
      if (!leads || match.match.stage !== 'pick') break;
      if (action.nine !== undefined) nine(action.nine === true);
      if (action.hole !== undefined) menu.choose(action.hole);
      break;
    case 'play':
      if (leads && match.match.stage === 'pick') playHoles();
      else if (leads || player === game?.who()) goToTee();
      break;
    case 'skip':
      if (leads) game?.skip();
      break;
    case 'restart':
      if (leads && match.match.stage === 'play') game?.restart();
      break;
    case 'next':
      if (leads) game?.next();
      break;
    case 'end':
      if (leads && ['play', 'scores'].includes(match.match.stage)) endRound();
      break;
    case 'lobby':
      if (leads && match.match.stage === 'final') toLobby();
      break;
    default:
      // Every phone says these by itself. Anything else is someone playing.
      if (player === game?.who() && !['hello', 'showing'].includes(action.do)) goToTee();
      game?.act(action, player);
  }
}
// Real swings to tune swing detection and the club's path against.
const swings = import.meta.env.DEV
  ? (await import('./recorder')).recorder([
      ['Full swing', 5],
      ['Half swing', 5],
      ['Putt', 5],
      ['Small wiggles over the ball, no swing', 3],
    ])
  : undefined;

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
const playable = golfGame(scene, hole, camera, focus, people, match, {
  send(state, slot) {
    link.show(state, slot);
    if (state.group) board.show(state.group, playable.showing());
  },
  splash: (...where) => splash?.(...where),
  save,
  open: openMatch,
});
const { play, club } = playable;
// Carry on with a hole already under way, after a short look at it if it is not.
let intro = match.match.entries.some(({ strokes, done }) => strokes || done) ? 0 : 10;
if (match.match.stage === 'play') playable.enter();
play.tour();
// Clear the screen for the menu while the scenery loads.
playable.frame(0);
const scenery = await environment(renderer, scene, camera, hole.venue, {
  time: hole.time ?? 8 * 60 + 30,
  haze: hole.haze ?? usualHaze,
  clouds: hole.clouds ?? 0.2,
  cloudBase: hole.cloudBase,
});
const { draw } = scenery;
splash = scenery.splash;

game = playable;
// Say how things stand to phones that have been waiting.
playable.greet();
changed();

function hit(strike: Strike, late = 0) {
  if (!game?.strike(strike, late)) return;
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
  const { club, full } = playable.round().stance();
  if (play.finished()) playable.next();
  else if (club === putter) hit({ backswing: 60, speed: full, aim: 0, curve: 0 });
  else hit(samples[nextSample++ % samples.length]);
}

// In development, play without a phone, as someone who is not there.
function takeOver() {
  if (import.meta.env.DEV && !people.all().length) {
    people.sync([{ slot: -1, id: 'nobody', name: 'Nobody', connected: true }]);
    match.match.stage = 'pick';
    playHoles(playing);
  }
  goToTee();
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
    playable.step(...steps[key]);
  }
  if (repeat) return;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const by = key === 'ArrowLeft' ? -1 : 1;
    if (match.match.stage === 'pick') menu.step(by);
    else if (!play.touring()) playable.route(by);
  }
  if (key === 'Escape') board.menu();
  // On a button, Space presses it.
  if (key === ' ' && play.finished() && !match.group() && !(target instanceof HTMLButtonElement))
    playable.restart();
  // How well the phone is getting through, and what the last swing measured.
  if (key === 'i') readings.hidden = shot.hidden = !readings.hidden;
  if (!import.meta.env.DEV) return;
  if (key === '[' || key === ']') menu.step(key === '[' ? -1 : 1);
  // Views on keys 1 to 5. Key 6 returns to the ball, and 0 shows off the hole.
  const view = hole.views[Number(key) - 1];
  if (view) play.look(...view);
  if (key === '6') play.goToBall();
  if (key === '0') {
    intro = Infinity;
    play.tour();
  }
  if (key === 'p') playable.setMode('practice');
  if (key === 'r') swings?.toggle();
  if (key === 't') {
    takeOver();
    sample();
  }
});

// The first frames are slow and still finding their light, so hold still and show nothing.
let unseen = 3,
  previous = performance.now();
renderer.setAnimationLoop((time) => {
  const delta = unseen ? 0 : Math.max(0, time - previous) / 1000;
  previous = time;
  const likely = link.predict(playable.who()?.slot ?? -1, time);
  if (likely) club.draw(likely, delta);
  intro -= delta;
  if (intro <= 0) goToTee();
  play.update(delta);
  playable.frame(delta);
  menu.show(match.match.stage === 'pick');
  draw(time, focus, club.hands, play.next());
  if (unseen && !--unseen) {
    canvas.classList.add('ready');
    snapshot = () => {
      // The canvas is empty between frames.
      draw(performance.now(), focus, club.hands, play.next());
      return canvas.toDataURL('image/jpeg', 0.85);
    };
  }
});
