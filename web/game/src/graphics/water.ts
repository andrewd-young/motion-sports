import * as T from 'three';
import type { Daylight } from './daylight';
import { brim, type Venue } from './venue';
import { wavesGlsl } from './waves';
import { breeze } from './wind';
import sandUrl from './textures/Ground093C.webp';

// Too small and too many to draw again in the water's reflection. Metal does not
// reflect them either.
export const detailLayer = 4;

const horizon = 1200;
// What each kind of water changes from the library's own. A sheltered sea has less chop,
// and a small lake has less still.
const looks = {
  // Preserve the color of the bed in the shallows, with less sky reflected overhead.
  sea: {
    calm: 0.48,
    rippleScale: 1.2,
    deep: '#093759',
    shallow: '#40b8ac',
    absorb: 0.37,
    mirrorBoost: 0.13,
    scatter: 0.78,
  },
  lake: { calm: 0.8, rippleScale: 0.8, deep: '#0b2a2c', shallow: '#47745c', absorb: 0.75 },
  river: {
    calm: 0.62,
    rippleScale: 0.7,
    flowSpeed: 1.2,
    deep: '#12393a',
    shallow: '#4d8070',
    absorb: 0.6,
  },
};

// The way a river runs, along its banks: across the slope of its bed, and in the middle,
// where that is flat, the long way through the area.
function current({ area, height }: Venue) {
  const long = area.right - area.left > area.near - area.far;
  return (x: number, z: number): [number, number] => {
    const across = height(x + 1, z) - height(x - 1, z),
      down = height(x, z + 1) - height(x, z - 1),
      turn = Math.sign(long ? -down : across) || 1;
    const u = -down * turn + (long ? 0.05 : 0),
      v = across * turn + (long ? 0 : 0.05),
      size = Math.hypot(u, v) || 1;
    return [u / size, v / size];
  };
}

// Where a body with an edge shows. Beyond it the bed is taken as rising, so lower ground
// elsewhere stays dry.
function basin({ area, height, water }: Venue) {
  const { level, within } = water!;
  if (!within) return undefined;
  const box = new T.Box3();
  for (let x = area.left; x < area.right; x += 3)
    for (let z = area.far; z < area.near; z += 3)
      if (within(x, z) < brim) box.expandByPoint(new T.Vector3(x, level, z));
  return {
    box,
    bed: (x: number, z: number) => Math.max(height(x, z), level + 0.3 * (within(x, z) - brim)),
  };
}

// The library's own waves are a few sines and a small tile, which repeat in plain sight, and
// its reflection picks a blur for each bent pixel, which breaks it into blocks.
function betterWaves(material: T.ShaderMaterial) {
  const swap = (from: RegExp, to: string) => {
    const shader = material.fragmentShader.replace(from, () => to);
    if (shader === material.fragmentShader) throw Error(`cozywater no longer has ${from.source}`);
    material.fragmentShader = shader;
  };
  swap(
    /vec2 rippleSlope\(vec2 xz, vec2 flow, float t\) \{[^}]*\}/,
    `${wavesGlsl}
    vec2 rippleSlope(vec2 xz, vec2 flow, float t) {
      // Gusts roughen some patches and leave others smooth.
      vec2 gust = (xz - uWind * t * 1.5) / 173.0;
      float strength = 0.35 + 0.65 * (texture2D(tRipple, gust).b + texture2D(tRipple, gust.yx * 2.7).a);
      return 0.75 * strength * (uFlowSpeed == 0.0 ? shortWaves(xz) : carriedWaves(xz, flow, t));
    }`,
  );
  swap(/windWaves\(vWorld\.xz, windAmp, fp, ws\);/, 'ws = windAmp * longWaves(vWorld.xz);');
  // Light on the bed gathers in a net as fine as the waves above it.
  swap(
    /float c1 = texture2D\(tRipple, bedXZ[^;]*;\s*float c2 = texture2D\(tRipple, bedXZ[^;]*;\s*float ca = [^;]*;/,
    `float c1 = texture2D(tWaves, bedXZ / 9.1).z;
    float c2 = texture2D(tWaves, bedXZ.yx / 11.3).w;
    float ca = 0.55 * pow(1.0 - abs(c1 - c2), 14.0);`,
  );
  // Only flecks of foam in the shallows of a slow river, not a white border.
  swap(/float riffle = /, 'float riffle = 0.3 * ');
  // Blur by how far apart the pixels are on flat water. Four looks that overlap hide the
  // squares of the small copies that a wide blur reads. Ripples a few pixels wide would fold
  // the picture into more squares, so far off they only blur it.
  swap(
    /ruv \+= bend;\s*ruv = clamp\(ruv, 0\.002, 0\.998\);\s*refl = texture2D\(tRefl, ruv, ([^;]*)\)\.rgb;/,
    `float spread = exp2(uReflBlur + 1.6 * pawMask * uMirror + 2.0 * rough - 1.0);
    vec2 across = dFdx(ruv) * spread, down = dFdy(ruv) * spread;
    bend *= 1.0 - 0.8 * smoothstep(0.02, 0.1, fp);
    refl = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 aside = across * (i % 2 == 0 ? -0.7 : 0.7) + down * (i < 2 ? -0.7 : 0.7);
      refl += 0.25 * textureGrad(tRefl, clamp(ruv + bend + aside, 0.002, 0.998), across, down).rgb;
    }`,
  );
}

// Fill a venue's low ground with water. Waves wash up the ground, which has to be the
// given material. Returns an update to run once per frame, before drawing, and a way to
// make rings. This is the only file that knows which library draws the water.
export async function fillWater(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  venue: Venue,
  light: Daylight,
  ground: T.Material,
  waves: T.Texture,
) {
  const { area, height, water } = venue;
  if (!water) return undefined;
  const edged = basin(venue);
  // Downloaded only for places with water.
  const { Water } = await import('cozywater');
  const { left, right, far, near } = water.shores ?? area;
  const wind = breeze.uniforms.windVelocity.value;
  const surface = new Water({
    renderer,
    scene,
    camera,
    level: water.level,
    // Past these it is open and deep.
    bounds: { x0: left, z0: far, sizeX: right - left, sizeZ: near - far },
    preset: water.look,
    shore: {
      source: { heightmap: edged?.bed ?? height },
      ...(water.look === 'sea' && { swash: { height: 1.95 } }),
      ...(water.look === 'river' && { flow: current(venue), flowScale: 1 }),
    },
    // Nothing floats, so nothing leaves a wake.
    wake: false,
    environment: {
      skyZenith: light.uniforms.zenith.value,
      skyHorizon: light.uniforms.horizon.value,
    },
  });
  const look = looks[water.look];
  // Light enough for dim turf would make the water's own color glow, so give the extra back.
  const own = (color: string) =>
    '#' + new T.Color(color).multiplyScalar(1 / light.lift.value).getHexString();
  // Suit the water to the light there is now.
  function relight() {
    surface.setPreset({
      windDirDeg: T.MathUtils.radToDeg(Math.atan2(wind.y, wind.x)),
      ...look,
      deep: own(look.deep),
      shallow: own(look.shallow),
      // A low sun glances off. Shining through the waves, its yellow would turn them green.
      ...('scatter' in look && { scatter: look.scatter * (1 - light.low.value) }),
    });
  }
  relight();
  // Drawn before other see-through things, which would vanish behind it.
  surface.mesh.renderOrder = -1;
  const { material, geometry } = surface.mesh;
  material.uniforms.tWaves = { value: waves };
  betterWaves(material);
  if (water.look !== 'river') {
    // Its own bed is a river's, with cobbles. Use the sand of the shore instead.
    const sand = await new T.TextureLoader().loadAsync(sandUrl);
    sand.wrapS = sand.wrapT = T.RepeatWrapping;
    sand.colorSpace = T.SRGBColorSpace;
    sand.anisotropy = 8;
    material.uniforms.tBed = { value: sand };
  }
  // Nothing past the map belongs to a body with an edge.
  if (edged) material.defaultDepth = 0;
  // The water follows the camera, but only for 230 m. Pull its rim out to the horizon,
  // or past the far side of a body with an edge.
  const { position } = geometry.attributes,
    rim = geometry.userData.segs as number,
    reach = edged ? Math.max(230, Math.hypot(right - left, near - far)) : horizon;
  for (let i = position.count - rim; i < position.count; i++) {
    const stretch = reach / Math.hypot(position.getX(i), position.getZ(i));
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
  await surface.ready;
  const frustum = new T.Frustum(),
    view = new T.Matrix4();
  // Its reflection draws the scene again, so skip that while a body with an edge is out
  // of sight. The first frame always draws, to have its shaders ready.
  let first = true,
    reflected = false,
    reuse = false;
  // The last reflection comes with where it was seen from, so it still lies right on the water.
  const { reflection } = surface,
    mirror = reflection.render.bind(reflection);
  reflection.render = (...view) => (reuse ? reflected : (reflected = mirror(...view)));
  const seen = () => {
    if (first || !edged) return true;
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    return (
      camera.position.y > water.level &&
      frustum.setFromProjectionMatrix(view).intersectsBox(edged.box)
    );
  };
  return {
    relight,
    // Without `reflect`, keep the last reflection if there is one.
    update: (seconds: number, reflect: boolean) => {
      surface.mesh.visible = seen();
      if (!surface.mesh.visible) {
        reflected = false;
        return;
      }
      first = false;
      // The reflection is as wide as it started, but has to follow the window's shape.
      if (aspect !== camera.aspect) {
        aspect = camera.aspect;
        const { width } = reflection.target;
        reflection.setSize(width, width / aspect);
        reflected = false;
      }
      reuse = reflected && !reflect;
      surface.update(seconds);
    },
    ripple: (x: number, z: number, size: number) => {
      hit.x = x;
      hit.z = z;
      surface.splash(hit, 0.25 * size, 0.3 * size);
    },
  };
}
