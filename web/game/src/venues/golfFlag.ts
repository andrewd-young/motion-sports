import * as T from 'three';
import { noise, random } from '../graphics/random';
import { breeze } from '../graphics/wind';
import type { Cup } from './golfCup';
import { cupDepth } from './golfFlight';

const width = 0.8,
  height = 0.5;
const red = '#c8202a',
  cream = '#f6ead0';

// Drawn, so they do not depend on the fonts installed. The practice hole has no number.
const digits = [
  '',
  'M212 124L254 97V225M210 225H300',
  'M216 132A40 35 0 1 1 286 152L222 225H300',
  'M216 122A38 31 0 1 1 254 158A41 34 0 1 1 213 194',
  'M276 240V97L214 188H308',
  'M294 97H228L222 156Q236 144 254 144A41 40 0 1 1 215 198',
  'M288 104C240 78 215 130 215 184A41 40 0 1 0 297 184A41 40 0 1 0 215 184',
  'M210 97H296L240 240',
  'M256 97A34 31 0 1 1 256 159A34 31 0 1 1 256 97M256 159A41 33 0 1 1 256 225A41 33 0 1 1 256 159',
  'M224 218C272 244 297 192 297 138A41 40 0 1 0 215 138A41 40 0 1 0 297 138',
];

// Woven red cloth with stitched hems, two stripes and the hole number.
function clothTexture(number: number) {
  const w = 512,
    h = 320,
    hem = 14;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d')!;
  context.fillStyle = red;
  context.fillRect(0, 0, w, h);
  context.fillStyle = cream;
  context.fillRect(0, 34, w, 16);
  context.fillRect(0, h - 50, w, 16);
  context.strokeStyle = cream;
  context.lineWidth = 30;
  context.lineJoin = 'round';
  context.stroke(new Path2D(digits[number]));
  // Hems are folded double, so less light gets through them.
  context.fillStyle = 'rgb(60 0 10 / 0.22)';
  context.fillRect(0, 0, w, hem);
  context.fillRect(0, h - hem, w, hem);
  context.fillRect(0, hem, hem, h - 2 * hem);
  context.fillRect(w - hem, hem, hem, h - 2 * hem);
  context.strokeStyle = 'rgb(255 225 200 / 0.6)';
  context.lineWidth = 1.5;
  context.setLineDash([6, 4]);
  context.strokeRect(hem, hem, w - 2 * hem, h - 2 * hem);

  // Threads cross over and under, each a slightly different shade, on cloth
  // that has faded unevenly.
  const image = context.getImageData(0, 0, w, h),
    rand = random('flag');
  const warp = Array.from({ length: w }, () => rand() - 0.5),
    weft = Array.from({ length: h }, () => rand() - 0.5);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const over = ((x >> 1) + (y >> 1)) % 2;
      const shade =
        0.94 +
        0.09 * over +
        0.13 * (over ? warp[x] : weft[y]) +
        0.1 * (noise(x / 70, y / 70) - 0.5);
      for (let c = 0; c < 3; c++) image.data[(y * w + x) * 4 + c] *= shade;
    }
  context.putImageData(image, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Ripple more toward the free edge, and turn the normals with the folds.
function ripple(shader: T.WebGLProgramParametersWithUniforms) {
  shader.uniforms.windTime = breeze.uniforms.windTime;
  shader.vertexShader =
    'uniform float windTime;\n' +
    shader.vertexShader
      .replaceAll(
        '#include <beginnormal_vertex>',
        `float wave=position.x*7.-windTime*8.,flutter=wave*1.9+position.y*6.;
        float fold=.16*sin(wave)+.05*sin(flutter);
        vec2 slope=position.x*vec2(1.12*cos(wave)+.665*cos(flutter),.3*cos(flutter));
        slope.x+=fold;
        vec3 objectNormal=vec3(-slope.x-.24*position.x*slope.y,-slope.y,1.);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.z+=position.x*fold;
        transformed.y-=.12*position.x*position.x;`,
      );
}

function flag(number: number) {
  const cloth = new T.MeshStandardMaterial({
    map: clothTexture(number),
    side: T.DoubleSide,
    roughness: 0.85,
  });
  cloth.onBeforeCompile = (shader) => {
    ripple(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        // The number reads the right way round from both sides.
        T.ShaderChunk.map_fragment.replace(
          'vMapUv',
          'vec2(gl_FrontFacing?vMapUv.x:1.-vMapUv.x,vMapUv.y)',
        ),
      )
      .replace(
        '#include <lights_fragment_end>',
        // Thin cloth glows when the sun is behind it.
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse+=.2*diffuseColor.rgb*directLight.color*
          max(0.,-dot(normal,directLight.direction));`,
      );
  };
  const mesh = new T.Mesh(
    new T.PlaneGeometry(width, height, 32, 10).translate(width / 2, 0, 0),
    cloth,
  );
  // The shadow ripples too.
  mesh.customDepthMaterial = new T.MeshDepthMaterial({ side: T.DoubleSide });
  mesh.customDepthMaterial.onBeforeCompile = (shader) => {
    // Depth has no normals, so give it the wave where they would be.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <beginnormal_vertex>\n#include <begin_vertex>',
    );
    ripple(shader);
  };
  const { windVelocity } = breeze.uniforms;
  mesh.onBeforeRender = () => {
    mesh.rotation.y = -Math.atan2(windVelocity.value.y, windVelocity.value.x);
  };
  return mesh;
}

// A flag that swings downwind on its pole, which stands on the floor of the hole.
export function flagstick(number: number, shade: Cup['shade']) {
  const group = new T.Group();
  const pole = new T.Mesh(
    new T.CylinderGeometry(0.014, 0.014, 2.5 + cupDepth, 16).translate(0, 1.25 - cupDepth / 2, 0),
    shade(new T.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.6 })),
  );
  const cloth = flag(number);
  cloth.position.y = 2.22;
  for (const part of [pole, cloth]) part.castShadow = part.receiveShadow = true;
  // A shadow map is too coarse for cloth this thin and would shade both sides.
  cloth.receiveShadow = false;
  return group.add(pole, cloth);
}
