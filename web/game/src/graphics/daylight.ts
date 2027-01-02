import * as T from 'three';
import { closeShadow } from './closeShadow';
import { cloudLayer } from './clouds';
import { crownBase, crownMap, groveMap } from './crown';
import { lighting } from './lighting';
import { sunFollower } from './sun';
import { breeze } from './wind';
import vertexShader from './shaders/sky.vert.glsl?raw';
import fragmentShader from './shaders/sky.frag.glsl?raw';

export type Daylight = ReturnType<typeof daylight>;

// Fog per metre on a usual day. See Weather.
export const usualHaze = 0.0012;

const bounce = new T.Color().setRGB(1.12, 1, 0.74);

// Sun, sky and clouds for a summer day at 42 degrees north. Time is minutes past midnight.
// Turn swings the sun's whole path clockwise, in degrees.
export function daylight(scene: T.Scene, minutes: number, haze: number, turn = 0) {
  const dir = new T.Vector3(),
    horizon = new T.Color(),
    zenith = new T.Color();
  const sun = new T.DirectionalLight(0xffffff, 5.8);
  const ambient = new T.HemisphereLight();
  const fog = new T.FogExp2(0, 0);
  scene.fog = fog;
  const uniforms = {
    sun: { value: dir },
    horizon: { value: horizon },
    zenith: { value: zenith },
    sunlight: { value: sun.color },
    day: { value: 0 },
    twilight: { value: 0 },
  };
  const exposure = { value: 1 },
    low = { value: 0 },
    // How much brighter than its color the sky lights the land.
    lift = { value: 1 },
    stars = { value: 0 };
  const clouds = cloudLayer(uniforms);
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: T.BackSide,
      depthWrite: false,
      uniforms: { ...uniforms, ...clouds.sky, stars, windTime: breeze.uniforms.windTime },
    }),
  );
  sky.frustumCulled = false;
  // At far depth the sky can skip pixels already covered by opaque geometry.
  sky.renderOrder = 10;
  const followSun = sunFollower(sun);
  const crowns = crownMap(sun),
    grove = groveMap(),
    close = closeShadow();
  scene.add(sky, sun, sun.target, ambient);

  function setTime(minutes: number) {
    const l = lighting(minutes);
    const [x, y, z] = l.sunDirection;
    dir.set(x, y, -z).applyAxisAngle(T.Object3D.DEFAULT_UP, -T.MathUtils.degToRad(turn));
    uniforms.day.value = l.day;
    uniforms.twilight.value = l.twilight;
    horizon.fromArray(l.horizon);
    zenith.fromArray(l.skyTop);
    sun.color.fromArray(l.sunlight);
    const vertical = new T.Color().fromArray(l.skyVertical);
    // Shade is clearly darker than sun, as in photographs of a clear day.
    // A low sun hardly lights flat ground, so the sky has to, and the eye opens up a little.
    low.value = l.low;
    lift.value = 1 + 1.2 * l.low;
    stars.value = l.stars;
    ambient.intensity = (1.45 + 0.2 * l.day) * lift.value;
    exposure.value = 1 + 0.1 * l.low;
    ambient.color.fromArray(l.skyAverage).add(vertical);
    // Sunlit land throws warm light back up.
    ambient.groundColor.fromArray(l.skyAverage).sub(vertical).multiply(bounce);
    fog.color.copy(horizon).lerp(zenith, 0.35);
    // Far things fade as much as near ones for the haze.
    fog.density = ((0.00155 + 0.00065 * l.twilight) * haze) / usualHaze;
  }
  setTime(minutes);
  return {
    dir,
    uniforms,
    exposure,
    low,
    lift,
    crowns,
    grove,
    close,
    clouds,
    shadow: sun.shadow,
    setTime,
    // Center shadows and canopy shade on a point on the ground.
    follow(focus: T.Vector3) {
      crownBase.value = focus.y;
      followSun(dir, focus);
    },
  };
}
