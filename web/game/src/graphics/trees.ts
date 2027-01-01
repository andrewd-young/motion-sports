import * as T from 'three';
import { noise, random } from './random';
import type { Daylight } from './daylight';
import type { Venue } from './venue';
import { conifer } from './conifer';
import { grove, type Leaves } from './grove';
import { canopy } from './leaves';
import { palm } from './palm';
import { shootSlot } from './shoots';
import { skeleton } from './broadleafShape';
import { viewer } from './viewer';

export type Habit = 'round' | 'vase' | 'column' | 'fastigiate' | 'pine' | 'palm';
export interface Tree {
  x: number;
  z: number;
  // Roughly 2 for a young tree to 5 for a mature one. The crown spreads wider.
  radius: number;
  habit: Habit;
  // Metres to the top, where it is not the usual for this radius and habit.
  height?: number;
  // Leaf color relative to the common green.
  tone?: readonly [number, number, number];
}

const sprays = 4;
// Beyond this the twig fans alone carry a crown.
const shootRange = 82;

// Beyond the detailed forest the silhouette of one bough resembles a pine.
// Group these into one draw, thinning out on exposed slopes and near snow.
function treeLine(venue: Venue, woods: ReturnType<typeof grove>) {
  const {
    area: { left, right, far, near },
    height,
    snow = Infinity,
  } = venue;
  if (!venue.treeLine) return;
  const rand = random(`treeline ${left} ${far}`);
  const batch: Leaves = { matrices: [], colors: [], trees: [], ranks: [] };
  const matrix = new T.Matrix4(),
    scale = new T.Vector3(),
    euler = new T.Euler();
  const margin = 160;
  for (let i = 0; i < 11000 && batch.ranks.length < 4800; i++) {
    const x = left - margin + rand() * (right - left + 2 * margin),
      z = far - margin + rand() * (near - far + 2 * margin),
      stand = noise(x * 0.027, z * 0.027 + 4);
    if (stand < 0.46 || !venue.treeLine(x, z)) continue;
    const y = height(x, z);
    if (y > snow - 6 || Math.hypot(height(x + 2, z) - y, height(x, z + 2) - y) > 1.45) continue;
    const tall = (4 + rand() * 8 + 3 * stand) * T.MathUtils.smoothstep(snow - y, 0, 28),
      turn = rand() * Math.PI,
      value = 0.66 + rand() * 0.58;
    for (let j = 0; j < 3; j++) {
      matrix.makeRotationFromEuler(euler.set(0, turn + (j * Math.PI) / 3, Math.PI / 2, 'YXZ'));
      matrix.scale(scale.setScalar(tall * 0.5));
      matrix.setPosition(x, y + tall * 0.4, z);
      batch.matrices.push(...matrix.elements);
      batch.colors.push(0.03 * value, 0.076 * value, 0.054 * value);
      batch.trees.push(x, y, z, tall);
      // Negative ranks stay full size instead of merging like individual leaves.
      batch.ranks.push(-1);
    }
  }
  if (batch.ranks.length) woods.skyline(batch);
}

// Plant a venue's trees. Returns an update to run once per frame.
export function plantTrees(scene: T.Scene, venue: Venue, light: Daylight) {
  const blade = canopy(light.crowns.texture);
  const woods = grove(scene, light.crowns.texture);
  const crowns: { shoots: T.InstancedMesh; box: T.Box3 }[] = [];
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
    // Beside a tree on a ledge the rock can drop away for metres. Roots do not follow it down.
    const near = (px: number, pz: number) =>
      T.MathUtils.clamp(venue.height(px, pz), ground - 1.5, ground + 1.5);
    if (habit === 'pine' || habit === 'palm') {
      (habit === 'pine' ? conifer : palm)(woods, tree, near);
      continue;
    }
    const { root, tall, trunk, stem, radii, branches, leaf, warmth, hue } = skeleton(
      tree,
      habit,
      ground,
    );
    const upright = habit === 'fastigiate';
    const roots = random(`roots:${x},${z}`);

    // Stand each crown on its root at unit height. The wind reads both from
    // the object transform.
    const shoots = blade.tree();
    shoots.position.copy(root);
    shoots.scale.setScalar(tall);
    scene.add(shoots);
    shoots.updateMatrixWorld();
    const { wood, spray } = woods.grow(root, tall, 'oak');
    const pose = (at: T.Vector3, size: number) =>
      matrix.compose(point.copy(at).sub(root).divideScalar(tall), q, scale.setScalar(size / tall));

    let index = 0;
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
        const reach = size * density * (0.86 + 0.3 * leaf());
        const lightness = (0.69 + 0.6 * leaf()) * lit;
        spray(
          'twig',
          origin,
          q,
          reach,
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
      toe.y = near(toe.x, toe.z) - 0.025;
      const flare = root.clone().lerp(toe, 0.47);
      flare.y += 0.048;
      const collar = root.clone().add(new T.Vector3(0, trunk * 1.05, 0));
      wood.limb(collar, flare, trunk * 0.81, trunk * 0.41);
      wood.limb(flare, toe, trunk * 0.41, 0.017);
    }

    wood.tube(stem, radii);
    branches(wood.limb, {
      cluster,
      shoot(end, a, v, size, lit) {
        const h = Math.sqrt(1 - v * v);
        axis.set(h * Math.cos(a), v, h * Math.sin(a));
        q.setFromUnitVectors(forward, axis);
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
      },
    });
    // Cull by the crown's box, with room for the wind to move its edges.
    shoots.computeBoundingBox();
    const box = shoots.boundingBox!.clone().applyMatrix4(shoots.matrixWorld).expandByScalar(0.5);
    shoots.intersectsFrustum = (frustum) => frustum.intersectsBox(box);
    crowns.push({ shoots, box });
  }
  treeLine(venue, woods);
  const update = woods.finish();

  return () => {
    update();
    for (const { shoots, box } of crowns) {
      const distance = box.distanceToPoint(viewer);
      shoots.visible = distance < shootRange;
      if (shoots.visible) blade.update(shoots, distance);
      // Draw from near to far, so near leaves hide costly ones behind.
      shoots.renderOrder = distance / 1000 - 1;
    }
  };
}
