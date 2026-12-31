import * as T from 'three';
import type { grove } from './grove';
import { random } from './random';
import type { Tree } from './trees';
import type { Venue } from './venue';

const { clamp, lerp, smoothstep } = T.MathUtils;
// Half the length of a spray, in metres. Taller trees grow more of them, not bigger ones.
const sprayReach = 1.02;

// A tall evergreen: a straight trunk set with boughs that rise near the top and droop
// lower down. Past about 25 m it is an old tree, with a massive fluted trunk that is
// bare to a third of its height and an open, uneven crown.
export function conifer(
  { grow }: ReturnType<typeof grove>,
  { x, z, radius, height, tone = [1, 1, 1] }: Tree,
  ground: Venue['height'],
) {
  const rand = random(`${x},${z}`);
  const tall = height ?? radius * (3.6 + 1.3 * rand());
  const old = smoothstep(tall, 21, 34);
  const root = new T.Vector3(x, ground(x, z) - 0.1, z);
  const { wood, spray } = grow(root, tall, 'cedar');
  const reach = radius * lerp(0.72, 0.86, old) * (0.9 + 0.2 * rand());
  const trunk = Math.max(0.12, 0.26 * (tall / 17) ** 2.25);

  // The trunk leans a little and tapers to the leader. Old ones flare into buttresses.
  const lean = new T.Vector3(rand() - 0.5, 0, rand() - 0.5).multiplyScalar(0.035 * tall);
  const at = (t: number) =>
    root
      .clone()
      .addScaledVector(lean, t * t)
      .setY(root.y + tall * t);
  const heights = [0, 0.012, 0.03, 0.07, 0.16, 0.45, 0.99];
  const thick = (t: number) => trunk * (0.97 * (1 - t) ** 0.8 + 0.012);
  const turn = rand() * 6.28;
  wood.tube(
    heights.map(at),
    heights.map((t) => thick(t) * (1 + 0.42 * Math.exp((-t * tall) / (2.2 * trunk + 0.15)))),
    old > 0.3
      ? (a, i) => {
          const low = Math.exp((-heights[i] * tall) / 5);
          return (
            1 +
            (0.03 + 0.11 * low) * Math.sin(7 * a + turn) +
            (0.02 + 0.06 * low) * Math.sin(11 * a + 2 * turn)
          );
        }
      : undefined,
  );

  const clear = tall * lerp(0.1 + 0.07 * rand(), 0.3, old),
    crown = tall - clear;
  const color = new T.Color(),
    along = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3(),
    basis = new T.Matrix4(),
    q = new T.Quaternion(),
    roll = new T.Quaternion(),
    forward = new T.Vector3(1, 0, 0);
  const warm = rand(),
    bright = 0.86 + 0.28 * rand();
  // Dark and blue inside and low down, paler at the tips.
  const paint = (lit: number) =>
    color.setRGB(
      tone[0] * bright * (0.026 + (0.075 + 0.05 * warm) * lit),
      tone[1] * bright * (0.062 + 0.2 * lit),
      tone[2] * bright * (0.04 + (0.095 - 0.045 * warm) * lit),
    );

  const boughs = Math.round(crown / lerp(0.15, 0.145, old));
  for (let i = 0; i < boughs; i++) {
    const t = (i + rand()) / boughs,
      angle = i * 2.4 + rand() * 0.7;
    // Old crowns are lumpy, with gaps where boughs have broken off.
    if (old > 0.3 && rand() < 0.12) continue;
    const cone = (1 - t) ** 0.88 * smoothstep(t, -0.12, 0.1),
      column = (1 - t ** 2.1) * (0.62 + 0.38 * smoothstep(t, 0, 0.3));
    const length =
      reach * lerp(cone, column, old) * (lerp(0.84, 0.6, old) + lerp(0.3, 0.55, old) * rand()) +
      0.25;
    const base = at((clear + crown * t) / tall);
    const rise = lerp(0.02, 0.7, t ** 1.4) + 0.16 * (rand() - 0.5);
    along.set(Math.cos(angle), 0, Math.sin(angle));
    // Out along the bough, which bends down under its weight and lifts at the very end.
    const sag = lerp(0.3, 0.12, t) + 0.12 * rand();
    const point = (s: number) =>
      base
        .clone()
        .addScaledVector(along, s * length)
        .setY(base.y + length * (rise * s - sag * s * s + 0.6 * sag * s ** 5));
    const thickness = Math.min(thick((clear + crown * t) / tall) * 0.5, 0.012 + 0.0125 * length);
    wood.tube([point(0), point(0.45), point(0.93)], [thickness, thickness * 0.65, 0.008]);

    const size = Math.min(sprayReach, 0.36 + 0.44 * length);
    const stations = Math.max(1, Math.ceil((length * 0.86) / (size * 0.74)));
    for (let k = 0; k < stations; k++) {
      const s = clamp(1 - ((k + 0.36) * size * 0.74) / length, 0.12, 1);
      const center = point(s);
      const slope = point(s + 0.05)
        .sub(point(s - 0.05))
        .normalize();
      // Wide boughs fork, so sprays fan out to both sides of all but the tip.
      const pair = k === 0 ? [0] : [-1, 1];
      for (const hand of pair) {
        const out = slope
          .clone()
          .addScaledVector(side.set(-along.z, 0, along.x), hand * (0.5 + 0.4 * rand()))
          .normalize();
        side.set(0, 1, 0).cross(out).normalize();
        up.crossVectors(out, side);
        q.setFromRotationMatrix(basis.makeBasis(out, side, up));
        q.multiply(roll.setFromAxisAngle(forward, hand * 0.3 + (rand() - 0.5) * 0.7));
        const where = center
          .clone()
          .addScaledVector(out, hand ? size * 0.35 : 0)
          .add(new T.Vector3(0, (rand() - 0.6) * 0.16, 0));
        const lit = (0.3 + 0.7 * s) * (0.55 + 0.45 * t) * (0.7 + 0.6 * rand());
        spray('needle', where, q, size * (0.88 + 0.26 * rand()), paint(lit));
      }
    }
  }
  // The leader stands in a tuft of its own.
  for (let i = 0; i < 4; i++) {
    along.set(Math.cos(i * 1.6), 2.2, Math.sin(i * 1.6)).normalize();
    q.setFromUnitVectors(forward, along);
    const tip = at(0.985).addScaledVector(along, 0.12);
    spray('needle', tip, q, 0.42, paint(1));
  }
}
