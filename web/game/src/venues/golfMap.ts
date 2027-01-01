import type { HoleMap } from 'shared/golf/messages';
import type { Venue } from '../graphics/venue';
import type { DropZone } from './golfHole';
import type { Point, Shape } from './shapes';

type Kind = HoleMap['areas'][number]['kind'];
interface Hole {
  tee: Point;
  pin: Point;
  // Metres to the edge of the water, negative in it.
  shore: Shape;
  // The same for ground a ball cannot be played from.
  hazard?: Shape;
  // Metres past the edge of the course, negative on it.
  bounds: Shape;
  drop?: DropZone;
  venue: Pick<Venue, 'area' | 'height' | 'surfaces' | 'rock' | 'snow' | 'water' | 'trees'>;
}

// Metres between samples along an edge.
const cell = 1.5;
// Samples across the largest and smallest blocks. A block far from every edge is filled
// in from its middle, and any other is split until it is small enough to sample fully.
const largest = 32,
  smallest = 4;
// Metres an outline may stray from the traced edge, to save points.
const tolerance = 0.3;
// Rock and snow are wide and ragged, so they are traced more coarsely: samples to a step,
// how far they may stray, and square metres of the smallest patch worth showing. They run
// on this share of the longer side of the hole past the box, for maps of another shape.
const coarse = { step: 4, tolerance: 2, least: 400, beyond: 0.2 };
// Metres between trees in the woods. Drawing them all is too busy on a small map.
const spacing = 12;
// Metres of woods to show around the short grass.
const margin = 20;
// In the order to paint them, before any rock, snow and water. Sand wins over the green it
// cuts into.
const turf: readonly Kind[] = ['fairway', 'green', 'sand'];

// Look down on a hole and trace what is there, for a map. Can take a few hundred milliseconds, so
// do it once.
export function holeMap({ tee, pin, shore, hazard, bounds, drop, venue }: Hole): HoleMap {
  const { area, height, surfaces, rock, snow, water, trees } = venue;
  // Signed distances to each kind's edge, negative inside.
  const edges = (x: number, z: number) => {
    const [mown, green, sand] = surfaces(x, z);
    // The green wears a collar of fairway, as in surfaceAt.
    return [Math.min(mown, green - 1.2), green, sand, shore(x, z)];
  };

  // Water runs on past the area, because a map of another shape shows more than the box.
  const beyond = water ? Math.max(area.right - area.left, area.near - area.far) / 2 : 0;
  const left = area.left - beyond,
    far = area.far - beyond,
    fit = (metres: number) => Math.ceil((metres + beyond) / cell / largest) * largest + 1,
    columns = fit(area.right - left),
    rows = fit(area.near - far);
  const fields = [...turf, 'water'].map(() => new Float32Array(columns * rows).fill(NaN));
  const at = (c: number, r: number) => edges(left + c * cell, far + r * cell);
  function fill(c: number, r: number, across: number, values?: number[]) {
    for (let row = r; row <= r + across; row++)
      for (let column = c; column <= c + across; column++) {
        const k = row * columns + column;
        if (!Number.isNaN(fields[0][k])) continue;
        const here = values ?? at(column, row);
        for (let i = 0; i < fields.length; i++) fields[i][k] = here[i];
      }
  }
  // Filled last, so the blocks along an edge join on exactly.
  const plain: Parameters<typeof fill>[] = [];
  function divide(c: number, r: number, across: number) {
    const half = across / 2,
      middle = at(c + half, r + half);
    if (middle.every((d) => Math.abs(d) > 0.75 * across * cell)) plain.push([c, r, across, middle]);
    else if (across === smallest) fill(c, r, across);
    else
      for (const row of [r, r + half])
        for (const column of [c, c + half]) divide(column, row, half);
  }
  for (let r = 0; r < rows - 1; r += largest)
    for (let c = 0; c < columns - 1; c += largest) divide(c, r, largest);
  for (const block of plain) fill(...block);

  const areas: HoleMap['areas'] = [];
  // Room to play in.
  const box = { left: Infinity, right: -Infinity, far: Infinity, near: -Infinity };
  const include = (x: number, z: number) => {
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.far = Math.min(box.far, z);
    box.near = Math.max(box.near, z);
  };
  include(...tee);
  include(...pin);
  function outlines(field: Float32Array, step: number, stray: number, least = 0) {
    const across = (columns - 1) / step + 1,
      // To the nearest tenth of a metre, or whole metre where that is plenty.
      parts = step > 1 ? 1 : 10;
    return trace(field, across, field.length / across)
      .map((loop) =>
        simplify(
          loop.map(([c, r]): Point => [left + c * step * cell, far + r * step * cell]),
          stray,
        ),
      )
      .filter((points) => points.length >= 3 && size(points) >= least)
      .map((points) => points.flat().map((v) => Math.round(v * parts) / parts));
  }
  function add(kind: Kind, field: Float32Array, step = 1, stray = tolerance, least = 0) {
    for (const outline of outlines(field, step, stray, least)) {
      if (kind === 'fairway' || kind === 'green')
        for (let i = 0; i < outline.length; i += 2) include(outline[i], outline[i + 1]);
      areas.push({ kind, outline });
    }
  }
  // Measure an edge at every few samples.
  function sample(step: number, edge: Shape) {
    const field = new Float32Array(((columns - 1) / step + 1) * ((rows - 1) / step + 1));
    let k = 0;
    for (let r = 0; r < rows; r += step)
      for (let c = 0; c < columns; c += step) field[k++] = edge(left + c * cell, far + r * cell);
    return field;
  }
  function addCoarse(kind: Kind, edge: Shape) {
    const across = Math.max(box.right - box.left, box.near - box.far),
      reach = coarse.beyond * across,
      // Small holes are drawn larger.
      fine = across < 300 ? 2 : 1,
      step = coarse.step / fine;
    const field = sample(step, (x, z) => {
      const past = Math.max(box.left - x, x - box.right, box.far - z, z - box.near);
      return past > reach ? Infinity : edge(x, z);
    });
    add(kind, field, step, coarse.tolerance / fine, coarse.least / fine ** 2);
  }
  turf.forEach((kind, i) => add(kind, fields[i]));
  box.left = Math.floor(box.left - margin);
  box.right = Math.ceil(box.right + margin);
  box.far = Math.floor(box.far - margin);
  box.near = Math.ceil(Math.min(box.near + margin, area.near));
  if (rock)
    addCoarse(rock.scan, (x, z) =>
      Math.min(hazard?.(x, z) ?? Infinity, Math.max(rock.edge(x, z), -surfaces(x, z)[2])),
    );
  if (snow !== undefined) addCoarse('snow', (x, z) => snow - height(x, z));
  add('water', fields[turf.length]);

  const shown: typeof trees = [];
  for (const tree of trees) {
    const { x, z } = tree,
      inPlay = surfaces(x, z)[3] > 0;
    if (inPlay || shown.every((other) => Math.hypot(other.x - x, other.z - z) > spacing))
      shown.push(tree);
  }
  return {
    box,
    tee,
    pin,
    ...(drop && { drop: drop.at }),
    areas,
    course: outlines(sample(coarse.step, bounds), coarse.step, 1),
    // To the nearest half metre.
    trees: shown.flatMap(({ x, z, radius }) => [x, z, radius].map((v) => Math.round(v * 2) / 2)),
  };
}

// Follow every edge of a field around, as closed loops of columns and rows. Everything
// past the last row and column is outside.
function trace(field: Float32Array, columns: number, rows: number) {
  const at = (c: number, r: number) =>
    c < 0 || r < 0 || c >= columns || r >= rows ? Infinity : field[r * columns + c];
  // Each crossing leads to the next, with the inside on the same hand all the way. They
  // are numbered by the sample to their left or above, then whether they lie below it.
  const wide = columns + 2;
  const next = new Map<number, number>();
  const id = (c: number, r: number, below: 0 | 1) => 2 * ((r + 1) * wide + c + 1) + below;
  for (let r = -1; r < rows; r++)
    for (let c = -1; c < columns; c++) {
      const a = at(c, r) < 0,
        b = at(c + 1, r) < 0,
        d = at(c + 1, r + 1) < 0,
        e = at(c, r + 1) < 0;
      if (a === b && b === d && d === e) continue;
      const sides = [id(c, r, 0), id(c + 1, r, 1), id(c, r + 1, 0), id(c, r, 1)];
      const corners = [a, b, d, e];
      // Going around the cell, join where the inside ends to where it last began. Two
      // opposite corners stay apart.
      for (let i = 0; i < 4; i++) {
        if (!corners[i] || corners[(i + 1) % 4]) continue;
        let j = i;
        while (corners[(j + 3) % 4]) j = (j + 3) % 4;
        next.set(sides[i], sides[(j + 3) % 4]);
      }
    }
  const loops: Point[][] = [];
  for (const start of next.keys()) {
    const loop: Point[] = [];
    let k = start,
      to = next.get(k);
    while (to !== undefined) {
      next.delete(k);
      const n = k >> 1,
        c = (n % wide) - 1,
        r = Math.floor(n / wide) - 1,
        below = k & 1;
      const from = at(c, r),
        past = below ? at(c, r + 1) : at(c + 1, r);
      const t = from === Infinity ? 1 : past === Infinity ? 0 : from / (from - past);
      loop.push(below ? [c, r + t] : [c + t, r]);
      k = to;
      to = next.get(k);
    }
    loops.push(loop);
  }
  return loops;
}

// Square metres inside a loop.
function size(loop: Point[]) {
  let twice = 0;
  loop.forEach(([x, z], i) => {
    const [px, pz] = loop.at(i - 1)!;
    twice += px * z - x * pz;
  });
  return Math.abs(twice) / 2;
}

// Drop the points of a loop that lie close to the line between those kept.
function simplify(loop: Point[], stray: number): Point[] {
  const keep = new Uint8Array(loop.length);
  function split(from: number, to: number) {
    const [ax, az] = loop[from],
      dx = loop[to % loop.length][0] - ax,
      dz = loop[to % loop.length][1] - az,
      length = Math.hypot(dx, dz);
    let furthest = stray,
      at = 0;
    for (let i = from + 1; i < to; i++) {
      const x = loop[i][0] - ax,
        z = loop[i][1] - az;
      const away = length ? Math.abs(x * dz - z * dx) / length : Math.hypot(x, z);
      if (away > furthest) {
        furthest = away;
        at = i;
      }
    }
    if (!at) return;
    keep[at] = 1;
    split(from, at);
    split(at, to);
  }
  keep[0] = 1;
  split(0, loop.length);
  return loop.filter((_, i) => keep[i]);
}
