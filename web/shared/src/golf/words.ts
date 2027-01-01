import {
  sizeNames,
  type Practice,
  type RoundTotal,
  type ShotState,
  type Size,
  type Standing,
  type Stroke,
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
  const percent = (rise: number) => Math.round(100 * Math.abs(rise)),
    up = percent(climb / length),
    across = percent(side),
    words = [];
  if (up) words.push(`${climb > 0 ? 'Uphill' : 'Downhill'} ${up}%`);
  // Ground that rises to the right sends the ball left.
  if (across) words.push(`slopes ${side > 0 ? 'left' : 'right'} ${across}%`);
  const text = words.join(' · ') || 'Flat';
  return text[0]!.toUpperCase() + text.slice(1);
}

export function curveName({ curve, left }: Pick<Stroke, 'curve' | 'left'>) {
  const bend = Math.abs(curve);
  if (bend < 1) return 'Straight';
  const slice = curve > 0 !== !!left,
    name = slice ? 'slice' : 'hook';
  return bend < 15 ? `Small ${name}` : bend < 24 ? (slice ? 'Slice' : 'Hook') : `Big ${name}`;
}

// Tells one practice from the next, which may measure the same distance.
export const practiceKey = (practice?: Practice) =>
  practice && `${practice.distance} ${practice.backswing} ${practice.speed}`;

const scores = ['Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey', 'Triple bogey'];
// Only par or better is worth an exclamation mark.
export function scoreName(strokes: number, par: number) {
  if (strokes === 1) return 'Hole in one!';
  const over = strokes - par,
    name = scores[over + 3] ?? `${over} over par`;
  return over > 0 ? name : `${name}!`;
}
export function toPar(strokes: number, par: number) {
  const over = strokes - par;
  return over ? `${over > 0 ? '+' : '−'}${Math.abs(over)}` : 'Even';
}
// The same where there is little room.
export const shortPar = (over: number) => (over ? `${over > 0 ? '+' : '−'}${Math.abs(over)}` : 'E');
export function ordinal(place: number) {
  const ends: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
  return `${place}${ends[new Intl.PluralRules('en', { type: 'ordinal' }).select(place)]}`;
}
export const placeName = ({ place, tied }: Pick<Standing, 'place' | 'tied'>) =>
  `${place}${tied ? '=' : ''}`;
// What to call the score so far, and the score.
export function roundScore({ holes, strokes, par, done }: RoundTotal) {
  const over = toPar(strokes, par);
  return done
    ? [holes < 9 ? `Total for ${holes}` : 'Final total', `${strokes} · ${over}`]
    : [`After ${holes} ${holes === 1 ? 'hole' : 'holes'}`, over];
}
// The button for going on. After the last hole that is back to the first.
export const nextName = (round?: RoundTotal) => (round?.done ? 'New round' : 'Next hole');
