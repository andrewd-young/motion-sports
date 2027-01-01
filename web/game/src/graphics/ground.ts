import * as T from 'three';
import { closeShade } from './closeShadow';
import { groveShade, sunVisibility } from './crown';
import type { Daylight } from './daylight';
import { random } from './random';
import type { Venue } from './venue';
import groundShader from './shaders/ground.glsl?raw';

const files = import.meta.glob<string>('./textures/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
// Shortest to longest, as numbered in ground.glsl, with a gap for the woods. Any rock and snow follow.
const turf = ['Grass008', 'Grass005', 'Grass006', 'Grass001', '', 'Ground093C'];
// What the woods layer among them wears, and its tint toward natural color.
const woods = {
  moss: { scan: 'Ground037', tone: [0.29, 0.43, 0.45] },
  needles: { scan: 'forrest_ground_03', tone: [0.34, 0.35, 0.35] },
};
// Bare rock: metres per repeat, the brightness that leaves its edge where the venue put it on
// average, how strongly its scan leans the light, a tint toward natural color, how clearly it
// lies in level beds, the color of the dust on its ledges, and how much green grows there.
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
function landLight(
  columns: number[],
  rows: number[],
  positions: number[],
  area: Area,
  sun: T.Vector3,
) {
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
  const flat = Math.hypot(sun.x, sun.z),
    height = sun.y / flat;
  const w = Math.ceil(wide / every) + 1,
    h = Math.ceil(rows.length / every) + 1;
  const coarse = new Float32Array(w * h * 2);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const column = Math.min(i * every, wide - 1),
        row = Math.min(j * every, rows.length - 1);
      const x = columns[column],
        z = rows[row],
        y = positions[3 * (row * wide + column) + 1] + 0.3;
      const shade = rise(x, y, z, sun.x / flat, sun.z / flat, 700);
      // Skylight is lost up to the skyline on each side.
      let sky = 0;
      for (let k = 0; k < 6; k++) {
        const s = rise(x, y, z, Math.cos(k * 1.047), Math.sin(k * 1.047), 60);
        sky += 1 / (1 + s * s) / 6;
      }
      coarse[(j * w + i) * 2] = 1 - T.MathUtils.smoothstep(shade, height * 0.93, height * 1.07);
      coarse[(j * w + i) * 2 + 1] = sky;
    }
  const result = new Float32Array((positions.length / 3) * 2);
  for (let n = 0; n < positions.length / 3; n++) {
    // Extra vertices of fine cells come after the grid and find their place by position.
    const i = n < wide * rows.length ? n % wide : lineAt(columns, x0, x1, positions[3 * n]),
      j =
        n < wide * rows.length ? Math.floor(n / wide) : lineAt(rows, z0, z1, positions[3 * n + 2]);
    const a = Math.floor(i / every),
      b = Math.floor(j / every),
      u = i / every - a,
      v = j / every - b,
      p = (b * w + a) * 2;
    for (let c = 0; c < 2; c++)
      result[2 * n + c] =
        (coarse[p + c] * (1 - u) + coarse[p + 2 + c] * u) * (1 - v) +
        (coarse[p + 2 * w + c] * (1 - u) + coarse[p + 2 * w + 2 + c] * u) * v;
  }
  return result;
}
// Fine cells are split this many times each way, to about 9 cm.
const splits = 8;
// Cells along each side of a tile. Tiles out of view are not drawn.
const tileCells = 64;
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
    across = Math.ceil((columns.length - 1) / tileCells);
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < columns.length - 1; i++) {
      const tile = (tiles[Math.floor(j / tileCells) * across + Math.floor(i / tileCells)] ??= []);
      const n = isFine(i, j) ? splits : 1,
        size = splits / n;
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
  whole.setAttribute(
    'landLight',
    new T.BufferAttribute(landLight(columns, rows, positions, area, sun), 2),
  );
  // The tiles share one set of vertices.
  return tiles.map((indices) => {
    const geometry = new T.BufferGeometry();
    Object.assign(geometry.attributes, whole.attributes);
    geometry.setIndex(indices);
    const box = new T.Box3(),
      point = new T.Vector3();
    for (const i of indices) box.expandByPoint(point.fromArray(positions, 3 * i));
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new T.Sphere());
    return geometry;
  });
}

export async function ground(scene: T.Scene, venue: Venue, light: Daylight) {
  const { area, surfaces, rock, snow, woodland = 'moss' } = venue,
    { left, right, far, near } = area;
  const wears = rock && rocks[rock.scan];
  const scans = [
    ...turf.map((scan) => scan || woods[woodland].scan),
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
      ? `#define ROCK 6
const float rockRepeat=${wears.repeat.toFixed(2)},rockRelief=${wears.relief.toFixed(2)},rockBeds=${wears.beds.toFixed(2)},rockShade=${wears.shade.toFixed(3)};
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
    // Detached stone adds a third value for its dry or wet albedo.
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
          vec3 lean;
          diffuseColor.rgb=groundColor(groundWorld,inverseTransformDirection(normalize(vNormal),viewMatrix),lean);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize(normal+mat3(viewMatrix)*lean);',
        )
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=landShade.y;');
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
    groveShade(shader, light.grove);
    closeShade(shader, light.close);
    const sun = 'directLight.color*=cloudSun(receiver);';
    shader.fragmentShader = shader.fragmentShader.replace(
      sun,
      `${sun}\ndirectLight.color*=landShade.x;`,
    );
  };
  for (const tile of terrain(venue, light.dir)) {
    const mesh = new T.Mesh(tile, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return material;
}
