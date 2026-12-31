import * as T from 'three';
import { random } from '../graphics/random.ts';
import type { Venue } from '../graphics/venue';
import { breeze } from '../graphics/wind.ts';
import { ballAt, radius, step, surfaceAt, type Shot } from './golfFlight.ts';

// A single reusable burst of sand or loose turf. The flecks share the
// scene's lighting and shadows and drift with the breeze as they fall.
export function golfImpacts(scene: T.Scene, venue: Venue) {
  const rand = random('golf flecks');
  const flecks = Array.from({ length: 52 }, () => {
    const a = rand() * Math.PI * 2,
      speed = 0.35 + 1.45 * rand();
    return {
      x: speed * Math.cos(a),
      z: speed * Math.sin(a),
      up: 0.9 + 2.4 * rand(),
      size: 0.02 + 0.032 * rand(),
    };
  });
  const pieces = new T.InstancedMesh(
    new T.TetrahedronGeometry(),
    new T.MeshStandardMaterial({ roughness: 1 }),
    flecks.length,
  );
  pieces.instanceMatrix.setUsage(T.DynamicDrawUsage);
  pieces.receiveShadow = true;
  pieces.frustumCulled = false;
  pieces.visible = false;
  scene.add(pieces);
  const pose = new T.Object3D(),
    along = new T.Vector3();
  let strength = 0;
  return {
    start(shot: Shot) {
      strength = 0;
      const { landed, impactSpeed } = shot;
      if (!landed || !impactSpeed || impactSpeed < 5 || (shot.wet && landed === shot.stopped))
        return;
      ballAt(shot, landed, pieces.position);
      ballAt(shot, landed - step, along);
      along.subVectors(pieces.position, along).setY(0).normalize();
      pieces.position.y -= radius;
      const { x, z } = pieces.position;
      const surface = surfaceAt(venue, x, z).name;
      if (surface === 'Rock' || surface === 'Green') return;
      const sand = surface === 'Sand';
      const energy = Math.min(1, impactSpeed / 20);
      strength = Math.sqrt(energy) * (sand ? 1 : 0.68);
      pieces.count = sand ? flecks.length : 15;
      pieces.material.color.setHex(sand ? 0xe0c087 : 0x7f8640);
    },
    update(shot: Shot, seconds: number) {
      const age = seconds - shot.landed;
      pieces.visible = strength > 0 && age >= 0 && age < 0.68 * strength;
      if (!pieces.visible) return;
      const wind = breeze.uniforms.windVelocity.value;
      const t = age * strength,
        drift = 0.18 * age * age;
      for (let i = 0; i < pieces.count; i++) {
        const f = flecks[i];
        const y = f.up * t - 4.905 * age * age;
        pose.position.set(
          (f.x + along.x) * t + wind.x * drift,
          y,
          (f.z + along.z) * t - wind.y * drift,
        );
        pose.rotation.set(i * 1.8 + age * 14, i * 2.4, age * 9);
        pose.scale.setScalar(f.size * strength * T.MathUtils.smoothstep(y, 0, 0.04));
        pose.updateMatrix();
        pieces.setMatrixAt(i, pose.matrix);
      }
      pieces.instanceMatrix.needsUpdate = true;
    },
    hide() {
      pieces.visible = false;
    },
  };
}
