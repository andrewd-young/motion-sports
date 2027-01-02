import * as T from 'three';
import type { EvergreenOutline } from './evergreenShape';
import type { grove } from './grove';
import { random } from './random.ts';
import type { Tree } from './trees';
import type { Venue } from './venue';

const { clamp, lerp, smoothstep } = T.MathUtils;
// Half the length of a spray before it fans out with the bough, in metres.
const sprayReach = 1.02;

// A tall evergreen: a tapered trunk set with boughs that rise near the top and droop
// lower down. Past about 25 m it is an old tree, with a massive fluted trunk that is
// bare to a third of its height and an open, uneven crown.
export function conifer(
  target: Pick<ReturnType<typeof grove>, 'grow'> | EvergreenOutline,
  { x, z, radius, height, tone = [1, 1, 1] }: Tree,
  ground: Venue['height'],
) {
  const rand = random(`${x},${z}`);
  const tall = height ?? radius * (3.6 + 1.3 * rand());
  const old = smoothstep(tall, 21, 34);
  const root = new T.Vector3(x, ground(x, z) - 0.1, z);
  const { wood, spray } =
    'grow' in target ? target.grow(root, tall, 'cedar') : { wood: target, spray: undefined };
  // The same stand includes full skirts, high open crowns and narrow spires.
  // Wind shortens the branches on one flank and bows the upper trunk away.
  const form = rand(),
    spire = smoothstep(form, 0.63, 0.95) * (1 - old),
    open = smoothstep(1 - form, 0.56, 0.92) * smoothstep(tall, 8, 16),
    exposure = rand() ** 2 * (1 - old),
    lee = 0.52 + 2.4 * (rand() - 0.5);
  // Let mature trees spread out sideways. Keep the number of sprays and
  // the positions of the branch joints along each bough unchanged.
  const spread = lerp(1.24, 1.5, old);
  const reach = radius * lerp(0.82 - 0.22 * spire, 0.86, old);
  // The old trees gain height faster than girth once above the canopy.
  const trunk = Math.max(0.12, 0.26 * (Math.min(tall, 21) / 17) ** 2.25 * Math.max(1, tall / 21));

  // The trunk leans a little and tapers to the leader. Old ones flare into buttresses.
  const lean = new T.Vector3(Math.cos(lee), 0, Math.sin(lee)).multiplyScalar(
    (0.008 + 0.066 * exposure) * tall,
  );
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

  const clear = tall * lerp(0.1 + 0.085 * rand() + 0.25 * open, 0.3, old),
    crown = tall - clear;
  if (!spray) {
    // Overlapping lower and upper skirts approximate the narrowing crown.
    const width = spread * reach * (0.77 + 0.18 * old);
    wood.leaves(at((clear + 0.33 * crown) / tall), width, 0.37 * crown, width);
    wood.leaves(at((clear + 0.66 * crown) / tall), width * 0.63, 0.34 * crown, width * 0.63);
  }
  const color = new T.Color(),
    along = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3(),
    basis = new T.Matrix4(),
    q = new T.Quaternion(),
    roll = new T.Quaternion(),
    forward = new T.Vector3(1, 0, 0);
  const warm = rand(),
    bright = 0.73 + 0.48 * rand();
  // Dark and blue inside and low down, paler at the tips.
  const paint = (lit: number) =>
    color.setRGB(
      tone[0] * bright * (0.026 + (0.075 + 0.05 * warm) * lit),
      tone[1] * bright * (0.062 + 0.2 * lit),
      tone[2] * bright * (0.04 + (0.095 - 0.045 * warm) * lit),
    );

  // A few snapped lower limbs remain on the exposed trunk.
  for (let i = 0; i < Math.floor(clear * 0.85); i++) {
    const base = at(((i + 0.4) * 1.05) / tall),
      a = i * 2.4 + turn,
      length = trunk + 0.16 + 0.55 * rand();
    const end = base
      .clone()
      .add(new T.Vector3(length * Math.cos(a), -rand() * 0.33, length * Math.sin(a)));
    wood.limb(base, end, 0.052, 0.014);
  }
  // Broken wood settles beside some trunks. Use the same bark batch and
  // distance cutoff as small branches, burying both ends in the litter.
  if (tall > 10 && old < 0.3 && rand() < 0.32) {
    const fallen = (s: number, lift: number) => {
      const px = x + Math.cos(turn) + s * Math.sin(turn),
        pz = z + Math.sin(turn) - s * Math.cos(turn);
      return new T.Vector3(px, ground(px, pz) + lift, pz);
    };
    const mid = fallen(0, 0.085);
    wood.tube([fallen(-1.35, -0.06), mid, fallen(1.52, -0.04)], [0.068, 0.084, 0.029]);
    const fork = mid.clone().add(new T.Vector3(0.46 * Math.cos(turn), 0.23, 0.46 * Math.sin(turn)));
    wood.limb(mid, fork, 0.035, 0.014);
  }
  const boughs = Math.round(crown / lerp(0.16, 0.145, old));
  for (let i = 0; i < boughs; i++) {
    const t = (i + rand()) / boughs,
      angle = i * 2.4 + rand() * 0.7;
    // Gaps where boughs have broken off; the leader stays intact.
    if (t < 0.88 && rand() < 0.12 * Math.max(old, open)) continue;
    const cone = (1 - t) ** 0.88 * smoothstep(t, -0.12, 0.1),
      column = (1 - t ** 2.1) * (0.62 + 0.38 * smoothstep(t, 0, 0.3));
    const outline = lerp(cone, column, Math.max(old, 0.76 * open)),
      flank = 1 + 0.34 * exposure * Math.cos(angle - lee),
      length = reach * outline * flank * (0.69 + 0.54 * rand()) + 0.25;
    const base = at((clear + crown * t) / tall);
    const rise = lerp(0.02, 0.7, t ** 1.4) + 0.16 * (rand() - 0.5);
    along.set(Math.cos(angle), 0, Math.sin(angle));
    // Out along the bough, which bends down under its weight and lifts at the very end.
    const sag = lerp(0.26 + 0.38 * spire, 0.12, t) + 0.17 * rand();
    const point = (s: number) =>
      base
        .clone()
        .addScaledVector(along, s * length * spread)
        .setY(base.y + length * (rise * s - sag * s * s + 0.6 * sag * s ** 5));
    const thickness = Math.min(
      thick((clear + crown * t) / tall) * 0.5,
      0.012 + 0.0125 * length * spread,
    );
    wood.tube([point(0), point(0.45), point(0.93)], [thickness, thickness * 0.65, 0.008]);

    const size = Math.min(sprayReach, 0.42 + 0.5 * length);
    const stations = Math.max(1, Math.ceil((length * 0.86) / (size * 0.74)));
    for (let k = 0; k < stations; k++) {
      const s = clamp(1 - ((k + 0.36) * size * 0.74) / length, 0.12, 1);
      const center = spray && point(s);
      const slope =
        spray &&
        point(s + 0.05)
          .sub(point(s - 0.05))
          .normalize();
      // Wide boughs fork, so sprays fan out to both sides of all but the tip.
      const pair = k === 0 ? [0] : [-1, 1];
      for (const hand of pair) {
        // The next bough must start at the same seed even when we skip drawing needles.
        const fan = hand * (0.5 + 0.4 * rand()),
          twist = hand * 0.3 + (rand() - 0.5) * 0.7,
          lift = (rand() - 0.6) * 0.16,
          lit = (0.3 + 0.7 * s) * (0.55 + 0.45 * t) * (0.7 + 0.6 * rand()),
          scale = size * spread * (0.88 + 0.26 * rand());
        if (!spray || !center || !slope) continue;
        const out = slope
          .clone()
          .addScaledVector(side.set(-along.z, 0, along.x), fan)
          .normalize();
        side.set(0, 1, 0).cross(out).normalize();
        up.crossVectors(out, side);
        q.setFromRotationMatrix(basis.makeBasis(out, side, up));
        q.multiply(roll.setFromAxisAngle(forward, twist));
        const where = center
          .clone()
          .addScaledVector(out, hand ? size * spread * 0.35 : 0)
          .add(new T.Vector3(0, lift, 0));
        spray('needle', where, q, scale, paint(lit));
      }
    }
  }
  if (!spray) return;
  // The leader stands in a tuft of its own.
  for (let i = 0; i < 4; i++) {
    along.set(Math.cos(i * 1.6), 2.2, Math.sin(i * 1.6)).normalize();
    q.setFromUnitVectors(forward, along);
    const tip = at(0.985).addScaledVector(along, 0.12);
    spray('needle', tip, q, 0.42, paint(1));
  }
}
