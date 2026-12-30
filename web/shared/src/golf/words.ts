import { sizeNames, type Practice, type ShotState, type Size } from './messages.ts';

// The short words and numbers both golf pages use.

export const metres = (length: number) => `${length.toFixed(length < 9.95 ? 1 : 0)} m`;
// For a distance that is only a guide.
export const about = (length: number) =>
  `~${length < 20 ? Math.round(length) : 5 * Math.round(length / 5)} m`;
// The putter is not one of the clubs to choose from.
export const clubName = ({ putting, clubs, club }: ShotState) =>
  putting ? 'Putter' : (clubs[club] ?? '');
export const isWood = (name: string) => /driver|wood/i.test(name);
export const swingName = (size: Size) => `${sizeNames[size]} swing`;

export function missedBy({ distance, meant }: Practice) {
  const off = Math.abs(distance - meant);
  if (off < Math.max(0.2, 0.03 * meant)) return 'Right distance';
  return `${metres(off)} ${distance < meant ? 'short' : 'long'}`;
}

export function slopeName({ climb, side }: NonNullable<ShotState['slope']>, length: number) {
  // A rise of less than a centimetre in each metre is hard to see.
  const least = 0.01,
    words = [];
  if (Math.abs(climb) > least * length) words.push(climb > 0 ? 'Uphill' : 'Downhill');
  // Ground that rises to the right sends the ball left.
  if (Math.abs(side) > least) words.push(`slopes ${side > 0 ? 'left' : 'right'}`);
  const text = words.join(' · ') || 'Flat';
  return text[0]!.toUpperCase() + text.slice(1);
}

export function curveName(curve: number) {
  const bend = Math.abs(curve);
  if (bend < 1) return 'Straight';
  const name = curve > 0 ? 'slice' : 'hook';
  return bend < 15 ? `Small ${name}` : bend < 24 ? (curve > 0 ? 'Slice' : 'Hook') : `Big ${name}`;
}

// Whether a shot that ended this way cost a stroke on top of its own.
export const isPenalty = (ended: string) => /water|lost/i.test(ended);

// Tells one practice from the next, which may measure the same distance.
export const practiceKey = (practice?: Practice) =>
  practice && `${practice.distance} ${practice.backswing} ${practice.speed}`;

const scores = ['Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey', 'Triple bogey'];
export function scoreName(strokes: number, par: number) {
  if (strokes === 1) return 'Hole in one';
  return scores[strokes - par + 3] ?? `${strokes - par} over par`;
}
