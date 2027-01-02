import * as T from 'three';
import { random } from './random';
import vertexShader from './shaders/fullscreen.vert.glsl?raw';
import fragmentShader from './shaders/waves.frag.glsl?raw';
import lookup from './shaders/waves.glsl?raw';

// Waves in each band, and the metres its tile covers and its waves are long.
const count = 40,
  bands = [
    { tile: 67, from: 2.2, to: 15 },
    { tile: 7.3, from: 0.2, to: 1.7 },
  ];

// GLSL that reads the slope of the water from the texture below.
export const wavesGlsl = lookup
  .replaceAll('LONG_TILE', bands[0].tile.toFixed(1))
  .replaceAll('SHORT_TILE', bands[1].tile.toFixed(1));

// Wind waves on open water, drawn into a small texture that repeats. Every wave runs at the
// speed its length gives it, so the pattern keeps changing. Mipmaps average away what is too
// small to see, which sums of waves worked out in each pixel do not.
export function waveField(renderer: T.WebGLRenderer, wind: T.Vector2) {
  const rand = random('waves'),
    heading = Math.atan2(wind.y, wind.x);
  const waves: T.Vector4[] = [],
    // Cycles per second.
    rates: number[] = [];
  for (const { tile, from, to } of bands)
    for (let i = 0; i < count; i++) {
      const length = from * (to / from) ** ((i + rand()) / count),
        // Most run with the wind, and few far across it.
        angle = heading + 1.25 * (rand() + rand() + rand() - 1.5),
        x = Math.round((tile / length) * Math.cos(angle)),
        y = Math.round((tile / length) * Math.sin(angle)),
        cycles = Math.hypot(x, y) / tile;
      waves.push(new T.Vector4(x, y, Math.sqrt(2 / count), rand()));
      rates.push(Math.sqrt((9.81 * cycles) / (2 * Math.PI)));
    }
  const size = 256,
    target = new T.WebGLRenderTarget(size, size, {
      type: renderer.extensions.has('EXT_color_buffer_float')
        ? T.HalfFloatType
        : T.UnsignedByteType,
      depthBuffer: false,
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      minFilter: T.LinearMipmapLinearFilter,
      generateMipmaps: true,
      anisotropy: 16,
    });
  const quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { WAVES: count },
        uniforms: { waves: { value: waves } },
        depthTest: false,
        depthWrite: false,
      }),
    ),
    camera = new T.Camera();
  quad.frustumCulled = false;
  return {
    texture: target.texture,
    update(seconds: number) {
      waves.forEach((wave, i) => {
        wave.w = (wave.w - rates[i] * seconds) % 1;
      });
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
      renderer.setRenderTarget(null);
    },
  };
}
