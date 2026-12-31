import * as T from 'three';
import { closeShade } from './closeShadow';
import { sunVisibility } from './crown';
import type { Daylight } from './daylight';
import { noise, random } from './random';
import type { Venue } from './venue';
import { viewer } from './viewer';
import { detailLayer } from './water';
import { breeze } from './wind';
import wind from './shaders/wind.glsl?raw';
import bend from './shaders/blades.glsl?raw';

const patchSize = 8,
  // Tufts tried per patch where the venue asks for full cover.
  attempts = 3000,
  // Metres over which tufts shrink into the ground texture.
  range = new T.Vector2(26, 42),
  // Nearer than this, tufts have every blade.
  detail = 12,
  // Patches built per frame around the camera once the first view is ready. Those for later
  // are built one at a time.
  budget = 2;

// Narrow ribbons curl out from a shared crown, with a shaded sheath and sunlit tips.
function tuft(blades: number, segments: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < 8; i += 8 / blades) {
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a);
    for (let j = 0; j <= segments; j++) {
      const h = j / segments,
        lean = (0.19 + 0.08 * i) * h * h + 0.065 * i,
        w = (1 - 0.91 * h * h) * 0.037 * Math.sqrt(8 / blades),
        k = positions.length / 3;
      for (const side of [-w, w]) {
        positions.push(lean * dx - side * dz, h * (1 - i * 0.053), lean * dz + side * dx);
        colors.push(0.23 + 1.14 * h, 0.25 + 0.92 * h, 0.16 + 0.67 * h);
      }
      if (j) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function bladeMaterial(light: Daylight) {
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
    closeShade(shader, light.close);
    Object.assign(shader.uniforms, breeze.uniforms, {
      grassEye: { value: viewer },
      grassRange: { value: range },
    });
    const lean = 'varying vec2 bladeLean;\n';
    shader.vertexShader =
      wind +
      lean +
      'uniform vec3 grassEye; uniform vec2 grassRange;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', bend);
    // Light the blades mostly like the ground they stand on.
    shader.fragmentShader =
      lean +
      shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal=normalize(mat3(viewMatrix)*vec3(.52*bladeLean.x,1.,.52*bladeLean.y)+.24*normal);',
      );
  };
  return material;
}

// Grow 3D grass around the camera, then around the places it may cut to next. Returns an
// update to run once per frame.
export function meadow(scene: T.Scene, venue: Venue, light: Daylight) {
  const near = tuft(8, 3),
    far = tuft(4, 2),
    material = bladeMaterial(light);
  const live = new Map<string, { mesh: T.InstancedMesh; box: T.Box3; count: number } | null>();
  const transforms = new Float32Array(attempts * 16),
    colors = new Float32Array(attempts * 3);
  const matrix = new T.Matrix4(),
    scale = new T.Vector3(),
    root = new T.Vector3(),
    color = new T.Color();

  function patch(left: number, back: number) {
    const rand = random(`lawn${left},${back}`);
    const box = new T.Box3();
    let count = 0;
    for (let i = 0; i < attempts; i++) {
      const x = left + rand() * patchSize,
        z = back + rand() * patchSize;
      const cover = venue.grass(x, z);
      if (cover <= 0) continue;
      const density = cover * (0.62 + 0.38 * noise(x * 0.9, z * 0.9));
      if (density + rand() * 0.6 < 0.73) continue;
      const clump = noise(x * 2.6, z * 2.6),
        dry = noise(x * 0.11 + 7, z * 0.11);
      const h = (0.075 + rand() * 0.08 + clump * clump * 0.16) * (0.44 + 0.63 * density);
      root.set(x, venue.height(x, z) - 0.006, z);
      box.expandByPoint(root);
      matrix
        .makeRotationY(rand() * 6.28)
        .scale(scale.set(h * 0.95, h, h * 0.95))
        .setPosition(root)
        .toArray(transforms, count * 16);
      color
        .setRGB(
          0.05 + dry * dry * 0.09 + rand() * 0.03,
          0.113 + clump * 0.091,
          0.021 + rand() * 0.025,
        )
        .toArray(colors, count * 3);
      count++;
    }
    if (!count) return null;
    const mesh = new T.InstancedMesh(far, material, count);
    mesh.instanceMatrix.array.set(transforms.subarray(0, count * 16));
    mesh.instanceColor = new T.InstancedBufferAttribute(colors.slice(0, count * 3), 3);
    // Roots plus the longest bent blade.
    box.expandByScalar(0.45);
    mesh.intersectsFrustum = (frustum) =>
      box.distanceToPoint(viewer) < range.y && frustum.intersectsBox(box);
    mesh.receiveShadow = true;
    mesh.layers.set(detailLayer);
    scene.add(mesh);
    return { mesh, box, count };
  }
  // Tufts are in random order, so any leading share still covers the patch.
  function simplify() {
    for (const entry of live.values()) {
      if (!entry) continue;
      const distance = entry.box.distanceToPoint(viewer);
      entry.mesh.geometry = distance < detail ? near : far;
      entry.mesh.count = Math.ceil(
        entry.count * (1 - 0.6 * T.MathUtils.smoothstep(distance, detail, range.y)),
      );
    }
  }

  const reach = Math.ceil(range.y / patchSize),
    side = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
  // Nearest first, so that a cut to a new place fills in from the camera outward.
  const around = side
    .flatMap((i) => side.map((j) => [i, j] as const))
    .sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d);
  let last = '',
    first = true;
  const cell = (metres: number) => Math.floor(metres / patchSize);
  function stream(next: readonly T.Vector3[]) {
    let here = `${cell(viewer.x)},${cell(viewer.z)}`;
    for (const { x, z } of next) here += ` ${cell(x)},${cell(z)}`;
    if (here === last) return;
    const keep = new Set<string>();
    let built = 0,
      waiting = false;
    // Around the camera before anywhere it may cut to.
    for (const place of [viewer, ...next]) {
      for (const [right, back] of around) {
        const i = cell(place.x) + right,
          j = cell(place.z) + back,
          key = `${i},${j}`;
        keep.add(key);
        if (live.has(key)) continue;
        if (!first && built >= (place === viewer ? budget : 1)) {
          waiting = true;
          continue;
        }
        live.set(key, patch(i * patchSize, j * patchSize));
        built++;
      }
      first = false;
    }
    for (const [key, entry] of live)
      if (!keep.has(key)) {
        entry?.mesh.removeFromParent();
        entry?.mesh.dispose();
        live.delete(key);
      }
    if (!waiting) last = here;
  }
  return (next: readonly T.Vector3[]) => {
    stream(next);
    simplify();
  };
}
