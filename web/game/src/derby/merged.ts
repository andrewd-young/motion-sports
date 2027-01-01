import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Join the parts of a group that never move against each other, so each material is
// drawn once. Empties the group and puts the joined parts in it.
export function merged(group: T.Group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert(),
    parts = new Map<T.Material, { shapes: T.BufferGeometry[]; shadow: boolean }>();
  group.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const { geometry, material } = mesh as T.Mesh<T.BufferGeometry, T.Material>;
    const part = parts.get(material) ?? { shapes: [], shadow: false };
    parts.set(material, part);
    part.shadow ||= mesh.castShadow;
    const shape = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    part.shapes.push(shape.applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse));
  });
  group.clear();
  for (const [material, { shapes, shadow }] of parts) {
    const mesh = new T.Mesh(mergeGeometries(shapes), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
