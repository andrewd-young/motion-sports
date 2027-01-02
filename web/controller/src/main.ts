import { caller } from 'shared/direct';
import type { State } from 'shared/group';
import { connect, version, type Message, type Refusal } from 'shared/socket';
import { sportIds, sports, type SportId } from 'shared/sports';
import { derby } from './derby';
import { golf } from './golf/golf';
import { groupScreens } from './group';
import { load, newId, store } from './join';
import { room, type Screens } from './room';
import { show } from './screens';
import { allowSensors, keepAwake, readSensors } from './sensors';

const element = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
const press = (selector: string, action: () => void) => {
  for (const button of document.querySelectorAll(selector))
    button.addEventListener('click', action);
};

// Seconds without a reading before saying that motion is blocked.
const patience = 3;
// Seconds to keep asking for a room that the server does not know, which may only mean that
// the server has just started again and the game is not back yet.
const returning = 30;
// Milliseconds to believe that the game is only loading.
const loadsWithin = 30_000;

const refusals: Record<Exclude<Refusal, 'name' | 'old'>, string> = {
  code: 'Wrong code. Check the big screen',
  full: 'This game is full',
  removed: 'The host removed you',
  over: 'That game has ended',
  wait: 'Too many tries. Wait a minute',
  elsewhere: 'You are playing in another tab',
};

const saved = load(),
  codeField = element<HTMLInputElement>('#code'),
  nameField = element<HTMLInputElement>('#name'),
  rename = element<HTMLInputElement>('#rename');

// The open connection, once the player has asked to join, and which of the room's phones
// this is while it has a place there.
let link: ReturnType<typeof connect> | undefined,
  slot: number | undefined,
  // Whether it has had a place, when it last did, and another try for one.
  belonged = false,
  lost = 0,
  again = 0,
  game = false,
  // The place of someone away with the same name.
  place: number | undefined,
  // Whether motion is on, and how it is getting on.
  started = false,
  denied = false,
  frames = 0,
  silent = 0,
  menuOpen = false,
  // The screen it was opened over.
  under: string | undefined,
  // The screen the game was last told of.
  told: string | undefined;

const send = (action: object) => {
  link?.send({ type: 'action', action });
};
// Motion also goes straight to the game where it can.
const direct = caller((signal) => {
  link?.send({ type: 'signal', signal });
});
const people = room(),
  screens: Record<SportId, Screens> = {
    golf: golf(send, update, people),
    derby: derby(send, update, people),
  },
  shared = groupScreens(people, send, {
    changed: update,
    closeMenu,
    ready: () => {
      sport.ready();
    },
    call: () => sport.call(),
  });
let sport = screens.golf,
  // When the game left for another page, until it is back, and for what.
  left = -Infinity,
  leaving: State['loading'];
function play(id: SportId) {
  if (sport !== screens[id]) sport.forget();
  sport = screens[id];
  for (const each of sportIds) document.body.classList.toggle(each, each === id);
}
const loading = () => performance.now() - left < loadsWithin;
// What the game says, which is different after every page it opens.
function forget() {
  people.forget();
  sport.forget();
}
function take(state: State) {
  const { group } = state;
  if (state.loading) {
    left = performance.now();
    leaving = state.loading;
    if (leaving.sport in sports) play(leaving.sport);
  }
  if (group) {
    // The page that is leaving may have more to say, but nothing it said is kept.
    if (!people.group()) left = -Infinity;
    if (!loading()) play(group.sport);
    if (people.set(group)) sport.turn();
  }
  sport.state(state);
}
function screen() {
  if (slot === undefined || !game || loading() || !people.me()) return;
  return sport.screen() ?? (people.mine() ? undefined : shared.screen());
}

function greeting(more: { slot?: number; new?: boolean } = {}): Message {
  const { code = '', id = '', name } = saved;
  return { type: 'join', version, code, id, name, ...more };
}
function join() {
  link?.stop();
  clearTimeout(again);
  element('#refusal').textContent = '';
  link = connect({
    greet: greeting,
    message: receive,
    closed() {
      if (slot !== undefined) lost = performance.now();
      slot = undefined;
      direct.close();
      update();
    },
  });
}
function leave(why = '') {
  link?.stop();
  direct.close();
  link = slot = place = undefined;
  clearTimeout(again);
  belonged = menuOpen = game = false;
  forget();
  element('#refusal').textContent = why;
  update();
}

function receive(message: Message) {
  switch (message.type) {
    case 'joined':
      slot = message.slot;
      saved.id = message.id;
      store(saved);
      belonged = true;
      place = undefined;
      // So that loading the page again comes back here.
      history.replaceState(null, '', `#${saved.code}`);
      break;
    case 'refused':
      refuse(message.reason, message.slot);
      return;
    case 'game':
      if (game && !message.here) forget();
      game = message.here;
      if (game) {
        hello();
        direct.open();
      } else direct.close();
      break;
    case 'signal':
      direct.hear(message.signal);
      break;
    case 'state':
      take(message.state as State);
      break;
  }
  update();
}
function hello() {
  if (slot === undefined) return;
  people.as(slot);
  send({ do: 'hello' });
  sayHand();
}
function sayHand() {
  send({ do: 'hand', left: saved.left });
}
// Start afresh next time.
function forgetRoom() {
  delete saved.id;
  delete saved.code;
}
function refuse(reason: Refusal, other: number | null) {
  if (reason === 'name' && other !== null) {
    place = other;
    update();
    return;
  }
  if (reason === 'old') {
    // Once by itself. After that something else is wrong.
    if (sessionStorage.getItem('reloaded') !== `${version}`) {
      sessionStorage.setItem('reloaded', `${version}`);
      location.reload();
    } else leave('This page is out of date. Close it and scan again');
    return;
  }
  if (reason === 'code' && belonged && performance.now() - lost < returning * 1000) {
    again = window.setTimeout(() => link?.send(greeting()), 3000);
    return;
  }
  // That place is gone, so start afresh next time.
  if (reason !== 'elsewhere' && reason !== 'wait') forgetRoom();
  store(saved);
  leave(reason === 'code' && belonged ? refusals.over : refusals[reason as keyof typeof refusals]);
  if (reason === 'code') {
    element('#code-box').hidden = false;
    codeField.select();
  }
}

// What is in the way of playing comes first.
function update() {
  if (!link || (!belonged && place === undefined)) {
    show('join');
    return;
  }
  if (place !== undefined) {
    element('#again h1').textContent = `Are you ${saved.name}?`;
    show('again');
    return;
  }
  if (!started) {
    show(denied ? 'blocked' : 'setup');
    return;
  }
  const online = slot !== undefined,
    [title, more] = !online
      ? ['Reconnecting', '']
      : loading() && leaving
        ? [leaving.title, leaving.detail]
        : game
          ? ['Connecting', '']
          : ['Open the game', 'on your computer'];
  element('#wait h1').textContent = title!;
  element('#wait p').textContent = more!;
  const playing = screen();
  // A turn closes the menu, as does anything else new to see.
  if (playing && playing !== under && !['lobby', 'sports', 'watch'].includes(playing))
    menuOpen = false;
  if (!menuOpen) under = playing;
  const shown = silent >= patience ? 'blocked' : playing && menuOpen ? 'menu' : playing;
  show(shown ?? 'wait');
  sport.paint(playing);
  if (playing) shared.paint(playing);
  if (menuOpen) shared.menu();
  if (playing && shown && shown !== 'menu' && shown !== told) {
    told = shown;
    send({ do: 'showing', screen: shown });
  }
}

element('#join form').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = codeField.value.trim().toUpperCase();
  if (code.length !== codeField.maxLength) {
    element('#refusal').textContent = 'Enter the code on the big screen';
    element('#code-box').hidden = false;
    codeField.focus();
    return;
  }
  // An id is only for one room.
  if (code !== saved.code || !saved.id) Object.assign(saved, { code, id: newId() });
  saved.name = nameField.value.trim();
  store(saved);
  join();
});
press('#same', () => {
  link?.send(greeting({ slot: place }));
});
press('#other', () => {
  link?.send(greeting({ new: true }));
});

function setHand(left: boolean) {
  saved.left = left;
  document.body.classList.toggle('left', left);
  for (const pair of document.querySelectorAll('#setup .hands, #menu .hands'))
    [...pair.children].forEach((button, i) => {
      button.setAttribute('aria-pressed', `${!i === left}`);
    });
}
for (const pair of document.querySelectorAll('#setup .hands, #menu .hands'))
  [...pair.children].forEach((button, i) => {
    button.addEventListener('click', () => {
      setHand(!i);
      store(saved);
      sayHand();
    });
  });

press('.menu', () => {
  menuOpen = true;
  rename.value = saved.name;
  shared.menu(true);
  update();
});
function closeMenu() {
  menuOpen = false;
  update();
}
press('#close-menu', closeMenu);
press('#leave-game', () => {
  link?.send({ type: 'leave' });
  forgetRoom();
  store(saved);
  leave();
});
element('#menu form').addEventListener('submit', (event) => {
  event.preventDefault();
  rename.blur();
});
rename.addEventListener('change', () => {
  saved.name = rename.value.trim();
  store(saved);
  link?.send({ type: 'name', name: saved.name });
});

async function turnOn() {
  if (!window.isSecureContext) {
    element('#blocked h1').textContent = 'Motion needs HTTPS';
    element('#blocked ol').hidden = true;
    denied = true;
    update();
    return;
  }
  // Both requests must begin before the tap is used up.
  const [allowed] = await Promise.all([allowSensors().catch(() => false), keepAwake()]);
  denied = !allowed;
  if (!allowed) {
    update();
    return;
  }
  if (started) return;
  started = true;
  readSensors((frame, orientation, time) => {
    frames++;
    // The others are only checked, so that blocked motion shows before their turn.
    if (!people.mine()) return;
    direct.send(frame);
    link?.sendMotion(frame);
    sport.pose?.(orientation, time);
  });
  document.addEventListener('visibilitychange', () => void keepAwake());
  update();
}
press('#start, #retry', () => {
  void turnOn();
});
setInterval(() => {
  // A hidden page is sent no motion, which is not a fault.
  silent = !started || frames || document.visibilityState !== 'visible' ? 0 : silent + 1;
  frames = 0;
  if (game && !screen() && !loading()) hello();
  // Say it again now and then, for a game that has just opened or missed it.
  told = undefined;
  update();
}, 1000);

// A long press would open a menu over the button being held.
document.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

play('golf');
setHand(saved.left);
nameField.value = saved.name;
// Scanned, so there is no code to type.
function readCode() {
  const scanned = decodeURIComponent(location.hash.slice(1)).toUpperCase();
  if (!scanned) return;
  codeField.value = scanned.slice(0, codeField.maxLength);
  element('#code-box').hidden = true;
  // Back in the same room.
  if (scanned === saved.code && saved.id) join();
}
window.addEventListener('hashchange', readCode);
readCode();
update();
