import type { Call } from 'shared/derby/messages';
import { badge, nameTag, type Person } from 'shared/party';
import { pitches, type Result } from './rules';

export type Phase = 'rest' | 'ready' | 'align' | 'pitch' | 'flight' | 'result';

// Baseball is measured in feet.
export const feet = (metres: number) => `${Math.round(metres * 3.281)}\u00a0ft`;

const write = (element: Element, text: string) => {
  if (element.textContent !== text) element.textContent = text;
};

export interface Shown {
  phase: Phase;
  // Who is batting, when there are several.
  who?: Person;
  // Which has no score, and no last pitch.
  practice: boolean;
  // From 0.
  pitch: number;
  results: readonly (Result | null)[];
  kind: string;
  // The side of the field that is worth more.
  target: number;
  goal: string;
  // What that is worth, or whether the ball got there.
  note: string;
  // What to do next.
  ask: string;
  call?: Call;
  // Something more about the call, for the corner.
  more: string;
}

// What baseball draws over the scene: the pitch to come, where it is worth more, and how it
// went. Nothing covers the pitch itself.
export function derbyHud() {
  const hud = document.createElement('section');
  hud.id = 'derby';
  hud.innerHTML = `
 <section class="panel play-card" hidden>
   <h2></h2>
   <div class="body">
     <p class="metric"></p><p class="choice"></p><p class="note"></p>
     <div class="innings" aria-hidden="true"></div>
   </div>
 </section>
 <section class="panel field" hidden>
   <svg viewBox="-106 -4 212 135" role="img">
    <path d="M0 122L-87 35A123 123 0 0 1 87 35Z" fill="#7bbe56" stroke="white" stroke-width="3"/>
    <g fill="none" stroke="#1e5b3c" stroke-width="15" transform="translate(0 122)">
     <path d="M-81  -81A115 115 0 0 1 -31 -111"/>
     <path d="M-28 -112A115 115 0 0 1 28 -112"/>
     <path d="M31 -111A115 115 0 0 1 81 -81"/>
    </g>
    <path d="M0 122L-34 88L0 54L34 88Z" fill="none" stroke="#dd9b64" stroke-width="10"/>
    <path d="M0 122L-87 35 M0 122L87 35" stroke="white" stroke-width="2"/>
    <path d="M-5 117h10v6l-5 4-5-4Z" fill="white"/>
   </svg>
 </section>`;
  document.querySelector('#prompt')!.before(hud);
  const find = (s: string) => hud.querySelector<HTMLElement>(s)!;
  const card = find('.play-card'),
    title = find('h2'),
    metric = find('.metric'),
    choice = find('.choice'),
    note = find('.note'),
    field = find('.field'),
    walls = field.querySelectorAll('g path'),
    strip = find('.innings'),
    slots = pitches.map(() => strip.appendChild(document.createElement('span')));
  const prompt = document.querySelector<HTMLElement>('#prompt')!,
    ringBox = prompt.querySelector('svg')!,
    ring = prompt.querySelector('circle + circle')!,
    banner = document.querySelector<HTMLElement>('#banner')!,
    [headline, chip] = banner.children;
  let named = '',
    share = -1;
  return {
    // How far a ball in the air has gone.
    distance(metres: number) {
      write(metric, feet(metres));
    },
    // The ring fills while the batter holds still.
    settled(part: number) {
      const now = Math.round(100 * Math.min(1, part));
      if (now === share) return;
      share = now;
      ring.setAttribute('visibility', now ? 'visible' : 'hidden');
      ring.setAttribute('stroke-dasharray', `${now} 999`);
    },
    show(now: Shown) {
      const { phase, who, practice, pitch, results, call } = now,
        waiting = phase === 'ready' || phase === 'align',
        done = phase === 'result';
      card.hidden = phase === 'rest' || phase === 'pitch';
      field.hidden = !waiting;
      prompt.hidden = !now.ask;
      write(prompt.querySelector('span')!, now.ask);
      ringBox.toggleAttribute('hidden', phase !== 'align');
      banner.hidden = !done;
      const heading = practice ? 'Practice' : `Pitch ${pitch + 1} of ${pitches.length}`,
        key = `${who?.number} ${who?.name} ${heading}`;
      if (key !== named) {
        named = key;
        title.replaceChildren(
          ...(who ? [badge(who.number), nameTag(who.name), ' · '] : []),
          heading,
        );
      }
      strip.hidden = !waiting || practice;
      write(note, now.note);
      if (waiting) {
        write(metric, now.kind);
        write(choice, now.goal);
        slots.forEach((slot, i) => {
          slot.className = results[i]?.points ? 'scored' : i === pitch ? 'current' : '';
          write(slot, results[i] ? `${results[i].points}` : '');
        });
        walls.forEach((wall, i) => {
          wall.setAttribute('stroke', i === now.target + 1 ? '#ff732e' : '#1e5b3c');
        });
        field.querySelector('svg')!.setAttribute('aria-label', now.goal);
      } else if (phase === 'flight') {
        write(choice, '');
      } else if (done && call) {
        write(metric, call.detail);
        write(choice, now.more);
        write(headline, call.title);
        write(chip, call.points ? `+${call.points}` : '');
        banner.classList.toggle('bonus', call.bonus);
      }
    },
  };
}
