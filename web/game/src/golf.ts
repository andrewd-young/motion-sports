import type { Action } from 'shared/golf/messages';
import { shortPar, toPar } from 'shared/golf/words';
import { usualHaze } from './graphics/daylight';
import type { Scene, Sport, SportContext } from './sport';
import { askedTime } from './time';
import { golfGame } from './venues/golfGame';
import { golfMatch, type Match } from './venues/golfMatch';
import { golfMenu } from './venues/golfMenu';
import type { Strike } from './venues/golfSwing';
import { holes, loadHole } from './venues/holes';

const ids = Object.keys(holes),
  [range, first] = ids;
const numbered = (id: string) => ids.indexOf(id),
  named = (id: string) => (numbered(id) ? `Hole ${numbered(id)}` : 'Practice');

export function golf(context: SportContext): Sport {
  const {
    scene,
    camera,
    focus,
    party,
    send,
    changed,
    advance,
    begin,
    go,
    leave,
    splash,
    lined,
    note,
  } = context;
  const query = new URLSearchParams(location.search),
    asked = query.get('hole') ?? '',
    playing = Object.hasOwn(holes, asked) ? asked : query.has('practice') ? range : first;
  const match = golfMatch((context.saved ?? undefined) as Match | undefined),
    state = match.match;
  // Nobody is playing any more, and a hole is to be picked.
  const stop = () => {
    Object.assign(state, {
      stage: 'pick',
      practice: false,
      entries: [],
      turn: undefined,
      hitter: undefined,
    });
  };
  // Another hole was asked for, so the round stops here.
  if (match.hole() !== playing && !['lobby', 'pick'].includes(state.stage)) stop();
  // The practice hole is not one to pick.
  if (playing === range && state.stage === 'pick') state.stage = 'lobby';

  // What is known of this hole before it has loaded, and the game on it after.
  let par = state.pars[playing] ?? 0,
    playable: ReturnType<typeof golfGame> | undefined,
    // The holes to play next.
    order: readonly string[] = state.order;

  // Every hole starts from a fresh page, which frees all that the last one used.
  const menu = golfMenu(
    playing,
    (id) => {
      const { name, par } = menu.card(id) ?? {};
      leave(
        { hole: id },
        {
          title: name ?? named(id),
          detail: name ? `${named(id)} · Par ${par}` : 'Loading',
        },
      );
    },
    playHoles,
    nine,
  );
  menu.nine(state.nine);
  function nine(on: boolean) {
    state.nine = on;
    menu.nine(on);
    changed();
  }
  // Play from this hole: all nine, or only this one.
  function playHoles(id = menu.chosen()) {
    if (!playable || state.stage !== 'pick' || !party.leader()) return;
    const [, ...course] = ids,
      at = course.indexOf(id);
    order = state.nine && at >= 0 ? [...course.slice(at), ...course.slice(0, at)] : [id];
    begin();
  }
  // Choose a hole, looking around the one on show.
  function pick() {
    if (playing === range) {
      stop();
      party.forget();
      menu.open(first);
    } else {
      state.stage = 'pick';
      playable?.play.tour();
    }
    changed();
  }
  // Leave the look around for the tee.
  function goToTee() {
    if (state.stage === 'play' && playable?.play.touring()) playable.play.goToBall();
  }
  function onward() {
    if (!match.last()) {
      match.onward();
      go();
    } else if (state.order.length > 1) begin();
    // Alone, and only for the one hole.
    else pick();
  }

  async function load(): Promise<Scene> {
    const hole = await loadHole(playing);
    par = hole.par;
    const game = golfGame(scene, hole, camera, focus, party, match, {
      send,
      splash,
      changed,
      advance,
    });
    const { play, club } = game;
    playable = game;
    // Carry on with a hole already under way, after a short look at it if it is not.
    let intro = state.entries.some(({ strokes, done }) => strokes || done) ? 0 : 10;
    play.tour();
    // Clear the screen for the menu while the scenery loads.
    game.frame(0);

    const hit = (strike: Strike, late: number) => {
      if (game.strike(strike, late) && import.meta.env.DEV) note(measured(strike));
    };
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
      take: (entry) => {
        game.take(match.entry(entry?.id));
      },
      phase() {
        const phase = game.phase();
        return phase === 'ready' || phase === 'moving' ? phase : 'over';
      },
      clear: game.clear,
      tour: () => {
        play.tour();
      },
      play: () => {
        play.goToBall();
      },
      touring: () => play.touring(),
      refresh() {
        game.refresh();
      },
      hello(slot) {
        game.hello(slot);
      },
      more: () => ({ course: game.course() }),
      showing: game.showing,
      hand(left) {
        club.hand(left);
      },
      // However it is held, but wait for it to settle.
      align(pose) {
        club.calibrate(pose);
        club.wait();
        lined();
      },
      motion(pose, motion, late) {
        const strike = club.read(pose, motion);
        if (strike) hit(strike, late);
      },
      frame(delta, likely) {
        if (likely) club.draw(likely, delta);
        intro -= delta;
        if (intro <= 0) goToTee();
        play.update(delta);
        game.frame(delta);
        menu.show(state.stage === 'pick');
      },
      tools: import.meta.env.DEV
        ? async () =>
            (await import('./venues/golfTools')).golfTools(hole, game, menu, {
              // Start on the hole on show, or get on with it.
              play() {
                if (state.stage === 'pick') playHoles(playing);
                goToTee();
              },
              goToTee,
              // Keep showing the hole off.
              linger() {
                intro = Infinity;
                play.tour();
              },
            })
        : undefined,
    };
  }

  return {
    match: {
      ...match,
      begin: (people) => {
        match.begin(people, order);
      },
      arrive: (people) => {
        match.arrive(people, par);
      },
    },
    describe() {
      const { order, at, stage } = state,
        several = order.length > 1;
      // The last hole may have been left before anyone finished it.
      const played = order.filter((id) => state.entries.some(({ scores }) => id in scores)),
        total = played.reduce((all, id) => all + state.pars[id], 0);
      return {
        at: stage === 'pick' || !several ? named(playing) : `Hole ${at + 1} of ${order.length}`,
        heading:
          stage === 'final' && several
            ? `${played.length} ${played.length === 1 ? 'hole' : 'holes'} · Par ${total}`
            : `${named(playing)} · Par ${par}`,
        late: several ? 'Next hole' : 'Next round',
        standings: match.standings().map(({ id, strokes, over, holes, done, place, tied }) => ({
          id,
          place,
          tied,
          score: holes ? shortPar(over) : '–',
          detail: holes ? `${strokes}` : '',
          summary: holes ? `${strokes} strokes · ${toPar(over, 0)}` : '',
          note: done === 'picked up' ? 'Picked up' : done ? 'In the hole' : '',
          finished: !!done,
        })),
      };
    },
    table() {
      const { order, pars, at, stage } = state;
      const played = order.slice(0, stage === 'scores' ? at + 1 : order.length);
      return {
        title: `After ${named(order[at]).toLowerCase()}`,
        columns: ['Hole', ...order.map((id) => `${numbered(id)}`), 'Total', '+/−'],
        now: at + 1,
        under: [
          'Par',
          ...order.map((id) => `${pars[id] ?? ''}`),
          `${Object.values(pars).reduce((all, par) => all + par, 0)}`,
          '',
        ],
        rows: match.standings().map(({ id, strokes, over }) => ({
          id,
          cells: [
            ...order.map((hole) => {
              const score = match.entry(id)?.scores[hole];
              if (score === undefined) return played.includes(hole) ? '–' : '';
              return score < pars[hole] ? { good: `${score}` } : `${score}`;
            }),
            `${strokes}`,
            shortPar(over),
          ],
        })),
      };
    },
    open() {
      if (state.practice) {
        order = [range];
        begin();
      } else pick();
    },
    onward,
    travel() {
      if (match.hole() === playing) return false;
      menu.open(match.hole());
      return true;
    },
    act(given, from, leads) {
      const action = given as Action,
        turn = state.stage === 'play' && from.id === state.turn;
      switch (action.do) {
        case 'pick':
          if (!leads || state.stage !== 'pick') break;
          if (action.nine !== undefined) nine(action.nine === true);
          if (action.hole !== undefined) menu.choose(action.hole);
          break;
        case 'play':
          if (leads && state.stage === 'pick') playHoles();
          else if (leads || turn) goToTee();
          break;
        default:
          // Every phone says this by itself. Anything else is someone playing.
          if (turn && action.do !== 'showing') goToTee();
          playable?.act(action, from);
      }
    },
    load,
  };
}

// What the last swing measured, for working on it.
function measured({ aim, curve, speed, backswing }: Strike) {
  const name = (value: number, right: string, left: string) =>
    Math.abs(value) < 0.5 ? [] : [`${value > 0 ? right : left} ${Math.abs(value).toFixed(0)}°`];
  const shape =
    [...name(aim, 'Right', 'Left'), ...name(curve, 'Slice', 'Hook')].join(' · ') || 'Straight';
  return `${shape} · ${speed.toFixed(0)}°/s · ${backswing.toFixed(0)}° backswing`;
}
