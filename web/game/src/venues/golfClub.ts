import { isWood } from 'shared/golf/words';
import type { Motion } from 'shared/motion';
import * as T from 'three';
import { closeLayer } from '../graphics/closeShadow';
import { driver, putter, type Club, type Ground } from './golfFlight';
import { address, clubLength as length, golfSwing, lie } from './golfSwing';

// An iron or a wood that turns with the phone. In its own axes the shaft runs from the
// hands along +y, the face looks along +z and the toe points toward +x.
export function golfClub(scene: T.Scene, { height }: Pick<Ground, 'height'>) {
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

  // A round head behind a flat face, drawn the same way round at a driver's size.
  const round = new T.SphereGeometry(1, 32, 20).scale(0.058, 0.032, 0.055),
    points = round.attributes.position;
  for (let i = 0; i < points.count; i++) points.setZ(i, Math.max(-0.036, points.getZ(i)));
  round.translate(0.044, 0.032, 0.036);
  round.computeVertexNormals();
  const wood = new T.Mesh(
    round,
    new T.MeshStandardMaterial({ color: 0x1b2a3a, roughness: 0.3, metalness: 0.4 }),
  );
  wood.position.copy(iron.position);
  wood.quaternion.copy(iron.quaternion);
  club.add(grip, shaft, iron, wood);
  club.traverse((part) => {
    part.layers.enable(closeLayer);
  });
  // Stands on the ground at the ball and turns to face the target along -z.
  const stance = new T.Group().add(club);
  scene.add(stance);

  // The hands hang to the left of the ball, with the head just behind it.
  const start = new T.Vector3(-length * Math.cos(lie) - 0.03, length * Math.sin(lie) + 0.01, 0.05);
  club.position.copy(start);
  club.quaternion.copy(address);

  const swing = golfSwing();
  const head = new T.Vector3(),
    hands = new T.Vector3();
  let last = 0,
    speed = 0,
    resting = false;
  function face(heading: number) {
    stance.rotation.y = -heading;
    stance.updateMatrixWorld();
    stance.localToWorld(hands.copy(club.position));
  }
  return {
    hands,
    // Move to a ball at this point, facing this many radians from -z toward +x, to
    // play this club.
    stand(x: number, z: number, heading: number, held: Club) {
      wood.visible = isWood(held.name);
      iron.visible = !wood.visible;
      wood.scale.setScalar(held === driver ? 1 : 0.8);
      stance.position.set(x, height(x, z), z);
      face(heading);
      swing.putt(held === putter);
      swing.wait();
    },
    // Turn around the ball without starting the swing over.
    face,
    // Take no swing until the player next holds still.
    wait() {
      swing.wait();
    },
    // Whether the player has yet to hold still over the ball.
    waiting: swing.waiting,
    // How much of that time has passed, from 0 to 1.
    settled: swing.settled,
    // Degrees the club is back from the ball now, or 0 at or past it.
    back: swing.back,
    // Degrees a second it was turning at the last reading.
    speed: () => speed,
    // While resting the club moves but hits nothing. Afterward it waits for the
    // player to hold still, so a swing already under way does not count.
    rest(on: boolean) {
      resting = on;
      if (!on) swing.wait();
    },
    // Hold still over the ball and this happens by itself.
    calibrate(phone: T.Quaternion) {
      swing.ready(phone);
    },
    // Call for every reading. Returns the strike when the club hits the ball,
    // unless it is resting.
    read(phone: T.Quaternion, { time, rotationRate }: Motion) {
      speed = Math.hypot(...rotationRate);
      const strike = swing.read(phone, speed, T.MathUtils.clamp((time - last) / 1000, 0, 0.1));
      last = time;
      return resting ? undefined : strike;
    },
    // Call once per frame with the phone's likely pose.
    draw(phone: T.Quaternion, seconds: number) {
      swing.draw(phone, seconds);
      club.quaternion.copy(swing.club);
      club.position.copy(start).add(swing.hands);
      // Lift the hands rather than bury the head.
      head
        .set(0, length + 0.02, 0)
        .applyQuaternion(club.quaternion)
        .add(club.position);
      stance.localToWorld(head);
      club.position.y += Math.max(0, height(head.x, head.z) - head.y);
      stance.localToWorld(hands.copy(club.position));
    },
  };
}
