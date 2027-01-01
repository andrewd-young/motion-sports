import { conifer } from './conifer.ts';
import { palm } from './palm.ts';
import type { ShapeSink } from './treeShape.ts';
import type { Tree } from './trees';
import type { Venue } from './venue';
import type { Woodwork } from './woodwork';

export type EvergreenOutline = Pick<Woodwork, 'tube' | 'limb'> & Pick<ShapeSink, 'leaves'>;

// Both generators start with the trunk. Collect its tapered segments and
// substantial boughs without building bark meshes or individual sprays.
export function evergreenShape(tree: Tree, ground: Venue['height'], sink: ShapeSink) {
  let branch = false;
  const outline: EvergreenOutline = {
    tube(points, radii) {
      for (let i = 1; i < points.length; i++) {
        if (!branch || radii[i - 1] >= 0.04) {
          sink.wood(points[i - 1], points[i], radii[i - 1], radii[i], branch);
        }
      }
      branch = true;
    },
    limb(a, b, r, s) {
      if (r >= 0.04) sink.wood(a, b, r, s, true);
    },
    leaves: (center, rx, ry, rz) => sink.leaves(center, rx, ry, rz),
  };
  (tree.habit === 'pine' ? conifer : palm)(outline, tree, ground);
}
