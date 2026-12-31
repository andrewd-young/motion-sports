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

// Tufts tried per patch where the venue asks for full cover.
const attempts = 3000,
  // Nearer than this, tufts have every blade.
  detail = 12,
  // Patches built per frame once the first view is ready.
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

function bladeMaterial(light: Daylight, range: T.Vector2) {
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

// The short blades need only a single segment and disappear into the scan within six metres.
function layer(scene: T.Scene, venue: Venue, light: Daylight, cropped: boolean) {
  const patchSize = cropped ? 6 : 8,
    range = cropped ? new T.Vector2(3, 6) : new T.Vector2(26, 42),
    far = tuft(4, cropped ? 1 : 2),
    near = cropped ? far : tuft(8, 3),
    material = bladeMaterial(light, range);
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
      const cover = venue.grass(x, z, cropped);
      if (cover <= 0) continue;
      const density = cover * (0.62 + 0.38 * noise(x * 0.9, z * 0.9));
      if (density + rand() * 0.6 < 0.73) continue;
      const clump = noise(x * 2.6, z * 2.6),
        dry = noise(x * 0.11 + 7, z * 0.11);
      const h = cropped
        ? 0.016 + clump * 0.008
        : (0.075 + rand() * 0.08 + clump * clump * 0.16) * (0.44 + 0.63 * density);
      const width = h * (cropped ? 1.45 : 0.95);
      root.set(x, venue.height(x, z) - 0.006, z);
      box.expandByPoint(root);
      matrix
        .makeRotationY(rand() * 6.28)
        .scale(scale.set(width, h, width))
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

  const reach = Math.ceil(range.y / patchSize);
  let last = '',
    first = true;
  function stream(available: number) {
    const a = Math.floor(viewer.x / patchSize),
      b = Math.floor(viewer.z / patchSize);
    const here = `${a},${b}`;
    if (here === last) return available;
    const keep = new Set<string>();
    let built = 0,
      waiting = false;
    for (let i = a - reach; i <= a + reach; i++)
      for (let j = b - reach; j <= b + reach; j++) {
        // Skip corners outside the fade even from the nearest edge of the camera's cell.
        const dx = Math.max(0, Math.abs(i - a) - 1),
          dz = Math.max(0, Math.abs(j - b) - 1);
        if (dx * dx + dz * dz >= (range.y / patchSize) ** 2) continue;
        const key = `${i},${j}`;
        keep.add(key);
        if (live.has(key)) continue;
        if (!first && built === available) {
          waiting = true;
          continue;
        }
        live.set(key, patch(i * patchSize, j * patchSize));
        built++;
      }
    for (const [key, entry] of live)
      if (!keep.has(key)) {
        entry?.mesh.removeFromParent();
        entry?.mesh.dispose();
        live.delete(key);
      }
    const remaining = first ? available : available - built;
    first = false;
    // A partial move may already have evicted patches from the last complete cell.
    last = waiting ? '' : here;
    return remaining;
  }
  return (available: number) => {
    const remaining = stream(available);
    if (!cropped) simplify();
    return remaining;
  };
}

// Share the streaming budget, filling the foreground first.
export function meadow(scene: T.Scene, venue: Venue, light: Daylight) {
  const short = layer(scene, venue, light, true),
    tall = layer(scene, venue, light, false);
  return () => tall(short(budget));
}
