import type { Quaternion } from 'shared/motion';
import { golfDial, paceName, share, speedBar } from 'shared/golf/dial';
import {
  fullBackswing,
  sizes,
  type Action,
  type GroupState,
  type HoleMap,
  type Mode,
  type Practice,
  type Screen,
  type ShotState,
  type State,
} from 'shared/golf/messages';
import {
  about,
  clubName,
  curveName,
  distance,
  isWood,
  missedBy,
  nextName,
  ordinal,
  placeName,
  practiceKey,
  roundScore,
  scoreName,
  shortPar,
  swingName,
  toPar,
  turnName,
  windSpeed,
} from 'shared/golf/words';
import { badge, nameTag, possessive } from 'shared/party';
import { finish } from './aim';
import { liftDetector } from './lift';
import { aimMap } from './map';

const find = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const write = (selector: string, text: string) => {
  const element = find(selector);
  if (element.textContent !== text) element.textContent = text;
};
const press = (selector: string, action: () => void) => {
  find(selector).addEventListener('click', action);
};

// The number on an iron or a wood, or the initials of any other club.
const clubMark = (name: string) =>
  /^\d+/.exec(name)?.[0] ??
  name
    .split(' ')
    .map((word) => word[0]!.toUpperCase())
    .join('');

// How long the player's own choice stands before the game's word is taken for it.
const trust = 1000;
// Milliseconds between turns sent while a button is held. The game smooths over them.
const often = 50;
// Milliseconds to believe that the game is only loading a hole.
const loadsWithin = 30_000;

export type Choice = Partial<Pick<ShotState, 'club' | 'goal' | 'turn'>>;

// Golf's screens. The game keeps the state of play, and these show it and ask for changes.
export function golf(send: (action: Action) => void, changed: () => void, closeMenu: () => void) {
  let hole: HoleMap | undefined,
    sent: ShotState | undefined,
    // The player's choices, shown at once while the game catches up.
    choice: Choice = {},
    settle = 0,
    mapping = false,
    practice: Practice | undefined,
    seen: string | undefined,
    // Strokes when the last result was dealt with, and whether one is waiting to be read.
    counted: number | undefined,
    landed = false,
    shown: Screen | undefined,
    group: GroupState | undefined,
    // Which of the room's phones this is.
    slot = -1,
    // Whether this player has yet to answer that it is their turn.
    called = false,
    // Whether the turn came back because they asked for it.
    redoing = false,
    // Which of the host's buttons was tapped once, and does its work on the next tap.
    sure: 'restart' | 'end' | undefined,
    // The hole number tapped, until the game shows it.
    picked: number | undefined,
    // When the game left for another hole, until it is back, and for which.
    left = -Infinity,
    leaving: State['loading'];
  const lift = liftDetector(),
    dial = golfDial(find('#dial')),
    setSpeed = speedBar(find('#speed')),
    map = aimMap((to) => {
      choice = {};
      send({ do: 'aim', to });
    });

  function current(): ShotState | undefined {
    if (!sent) return;
    const { club = sent.club, turn = sent.turn } = choice;
    // Another club's distances are not known until the game sends them.
    const distances = club === sent.club ? sent.distances : [];
    return { ...sent, club, turn, distances, target: finish(sent, turn, sent.meant) };
  }
  // Show a choice at once, and send it unless a newer one is about to follow.
  function aim(change: Choice, sending = true) {
    choice = { ...choice, ...change };
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      choice = {};
      changed();
    }, trust);
    if (sending) send({ do: 'aim', ...change });
    changed();
  }
  const mode = (mode: Mode) => {
    send({ do: 'mode', mode });
  };

  const loading = () => performance.now() - left < loadsWithin;
  const me = () => group?.people.find((each) => each.connected && each.slot === slot),
    person = (number?: number) => group?.people.find((each) => each.number === number),
    standing = () => group?.standings.find(({ number }) => number === me()?.number),
    leads = () => !!group && group.leader === me()?.number,
    mine = () => !!group && group.stage === 'play' && group.turn === me()?.number,
    alone = () => !!group && group.standings.length < 2;
  function name(): Exclude<Screen, 'blocked'> | undefined {
    if (!group || !me() || loading()) return;
    const { stage } = group;
    if (stage === 'pick') return leads() ? 'pick' : 'lobby';
    if (stage === 'scores') return 'finished';
    if (stage !== 'play') return stage;
    // Until the ball has been looked at, nobody knows who is next.
    if (!mine() || (sent?.phase === 'stopped' && !alone())) return landed ? 'result' : 'watch';
    if (!sent || !hole) return;
    if (sent.phase === 'holed') return 'finished';
    if (sent.phase === 'moving') return 'grip';
    if (landed) return 'result';
    if (sent.mode !== 'choose') return practice ? 'practised' : 'grip';
    if (called) return 'turn';
    return mapping ? 'aim-map' : 'choose';
  }
  function setGroup(next: GroupState) {
    const wasMine = mine(),
      before = group;
    group = next;
    if (next.hole.number === picked) picked = undefined;
    if (mine() && !wasMine) {
      // Whatever was on show from the last turn is old.
      landed = mapping = false;
      called = !alone() && !redoing;
      redoing = false;
    }
    // On a new hole there is nothing left to read.
    if (before?.stage === 'play' && next.stage !== 'play') landed = false;
  }

  function drawClub(svg: Element, now: ShotState) {
    const name = clubName(now);
    svg.classList.toggle('putting', now.putting);
    svg.classList.toggle('driving', isWood(name));
    for (const mark of svg.querySelectorAll('text')) mark.textContent = clubMark(name);
  }
  // These need only the group.
  const gather = {
    lobby() {
      const { people, stage, leader } = group!,
        { number, name } = me()!;
      find('#lobby h1').replaceChildren(badge(number), nameTag(name));
      const first = person(leader)?.name ?? '';
      find('#lobby p').replaceChildren(
        ...(leads()
          ? [people.length > 1 ? `${people.length} players` : 'Others can join too']
          : [nameTag(first), stage === 'pick' ? ' is picking a hole' : ' starts the game']),
      );
      find('#lobby ul').replaceChildren(
        ...people.map(({ number, name, connected }) => {
          const line = document.createElement('li');
          line.append(badge(number), nameTag(name));
          line.classList.toggle('away', !connected);
          return line;
        }),
      );
      find('#start-game').hidden = !leads();
    },
    pick() {
      const { nine, hole } = group!,
        number = picked ?? hole.number;
      const [all, one] = document.querySelectorAll('#pick .hands button');
      all!.setAttribute('aria-pressed', `${nine}`);
      one!.setAttribute('aria-pressed', `${!nine}`);
      const title = document.createElement('b');
      title.textContent = number === hole.number ? hole.name : `Hole ${number}`;
      find('#picked').replaceChildren(
        title,
        number === hole.number ? `Par ${hole.par}` : 'Coming up',
      );
      [...find('#numbers').children].forEach((button, i) => {
        button.setAttribute('aria-pressed', `${i + 1 === number}`);
      });
    },
    watch() {
      const { turn, next, touring } = group!,
        player = mine() ? undefined : person(turn),
        row = standing();
      find('#whose').replaceChildren(...(player ? [badge(player.number)] : []));
      find('#watch h1').replaceChildren(
        ...(player ? [nameTag(possessive(player.name)), ' turn'] : ['One moment']),
      );
      const [when, score] = document.querySelectorAll('#watch dd');
      when!.textContent = !row
        ? 'Next hole'
        : row.done
          ? 'Hole finished'
          : next === me()!.number
            ? 'Next'
            : 'Soon';
      score!.textContent = row?.holes ? shortPar(row.over) : '–';
      find('#tee').hidden = !(leads() && touring);
    },
    final() {
      const { standings, people } = group!,
        row = standing();
      write(
        '#final h1',
        row?.place === 1
          ? row.tied
            ? 'Joint winner!'
            : 'You win!'
          : row
            ? `${ordinal(row.place)} place`
            : 'Final scores',
      );
      write(
        '#final p',
        row?.holes ? `${row.strokes} strokes · ${toPar(row.over, 0)}` : 'Nothing to count',
      );
      find('#final ol').replaceChildren(
        ...standings.flatMap((each) => {
          const player = people.find(({ number }) => number === each.number);
          if (!player) return [];
          const line = document.createElement('li'),
            place = document.createElement('small'),
            score = document.createElement('span');
          place.textContent = placeName(each);
          score.textContent = each.holes ? shortPar(each.over) : '–';
          score.className = 'score';
          line.append(place, badge(player.number), nameTag(player.name), score);
          return [line];
        }),
      );
      find('#new-round').hidden = find('#new-players').hidden = !leads();
    },
    finished() {
      const row = standing(),
        { hole, stage, standings } = group!,
        solo = alone();
      const round = solo ? sent?.round : undefined;
      if (row?.done) {
        write('#finished h1', row.done === 'holed' ? scoreName(row.now, hole.par) : 'Picked up');
        write(
          '#finished p',
          `${row.now} ${row.now === 1 ? 'stroke' : 'strokes'} · ${toPar(row.now, hole.par)}`,
        );
      } else {
        write('#finished h1', hole.name);
        write('#finished p', row ? 'Hole missed' : 'You join next hole');
      }
      write(
        '#round',
        round
          ? roundScore(round).join(' · ')
          : !solo && row?.holes
            ? `${ordinal(row.place)} of ${standings.length} · ${row.strokes} (${shortPar(row.over)})`
            : '',
      );
      write('#next-hole', solo ? nextName(round) : 'Next hole');
      find('#play-again').hidden = !solo;
      find('#next-hole').hidden = !solo && !(leads() && stage === 'scores');
    },
  };
  const paint: Record<
    Exclude<Screen, 'blocked' | keyof typeof gather>,
    (now: ShotState) => void
  > = {
    turn(now) {
      write('#turn p', `Stroke ${now.strokes + 1} · ${distance(now.toPin, now.putting)} to pin`);
    },
    choose(now) {
      write('#to-pin', `${distance(now.toPin, now.putting)} to pin`);
      const slopes = find('#slopes');
      slopes.hidden = !now.putting;
      slopes.setAttribute('aria-pressed', `${now.slopes}`);
      write('#slopes', now.slopes ? 'Slopes on' : 'Slopes');
      write('#club-name', clubName(now));
      drawClub(find('#choose .club'), now);
      const longer = find<HTMLButtonElement>('#longer'),
        shorter = find<HTMLButtonElement>('#shorter');
      longer.style.visibility = shorter.style.visibility = now.putting ? 'hidden' : '';
      longer.disabled = now.club <= 0;
      shorter.disabled = now.club >= now.clubs.length - 1;
      find('#reach').hidden = now.putting;
      // Until the game sends another club's distances, leave the last one's.
      const full = now.distances.at(-1);
      if (full) write('#reach', `Full swing ${about(full)}`);
      const turn = turnName(now.turn);
      write('#compass text', turn);
      // The marks are 15° apart, or 5° for a putt, where small turns matter most. Past the
      // last there is no room, so only the words go on.
      const lean = now.putting ? 3 * now.turn : now.turn;
      find('#compass g').style.rotate = `${Math.max(-75, Math.min(75, lean))}deg`;
      find('#left').setAttribute('aria-description', turn);
      find('#right').setAttribute('aria-description', turn);
      find('#straight').style.visibility = now.turn ? '' : 'hidden';
    },
    'aim-map'(now) {
      write('#map-distance', now.putting ? distance(now.meant, true) : about(now.meant));
      write('#map-shot', clubName(now));
      drawClub(find('#aim-map .club'), now);
      find('#wind').hidden = now.wind.speed < 0.5;
      write('#wind span', windSpeed(now.wind.speed));
      find('#wind svg').style.rotate = `${now.wind.toward}rad`;
      map.draw(now);
    },
    grip(now) {
      const moving = now.phase === 'moving',
        practising = now.mode === 'practice';
      find('#grip').classList.toggle('moving', moving);
      write(
        '#grip h1',
        moving ? 'On its way' : now.waiting ? 'Hold still' : practising ? 'Practice' : 'Swing',
      );
      write('#hold-on', now.waiting ? 'Grip it like a club' : 'Hold on tight');
      write(
        '#grip-shot',
        `${clubName(now)} · ${now.putting ? distance(now.meant, true) : about(now.meant)}`,
      );
      write('#switch', practising ? 'Play shot' : 'Practice first');
    },
    practised(now) {
      if (!practice) return;
      write('#practised h1', distance(practice.distance, now.putting));
      write('#practised p', missedBy(practice, now.putting));
      // How far back a putt goes does not matter, only its speed.
      find('#dial').toggleAttribute('hidden', now.putting);
      dial.back(practice.backswing);
      setSpeed(share(practice));
      find('#speed').setAttribute('aria-label', paceName(practice));
    },
    result({ last, putting }) {
      if (!last) return;
      find('#redo').hidden = group!.redo !== me()!.number;
      const { toPin, ended, penalty, putt, backswing, curve } = last;
      // The next shot is a putt from the green.
      write('#result h1', distance(toPin, putting));
      const pace = paceName(last);
      write(
        '#ended',
        `to pin${penalty ? ` · ${ended}, +1 stroke` : ''}${pace === 'Good power' ? '' : ` · ${pace}`}`,
      );
      find('#result .sheet').hidden = putt;
      if (putt) return;
      const size = sizes.reduce((best, size) =>
        Math.abs(fullBackswing * size - backswing) < Math.abs(fullBackswing * best - backswing)
          ? size
          : best,
      );
      const back = Math.min(1, backswing / fullBackswing);
      find('#went-back').setAttribute('stroke-dasharray', `${back} 9`);
      const bend = Math.max(-60, Math.min(60, 1.6 * curve));
      find('#flew').setAttribute('d', `M226 104Q226 54 ${226 + bend} 18`);
      find('#face').setAttribute('transform', `rotate(${0.6 * bend} 226 110)`);
      write('#swing-size', swingName(size));
      write('#shape', curveName(last));
    },
  };

  press('#longer', () => {
    aim({ club: current()!.club - 1 });
  });
  press('#shorter', () => {
    aim({ club: current()!.club + 1 });
  });
  press('#straight', () => {
    aim({ turn: 0 });
  });
  const around = (turn: number) => (turn > 180 ? turn - 360 : turn < -180 ? turn + 360 : turn);
  for (const [button, way] of [
    ['#left', -1],
    ['#right', 1],
  ] as const) {
    let sentAt = 0;
    whileHeld(find(button), {
      // On to the next whole step, which is finer for a putt.
      step() {
        const { turn, putting } = current()!,
          size = putting ? 0.5 : 1;
        aim({ turn: around(way * size * (Math.floor((way * turn) / size + 1e-6) + 1)) });
      },
      // Slowly at first, to stay easy to stop.
      glide(held, seconds) {
        const { turn, putting } = current()!,
          rate = putting ? Math.min(15, 2 + 6 * held) : Math.min(45, 5 + 18 * held),
          now = performance.now(),
          sending = now - sentAt >= often;
        if (sending) sentAt = now;
        aim({ turn: around(turn + way * rate * seconds) }, sending);
      },
    });
  }

  press('#slopes', () => {
    send({ do: 'slopes', on: !sent?.slopes });
  });
  press('#open-map', () => {
    mapping = true;
    map.open(current()!);
    changed();
  });
  press('#map-back', () => {
    mapping = false;
    aim(map.before());
  });
  press('#aim-here', () => {
    mapping = false;
    changed();
  });

  press('#practise', () => {
    mode('practice');
  });
  press('#swing', () => {
    mode('swing');
  });
  press('#switch', () => {
    mode(sent?.mode === 'practice' ? 'swing' : 'practice');
  });
  press('#leave', () => {
    mode('choose');
  });
  press('#practise-again', () => {
    practice = undefined;
    changed();
  });
  press('#for-real', () => {
    mode('swing');
  });
  press('#redo', () => {
    redoing = true;
    send({ do: 'redo' });
  });
  press('#next', () => {
    landed = false;
    changed();
  });
  for (const button of ['#next-hole', '#new-round'])
    press(button, () => {
      send({ do: 'next' });
    });
  press('#start-game', () => {
    send({ do: 'start' });
  });
  press('#play', () => {
    send({ do: 'play' });
  });
  press('#tee', () => {
    send({ do: 'play' });
  });
  press('#ready', () => {
    called = false;
    // Leave the look around the hole, if it is still going.
    if (group?.touring) send({ do: 'play' });
    changed();
  });
  press('#skip', () => {
    send({ do: 'skip' });
    closeMenu();
  });
  for (const what of ['restart', 'end'] as const)
    press(`#${what}`, () => {
      if (sure !== what) {
        sure = what;
        changed();
        return;
      }
      send({ do: what });
      closeMenu();
    });
  press('#new-players', () => {
    send({ do: 'lobby' });
  });
  const [all, one] = document.querySelectorAll('#pick .hands button');
  all!.addEventListener('click', () => {
    send({ do: 'pick', nine: true });
  });
  one!.addEventListener('click', () => {
    send({ do: 'pick', nine: false });
  });
  for (let hole = 1; hole <= 9; hole++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dark';
    button.textContent = `${hole}`;
    button.addEventListener('click', () => {
      picked = hole;
      send({ do: 'pick', hole });
      changed();
    });
    find('#numbers').append(button);
  }
  press('#play-again', () => {
    send({ do: 'restart' });
  });

  return {
    // Start, or start over, as this one of the room's phones.
    hello(as: number) {
      slot = as;
      send({ do: 'hello' });
    },
    hand(left: boolean) {
      send({ do: 'hand', left });
    },
    // Whether the game has a use for this phone's motion.
    moves: mine,
    // Bring the host's buttons in the menu up to date.
    menu(opened = false) {
      if (opened) sure = undefined;
      const stage = group?.stage;
      const player = person(group?.turn),
        skip = find('#skip');
      skip.hidden = !player || !leads() || alone() || mine();
      if (player) skip.replaceChildren('Skip ', nameTag(possessive(player.name)), ' turn');
      find('#restart').hidden = !leads() || stage !== 'play';
      find('#end').hidden = !leads() || (stage !== 'play' && stage !== 'scores');
      write('#restart', sure === 'restart' ? 'Tap again to restart' : 'Restart hole');
      write('#end', sure === 'end' ? 'Tap again to end' : 'End round');
    },
    // Tell the game what the phone shows, so that its own words match.
    showing(screen: string) {
      send({ do: 'showing', screen: screen as Screen });
    },
    // Drop what a game said before it left.
    forget() {
      hole = sent = practice = seen = counted = group = picked = undefined;
      landed = mapping = called = redoing = false;
      choice = {};
    },
    state(state: unknown) {
      const { map: seenHole, shot, group: seenGroup, loading } = state as State;
      if (loading) {
        left = performance.now();
        leaving = loading;
      }
      if (seenGroup) {
        // The page that is leaving may have more to say, but nothing it said is kept.
        if (!group) left = -Infinity;
        setGroup(seenGroup);
      }
      if (seenHole) {
        hole = seenHole;
        map.hole(hole);
      }
      if (!shot) return;
      const before = sent;
      sent = shot;
      // Choices made for one shot mean nothing to the next.
      if (before && (before.strokes !== shot.strokes || shot.phase === 'moving')) {
        choice = {};
        mapping = false;
      }
      const key = practiceKey(shot.practice);
      if (shot.mode !== 'practice' || shot.phase !== 'ready' || !key) practice = undefined;
      else if (key !== seen && before?.mode === 'practice') practice = shot.practice;
      seen = key;
      if (shot.phase !== 'moving') {
        // After a page reload, only a ball that has just stopped is news.
        if (shot.strokes > (counted ?? (shot.phase === 'stopped' ? -1 : Infinity)))
          landed = !!shot.last && shot.phase !== 'holed';
        else if (shot.strokes < (counted ?? 0)) landed = false;
        if (shot.phase === 'ready' && shot.mode !== 'choose') landed = called = false;
        counted = shot.strokes;
      }
    },
    pose(orientation: Quaternion, time: number) {
      if (shown !== 'grip' || sent?.phase !== 'ready') return;
      if (lift.read(orientation, time)) mode('choose');
    },
    // The hole the game has gone to load, if that is all.
    loading() {
      if (!loading() || !leaving) return;
      const { number, name, par } = leaving;
      return [
        name ?? (number ? `Hole ${number}` : 'Practice'),
        name && par ? `${number ? `Hole ${number} · ` : ''}Par ${par}` : 'Loading',
      ];
    },
    // The screen to show, or none until the game has sent everything.
    screen: name,
    // Bring that screen up to date once it is on the page.
    paint() {
      const next = name(),
        now = current();
      if (next !== shown) lift.reset();
      shown = next;
      if (!next) return;
      if (next in gather) gather[next as keyof typeof gather]();
      else if (now) paint[next as keyof typeof paint](now);
    },
  };
}

// Press once for one step, or hold to glide until let go, which ends on a whole step.
function whileHeld(
  button: HTMLElement,
  { step, glide }: { step: () => void; glide: (held: number, seconds: number) => void },
) {
  let timer = 0,
    frame = 0;
  // The button may leave the screen under the finger.
  const shown = () => !!button.offsetParent;
  const stop = () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (frame && shown()) step();
    frame = 0;
  };
  button.addEventListener('pointerdown', ({ pointerId, button: which }) => {
    if (which) return;
    button.setPointerCapture(pointerId);
    stop();
    step();
    timer = window.setTimeout(() => {
      const start = performance.now();
      let last = start;
      const again = (now: number) => {
        if (!shown()) {
          stop();
          return;
        }
        // Asked for first, since gliding can change the screen.
        frame = requestAnimationFrame(again);
        glide((now - start) / 1000, Math.min(0.1, Math.max(0, now - last) / 1000));
        last = now;
      };
      frame = requestAnimationFrame(again);
    }, 300);
  });
  button.addEventListener('lostpointercapture', stop);
  // From a keyboard or screen reader. A tap was dealt with above.
  button.addEventListener('click', ({ detail }) => {
    if (!detail) step();
  });
}
