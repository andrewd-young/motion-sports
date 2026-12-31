import { noise, random } from '../graphics/random.ts';
import { mix, smooth } from './shapes.ts';
import type { Point, Shape } from './shapes';

export interface Mountains {
  seed: string;
  // Middle of the range, which reaches this many metres out each way.
  at: Point;
  reach?: number;
  // The land the mountains stand on.
  floor: Shape;
  // How strongly the ground is pushed up, from 0 to 1. At 0 the floor stays exactly as
  // it is, and above 1 it makes a higher summit. Let it grow over 60 m or more, or the
  // range starts as one straight slope.
  rise: Shape;
  // Metres from the floor to the highest summit.
  peak: number;
}

// Square grid of heights, in metres.
interface Grid {
  // Its first corner in the bent space the water runs in, and the points along a side.
  left: number;
  far: number;
  size: number;
  cell: number;
  height: Float32Array;
  floor: Float32Array;
  rise: Float32Array;
  // Some of the range is pushed up harder, so its summits are not all one height.
  vigor: Float32Array;
}

// Ridged noise: sharp crests where smooth noise crosses its middle, with more detail on
// high ground than in the valleys. From 0 to 1.
function ridges(x: number, z: number, octaves: number) {
  let sum = 0,
    weight = 1,
    size = 0.55;
  for (let i = 0; i < octaves; i++) {
    const crest = (1 - Math.abs(2 * noise(x, z) - 1)) ** 2 * weight;
    sum += crest * size;
    weight = Math.min(1, crest * 2);
    size *= 0.5;
    // Turn each layer, so none lines up with the grid.
    [x, z] = [1.6 * x + 1.2 * z + 19, 1.6 * z - 1.2 * x + 7];
  }
  return sum;
}

// Catmull-Rom through the grid, so the surface and its slope are both smooth.
function sample(values: Float32Array, size: number, u: number, v: number) {
  u = Math.min(size - 2.001, Math.max(1, u));
  v = Math.min(size - 2.001, Math.max(1, v));
  const i = Math.floor(u),
    j = Math.floor(v),
    s = u - i,
    t = v - j;
  const a = s * (-0.5 + s * (1 - 0.5 * s)),
    b = 1 + s * s * (1.5 * s - 2.5),
    c = s * (0.5 + s * (2 - 1.5 * s)),
    d = s * s * (0.5 * s - 0.5);
  const row = (k: number) =>
    a * values[k - 1] + b * values[k] + c * values[k + 1] + d * values[k + 2];
  const k = j * size + i;
  return (
    t * (-0.5 + t * (1 - 0.5 * t)) * row(k - size) +
    (1 + t * t * (1.5 * t - 2.5)) * row(k) +
    t * (0.5 + t * (2 - 1.5 * t)) * row(k + size) +
    t * t * (0.5 * t - 0.5) * row(k + 2 * size)
  );
}

// Rain runs down the grid from cell to cell and cuts deeper the more of it has gathered,
// while the ground keeps rising. This is what gives real mountains their branching
// valleys and the sharp ridges between them.
function erosion({ size, cell, height, floor, rise, vigor }: Grid, seed: number) {
  const count = size * size;
  // Every cell that wears, from lowest to highest, with the one each drains to and how
  // far away that is.
  const order = new Int32Array(count),
    drain = new Int32Array(count),
    run = new Float32Array(count),
    water = new Float32Array(count),
    level = new Float32Array(count);
  const around = [1, -1, size, -size, size + 1, size - 1, 1 - size, -size - 1],
    diagonal = cell * Math.SQRT2;
  // The edges and the hole's own land stay as they are. Only what lies beside the range
  // takes water from it.
  const free = 0,
    shore = 1,
    apart = 2;
  const kind = new Uint8Array(count);
  for (let k = 0; k < count; k++) {
    const i = k % size;
    if (i > 0 && i < size - 1 && k >= size && k < count - size && rise[k] > 0) continue;
    kind[k] = apart;
  }
  for (let k = size; k < count - size; k++)
    if (kind[k] === free)
      for (const step of around) if (kind[k + step] === apart) kind[k + step] = shore;

  // Uneven ground, so water does not favor the eight directions of the grid.
  const rand = random(`stray ${seed}`),
    stray = new Float32Array(1024),
    // Hard and soft beds of rock, by height.
    beds = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    stray[i] = 0.7 + 0.6 * rand();
    beds[i] = smooth(0.35, 0.65, noise(i * 0.045, seed));
  }
  const wear = new Float32Array(count),
    hard = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    if (kind[k] !== free) continue;
    const x = (k % size) * cell,
      z = Math.floor(k / size) * cell;
    wear[k] = 4 ** (noise(x * 0.02 + seed, z * 0.02) + noise(x * 0.06, z * 0.06 + seed) - 1);
    hard[k] = noise(x * 0.011 + seed, z * 0.011);
  }

  // Cells waiting to be reached by the flood, lowest first.
  const heap = new Int32Array(count + 1),
    key = new Float32Array(count + 1),
    seen = new Uint8Array(count);
  let waiting = 0,
    turn = 0,
    reached = 0;
  function push(k: number) {
    const y = level[k];
    let i = ++waiting;
    for (; i > 1 && key[i >> 1] > y; i >>= 1) {
      heap[i] = heap[i >> 1];
      key[i] = key[i >> 1];
    }
    heap[i] = k;
    key[i] = y;
  }
  function pop() {
    const top = heap[1],
      last = heap[waiting],
      y = key[waiting--];
    let i = 1;
    for (let child = 2; child <= waiting; child = 2 * i) {
      if (child < waiting && key[child + 1] < key[child]) child++;
      if (key[child] >= y) break;
      heap[i] = heap[child];
      key[i] = key[child];
      i = child;
    }
    heap[i] = last;
    key[i] = y;
    return top;
  }

  // Flood in from the shores, always from the lowest, so that every cell has somewhere
  // to drain and none is left in a pit.
  function route() {
    seen.fill(0);
    waiting = reached = 0;
    turn += 97;
    for (let k = 0; k < count; k++) {
      if (kind[k] === free) continue;
      seen[k] = 1;
      level[k] = height[k];
      if (kind[k] === shore) push(k);
    }
    while (waiting > 0) {
      const k = pop(),
        y = level[k],
        wears = kind[k] === free;
      seen[k] = 2;
      if (wears) order[reached++] = k;
      let steepest = 0;
      for (let a = 0; a < 8; a++) {
        const next = k + around[a];
        // An edge cell has no neighbor on some sides.
        if (!wears && (next < 0 || next >= count || kind[next] !== free)) continue;
        if (seen[next] === 0) {
          seen[next] = 1;
          level[next] = Math.max(height[next], y + 0.001);
          push(next);
        } else if (wears && seen[next] === 2) {
          const away = a < 4 ? cell : diagonal,
            fall = ((y - level[next]) / away) * stray[(k * 7 + a + turn) & 1023];
          if (fall > steepest) {
            steepest = fall;
            drain[k] = next;
            run[k] = away;
          }
        }
      }
    }
  }

  // Returns how far the highest summit stands above the floor.
  function pass(lift: number, last: boolean) {
    route();
    water.fill(cell * cell);
    for (let n = reached - 1; n >= 0; n--) water[drain[order[n]]] += water[order[n]];
    let highest = 0;
    for (let n = 0; n < reached; n++) {
      const k = order[n],
        below = height[drain[k]],
        worn = (0.5 * wear[k] * (water[k] + 2500) ** 0.45) / run[k];
      let y = (level[k] + lift * rise[k] * vigor[k] + worn * below) / (1 + worn);
      // Rock too steep to stand has fallen.
      const bed = beds[(y + hard[k] * 90) & 1023],
        stand = 1.3 + 1.2 * smooth(0.3, 0.7, hard[k]) * bed;
      y = Math.min(y, below + stand * run[k]);
      // The other sides of a ridge can be a little steeper still.
      if (last)
        for (let a = 0; a < 8; a++) {
          const next = k + around[a];
          if (level[next] < level[k])
            y = Math.min(y, height[next] + 1.35 * stand * (a < 4 ? cell : diagonal));
        }
      height[k] = y;
      highest = Math.max(highest, y - floor[k]);
    }
    return highest;
  }

  // Loose rock slides off the faces and comes to rest below them as scree.
  function settle(times: number) {
    const rest = 0.72 * cell;
    for (let i = 0; i < times; i++)
      for (let n = 0; n < reached; n++) {
        const k = order[n];
        let low = k;
        for (let a = 0; a < 4; a++) if (height[k + around[a]] < height[low]) low = k + around[a];
        const slide = height[k] - height[low] - rest;
        if (slide <= 0 || kind[low] !== free) continue;
        // Only a little breaks off a face, but everything loose keeps moving.
        const moved = Math.min(0.02 * cell, 0.25 * slide);
        height[k] -= moved;
        height[low] += moved;
      }
  }
  return { pass, settle };
}

// Height of a range of mountains grown around a hole. Generated once here, then cheap to
// ask anywhere.
export function mountains(plan: Mountains): Shape {
  const { at, reach = 900, floor, rise, peak } = plan;
  const rand = random(plan.seed),
    east = 100 * rand(),
    south = 100 * rand();

  // Water on a grid runs straight along it, so the grid itself is bent.
  const bendX = (x: number, z: number) =>
    x + 50 * noise(x * 0.008 + 3, z * 0.008) + 8 * noise(x * 0.03, z * 0.03 + 5) - 29;
  const bendZ = (x: number, z: number) =>
    z + 50 * noise(x * 0.008, z * 0.008 + 40) + 8 * noise(x * 0.03 + 50, z * 0.03) - 29;

  // A grid over the middle of the range, out to this many metres each way. It starts from
  // the last one, if there is one, and asks again only near the edge of the hole's land.
  function grid(out: number, size: number, last?: Grid): Grid {
    const cell = (2 * out) / (size - 1),
      count = size * size,
      left = at[0] - out,
      far = at[1] - out;
    const height = new Float32Array(count),
      floors = new Float32Array(count),
      rises = new Float32Array(count),
      vigor = new Float32Array(count);
    for (let j = 0, k = 0; j < size; j++)
      for (let i = 0; i < size; i++, k++) {
        const u = left + i * cell,
          v = far + j * cell;
        const a = last ? (u - last.left) / last.cell : 0,
          b = last ? (v - last.far) / last.cell : 0;
        const part = last ? parted(last, a, b) : between;
        if (last) {
          height[k] = sample(last.height, last.size, a, b);
          vigor[k] = sample(last.vigor, last.size, a, b);
        }
        if (last && part !== between) {
          floors[k] = sample(last.floor, last.size, a, b);
          rises[k] = part === hole ? 0 : sample(last.rise, last.size, a, b);
          continue;
        }
        // Find the place that bends to this point.
        let x = u,
          z = v;
        for (let n = 0; n < 4; n++) {
          const dx = u - bendX(x, z),
            dz = v - bendZ(x, z);
          x += dx;
          z += dz;
        }
        floors[k] = floor(x, z);
        rises[k] = rise(x, z);
        if (!last) {
          const crest = ridges(x / 420 + east, z / 420 + south, 4);
          vigor[k] = 0.25 + 1.1 * crest;
          height[k] = floors[k] + 0.6 * peak * rises[k] * crest;
        }
        if (rises[k] <= 0) height[k] = floors[k];
      }
    return { left, far, size, cell, height, floor: floors, rise: rises, vigor };
  }

  let lift = peak * 0.05;
  function grow(land: Grid, passes: number, scree: number) {
    const { pass, settle } = erosion(land, rand() * 100);
    for (let i = 1; i <= passes; i++)
      lift *= Math.min(1.3, Math.max(0.7, peak / Math.max(1, pass(lift, i === passes))));
    settle(scree);
    return land;
  }
  // Coarse, then finer, then finer still where people come close.
  const rough = grow(grid(reach, 113), 32, 0),
    wide = grow(grid(reach, 225, rough), 6, 2),
    close = grow(grid(reach / 2, 225, wide), 2, 8);

  // The range alone at a point of the bent space. The fine grid fades into the one around
  // it over its outer 16 cells.
  function range(u: number, v: number) {
    const a = (u - close.left) / close.cell,
      b = (v - close.far) / close.cell,
      inside = Math.min(a, b, close.size - 1 - a, close.size - 1 - b);
    if (inside >= 17) return sample(close.height, close.size, a, b);
    const y = sample(
      wide.height,
      wide.size,
      (u - wide.left) / wide.cell,
      (v - wide.far) / wide.cell,
    );
    return inside > 1 ? mix(y, sample(close.height, close.size, a, b), smooth(1, 17, inside)) : y;
  }
  return (x, z) => {
    const u = bendX(x, z),
      v = bendZ(x, z),
      a = (u - close.left) / close.cell,
      b = (v - close.far) / close.cell,
      near = a > 0 && b > 0 && a < close.size - 1 && b < close.size - 1;
    const part = near
      ? parted(close, a, b)
      : parted(wide, (u - wide.left) / wide.cell, (v - wide.far) / wide.cell);
    if (part === hole) return floor(x, z);
    if (part === high) return range(u, v);
    const hold = smooth(0, held, rise(x, z));
    if (hold === 0) return floor(x, z);
    return hold < 1 ? mix(floor(x, z), range(u, v), hold) : range(u, v);
  };
}

// The floor gives way to the range as its rise grows to this.
const held = 0.2;
// Whether a cell lies wholly on the hole's own land, wholly on the range or between, where
// both have to be asked.
const between = 0,
  hole = 1,
  high = 2;
function parted({ size, rise }: Grid, u: number, v: number) {
  const i = Math.min(size - 2, Math.max(0, Math.floor(u))),
    k = Math.min(size - 2, Math.max(0, Math.floor(v))) * size + i;
  const a = rise[k],
    b = rise[k + 1],
    c = rise[k + size],
    d = rise[k + size + 1];
  if (a <= 0 && b <= 0 && c <= 0 && d <= 0) return hole;
  return Math.min(a, b, c, d) > 2 * held ? high : between;
}
