import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { merged } from './merged.ts';
import { pitches } from './rules.ts';

// A ball on the rail, larger than life to read from the plate, and its size where the
// wheels squeeze it.
const waiting = 0.1,
  squeezed = 0.045,
  rod = 0.014,
  // Half the distance between the rods, and how far below a ball's middle they run.
  gauge = 0.06,
  below = Math.sqrt((waiting + rod) ** 2 - gauge ** 2),
  // From one resting ball to the next, which just touch.
  spacing = 2 * waiting + 0.002;
// Seconds the front ball rolls before the wheels take it, and from there to full size.
const roll = 0.7,
  grow = 0.1;

// A pitching machine. Two tires, one above the other, spin and squeeze the ball out
// between them. It throws toward +z from its mouth, 0.83 above the origin. The balls still
// to come wait on a rail to one side, which leads around behind the wheels.
export function pitcher() {
  const mouth = 0.83;
  const group = new T.Group(),
    // Big enough to read from the plate, and grown about the mouth so that stays put.
    head = new T.Group(),
    // The same place, for what spins.
    axles = new T.Group(),
    grown = 1.45;
  for (const part of [head, axles]) {
    part.scale.setScalar(grown);
    part.position.y = mouth - grown;
  }
  group.add(head);
  const matte = (color: number, roughness = 0.7) =>
    new T.MeshStandardMaterial({ color, roughness });
  const rubber = matte(0x1b1c1e, 0.95),
    paint = matte(0x1f63ad, 0.42),
    steel = new T.MeshStandardMaterial({ color: 0xb9bdc0, roughness: 0.34, metalness: 0.9 }),
    black = matte(0x17191b, 0.5);
  function add(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material) {
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const up = new T.Vector3(0, 1, 0);
  function tube(
    from: readonly number[],
    to: readonly number[],
    r: number,
    material: T.Material,
    parent = group,
  ) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to);
    const mesh = add(parent, new T.CylinderGeometry(r, r, a.distanceTo(b), 12), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
  }
  const box = (w: number, h: number, d: number, at: [number, number, number], m: T.Material) => {
    const mesh = add(head, new T.BoxGeometry(w, h, d), m);
    mesh.position.set(...at);
    return mesh;
  };

  const depth = -0.3,
    gap = 0.262;
  const wheels = [1, -1].map((side) => {
    const wheel = new T.Group();
    // A tire with a flat tread, on a dished steel rim.
    const section = [
      [0.13, -0.05],
      [0.17, -0.075],
      [0.212, -0.072],
      [0.226, -0.05],
      [0.229, 0],
      [0.226, 0.05],
      [0.212, 0.072],
      [0.17, 0.075],
      [0.13, 0.05],
    ].map(([r, y]) => new T.Vector2(r, y));
    add(wheel, new T.LatheGeometry(section, 40).rotateZ(Math.PI / 2), rubber);
    const lug = new T.BoxGeometry(0.11, 0.012, 0.014);
    for (let i = 0; i < 30; i++) {
      const a = (i * Math.PI) / 15,
        block = add(wheel, lug, rubber);
      block.position.set(0, 0.23 * Math.cos(a), 0.23 * Math.sin(a));
      block.rotation.x = a;
    }
    add(wheel, new T.CylinderGeometry(0.135, 0.135, 0.06, 28).rotateZ(Math.PI / 2), steel);
    add(wheel, new T.CylinderGeometry(0.035, 0.035, 0.24, 14).rotateZ(Math.PI / 2), black);
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5;
      for (const face of [-0.034, 0.034]) {
        const bolt = add(wheel, new T.SphereGeometry(0.012, 6, 5), black);
        bolt.position.set(face, 0.08 * Math.cos(a), 0.08 * Math.sin(a));
      }
    }
    merged(wheel).position.set(0, 1 + side * gap, depth);
    axles.add(wheel);
    // Its motor hangs off one side.
    const motor = add(head, new T.CylinderGeometry(0.085, 0.085, 0.24, 20), paint);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(0.27, 1 + side * gap, depth);
    const end = add(head, new T.CylinderGeometry(0.07, 0.078, 0.05, 20), black);
    end.rotation.z = Math.PI / 2;
    end.position.set(0.41, 1 + side * gap, depth);
    return { wheel, side };
  });
  // Two side plates carry the axles, tied together front and back.
  for (const x of [-0.135, 0.135]) {
    box(0.014, 0.92, 0.12, [x, 1, depth], paint);
    box(0.014, 0.1, 0.44, [x, 1.44, depth], paint);
    box(0.014, 0.1, 0.44, [x, 0.56, depth], paint);
  }
  box(0.28, 0.02, 0.36, [0, 1.495, depth], paint);
  box(0.3, 0.05, 0.4, [0, 0.5, depth], paint);
  // The speed control.
  box(0.2, 0.26, 0.12, [-0.26, 0.86, depth - 0.02], black);
  const dial = add(head, new T.CylinderGeometry(0.03, 0.03, 0.02, 16), steel);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(-0.26, 0.9, depth + 0.05);

  // Three splayed legs with rubber feet, braced to each other.
  const back = depth * grown,
    apart = gap * grown;
  tube([0, 0.4, back], [0, 0.12, back], 0.06, steel);
  for (const [x, z] of [
    [-0.68, 0.16],
    [0.68, 0.16],
    [0, -1.3],
  ]) {
    tube([x * 0.1, 0.42, back + (z - back) * 0.1], [x, 0.04, z], 0.034, paint);
    tube([0, 0.14, back], [x * 0.6, 0.2, back + (z - back) * 0.6], 0.016, steel);
    const foot = add(group, new T.CylinderGeometry(0.04, 0.055, 0.05, 14), rubber);
    foot.position.set(x, 0.025, z);
  }
  // A small amber lamp signals the release.
  const lamp = new T.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.25 });
  const bulb = add(head, new T.SphereGeometry(0.045, 16, 12), lamp);
  bulb.position.set(0, 1.55, depth + 0.1);
  add(head, new T.CylinderGeometry(0.05, 0.055, 0.03, 16), black).position.set(
    0,
    1.51,
    depth + 0.1,
  );
  // The way the middle of a ball goes: straight down past the row, around behind the
  // wheels, and level to where they pinch it.
  const pinch = new T.Vector3(0, mouth, back),
    bend = new T.Vector3(-0.36, 1.05, -1.06),
    level = new T.Vector3(0, mouth, back - 0.3),
    down = new T.Vector3(0.86, -0.5, -0.06).normalize(),
    lead = 0.05;
  const way = new T.CurvePath<T.Vector3>();
  way.add(
    new T.LineCurve3(
      bend.clone().addScaledVector(down, -lead - spacing * (pitches.length - 1) - 0.18),
      bend,
    ),
  );
  way.add(
    new T.CubicBezierCurve3(
      bend,
      bend.clone().addScaledVector(down, 0.2),
      level.clone().setZ(level.z - 0.2),
      level,
    ),
  );
  way.add(new T.LineCurve3(level, pinch));
  const length = way.getLength(),
    front = way.getCurveLengths()[0] - lead;

  // Where a ball is along the way, and how far it has turned by rolling there.
  const parts = 160,
    places: T.Vector3[] = [],
    turns: T.Quaternion[] = [];
  // The rail stops short of the wheels.
  const railEnd = length - 0.27,
    rods: T.Vector3[][] = [[], []];
  const turned = new T.Quaternion(),
    bit = new T.Quaternion();
  for (let i = 0; i <= parts; i++) {
    const u = i / parts,
      place = way.getPoint(u),
      along = way.getTangent(u),
      across = new T.Vector3().crossVectors(up, along).normalize(),
      under = new T.Vector3().crossVectors(across, along);
    places.push(place);
    turns.push(turned.clone());
    // It turns about its middle on the rods, which touch it above its lowest point.
    const radius = (below * waiting) / (waiting + rod);
    turned.premultiply(bit.setFromAxisAngle(across, length / parts / radius));
    if (u * length > railEnd) continue;
    for (const [j, side] of [-1, 1].entries())
      rods[j].push(
        place
          .clone()
          .addScaledVector(under, below)
          .addScaledVector(across, side * gauge),
      );
  }
  for (const points of rods)
    add(group, new T.TubeGeometry(new T.CatmullRomCurve3(points), 64, rod, 8), steel);
  const lower = new T.Vector3(0, -0.018, 0),
    last = rods[0].length - 1;
  for (let i = 0; i <= 8; i++) {
    const at = Math.round(2 + (i * (last - 4)) / 8);
    const [a, b] = rods.map((points) => points[at].clone().add(lower).toArray());
    tube(a, b, 0.01, steel);
  }
  // A post on its own foot holds the high end, and a strut from the back leg the low one.
  const middle = (at: number) => rods[0][at].clone().add(rods[1][at]).multiplyScalar(0.5);
  const high = middle(Math.round(last * 0.17)).add(lower),
    low = middle(Math.round(last * 0.88)).add(lower);
  tube([high.x, -0.05, high.z], high.toArray(), 0.026, paint);
  add(group, new T.CylinderGeometry(0.05, 0.07, 0.05, 14), rubber).position.set(
    high.x,
    -0.02,
    high.z,
  );
  tube([0, 0.22, -0.93], low.toArray(), 0.018, steel);
  merged(group).add(axles);

  // The waiting balls. Seams are painted in, to draw them all at once.
  const painted = (shape: T.BufferGeometry, color: number) => {
    const { r, g, b } = new T.Color(color),
      count = shape.attributes.position.count;
    const colors = Float32Array.from({ length: 3 * count }, (_, i) => [r, g, b][i % 3]);
    return shape.setAttribute('color', new T.BufferAttribute(colors, 3));
  };
  const seam = (side: number) =>
    painted(
      new T.TorusGeometry(0.803, 0.032, 4, 24).rotateY(Math.PI / 2).translate(0.6 * side, 0, 0),
      0xe63724,
    );
  const row = new T.InstancedMesh(
    mergeGeometries([painted(new T.SphereGeometry(1, 20, 14), 0xfffdfa), seam(-1), seam(1)]),
    new T.MeshStandardMaterial({ vertexColors: true, emissive: 0x999999 }),
    pitches.length,
  );
  row.castShadow = row.receiveShadow = true;
  row.count = 0;
  // Room for the whole row, wherever it has moved to.
  row.boundingSphere = new T.Sphere(places[0].clone().lerp(bend, 0.5), 1);
  group.add(row);

  const spot = new T.Vector3(),
    facing = new T.Quaternion(),
    size = new T.Vector3().setScalar(waiting),
    matrix = new T.Matrix4();
  // Put a ball this many metres along the way.
  function put(along: number, position: T.Vector3, quaternion: T.Quaternion) {
    const at = T.MathUtils.clamp(along / length, 0, 1) * parts,
      i = Math.min(Math.floor(at), parts - 1);
    position.lerpVectors(places[i], places[i + 1], at - i);
    quaternion.slerpQuaternions(turns[i], turns[i + 1], at - i);
  }
  let shifted = -1,
    load = 0;
  return {
    group,
    lamp,
    // Turn the wheels by this many radians, in toward each other at the mouth. They
    // labor for a moment as they throw.
    spin(angle: number) {
      for (const { wheel, side } of wheels) wheel.rotation.x -= side * angle * (1 - load);
    },
    // Show the balls still to come, `left` of them. With a ball, it is the front one:
    // it rolls down to be thrown when `since`, the seconds since release, gets to 0. Then
    // it leaves the wheels, easing onto the place and size the pitch has already given it.
    feed(since: number, left: number, ball?: T.Object3D) {
      const count = T.MathUtils.clamp(left - (ball ? 1 : 0), 0, pitches.length),
        // The rest move down one place once it is gone.
        shift = ball ? 1 - T.MathUtils.smoothstep(since, 0.1, 0.5) : 0;
      if (count !== row.count || shift !== shifted) {
        row.count = count;
        shifted = shift;
        for (let i = 0; i < count; i++) {
          put(front - (i + shift) * spacing, spot, facing);
          row.setMatrixAt(i, matrix.compose(spot, facing, size));
        }
        row.instanceMatrix.needsUpdate = true;
      }
      load = ball && since > 0 ? 0.15 * Math.min(since / 0.03, Math.exp((0.03 - since) / 0.15)) : 0;
      if (!ball) return;
      if (since < 0) {
        const along = front + (length - front) * Math.max(0, 1 + since / roll) ** 2;
        put(along, ball.position, ball.quaternion);
        ball.position.add(group.position);
        // No fatter than the gap between the wheels.
        const room = Math.hypot(length - along, apart) - apart;
        ball.scale.setScalar(Math.min(waiting, squeezed + room));
      } else if (since < grow) {
        const k = since / grow;
        ball.position.z += back * (1 - k) ** 2;
        ball.scale.setScalar(T.MathUtils.lerp(squeezed, ball.scale.x, k));
      }
    },
  };
}
