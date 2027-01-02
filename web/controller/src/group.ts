import { ordinal, placeName, type GroupAction } from 'shared/group';
import { badge, nameTag, possessive } from 'shared/party';
import { sportIds, sports } from 'shared/sports';
import type { Room } from './room';

const find = <E extends Element = HTMLElement>(selector: string) =>
  document.querySelector<E>(selector)!;
const write = (selector: string, text: string) => {
  const element = find(selector);
  if (element.textContent !== text) element.textContent = text;
};

// The screens that every sport shares: picking a sport, waiting for a turn, being called to
// it, the end, and the host's part of the menu.
export function groupScreens(
  room: Room,
  send: (action: GroupAction) => void,
  on: { changed: () => void; closeMenu: () => void; ready: () => void; call: () => string },
) {
  // Which of the host's buttons was tapped once, and does its work on the next tap.
  let sure: 'restart' | 'end' | 'change' | undefined;
  const { group, me, person, standing, leads, alone } = room;

  for (const id of sportIds) {
    const { name, length, mascot, picture } = sports[id],
      card = document.createElement('article'),
      image = document.createElement('img');
    card.className = 'sheet';
    image.src = picture;
    image.alt = '';
    card.innerHTML = `${mascot}<b>${name}</b><small>${length}</small>
      <div class="pair">
        <button type="button" class="dark" aria-label="Practice ${name.toLowerCase()}">Practice</button>
        <button type="button" class="yellow" aria-label="Play ${name.toLowerCase()}">Play</button>
      </div>`;
    card.prepend(image);
    card.querySelectorAll('button').forEach((button, i) => {
      button.addEventListener('click', () => {
        send({ do: 'sport', sport: id, practice: !i });
      });
    });
    find('#sports').append(card);
    find('#mascots').insertAdjacentHTML('beforeend', mascot);
  }
  const press = (selector: string, action: () => void) => {
    find(selector).addEventListener('click', action);
  };
  press('#ready', () => {
    room.answer();
    on.ready();
    on.changed();
  });
  press('#skip', () => {
    send({ do: 'skip' });
    on.closeMenu();
  });
  for (const [what, action] of [
    ['restart', 'restart'],
    ['change', 'lobby'],
    ['end', 'end'],
  ] as const)
    press(`#${what}`, () => {
      if (sure !== what) {
        sure = what;
        on.changed();
        return;
      }
      send({ do: action });
      on.closeMenu();
    });
  press('#play-on', () => {
    send({ do: 'next' });
  });
  for (const button of ['#play-now', '#play-for-real'])
    press(button, () => {
      send({ do: 'sport', sport: group()!.sport });
      on.closeMenu();
    });
  press('#change-sport', () => {
    send({ do: 'lobby' });
  });

  const paint: Record<string, () => void> = {
    sports() {
      const { people } = group()!;
      write('#sports-more', people.length > 1 ? `${people.length} players` : 'Others can scan too');
    },
    lobby() {
      const { people, leader } = group()!,
        { number, name } = me()!;
      find('#lobby h1').replaceChildren(badge(number), nameTag(name));
      find('#lobby p').replaceChildren(
        nameTag(person(leader)?.name ?? ''),
        group()!.stage === 'pick' ? ' is picking what to play' : ' is picking a sport',
      );
      find('#lobby ul').replaceChildren(
        ...people.map(({ number, name, connected }) => {
          const line = document.createElement('li');
          line.append(badge(number), nameTag(name));
          line.classList.toggle('away', !connected);
          return line;
        }),
      );
    },
    watch() {
      const { turn, next, late } = group()!,
        player = room.mine() ? undefined : person(turn),
        row = standing();
      find('#whose').replaceChildren(...(player ? [badge(player.number)] : []));
      find('#watch h1').replaceChildren(
        ...(player ? [nameTag(possessive(player.name)), ' turn'] : ['One moment']),
      );
      const [when, score] = document.querySelectorAll('#watch dd');
      when!.textContent = !row
        ? late
        : row.finished
          ? 'Finished'
          : next === me()!.number
            ? 'Next'
            : 'Soon';
      score!.textContent = row?.score ?? '–';
    },
    turn() {
      write('#turn p', on.call());
    },
    final() {
      const { sport, practice, standings, people, leader, headline } = group()!,
        row = standing();
      write(
        '#final h1',
        headline ??
          (!row
            ? 'Final scores'
            : alone()
              ? 'Well played!'
              : row.place > 1
                ? `${ordinal(row.place)} place`
                : row.tied
                  ? 'Joint winner!'
                  : 'You win!'),
      );
      write('#final p', row?.summary ?? '');
      find('#final ol').replaceChildren(
        ...standings.flatMap((each) => {
          const player = people.find(({ number }) => number === each.number);
          if (!player) return [];
          const line = document.createElement('li'),
            place = document.createElement('small'),
            score = document.createElement('span');
          place.textContent = placeName(each);
          score.textContent = each.score;
          score.className = 'score';
          line.append(place, badge(player.number), nameTag(player.name), score);
          return [line];
        }),
      );
      find('#final .stack').hidden = !leads();
      find('#change-sport').hidden = practice;
      find('#play-for-real').hidden = !practice;
      write('#play-for-real', sports[sport].play);
      find('#play-on').classList.toggle('yellow', !practice);
      const wait = find('#final .hint');
      wait.hidden = leads();
      wait.replaceChildren(nameTag(person(leader)?.name ?? ''), ' picks what’s next');
    },
  };

  return {
    // The screen to show, unless the sport has one of its own.
    screen() {
      switch (group()?.stage) {
        case 'lobby':
          return leads() ? 'sports' : 'lobby';
        case 'pick':
          return 'lobby';
        case 'final':
          return 'final';
        default:
          return 'watch';
      }
    },
    paint(screen: string) {
      paint[screen]?.();
    },
    // Bring the host's buttons in the menu up to date.
    menu(opened = false) {
      if (opened) sure = undefined;
      const now = group();
      if (!now) return;
      const { stage, sport, practice, turn, at } = now,
        player = person(turn),
        skip = find('#skip'),
        playing = stage === 'play' || stage === 'scores',
        { restart, play } = sports[sport];
      write('#play-now', play);
      find('#play-now').hidden = !leads() || !practice;
      write('#menu-at', stage === 'lobby' ? '' : `${sports[sport].name} · ${at}`);
      skip.hidden = !player || !leads() || alone() || room.mine();
      if (player) skip.replaceChildren('Skip ', nameTag(possessive(player.name)), ' turn');
      find('#restart').hidden = !leads() || stage !== 'play';
      find('#end').hidden = !leads() || !playing || practice;
      find('#change').hidden = !leads() || stage === 'lobby';
      for (const [what, name, again] of [
        ['restart', restart, 'start over'],
        ['change', 'Change sport', 'change'],
        ['end', 'End game', 'end'],
      ] as const)
        write(`#${what}`, sure === what ? `Tap again to ${again}` : name);
    },
  };
}
