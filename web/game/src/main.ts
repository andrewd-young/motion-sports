import type { GroupAction, State } from 'shared/group';
import type { Phone } from 'shared/socket';
import { isSport, sportIds, sports, type SportId } from 'shared/sports';
import * as THREE from 'three';
import { board } from './board';
import { derby } from './derby/game';
import type { dev } from './dev';
import { golf } from './golf';
import { environment } from './graphics/environment';
import { graphicsSetting } from './graphicsSetting';
import { joinCode } from './join';
import { keep, kept, take } from './keep';
import { clearNotice, notice } from './notice';
import { party, type Player } from './party';
import { phones } from './phone';
import { session } from './session';
import type { Scene, Sport, SportContext } from './sport';

const create: Record<SportId, (context: SportContext) => Sport> = { golf, derby };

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
  notice('The graphics stopped', 'Your game is saved', reload('Reload'));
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

const address = new URL(location.href),
  asked = address.searchParams.get('sport'),
  id = isSport(asked) ? asked : sportIds[0];
document.body.classList.add(id);

// Who is here and how far they have got, carried from page to page.
const people = party((kept('party') ?? undefined) as Player[] | undefined),
  last = kept('match') as { sport: SportId; match: unknown } | null,
  // Set if this page was opened by picking its sport.
  picked = take('picked') as { practice: boolean } | null;
let saving = true;
function save() {
  if (!saving) return;
  keep('party', people.all());
  keep('match', { sport: id, match: sport.match.match });
}

// The last frame of the page before, to look at while this one loads.
const cover = document.querySelector<HTMLImageElement>('#cover')!,
  still = take('still');
cover.src = typeof still === 'string' ? still : sports[id].picture;
window.addEventListener('pagehide', () => {
  save();
  // Last, since it may be too big to keep.
  if (saving) keep('still', snapshot());
});
// Set once there is a frame to take.
let snapshot = () => still;

// There is nothing to play until the scenery is ready. People can come and go before then.
let place: Scene | undefined = undefined,
  splash: Awaited<ReturnType<typeof environment>>['splash'] = undefined,
  relight: SportContext['relight'] = () => () => undefined,
  // Whether everyone is still to be told of a change.
  stale = true;
function changed() {
  save();
  stale = true;
  // There are no frames yet to do it in.
  if (!place) tell();
}
// Every page starts afresh, which frees all that the last one used.
function leave(query: Record<string, string>, loading: NonNullable<State['loading']>) {
  link.show({ loading } satisfies State);
  save();
  const to = new URL(address.pathname, address);
  // An hour that was asked for lasts.
  const time = address.searchParams.get('time');
  if (time) to.searchParams.set('time', time);
  for (const [name, value] of Object.entries(query)) to.searchParams.set(name, value);
  location.replace(to);
}

const focus = new THREE.Vector3();
const sport = create[id]({
  scene,
  camera,
  focus,
  party: people,
  saved: last?.sport === id ? last.match : undefined,
  send: (state, slot) => {
    link.show(state, slot);
  },
  changed,
  advance: () => {
    game.advance();
  },
  begin: () => {
    game.begin();
  },
  go: () => {
    game.go();
  },
  leave: (query, loading) => {
    leave({ sport: id, ...query }, { sport: id, ...loading });
  },
  splash: (...where) => splash?.(...where),
  relight: (time) => relight(time),
  lined: () => tools?.lined(),
  note: (text) => tools?.note(text),
});
const game = session(id, sport, people, {
  changed,
  open(to, practice) {
    const { name } = sports[to];
    keep('picked', { practice });
    leave(
      { sport: to, ...(practice && { practice: '' }) },
      { sport: to, title: name, detail: practice ? 'Practice' : 'Loading' },
    );
    // The view from here says nothing about there.
    saving = false;
  },
});
// What only someone working on the game needs. Players never see it.
let tools: ReturnType<typeof dev> | undefined = undefined;
const show = board(
  people,
  {
    ...game,
    remove: (id) => {
      if (!tools?.remove(id)) link.remove(id);
    },
  },
  () => sport.table?.(),
);

const showCode = joinCode();
let offline = 0,
  roster: readonly Phone[] = [];
function gather() {
  people.sync([...roster, ...(tools?.standIns() ?? [])]);
  game.people();
}
const link = phones({
  open(code) {
    clearTimeout(offline);
    offline = 0;
    clearNotice();
    showCode(code);
  },
  closed() {
    // Most drops are over before anyone would notice.
    offline ||= window.setTimeout(() => {
      notice('Reconnecting…', game.stage() === 'lobby' ? '' : 'Your game is saved');
    }, 2500);
  },
  refused(reason) {
    if (reason === 'elsewhere')
      notice('Open in another tab', 'The game moved there', reload('Play here'));
    else if (reason === 'old') notice('There is a new version', '', reload('Reload'));
    else notice('The server is full', 'Try again in a few minutes', reload('Try again'));
  },
  roster(phones) {
    roster = phones;
    gather();
  },
  left(id) {
    game.left(id);
    game.people();
  },
  align(slot) {
    if (game.who()?.slot === slot) place?.align(link.pose(slot));
  },
  action(slot, given) {
    const player = people.at(slot),
      action = given as GroupAction;
    if (!player) return;
    if (action.do === 'hello') {
      tell(slot);
      place?.hello(slot);
    } else game.act(action, player);
  },
  motion(slot, motion, late) {
    if (!place || game.who() !== people.at(slot)) return;
    place.motion(link.pose(slot), motion, late);
    tools?.motion(motion);
  },
});

// Say how things stand to everyone, or to one phone that asks.
function tell(slot?: number) {
  const group = game.group();
  if (slot === undefined) show.show(group, place?.showing());
  // Until there is something to play, phones wait on what is loading.
  if (place || (group.stage === 'lobby' && !picked))
    link.show({ group, ...place?.more?.() } satisfies State, slot);
}
window.addEventListener('keydown', ({ key, metaKey, ctrlKey }) => {
  if (key === 'Escape' && !metaKey && !ctrlKey) show.menu();
});
if (import.meta.env.DEV) tools = (await import('./dev')).dev(game, link, id, gather);
gather();

// Building a place holds the page up, so let this much be painted first.
await new Promise((resolve) => {
  const paint = () => requestAnimationFrame(() => setTimeout(resolve));
  cover.decode().then(paint, paint);
  // There are no frames in a tab out of sight.
  setTimeout(resolve, 1500);
});
const built = await sport.load(),
  scenery = await environment(renderer, scene, camera, built.venue, built.weather);
splash = scenery.splash;
// Hold a picture of the old light over the page while the new is worked out, then fade it away.
relight = (time) => {
  const old = document.createElement('canvas');
  old.id = 'dissolve';
  old.width = canvas.width;
  old.height = canvas.height;
  // The canvas is empty between frames.
  scenery.draw(performance.now(), focus, built.hands, built.next());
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
const paced = graphicsSetting(
  document.querySelector<HTMLSelectElement>('#graphics')!,
  scenery.setQuality,
  () => built.showing().swing,
);
place = built;
void tools?.ready(built);
if (picked) game.open(id, picked.practice);
game.ready(place);
place.hello();
tell();

const refresh = 1;
// The first frames are slow and still finding their light, so hold still and show nothing.
let unseen = 3,
  previous = performance.now(),
  touring = true,
  // Seconds since everyone was last told. Told again now and then, in case it was lost.
  age = 0;
renderer.setAnimationLoop((time) => {
  const delta = unseen ? 0 : Math.max(0, time - previous) / 1000;
  previous = time;
  if (!unseen) paced(1000 * delta);
  // Before the sport says more, since a phone forgets its last turn when a new one starts.
  age += delta;
  if (stale || age > refresh || touring !== built.touring()) {
    stale = false;
    age = 0;
    touring = built.touring();
    tell();
  }
  built.frame(delta, link.predict(game.who()?.slot ?? -1, time), time);
  const draw = (at: number) => {
    scenery.draw(at, focus, built.hands, built.next());
  };
  draw(time);
  if (unseen && !--unseen) {
    canvas.classList.add('ready');
    snapshot = () => {
      // The canvas is empty between frames.
      draw(performance.now());
      return canvas.toDataURL('image/jpeg', 0.85);
    };
  }
});
