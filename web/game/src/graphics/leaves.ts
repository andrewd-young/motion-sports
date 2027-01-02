import { keptShare, shootMerge, shootsPerTree } from './shoots';
import type { Merge } from './shoots';
import { crownBase, sunVisibility, transmitSun } from './crown';
import density from './shaders/density.glsl?raw';
import { viewer } from './viewer';
import * as T from 'three';
import { random } from './random';
import { breeze } from './wind';
import windShader from './shaders/wind.glsl?raw';
import bendShader from './shaders/breeze.glsl?raw';
import leaf from './shaders/leaf.glsl?raw';
import mergeShader from './shaders/merge.glsl?raw';

// Each instance starts at a woody branch tip. The stem and its leaves
// share the same local bend. Twig fans carry the canopy shadow.
function shoot(detailed: boolean) {
  const geo = new T.BufferGeometry();
  const positions: number[] = [],
    colors: number[] = [],
    flat: number[] = [],
    indices: number[] = [];
  const rand = random('summer shoot');
  for (let i = 0; i <= 10; i++) {
    const x = i / 10;
    positions.push(x, -0.004, 0, x, 0.004, 0);
    colors.push(0.34, 0.18, 0.08, 0.34, 0.18, 0.08);
    if (i && (detailed || i % 5 === 0)) {
      const a = i * 2;
      const b = a - (detailed ? 2 : 10);
      indices.push(b, b + 1, a, a, b + 1, a + 1);
    }
  }
  flat.push(...positions);
  for (let k = 0; k < 11; k++) {
    const origin = 0.17 + 0.081 * k,
      a = k * 2.4 + rand() * 0.47,
      len = 0.15 + 0.075 * rand();
    const tint = 0.56 + 0.45 * rand();
    function point(t: number, side: number) {
      const w = Math.sin(t * Math.PI) ** 0.8 * len * 0.28;
      const forward = 0.49 * t * len + 0.014 * Math.sin(t * Math.PI) - 0.43 * Math.abs(side) * w;
      const reach = len * t * (1 - 0.19 * t);
      return new T.Vector3(
        origin + forward,
        reach * Math.sin(a) + side * w * Math.cos(a),
        reach * Math.cos(a) - side * w * Math.sin(a),
      );
    }
    const shoulders = [point(0.5, -1), point(0.5, -1).lerp(point(0.5, 1), 0.5), point(0.5, 1)];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      const i = positions.length / 3;
      for (const side of [-1, 0, 1]) {
        positions.push(...point(t, side).toArray());
        // Flatten each fold onto the two distant triangles before swapping indices.
        flat.push(
          ...shoulders[side + 1]
            .clone()
            .lerp(point(t < 0.5 ? 0 : 1, 0), Math.abs(2 * t - 1))
            .toArray(),
        );
        const s = tint * (side === 0 ? 1.13 : 0.81) * (0.59 + 0.56 * t);
        colors.push(s, s, s);
      }
      if (detailed && j) {
        // At each end the three vertices meet. Skip the collapsed triangles.
        for (const n of [i, i + 1]) {
          if (j !== 1) indices.push(n - 3, n - 2, n);
          if (j !== 4) indices.push(n, n - 2, n + 1);
        }
      } else if (!detailed && j === 4) {
        // Use the same tip, shoulders and attachment for subpixel folds.
        indices.push(i - 11, i - 4, i - 6, i - 6, i - 4, i + 1);
      }
    }
  }
  geo.setAttribute('flatLeaf', new T.Float32BufferAttribute(flat, 3));
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
const geometry = shoot(true),
  simplified = shoot(false);
export function transmit(material: T.MeshLambertMaterial, crowns: T.Texture) {
  const compile = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    sunVisibility(shader, crowns, T.ShaderChunk.lights_fragment_begin);
    transmitSun(shader);
  };
}
const wind =
  windShader +
  mergeShader +
  `
  uniform vec3 leafEye; uniform vec4 leafMerge;
`;
export const treeWind = { ...breeze.uniforms, leafEye: { value: viewer } };
// Leaves lie flat by the end of the fold, where the simplified shoot matches
// them exactly.
const fold = [13, 23] as const;

export function canopy(crowns: T.Texture) {
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, treeWind, {
      leafFold: { value: new T.Vector2(...fold) },
      leafMerge: { value: new T.Vector4(...shootMerge) },
    });
    shader.vertexShader =
      wind +
      `uniform vec2 leafFold; attribute vec3 flatLeaf;
      const float shootCount=${shootsPerTree}.;
` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' + leaf.replace('#include <breeze>', bendShader),
      );
  };
  transmit(material, crowns);
  return {
    tree() {
      const mesh = new T.InstancedMesh(geometry, material, shootsPerTree);
      mesh.receiveShadow = true;
      return mesh;
    },
    // Distance to the nearest leaf. Every leaf beyond the fold is flat.
    update(mesh: T.InstancedMesh, distance: number) {
      mesh.geometry = distance < fold[1] ? geometry : simplified;
      mesh.count = Math.ceil(shootsPerTree * keptShare(distance, shootMerge));
    },
  };
}

// Sprays are curved cards, each a branch of many leaves. One kind serves many trees.
export interface Spray {
  map: T.Texture;
  // The far shape is also what casts shade.
  near: T.BufferGeometry;
  far: T.BufferGeometry;
  // Metres at which the finer curves are too small to see.
  detail: number;
  merge: Merge;
  // GLSL for how much of its tree's sway a point on the card takes up. Its base is at
  // uv.x 0 and its tip at 1.
  limber: string;
}
export function sprayMaterials({ map, merge, limber }: Spray, crowns: T.Texture) {
  const material = new T.MeshLambertMaterial({
    map,
    alphaTest: 0.31,
    alphaToCoverage: true,
    side: T.DoubleSide,
  });
  material.defines = { TWIG_DETAIL: '' };
  const uniforms = { ...treeWind, leafMerge: { value: new T.Vector4(...merge) } };
  // Tree is the root it grows from and that tree's height. Rank says which merge first.
  const tree = 'attribute vec4 sprayTree; attribute float sprayRank;\n';
  const bend = `
      mat4 pose=modelMatrix*instanceMatrix;
      vec4 tree=sprayTree;
      vec3 transformed=position*merged(sprayRank,distance(leafEye,tree.xyz),leafMerge);
      vec3 p=(pose*vec4(transformed,1.)).xyz;
      ${bendShader}
      mat3 basis=mat3(pose);
      transformed+=(${limber})*transpose(basis)*offset/dot(basis[0],basis[0]);`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const axis = 'varying vec3 twigAxis;\n';
    shader.vertexShader =
      axis +
      tree +
      wind +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        bend + 'twigAxis=normalize(mat3(viewMatrix)*basis[0]);',
      );
    shader.fragmentShader =
      axis +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      // A small mip bias damps individual bright ribs in receding crowns.
      vec4 blade=texture2D(map,vMapUv,.28);
      vec3 detail=blade.rgb/max(blade.a,.001);
      // Preserve the fine tips as the alpha test starts cutting into mip averages.
      diffuseColor.a*=blade.a*(1.+.38*smoothstep(42.,140.,vViewPosition.z));
      diffuseColor.rgb*=detail.r;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      vec2 slope=(detail.gb-vec2(128./255.))*2.9;
      normal=normalize(normal+faceDirection*twigAxis*slope.x+cross(normal,twigAxis)*slope.y);
    `,
        );
  };
  transmit(material, crowns);
  const optical = new T.ShaderMaterial({
    vertexShader:
      tree +
      wind +
      `
      varying vec2 tex;
      varying float height;
      void main(){
        ${bend}
        vec4 world=pose*vec4(transformed,1.);
        height=world.y;
        tex=uv;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: density,
    defines: { DEPTH: '.29' },
    uniforms: { ...uniforms, sprayMap: { value: map }, crownBase },
    depthTest: false,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  // Kinds may differ only in the text above, which three.js does not see.
  material.customProgramCacheKey = () => limber;
  return { leaf: material, shade: optical };
}
