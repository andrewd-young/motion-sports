import * as T from 'three';
import { flagIn, golfCup } from './golfCup';
import { addLandmark } from './landmark';
import { flagstick } from './golfFlag';
import { radius } from './golfFlight';
import type { Hole } from './holes';

const matte = (color: number) => new T.MeshStandardMaterial({ color, roughness: 0.6 });

// Returns the parts that change during play.
export function golfProps(
  scene: T.Scene,
  { number, tee: [x, z], pin, venue: { height, water }, landmark }: Hole,
) {
  if (landmark) addLandmark(scene, landmark, height, water?.level);
  // Stand an object on the ground.
  function place<O extends T.Object3D>(object: O, x: number, z: number, lift = 0) {
    object.position.set(x, height(x, z) + lift, z);
    object.castShadow = object.receiveShadow = true;
    return object;
  }
  // Low wooden blocks at either side of the tee, square to the pin and sunk a little.
  const block = new T.BoxGeometry(0.1, 0.1, 0.2),
    timber = matte(0xc49a63),
    facing = Math.atan2(x - pin[0], z - pin[1]);
  const markers = [-2.6, 2.6].map((side) => {
    const marker = new T.Mesh(block, timber);
    marker.rotation.y = facing;
    return place(marker, x + side * Math.cos(facing), z - side * Math.sin(facing), 0.04);
  });
  // Play runs toward the morning sun, so the ball glows a little to keep the
  // side we see from looking gray.
  const white = matte(0xffffff);
  white.emissive.setScalar(0.45);
  const cup = golfCup(height, pin);
  cup.shade(white);
  // Draw the balls after the line one leaves, so the line never covers them.
  white.transparent = true;
  const shape = new T.SphereGeometry(radius, 24, 16),
    balls = new Map<number, T.Mesh>();
  const peg = place(
    new T.Mesh(new T.CylinderGeometry(0.006, 0.003, 0.04, 8), matte(0xd8b27a)),
    x,
    z,
    0.02,
  );
  const flag = place(flagstick(number, cup.shade), ...pin);
  scene.add(flag, place(cup.object, ...pin), ...markers, peg);
  return {
    // Where the first ball is played from.
    tee: [x, height(x, z) + 0.04 + radius, z] as const,
    // Each player's ball, by their number.
    ball: (number: number) => {
      let ball = balls.get(number);
      if (!ball) {
        balls.set(number, (ball = new T.Mesh(shape, white)));
        ball.castShadow = ball.receiveShadow = true;
        ball.renderOrder = 1;
        ball.visible = false;
        scene.add(ball);
      }
      return ball;
    },
    balls,
    peg,
    // Stand the flag in the hole, or take it out.
    setFlag: (standing: boolean) => {
      flag.visible = flagIn.value = standing;
    },
  };
}
