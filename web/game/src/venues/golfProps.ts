import * as T from 'three';
import { breeze } from '../graphics/wind';
import { golf, pin, tee } from './golf';
import { radius } from './golfFlight';

const matte = (color: number) => new T.MeshStandardMaterial({ color, roughness: 0.6 });

function place<O extends T.Object3D>(object: O, x: number, z: number, lift = 0) {
  object.position.set(x, golf.height(x, z) + lift, z);
  object.traverse((part) => {
    part.castShadow = part.receiveShadow = true;
  });
  return object;
}

// A flag that swings downwind and ripples more toward its free edge.
function flagstick() {
  const { windTime, windVelocity } = breeze.uniforms;
  const group = new T.Group();
  const pole = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 2.5, 10), matte(0xf4f1e6));
  pole.position.y = 1.25;
  const cloth = new T.MeshStandardMaterial({ color: 0xd3262b, side: T.DoubleSide, roughness: 0.8 });
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = windTime;
    shader.vertexShader =
      'uniform float windTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float ripple=position.x*7.-windTime*8.;
        transformed.z+=position.x*(.16*sin(ripple)+.05*sin(ripple*1.9+position.y*6.));
        transformed.y-=.12*position.x*position.x;`,
      );
  };
  const flag = new T.Mesh(new T.PlaneGeometry(0.8, 0.5, 16, 4).translate(0.4, 0, 0), cloth);
  flag.position.y = 2.22;
  flag.onBeforeRender = () => {
    flag.rotation.y = -Math.atan2(windVelocity.value.y, windVelocity.value.x);
  };
  // The hole itself: a dark disc just proud of the turf.
  const cup = new T.Mesh(
    new T.CircleGeometry(0.054, 24).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x0a0a08 }),
  );
  cup.position.y = 0.012;
  group.add(pole, flag, cup);
  return group;
}

// Returns the parts that change during play.
export function golfProps(scene: T.Scene) {
  const [x, z] = tee;
  const markers = [-2.6, 2.6].map((side) =>
    place(new T.Mesh(new T.SphereGeometry(0.09, 20, 12), matte(0x2458c5)), x + side, z - 1, 0.07),
  );
  // Play runs toward the morning sun, so the ball glows a little to keep the
  // side we see from looking gray.
  const white = matte(0xffffff);
  white.emissive.setScalar(0.45);
  const ball = place(
    new T.Mesh(new T.SphereGeometry(radius, 24, 16), white),
    x,
    z - 1,
    0.04 + radius,
  );
  const peg = place(
    new T.Mesh(new T.CylinderGeometry(0.006, 0.003, 0.04, 8), matte(0xd8b27a)),
    x,
    z - 1,
    0.02,
  );
  scene.add(place(flagstick(), ...pin), ...markers, peg, ball);
  return { ball, peg };
}
