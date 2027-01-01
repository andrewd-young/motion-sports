import { derby } from './derby';
import { connect } from 'shared/socket';
import { golf } from './golf/golf';
import { show } from './screens';
import { allowSensors, keepAwake, readSensors } from './sensors';

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;

// Seconds without a reading before saying that motion is blocked.
const patience = 3;

function theme(baseball: boolean) {
  document.body.classList.toggle('baseball', baseball);
}
theme(new URLSearchParams(location.search).get('sport') === 'derby');
function start() {
  let online = false,
    games = 0,
    frames = 0,
    silent = 0,
    // The screen the game was last told of.
    told: string | undefined;
  const link = connect({
    message(message) {
      if (message.type === 'peers') {
        // A game that comes back may not be where it was.
        if (!online || !games) sport.forget();
        online = true;
        games = message.count;
        if (games) sport.hello();
      } else if (message.type === 'state') {
        sport = (message.state as { sport?: string })?.sport === 'derby' ? baseball : clubs;
        theme(sport === baseball);
        sport.state(message.state);
      }
      update();
    },
    closed() {
      online = false;
      update();
    },
  });
  const send = (action: unknown) => {
    link.send({ type: 'action', action });
  };
  const clubs = golf(send, update),
    baseball = derby(send);
  let sport: typeof clubs | typeof baseball = clubs;

  // What is in the way of playing comes first.
  function update() {
    const [title, more] = !online
      ? ['Reconnecting', '']
      : sport.loading()
        ? ['Loading', 'the next hole']
        : !games
          ? ['Open the game', 'on your computer']
          : ['Connecting', ''];
    element('#wait h1').textContent = title!;
    element('#wait p').textContent = more!;
    const playing = online && games > 0 && sport.screen();
    const screen = silent >= patience ? 'blocked' : playing;
    show(screen || 'wait');
    if (playing) sport.paint();
    if (playing && screen && screen !== told) {
      told = screen;
      sport.showing(screen);
    }
  }

  readSensors((frame, orientation, time) => {
    link.sendMotion(frame);
    frames++;
    sport.pose(orientation, time);
  });
  document.addEventListener('visibilitychange', () => void keepAwake());
  setInterval(() => {
    // A hidden page is sent no motion, which is not a fault.
    silent = frames || document.visibilityState !== 'visible' ? 0 : silent + 1;
    frames = 0;
    if (online && games && !sport.screen()) sport.hello();
    // Say it again now and then, for a game that has just opened or missed it.
    told = undefined;
    update();
  }, 1000);
  update();
}

let started = false;
async function turnOn() {
  if (!window.isSecureContext) {
    element('#blocked h1').textContent = 'Motion needs HTTPS';
    element('#blocked ol').hidden = true;
    show('blocked');
    return;
  }
  // Both requests must begin before the tap is used up.
  const [allowed] = await Promise.all([allowSensors().catch(() => false), keepAwake()]);
  if (!allowed) show('blocked');
  else if (!started) {
    started = true;
    start();
  }
}
for (const id of ['#start', '#retry'])
  element(id).addEventListener('click', () => {
    void turnOn();
  });
// A long press would open a menu over the button being held.
document.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});
