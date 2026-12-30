import * as T from 'three';
import { golf, tee } from './golf';

const length = 0.95,
  // Angle between the shaft and the ground when the sole sits flat.
  lie = (62 * Math.PI) / 180;

// The club's turn when a right-handed player stands ready, target toward -z.
const address = new T.Quaternion().setFromRotationMatrix(
  new T.Matrix4().makeBasis(
    new T.Vector3(Math.sin(lie), Math.cos(lie), 0),
    new T.Vector3(Math.cos(lie), -Math.sin(lie), 0),
    new T.Vector3(0, 0, -1),
  ),
);

// An iron that turns with the phone. In its own axes the shaft runs from the
// hands along +y, the face looks along +z and the toe points toward +x.
export function golfClub(scene: T.Scene) {
  const club = new T.Group();
  const steel = new T.MeshStandardMaterial({ color: 0xc9ced2, roughness: 0.35, metalness: 0.35 });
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
  const head = new T.Group().add(blade);
  head.position.y = length;
  head.quaternion.copy(address).invert();
  club.add(grip, shaft, head);
  club.traverse((part) => {
    part.castShadow = true;
  });
  scene.add(club);

  // The hands hang to the left of the ball, with the head just behind it.
  const x = tee[0] - length * Math.cos(lie) - 0.03,
    z = tee[1] - 0.95;
  const hands = golf.height(tee[0], z) + length * Math.sin(lie) + 0.01;
  club.position.set(x, hands, z);
  club.quaternion.copy(address);

  const heading = new T.Quaternion(),
    roll = new T.Quaternion();
  const down = new T.Vector3(),
    face = new T.Vector3();
  const vertical = new T.Vector3(0, 1, 0);
  return {
    // Whatever way the player faces and holds the phone, treat this pose as
    // standing over the ball with a square face. Tilt stays true to gravity.
    calibrate(phone: T.Quaternion) {
      down.set(0, 1, 0).applyQuaternion(phone);
      // Straight down has no heading, so keep the last one.
      if (Math.hypot(down.x, down.z) > 0.1)
        heading.setFromAxisAngle(vertical, Math.atan2(down.z, down.x));
      face.set(0, 0, -1).applyQuaternion(heading.clone().multiply(phone).invert());
      roll.setFromAxisAngle(vertical, Math.atan2(face.x, face.z));
    },
    update(phone: T.Quaternion) {
      club.quaternion.copy(heading).multiply(phone).multiply(roll);
      // Lift the hands rather than bury the head.
      down.set(0, length + 0.02, 0).applyQuaternion(club.quaternion);
      const ground = golf.height(x + down.x, z + down.z);
      club.position.y = Math.max(hands, ground - down.y);
    },
  };
}
