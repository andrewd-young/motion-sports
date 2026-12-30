import * as T from 'three';
import { daylight } from './daylight';
import { meadow } from './grass';
import { ground } from './ground';
import { plantGarden } from './plants';
import { presentation } from './presentation';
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
export function environment(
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
  ground(scene, venue, light);
  plantGarden(scene, venue, light);
  const trees = plantTrees(scene, venue, light);
  const grass = meadow(scene, venue, light);
  const present = presentation(renderer, scene, camera, light);

  // The cached sky and cloud shadows are lost with the WebGL context.
  let restored = false;
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    restored = true;
  });
  let previous: number | undefined;
  // Draw one frame. Shadows are sharpest within 40 m of the focus on the ground.
  return (now: number, focus: T.Vector3) => {
    breeze.advance(Math.min(0.1, (now - (previous ?? now)) / 1000));
    previous = now;
    camera.updateMatrixWorld();
    viewer.setFromMatrixPosition(camera.matrixWorld);
    trees();
    grass();
    light.follow(focus);
    light.clouds.render(renderer, camera, light.dir, false, restored);
    light.crowns.render(renderer, scene);
    present(now);
    restored = false;
  };
}
