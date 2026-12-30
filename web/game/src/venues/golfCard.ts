import { putter } from './golfFlight';
import type { golfPlay } from './golfPlay';
import { scoreName } from './golfRound';
import type { Hole } from './holes';

const element = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;

// Shows the stroke, distance, club and lie on the page, and how the hole ends.
export function golfCard({ par }: Hole): Parameters<typeof golfPlay>[6] {
  const stroke = element('stroke'),
    next = element('next'),
    distance = element('distance'),
    club = element('club'),
    lie = element('lie'),
    route = element('route'),
    banner = element('banner');
  return (now, round) => {
    const strokes = round.strokes();
    if (now !== 'hit')
      stroke.textContent = `Par ${par} · ${round.holed() ? `Holed in ${strokes} · Space to play again` : `Stroke ${strokes + 1}`}`;
    // Only the next shot's numbers, never the last one's.
    next.hidden = now !== 'ready';
    if (now === 'ready') {
      const { club: held, lie: ground, teed, toTarget, route: way, full, share } = round.stance();
      const lost = Math.round(100 * (1 - share));
      distance.textContent = `${toTarget.toFixed(toTarget < 10 ? 1 : 0)} m`;
      route.hidden = !way;
      route.textContent = `${way} · ← → to change`;
      club.textContent = held.name;
      lie.textContent =
        (teed ? 'Tee' : ground.name) +
        (lost ? ` −${lost}%` : '') +
        (held === putter ? '' : ` · full swing ${full.toFixed(0)} m`);
    }
    banner.hidden = now === 'ready' || now === 'hit' || now === 'lies';
    banner.textContent =
      now === 'holed'
        ? `${scoreName(strokes, par)}!`
        : `${now === 'water' ? 'In the water' : 'Lost ball'} · +1 stroke`;
  };
}
