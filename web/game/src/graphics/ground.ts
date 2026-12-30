import * as T from 'three';
import { groveShade, sunVisibility } from './crown';
import type { Daylight } from './daylight';
import type { Venue } from './venue';
import noise from './shaders/noise.glsl?raw';
import groundShader from './shaders/ground.glsl?raw';

const files = import.meta.glob<string>('./textures/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
// Shortest to longest, as numbered in ground.glsl.
const turf = ['Grass008', 'Grass005', 'Grass006', 'Grass001', 'Ground037', 'Ground093C'];

// Stack one scan per layer so the shader needs a single sampler for them all.
async function stack(suffix: string, size: number) {
  const layer = size * size * 4;
  const pixels = new Uint8Array(layer * turf.length);
  await Promise.all(
    turf.map(async (name, i) => {
      const image = await new T.ImageLoader().loadAsync(files[`./textures/${name}${suffix}.webp`]);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0, size, size);
      pixels.set(context.getImageData(0, 0, size, size).data, i * layer);
    }),
  );
  const texture = new T.DataArrayTexture(pixels, size, size, turf.length);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  if (!suffix) texture.colorSpace = T.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Bake the venue's surface distances every half metre. Linear filtering of a
// distance keeps curved edges sharp between samples.
function surfaceMap({ area, surfaces }: Venue) {
  const { left, right, far, near } = area;
  const width = 2 * (right - left),
    depth = 2 * (near - far);
  const data = new Uint16Array(width * depth * 4);
  for (let j = 0; j < depth; j++)
    for (let i = 0; i < width; i++)
      surfaces(left + (i + 0.5) / 2, far + (j + 0.5) / 2).forEach((d, c) => {
        data[(j * width + i) * 4 + c] = T.DataUtils.toHalfFloat(T.MathUtils.clamp(d, -500, 500));
      });
  const texture = new T.DataTexture(data, width, depth, T.RGBAFormat, T.HalfFloatType);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Grid lines every 75 cm across the detailed area, then ever wider to the horizon.
function gridLines(from: number, to: number) {
  const lines: number[] = [];
  for (let x = from; x <= to; x += 0.75) lines.push(x);
  for (let step = 1; lines[0] > -900; step *= 1.2) lines.unshift(lines[0] - step);
  for (let step = 1; lines[lines.length - 1] < 900; step *= 1.2)
    lines.push(lines[lines.length - 1] + step);
  return lines;
}
function terrain({ area, height }: Venue) {
  const columns = gridLines(area.left, area.right),
    rows = gridLines(area.far, area.near);
  const geometry = new T.PlaneGeometry(1, 1, columns.length - 1, rows.length - 1);
  const position = geometry.attributes.position;
  rows.forEach((z, j) =>
    columns.forEach((x, i) => position.setXYZ(j * columns.length + i, x, height(x, z), z)),
  );
  geometry.computeVertexNormals();
  return geometry;
}

export async function ground(scene: T.Scene, venue: Venue, light: Daylight) {
  const [color, normal] = await Promise.all([stack('', 1024), stack('-normal', 512)]);
  const { left, right, far, near } = venue.area;
  const maps = {
    turfMap: { value: color },
    turfNormal: { value: normal },
    surfaceMap: { value: surfaceMap(venue) },
    surfaceArea: { value: new T.Vector4(left, far, right - left, near - far) },
  };
  // Turf scatters light. Any specular term turns pale when facing the sun.
  const material = new T.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, maps);
    const vary = 'varying vec3 groundWorld;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngroundWorld=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      vary +
      noise +
      groundShader.replace('#include <venue_paint>', venue.paint) +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 slope;
          diffuseColor.rgb=groundColor(groundWorld.xz,slope);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));',
        );
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
    groveShade(shader, light.grove);
  };
  const mesh = new T.Mesh(terrain(venue), material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}
