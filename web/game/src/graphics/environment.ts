import * as T from 'three';
import { crags } from './crags';
import { daylight, type Daylight } from './daylight';
import { meadow } from './grass';
import { ground } from './ground';
import { lightLamps } from './lamps';
import { lighting } from './lighting';
import { picturesReady } from './picture';
import { plantGarden } from './plants';
import { presentation } from './presentation';
import { qualities, type Quality } from './quality';
import { reflections } from './reflections';
import { addRocks } from './rocks';
import { splash } from './splash';
import { runStreams } from './streams';
import { plantTrees } from './trees';
import type { Venue } from './venue';
import { viewer } from './viewer';
import { detailLayer, fillWater } from './water';
import { waveField } from './waves';
import { breeze } from './wind';

export interface Weather {
  // Minutes past midnight.
  time: number;
  // Degrees to swing the sun's path clockwise, to put a sunrise or sunset where it looks best.
  // Without it the sun rises near -Z and sets midway between -X and +Z.
  sunTurn?: number;
  // Whether the time can change while playing, which takes memory, and lamps even by day.
  changes?: boolean;
  // Fog extinction per metre. 0.0004 is a clear day and 0.01 is a misty morning.
  haze: number;
  // 0 is a clear sky and 1 is overcast.
  clouds: number;
  // A second, shallow bank of cloud between ridges. Metres above the venue datum.
  cloudBase?: number;
}

// three.js draws the shade of all solid things with one material, changed for each. It may miss a
// change, so the shader one gets depends on what was drawn before it, and looking another way could
// compile another in the middle of a swing. Give each kind of thing a material of its own.
function shades(scene: T.Scene) {
  const kinds = new Map<string, T.MeshDepthMaterial>();
  scene.traverse((object) => {
    if (!(object instanceof T.Mesh) || !object.castShadow || object.customDepthMaterial) return;
    const { material } = object as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    // Leaves with holes already have their own.
    if (Array.isArray(material) || material.alphaTest || material.alphaToCoverage) return;
    const kind = `${material.side} ${!!material.map}`;
    if (!kinds.has(kind)) kinds.set(kind, new T.MeshDepthMaterial());
    object.customDepthMaterial = kinds.get(kind);
  });
}

// Move the sun, or swap it for the moon, and light everything again. Takes about half a second.
// Parts go in the order they were first lit, as each starts from the one before. Apart from
// environment() so that a place whose time never changes can free what this needs.
function timeSetter(
  light: Daylight,
  lamps: ReturnType<typeof lightLamps>,
  parts: (((sun: T.Vector3) => void) | undefined)[],
  done: () => void,
) {
  return (minutes: number) => {
    light.setTime(minutes);
    lamps.dim(lighting(minutes).lamps);
    for (const relight of parts) relight?.(light.dir);
    done();
  };
}

// Show everything while drawing, hidden or out of view. The first draw of a material holds the
// page up for a tenth of a second, which must not happen as a ball is struck.
function revealed(scene: T.Scene, draw: () => void) {
  const before: [T.Object3D, boolean, boolean][] = [];
  scene.traverse((object) => {
    // A light more or less would make every material different.
    if (object instanceof T.Light) return;
    before.push([object, object.visible, object.frustumCulled]);
    object.visible = true;
    object.frustumCulled = false;
  });
  try {
    draw();
  } finally {
    for (const [object, visible, culled] of before) {
      object.visible = visible;
      object.frustumCulled = culled;
    }
  }
}

// Build a venue's scenery. Anything else added to the scene shares its light. Returns
// how to draw it, how to change its time and, where there is water, how to splash it.
export async function environment(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  venue: Venue,
  { time, changes, sunTurn, haze, clouds, cloudBase }: Weather,
) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  breeze.hazeDensity.value = haze;
  breeze.coverage = clouds;
  const light = daylight(scene, time, haze, sunTurn);
  const { lamps: level } = lighting(time),
    lamps = lightLamps(scene, level > 0 || changes ? (venue.lamps ?? []) : []);
  lamps.dim(level);
  camera.layers.enable(detailLayer);
  const { material, geometry, update, relight } = await ground(scene, venue, light);
  const lightRocks = addRocks(scene, venue, material);
  const lightCrags = crags(scene, venue, material, light.dir, geometry);
  // Water meets the broken rock and plants root on it, not on the land inside it.
  const solid = { ...venue, height: venue.top ?? venue.height };
  // All water shares one field of waves.
  const waves =
    venue.water || venue.streams?.length
      ? waveField(renderer, breeze.uniforms.windVelocity.value)
      : undefined;
  const water =
    waves && (await fillWater(renderer, scene, camera, solid, light, material, waves.texture));
  const streams = waves && runStreams(scene, venue, light, waves.texture);
  const spray = (water ?? streams) && splash(scene, light);
  const plants = plantGarden(scene, solid, light);
  const trees = plantTrees(renderer, scene, solid, light);
  const grass = meadow(scene, venue, light);
  const present = presentation(renderer, scene, camera, light, lamps.air, cloudBase);
  await picturesReady();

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
  let previous: number | undefined,
    quality: Quality = qualities.high,
    turn = false;
  // Where the last frame was seen from. After a cut, nothing drawn before is of use.
  const eye = new T.Vector3(Infinity);
  // Draw one frame. Shadows are sharp within 40 m of the focus on the ground, and
  // sharpest for things on the close layer within 1.1 m of the player's hands. Grass is
  // grown early at the places the camera may cut to next.
  function draw(now: number, focus: T.Vector3, hands: T.Vector3, next: readonly T.Vector3[]) {
    if (!shaded) shades(scene);
    const seconds = T.MathUtils.clamp((now - (previous ?? now)) / 1000, 0, 0.1);
    breeze.advance(seconds);
    previous = now;
    camera.updateMatrixWorld();
    viewer.setFromMatrixPosition(camera.matrixWorld);
    update(
      (0.5 * quality.scale * renderer.domElement.height) /
        Math.tan(T.MathUtils.degToRad(camera.fov / 2)),
    );
    trees();
    plants();
    grass(next);
    turn = !turn;
    const all = !shaded || !quality.takeTurns || restored || !(eye.distanceToSquared(viewer) < 1),
      shade = all || turn;
    eye.copy(viewer);
    // The shade stays where it was drawn for until it is drawn again.
    light.shadow.autoUpdate = shade;
    if (shade) light.follow(focus);
    light.clouds.render(renderer, camera, light.dir, false, restored);
    if (shade) light.crowns.render(renderer, scene);
    light.close.render(renderer, scene, light.dir, hands);
    waves?.update(seconds);
    if (!shaded || restored) {
      light.grove.render(renderer, scene, light.dir, middle, radius);
      // From head height at the focus, clear of the player.
      reflect(above.copy(focus).setY(focus.y + 1.5));
      streams?.reflect(renderer);
      revealed(scene, () => {
        water?.update(0, true);
        present(now, quality, true);
      });
    }
    shaded = true;
    water?.update(seconds, all || !turn);
    streams?.update(seconds);
    spray?.update(seconds);
    present(now, quality);
    restored = false;
  }
  function drop(x: number, z: number, size: number) {
    const level = venue.waterline?.(x, z) ?? venue.water?.level ?? -Infinity;
    if (level === -Infinity) return;
    if (level === venue.water?.level) water?.ripple(x, z, size);
    else streams?.ripple(x, z, size);
    spray?.start(x, level, z, size);
  }
  const setTime = changes
    ? timeSetter(light, lamps, [relight, lightRocks, lightCrags, water?.relight], () => {
        shaded = false;
      })
    : undefined;
  return {
    draw,
    splash: spray && drop,
    setQuality: (next: Quality) => {
      quality = next;
    },
    setTime,
  };
}
