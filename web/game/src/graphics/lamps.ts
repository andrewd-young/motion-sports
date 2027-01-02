import * as T from 'three';

// Hoods keep a lamp's light on the ground. It fades out from 17 degrees below the lamp to 9, so
// nearby trees catch it low down, and far hills and anything high stay dark.
export const hood = `
float hooded(float below){
  return smoothstep(0.156,0.292,below);
}`;
const beam = 'light.color = spotLight.color * spotAttenuation;';
if (!T.ShaderChunk.lights_pars_begin.includes(beam))
  throw new Error('three.js changed its spot lights, so lamps have lost their hoods');
T.ShaderChunk.lights_pars_begin = `${hood}
${T.ShaderChunk.lights_pars_begin.replace(
  beam,
  `${beam}
  light.color *= hooded(dot(light.direction, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));`,
)}`;

// An electric light that comes on as the sun goes down. It casts no shadows, since the
// ground has no texture unit to spare for another map.
export interface Lamp {
  at: readonly [x: number, y: number, z: number];
  aim: readonly [x: number, y: number, z: number];
  color: number;
  // Candela at full brightness.
  power: number;
  // Radians from the middle of its beam to the edge.
  spread: number;
  // Metres across the glow seen around it. Leave it out for a light nobody sees.
  glow?: number;
}

// A hot middle, a soft haze and the thin rays a camera sees around a bright light.
function glowPicture() {
  const size = 256,
    canvas = new OffscreenCanvas(size, size),
    context = canvas.getContext('2d')!;
  const fade = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 16; i++) {
    const r = i / 16;
    fade.addColorStop(r, `rgba(255,255,255,${(0.05 / (r * r + 0.05)) * (1 - r) ** 2})`);
  }
  context.fillStyle = fade;
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = 'lighter';
  context.translate(size / 2, size / 2);
  for (let i = 0; i < 14; i++) {
    const long = (size / 2) * (i % 2 ? 0.6 : 0.95),
      ray = context.createLinearGradient(0, 0, long, 0);
    ray.addColorStop(0, 'rgba(255,255,255,0.35)');
    ray.addColorStop(0.4, 'rgba(255,255,255,0.08)');
    ray.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = ray;
    context.beginPath();
    context.moveTo(0, -2.5);
    context.lineTo(long, 0);
    context.lineTo(0, 2.5);
    context.fill();
    context.rotate(Math.PI / 7);
  }
  return new T.CanvasTexture(canvas);
}

// Add lamps, all off. Changing how many lights a scene has compiles every material again, so
// leave them out of a scene that never needs them.
export function lightLamps(scene: T.Scene, lamps: readonly Lamp[]) {
  const soft = 0.7;
  const map = lamps.some(({ glow }) => glow) ? glowPicture() : null;
  const lit = lamps.map(({ at, aim, color, power, spread, glow }) => {
    const light = new T.SpotLight(color, 0, 0, spread, soft);
    light.position.set(...at);
    light.target.position.set(...aim);
    scene.add(light, light.target);
    const halo = new T.Sprite(
      new T.SpriteMaterial({ map, blending: T.AdditiveBlending, depthWrite: false, fog: false }),
    );
    halo.position.set(...at);
    halo.scale.setScalar(glow ?? 0);
    if (glow) scene.add(halo);
    return {
      light,
      halo,
      power,
      // What it adds to the haze.
      air: {
        at: light.position,
        aim: light.target.position.clone().sub(light.position).normalize(),
        light: new T.Color(),
        cone: new T.Vector2(Math.cos(spread), Math.cos(spread * (1 - soft))),
      },
      seen: glow !== undefined,
    };
  });
  return {
    // The ones in view, to light the haze.
    air: lit.filter(({ seen }) => seen).map(({ air }) => air),
    // Turn them all up or down, from 0 to 1.
    dim(level: number) {
      for (const { light, halo, power, air } of lit) {
        light.intensity = power * level;
        halo.visible = level > 0;
        halo.material.color.copy(light.color).multiplyScalar(level);
        air.light.copy(light.color).multiplyScalar(light.intensity);
      }
    },
  };
}
