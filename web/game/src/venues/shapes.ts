import { noise } from '../graphics/random.ts';
import type { Stream, Venue } from '../graphics/venue';

// Shapes for laying out a venue. Each gives a signed distance in metres from a
// point to its edge, negative inside.
export type Point = readonly [x: number, z: number];
export type Shape = (x: number, z: number) => number;

export const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Close enough near the edge.
export interface Ellipse {
  at: Point;
  size: Point;
  turn: number;
}
export function ellipse(x: number, z: number, { at, size, turn }: Ellipse) {
  const dx = x - at[0],
    dz = z - at[1],
    c = Math.cos(turn),
    s = Math.sin(turn);
  const u = (dx * c + dz * s) / size[0],
    v = (dz * c - dx * s) / size[1];
  return (Math.sqrt(u * u + v * v) - 1) * Math.min(size[0], size[1]);
}
export function box(x: number, z: number, at: Point, half: Point) {
  const dx = Math.abs(x - at[0]) - half[0] + 1,
    dz = Math.abs(z - at[1]) - half[1] + 1;
  const outX = Math.max(0, dx),
    outZ = Math.max(0, dz);
  return Math.sqrt(outX * outX + outZ * outZ) + Math.min(0, Math.max(dx, dz)) - 1;
}
// Distance to a line through these points. Math.hypot is several times slower than a square
// root, and shapes are measured millions of times as a hole loads.
export function path(x: number, z: number, points: readonly Point[]) {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      dx = points[i][0] - ax,
      dz = points[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const awayX = x - ax - dx * t,
      awayZ = z - az - dz * t;
    nearest = Math.min(nearest, awayX * awayX + awayZ * awayZ);
  }
  return Math.sqrt(nearest);
}
// A smooth curve through these points, as the points of a line.
export function curve(points: readonly Point[], pieces = 8): Point[] {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))];
  const line: Point[] = [];
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < pieces; k++) {
      const t = k / pieces;
      const along = (c: 0 | 1) => {
        const [a, b, d, e] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]];
        return (
          b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * b - a - 3 * d + e)))
        );
      };
      line.push([along(0), along(1)]);
    }
  line.push(points[points.length - 1]);
  return line;
}
// Measures a stream: metres to its bank, negative in it and never more than `near`, and
// the height and steepness of its surface there. The result is reused by the next call.
export function streamShape({ course }: Stream, near: number) {
  // A long stream winds past most of a hole, so each square of ground keeps a list of the
  // pieces that come near it.
  const cell = 24,
    squares = new Map<number, number[][]>();
  const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
  for (let k = 1; k < course.length; k++) {
    const [ax, ay, az, aw] = course[k - 1],
      [bx, by, bz, bw] = course[k],
      dx = bx - ax,
      dz = bz - az,
      reach = near + Math.max(aw, bw) / 2;
    const square = dx * dx + dz * dz,
      slope = Math.abs(by - ay) / Math.sqrt(square);
    const piece = [ax, az, dx, dz, square, aw / 2, (bw - aw) / 2, ay, by - ay, slope];
    const first = (a: number, b: number) => Math.floor((Math.min(a, b) - reach) / cell),
      last = (a: number, b: number) => Math.floor((Math.max(a, b) + reach) / cell);
    for (let i = first(ax, bx); i <= last(ax, bx); i++)
      for (let j = first(az, bz); j <= last(az, bz); j++) {
        const pieces = squares.get(key(i, j));
        if (pieces) pieces.push(piece);
        else squares.set(key(i, j), [piece]);
      }
  }
  const found = { edge: near, surface: -Infinity, slope: 0 };
  // Land, sand and water each ask about the same place in turn.
  let lastX = NaN,
    lastZ = NaN;
  return (x: number, z: number) => {
    if (x === lastX && z === lastZ) return found;
    lastX = x;
    lastZ = z;
    found.edge = near;
    found.surface = -Infinity;
    const pieces = squares.get(key(Math.floor(x / cell), Math.floor(z / cell)));
    if (!pieces) return found;
    for (const [ax, az, dx, dz, square, half, widens, y, climbs, slope] of pieces) {
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / square)),
        awayX = x - ax - dx * t,
        awayZ = z - az - dz * t,
        edge = Math.sqrt(awayX * awayX + awayZ * awayZ) - half - widens * t;
      if (edge < found.edge) {
        found.edge = edge;
        found.surface = y + climbs * t;
        found.slope = slope;
      }
    }
    return found;
  };
}
// A shape read between the corners of a grid, each measured once, when first asked for. For
// shapes that are slow to work out and needed over and over. Exact outside the area.
export function chart(exact: Shape, area: Venue['area'], cell: number): Shape {
  const { left, far } = area,
    wide = Math.ceil((area.right - left) / cell) + 1,
    long = Math.ceil((area.near - far) / cell) + 1,
    known = new Float32Array(wide * long).fill(NaN);
  const corner = (i: number, j: number) => {
    const n = j * wide + i;
    if (Number.isNaN(known[n])) known[n] = exact(left + cell * i, far + cell * j);
    return known[n];
  };
  return (x, z) => {
    const u = (x - left) / cell,
      v = (z - far) / cell,
      i = Math.floor(u),
      j = Math.floor(v);
    if (!(i >= 0 && j >= 0 && i < wide - 1 && j < long - 1)) return exact(x, z);
    return mix(
      mix(corner(i, j), corner(i + 1, j), u - i),
      mix(corner(i, j + 1), corner(i + 1, j + 1), u - i),
      v - j,
    );
  };
}
// Join two shapes with a rounded waist.
export function join(a: number, b: number, round: number) {
  const t = Math.min(1, Math.max(0, 0.5 + (b - a) / (2 * round)));
  return mix(b, a, t) - round * t * (1 - t);
}
// Noise from -0.5 to 0.5, to keep an edge or a surface from looking drawn.
export const wobble = (x: number, z: number, scale: number) =>
  noise(x * scale + 31, z * scale + 17) - 0.5;
