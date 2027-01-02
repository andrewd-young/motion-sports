import * as T from 'three';
import { closeShade } from './closeShadow';
import { detailLayer } from './water';
import { beforeLit, groveShade, sunVisibility } from './crown';
import type { Daylight } from './daylight';
import { random } from './random';
import type { Venue } from './venue';
import { viewer } from './viewer';
import groundShader from './shaders/ground.glsl?raw';

const files = import.meta.glob<string>('./textures/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
// Shortest to longest, as numbered in ground.glsl, with a gap for the woods. Any dirt, rock and snow follow.
const turf = ['Grass008', 'Grass005', 'Grass006', 'Grass001', '', 'Ground093C'];
// What the woods layer among them wears, and its tint toward natural color.
const woods = {
  moss: { scan: 'Ground037', tone: [0.29, 0.43, 0.45] },
  needles: { scan: 'forrest_ground_03', tone: [0.34, 0.35, 0.35] },
};
// Bare rock: metres per repeat, the brightness that leaves its edge where the venue put it on
// average, how strongly its scan leans the light, a tint toward natural color, how clearly it
// lies in level beds, the color of the dust on its ledges, how much green grows there, and how stained and furrowed it is.
const rocks = {
  cliff: {
    scan: 'marble_cliff_05',
    repeat: 13,
    shade: 0.263,
    relief: 1.1,
    tone: [0.9, 0.95, 1.03],
    beds: 0.25,
    dust: [0.42, 0.43, 0.45],
    growth: 0.9,
    worn: 1,
  },
  // Pale and sun-bleached, with clean faces, like the Calanques near Marseille.
  limestone: {
    scan: 'marble_cliff_05',
    repeat: 13,
    shade: 0.263,
    relief: 1.35,
    tone: [1.84, 1.75, 1.57],
    beds: 0.12,
    dust: [0.74, 0.66, 0.53],
    growth: 0,
    worn: 0.15,
  },
  sandstone: {
    scan: 'cliff_side',
    repeat: 9,
    shade: 0.096,
    relief: 0.9,
    tone: [2.5, 2.7, 3.7],
    beds: 1,
    dust: [0.72, 0.42, 0.27],
    growth: 0,
    worn: 1,
  },
  lava: {
    scan: 'Rock031',
    repeat: 5,
    shade: 0.026,
    relief: 1,
    tone: [2.6, 2.4, 2.3],
    beds: 0,
    dust: [0.13, 0.12, 0.12],
    growth: 0,
    worn: 1,
  },
};
const vec3 = (rgb: number[]) => `vec3(${rgb.map((c) => c.toFixed(3)).join()})`;

// Stack one scan per layer so the shader needs a single sampler for them all.
async function stack(scans: string[], suffix: string, size: number) {
  // Each draw and read is synchronous. Reuse the same staging surface across layers.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.globalCompositeOperation = 'copy';
  const layer = size * size * 4;
  const pixels = new Uint8Array(layer * scans.length);
  await Promise.all(
    scans.map(async (name, i) => {
      const image = await new T.ImageLoader().loadAsync(files[`./textures/${name}${suffix}.webp`]);
      context.drawImage(image, 0, 0, size, size);
      pixels.set(context.getImageData(0, 0, size, size).data, i * layer);
    }),
  );
  const texture = new T.DataArrayTexture(pixels, size, size, scans.length);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  if (!suffix) texture.colorSpace = T.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Random grains to blend into noise. One look here is far cheaper than hashing in the shader,
// which asks for noise many times over.
function grains() {
  const size = 256,
    rand = random('grains');
  const texture = new T.DataTexture(
    Uint8Array.from({ length: size * size }, () => 256 * rand()),
    size,
    size,
    T.RedFormat,
  );
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
type Area = Venue['area'];
// Bake distances to edges into a texture. Linear filtering of a distance keeps curved
// edges sharp between samples. Blocks of samples further than `clear` from every edge are
// filled in from their corners, because a big venue is mostly far from any. Keep `clear`
// above about 0.7 of a block's width in metres, or an edge could hide inside one.
function edgeMap(
  { left, right, far, near }: Area,
  cell: number,
  block: number,
  clear: number,
  sample: (x: number, z: number) => readonly number[],
) {
  const width = Math.ceil((right - left) / cell),
    depth = Math.ceil((near - far) / cell);
  const at = (i: number, j: number) => sample(left + (i + 0.5) * cell, far + (j + 0.5) * cell);
  const data = new Uint16Array(width * depth * 4);
  const corners = (j: number) => {
    const row: (readonly number[])[] = [];
    for (let i = 0; i < width + block; i += block) row.push(at(i, j));
    return row;
  };
  let next = corners(0);
  for (let j = 0; j < depth; j += block) {
    const row = next;
    next = corners(j + block);
    for (let i = 0; i < width; i += block) {
      const n = i / block,
        around = [row[n], row[n + 1], next[n], next[n + 1]] as const;
      const open = around[0].every((d, c) =>
        around.every((corner) => corner[c] * Math.sign(d) > clear),
      );
      for (let b = 0; b < block && j + b < depth; b++)
        for (let a = 0; a < block && i + a < width; a++) {
          const u = a / block,
            v = b / block,
            exact = open ? undefined : at(i + a, j + b);
          for (let c = 0; c < around[0].length; c++) {
            const d = exact
              ? exact[c]
              : (around[0][c] * (1 - u) + around[1][c] * u) * (1 - v) +
                (around[2][c] * (1 - u) + around[3][c] * u) * v;
            data[((j + b) * width + i + a) * 4 + c] = T.DataUtils.toHalfFloat(
              T.MathUtils.clamp(d, -500, 500),
            );
          }
        }
    }
  }
  const texture = new T.DataTexture(data, width, depth, T.RGBAFormat, T.HalfFloatType);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Grid lines every 75 cm across the detailed area, then ever wider to the horizon. They
// widen slowly, to about 15 m at 300 m out, so distant mountains keep their shape.
const pitch = 0.75,
  widen = 1.05,
  horizon = 900;
function gridLines(from: number, to: number) {
  const inside: number[] = [],
    before: number[] = [];
  for (let x = from; x <= to; x += pitch) inside.push(x);
  for (let x = from, step = pitch; x > -horizon; step *= widen) before.push((x -= step * widen));
  for (let x = inside[inside.length - 1], step = pitch; x < horizon; step *= widen)
    inside.push((x += step * widen));
  return before.reverse().concat(inside);
}
const wideArea = { left: -horizon, right: horizon, far: -horizon, near: horizon };
// Where a coordinate falls among the lines, as a fraction.
function lineAt(lines: number[], first: number, last: number, x: number) {
  const beyond = (d: number) => Math.log(1 + (d * (widen - 1)) / (pitch * widen)) / Math.log(widen);
  const place =
    x < lines[first]
      ? first - beyond(lines[first] - x)
      : x > lines[last]
        ? last + beyond(x - lines[last])
        : first + (x - lines[first]) / pitch;
  return T.MathUtils.clamp(place, 0, lines.length - 1.001);
}

// How much of the sun and of the sky the land leaves to each point of its grid, from 0
// to 1. The shadow map only covers the player, so hills and walls shade each other here.
// Worked out for every third line and spread between them, as shade on this scale is soft.
function landLight(columns: number[], rows: number[], positions: number[], area: Area) {
  const every = 3,
    wide = columns.length;
  const x0 = columns.indexOf(area.left),
    x1 = x0 + Math.floor((area.right - area.left) / pitch),
    z0 = rows.indexOf(area.far),
    z1 = z0 + Math.floor((area.near - area.far) / pitch);
  const top = (x: number, z: number) => {
    const i = lineAt(columns, x0, x1, x),
      j = lineAt(rows, z0, z1, z),
      a = Math.floor(i),
      b = Math.floor(j),
      u = i - a,
      v = j - b,
      p = b * wide + a;
    const y = (n: number) => positions[3 * n + 1];
    return (
      (y(p) * (1 - u) + y(p + 1) * u) * (1 - v) + (y(p + wide) * (1 - u) + y(p + wide + 1) * u) * v
    );
  };
  // The steepest rise toward a direction. Steps lengthen with distance.
  const rise = (x: number, y: number, z: number, dx: number, dz: number, reach: number) => {
    let steepest = 0;
    for (let d = 2; d < reach; d *= 1.3)
      steepest = Math.max(steepest, (top(x + dx * d, z + dz * d) - y) / d);
    return steepest;
  };
  const w = Math.ceil(wide / every) + 1,
    h = Math.ceil(rows.length / every) + 1,
    land = positions.length / 3;
  function spread(measure: (x: number, y: number, z: number) => number) {
    const coarse = new Float32Array(w * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const column = Math.min(i * every, wide - 1),
          row = Math.min(j * every, rows.length - 1);
        coarse[j * w + i] = measure(
          columns[column],
          positions[3 * (row * wide + column) + 1] + 0.3,
          rows[row],
        );
      }
    const result = new Float32Array(land);
    for (let n = 0; n < land; n++) {
      // Extra vertices of fine cells come after the grid and find their place by position.
      const i = n < wide * rows.length ? n % wide : lineAt(columns, x0, x1, positions[3 * n]),
        j =
          n < wide * rows.length
            ? Math.floor(n / wide)
            : lineAt(rows, z0, z1, positions[3 * n + 2]);
      const a = Math.floor(i / every),
        b = Math.floor(j / every),
        u = i / every - a,
        v = j / every - b,
        p = b * w + a;
      result[n] =
        (coarse[p] * (1 - u) + coarse[p + 1] * u) * (1 - v) +
        (coarse[p + w] * (1 - u) + coarse[p + w + 1] * u) * v;
    }
    return result;
  }
  return {
    sun({ x: east, y: up, z: south }: T.Vector3) {
      const flat = Math.hypot(east, south),
        height = up / flat;
      return spread((x, y, z) => {
        const shade = rise(x, y, z, east / flat, south / flat, 700);
        return 1 - T.MathUtils.smoothstep(shade, height * 0.93, height * 1.07);
      });
    },
    // Skylight is lost up to the skyline on each side.
    sky: () =>
      spread((x, y, z) => {
        let sky = 0;
        for (let k = 0; k < 6; k++) {
          const s = rise(x, y, z, Math.cos(k * 1.047), Math.sin(k * 1.047), 60);
          sky += 1 / (1 + s * s) / 6;
        }
        return sky;
      }),
  };
}
// Fine cells are split this many times each way, to about 9 cm.
const splits = 8;
// Cells along each side of a tile. Tiles out of view are not drawn.
const tileCells = 64;
// Cells merged along each side at each level of detail. Triangles smaller than a pixel are
// shaded several times over, so this is what keeps the ground cheap.
const merges = [1, 2, 4, 8, 16];
// Pixels that a simpler level may be out by.
const tolerance = 2;
interface Tile {
  // From the full grid to the simplest.
  levels: T.BufferGeometry[];
  // Metres each level looks to be out by.
  errors: number[];
  box: T.Box3;
}
function terrain({ area, height, fine }: Venue, sun: T.Vector3) {
  const columns = gridLines(area.left, area.right),
    rows = gridLines(area.far, area.near);
  const positions: number[] = [];
  const middle = (lines: number[], i: number) => (lines[i] + lines[i + 1]) / 2;
  const isFine = (i: number, j: number) => !!fine?.(middle(columns, i), middle(rows, j));
  // Fold each cell along its more level diagonal, or steep walls turn into saw teeth.
  const drop = (a: number, b: number) => Math.abs(positions[3 * a + 1] - positions[3 * b + 1]);
  const quad = (out: number[], a: number, b: number, c: number, d: number) =>
    drop(a, c) < drop(b, d) ? out.push(a, b, c, a, c, d) : out.push(a, b, d, b, c, d);
  rows.forEach((z) => columns.forEach((x) => positions.push(x, height(x, z), z)));

  // Fine cells share vertices, keyed by their place in the split grid.
  const shared = new Map<string, number>();
  function vertex(i: number, j: number, a: number, b: number) {
    const u = a / splits,
      v = b / splits,
      corner = j * columns.length + i;
    if (u % 1 === 0 && v % 1 === 0) return corner + v * columns.length + u;
    const key = `${i * splits + a},${j * splits + b}`;
    const known = shared.get(key);
    if (known !== undefined) return known;
    const x = T.MathUtils.lerp(columns[i], columns[i + 1], u),
      z = T.MathUtils.lerp(rows[j], rows[j + 1], v);
    // Follow the straight edge of a coarse neighbor so no crack opens.
    const along = u % 1 === 0 ? v : u,
      step = u % 1 === 0 ? columns.length : 1,
      start = corner + (u === 1 ? 1 : 0) + (v === 1 ? columns.length : 0);
    const seam =
      (u === 0 && !isFine(i - 1, j)) ||
      (u === 1 && !isFine(i + 1, j)) ||
      (v === 0 && !isFine(i, j - 1)) ||
      (v === 1 && !isFine(i, j + 1));
    const y = seam
      ? T.MathUtils.lerp(positions[start * 3 + 1], positions[(start + step) * 3 + 1], along)
      : height(x, z);
    const index = positions.push(x, y, z) / 3 - 1;
    shared.set(key, index);
    return index;
  }
  const tiles: number[][] = [],
    wide = columns.length,
    across = Math.ceil((wide - 1) / tileCells),
    // Bunker lips and the like, which only the full grid has.
    detailed = new Set<number>();
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < columns.length - 1; i++) {
      const tile = (tiles[Math.floor(j / tileCells) * across + Math.floor(i / tileCells)] ??= []);
      const n = isFine(i, j) ? splits : 1,
        size = splits / n;
      if (n > 1) detailed.add(Math.floor(j / tileCells) * across + Math.floor(i / tileCells));
      for (let b = 0; b < splits; b += size)
        for (let a = 0; a < splits; a += size)
          quad(
            tile,
            vertex(i, j, a, b),
            vertex(i, j, a, b + size),
            vertex(i, j, a + size, b + size),
            vertex(i, j, a + size, b),
          );
    }
  const whole = new T.BufferGeometry();
  whole.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  whole.setIndex(tiles.flat());
  whole.computeVertexNormals();
  const normals = Array.from(whole.getAttribute('normal').array),
    shade = landLight(columns, rows, positions, area),
    sunlit = shade.sun(sun),
    lights = Array.from(shade.sky()).flatMap((sky, n) => [sunlit[n], sky]),
    land = positions.length / 3,
    // The land each point of a skirt hangs from.
    hung: number[] = [];

  // Every merge-th line of a tile, and always its last.
  const lines = (first: number, last: number, merge: number) => {
    const at: number[] = [];
    for (let i = first; i < last; i += merge) at.push(i);
    return at.concat(last);
  };
  const ends = (n: number) => {
    const i = (n % across) * tileCells,
      j = Math.floor(n / across) * tileCells;
    return [
      i,
      Math.min(i + tileCells, wide - 1),
      j,
      Math.min(j + tileCells, rows.length - 1),
    ] as const;
  };
  // How far a level strays from the full grid, measured square to the surface, since a small
  // step sideways on a cliff is a long way up. A change in slope or light shows as well, so count
  // that as the height it would make over part of a cell. One spike should not hold a whole tile
  // at full detail, so go by what is typical, and keep the worst for the gaps between tiles.
  function stray(n: number, merge: number) {
    const [i0, i1, j0, j1] = ends(n);
    let worst = 0,
      sum = 0,
      count = 0;
    const across = lines(i0, i1, merge),
      down = lines(j0, j1, merge);
    for (let b = 1; b < down.length; b++)
      for (let a = 1; a < across.length; a++) {
        const left = across[a - 1],
          right = across[a],
          far = down[b - 1] * wide,
          near = down[b] * wide,
          cell = columns[right] - columns[left];
        for (let j = down[b - 1]; j <= down[b]; j++)
          for (let i = left; i <= right; i++) {
            const u = (columns[i] - columns[left]) / cell,
              v = (rows[j] - rows[down[b - 1]]) / (rows[down[b]] - rows[down[b - 1]]),
              k = j * wide + i;
            const off = (values: number[], size: number, c: number) =>
              Math.abs(
                (values[(far + left) * size + c] * (1 - u) + values[(far + right) * size + c] * u) *
                  (1 - v) +
                  (values[(near + left) * size + c] * (1 - u) +
                    values[(near + right) * size + c] * u) *
                    v -
                  values[k * size + c],
              );
            const turn = Math.max(off(normals, 3, 0), off(normals, 3, 2), 0.5 * off(lights, 2, 0));
            const rise = off(positions, 3, 1),
              seen = Math.max(normals[3 * k + 1] * rise, 0.07 * cell * turn);
            worst = Math.max(worst, rise);
            sum += seen * seen;
            count++;
          }
      }
    const seen = 2.5 * Math.sqrt(sum / count);
    return { worst, seen: detailed.has(n) ? Math.max(0.4, seen) : seen };
  }
  const gaps: number[] = [];
  const errors = tiles.map((_, n) => {
    let seen = 0;
    return merges.map((merge) => {
      if (merge === 1) return 0;
      const error = stray(n, merge);
      gaps[n] = Math.max(gaps[n] ?? 0, error.worst);
      return (seen = Math.max(seen, error.seen));
    });
  });

  // Tiles at different levels do not quite meet, so each hangs a skirt from its edge, deep
  // enough to cover the gap.
  const levels = tiles.map((full, n) => {
    const [i0, i1, j0, j1] = ends(n);
    const beside = [
      n % across ? n - 1 : n,
      (n + 1) % across ? n + 1 : n,
      n - across,
      n + across,
    ].map((m) => gaps[m] ?? 0);
    const deep = gaps[n] + Math.max(...beside) + 0.05;
    const hems = new Map<number, number>();
    const hem = (k: number) => {
      const known = hems.get(k);
      if (known !== undefined) return known;
      const index = positions.length / 3;
      positions.push(positions[3 * k], positions[3 * k + 1] - deep, positions[3 * k + 2]);
      normals.push(normals[3 * k], normals[3 * k + 1], normals[3 * k + 2]);
      lights.push(lights[2 * k], lights[2 * k + 1]);
      hung.push(k);
      hems.set(k, index);
      return index;
    };
    return merges.map((merge) => {
      const out = merge === 1 ? full : [],
        across = lines(i0, i1, merge),
        down = lines(j0, j1, merge);
      // Runs so that the skirt faces away from the tile.
      const hang = (a: number, b: number) => out.push(a, hem(a), hem(b), a, hem(b), b);
      for (let b = 1; b < down.length; b++) {
        const far = down[b - 1] * wide,
          near = down[b] * wide;
        if (merge > 1)
          for (let a = 1; a < across.length; a++)
            quad(out, far + across[a - 1], near + across[a - 1], near + across[a], far + across[a]);
        hang(far + i0, near + i0);
        hang(near + i1, far + i1);
      }
      for (let a = 1; a < across.length; a++) {
        hang(j0 * wide + across[a], j0 * wide + across[a - 1]);
        hang(j1 * wide + across[a - 1], j1 * wide + across[a]);
      }
      return out;
    });
  });

  // The tiles and their levels share one set of vertices.
  const attributes = {
    position: new T.Float32BufferAttribute(positions, 3),
    normal: new T.Float32BufferAttribute(normals, 3),
    landLight: new T.Float32BufferAttribute(lights, 2),
  };
  const pieces = levels.map((indices, n): Tile => {
    const box = new T.Box3(),
      point = new T.Vector3();
    for (const i of indices[0]) box.expandByPoint(point.fromArray(positions, 3 * i));
    const sphere = box.getBoundingSphere(new T.Sphere());
    return {
      box,
      errors: errors[n],
      levels: indices.map((index) => {
        const geometry = new T.BufferGeometry();
        Object.assign(geometry.attributes, attributes);
        geometry.setIndex(index);
        geometry.boundingBox = box;
        geometry.boundingSphere = sphere;
        // Vertices after these belong to skirts.
        geometry.userData.land = land;
        return geometry;
      }),
    };
  });
  return {
    tiles: pieces,
    // Light the land from where the sun is now.
    relight(this: void, sun: T.Vector3) {
      const { landLight } = attributes,
        sunlit = shade.sun(sun);
      for (let n = 0; n < landLight.count; n++)
        landLight.setX(n, sunlit[n < land ? n : hung[n - land]]);
      landLight.needsUpdate = true;
    },
  };
}

export async function ground(scene: T.Scene, venue: Venue, light: Daylight) {
  const { area, surfaces, rock, snow, woodland = 'moss' } = venue,
    { left, right, far, near } = area;
  const wears = rock && rocks[rock.scan];
  const scans = [
    ...turf.map((scan) => scan || woods[woodland].scan),
    ...(venue.dirt ? ['red_laterite_soil_stones'] : []),
    ...(wears ? [wears.scan] : []),
    ...(snow === undefined ? [] : ['Snow006']),
  ];
  const [color, normal] = await Promise.all([stack(scans, '', 1024), stack(scans, '-normal', 512)]);
  const maps = {
    grainMap: { value: grains() },
    turfMap: { value: color },
    turfNormal: { value: normal },
    surfaceMap: { value: edgeMap(area, 0.5, 8, 6, surfaces) },
    // Sand and water carry on past the detailed area, but nobody sees them up close.
    farSurfaceMap: { value: edgeMap(wideArea, 8, 8, 60, surfaces) },
    ...(rock && { rockMap: { value: edgeMap(area, 1, 3, 2.4, (x, z) => [rock.edge(x, z)]) } }),
    surfaceArea: { value: new T.Vector4(left, far, right - left, near - far) },
  };
  const bare =
    `const vec3 woodsTone=${vec3(woods[woodland].tone)};\nconst float horizon=${horizon}.;\n` +
    (wears
      ? `#define ROCK ${scans.indexOf(wears.scan)}
const float rockRepeat=${wears.repeat.toFixed(2)},rockRelief=${wears.relief.toFixed(2)},rockBeds=${wears.beds.toFixed(2)},rockShade=${wears.shade.toFixed(3)},rockWorn=${wears.worn.toFixed(2)};
const vec3 rockTone=${vec3(wears.tone)},rockDust=${vec3(wears.dust)};
${wears.growth ? `#define GROWTH ${wears.growth.toFixed(2)}\n` : ''}`
      : '') +
    (snow === undefined
      ? ''
      : `#define SNOW ${scans.length - 1}\nconst float snowLine=${snow.toFixed(1)};\n`);
  // Turf scatters light. Any specular term turns pale when facing the sun.
  const material = new T.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps, venue.paintUniforms);
    // The terrain supplies two values (sun, sky). WebGL fills the third with zero.
    // Detached stone adds a third value for its dry or wet albedo, and blocks of rock set it to 2.
    const vary = 'varying vec3 groundWorld; varying vec3 landShade;\n';
    shader.vertexShader =
      vary +
      'attribute vec3 landLight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngroundWorld=(modelMatrix*vec4(position,1.)).xyz;landShade=landLight;',
      );
    shader.fragmentShader =
      vary +
      bare +
      groundShader.replace('#include <venue_paint>', venue.paint) +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 lean,facet=normalize(vNormal);
          // Blocks of rock have flat faces and hard edges.
          if(landShade.z>1.5)
            facet=normalize(mix(facet,normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),.75));
          diffuseColor.rgb=groundColor(groundWorld,inverseTransformDirection(facet,viewMatrix),lean);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize((landShade.z>1.5?facet:normal)+mat3(viewMatrix)*lean);',
        )
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=landShade.y;');
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
    groveShade(shader, light.grove);
    closeShade(shader, light.close);
    const sun = 'directLight.color*=cloudSun(receiver);';
    shader.fragmentShader = shader.fragmentShader.replace(
      sun,
      `${sun}\ndirectLight.color*=landShade.x; vec3 openSun=directLight.color;`,
    );
    // Turf hides how soft and green the shade of leaves is. On blocks of pale rock it would look
    // like moss, so give it the plain color and the firmer edge of a shadow.
    shader.fragmentShader = beforeLit(
      shader.fragmentShader,
      'vec3 openSun=',
      `if(landShade.z>1.5)
        directLight.color=openSun*smoothstep(.3,.72,directLight.color.g/max(openSun.g,1e-4));
      // Clouds and hills still dim it, or it would glow in their shade.
      if(evenSun>0.)
        directLight.color=mix(directLight.color,directionalLight.color*cloudSun(receiver)*landShade.x,evenSun);`,
    );
  };
  // This shader costs more than anything else on screen. Lay down the land's depth first, so
  // it never runs for a hillside behind another. Pushed back a little, so the land passes.
  const depthOnly = new T.MeshBasicMaterial({
    colorWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 0.5,
    polygonOffsetUnits: 2,
  });
  const { tiles: pieces, relight } = terrain(venue, light.dir);
  const tiles = pieces.map((tile) => {
    const mesh = new T.Mesh(tile.levels[0], material),
      first = new T.Mesh(tile.levels[0], depthOnly);
    mesh.receiveShadow = true;
    first.renderOrder = -2;
    // Not worth it in small reflections.
    first.layers.set(detailLayer);
    scene.add(first, mesh);
    return { ...tile, mesh, first, level: 0 };
  });
  return {
    material,
    // Every tile shares its vertices.
    geometry: tiles[0].levels[0],
    relight,
    // Draw each tile as simply as looks the same from here. Focal is the pixels that a metre
    // covers from a metre away.
    update(this: void, focal: number) {
      for (const tile of tiles) {
        const allowed = (tolerance * tile.box.distanceToPoint(viewer)) / focal;
        let level = merges.length - 1;
        // A little slower to simplify than to refine, so none flickers between two.
        while (tile.errors[level] > allowed * (level > tile.level ? 0.8 : 1)) level--;
        if (level === tile.level) continue;
        tile.level = level;
        tile.mesh.geometry = tile.first.geometry = tile.levels[level];
      }
    },
  };
}
