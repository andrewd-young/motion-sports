import { par } from './golf';
import { putter } from './golfFlight';
import type { golfPlay } from './golfPlay';
import { scoreName } from './golfRound';

const element = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;

// Shows the stroke, distance, club and lie on the page, and how the hole ends.
export function golfCard(): Parameters<typeof golfPlay>[5] {
  const stroke = element('stroke'),
    next = element('next'),
    distance = element('distance'),
    club = element('club'),
    lie = element('lie'),
    banner = element('banner');
  return (now, round) => {
    const strokes = round.strokes();
    if (now !== 'hit')
      stroke.textContent = `Par ${par} · ${round.holed() ? `Holed in ${strokes} · Space to play again` : `Stroke ${strokes + 1}`}`;
    // Only the next shot's numbers, never the last one's.
    next.hidden = now !== 'ready';
    if (now === 'ready') {
      const { club: held, lie: ground, teed, toPin, full, share } = round.stance();
      const lost = Math.round(100 * (1 - share));
      distance.textContent = `${toPin.toFixed(toPin < 10 ? 1 : 0)} m`;
      club.textContent = held.name;
      lie.textContent =
        (teed ? 'Tee' : ground.name) +
        (lost ? ` −${lost}%` : '') +
        (held === putter ? '' : ` · full swing ${full.toFixed(0)} m`);
    }
    banner.hidden = now !== 'holed' && now !== 'lost';
    banner.textContent = now === 'holed' ? `${scoreName(strokes, par)}!` : 'Lost ball · +1 stroke';
  };
}
