import * as T from 'three';
import type { Tree } from './trees';
import { surface, type Venue } from './venue.ts';

type Spot = readonly [x: number, z: number];
// What the camera has to know about a place.
type Setting = Pick<Venue, 'height' | 'waterline' | 'trees'>;
// One move of the camera: the line it travels and the line it looks along, both at an
// even pace.
export interface Take {
  seconds: number;
  eye: T.Curve<T.Vector3>;
  aim: T.Curve<T.Vector3>;
}

// Metres a drifting camera keeps above the ground.
const clear = 1.2;

const smooth = (points: T.Vector3[]) => new T.CatmullRomCurve3(points, false, 'centripetal');

// The surface, or the top of any tree here. Trees are measured generously.
const crown = ({ radius, habit }: Tree) => radius * (habit === 'pine' ? 1.15 : 3) + 2;
export function top(place: Setting, x: number, z: number) {
  let y = surface(place, x, z);
  for (const tree of place.trees)
    if ((tree.x - x) ** 2 + (tree.z - z) ** 2 < crown(tree) ** 2)
      y = Math.max(y, place.height(tree.x, tree.z) + (tree.height ?? 4.9 * tree.radius));
  return y;
}
// Whether nothing stands between two points, or only this far toward the second. The last
// few metres are what is looked at.
export function sees(place: Setting, eye: T.Vector3, aim: T.Vector3, far = Infinity) {
  const length = eye.distanceTo(aim);
  for (let d = 0; d < Math.min(far, length - 6); d += 4) {
    const t = d / length;
    const y = T.MathUtils.lerp(eye.y, aim.y, t);
    if (y < top(place, T.MathUtils.lerp(eye.x, aim.x, t), T.MathUtils.lerp(eye.z, aim.z, t)))
      return false;
  }
  return true;
}

// The line with the clearest view along it, or the first of several as good.
function clearest(
  place: Setting,
  lines: readonly T.Vector3[][],
  aim: T.Vector3,
  far?: number,
): T.Vector3[] {
  const seen = lines.map((eyes) => eyes.filter((eye) => sees(place, eye, aim, far)).length);
  return lines[seen.indexOf(Math.max(...seen))];
}

const { degToRad, clamp } = T.MathUtils;
// Raise a line of aims toward the skyline where high ground stands behind them, without
// losing what they were on. The view is 22 degrees from its middle to its top and bottom.
function lookUp({ height }: Setting, eyes: readonly T.Vector3[], aims: readonly T.Vector3[]) {
  const lifts = eyes.map((eye, i) => {
    const aim = aims[i],
      away = Math.hypot(aim.x - eye.x, aim.z - eye.z),
      heading = Math.atan2(aim.z - eye.z, aim.x - eye.x),
      pitch = Math.atan2(aim.y - eye.y, away);
    let skyline = -Infinity;
    for (const aside of [-0.25, 0, 0.25])
      for (let d = 60; d <= 600; d += 20) {
        const x = eye.x + d * Math.cos(heading + aside),
          z = eye.z + d * Math.sin(heading + aside);
        skyline = Math.max(skyline, Math.atan2(height(x, z) - eye.y, d));
      }
    return clamp(skyline - degToRad(17) - pitch, 0, degToRad(13));
  });
  // Gently, however jagged the skyline is.
  const around = 6;
  return aims.map((aim, i) => {
    const eye = eyes[i],
      some = lifts.slice(Math.max(0, i - around), i + around + 1),
      lift = some.reduce((sum, each) => sum + each, 0) / some.length,
      away = Math.hypot(aim.x - eye.x, aim.z - eye.z);
    return aim.clone().setY(eye.y + away * Math.tan(Math.atan2(aim.y - eye.y, away) + lift));
  });
}

// Fly over a line through these spots, looking ahead, and come down short of the last.
export function fly(place: Setting, spots: readonly Spot[]): Take {
  const gap = 6,
    // Metres from the start behind it, short of the end, and ahead to look.
    behind = 14,
    short = 34,
    ahead = 60,
    // Steps either side to clear and to smooth over, so that it climbs before a rise.
    around = 5;
  // Straight for the middle of each leg, so that only the corners are rounded.
  const corners = spots.map(([x, z]) => new T.Vector3(x, 0, z));
  const line = smooth(
      corners.flatMap((corner, i) => {
        const next = corners[i + 1] as T.Vector3 | undefined;
        return next
          ? [corner, corner.clone().lerp(next, 0.25), corner.clone().lerp(next, 0.75)]
          : [corner];
      }),
    ),
    length = line.getLength(),
    direction = line.getTangentAt(0);
  const at = (metres: number) =>
    metres < 0
      ? line.getPointAt(0).addScaledVector(direction, metres)
      : line.getPointAt(Math.min(1, metres / length));
  const travel = length - short + behind,
    steps = Math.max(2, Math.round(travel / gap));
  const near = <V>(all: readonly V[], i: number) =>
    all.slice(Math.max(0, i - around), i + around + 1);
  const mean = (all: readonly number[]) => all.reduce((sum, y) => sum + y, 0) / all.length;
  // The line this far ahead of the camera, turning gently at the corners.
  const eased = (ahead: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const point = new T.Vector3();
      for (let k = -around; k <= around; k++)
        point.add(at((travel * (i + k)) / steps - behind + ahead));
      return point.divideScalar(2 * around + 1);
    });
  const eyes = eased(0),
    tops = eyes.map(({ x, z }) => top(place, x, z)),
    peaks = tops.map((_, i) => Math.max(...near(tops, i)));
  eyes.forEach((eye, i) => {
    // Low at both ends and higher on the way.
    eye.y = mean(near(peaks, i)) + 6 + 8 * Math.sin((Math.PI * i) / steps);
  });
  const seen = eased(ahead),
    grounds = seen.map(({ x, z }) => surface(place, x, z));
  seen.forEach((point, i) => {
    point.y = mean(near(grounds, i));
  });
  return {
    seconds: T.MathUtils.clamp(travel / 18, 10, 24),
    eye: smooth(eyes),
    aim: smooth(lookUp(place, eyes, seen)),
  };
}

// Swing part of the way around a spot, from wherever has the clearest view of it.
export function circle(place: Setting, [x, z]: Spot, radius: number, above: number): Take {
  const sweep = 1.3,
    steps = 8,
    tries = 12;
  const aim = new T.Vector3(x, surface(place, x, z) + 1, z);
  const lines = Array.from({ length: tries }, (_, i) =>
    Array.from({ length: steps + 1 }, (_, k) => {
      const turn = (2 * Math.PI * i) / tries + (sweep * k) / steps;
      return new T.Vector3(x + radius * Math.sin(turn), aim.y + above, z + radius * Math.cos(turn));
    }),
  );
  const eyes = clearest(place, lines, aim),
    aims = eyes.map(() => aim);
  return { seconds: 10, eye: smooth(eyes), aim: smooth(lookUp(place, eyes, aims)) };
}

// Drift past a view: a spot to stand at, eye height and a spot to face.
export function drift(place: Setting, [x, z]: Spot, eye: number, [tx, tz]: Spot): Take {
  const from = new T.Vector3(x, surface(place, x, z) + eye, z),
    aim = new T.Vector3(tx, surface(place, tx, tz) + 1, tz);
  const away = aim.clone().sub(from).setY(0),
    // Further from what it looks at, it has to move more to show any depth.
    reach = T.MathUtils.clamp(0.07 * away.length(), 1.5, 14);
  away.normalize();
  // Step aside from any tree in the way.
  const lines = [0, 4, -4, 8, -8, 12, -12, 16, -16].map((aside) =>
    [-1, -0.5, 0, 0.5, 1].map((part) => {
      const point = from.clone().addScaledVector(away, 0.6 * part * reach),
        side = aside + part * reach;
      point.x -= side * away.z;
      point.z += side * away.x;
      point.y = Math.max(point.y, surface(place, point.x, point.z) + clear);
      return point;
    }),
  );
  const eyes = clearest(place, lines, aim, 20),
    aims = eyes.map(() => aim);
  return { seconds: 8, eye: smooth(eyes), aim: smooth(lookUp(place, eyes, aims)) };
}

// Show a place off, one take after another, around and around. Focus follows what the
// camera looks at, to keep the sharpest shadows there.
export function flyover(
  camera: T.PerspectiveCamera,
  focus: T.Vector3,
  place: Setting,
  takes: readonly Take[],
) {
  const aim = new T.Vector3(),
    // Where the next take starts.
    next = new T.Vector3();
  let now = 0,
    seconds = 0;
  const lookAhead = () => takes[(now + 1) % takes.length].eye.getPoint(0, next);
  return {
    next,
    start() {
      now = seconds = 0;
      lookAhead();
    },
    // Call once per frame.
    frame(delta: number) {
      seconds += delta;
      if (seconds >= takes[now].seconds) {
        now = (now + 1) % takes.length;
        seconds = 0;
        lookAhead();
      }
      const take = takes[now],
        t = seconds / take.seconds;
      take.eye.getPoint(t, camera.position);
      take.aim.getPoint(t, aim);
      camera.lookAt(aim);
      const away = camera.position.distanceTo(aim),
        // By the ground there, since the aim may be lifted toward the skyline.
        ahead = 28 + 2 * Math.max(0, camera.position.y - surface(place, aim.x, aim.z));
      focus.lerpVectors(camera.position, aim, Math.min(1, ahead / away));
      focus.y = surface(place, focus.x, focus.z);
    },
  };
}
