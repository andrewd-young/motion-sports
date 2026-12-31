import * as T from 'three';
import barkShader from './shaders/bark.glsl?raw';
import cedar from './textures/cedar-bark.webp';
import cedarNormal from './textures/cedar-bark-normal.webp';
import palm from './textures/palm-bark.webp';
import palmNormal from './textures/palm-bark-normal.webp';

// Each scan of bark, the metres it covers and a tint toward natural color. Sun and salt
// bleach a palm.
const scans = {
  cedar: { scan: cedar, relief: cedarNormal, tile: 2.2, tint: [1.12, 1.12, 1.15] },
  palm: { scan: palm, relief: palmNormal, tile: 1.86, tint: [2.9, 2.85, 2.8] },
} as const;
export type Bark = keyof typeof scans | 'oak';

export function barkMaterial(bark: Bark) {
  if (bark !== 'oak') {
    const loader = new T.TextureLoader(),
      { scan, relief, tint } = scans[bark];
    const [map, normalMap] = [scan, relief].map((url) => {
      const texture = loader.load(url);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = 8;
      return texture;
    });
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshStandardMaterial({
      color: new T.Color(...tint),
      map,
      normalMap,
      normalScale: new T.Vector2(1.6, 1.6),
      roughness: 0.9,
    });
  }
  const material = new T.MeshStandardMaterial({ color: 0x584637, roughness: 0.84 });
  material.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 barkWorld;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbarkWorld=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      vary +
      barkShader +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb*=bark(barkWorld);',
      );
  };
  return material;
}

export type Woodwork = ReturnType<typeof woodwork>;
// Round trunks and branches, gathered into one mesh.
export function woodwork(bark: Bark) {
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    // Anything thinner than a hand is drawn last, so it can be left out far away.
    thick: number[] = [],
    thin: number[] = [];
  const tile = bark === 'oak' ? 1 : scans[bark].tile;
  const axis = new T.Vector3(),
    u = new T.Vector3(),
    v = new T.Vector3(),
    normal = new T.Vector3();
  // A tube through these points, as thick as given at each. Swell changes the radius
  // around it, by the angle and the point it is at.
  function tube(
    points: readonly T.Vector3[],
    radii: readonly number[],
    swell?: (angle: number, i: number) => number,
  ) {
    const widest = Math.max(...radii);
    const sides = swell ? 48 : widest > 0.5 ? 14 : widest > 0.1 ? 9 : 5;
    const repeat = Math.max(1, Math.round((6.28 * widest) / tile));
    const start = positions.length / 3,
      indices = radii[0] > 0.07 || widest > 0.09 ? thick : thin;
    let length = 0;
    points.forEach((p, i) => {
      if (i) length += p.distanceTo(points[i - 1]);
      axis
        .copy(points[Math.min(i + 1, points.length - 1)])
        .sub(points[Math.max(i - 1, 0)])
        .normalize();
      if (!i) u.set(0, 0, 1).cross(axis);
      // Carry the frame along the tube, so its sides do not twist.
      u.addScaledVector(axis, -u.dot(axis)).normalize();
      v.crossVectors(axis, u);
      for (let k = 0; k <= sides; k++) {
        const a = ((k % sides) * Math.PI * 2) / sides;
        const wide = swell?.(a, i) ?? 1,
          turn = swell ? (swell(a + 0.01, i) - swell(a - 0.01, i)) / (0.02 * wide) : 0;
        const c = Math.cos(a),
          s = Math.sin(a);
        normal
          .set(0, 0, 0)
          .addScaledVector(u, c + turn * s)
          .addScaledVector(v, s - turn * c)
          .normalize();
        const r = radii[i] * wide;
        positions.push(
          p.x + r * (u.x * c + v.x * s),
          p.y + r * (u.y * c + v.y * s),
          p.z + r * (u.z * c + v.z * s),
        );
        normals.push(normal.x, normal.y, normal.z);
        uvs.push((k / sides) * repeat, length / tile);
        if (i && k) {
          const n = start + i * (sides + 1) + k,
            m = n - sides - 1;
          indices.push(m - 1, m, n, m - 1, n, n - 1);
        }
      }
    });
  }
  return {
    tube,
    limb: (a: T.Vector3, b: T.Vector3, r: number, s: number) => {
      tube([a, b], [r, s]);
    },
    mesh(material: T.Material) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
      geometry.setIndex([...thick, ...thin]);
      const mesh = new T.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      return { mesh, thick: thick.length };
    },
  };
}
