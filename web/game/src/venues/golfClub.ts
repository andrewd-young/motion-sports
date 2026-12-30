import type { Motion } from 'shared/motion';
import * as T from 'three';
import { closeLayer } from '../graphics/closeShadow';
import { golf, tee } from './golf';
import { address, clubLength as length, golfSwing, lie } from './golfSwing';

// An iron that turns with the phone. In its own axes the shaft runs from the
// hands along +y, the face looks along +z and the toe points toward +x.
export function golfClub(scene: T.Scene) {
  const club = new T.Group();
  const steel = new T.MeshStandardMaterial({ color: 0xc9ced2, roughness: 0.24, metalness: 1 });
  const rubber = new T.MeshStandardMaterial({ color: 0x17191b, roughness: 0.9 });
  const grip = new T.Mesh(new T.CylinderGeometry(0.011, 0.015, 0.27, 16), rubber);
  grip.position.y = 0.1;
  const shaft = new T.Mesh(new T.CylinderGeometry(0.0045, 0.007, length - 0.2, 12), steel);
  shaft.position.y = 0.2 + (length - 0.2) / 2;

  // The blade is drawn level with the ground: heel at 0, toe out along x.
  const outline = new T.Shape();
  outline.moveTo(-0.008, 0);
  outline.lineTo(0.066, 0);
  outline.quadraticCurveTo(0.083, 0.004, 0.08, 0.05);
  outline.quadraticCurveTo(0.076, 0.062, 0.064, 0.056);
  outline.lineTo(0.004, 0.032);
  outline.closePath();
  const blade = new T.Mesh(
    new T.ExtrudeGeometry(outline, { depth: 0.01, bevelSize: 0.002, bevelThickness: 0.002 }),
    steel,
  );
  blade.rotation.x = 0.5; // loft
  const iron = new T.Group().add(blade);
  iron.position.y = length;
  iron.quaternion.copy(address).invert();
  club.add(grip, shaft, iron);
  club.traverse((part) => {
    part.layers.enable(closeLayer);
  });
  scene.add(club);

  // The hands hang to the left of the ball, with the head just behind it.
  const x = tee[0] - length * Math.cos(lie) - 0.03,
    z = tee[1] - 0.95;
  const start = new T.Vector3(x, golf.height(tee[0], z) + length * Math.sin(lie) + 0.01, z);
  club.position.copy(start);
  club.quaternion.copy(address);

  const swing = golfSwing();
  const head = new T.Vector3();
  let last = 0;
  return {
    hands: club.position,
    // Hold still over the ball and this happens by itself.
    calibrate(phone: T.Quaternion) {
      swing.ready(phone);
    },
    // Call for every reading, not every drawn frame, so fast swings are followed.
    update(phone: T.Quaternion, { time, rotationRate }: Motion) {
      const strike = swing.read(
        phone,
        Math.hypot(...rotationRate),
        T.MathUtils.clamp((time - last) / 1000, 0, 0.1),
      );
      last = time;
      club.quaternion.copy(swing.club);
      club.position.copy(start).add(swing.hands);
      // Lift the hands rather than bury the head.
      head
        .set(0, length + 0.02, 0)
        .applyQuaternion(club.quaternion)
        .add(club.position);
      club.position.y += Math.max(0, golf.height(head.x, head.z) - head.y);
      return strike;
    },
  };
}
