import { noise } from '../graphics/random.ts';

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
  return (Math.hypot(u, v) - 1) * Math.min(size[0], size[1]);
}
export function box(x: number, z: number, at: Point, half: Point) {
  const dx = Math.abs(x - at[0]) - half[0] + 1,
    dz = Math.abs(z - at[1]) - half[1] + 1;
  return Math.hypot(Math.max(0, dx), Math.max(0, dz)) + Math.min(0, Math.max(dx, dz)) - 1;
}
// Distance to a line through these points.
export function path(x: number, z: number, points: readonly Point[]) {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      dx = points[i][0] - ax,
      dz = points[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return nearest;
}
// Join two shapes with a rounded waist.
export function join(a: number, b: number, round: number) {
  const t = Math.min(1, Math.max(0, 0.5 + (b - a) / (2 * round)));
  return mix(b, a, t) - round * t * (1 - t);
}
// Noise from -0.5 to 0.5, to keep an edge or a surface from looking drawn.
export const wobble = (x: number, z: number, scale: number) =>
  noise(x * scale + 31, z * scale + 17) - 0.5;
