export const limbs = 12;

export const forks = 4,
  shootsPerFork = 6,
  shootsPerTree = limbs * forks * shootsPerFork;
// Metres over which distant leaves merge, the share left, and how many times shorter
// than that share each shrink is. merge.glsl applies the same rule.
export type Merge = readonly [from: number, to: number, share: number, shrink: number];
export const shootMerge: Merge = [30, 62, 0.5, 12];

// Spread neighbours apart, so any leading part still fills the crown. The
// stride is coprime with the count and near its golden section.
export function shootSlot(index: number) {
  return (index * 179) % shootsPerTree;
}
// The share of a tree's leaves that can still be seen this far away.
export function keptShare(distance: number, [from, to, share, shrink]: Merge) {
  const t = Math.max(0, Math.min(1, (distance - from) / (to - from)));
  const kept = 1 - (1 - share) * t * t * (3 - 2 * t);
  return Math.min(1, kept * (1 + 1 / shrink));
}
