import * as T from 'three';
import { sailboat } from '../graphics/sailboat';
import { crowd, type Look } from '../graphics/crowd';
import { random } from '../graphics/random';
import { bursts } from './bursts';
import { coast, light, sea } from './coast';
import { floodlights } from './floodlights';
import { lighthouse } from './lighthouse';
import { ash, boards, tape } from './materials';
import { merged } from './merged';
import { pitcher } from './pitcher';
import { fence, wallHeight } from './rules';
import { aisle, fillSeats, rows, stairs, stands } from './stands';
import { barrel, batProfile } from './swing';

// The crowd wears blue and white, so that what it waves stands out.
const look: Look = {
  shirts: [0x1b5fc4, 0x2f78d0, 0xf4efe2, 0xf4efe2, 0x8fb4d6, 0x22344a],
  hats: [0x1b4f8f, 0x22344a, 0xfff5df],
  gears: [0xff5a14, 0xff5a14, 0xffb813],
  holding: { flag: 0.015, finger: 0.335, towel: 0.4 },
  seated: true,
  restless: true,
  shadows: false,
};

export function park(scene: T.Scene) {
  const venue = coast();
  const cube = new T.BoxGeometry();
  const material = (color: number) => new T.MeshStandardMaterial({ color });
  const white = material(0xfff5df),
    red = material(0xe63724),
    gold = material(0xffbe16);
  function box(
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    turn = 0,
  ) {
    const mesh = new T.Mesh(cube, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  for (const x of [-19.4, 19.4, 0])
    box(white, x, 0.055, x ? -19.4 : -38.8, 0.45, 0.11, 0.45, Math.PI / 4);
  box(white, 0, 0.012, -0.1, 0.44, 0.024, 0.25);
  box(white, 0, 0.012, 0.022, 0.31, 0.024, 0.31, Math.PI / 4);
  // The mouth sits at the first point of the pitch, facing home plate.
  const machine = pitcher();
  machine.group.position.set(0, 0.17, -18.44);
  scene.add(machine.group);
  for (const side of [-1, 1])
    box(gold, (side * fence) / Math.SQRT2, 7, -fence / Math.SQRT2, 0.25, 14, 0.25);

  // The outfield wall: stained boards between posts, under a padded rail. Each section is
  // one curved piece, so its color can change.
  const planks = boards(14),
    post = material(0x3a3027),
    pad = material(0x24463a);
  planks.repeat.set(5, 1);
  const panels = [-1, 0, 1].map((part) => {
    const stain = new T.MeshStandardMaterial({
      map: planks,
      roughness: 0.88,
      side: T.DoubleSide,
    });
    // Angles of a cylinder run from +z, and this looks at it from inside.
    const from = part === 0 ? 165 : part < 0 ? 195 : 135;
    const mesh = new T.Mesh(
      new T.CylinderGeometry(
        fence,
        fence,
        wallHeight,
        24,
        1,
        true,
        (from * Math.PI) / 180,
        Math.PI / 6,
      ),
      stain,
    );
    mesh.position.y = wallHeight / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return stain;
  });
  const frame = new T.Group(),
    rail = new T.CapsuleGeometry(0.16, 4.2, 4, 10).rotateZ(Math.PI / 2);
  for (let i = -18; i <= 18; i++) {
    const a = (i * 2.5 * Math.PI) / 180,
      b = a + (1.25 * Math.PI) / 180;
    const upright = box(
      post,
      (fence + 0.12) * Math.sin(a),
      wallHeight / 2,
      -(fence + 0.12) * Math.cos(a),
      0.2,
      wallHeight + 0.1,
      0.34,
      -a,
    );
    frame.add(upright);
    if (i === 18) continue;
    const top = new T.Mesh(rail, pad);
    top.position.set(fence * Math.sin(b), wallHeight, -fence * Math.cos(b));
    top.rotation.y = -b;
    top.castShadow = true;
    frame.add(top);
  }
  scene.add(merged(frame));
  // Stack the benches into the rising ground behind the wall and the foul lines.
  const cedar = new T.MeshStandardMaterial({ color: 0xa98a68, map: boards(6), roughness: 0.9 });
  const steps = new T.Group(),
    concrete = material(0xb9b2a4);
  for (const side of [-1, 1]) {
    for (const angle of stands)
      for (const [row, { distance, top, half }] of rows.entries()) {
        // The front one reaches the ground, which shows where no wall hides it.
        const deep = row ? 0.46 : 1;
        box(
          cedar,
          side * distance * Math.sin(angle),
          top - deep / 2,
          -distance * Math.cos(angle),
          2 * half,
          deep,
          1,
          -side * angle,
        );
      }
    for (const { distance, top } of stairs) {
      const x = side * distance * Math.sin(aisle.angle),
        z = -distance * Math.cos(aisle.angle);
      // They end where they meet the hill.
      if (venue.height(x, z) > top) break;
      steps.add(
        box(concrete, x, top - 0.3, z, aisle.width, 0.6, aisle.tread + 0.02, -side * aisle.angle),
      );
    }
  }
  const seats = fillSeats(venue.height, random('seats'));
  scene.add(merged(steps));
  const lights = floodlights(venue.height);
  scene.add(lights.towers);
  venue.lamps = lights.lamps;
  // Sailboats moored off the point, each swung its own way.
  const boat = sailboat();
  for (const [x, z, yaw] of [
    [-34, -173, 0.5],
    [14, -164, -0.35],
    [5, -219, 2.6],
    [-56, -202, 3.5],
  ]) {
    const moored = boat.clone();
    moored.position.set(x, sea, z);
    moored.rotation.y = yaw;
    scene.add(moored);
  }
  const { group: beacon, turn: turnBeacon, dim: dimBeacon } = lighthouse();
  beacon.position.set(light[0], venue.height(...light) - 0.3, light[1]);
  // Its door and windows look toward the field.
  beacon.rotation.y = Math.atan2(-light[0], -light[1]);
  scene.add(beacon);

  const bat = new T.Group();
  const long = barrel.to;
  const turned = new T.LatheGeometry(
    batProfile.map(([y, r]) => new T.Vector2(r, y)),
    32,
  );
  // Spread the grain by length, not by point of the outline.
  const { position, uv } = turned.attributes;
  for (let i = 0; i < uv.count; i++) uv.setY(i, position.getY(i) / long);
  const wood = new T.Mesh(
    turned,
    new T.MeshStandardMaterial({
      map: ash([
        [0.7 / long, 0.718 / long, '#d8341f'],
        [0.742 / long, 0.76 / long, '#d8341f'],
      ]),
      roughness: 0.38,
    }),
  );
  const wrap = tape();
  wrap.repeat.set(1, 11);
  const handle = new T.Mesh(
    new T.CylinderGeometry(0.0165, 0.016, 0.26, 24, 1, true),
    // No shine at all, beside the lacquered wood.
    new T.MeshLambertMaterial({ map: wrap }),
  );
  handle.position.y = 0.17;
  wood.castShadow = true;
  bat.add(wood, handle);
  scene.add(bat);
  const ball = new T.Mesh(
    new T.SphereGeometry(1, 24, 16),
    // See-through things are drawn last, so the ball can go after its line, which would
    // cover it.
    new T.MeshStandardMaterial({ color: 0xfffdfa, emissive: 0x999999, transparent: true }),
  );
  ball.renderOrder = 1;
  const seam = new T.TorusGeometry(0.803, 0.032, 5, 36),
    thread = red.clone();
  thread.transparent = true;
  for (const side of [-1, 1]) {
    const stitch = new T.Mesh(seam, thread);
    stitch.renderOrder = 1;
    stitch.rotation.y = Math.PI / 2;
    stitch.position.x = 0.6 * side;
    ball.add(stitch);
  }
  ball.castShadow = true;
  scene.add(ball);
  return {
    venue,
    machine,
    turnBeacon,
    // How far up everything electric is, from 0 to 1.
    dim(this: void, level: number) {
      lights.dim(level);
      dimBeacon(level);
    },
    bat,
    ball,
    seats,
    fans: crowd(scene, seats, look),
    sparks: bursts(scene),
    target(this: void, side: number) {
      for (const [i, stain] of panels.entries())
        stain.color.set(i === side + 1 ? 0xf2591d : 0x3f6b55);
    },
  };
}
