import * as T from 'three';
import { sunVisibility, transmitSun } from './crown';
import type { Daylight } from './daylight';
import { picture } from './picture';
import { random } from './random';
import type { Venue } from './venue';
import { viewer } from './viewer';
import { detailLayer } from './water';
import { breeze } from './wind';
import wind from './shaders/wind.glsl?raw';
import garden from './shaders/garden.glsl?raw';
import atlasUrl from './textures/garden.webp';

export interface Plant {
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
  // Width, height and depth relative to a plant about half a metre tall.
  scale: readonly [number, number, number];
}

// Pixel bounds in garden.webp, measured from the top left.
const atlas = {
  leaf: [4, 4, 508, 508],
  broad: [580, 32, 956, 566],
  fern: [56, 568, 456, 1024],
  sedge: [616, 608, 984, 1020],
} as const;

interface Form {
  tile: keyof typeof atlas;
  sprays: number;
  reach: number;
  height: number;
  bow: number;
  width: number;
  color: number;
  // Bend, response delay and leaf flutter in the wind, each 0 to 1.
  wind: readonly [number, number, number];
  seedHead?: number;
  flowers?: number;
}
const forms = {
  // Salt-tolerant rosettes and dry bunchgrass reuse the same atlas and wind.
  rosette: {
    tile: 'leaf',
    sprays: 11,
    reach: 0.79,
    height: 0.93,
    bow: 0.72,
    width: 0.17,
    color: 0xa1cf70,
    wind: [0.38, 0.53, 0.64],
  },
  tussock: {
    tile: 'sedge',
    sprays: 6,
    reach: 0.55,
    height: 0.64,
    bow: 0.73,
    width: 0.24,
    color: 0xffd392,
    wind: [0.63, 0.4, 0.55],
  },
  sedge: {
    tile: 'sedge',
    sprays: 4,
    reach: 0.56,
    height: 0.52,
    bow: 0.62,
    width: 0.26,
    color: 0xbad685,
    wind: [0.72, 0.32, 0.74],
  },
  bent: {
    tile: 'sedge',
    sprays: 3,
    reach: 0.48,
    height: 0.58,
    bow: 0.68,
    width: 0.19,
    color: 0xede1a5,
    wind: [0.84, 0.44, 0.63],
    seedHead: 0xd3b46a,
  },
  rush: {
    tile: 'sedge',
    sprays: 5,
    reach: 0.33,
    height: 1.03,
    bow: 0.23,
    width: 0.19,
    color: 0xc7d99b,
    wind: [1, 0.8, 0.48],
    seedHead: 0x714427,
  },
  fern: {
    tile: 'fern',
    sprays: 8,
    reach: 0.6,
    height: 0.5,
    bow: 0.77,
    width: 0.13,
    color: 0x96d88b,
    wind: [0.36, 0.38, 0.86],
  },
  goldenrod: {
    tile: 'fern',
    sprays: 4,
    reach: 0.32,
    height: 0.74,
    bow: 0.54,
    width: 0.11,
    color: 0xcde69f,
    wind: [0.56, 0.48, 0.54],
    flowers: 0xffca48,
  },
  ironweed: {
    tile: 'fern',
    sprays: 6,
    reach: 0.39,
    height: 0.82,
    bow: 0.54,
    width: 0.12,
    color: 0x99cd87,
    wind: [0.56, 0.48, 0.54],
    flowers: 0xe254a9,
  },
} satisfies Record<string, Form>;
export type Kind = keyof typeof forms | 'hedge' | 'shrub';

function plant(kind: Kind) {
  const form: Form | undefined = kind === 'hedge' || kind === 'shrub' ? undefined : forms[kind];
  const rand = random(kind);
  const points: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    uv: number[] = [],
    motion: number[] = [];
  const tint = new T.Color();
  const [flex, delay, flutter] = form?.wind ?? [0.11, 0.8, 0.31];
  let stemPhase = 0;
  function vertex(
    [x, y, z]: readonly [number, number, number],
    [u, v]: readonly [number, number],
    light: number,
    { tip = 0, phase = stemPhase, bend = 1 } = {},
  ) {
    motion.push(
      Math.round(flex * bend * 255),
      Math.round(delay * 255),
      Math.round(flutter * tip * 255),
      Math.round((phase - Math.floor(phase)) * 255),
    );
    points.push(x, y, z);
    colors.push(tint.r * light, tint.g * light, tint.b * light);
    uv.push(u, v);
    return points.length / 3 - 1;
  }
  // Opaque patch of the atlas for stems, seeds and petals.
  const solid = (x: number, y: number, z: number, light: number, bend = 1) =>
    vertex([x, y, z], [544 / 1024, 1 - 556 / 1024], light, { bend });

  // One leaf card, bent along its length and folded across the midrib.
  function spray(
    tile: keyof typeof atlas,
    [x, y, z]: readonly [number, number, number],
    a: number,
    { reach, height, bow, width }: Pick<Form, 'reach' | 'height' | 'bow' | 'width'>,
    value: number,
  ) {
    const dx = Math.cos(a),
      dz = Math.sin(a);
    const [left, top, right, bottom] = atlas[tile];
    const twist = (rand() - 0.5) * 0.74;
    const steps = 2;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        u = reach * t,
        b = y + height * t + bow * t * (1 - t);
      for (let s = -1; s <= 1; s++) {
        const w = s * width;
        const k = vertex(
          [x + dx * u - dz * w, b + w * twist + Math.abs(w) * 0.28, z + dz * u + dx * w],
          [
            (left + ((right - left) * (s + 1)) / 2) / 1024,
            1 - (bottom + (top - bottom) * t) / 1024,
          ],
          value * (0.42 + 0.64 * t) * (s === 0 ? 0.87 : 1),
          {
            tip: t * t * (s === 0 ? 0.68 : 1),
            phase: a / (2 * Math.PI) + s * 0.12,
            bend: y > 0 ? 1 : 0.38 + 0.62 * t,
          },
        );
        if (j && s > -1) indices.push(k - 4, k - 3, k, k - 4, k, k - 1);
      }
    }
  }

  // Crossed ribbons with a seed head or a tapering spiral of flowers.
  function stalk(form: Form, i: number) {
    stemPhase = i * 0.38;
    const x = (rand() - 0.5) * 0.53,
      z = (rand() - 0.5) * 0.53,
      h = form.height * (0.83 + 0.36 * rand());
    tint.setHex(0x787939);
    for (const axis of [0, 1])
      for (const t of [0, 0.42, 0.82, 1.12]) {
        const k = points.length / 3;
        for (const sign of [-0.006, 0.006])
          solid(
            x * t + axis * sign,
            h * t,
            z * t + (1 - axis) * sign,
            0.58 + t * 0.58,
            Math.min(1, t / 0.82),
          );
        if (t > 0) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    if (form.seedHead) {
      tint.setHex(form.seedHead);
      const base = solid(x * 0.94, h * 0.94, z * 0.94, 0.68),
        tip = solid(x * 1.12, h * 1.12, z * 1.12, 1.24);
      for (let j = 0; j < 5; j++) {
        const a = (j * 2 * Math.PI) / 5;
        for (const t of [0.965, 1.095])
          solid(x * t + 0.014 * Math.sin(a), h * t, z * t + 0.014 * Math.cos(a), t);
        const l = base + 2 + j * 2,
          r = base + 2 + ((j + 1) % 5) * 2;
        indices.push(base, r, l, l, r, l + 1, l + 1, r, r + 1, l + 1, r + 1, tip);
      }
    }
    if (form.flowers) {
      tint.setHex(form.flowers);
      for (let j = 0; j < 15; j++) {
        const f = j / 15,
          t = 0.83 + 0.31 * f,
          r = 0.052 - 0.032 * f;
        const k = solid(x * t, h * t, z * t, 0.56);
        for (let m = 0; m < 4; m++) {
          const u = j * 2.4 + i + (m - 1.5) * 0.39;
          solid(
            x * t + r * Math.cos(u),
            h * t + r * (m === 1 || m === 2 ? 0.8 : 0.35),
            z * t + r * Math.sin(u),
            1 + rand() * 0.72,
          );
          if (m) indices.push(k, k + m, k + m + 1);
        }
      }
    }
  }

  if (form) {
    // Vary the leaf angle from upright in the center to arching at the edge.
    tint.setHex(form.color);
    for (let i = 0; i < form.sprays; i++) {
      const f = (i + 0.5) / form.sprays;
      spray(
        form.tile,
        [0, 0, 0],
        2.4 * i + rand() * 0.42,
        {
          reach: form.reach * (0.15 + f),
          height: form.height * (1 - 0.78 * f),
          bow: form.bow * f,
          width: form.width * (0.8 + 0.4 * rand()),
        },
        1.24 + 0.5 * rand(),
      );
    }
    if (form.seedHead || form.flowers) for (let i = 0; i < 3; i++) stalk(form, i);
  } else {
    tint.setHex(0xbce0b4);
    const count = 38;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + rand() * 0.32,
        t = (i + 0.5) / count;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      const radial =
        kind === 'hedge'
          ? 0.31 / Math.max(Math.abs(dx), Math.abs(dz))
          : 0.41 * Math.sqrt(1 - t ** 3);
      const r = radial * (0.92 + 0.26 * rand());
      const top = 0.53 * t + 0.075 * rand() + 0.07;
      const y = Math.max(0, top - 0.31 - 0.1 * rand());
      spray(
        'broad',
        [dx * r * 0.31, y, dz * r * 0.31],
        a,
        { reach: r * 0.69, height: top - y, bow: 0.12, width: 0.183 },
        (0.93 + t * 0.99) * (0.65 + rand() * 0.59),
      );
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('plantBend', new T.Uint8BufferAttribute(motion, 4, true));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function foliageMaterial(light: Daylight) {
  const map = picture(atlasUrl);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new T.MeshStandardMaterial({
    map,
    alphaTest: 0.36,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.84,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, breeze.uniforms, { plantEye: { value: viewer } });
    shader.vertexShader =
      wind +
      garden +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec3 lean=gardenLean();
          objectNormal.y-=dot(objectNormal.xz,lean.xz);`,
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed+=lean*max(0.,position.y);',
        );
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
    transmitSun(shader);
  };
  return material;
}

// Metres at which plants are too small to see well. Shrubs are the biggest.
const visible = { small: 110, shrub: 190 };

// Plant a venue's plants. Returns an update to run once per frame.
export function plantGarden(scene: T.Scene, venue: Venue, light: Daylight) {
  const material = foliageMaterial(light);
  const beds: { mesh: T.InstancedMesh; range: number }[] = [];
  // Group by kind and 32 m cell so off-screen beds are skipped.
  for (const group of Map.groupBy(
    venue.plants,
    ({ kind, x, z }) => `${kind},${Math.floor(x / 32)},${Math.floor(z / 32)}`,
  ).values()) {
    const { kind } = group[0];
    const mesh = new T.InstancedMesh(geometryOf(kind), material, group.length);
    const matrix = new T.Matrix4();
    group.forEach(({ x, z, yaw, scale }, i) => {
      matrix
        .makeRotationY(yaw)
        .scale(new T.Vector3(...scale))
        .setPosition(x, venue.height(x, z) - 0.02, z);
      mesh.setMatrixAt(i, matrix);
      const rand = random(`tint:${x},${z}`);
      const tint = new T.Color(rand() < 0.4 ? 0xffe6ae : 0xc9f1d4);
      mesh.setColorAt(i, tint.multiplyScalar(0.71 + rand() * 0.47));
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 1;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.set(detailLayer);
    scene.add(mesh);
    beds.push({
      mesh,
      range: kind === 'shrub' || kind === 'hedge' ? visible.shrub : visible.small,
    });
  }
  return () => {
    for (const { mesh, range } of beds)
      mesh.visible = mesh.boundingSphere!.distanceToPoint(viewer) < range;
  };
}

const library = new Map<Kind, T.BufferGeometry>();
function geometryOf(kind: Kind) {
  let geometry = library.get(kind);
  if (!geometry) library.set(kind, (geometry = plant(kind)));
  return geometry;
}
