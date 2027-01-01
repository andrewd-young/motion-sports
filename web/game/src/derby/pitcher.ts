import * as T from 'three';
import { merged } from './merged';

// A pitching machine. Two tires, one above the other, spin and squeeze the ball out
// between them. It throws toward +z from its mouth at the origin.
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
  // The chute the ball rolls down, and the speed control.
  tube([0, 1.01, depth - 0.2], [0, 1.2, depth - 0.8], 0.05, steel, head);
  box(0.2, 0.26, 0.12, [-0.26, 0.86, depth - 0.02], black);
  const dial = add(head, new T.CylinderGeometry(0.03, 0.03, 0.02, 16), steel);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(-0.26, 0.9, depth + 0.05);

  // Three splayed legs with rubber feet, braced to each other.
  const back = depth * grown;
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
  merged(group).add(axles);
  return {
    group,
    lamp,
    // Turn the wheels by this many radians, in toward each other at the mouth.
    spin(angle: number) {
      for (const { wheel, side } of wheels) wheel.rotation.x -= side * angle;
    },
  };
}
