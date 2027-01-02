import type { Action } from 'shared/golf/messages';
import { usualHaze } from './graphics/daylight';
import { keep, take } from './keep';
import { recorder } from './recorder';
import type { Sport, SportContext } from './sport';
import { askedTime } from './time';
import { testSwing } from './testSwing';
import { golfCourse } from './venues/golfCourse';
import { putter } from './venues/golfFlight';
import { golfGame } from './venues/golfGame';
import { golfMenu } from './venues/golfMenu';
import type { Strike } from './venues/golfSwing';
import { clubPose, strokeKeys, strokes } from './venues/golfTestSwings';
import { holes, loadHole } from './venues/holes';

export async function golf({
  scene,
  camera,
  focus,
  send,
  test: feed,
  splash,
  showCode,
  phoneHere,
  painted,
  pose,
}: SportContext): Promise<Sport> {
  const address = new URL(location.href),
    asked = address.searchParams.get('hole') ?? '',
    playing = Object.hasOwn(holes, asked) ? asked : Object.keys(holes)[0];
  // Whether to go on to the tee after a short look at the hole, as between holes of a round.
  // Otherwise the camera shows it off until someone plays.
  let goingOn = take('going on') === true,
    // Whether the scenery is ready.
    ready = false;
  // Every hole starts from a fresh page, which frees all that the last one used.
  const openHole = (id: string, going: boolean) => {
    send({ loading: true });
    keep('going on', going);
    address.searchParams.set('hole', id);
    location.replace(address);
  };
  // Every way of leaving the tour for the tee comes through here. Until the scenery is
  // ready, it only asks to go on.
  let startPlay = () => {
    goingOn = true;
  };
  const course = golfCourse(Object.keys(holes), playing),
    menu = golfMenu(playing, openHole, () => {
      startPlay();
    });
  const nextHole = () => {
    menu.open(course.next, true);
  };
  document.querySelector('#next')!.addEventListener('click', nextHole);
  await painted;
  const hole = await loadHole(playing);
  const game = golfGame(scene, hole, camera, focus, send, splash, course, nextHole);
  const { play, club } = game;
  play.tour();
  // Clear the screen for the menu while the scenery loads.
  game.frame(0, phoneHere);
  const shot = document.querySelector<HTMLElement>('#shot')!;
  // Seconds to show off the hole before going on, and how many of them are left.
  let intro = 10;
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
  // Swings to try without a phone. Each goes through all that a real one does.
  const test = testSwing(feed, clubPose);
  let chosen = 0;
  function swingTest() {
    takeOver();
    if (play.finished()) game.restart();
    if (test.playing() || !play.ready()) return;
    game.swing();
    const { club, full } = play.round.stance();
    // A putt goes back in proportion to its speed, as recorded ones did.
    test.play(
      club === putter ? strokeKeys(Math.max(8, 0.24 * full), full) : strokes[chosen].keys,
      test.stop,
    );
  }
  function chooseTest() {
    chosen = (chosen + 1) % strokes.length;
    shot.hidden = false;
    shot.textContent = `T: ${strokes[chosen].name}`;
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
    if (!ready || metaKey || ctrlKey) return;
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
    if (key === 't') swingTest();
    if (key === 'T') chooseTest();
  });

  return {
    venue: hole.venue,
    weather: {
      time: askedTime() ?? hole.time ?? 8 * 60 + 30,
      sunTurn: hole.sunTurn,
      haze: hole.haze ?? usualHaze,
      clouds: hole.clouds ?? 0.2,
      cloudBase: hole.cloudBase,
    },
    hands: club.hands,
    next: () => play.next(),
    connect() {
      // More may be joining, so leave the tour until someone plays.
      if (!play.touring()) play.goToBall();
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
      const asked = action as Action;
      // Every phone says these by itself. Anything else is someone playing.
      if (asked.do !== 'hello' && asked.do !== 'showing') startPlay();
      game.act(asked);
    },
    motion(motion, late) {
      const strike = club.read(pose, motion);
      if (strike) hit(strike, late);
      swings.motion(motion);
    },
    frame(delta, likely, connected) {
      if (!ready) {
        ready = true;
        startPlay = () => {
          if (play.touring()) play.goToBall();
        };
      }
      if (likely) club.draw(likely, delta);
      intro -= delta;
      if (goingOn && intro <= 0 && !menu.choosing()) startPlay();
      play.update(delta);
      game.frame(delta, connected);
      menu.show(play.touring());
    },
  };
}
