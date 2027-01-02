import { ordinal, placeName, type GroupState } from 'shared/group';
import { badge, nameTag, possessive, type Person } from 'shared/party';
import { isSport, sportIds, sports, type SportId } from 'shared/sports';
import type { Party } from './party';
import type { Table } from './sport';

const find = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
function make(name: string, className = '', ...inside: (Node | string)[]) {
  const element = document.createElement(name);
  element.className = className;
  element.append(...inside);
  return element;
}

// Milliseconds the next player's name stays up, and that a phone may be away before the game
// stops for it. Most are back sooner.
const naming = 2400,
  patience = 1500;

// What the buttons do, by the `data-do` in index.html.
export interface Choices {
  // Go on from practice to a game.
  play: () => void;
  skip: () => void;
  restart: () => void;
  next: () => void;
  // Back to picking a sport.
  lobby: () => void;
  // Stop here, and show how everyone did.
  end: () => void;
}

// Everything the computer shows about who is playing, whatever the sport: joining, picking a
// sport, whose turn it is, scores and the menu. What a sport says about a swing is its own.
export function board(
  party: Party,
  on: Choices & {
    open: (sport: SportId, practice?: boolean) => void;
    remove: (id: string) => void;
  },
  // The sport's scores, part by part.
  scores: () => Table | undefined,
) {
  const lobby = find('#lobby'),
    cards = find('#sports'),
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

  for (const button of document.querySelectorAll<HTMLElement>('[data-do]'))
    button.addEventListener('click', () => {
      showMenu(false);
      on[button.dataset.do as keyof Choices]();
    });
  for (const id of sportIds) {
    const { name, length, mascot, picture } = sports[id],
      card = make('article', 'panel'),
      image = document.createElement('img'),
      play = make('button', 'main', 'Play'),
      practise = make('button', 'main quiet', 'Practice');
    image.src = picture;
    image.alt = '';
    play.setAttribute('aria-label', `Play ${name.toLowerCase()}`);
    play.addEventListener('click', () => {
      on.open(id);
    });
    practise.setAttribute('aria-label', `Practice ${name.toLowerCase()}`);
    practise.addEventListener('click', () => {
      on.open(id, true);
    });
    card.insertAdjacentHTML('beforeend', mascot);
    card.prepend(image);
    card.append(
      make('div', '', make('h2', '', name), make('p', '', length)),
      make('div', 'two', practise, play),
    );
    cards.append(card);
  }
  for (const box of document.querySelectorAll<HTMLElement>('[data-mascot]')) {
    const id = box.dataset.mascot;
    if (isSport(id)) box.innerHTML = sports[id].mascot;
  }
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
  function present(player: Person, ...more: Node[]) {
    const line = row(...who(player), ...more);
    line.classList.toggle('away', !player.connected);
    return line;
  }

  function showMenu(on: boolean) {
    menu.hidden = !on;
    removing = undefined;
    if (!on) return;
    paintMenu();
    find('#continue').focus();
  }
  function paintMenu() {
    if (menu.hidden || !group) return;
    const { sport, stage, practice, at, standings } = group,
      now = person(group.turn),
      playing = stage === 'play' || stage === 'scores';
    find('#menu-at').textContent = `${sports[sport].name} · ${at}`;
    const skip = find('#skip-turn');
    skip.hidden = !now || standings.length < 2;
    if (now) skip.replaceChildren('Skip ', nameTag(possessive(now.name)), ' turn');
    find('#restart').textContent = sports[sport].restart;
    find('#restart').hidden = stage !== 'play';
    find('#end').hidden = !playing || practice;
    find('#menu ul').replaceChildren(
      ...party
        .all()
        .filter(({ gone }) => !gone)
        .map((player) => {
          const sure = removing === player.id,
            button = make('button', sure ? 'sure' : 'remove', sure ? 'Remove' : '✕');
          button.setAttribute('aria-label', `Remove ${player.name}`);
          button.addEventListener('click', () => {
            if (sure) on.remove(player.id);
            removing = sure ? undefined : player.id;
            paintMenu();
          });
          return present(player, button);
        }),
    );
  }

  function paintLobby() {
    if (!group) return;
    const { people } = group,
      leader = person(group.leader);
    lobby.classList.toggle('empty', !people.length);
    find('#players').hidden = !people.length;
    find('#players ul').replaceChildren(...people.map((player) => present(player)));
    find('#players h2 span + span').textContent = `${people.length} of 8`;
    const picking = find('#picking');
    picking.hidden = !leader;
    if (leader) picking.replaceChildren(...who(leader), ' is picking');
    for (const play of cards.querySelectorAll('button')) play.disabled = !leader;
  }

  function paintTable() {
    const shown = scores();
    if (!shown) return;
    const { title, columns, now, under, rows } = shown,
      ahead = group!.standings.filter(({ place }) => place === 1),
      leader = ahead.length === 1 ? person(ahead[0].number) : undefined;
    find('#table h2').replaceChildren(
      make('span', '', title),
      make('span', '', ...(leader ? [nameTag(leader.name), ' leads'] : ['All square'])),
    );
    const line = (className: string, [first, ...cells]: readonly string[]) =>
      make(
        'tr',
        className,
        make('th', '', first),
        ...cells.map((text, i) => make('th', i + 1 === now ? 'now' : '', text)),
      );
    find('#table table').replaceChildren(
      line('head', columns),
      ...(under ? [line('head under', under)] : []),
      ...rows.flatMap(({ id, cells }) => {
        const player = party.get(id);
        if (!player) return [];
        return [
          make(
            'tr',
            '',
            make('th', '', ...who(player)),
            ...cells.map((cell) =>
              make('td', '', typeof cell === 'string' ? cell : make('span', 'good', cell.good)),
            ),
          ),
        ];
      }),
    );
  }

  function paintFinal() {
    const { standings, practice, heading, headline, record } = group!,
      names = standings
        .filter(({ place }) => place === 1)
        .flatMap(({ number }) => person(number)?.name ?? []);
    const winners = find('#winners');
    winners.replaceChildren(
      ...(headline
        ? [headline]
        : standings.length < 2
          ? ['Well played!']
          : names.length > 2
            ? ['A tie!']
            : [
                ...names.flatMap((name, i) => [...(i ? [' and '] : []), nameTag(name)]),
                names.length > 1 ? ' win!' : ' wins!',
              ]),
    );
    // The record's name goes over everyone's own best.
    find('#final h2').replaceChildren(
      ...(record ? [make('span', '', heading), make('span', '', record.label)] : [heading]),
    );
    find('#final [data-do="lobby"]').hidden = practice;
    find('#final [data-do="next"]').classList.toggle('quiet', practice);
    find('#final ol').replaceChildren(
      ...standings.flatMap((standing) => {
        const player = person(standing.number);
        if (!player) return [];
        const line = row(
          make('small', 'place', placeName(standing)),
          ...who(player),
          make('small', '', standing.detail ?? ''),
          make('span', 'score', standing.score),
        );
        line.classList.toggle('first', standing.place === 1);
        line.setAttribute('aria-label', `${ordinal(standing.place)}, ${player.name}`);
        return [line];
      }),
    );
  }

  // In the order they are likely to play.
  function paintList() {
    const { turn, next, standings, people, heading, late } = group!;
    const playing = (number: number) => standings.find((each) => each.number === number);
    const rank = ({ number }: Person) => {
      const standing = playing(number);
      return !standing ? 4 : number === next ? 0 : number === turn ? 1 : standing.finished ? 3 : 2;
    };
    find('#list h2').textContent = heading;
    list.querySelector('ul')!.replaceChildren(
      ...[...people]
        .sort((a, b) => rank(a) - rank(b))
        .map((player) => {
          const standing = playing(player.number);
          return row(
            ...who(player),
            make('small', '', !standing ? late : player.number === next ? 'Next' : standing.note!),
            make('span', 'score', standing?.score ?? ''),
          );
        }),
    );
  }

  function paintStrip() {
    const { stage, touring, standings, record } = group!,
      next = person(group!.next),
      ahead = standings.filter(({ place }) => place === 1),
      several = standings.length > 1,
      leads = several && ahead.length === 1 ? person(ahead[0].number) : undefined,
      best = person(record?.number);
    const parts = [];
    if (next) parts.push(make('span', '', make('small', '', 'Next'), ...who(next)));
    if (leads)
      parts.push(make('span', '', make('small', '', 'Leader'), ...who(leads), ahead[0].score));
    if (record && best)
      parts.push(
        make(
          'span',
          '',
          make('small', '', record.label),
          ...(several ? who(best) : []),
          record.value,
        ),
      );
    strip.replaceChildren(...parts);
    strip.hidden = stage !== 'play' || !parts.length || swinging || touring;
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
    const { stage, sport, practice, standings, touring, turn: now } = group!,
      several = standings.length > 1;
    for (const button of document.querySelectorAll<HTMLElement>('[data-do="play"]')) {
      button.hidden = !practice;
      button.textContent = sports[sport].play;
    }
    lobby.hidden = stage !== 'lobby';
    if (!lobby.hidden) paintLobby();
    openMenu.hidden = stage === 'lobby';
    table.hidden = stage !== 'scores';
    if (!table.hidden) paintTable();
    final.hidden = find('#winners').hidden = stage !== 'final';
    if (!final.hidden) paintFinal();
    list.hidden = !(stage === 'play' && several && between);
    if (!list.hidden) paintList();
    paintStrip();
    if (!between) name(stage === 'play' && several && !touring ? now : undefined);
    if (swinging) turn.hidden = true;
    paintLost();
    if (stage === 'lobby') showMenu(false);
    paintMenu();
  }

  return {
    // Call whenever any of it changes, and now and then besides. Nothing may cover a
    // `swing`, and there is time to read after a turn, `between` them.
    show(next: GroupState, now = { swing: false, between: false }) {
      group = next;
      swinging = now.swing;
      between = now.between;
      const all = JSON.stringify([next, now]);
      if (all === painted) paintLost();
      else {
        painted = all;
        paint();
      }
    },
    menu() {
      if (!openMenu.hidden) showMenu(!!menu.hidden);
    },
  };
}
