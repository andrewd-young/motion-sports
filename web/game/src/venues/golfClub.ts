import { isWood } from 'shared/golf/words';
import type { Motion } from 'shared/motion';
import * as T from 'three';
import { closeLayer } from '../graphics/closeShadow';
import { driver, putter, type Club, type Ground } from './golfFlight';
import { address, clubLength as length, golfSwing, lie, mirror, mirrorStrike } from './golfSwing';

// An iron, a wood or a putter that turns with the phone. In its own axes the shaft runs
// from the hands along +y, the face looks along +z and the toe points toward +x.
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

  const paint = new T.MeshStandardMaterial({ color: 0x1b2a3a, roughness: 0.3, metalness: 0.4 });

  // A wood at a driver's size: a round head cut flat at the sole and the face.
  const round = new T.SphereGeometry(1, 40, 28)
      .scale(0.058, 0.034, 0.062)
      .translate(0.034, 0.026, 0.03),
    points = round.attributes.position;
  for (let i = 0; i < points.count; i++)
    points.setY(i, Math.max(0.002, points.getY(i))).setZ(i, Math.max(-0.014, points.getZ(i)));
  round.computeVertexNormals();
  const plate = new T.Mesh(new T.CircleGeometry(1, 40).rotateY(Math.PI), steel);
  plate.scale.set(0.04, 0.023, 1);
  plate.position.set(0.034, 0.026, -0.0145);
  const wood = new T.Group().add(new T.Mesh(round, paint), plate);

  // A mallet putter: a half circle behind a steel face, with a line along its top to aim by.
  const half = new T.Shape();
  half.moveTo(-0.048, 0);
  half.lineTo(0.048, 0);
  half.bezierCurveTo(0.048, 0.088, -0.048, 0.088, -0.048, 0);
  const body = new T.ExtrudeGeometry(half, {
    depth: 0.018,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    curveSegments: 32,
  });
  const back = new T.Mesh(body.rotateX(Math.PI / 2).translate(0.03, 0.023, -0.006), paint);
  const bar = new T.Mesh(new T.BoxGeometry(0.104, 0.025, 0.006), steel);
  bar.position.set(0.03, 0.0145, -0.011);
  const sight = new T.Mesh(
    new T.BoxGeometry(0.005, 0.001, 0.056),
    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  );
  sight.position.set(0.03, 0.0262, 0.024);
  const mallet = new T.Group().add(back, bar, sight);

  const heads = [iron, wood, mallet];
  for (const head of heads) {
    head.position.y = length;
    head.quaternion.copy(address).invert();
  }
  club.add(grip, shaft, ...heads);
  club.traverse((part) => {
    part.layers.enable(closeLayer);
  });
  // Stands on the ground at the ball and turns to face the target along -z.
  // In between, a left-handed club and player are the mirror image of right-handed ones.
  const side = new T.Group().add(club),
    stance = new T.Group().add(side);
  scene.add(stance);

  // The hands hang to the left of the ball, with the head just behind it.
  const start = new T.Vector3(-length * Math.cos(lie) - 0.03, length * Math.sin(lie) + 0.01, 0.05);
  club.position.copy(start);
  club.quaternion.copy(address);

  const swing = golfSwing();
  const head = new T.Vector3(),
    hands = new T.Vector3(),
    seen = new T.Quaternion();
  let last = 0,
    speed = 0,
    resting = false,
    left = false;
  // The phone as a right-handed player would hold it.
  const righted = (phone: T.Quaternion) => (left ? mirror(seen.copy(phone)) : phone);
  function face(heading: number) {
    stance.rotation.y = -heading;
    stance.updateMatrixWorld();
    side.localToWorld(hands.copy(club.position));
  }
  return {
    hands,
    // Which way the player swings.
    hand(lefty: boolean) {
      left = lefty;
      side.scale.x = left ? -1 : 1;
      side.updateMatrixWorld();
    },
    // Move to a ball at this point, facing this many radians from -z toward +x, to
    // play this club.
    stand(x: number, z: number, heading: number, held: Club) {
      const used = held === putter ? mallet : isWood(held.name) ? wood : iron;
      for (const head of heads) head.visible = head === used;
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
      swing.ready(righted(phone));
    },
    // Call for every reading. Returns the strike when the club hits the ball,
    // unless it is resting.
    read(phone: T.Quaternion, { time, rotationRate }: Motion) {
      speed = Math.hypot(...rotationRate);
      const strike = swing.read(
        righted(phone),
        speed,
        T.MathUtils.clamp((time - last) / 1000, 0, 0.1),
      );
      last = time;
      if (resting || !strike) return undefined;
      return left ? mirrorStrike(strike) : strike;
    },
    // Call once per frame with the phone's likely pose.
    draw(phone: T.Quaternion, seconds: number) {
      swing.draw(righted(phone), seconds);
      club.quaternion.copy(swing.club);
      club.position.copy(start).add(swing.hands);
      // Lift the hands rather than bury the head.
      head
        .set(0, length + 0.02, 0)
        .applyQuaternion(club.quaternion)
        .add(club.position);
      side.localToWorld(head);
      club.position.y += Math.max(0, height(head.x, head.z) - head.y);
      side.localToWorld(hands.copy(club.position));
    },
  };
}
