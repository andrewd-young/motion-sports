import * as T from 'three';
import type { Lamp } from '../graphics/lamps';
import { towers } from './coast';
import { galvanized, lens, paintedStone } from './materials';
import { merged } from './merged';

// The beams overlap so the brightest grass gets under three times the light of the darkest. Each is
// for the right side of the park, with a twin on the left. A negative x aims across to the other side.
const beams = {
    // Low, to fit in the batter's view. Any brighter would leave a hot patch beneath.
    outfield: { high: 17.5, aim: [-50, 8, -44], power: 5900, spread: 0.81 },
    side: { high: 30, aim: [-12, 0, -85], power: 9800, spread: 0.73 },
    // Behind home plate, where nobody looks. These reach the wall, the seats and the trees.
    home: { high: 52, aim: [20, 10, -95], power: 28000, spread: 0.95 },
  } as const,
  white = 0xfff8ee,
  across = [-2.6, -1.3, 0, 1.3, 2.6],
  rows = [-1.2, 0, 1.2];

// Steel masts, each with a bank of lamps turned down on the field.
export function floodlights(height: (x: number, z: number) => number) {
  const steel = new T.MeshStandardMaterial({
      map: galvanized(),
      roughness: 0.55,
      metalness: 0.25,
    }),
    housing = new T.MeshStandardMaterial({ color: 0x3b4347, roughness: 0.6, side: T.DoubleSide }),
    stone = new T.MeshStandardMaterial({ map: paintedStone(['#b5a88f']), roughness: 0.95 }),
    shine = lens(),
    glass = new T.MeshStandardMaterial({
      map: shine,
      emissiveMap: shine,
      roughness: 0.25,
      emissive: white,
    });
  // Keep the crystals round up a tall mast.
  steel.map!.wrapT = T.RepeatWrapping;
  steel.map!.repeat.set(1, 3);
  // Just the corner of the painting, for bigger blocks.
  stone.map!.repeat.set(0.2, 0.2);

  // A bowl with cooling ribs around its back, opening toward +Z.
  const bowl = [
    [0, -0.62],
    [0.17, -0.62],
  ];
  for (let i = 0; i < 3; i++) {
    const r = 0.2 + 0.1 * i,
      z = -0.58 + 0.13 * i;
    bowl.push([r + 0.07, z], [r + 0.07, z + 0.05], [r, z + 0.06], [r + 0.04, z + 0.12]);
  }
  bowl.push([0.52, -0.02], [0.55, 0], [0.55, 0.07], [0.49, 0.07]);
  const shell = new T.LatheGeometry(
      bowl.map(([r, z]) => new T.Vector2(r, z)),
      12,
    ).rotateX(Math.PI / 2),
    visor = new T.CylinderGeometry(0.58, 0.55, 0.42, 16, 1, true, Math.PI / 2, Math.PI)
      .rotateX(Math.PI / 2)
      .translate(0, 0, 0.24),
    face = new T.CircleGeometry(0.5, 24).translate(0, 0, 0.05),
    yoke = new T.TorusGeometry(0.62, 0.035, 5, 12, Math.PI).rotateX(-Math.PI / 2);

  const group = new T.Group(),
    lamps: Lamp[] = [];
  function light(
    side: number,
    at: Lamp['at'],
    { aim: [x, y, z], power, spread }: (typeof beams)[keyof typeof beams],
    glow?: number,
  ) {
    lamps.push({ at, aim: [side * x, y, z], color: white, power, spread, glow });
  }
  for (const [x, z] of towers) {
    const beam = z < -90 ? beams.outfield : beams.side,
      { high } = beam;
    const foot = height(x, z),
      top = high - foot,
      tower = new T.Group(),
      // Where the heads face, which looks best toward the infield.
      aim = [0.15 * x, 0, -32] as const;
    tower.position.set(x, foot, z);
    tower.rotation.y = Math.atan2(aim[0] - x, aim[2] - z);
    const down = Math.atan2(high, Math.hypot(aim[0] - x, aim[2] - z));
    function add(geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      tower.add(mesh);
      return mesh;
    }
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number) =>
      add(new T.BoxGeometry(w, h, d), steel, x, y, z);

    // A block of masonry that reaches below the low side of the slope.
    add(new T.BoxGeometry(2.3, 3.6, 2.3), stone, 0, -0.9);
    add(new T.BoxGeometry(2.6, 0.24, 2.6), stone, 0, 1);
    add(new T.CylinderGeometry(0.72, 0.72, 0.1, 20), steel, 0, 1.17);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      bar(0.09, 0.2, 0.09, 0.6 * Math.sin(a), 1.26, 0.6 * Math.cos(a));
    }
    // The mast, in two lengths that slip together.
    const joint = 1.2 + 0.5 * top;
    add(new T.CylinderGeometry(0.36, 0.5, joint - 1.2, 16), steel, 0, (joint + 1.2) / 2);
    add(new T.CylinderGeometry(0.4, 0.41, 0.5, 16), steel, 0, joint);
    add(
      new T.CylinderGeometry(0.24, 0.34, top + 1.7 - joint, 16),
      steel,
      0,
      (top + 1.7 + joint) / 2,
    );

    // An arm for each row of lamps, tied together by uprights.
    for (const row of rows) bar(6.2, 0.18, 0.18, 0, top + row - 0.1, 0.36);
    for (const side of [-1, 1]) {
      bar(0.14, 2.9, 0.14, side * 1.95, top - 0.1, 0.3);
      // Struts from the mast out to the lowest arm.
      const strut = bar(0.12, 2.75, 0.12, side * 1, top - 2.15, 0.2);
      strut.rotation.z = -side * 0.79;
    }
    for (const row of rows)
      for (const out of across) {
        const head = new T.Group();
        head.position.set(out, top + row, 0.95);
        head.rotation.x = down;
        for (const [geometry, material] of [
          [shell, housing],
          [visor, housing],
          [yoke, steel],
          [face, glass],
        ] as const)
          head.add(new T.Mesh(geometry, material));
        tower.add(head);
      }

    // A railed catwalk behind the lamps, and the ladder up to it.
    const deck = top - 2;
    bar(6, 0.08, 0.9, 0, deck, -0.65);
    for (const y of [0.55, 1.1]) bar(6, 0.05, 0.05, 0, deck + y, -1.08);
    for (let i = -3; i <= 3; i++) bar(0.05, 1.1, 0.05, i * 0.98, deck + 0.55, -1.08);
    const rungs = Math.floor((deck - 1.6) / 0.35);
    for (const side of [-1, 1]) bar(0.06, deck - 1.2, 0.06, 0.72, (deck + 1.2) / 2, side * 0.24);
    for (let i = 0; i <= rungs; i++) bar(0.04, 0.04, 0.48, 0.72, 1.5 + i * 0.35, 0);
    for (let y = 2.5; y < deck; y += 2.6) bar(0.5, 0.05, 0.05, 0.5, y, 0);
    group.add(tower);

    // One light stands for the whole bank, just in front of its glass.
    const reach = 1.6 / Math.hypot(aim[0] - x, aim[2] - z);
    light(Math.sign(x), [x + reach * (aim[0] - x), high, z + reach * (aim[2] - z)], beam, 26);
  }
  for (const side of [-1, 1]) light(side, [side * 58, beams.home.high, 50], beams.home);
  return {
    towers: merged(group),
    lamps,
    // Level is how far up they are, from 0 to 1.
    dim(level: number) {
      glass.emissiveIntensity = 4 * level;
    },
  };
}
