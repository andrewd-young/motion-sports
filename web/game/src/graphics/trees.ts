import * as T from 'three';
import { random } from './random';
import type { Daylight } from './daylight';
import type { Venue } from './venue';
import { canopy, crownFill, foliageBounds } from './leaves';
import { forks, limbs, shootSlot, shootsPerFork } from './shoots';
import { viewer } from './viewer';
import barkShader from './shaders/bark.glsl?raw';

export type Habit = 'round' | 'vase' | 'column' | 'fastigiate';
export interface Tree {
  x: number;
  z: number;
  // Roughly 2 for a young tree to 5 for a mature one. The crown spreads wider.
  radius: number;
  habit: Habit;
  // Leaf color relative to the common green.
  tone?: readonly [number, number, number];
}

const sprays = 4;
// Beyond this the twig fans alone carry a crown.
const shootRange = 82;

const taperAt = (i: number) => 1 - 0.54 * (i / (limbs - 1)) ** 5;

function skeleton({ x, z, radius, habit }: Tree, ground: number) {
  const rand = random(`${x},${z}`);
  const fastigiate = habit === 'fastigiate';
  const width = fastigiate ? 0.43 : habit === 'column' ? 0.71 : 1;
  const spread = fastigiate
    ? Math.min(5.5, radius * (1.42 + rand() * 0.29))
    : radius * (1.47 + rand() * 0.62);
  const height = spread * { fastigiate: 2.26, column: 1.32, vase: 0.96, round: 0.84 }[habit];
  const root = new T.Vector3(x, ground, z);
  const fork = root
    .clone()
    .add(new T.Vector3((rand() - 0.5) * 0.67, 2.15 + rand() * 0.7, (rand() - 0.5) * 0.67));
  const tips = Array.from({ length: limbs }, (_, i) => {
    const angle = i * 2.4 + rand() * 0.99;
    const t = i / (limbs - 1);
    // Vase branches flare above a clear bole. Columnar crowns taper around a leader.
    const outline = {
      fastigiate: 0.14 + 0.045 * Math.sin(t * 4) - 0.105 * t ** 5,
      vase: 0.36 + 0.58 * Math.sin(t * 2.58),
      column: 0.51 - 0.35 * t ** 3,
      round: Math.sqrt(1 - (i / limbs) ** 2) * 0.79,
    }[habit];
    const reach = spread * (outline + (fastigiate ? 0.05 : 0.18) * rand());
    const rise = fastigiate ? 0.13 + 0.86 * t + rand() * 0.055 : 0.29 + i * 0.084 + rand() * 0.31;
    return fork
      .clone()
      .add(new T.Vector3(Math.cos(angle) * reach, height * rise, Math.sin(angle) * reach));
  });
  return { rand, root, fork, tips, spread, height, width };
}

// Tapered tubes for every trunk and branch, merged into one mesh.
function woodwork() {
  const positions: number[] = [],
    indices: number[] = [];
  // Pass the direction of a whole trunk so its sections join without a gap.
  function limb(
    a: T.Vector3,
    b: T.Vector3,
    r: number,
    s: number,
    axis = b.clone().sub(a).normalize(),
    sides = r > 0.1 ? 14 : 5,
  ) {
    const u = new T.Vector3(0, 0, 1).cross(axis).normalize(),
      v = axis.clone().cross(u);
    const start = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const t = (i * Math.PI * 2) / sides;
      for (const [p, w] of [
        [a, r],
        [b, s],
      ] as const) {
        const x = w * Math.cos(t),
          y = w * Math.sin(t);
        positions.push(p.x + u.x * x + v.x * y, p.y + u.y * x + v.y * y, p.z + u.z * x + v.z * y);
      }
      const k = start + 2 * i,
        n = start + 2 * ((i + 1) % sides);
      indices.push(k, n, n + 1, k, n + 1, k + 1);
    }
  }
  return {
    limb,
    trunk(root: T.Vector3, knee: T.Vector3, fork: T.Vector3, crown: T.Vector3, radius: number) {
      const axis = fork.clone().sub(root).normalize();
      limb(root, knee, radius * 1.33, radius * 0.93, axis, 14);
      limb(knee, fork, radius * 0.93, radius * 0.72, axis, 14);
      limb(fork, crown, radius * 0.72, 0.042, axis, 14);
    },
    mesh(material: T.Material) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const mesh = new T.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
  };
}

function barkMaterial() {
  const material = new T.MeshStandardMaterial({ color: 0x584637, roughness: 0.84 });
  material.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 barkWorld;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbarkWorld=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      vary +
      barkShader +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb*=bark(barkWorld);',
      );
  };
  return material;
}

// Plant a venue's trees. Returns an update to run once per frame.
export function plantTrees(scene: T.Scene, venue: Venue, light: Daylight) {
  const blade = canopy(light.crowns.texture);
  const fill = crownFill(limbs * (forks + 1) * sprays, light.crowns.texture);
  const wood = woodwork();
  const crowns: { shoots: T.InstancedMesh; fans: T.InstancedMesh; box: T.Box3 }[] = [];
  const matrix = new T.Matrix4(),
    point = new T.Vector3(),
    scale = new T.Vector3(),
    tint = new T.Color(),
    axis = new T.Vector3(),
    forward = new T.Vector3(1, 0, 0),
    q = new T.Quaternion(),
    e = new T.Euler();

  for (const tree of venue.trees) {
    const { x, z, habit, tone = [1, 1, 1] } = tree;
    const ground = venue.height(x, z);
    const { rand, root, fork, tips, spread, height, width } = skeleton(tree, ground);
    const upright = habit === 'fastigiate';
    const leaf = random(`leaf:${x},${z}`),
      branching = random(`branches:${x},${z}`),
      roots = random(`roots:${x},${z}`);
    const trunk = tree.radius * 0.081 * (upright ? 0.73 : 1);

    // Stand each crown on its root at unit height. The wind reads both from
    // the object transform.
    const tall = fork.y - root.y + height;
    const shoots = blade.tree();
    const { mesh: fans, coverage } = fill.tree();
    for (const mesh of [shoots, fans]) {
      mesh.position.copy(root);
      mesh.scale.setScalar(tall);
      scene.add(mesh);
      mesh.updateMatrixWorld();
    }
    const pose = (at: T.Vector3, size: number) =>
      matrix.compose(point.copy(at).sub(root).divideScalar(tall), q, scale.setScalar(size / tall));

    let fan = 0,
      index = 0;
    const warmth = { fastigiate: 0.39, column: 0.52, vase: 0.78, round: 1 }[habit];
    const shade = leaf() * warmth,
      density = 0.79 + 0.25 * leaf();
    // Fill the gaps between branches with overlapping sprays.
    function cluster(center: T.Vector3, size: number, lit: number) {
      if (upright) size *= 2.48;
      const twist = leaf() * 6.28;
      for (let j = 0; j < sprays; j++) {
        const a = twist + j * 2.4;
        const origin = center
          .clone()
          .addScaledVector(
            new T.Vector3(Math.cos(a), leaf() - 0.5, Math.sin(a)),
            size * (upright ? 0.27 : 0.62),
          );
        q.setFromEuler(
          e.set(upright ? -0.34 + leaf() * 0.68 : -0.12 - leaf() * 1.48, a, leaf() * 3, 'YXZ'),
        );
        fans.setMatrixAt(fan, pose(origin, size * density * (0.86 + 0.3 * leaf())));
        const lightness = (0.69 + 0.6 * leaf()) * lit;
        fans.setColorAt(
          fan++,
          tint.setRGB(
            tone[0] * (0.076 + (0.1 + 0.17 * shade) * lightness),
            tone[1] * (0.159 + 0.333 * lightness),
            tone[2] * (0.044 + (0.083 - 0.052 * shade) * lightness),
          ),
        );
      }
    }

    // Roots flare out and follow the slope of the ground.
    for (let i = 0; i < 7; i++) {
      const a = 6.28 * roots(),
        reach = 0.72 + roots() * 0.6;
      const toe = new T.Vector3(x + Math.cos(a) * reach, 0, z + Math.sin(a) * reach);
      toe.y = venue.height(toe.x, toe.z) - 0.025;
      const flare = root.clone().lerp(toe, 0.47);
      flare.y += 0.048;
      const collar = root.clone().add(new T.Vector3(0, trunk * 1.05, 0));
      wood.limb(collar, flare, trunk * 0.81, trunk * 0.41);
      wood.limb(flare, toe, trunk * 0.41, 0.017);
    }

    const knee = root.clone().lerp(fork, 0.38);
    knee.x += 0.1 * rand() - 0.05;
    const leader = {
      fastigiate: height * 0.98,
      column: spread * 1.49,
      vase: spread * 0.63,
      round: spread * 0.86,
    }[habit];
    const crown = fork.clone().add(new T.Vector3(rand() - 0.5, leader, rand() - 0.5));
    wood.trunk(root, knee, fork, crown, trunk);
    // Keep the lowest leaves off the ground.
    const skirt = 1.8 + 0.25 * spread;
    const hue = rand() * warmth;
    for (const [i, tip] of tips.entries()) {
      const exposure = upright ? i / limbs : (tip.y - fork.y) / spread - 0.45;
      const taper = upright ? taperAt(i) : 1;
      const base = fork.clone().lerp(crown, upright ? i * 0.073 : i * 0.056 + rand() * 0.21);
      const joint = base.clone().lerp(tip, 0.31 + rand() * 0.37);
      joint.y += rand() * 1.18 - 0.44 + (habit === 'vase' ? spread * 0.17 : 0);
      joint.x += rand() * 0.84 - 0.42;
      joint.z += rand() * 0.84 - 0.42;
      // An ascending crotch turns out toward the light.
      const elbow = base.clone().lerp(joint, 0.42);
      elbow.y += 0.08 + 0.37 * branching();
      elbow.x += (branching() - 0.5) * 0.41;
      elbow.z += (branching() - 0.5) * 0.41;
      wood.limb(base, elbow.clone().lerp(joint, 0.045), trunk * 0.54, trunk * 0.38);
      wood.limb(elbow.clone().lerp(base, 0.06), joint, trunk * 0.4, trunk * 0.26);
      wood.limb(joint.clone().lerp(elbow, 0.035), tip, trunk * 0.27, 0.018);
      cluster(joint.clone().lerp(tip, 0.35), width * spread * 0.26 * taper, 0.34 + 0.32 * exposure);
      for (let j = 0; j < forks; j++) {
        const end = new T.Vector3(rand() - 0.5, rand() - 0.42, rand() - 0.5)
          .multiplyScalar(width * spread * 0.53 * taper)
          .add(tip);
        end.y = Math.max(end.y, root.y + skirt);
        const from = j % 2 ? tip : joint.clone().lerp(tip, 0.32 + 0.38 * branching());
        wood.limb(from, end, 0.024, 0.006);
        cluster(end, width * spread * taper * (0.172 + 0.07 * leaf()), 0.58 + 0.46 * exposure);
        for (let k = 0; k < shootsPerFork; k++) {
          const a = k * 2.4 + rand(),
            v = upright ? 0.24 + 0.74 * rand() : rand() * 1.65 - 0.7,
            h = Math.sqrt(1 - v * v);
          axis.set(h * Math.cos(a), v, h * Math.sin(a));
          q.setFromUnitVectors(forward, axis);
          const size =
            (upright ? 0.95 * taper : 1) * Math.min(1.08, 0.21 * spread) * (0.86 + 0.34 * rand());
          const lit = T.MathUtils.clamp(
            0.32 + 0.34 * axis.y + 0.3 * exposure + rand() * 0.23,
            0,
            1,
          );
          // Spread neighbours apart so any leading part still fills the crown.
          const slot = shootSlot(index++);
          shoots.setMatrixAt(slot, pose(end, size));
          shoots.setColorAt(
            slot,
            tint.setRGB(
              tone[0] * (0.018 + (0.066 + 0.082 * hue) * lit),
              tone[1] * (0.049 + 0.182 * lit),
              tone[2] * (0.021 + 0.032 * lit),
            ),
          );
        }
      }
    }
    crowns.push({ shoots, fans, box: foliageBounds(fans, coverage, shoots) });
  }
  scene.add(wood.mesh(barkMaterial()));

  return () => {
    // Draw crowns from near to far so their depth hides costly leaves behind.
    for (const { shoots, fans, box } of crowns) {
      const distance = box.distanceToPoint(viewer);
      shoots.visible = distance < shootRange;
      blade.update(shoots, distance);
      fill.update(fans, distance);
      shoots.renderOrder = fans.renderOrder = distance / 1000 - 1;
    }
  };
}
