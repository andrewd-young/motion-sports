import type { GroupState } from 'shared/golf/messages';
import { ordinal, placeName, shortPar } from 'shared/golf/words';
import { badge, nameTag, possessive, type Person } from 'shared/party';
import type { Party } from '../party';
import type { GolfMatch } from './golfMatch';
import { holes } from './holes';

const find = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
function make(name: string, className = '', ...inside: (Node | string)[]) {
  const element = document.createElement(name);
  element.className = className;
  element.append(...inside);
  return element;
}
// A hole's number on the course.
const numberOf = (id: string) => Object.keys(holes).indexOf(id);

// Milliseconds the next player's name stays up, and that a phone may be away before the game
// stops for it. Most are back sooner.
const naming = 2400,
  patience = 1500;

export interface Choices {
  start: () => void;
  skip: () => void;
  restart: () => void;
  next: () => void;
  // Back to the lobby, to let others in.
  lobby: () => void;
  // Stop here, and show how everyone did.
  end: () => void;
  remove: (id: string) => void;
}

// Everything the computer shows about who is playing: the lobby, whose turn it is, scores
// and the menu. What it says about a shot is in golfHud.ts.
export function golfBoard(party: Party, match: GolfMatch, choose: Choices) {
  const lobby = find('#lobby'),
    players = find('#players ul'),
    start = find<HTMLButtonElement>('#start'),
    gathered = find('#gathered'),
    strip = find('#strip'),
    turn = find('#turn'),
    list = find('#list'),
    table = find('#table'),
    final = find('#final'),
    menu = find('#menu'),
    openMenu = find('#open-menu'),
    lost = find('#lost');
  let group: GroupState | undefined,
    // Nothing may cover a swing.
    swinging = false,
    between = false,
    // Whose name was last put up.
    named: number | undefined,
    timer = 0,
    // When the player whose turn it is was last here.
    here = performance.now(),
    // What was last painted. Painting again would take a button away from under a click.
    painted = '',
    // Who the host is about to remove.
    removing: string | undefined;

  for (const [button, action] of [
    ['#start', choose.start],
    ['#skip', choose.skip],
    ['#skip-turn', choose.skip],
    ['#restart', choose.restart],
    ['#table-next', choose.next],
    ['#again-all', choose.next],
    ['#new-players', choose.lobby],
    ['#end', choose.end],
  ] as const)
    find(button).addEventListener('click', () => {
      showMenu(false);
      action();
    });
  find('#continue').addEventListener('click', () => {
    showMenu(false);
  });
  openMenu.addEventListener('click', () => {
    showMenu(true);
  });
  find('#full').addEventListener('click', () => {
    const page = document.documentElement;
    void (document.fullscreenElement ? document.exitFullscreen() : page.requestFullscreen()).catch(
      console.warn,
    );
    showMenu(false);
  });
  find('#full').hidden = !document.fullscreenEnabled;

  const person = (number?: number) => group?.people.find((each) => each.number === number);
  const row = (...inside: (Node | string)[]) => make('li', '', ...inside);
  const who = ({ number, name }: Person) => [badge(number), nameTag(name)];

  function showMenu(on: boolean) {
    menu.hidden = !on;
    removing = undefined;
    if (!on) return;
    paintMenu();
    find('#continue').focus();
  }
  function paintMenu() {
    if (menu.hidden || !group) return;
    const now = person(group.turn),
      several = group.standings.length > 1;
    find('#menu-hole').textContent = group.hole.number ? `Hole ${group.hole.number}` : 'Practice';
    const skip = find('#skip-turn');
    skip.hidden = !now || !several;
    if (now) skip.replaceChildren('Skip ', nameTag(possessive(now.name)), ' turn');
    find('#restart').hidden = group.stage !== 'play';
    find('#end').hidden = group.stage !== 'play' && group.stage !== 'scores';
    find('#menu ul').replaceChildren(
      ...party
        .all()
        .filter(({ gone }) => !gone)
        .map((player) => {
          const sure = removing === player.id,
            button = make('button', sure ? 'sure' : 'remove', sure ? 'Remove' : '✕');
          button.setAttribute('aria-label', `Remove ${player.name}`);
          button.addEventListener('click', () => {
            if (sure) choose.remove(player.id);
            removing = sure ? undefined : player.id;
            paintMenu();
          });
          const line = row(...who(player), button);
          line.classList.toggle('away', !player.connected);
          return line;
        }),
    );
  }

  function paintTable() {
    const { order, pars, at } = match.match,
      rows = match.standings(),
      leads = rows.filter(({ place }) => place === 1);
    const cells = (...inside: (Node | string)[]) => inside.map((each) => make('td', '', each));
    // What has been played so far, or all of it.
    const sum = Object.values(pars).reduce((all, par) => all + par, 0);
    find('#table h2').replaceChildren(
      make('span', '', `After hole ${numberOf(order[at])}`),
      make(
        'span',
        '',
        ...(leads.length === 1
          ? [nameTag(party.get(leads[0].id)?.name ?? ''), ' leads']
          : ['All square']),
      ),
    );
    const top = make('tr', '', make('th', '', 'Hole')),
      under = make('tr', 'par', make('th', '', 'Par'));
    top.append(
      ...order.map((id, i) => make('th', i === at ? 'now' : '', `${numberOf(id)}`)),
      make('th', '', 'Total'),
      make('th', '', '+/−'),
    );
    under.append(...cells(...order.map((id) => `${pars[id] ?? ''}`), `${sum}`, ''));
    find('#table table').replaceChildren(
      top,
      under,
      ...rows.flatMap(({ id, strokes, over }) => {
        const player = party.get(id),
          entry = match.entry(id);
        if (!player || !entry) return [];
        const line = make('tr', '', make('th', '', ...who(player)));
        order.forEach((hole, i) => {
          const score = entry.scores[hole] as number | undefined,
            cell = make('td', '', i > at ? '' : score === undefined ? '–' : `${score}`);
          if (score !== undefined && score < pars[hole])
            cell.replaceChildren(make('span', 'under', `${score}`));
          line.append(cell);
        });
        line.append(...cells(`${strokes}`, shortPar(over)));
        return [line];
      }),
    );
    find('#table-next').textContent = 'Next hole';
  }

  function paintFinal() {
    if (!group) return;
    const { order, pars, entries } = match.match,
      // The last hole may have been left before anyone finished it.
      played = Object.keys(pars).filter((id) => entries.some(({ scores }) => id in scores)),
      first = group.standings.filter(({ place }) => place === 1),
      names = first.flatMap(({ number }) => person(number)?.name ?? []),
      par = played.reduce((all, id) => all + pars[id], 0);
    const winners = find('#winners');
    winners.replaceChildren(
      ...(names.length > 2
        ? ['A tie!']
        : [
            ...names.flatMap((name, i) => [...(i ? [' and '] : []), nameTag(name)]),
            names.length > 1 ? ' win!' : ' wins!',
          ]),
    );
    find('#final h2').textContent =
      order.length > 1
        ? `${played.length} ${played.length === 1 ? 'hole' : 'holes'} · Par ${par}`
        : `${group.hole.name} · Par ${par}`;
    find('#final ol').replaceChildren(
      ...group.standings.flatMap((standing) => {
        const player = person(standing.number);
        if (!player) return [];
        const { strokes, over, holes, place } = standing,
          line = row(
            make('small', 'place', placeName(standing)),
            ...who(player),
            make('small', '', holes ? `${strokes}` : ''),
            make('span', 'score', holes ? shortPar(over) : '–'),
          );
        line.classList.toggle('first', place === 1);
        line.setAttribute('aria-label', `${ordinal(place)}, ${player.name}`);
        return [line];
      }),
    );
  }

  // In the order they are likely to play.
  function paintList() {
    if (!group) return;
    const { turn, next, standings, people } = group;
    const playing = (number: number) => standings.find((each) => each.number === number);
    const rank = ({ number }: Person) => {
      const standing = playing(number);
      return !standing ? 4 : number === next ? 0 : number === turn ? 1 : standing.done ? 3 : 2;
    };
    find('#list h2').textContent = `${
      group.hole.number ? `Hole ${group.hole.number}` : 'Practice'
    } · Par ${group.hole.par}`;
    list.querySelector('ul')!.replaceChildren(
      ...[...people]
        .sort((a, b) => rank(a) - rank(b))
        .map((player) => {
          const standing = playing(player.number),
            note = !standing
              ? 'Next hole'
              : player.number === next
                ? 'Next'
                : standing.done === 'picked up'
                  ? 'Picked up'
                  : standing.done
                    ? 'In the hole'
                    : '';
          return row(
            ...who(player),
            make('small', '', note),
            make('span', 'score', standing?.holes ? shortPar(standing.over) : ''),
          );
        }),
    );
  }

  function paintStrip() {
    const next = person(group?.next),
      ahead = group?.standings.filter(({ place, holes }) => place === 1 && holes) ?? [],
      leads = match.group() && ahead.length === 1 ? person(ahead[0].number) : undefined;
    const parts = [];
    if (next) parts.push(make('span', '', make('small', '', 'Next'), ...who(next)));
    if (leads)
      parts.push(
        make('span', '', make('small', '', 'Leader'), ...who(leads), shortPar(ahead[0].over)),
      );
    strip.replaceChildren(...parts);
    strip.hidden = !parts.length || swinging || group?.touring !== false;
  }

  // Stop for a player whose phone has gone, but only on their turn.
  function paintLost() {
    if (!group) return;
    const now = person(group.turn),
      anyone = group.people.some(({ connected }) => connected);
    if (group.stage !== 'play' || group.touring || (now ? now.connected : anyone) || between)
      here = performance.now();
    const waiting = performance.now() - here > patience;
    if (lost.hidden === !waiting) return;
    lost.hidden = !waiting;
    if (!waiting) return;
    const alone = group.standings.length < 2;
    find('#lost h2').replaceChildren(
      ...(anyone && now
        ? [badge(now.number), nameTag(possessive(now.name)), ' phone disconnected']
        : [alone ? 'Phone disconnected' : 'Phones disconnected']),
    );
    find('#skip').hidden = !anyone;
  }

  function name(number?: number) {
    if (number === named) return;
    named = number;
    clearTimeout(timer);
    const player = person(number);
    turn.hidden = !player;
    if (!player) return;
    turn.replaceChildren(badge(player.number), nameTag(possessive(player.name)), ' turn');
    timer = window.setTimeout(() => {
      turn.hidden = true;
    }, naming);
  }

  function paint() {
    const stage = group?.stage ?? match.match.stage,
      people = group?.people ?? party.all(),
      present = people.filter(({ connected }) => connected);
    lobby.hidden = stage !== 'lobby';
    if (!lobby.hidden) {
      players.replaceChildren(
        ...people.map((player) => {
          const line = row(...who(player));
          line.classList.toggle('away', !player.connected);
          return line;
        }),
      );
      find('#players h2 span + span').textContent = people.length ? `${people.length} of 8` : '';
      find('#nobody').hidden = !!people.length;
      start.disabled = !present.length;
    }
    gathered.hidden = stage !== 'pick' || !present.length;
    if (!gathered.hidden) gathered.replaceChildren(...present.map(({ number }) => badge(number)));
    openMenu.hidden = stage === 'lobby' || !group;

    const several = (group?.standings.length ?? 0) > 1;
    table.hidden = stage !== 'scores';
    if (!table.hidden) paintTable();
    final.hidden = find('#winners').hidden = stage !== 'final';
    if (!final.hidden) paintFinal();
    list.hidden = !(stage === 'play' && several && between);
    if (!list.hidden) paintList();
    paintStrip();
    if (!between) name(stage === 'play' && several && !group?.touring ? group?.turn : undefined);
    if (swinging) turn.hidden = true;
    paintLost();
    paintMenu();
  }

  paint();
  return {
    // Call whenever any of it changes, and now and then besides. Nothing may cover a
    // `swing`, and there is time to read after a shot, `between` turns.
    show(next: GroupState, now: { swing: boolean; between: boolean }) {
      group = next;
      swinging = now.swing;
      between = now.between;
      const all = JSON.stringify([next, now, match.match]);
      if (all === painted) paintLost();
      else {
        painted = all;
        paint();
      }
    },
    // People may come before there is a hole to play.
    people: paint,
    menu() {
      if (!openMenu.hidden) showMenu(!!menu.hidden);
    },
  };
}
