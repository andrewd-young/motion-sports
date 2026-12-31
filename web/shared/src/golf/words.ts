import {
  sizeNames,
  type Practice,
  type RoundTotal,
  type ShotState,
  type Size,
} from './messages.ts';

// The short words and numbers both golf pages use.

const yard = 0.9144,
  foot = 0.3048,
  inch = 0.0254;
// Everything is worked out in metres and shown the way golfers say it: yards, but feet
// for putts, and inches for the last foot.
export function distance(metres: number, putting = false) {
  if (!putting) return `${Math.round(metres / yard)} yd`;
  return metres < foot ? `${Math.round(metres / inch)} in` : `${Math.round(metres / foot)} ft`;
}
// For a distance that is only a guide.
export function about(metres: number) {
  const yards = metres / yard;
  return `~${yards < 20 ? Math.round(yards) : 5 * Math.round(yards / 5)} yd`;
}
export const windSpeed = (metresPerSecond: number) => `${Math.round(metresPerSecond * 2.237)} mph`;
// The putter is not one of the clubs to choose from.
export const clubName = ({ putting, clubs, club }: ShotState) =>
  putting ? 'Putter' : (clubs[club] ?? '');
export const isWood = (name: string) => /driver|wood/i.test(name);
export const swingName = (size: Size) => `${sizeNames[size]} swing`;

export const turnName = (turn: number) =>
  turn ? `${+Math.abs(turn).toFixed(1)}° ${turn > 0 ? 'right' : 'left'}` : 'Straight';

export function missedBy({ distance: went, meant }: Practice, putting: boolean) {
  const off = Math.abs(went - meant);
  if (off < Math.max(0.2, 0.03 * meant)) return 'Right distance';
  return `${distance(off, putting)} ${went < meant ? 'short' : 'long'}`;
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
export function toPar(strokes: number, par: number) {
  const over = strokes - par;
  return over ? `${over > 0 ? '+' : '−'}${Math.abs(over)}` : 'Even';
}
// What to call the score so far, and the score.
export function roundScore({ holes, strokes, par, done }: RoundTotal) {
  const over = toPar(strokes, par);
  return done
    ? [holes < 9 ? `Total for ${holes}` : 'Final total', `${strokes} · ${over}`]
    : [`After ${holes} ${holes === 1 ? 'hole' : 'holes'}`, over];
}
// The button for going on. After the last hole that is back to the first.
export const nextName = (round?: RoundTotal) => (round?.done ? 'New round' : 'Next hole');
