import * as T from 'three';
import { frondTexture, needleTexture, twigTexture } from './twig';
import type { Spray } from './leaves';

// A card from -1 to 1 along its branch and as wide as asked, bent out of its plane.
function card(
  along: number,
  across: number,
  width: number,
  bend: (x: number, y: number) => readonly [x: number, z: number],
) {
  const plane = new T.PlaneGeometry(2, 2 * width, along, across);
  const vertices = plane.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getY(i);
    const [x, z] = bend(vertices.getX(i), y);
    vertices.setXYZ(i, x, y, z);
  }
  plane.computeVertexNormals();
  return plane;
}

const twig = (cells: number) =>
  card(cells, cells, 1, (x, y) => [
    x,
    0.19 * (1 - x * x - y * y) + 0.13 * Math.sin(7 * x + 3 * y) * Math.cos(6 * y),
  ]);
// Side twigs hang from the middle, and the tip droops.
const bough = (along: number, across: number) =>
  card(along, across, 0.72, (x, y) => [x, 0.12 - 0.62 * Math.abs(y) ** 1.15 - 0.12 * x * x]);
// A palm frond arches over under its own weight, and its leaflets hang from the rib.
const arch = 1.25;
const frond = (cells: number) =>
  card(cells, 2, 0.26, (x, y) => {
    const t = (arch * (x + 1)) / 2,
      hang = 0.62 * Math.abs(y);
    return [
      -1 + (2 * Math.sin(t)) / arch - hang * Math.sin(t) * 0.6,
      (-2 * (1 - Math.cos(t))) / arch - hang,
    ];
  });

// Every kind of foliage. Built when a venue first grows it.
export const sprays = {
  twig: (): Spray => ({
    map: twigTexture(),
    near: twig(4),
    // The canopy map's 55 mm texels cannot resolve the finer ripples.
    far: twig(2),
    detail: 55,
    merge: [80, 180, 0.6, 12],
    limber: '1.',
  }),
  needle: (): Spray => ({
    map: needleTexture(),
    near: bough(2, 4),
    far: bough(1, 2),
    detail: 45,
    merge: [40, 115, 0.28, 12],
    limber: '.3+.5*uv.x',
  }),
  frond: (): Spray => ({
    map: frondTexture(),
    near: frond(9),
    far: frond(4),
    detail: 40,
    merge: [130, 260, 0.75, 12],
    limber: '.3+2.2*uv.x*uv.x',
  }),
};
export type SprayKind = keyof typeof sprays;
