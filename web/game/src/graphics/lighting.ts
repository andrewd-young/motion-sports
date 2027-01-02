import { scatter, transmission, type RGB } from './atmosphere';
function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function ramp(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Once the last of the sun's light is gone, a moon high on the right fades in to stand in for
// it: everything that follows the sun follows this.
const moon: RGB = [0.81, 0.545, -0.217],
  moonlight: RGB = [0.03, 0.04, 0.058];

// Approximate summer day. Local map axes are rotated 20 degrees from east/north.
export function lighting(minutes: number) {
  const rad = Math.PI / 180;
  const lat = 42.35 * rad,
    declination = 20 * rad;
  const hour = (minutes / 60 - 12.75) * 15 * rad;
  const east = -Math.cos(declination) * Math.sin(hour);
  const north =
    Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(hour);
  const up =
    Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hour);
  const turn = 20 * rad;
  const sunDirection: RGB = [
    east * Math.sin(turn) - north * Math.cos(turn),
    up,
    east * Math.cos(turn) + north * Math.sin(turn),
  ];
  const day = ramp(-0.16, 0.22, up);
  // How near the sun is to setting. Zero while it is more than 23 degrees up, and
  // again once it is well down.
  const low = (1 - ramp(0.025, 0.39, up)) * ramp(-0.2, -0.078, up),
    night = up < -0.16;
  const twilight = ramp(-0.16, -0.01, up) * (1 - ramp(0.025, 0.39, up));
  const disk = ramp(-0.008, 0.009, up);
  const sunlight = [0, 1, 2].map((c) => disk * transmission(0, up, c)) as RGB;
  // Keep low-angle light warm while midday stays neutral.
  const warmth = 1 - ramp(0.2, 0.82, up);
  sunlight[1] *= 1 - 0.055 * warmth;
  sunlight[2] *= 1 - 0.15 * warmth;
  const top = [0, 1, 2].map((c) => 2.25 * scatter(1, up, c)[0]) as RGB;
  const skyTop = mix([0.004, 0.009, 0.026], top, day);
  const horizon = mix(
    mix([0.034, 0.043, 0.086], [0.65, 0.79, 0.97], day),
    [0.78, 0.32, 0.17],
    twilight * 0.7,
  );
  const ambientLight = mix([0.102, 0.129, 0.204], [0.435, 0.505, 0.61], day);
  // Cosine-convolved constant and first-order terms of the sky palette.
  // The upper hemisphere is horizon + (skyTop - horizon) * up^0.55.
  const ground = mix([0.025, 0.028, 0.035], [0.17, 0.145, 0.12], day);
  const skyMean = horizon.map((value, i) => (value + (skyTop[i] - value) / 1.55) * 0.5);
  const skyAverage = ambientLight.map(
    (value, i) => 0.78 * value + 0.22 * (skyMean[i] + 0.5 * ground[i]),
  );
  const skyVertical = horizon.map(
    (value, i) => 0.42 * (0.5 * (value - ground[i]) + (skyTop[i] - value) / 2.55),
  );

  return {
    sunDirection: night ? moon : sunDirection,
    day,
    low,
    twilight,
    // How far up electric lights are turned. They come on before the sun is down and are at
    // their brightest once it is dark.
    lamps: 1 - ramp(-0.12, 0.2, up),
    skyTop,
    horizon,
    sunlight: night ? (moonlight.map((c) => c * (1 - ramp(-0.2, -0.16, up))) as RGB) : sunlight,
    // The brightest come out half an hour after sunset, and all of them by an hour and a quarter.
    stars: 1 - ramp(-0.2, -0.05, up),
    skyAverage,
    skyVertical,
  };
}
