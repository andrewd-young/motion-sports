import * as T from 'three';
import { daylight } from './daylight';
import { meadow } from './grass';
import { ground } from './ground';
import { plantGarden } from './plants';
import { presentation } from './presentation';
import { reflections } from './reflections';
import { plantTrees } from './trees';
import type { Venue } from './venue';
import { viewer } from './viewer';
import { breeze } from './wind';

export interface Weather {
  // Minutes past midnight.
  time: number;
  // Fog extinction per metre. 0.0004 is a clear day and 0.01 is a misty morning.
  haze: number;
  // 0 is a clear sky and 1 is overcast.
  clouds: number;
}

// Build a venue's scenery. Anything else added to the scene shares its light.
export async function environment(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  venue: Venue,
  { time, haze, clouds }: Weather,
) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  breeze.hazeDensity.value = haze;
  breeze.coverage = clouds;
  const light = daylight(scene, time);
  await ground(scene, venue, light);
  plantGarden(scene, venue, light);
  const trees = plantTrees(scene, venue, light);
  const grass = meadow(scene, venue, light);
  const present = presentation(renderer, scene, camera, light);

  const { left, right, far, near } = venue.area;
  const middle = new T.Vector3((left + right) / 2, 0, (far + near) / 2);
  middle.y = venue.height(middle.x, middle.z);
  const radius = Math.hypot(right - left, near - far) / 2;
  const reflect = reflections(renderer, scene),
    above = new T.Vector3();
  // The cached sky, still shade and reflections are lost with the WebGL context.
  let restored = false,
    shaded = false;
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    restored = true;
  });
  let previous: number | undefined;
  // Draw one frame. Shadows are sharp within 40 m of the focus on the ground, and
  // sharpest for things on the close layer within 1.1 m of the player's hands.
  return (now: number, focus: T.Vector3, hands: T.Vector3) => {
    breeze.advance(Math.min(0.1, (now - (previous ?? now)) / 1000));
    previous = now;
    camera.updateMatrixWorld();
    viewer.setFromMatrixPosition(camera.matrixWorld);
    trees();
    grass();
    light.follow(focus);
    light.clouds.render(renderer, camera, light.dir, false, restored);
    light.crowns.render(renderer, scene);
    light.close.render(renderer, scene, light.dir, hands);
    if (!shaded || restored) {
      light.grove.render(renderer, scene, light.dir, middle, radius);
      // From head height at the focus, clear of the player.
      reflect(above.copy(focus).setY(focus.y + 1.5));
    }
    shaded = true;
    present(now);
    restored = false;
  };
}
