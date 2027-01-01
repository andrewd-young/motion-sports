import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { random } from '../graphics/random';

// Where a fan stands, and the way they face.
export type Seat = readonly [x: number, y: number, z: number, turn: number];

const shoulder = 0.86;
const shirts = [0x2c5f94, 0x2c5f94, 0x8fa9bd, 0xd9d2c3, 0xa8503f, 0x5f7f5a, 0xc99a4a, 0x3b4652],
  skins = [0x8d5a3b, 0xc98e63, 0xe8b48c, 0x5f3b28, 0xf0c7a4],
  caps = [0x1b4f8f, 0x22303f, 0x6b4a35, 0xcfc4ae];

// Fans who shift about, then jump with their arms up when something good happens. They
// move in the vertex shader, so a full stand costs three draws and nothing per fan.
export function crowd(scene: T.Scene, seats: readonly Seat[]) {
  const rand = random('fans');
  const uniforms = { fanTime: { value: 0 }, cheer: { value: 0 } };
  function shape(geometry: T.BufferGeometry, arm = 0) {
    const count = geometry.getAttribute('position').count;
    // Trousers are darker than the shirt above them.
    const tone = new Float32Array(3 * count);
    for (let i = 0; i < count; i++)
      tone.set(
        geometry.getAttribute('position').getY(i) < 0.4 ? [0.22, 0.24, 0.3] : [1, 1, 1],
        3 * i,
      );
    geometry.setAttribute('color', new T.BufferAttribute(tone, 3));
    geometry.setAttribute('arm', new T.Float32BufferAttribute(Array(count).fill(arm), 1));
    return geometry;
  }
  const arms = [-1, 1].map((side) =>
    shape(
      new T.CapsuleGeometry(0.055, 0.4, 2, 6)
        .rotateZ(side * 0.3)
        .translate(side * 0.28, shoulder - 0.2, 0),
      1,
    ),
  );
  const body = mergeGeometries([
    shape(new T.CylinderGeometry(0.17, 0.19, 0.85, 8, 4).translate(0, 0.43, 0)),
    shape(new T.SphereGeometry(0.17, 8, 5).scale(1, 0.55, 1).translate(0, 0.85, 0)),
    ...arms,
  ]);
  const head = shape(new T.SphereGeometry(0.17, 10, 8).translate(0, 1.13, 0));
  const cap = mergeGeometries([
    shape(new T.SphereGeometry(0.185, 10, 4, 0, 2 * Math.PI, 0, 1.45).translate(0, 1.15, 0)),
    shape(new T.CylinderGeometry(0.15, 0.15, 0.025, 10).translate(0, 1.17, 0.14)),
  ]);

  const place = new T.Object3D(),
    color = new T.Color();
  const parts = [
    [body, shirts],
    [head, skins],
    [cap, caps],
  ] as const;
  const meshes = parts.map(([geometry]) => {
    const material = new T.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float arm;uniform float fanTime,cheer;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float own=fract(sin(dot(instanceMatrix[3].xz,vec2(12.99,78.23)))*43758.5);
          // Some fans get going sooner than others, and a few hardly at all.
          float joy=smoothstep(.55*own,.55*own+.4,cheer);
          transformed.y=mix(transformed.y,${(2 * shoulder).toFixed(2)}-transformed.y,arm*joy);
          transformed.y+=joy*.42*abs(sin(fanTime*(6.+2.*own)+own*40.));
          transformed.x+=transformed.y*(.03+.07*joy)*sin(fanTime*(1.1+own+3.*joy)+own*60.);`,
        );
    };
    const mesh = new T.InstancedMesh(geometry, material, seats.length);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  });
  seats.forEach(([x, y, z, turn], i) => {
    place.position.set(x, y, z);
    place.rotation.y = turn + (rand() - 0.5) * 0.5;
    place.scale.setScalar(0.9 + 0.35 * rand());
    place.updateMatrix();
    parts.forEach(([, colors], part) => {
      meshes[part].setMatrixAt(i, place.matrix);
      meshes[part].setColorAt(i, color.set(colors[Math.floor(rand() * colors.length)]));
    });
  });

  let wanted = 0;
  return {
    // From 0, waiting, to 1, on their feet. Settles again by itself.
    cheer(level: number) {
      wanted = Math.max(wanted, level);
    },
    update(seconds: number) {
      uniforms.fanTime.value += seconds;
      wanted = Math.max(0, wanted - seconds * 0.24);
      uniforms.cheer.value = T.MathUtils.damp(
        uniforms.cheer.value,
        Math.min(1, wanted),
        7,
        seconds,
      );
    },
  };
}
