import { Vector3 } from 'three';
import { broadleafShape } from '../graphics/broadleafShape.ts';
import { evergreenShape } from '../graphics/evergreenShape.ts';
import type { Tree } from '../graphics/trees';
import type { Venue } from '../graphics/venue';

interface Wood {
  a: Vector3;
  axis: Vector3;
  length: number;
  radius: number;
  taper: number;
  shift: number;
  low: number;
  high: number;
  branch: boolean;
}

function shape(tree: Tree, height: Venue['height']) {
  const wood: Wood[] = [],
    leaves: { center: Vector3; scale: Vector3 }[] = [];
  const build = tree.habit === 'pine' || tree.habit === 'palm' ? evergreenShape : broadleafShape;
  build(tree, height, {
    wood(a, b, r, s, branch) {
      const axis = new Vector3().subVectors(b, a);
      let length = axis.length();
      // A very short joint can be entirely inside its wider end.
      if (length <= Math.abs(s - r)) {
        if (s > r) a = b;
        r = s = Math.max(r, s);
        length = 0;
      }
      const taper = length ? (s - r) / length : 0;
      wood.push({
        a,
        axis: axis.normalize(),
        length,
        radius: r,
        taper,
        shift: taper / Math.sqrt(1 - taper * taper),
        low: Math.min(a.y - r, b.y - s),
        high: Math.max(a.y + r, b.y + s),
        branch,
      });
    },
    leaves(center, rx, ry, rz) {
      leaves.push({ center, scale: new Vector3(1 / rx, 1 / ry, 1 / rz) });
    },
  });
  return { wood, leaves };
}

interface Stand {
  tree: Tree;
  reach: number;
  shape?: ReturnType<typeof shape>;
}
const cell = (x: number) => Math.floor(x / 10);
const key = (i: number, j: number) => i * 65536 + j;

// Index only the tree locations at first. Grow the detailed shapes once,
// when a shot comes close enough. No mesh, camera or render loop needed.
function index(trees: Tree[]) {
  const cells = new Map<number, Stand[]>();
  for (const tree of trees) {
    const { x, z, radius, height = 0 } = tree;
    // Allow for leaning trunks, wide crowns and a full step of ball travel.
    const reach = 3 * radius + 0.4 * height + 2;
    const stand: Stand = { tree, reach };
    for (let i = cell(x - reach); i <= cell(x + reach); i++)
      for (let j = cell(z - reach); j <= cell(z + reach); j++) {
        const k = key(i, j);
        const list = cells.get(k);
        if (list) list.push(stand);
        else cells.set(k, [stand]);
      }
  }
  return cells;
}
const forests = new WeakMap<Tree[], { height: Venue['height']; cells: ReturnType<typeof index> }>();

// The ball moves farther than a branch is thick in a single step. Sweep
// all the way to the new position, including the round ends of each limb.
export function treeContact(trees: Tree[], height: Venue['height'], radius: number) {
  let forest = forests.get(trees);
  if (!forest || forest.height !== height) {
    forest = { height, cells: index(trees) };
    forests.set(trees, forest);
  }
  const { cells } = forest;
  const start = new Vector3(),
    move = new Vector3(),
    normal = new Vector3(),
    offset = new Vector3();
  const hit = { at: 1, normal, branch: false, width: 0, drag: 1 };
  let travel = 0;
  function sweep(piece: Wood) {
    const { a, axis, length, radius: r, taper, branch } = piece;
    let t = 0;
    // Advance to the tangent plane of the closest point. For a taper the
    // nearest sphere along the axis is shifted toward the thick end.
    for (let i = 0; i < 8 && t < hit.at; i++) {
      offset.subVectors(start, a).addScaledVector(move, t);
      const along = offset.dot(axis);
      const across = Math.sqrt(Math.max(0, offset.lengthSq() - along * along));
      const u = Math.min(length, Math.max(0, along + across * piece.shift));
      offset.addScaledVector(axis, -u);
      const distance = offset.length(),
        width = r + taper * u;
      const gap = distance - width - radius;
      // A yielding branch only gives one impulse as the ball passes through.
      if (gap > travel || (branch && t === 0 && gap < 0.00001)) return;
      offset.divideScalar(distance || 1);
      const closing = -move.dot(offset);
      if (closing <= 0) return;
      if (gap < 0.00001) {
        normal.copy(offset);
        hit.at = t;
        hit.branch = branch;
        hit.width = width;
        return;
      }
      t += gap / closing;
    }
  }
  return (x: number, y: number, z: number, dx: number, dy: number, dz: number, branches = true) => {
    const stands = cells.get(key(cell(x), cell(z)));
    if (!stands) return;
    start.set(x, y, z);
    move.set(dx, dy, dz);
    travel = move.length();
    const bottom = Math.min(y, y + dy) - radius,
      top = Math.max(y, y + dy) + radius;
    hit.at = 1;
    let density = 0;
    for (const stand of stands) {
      const { tree, reach } = stand;
      if ((tree.x - x) ** 2 + (tree.z - z) ** 2 > reach * reach) continue;
      const { wood, leaves } = (stand.shape ??= shape(tree, height));
      for (const piece of wood) {
        if (piece.high < bottom || piece.low > top || (piece.branch && !branches)) continue;
        sweep(piece);
      }
      for (const { center, scale } of leaves) {
        const d = offset
          .subVectors(start, center)
          .addScaledVector(move, 0.5)
          .multiply(scale)
          .lengthSq();
        if (d < 1) density += 1 - d;
      }
    }
    if (hit.at === 1 && !density) return;
    hit.drag = Math.exp(-0.12 * Math.min(density, 2) * travel * hit.at);
    return hit;
  };
}
