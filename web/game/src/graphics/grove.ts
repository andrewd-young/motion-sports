import * as T from 'three';
import { crownLayer } from './crown';
import { sprayMaterials } from './leaves';
import { keptShare } from './shoots';
import { sprays } from './sprays';
import type { SprayKind } from './sprays';
import { viewer } from './viewer';
import { barkMaterial, woodwork } from './woodwork';
import type { Bark, Woodwork } from './woodwork';

// Trees in the same square of this many metres are drawn together.
const cellSize = 36,
  // Beyond this the thinnest branches are smaller than a pixel.
  twigRange = 60;

export interface Leaves {
  matrices: number[];
  colors: number[];
  trees: number[];
  ranks: number[];
}
// What one tree is built from.
export interface Growth {
  wood: Woodwork;
  spray: (kind: SprayKind, at: T.Vector3, turn: T.Quaternion, size: number, color: T.Color) => void;
}

function prepare(kind: SprayKind, crowns: T.Texture) {
  const spray = sprays[kind]();
  return { ...spray, ...sprayMaterials(spray, crowns) };
}

// Gather the wood and foliage of many trees into a few meshes per square.
export function grove(scene: T.Scene, crowns: T.Texture) {
  const cells = new Map<string, { wood: Map<Bark, Woodwork>; leaves: Map<SprayKind, Leaves> }>();
  const kinds = new Map<SprayKind, ReturnType<typeof prepare>>();
  const matrix = new T.Matrix4(),
    scale = new T.Vector3();

  function get<K, V>(map: Map<K, V>, key: K, make: () => NoInfer<V>) {
    let value = map.get(key);
    if (value === undefined) map.set(key, (value = make()));
    return value;
  }

  // Start a tree with its root here and its top this many metres above it.
  function grow({ x, y, z }: T.Vector3, tall: number, bark: Bark): Growth {
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const cell = get(cells, key, () => ({ wood: new Map(), leaves: new Map() }));
    let index = 0;
    return {
      wood: get(cell.wood, bark, () => woodwork(bark)),
      spray: (kind, at, turn, size, color) => {
        const leaves = get(cell.leaves, kind, () => ({
          matrices: [],
          colors: [],
          trees: [],
          ranks: [],
        }));
        matrix.compose(at, turn, scale.setScalar(size));
        leaves.matrices.push(...matrix.elements);
        leaves.colors.push(color.r, color.g, color.b);
        leaves.trees.push(x, y, z, tall);
        // Spreads any leading share of the ranks evenly over the tree.
        leaves.ranks.push((index++ * 0.618034) % 1);
      },
    };
  }

  function foliage(kind: SprayKind, { matrices, colors, trees, ranks }: Leaves, skyline = false) {
    const { near, far, leaf, shade, detail, merge } = get(kinds, kind, () => prepare(kind, crowns));
    // The lowest ranks come first, so the rest can be left undrawn far away.
    const order = ranks.map((_, i) => i).sort((a, b) => ranks[a] - ranks[b]);
    const pick = (from: number[], size: number) => {
      const values = new Float32Array(from.length);
      order.forEach((i, slot) => {
        for (let k = 0; k < size; k++) values[slot * size + k] = from[i * size + k];
      });
      return new T.InstancedBufferAttribute(values, size);
    };
    const tree = pick(trees, 4),
      rank = pick(ranks, 1);
    // Widen the skirt and taper the leader on the three crossed fans.
    // Per-instance scaling stays uniform so the same wind shader still works.
    const coarse = skyline ? far.clone() : far;
    if (skyline) {
      const p = coarse.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const spread = 1.02 - 0.45 * p.getX(i);
        p.setY(i, p.getY(i) * spread);
        p.setZ(i, p.getZ(i) * 0.42);
      }
      coarse.computeVertexNormals();
    }
    const [close, distant] = [skyline ? coarse : near, coarse].map((shape) => {
      const geometry = new T.BufferGeometry();
      geometry.setIndex(shape.index);
      for (const [name, attribute] of Object.entries(shape.attributes))
        geometry.setAttribute(name, attribute);
      return geometry.setAttribute('sprayTree', tree).setAttribute('sprayRank', rank);
    });
    const count = ranks.length;
    const mesh = new T.InstancedMesh(close, leaf, count);
    mesh.instanceMatrix = pick(matrices, 16);
    mesh.instanceColor = pick(colors, 3);
    mesh.receiveShadow = true;
    const cover = new T.InstancedMesh(distant, shade, count);
    cover.instanceMatrix = mesh.instanceMatrix;
    cover.layers.set(crownLayer);
    mesh.add(cover);
    // With room for the wind to move its edges.
    mesh.computeBoundingBox();
    const box = mesh.boundingBox!.clone().expandByScalar(0.5),
      root = new T.Vector3();
    // The shader measures how far a tree is from its root.
    for (let i = 0; i < trees.length; i += 4) box.expandByPoint(root.fromArray(trees, i));
    for (const each of [mesh, cover]) each.intersectsFrustum = (f) => f.intersectsBox(box);
    scene.add(mesh);
    return () => {
      const distance = box.distanceToPoint(viewer);
      mesh.geometry = distance < detail ? close : distant;
      mesh.count = cover.count = Math.ceil(count * keptShare(distance, merge));
      // Near ones first, so their depth hides costly leaves behind.
      mesh.renderOrder = distance / 1000 - 1;
    };
  }

  // Build the meshes. Returns an update to run once per frame.
  function finish() {
    const barks = new Map<Bark, T.Material>();
    const updates: (() => void)[] = [];
    for (const { wood, leaves } of cells.values()) {
      for (const [bark, work] of wood) {
        const { mesh, thick } = work.mesh(get(barks, bark, () => barkMaterial(bark)));
        mesh.geometry.computeBoundingSphere();
        const { boundingSphere } = mesh.geometry;
        scene.add(mesh);
        updates.push(() => {
          const far = boundingSphere!.distanceToPoint(viewer) > twigRange;
          mesh.geometry.setDrawRange(0, far ? thick : Infinity);
        });
      }
      for (const [kind, each] of leaves) updates.push(foliage(kind, each));
    }
    return () => {
      for (const update of updates) update();
    };
  }
  return { grow, finish, skyline: (trees: Leaves) => foliage('needle', trees, true) };
}
