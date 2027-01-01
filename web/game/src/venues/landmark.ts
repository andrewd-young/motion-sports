import type * as T from 'three';
import { sailboat } from '../graphics/sailboat';
import { silhouette } from '../graphics/silhouette';
import type { Plan } from './golfHole';

// Small silhouettes for scale, placed by the course designer outside the playing lanes.
export function addLandmark(
  scene: T.Scene,
  { kind, at: [x, z], yaw }: NonNullable<Plan['landmark']>,
  height: Plan['land'],
  waterLevel = 0,
) {
  const place = (mesh: T.Mesh, y: number) => {
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    scene.add(mesh);
  };
  if (kind === 'sailboat') {
    place(sailboat(), waterLevel);
    return;
  }
  const { tint, vertex, beam, mesh } = silhouette();
  const cedar = 0x75472f,
    rail = 0xb08056,
    trim = 0x44382f,
    ivory = 0xf5e6c5;
  const y = height(x, z);
  const high = kind === 'lookout',
    floor = high ? 4.3 : 0.65;
  beam(cedar, 0, floor, 0, 8.4, 0.36, 6.4);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const a = 3.65 * side,
        c = 2.7 * end;
      const ground =
        height(
          x + a * Math.cos(yaw) + c * Math.sin(yaw),
          z - a * Math.sin(yaw) + c * Math.cos(yaw),
        ) -
        y -
        0.45;
      const top = floor + (high ? 1.28 : 3.15);
      beam(cedar, a, (top + ground) / 2, c, 0.31, top - ground, 0.31);
    }
    if (high) {
      beam(rail, 0, floor + 1.21, side * 2.7, 7.6, 0.15, 0.15);
      beam(rail, side * 3.65, floor + 1.21, 0, 0.15, 0.15, 5.5);
      beam(trim, 0, floor / 2, side * 2.7, 8.4, 0.21, 0.21, side * 0.5);
    }
  }
  if (kind === 'pergola') {
    for (const side of [-1, 1]) beam(cedar, 0, 3.8, 2.7 * side, 8.9, 0.3, 0.23);
    for (let i = -9; i <= 9; i++) beam(rail, i * 0.46, 4, 0, 0.29, 0.23, 7.3);
    beam(ivory, 0, 3.66, 0, 7, 0.08, 5);
  } else if (kind === 'chalet') {
    beam(cedar, 0, 1.67, 0, 7.45, 4.3, 5.4);
    beam(trim, 2.25, 4.65, -1, 0.8, 3, 0.85);
    for (const side of [-1, 1]) {
      beam(0x873e2e, 2.17 * side, 4.68, 0, 5.04, 0.28, 7, -side * 0.43);
      tint.setHex(rail);
      vertex(-3.72, 3.8, 2.68 * side);
      vertex(3.72, 3.8, 2.68 * side);
      vertex(0, 5.62, 2.68 * side);
      for (let i = -2; i <= 2; i++) beam(0x324554, i * 1.35, 2.48, 2.72 * side, 1.1, 1.45, 0.12);
      beam(rail, 0, 1.68, 2.82 * side, 7, 0.16, 0.28);
    }
  }
  place(mesh(), y);
}
