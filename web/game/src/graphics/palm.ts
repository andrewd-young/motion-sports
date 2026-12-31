import * as T from 'three';
import type { EvergreenOutline } from './evergreenShape';
import type { grove } from './grove';
import { random } from './random.ts';
import type { Tree } from './trees';
import type { Venue } from './venue';

// A coconut palm: a slim ringed trunk that leans and then turns up toward the light,
// under a crown of arching fronds.
export function palm(
  target: ReturnType<typeof grove> | EvergreenOutline,
  { x, z, radius, height, tone = [1, 1, 1] }: Tree,
  ground: Venue['height'],
) {
  const rand = random(`${x},${z}`);
  const tall = height ?? radius * (1.9 + 1.1 * rand());
  const root = new T.Vector3(x, ground(x, z) - 0.1, z);

  const way = rand() * 6.28,
    lean = tall * (0.06 + 0.3 * rand() ** 1.6),
    sway = 0.05 * tall * (rand() - 0.5);
  const at = (t: number) => {
    const out = lean * Math.sin(t * 1.45) ** 1.2,
      across = sway * Math.sin(t * 3.1);
    return new T.Vector3(
      x + Math.cos(way) * out - Math.sin(way) * across,
      root.y + tall * t,
      z + Math.sin(way) * out + Math.cos(way) * across,
    );
  };
  const girth = 0.13 + 0.008 * tall;
  const steps = Array.from({ length: 13 }, (_, i) => (i / 12) ** 1.3);
  const { wood, spray } =
    'grow' in target ? target.grow(root, tall + 1.5, 'palm') : { wood: target, spray: undefined };
  wood.tube(
    steps.map(at),
    // A swollen foot, and a slight bulge where the fronds grow.
    steps.map((t) => girth * (1 + 0.9 * Math.exp(-t * tall * 1.7) - 0.36 * t + 0.35 * t ** 12)),
  );

  const crown = at(1);
  if (!spray) {
    // The fronds turn around their middles, about halfway out from the crown.
    const reach = 1.75 + 0.1 * tall ** 0.7;
    wood.leaves(crown, 1.65 * reach, reach, 1.65 * reach);
    return;
  }
  const color = new T.Color(),
    out = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3(),
    basis = new T.Matrix4(),
    q = new T.Quaternion();
  const bright = 0.88 + 0.26 * rand(),
    fronds = 24 + Math.floor(rand() * 12),
    spread = 0.88 + 0.28 * rand(),
    lift = 0.32 * (rand() - 0.5);
  for (let i = 0; i < fronds; i++) {
    // The youngest stand upright in the middle. The oldest hang, and the last are dry.
    const age = (i + 0.7 * rand()) / fronds,
      angle = i * 2.4 + rand() * 0.5,
      pitch = 1.32 - 1.95 * age ** 0.9 + lift + (rand() - 0.5) * 0.24;
    const size =
      spread *
      (1.75 + 0.1 * tall ** 0.7) *
      (0.72 + 0.38 * Math.sin(0.5 + 2.2 * age)) *
      (0.92 + 0.16 * rand());
    out.set(Math.cos(angle) * Math.cos(pitch), Math.sin(pitch), Math.sin(angle) * Math.cos(pitch));
    side
      .set(-Math.sin(angle), 0, Math.cos(angle))
      .addScaledVector(up.set(0, 1, 0), (rand() - 0.5) * 0.7);
    side.addScaledVector(out, -side.dot(out)).normalize();
    up.crossVectors(out, side);
    if (up.y < 0) {
      up.negate();
      side.negate();
    }
    q.setFromRotationMatrix(basis.makeBasis(out, side, up));
    const dry = age > 0.93 ? 1 : 0,
      lit = (1 - 0.5 * age) * (0.8 + 0.4 * rand());
    color.setRGB(
      tone[0] * bright * (dry ? 0.36 : 0.07 + 0.17 * lit),
      tone[1] * bright * (dry ? 0.25 : 0.15 + 0.27 * lit),
      tone[2] * bright * (dry ? 0.12 : 0.03 + 0.045 * lit),
    );
    // Cards turn about their middle.
    spray('frond', crown.clone().addScaledVector(out, size), q, size, color);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + rand() * 0.6,
      low = 0.22 + 0.2 * rand();
    const nut = crown.clone().add(new T.Vector3(Math.cos(a) * 0.24, -low, Math.sin(a) * 0.24));
    const ring = [-0.15, -0.09, 0, 0.09, 0.15];
    wood.tube(
      ring.map((y) => nut.clone().add(new T.Vector3(0, y, 0))),
      [0.01, 0.09, 0.12, 0.09, 0.01],
    );
  }
}
