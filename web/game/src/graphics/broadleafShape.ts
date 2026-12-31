import * as T from 'three';
import { random } from './random.ts';
import { forks, limbs, shootsPerFork } from './shoots.ts';
import type { ShapeSink } from './treeShape.ts';
import type { Habit, Tree } from './trees.ts';
import type { Venue } from './venue.ts';

type Broadleaf = Exclude<Habit, 'pine' | 'palm'>;
type Limb = (a: T.Vector3, b: T.Vector3, r: number, s: number) => void;
type Foliage = {
  cluster: (center: T.Vector3, size: number, lit: number) => void;
  shoot: (end: T.Vector3, a: number, v: number, size: number, lit: number) => void;
};

const taperAt = (i: number) => 1 - 0.54 * (i / (limbs - 1)) ** 5;

export function skeleton({ x, z, radius }: Tree, habit: Broadleaf, ground: number) {
  const rand = random(`${x},${z}`);
  const upright = habit === 'fastigiate';
  const width = upright ? 0.5 : habit === 'column' ? 0.82 : 1.1;
  const spread = upright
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
    const reach = 1.24 * spread * (outline + (upright ? 0.05 : 0.18) * rand());
    const rise = upright ? 0.13 + 0.86 * t + rand() * 0.055 : 0.29 + i * 0.084 + rand() * 0.31;
    return fork
      .clone()
      .add(new T.Vector3(Math.cos(angle) * reach, height * rise, Math.sin(angle) * reach));
  });
  const branching = random(`branches:${x},${z}`);
  const leaf = random(`leaf:${x},${z}`);
  const trunk = radius * 0.081 * (upright ? 0.73 : 1);
  const knee = root.clone().lerp(fork, 0.38);
  knee.x += 0.1 * rand() - 0.05;
  const leader = {
    fastigiate: height * 0.98,
    column: spread * 1.49,
    vase: spread * 0.63,
    round: spread * 0.86,
  }[habit];
  const crown = fork.clone().add(new T.Vector3(rand() - 0.5, leader, rand() - 0.5));
  const stem = [root, knee, fork, crown];
  const radii = [trunk * 1.33, trunk * 0.93, trunk * 0.72, 0.042];
  const tall = fork.y - root.y + height;
  const warmth = { fastigiate: 0.39, column: 0.52, vase: 0.78, round: 1 }[habit];
  const hue = rand() * warmth;

  // The shoots and the next bough draw from the same seed. Keep their order
  // even when only the main branches are needed.
  function branches(limb: Limb, foliage?: Foliage) {
    // Keep the lowest leaves off the ground.
    const skirt = 1.8 + 0.25 * spread;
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
      limb(base, elbow.clone().lerp(joint, 0.045), trunk * 0.54, trunk * 0.38);
      limb(elbow.clone().lerp(base, 0.06), joint, trunk * 0.4, trunk * 0.26);
      limb(joint.clone().lerp(elbow, 0.035), tip, trunk * 0.27, 0.018);
      foliage?.cluster(
        joint.clone().lerp(tip, 0.35),
        width * spread * 0.26 * taper,
        0.34 + 0.32 * exposure,
      );
      for (let j = 0; j < forks; j++) {
        const end = new T.Vector3(rand() - 0.5, rand() - 0.42, rand() - 0.5)
          .multiplyScalar(width * spread * 0.53 * taper)
          .add(tip);
        end.y = Math.max(end.y, root.y + skirt);
        const from = j % 2 ? tip : joint.clone().lerp(tip, 0.32 + 0.38 * branching());
        if (foliage) limb(from, end, 0.024, 0.006);
        foliage?.cluster(
          end,
          width * spread * taper * (0.172 + 0.07 * leaf()),
          0.58 + 0.46 * exposure,
        );
        for (let k = 0; k < shootsPerFork; k++) {
          const a = k * 2.4 + rand(),
            v = upright ? 0.24 + 0.74 * rand() : rand() * 1.65 - 0.7;
          const size =
            (upright ? 0.95 * taper : 1) * Math.min(1.08, 0.21 * spread) * (0.86 + 0.34 * rand());
          const lit = T.MathUtils.clamp(0.32 + 0.34 * v + 0.3 * exposure + rand() * 0.23, 0, 1);
          foliage?.shoot(end, a, v, size, lit);
        }
      }
    }
  }
  return { root, tall, trunk, stem, radii, branches, tips, width, spread, leaf, warmth, hue };
}

export function broadleafShape(tree: Tree, ground: Venue['height'], sink: ShapeSink) {
  const { x, z, habit } = tree;
  if (habit === 'pine' || habit === 'palm') return;
  const { stem, radii, branches, tips, width, spread } = skeleton(tree, habit, ground(x, z));
  for (let i = 1; i < stem.length; i++)
    sink.wood(stem[i - 1], stem[i], radii[i - 1], radii[i], false);
  branches((a, b, r, s) => sink.wood(a, b, r, s, true));

  // Allow for the twigs that fan out beyond the tips.
  const box = new T.Box3().setFromPoints(tips).expandByScalar(width * spread * 0.24);
  const size = box.getSize(new T.Vector3()).multiplyScalar(0.5);
  sink.leaves(box.getCenter(new T.Vector3()), size.x, size.y, size.z);
}
