import * as T from 'three';
import type { Daylight } from './daylight';
import { splash } from './splash';
import type { Venue } from './venue';
import { breeze } from './wind';
import sandUrl from './textures/Ground093C.webp';

// Too small and too many to draw again in the water's reflection. Metal does not
// reflect them either.
export const detailLayer = 4;

const horizon = 1200;
// What each kind of water changes from the library's own. A sheltered sea has less chop.
const looks = { sea: { calm: 0.52, rippleScale: 1.35 } };

// Fill a venue's low ground with water. Waves wash up the ground, which has to be the
// given material. Returns an update to run once per frame, before drawing, and a way to
// splash. This is the only file that knows which library draws the water.
export async function fillWater(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  { area, height, water }: Venue,
  light: Daylight,
  ground: T.Material,
) {
  if (!water) return undefined;
  // Downloaded only for places with water.
  const { Water } = await import('cozywater');
  const { left, right, far, near } = area;
  const wind = breeze.uniforms.windVelocity.value;
  const surface = new Water({
    renderer,
    scene,
    camera,
    level: water.level,
    // Past these it is open and deep.
    bounds: { x0: left, z0: far, sizeX: right - left, sizeZ: near - far },
    preset: water.look,
    shore: { source: { heightmap: height } },
    // Nothing floats, so nothing leaves a wake.
    wake: false,
    environment: {
      skyZenith: light.uniforms.zenith.value,
      skyHorizon: light.uniforms.horizon.value,
    },
  });
  surface.setPreset({
    windDirDeg: T.MathUtils.radToDeg(Math.atan2(wind.y, wind.x)),
    ...looks[water.look],
  });
  // Drawn before other see-through things, which would vanish behind it.
  surface.mesh.renderOrder = -1;
  const { material, geometry } = surface.mesh;
  // Its own bed is a river's, with cobbles. Use the sand of the beach instead.
  const sand = await new T.TextureLoader().loadAsync(sandUrl);
  sand.wrapS = sand.wrapT = T.RepeatWrapping;
  sand.colorSpace = T.SRGBColorSpace;
  sand.anisotropy = 8;
  material.uniforms.tBed = { value: sand };
  // The water follows the camera, but only for 230 m. Pull its rim out to the horizon.
  const { position } = geometry.attributes,
    rim = geometry.userData.segs as number;
  for (let i = position.count - rim; i < position.count; i++) {
    const stretch = horizon / Math.hypot(position.getX(i), position.getZ(i));
    position.setXYZ(i, stretch * position.getX(i), 0, stretch * position.getZ(i));
  }
  geometry.computeBoundingSphere();
  surface.applySwash(ground);
  let { aspect } = camera;
  // Rings spread over the few metres around the last splash.
  const hit = { x: (left + right) / 2, z: (far + near) / 2 };
  // Without float targets there are only drops, no rings.
  if (renderer.extensions.has('EXT_color_buffer_float'))
    surface.enableInteractive({ follow: () => hit, size: 20, resolution: 256 });
  const spray = splash(scene, light, water.level);
  await surface.ready;
  return {
    update: (seconds: number) => {
      // The reflection is as wide as it started, but has to follow the window's shape.
      if (aspect !== camera.aspect) {
        aspect = camera.aspect;
        const { width } = surface.reflection.target;
        surface.reflection.setSize(width, width / aspect);
      }
      surface.update(seconds);
      spray.update(seconds);
    },
    splash: (x: number, z: number, size: number) => {
      hit.x = x;
      hit.z = z;
      surface.splash(hit, 0.25 * size, 0.3 * size);
      spray.start(x, z, size);
    },
  };
}
