import type { GroupAction, GroupState } from 'shared/group';
import { isSport, type SportId } from 'shared/sports';
import type { Party, Player } from './party.ts';
import type { Scene, Sport } from './sport.ts';

// One evening's play, whatever the sport: who is here, whose turn it is, what the host may do
// and when to go on. No rendering, and nothing about the page.
export function session(
  id: SportId,
  sport: Sport,
  party: Party,
  on: {
    // Something everyone is told has changed, or is to be carried to the next page.
    changed: () => void;
    // Leave for another sport's page, which opens it.
    open: (id: SportId, practice: boolean) => void;
  },
) {
  const { match } = sport,
    state = match.match;
  let scene: Scene | undefined,
    // Whether this sport was picked before its scenery was ready.
    picked = false;

  const here = () =>
    party
      .all()
      .filter(({ connected }) => connected)
      .map(({ id }) => id);
  // Whose turn it is. Swings from anyone else do nothing.
  const who = () => (state.stage === 'play' ? party.get(state.turn) : undefined);

  // On to whoever is next, or to the scores.
  function advance() {
    // The game may have been ended while a ball was in the air.
    if (state.stage !== 'play') return;
    const next = match.advance();
    if (!next && match.over()) state.stage = match.last() ? 'final' : 'scores';
    else scene?.take(next);
    on.changed();
  }
  // Take in everyone who is here.
  function gather() {
    for (const id of here()) match.back(id);
    match.arrive(here());
  }
  // Go to where the match has got to, and play on from there.
  function go() {
    if (sport.travel?.() || !scene) return;
    enter();
    scene.play();
  }
  function enter() {
    // Seen again after it was finished alone.
    if (match.over() && !match.group()) match.restart();
    gather();
    const turn = match.unplayed();
    if (!turn) advance();
    else {
      scene?.take(turn);
      on.changed();
    }
  }
  function begin() {
    if (!here().length) return;
    party.forget();
    match.begin(here());
    scene?.clear();
    go();
  }
  function restart() {
    if (state.stage !== 'play' || !scene) return;
    match.restart();
    scene.clear();
    advance();
    scene.play();
  }
  function skip() {
    if (state.stage !== 'play' || !scene || !match.group()) return;
    const phase = scene.phase();
    if (phase === 'moving') return;
    // Whoever has just played needs no skipping, only the next turn.
    if (phase === 'ready') match.skip(!!who()?.connected);
    advance();
  }
  function next() {
    switch (state.stage) {
      case 'final':
        begin();
        break;
      case 'scores':
        sport.onward?.();
        break;
      case 'play':
        // Alone, a part that is over stays on show. Asked for twice, it is no longer over the
        // second time.
        if (!match.group() && match.over()) sport.onward?.();
    }
  }
  // Back to picking a sport.
  function lobby() {
    Object.assign(state, {
      stage: 'lobby',
      practice: false,
      entries: [],
      turn: undefined,
      hitter: undefined,
    });
    picked = false;
    party.forget();
    scene?.clear();
    scene?.take();
    scene?.tour();
    on.changed();
  }
  // Stop here, and show how everyone did, if there is anything to show.
  function end() {
    if (!['play', 'scores'].includes(state.stage)) return;
    if (state.practice || !match.counts()) {
      lobby();
      return;
    }
    state.stage = 'final';
    on.changed();
  }
  // From practice, this goes on to a game.
  function open(to: SportId, practice = false) {
    const free = state.stage === 'lobby' || (state.practice && !practice);
    if (!free || !here().length) return;
    if (to !== id) {
      on.open(to, practice);
      return;
    }
    state.practice = practice;
    if (!scene) picked = true;
    else sport.open();
    on.changed();
  }

  return {
    stage: () => state.stage,
    who,
    advance,
    begin,
    go,
    restart,
    skip,
    next,
    lobby,
    end,
    open,
    // Go on from practice to a game.
    play() {
      if (state.practice) open(id);
    },
    // The scenery is ready. Carry on with whatever was under way, or start on what was picked.
    ready(now: Scene) {
      scene = now;
      if (state.stage === 'play') enter();
      else if (picked) open(id, state.practice);
    },
    // Someone has come, gone or changed their name.
    people() {
      scene?.refresh();
      if (state.stage === 'play' && scene) {
        gather();
        // The player may have left for good.
        const player = who();
        if (scene.phase() === 'ready' && (!player || player.gone)) advance();
      }
      on.changed();
    },
    // This player has left for good.
    left(id: string) {
      party.leave(id);
      match.leave(id);
      party.forget((each) => !!match.entry(each));
      if (state.stage !== 'lobby' && party.all().every(({ gone }) => gone)) lobby();
    },
    // Something a player chose on their phone. It comes from the network, so expect anything.
    act(action: GroupAction, player: Player) {
      const leads = player === party.leader() || (player === who() && !match.group());
      switch (action.do) {
        case 'hand':
          // Said once, often before there is anything to play.
          player.left = action.left === true;
          if (player === who()) scene?.hand(player.left);
          on.changed();
          break;
        case 'sport':
          if (leads && isSport(action.sport)) open(action.sport, action.practice === true);
          break;
        case 'skip':
          if (leads) skip();
          break;
        case 'restart':
          if (leads) restart();
          break;
        case 'next':
          if (leads) next();
          break;
        case 'end':
          if (leads) end();
          break;
        case 'lobby':
          if (leads) lobby();
          break;
        default:
          sport.act(action, player, leads);
      }
    },
    group(): GroupState {
      const { stage } = state,
        { standings, record, ...words } = sport.describe(),
        numbered = (id?: string) => party.get(id)?.number,
        holder = numbered(record?.id);
      return {
        sport: id,
        ...words,
        people: party
          .all()
          .filter(({ gone }) => !gone || stage !== 'lobby')
          .map(({ number, name, slot, connected }) => ({ number, name, slot, connected })),
        leader: party.leader()?.number,
        stage,
        practice: !!state.practice,
        touring: !scene || scene.touring(),
        standings: standings.flatMap(({ id, ...row }) => {
          const number = numbered(id);
          return number ? [{ number, ...row }] : [];
        }),
        record:
          record && holder
            ? { label: record.label, number: holder, value: record.value }
            : undefined,
        turn: numbered(who()?.id),
        next: stage === 'play' && match.group() ? numbered(match.next()?.id) : undefined,
      };
    },
  };
}
export type Session = ReturnType<typeof session>;
