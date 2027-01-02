import * as T from 'three';
import { random } from './random.ts';
import type { Venue } from './venue';

const { lerp, smoothstep } = T.MathUtils;
// Metres between samples of the rock.
const cell = 1.1;
// Metres along each side of a piece. Pieces out of view are not drawn.
const piece = 48;
// Metres across a block of rock, on average.
const block = 5;
// Metres that a broken face can stand out from the land behind it, at most.
const furthest = 6;

// Height of the land with the rock that stands on it. Tops holds the rock's own, and NaN where
// there is none. Apart from crags() so that its large working arrays can be freed.
function topOf({ area, height }: Venue, tops: Float32Array, wide: number) {
  return (x: number, z: number) => {
    const land = height(x, z),
      u = (x - area.left) / cell,
      v = (z - area.far) / cell,
      i = Math.floor(u),
      j = Math.floor(v),
      k = j * wide + i;
    if (i < 0 || j < 0 || i > wide - 2 || k + wide + 1 >= tops.length) return land;
    const rock = lerp(
      lerp(tops[k], tops[k + 1], u - i),
      lerp(tops[k + wide], tops[k + wide + 1], u - i),
      v - j,
    );
    return rock > land ? rock : land;
  };
}

// The land has one height at each point, so a cliff on it is a smooth sheet with a handful of
// vertices from top to bottom. Build those faces again as solid rock: upright blocks with flat
// sides and deep clefts between them, ledges where level beds are set back, and a notch that the
// sea has cut. It only ever covers the land, and shades what is left of it. Sets the venue's `top`
// to the height of the result. Returns how to light it, and the land, from where the sun is now.
export function crags(
  scene: T.Scene,
  venue: Venue,
  material: T.Material,
  sun: T.Vector3,
  ground: T.BufferGeometry,
) {
  const { area, rock, height, water } = venue;
  if (!rock?.juts) return undefined;
  const { juts } = rock;
  const wide = Math.ceil((area.right - area.left) / cell),
    long = Math.ceil((area.near - area.far) / cell),
    sea = water?.level ?? -Infinity,
    // Rock need not be built further down than this.
    floor = sea - 3;
  const land = new Float32Array(wide * long);
  for (let j = 0; j < long; j++)
    for (let i = 0; i < wide; i++)
      land[j * wide + i] = Math.max(floor, height(area.left + i * cell, area.far + j * cell));
  // Height at a place in cells.
  function landAt(u: number, v: number) {
    u = Math.min(wide - 1.001, Math.max(0, u));
    v = Math.min(long - 1.001, Math.max(0, v));
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * wide + i;
    return lerp(
      lerp(land[k], land[k + 1], u - i),
      lerp(land[k + wide], land[k + wide + 1], u - i),
      v - j,
    );
  }

  // For each column: which way is into the cliff, and how far its rock may stand out.
  const inX = new Float32Array(wide * long),
    inZ = new Float32Array(wide * long),
    jut = new Float32Array(wide * long);
  const around = Math.ceil(furthest / cell);
  let bottom = Infinity,
    top = -Infinity;
  for (let j = around; j < long - around; j++)
    for (let i = around; i < wide - around; i++) {
      const k = j * wide + i;
      let low = Infinity,
        high = -Infinity,
        x = 0,
        z = 0;
      for (let b = -around; b <= around; b += 1)
        for (let a = -around; a <= around; a += 1) {
          const y = land[k + b * wide + a];
          low = Math.min(low, y);
          high = Math.max(high, y);
          x += a * y;
          z += b * y;
        }
      const size = Math.hypot(x, z);
      if (high - low < 6 || size === 0) continue;
      const most = juts(area.left + i * cell, area.far + j * cell) * smoothstep(high - low, 6, 13);
      if (most <= 0) continue;
      inX[k] = x / size;
      inZ[k] = z / size;
      jut[k] = Math.min(furthest, most);
      bottom = Math.min(bottom, low);
      top = Math.max(top, high);
    }
  if (bottom > top) return;

  // Even random numbers for the corners of a lattice.
  const rand = random('crags'),
    dice = Float32Array.from({ length: 4096 }, () => rand());
  const roll = (a: number, b: number, c: number) =>
    dice[(a * 73 + b * 1013 + c * 389 + ((a * b) % 97)) & 4095];
  // Upright joints split the rock into blocks with flat sides. Each is as tall as the land a
  // little further into the cliff, so together they climb it in sheer steps.
  interface Block {
    x: number;
    z: number;
    top: number;
    a: number;
    b: number;
    // Blocks with the same number have no joint between them. Below 0 it stands alone.
    slab: number;
  }
  const across = Math.ceil((wide * cell) / block),
    along = Math.ceil((long * cell) / block);
  const blocks: Block[] = [],
    built = Uint8Array.from(jut, (out) => (out ? 1 : 0));
  for (let b = 0; b < along; b++)
    for (let a = 0; a < across; a++) {
      const x = (a + 0.1 + 0.8 * roll(a, b, 0)) * block,
        z = (b + 0.1 + 0.8 * roll(b, a, 7)) * block;
      const i = Math.min(wide - 1, Math.round(x / cell)),
        j = Math.min(long - 1, Math.round(z / cell)),
        k = j * wide + i,
        out = Math.min(jut[k], 2.6 + 3.4 * roll(a, b, 31)) / cell;
      const behind = landAt(x / cell + inX[k] * out, z / cell + inZ[k] * out);
      // One that would barely show stays in the ground.
      const shown = out * cell > 1 && behind - landAt(x / cell, z / cell) > 1.2;
      const pair = b * across + Math.floor((a + (b % 2)) / 2),
        slab = roll(pair, 5, 19) < 0.55 ? pair : -1;
      blocks.push({ x, z, a, b, slab, top: shown ? behind : -Infinity });
      if (!shown) continue;
      top = Math.max(top, behind);
      // Build all of it, even where it reaches past the cliff.
      const reach = Math.ceil((1.4 * block) / cell);
      for (let v = Math.max(0, j - reach); v <= Math.min(long - 1, j + reach); v++)
        for (let u = Math.max(0, i - reach); u <= Math.min(wide - 1, i + reach); u++) {
          built[v * wide + u] = 1;
          bottom = Math.min(bottom, land[v * wide + u]);
        }
    }

  const tall = Math.ceil((top - bottom) / cell) + 4,
    base = bottom - 2 * cell;
  // Metres above 0 are inside the rock, and below 0 outside it.
  const field = new Float32Array(wide * long * tall).fill(NaN);
  const near: Block[] = [],
    inside: number[] = [],
    half: number[] = [];
  for (let j = 0; j < long; j++)
    for (let i = 0; i < wide; i++) {
      const k = j * wide + i;
      if (!built[k]) continue;
      const x = i * cell,
        z = j * cell,
        a = Math.floor(x / block),
        b = Math.floor(z / block);
      near.length = inside.length = half.length = 0;
      for (let v = Math.max(0, b - 2); v <= Math.min(along - 1, b + 2); v++)
        for (let u = Math.max(0, a - 2); u <= Math.min(across - 1, a + 2); u++)
          near.push(blocks[v * across + u]);
      // Metres inside the sides of each block that is close, and from its middle to its side.
      for (const one of near) {
        let least = Infinity,
          closest = Infinity;
        if (one.top > -Infinity)
          for (const other of near) {
            if (other === one) continue;
            const dx = other.x - one.x,
              dz = other.z - one.z;
            const apart = Math.sqrt(dx * dx + dz * dz);
            closest = Math.min(closest, apart / 2);
            // Two in a slab overlap by enough to hide the joint.
            const shared = one.slab >= 0 && other.slab === one.slab ? 1.5 : 0;
            least = Math.min(
              least,
              shared + apart / 2 - ((x - one.x) * dx + (z - one.z) * dz) / apart,
            );
          }
        inside.push(one.top > -Infinity ? least : -Infinity);
        half.push(closest);
      }
      const here = land[k],
        slope =
          Math.hypot(
            landAt(i + 0.5, j) - landAt(i - 0.5, j),
            landAt(i, j + 0.5) - landAt(i, j - 0.5),
          ) / cell,
        // Lie just over the land where it is sheer, and just under it elsewhere.
        over = lerp(-0.3, 0.2, smoothstep(jut[k], 1.5, 3) * smoothstep(slope, 0.4, 0.9));
      for (let h = 0; h < tall; h++) {
        const y = base + h * cell;
        let most = (here + over - y) / Math.hypot(1, slope);
        // The sea wears away the foot.
        const worn = 1.4 * (1 - smoothstep(Math.abs(y - sea - 0.8), 0.6, 2.6));
        for (let n = 0; n < near.length; n++) {
          if (inside[n] < -3) continue;
          const { top, a, b } = near[n],
            // Level beds cross the joints, each set back by its own amount.
            bed = Math.floor((y + 0.05 * near[n].x) / 5.2 + 0.5 * roll(a, b, 3)),
            // Never so far that a thin block is cut through and hangs in the air.
            cut = Math.min(0.3 + 0.75 * roll(a + bed * 5, b, 11) + worn, 0.45 * half[n]),
            // Wider at the foot, so the clefts close on the way down.
            side = inside[n] + (0.01 + 0.08 * roll(a, b, 23)) * (top - y) - cut;
          most = Math.max(most, Math.min(top - y, side));
        }
        field[k * tall + h] = T.MathUtils.clamp(most, -1, 1);
      }
    }

  const tops = new Float32Array(wide * long).fill(NaN);
  for (let k = 0; k < tops.length; k++) {
    if (!built[k]) continue;
    let h = tall - 2;
    while (h > 0 && field[k * tall + h] <= 0) h--;
    const here = field[k * tall + h],
      over = field[k * tall + h + 1];
    tops[k] = base + (h + here / (here - over)) * cell;
    // Open water, where the bed lies deeper than the floor.
    if (tops[k] < floor + 0.3)
      tops[k] = height(area.left + (k % wide) * cell, area.far + Math.floor(k / wide) * cell);
  }
  venue.top = topOf(venue, tops, wide);

  // Put one vertex in each cell that the surface passes through, at the middle of its crossings,
  // and join them across each edge that it cuts.
  const vertices: number[] = [],
    indices: number[] = [],
    made = new Int32Array(field.length).fill(-1);
  const steps = [1, tall, wide * tall];
  const corners = Array.from({ length: 8 }, (_, n) => [n & 1, (n >> 1) & 1, n >> 2]);
  const edges = corners.flatMap((_, n) =>
    [1, 2, 4].filter((bit) => !(n & bit)).map((bit) => [n, n | bit]),
  );
  const value = new Float32Array(8);
  for (let j = 0; j < long - 1; j++)
    for (let i = 0; i < wide - 1; i++) {
      const k = j * wide + i;
      if (!built[k] || !built[k + 1] || !built[k + wide] || !built[k + wide + 1]) continue;
      for (let h = 0; h < tall - 1; h++) {
        const at = k * tall + h;
        let inside = 0;
        for (let n = 0; n < 8; n++) {
          const [a, b, c] = corners[n];
          value[n] = field[at + a * steps[0] + b * steps[1] + c * steps[2]];
          if (value[n] > 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let x = 0,
          y = 0,
          z = 0,
          count = 0;
        for (const [p, q] of edges) {
          if (value[p] > 0 === value[q] > 0) continue;
          const t = value[p] / (value[p] - value[q]);
          y += lerp(corners[p][0], corners[q][0], t);
          x += lerp(corners[p][1], corners[q][1], t);
          z += lerp(corners[p][2], corners[q][2], t);
          count++;
        }
        made[at] = vertices.length / 3;
        vertices.push(
          area.left + (i + x / count) * cell,
          base + (h + y / count) * cell,
          area.far + (j + z / count) * cell,
        );
      }
    }
  for (let at = 0; at < field.length; at++) {
    if (made[at] < 0) continue;
    for (let axis = 0; axis < 3; axis++) {
      const s = steps[axis],
        u = steps[(axis + 1) % 3],
        v = steps[(axis + 2) % 3];
      if (at < u + v || field[at] > 0 === field[at + s] > 0) continue;
      const a = made[at],
        b = made[at - u],
        c = made[at - u - v],
        d = made[at - v];
      if (b < 0 || c < 0 || d < 0) continue;
      // Axes run y, x, z, so the turn is the reverse of the usual.
      if (field[at] > 0) indices.push(a, c, b, a, d, c);
      else indices.push(a, b, c, a, c, d);
    }
  }
  if (!indices.length) return undefined;
  // Leave out crumbs that nothing holds up. First find what each vertex is joined to.
  const joined = Int32Array.from({ length: vertices.length / 3 }, (_, n) => n),
    size = new Int32Array(joined.length);
  const root = (n: number) => {
    while (joined[n] !== n) n = joined[n] = joined[joined[n]];
    return n;
  };
  for (let n = 0; n < indices.length; n += 3) {
    joined[root(indices[n])] = root(indices[n + 1]);
    joined[root(indices[n + 1])] = root(indices[n + 2]);
  }
  for (let n = 0; n < joined.length; n++) size[root(n)]++;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Shade each ledge casts on the rock under it, and the sky that reaches into the clefts.
  const normal = geometry.getAttribute('normal'),
    light = new Float32Array(vertices.length);
  const columnAt = (x: number, z: number) =>
    Math.min(long - 1, Math.max(0, Math.round((z - area.far) / cell))) * wide +
    Math.min(wide - 1, Math.max(0, Math.round((x - area.left) / cell)));
  // Metres inside the rock, or under land that has none.
  const depth = (x: number, y: number, z: number) => {
    const h = Math.round((y - base) / cell),
      k = columnAt(x, z);
    if (h >= tall) return -1;
    return built[k] && h >= 0 ? field[k * tall + h] : land[k] - y;
  };
  const open = (x: number, y: number, z: number) => smoothstep(-depth(x, y, z), -0.4, 0.4);
  const sunAt = (x: number, y: number, z: number, clear: typeof open) => {
    let lit = 1;
    for (let d = 0.7; d < 130 && lit > 0.02; d *= 1.45)
      lit = Math.min(lit, clear(x + d * sun.x, y + d * sun.y, z + d * sun.z));
    return lit;
  };
  const skyAt = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    let sky = 0;
    for (const d of [0.9, 2.2, 4.5]) sky += open(x + d * nx, y + d * (ny + 0.5), z + d * nz) / 3;
    return (0.25 + 0.75 * sky) * (0.72 + 0.28 * ny);
  };
  // Just out from a face of the rock.
  const over = (n: number, axis: number) =>
    vertices[3 * n + axis] + 0.45 * normal.getComponent(n, axis);
  for (let n = 0; n < normal.count; n++) {
    light[3 * n + 1] = skyAt(
      over(n, 0),
      over(n, 1),
      over(n, 2),
      normal.getX(n),
      normal.getY(n),
      normal.getZ(n),
    );
    // Rock all over, whatever the land is painted with. Past 1, its faces are flat.
    light[3 * n + 2] = 2;
  }
  // The land was lit before this rock stood on it. Shade it to match, or bright land shows
  // between shaded blocks.
  const at = ground.getAttribute('position'),
    facing = ground.getAttribute('normal'),
    landLight = ground.getAttribute('landLight');
  // The land's own shade is already there.
  const openRock = (x: number, y: number, z: number) => (built[columnAt(x, z)] ? open(x, y, z) : 1);
  // Where the land near the rock gets its light: a point of it, and then three coordinates.
  const nearby: number[] = [];
  for (let n = 0; n < at.count; n++) {
    let x = at.getX(n),
      z = at.getZ(n);
    if (x < area.left || x > area.right || z < area.far || z > area.near) continue;
    const nx = facing.getX(n),
      ny = facing.getY(n),
      nz = facing.getZ(n),
      among = built[columnAt(x, z)];
    // Skirts hang below the land, but are lit like its edge.
    let y = n < ground.userData.land ? at.getY(n) : height(x, z);
    // Light what is buried like the face in front of it, so no dark spreads from inside the rock.
    let out = 0.45;
    while (among && out < furthest && depth(x + out * nx, y + out * ny, z + out * nz) > -0.3)
      out += 0.5;
    x += out * nx;
    y += out * ny;
    z += out * nz;
    nearby.push(n, x, y, z);
    if (!among) continue;
    // Sheer land shows between the blocks, so it gets their skylight. Level land only loses some.
    const sky = skyAt(x, y, z, nx, ny, nz),
      own = landLight.getY(n);
    landLight.setY(n, lerp(sky, Math.min(own, sky), smoothstep(ny, 0.4, 0.8)));
  }
  const baked = new T.BufferAttribute(light, 3);
  function relight() {
    for (let n = 0; n < normal.count; n++)
      light[3 * n] = sunAt(over(n, 0), over(n, 1), over(n, 2), open);
    for (let i = 0; i < nearby.length; i += 4) {
      const n = nearby[i],
        lit = sunAt(nearby[i + 1], nearby[i + 2], nearby[i + 3], openRock);
      landLight.setX(n, Math.min(landLight.getX(n), lit));
    }
    baked.needsUpdate = landLight.needsUpdate = true;
  }
  relight();
  geometry.setAttribute('landLight', baked);
  // The pieces share one set of vertices.
  const pieces = new Map<string, number[]>();
  for (let n = 0; n < indices.length; n += 3) {
    if (size[root(indices[n])] < 60) continue;
    const first = 3 * indices[n],
      key = `${Math.floor(vertices[first] / piece)},${Math.floor(vertices[first + 2] / piece)}`;
    const part = pieces.get(key) ?? [];
    pieces.set(key, part);
    part.push(indices[n], indices[n + 1], indices[n + 2]);
  }
  const point = new T.Vector3();
  for (const part of pieces.values()) {
    const shape = new T.BufferGeometry(),
      box = new T.Box3();
    Object.assign(shape.attributes, geometry.attributes);
    shape.setIndex(part);
    for (const n of part) box.expandByPoint(point.fromArray(vertices, 3 * n));
    shape.boundingBox = box;
    shape.boundingSphere = box.getBoundingSphere(new T.Sphere());
    const mesh = new T.Mesh(shape, material);
    mesh.receiveShadow = true;
    // Before the land it hides.
    mesh.renderOrder = -1;
    scene.add(mesh);
  }
  return relight;
}
