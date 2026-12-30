import * as T from 'three';
import { random } from '../graphics/random';
import { cup as radius, cupDepth, type Ground } from './golfFlight';
import type { Point } from './shapes';

// Metres of turf and soil showing above the liner.
const turf = 0.025;
const sides = 64;
// Height of the green around the hole, from its centre.
type Rise = (x: number, z: number) => number;

// Whether the flagstick is in the hole, and shades it.
export const flagIn = { value: true };

// The shadow map is far too coarse for a hole this small, so work out where sun
// and sky reach. This works for anything that may be in the hole, and changes nothing
// outside it.
function shadeInCup<M extends T.Material>(material: M, centre: T.Vector3) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.flagIn = flagIn;
    const vary = 'varying vec3 cupAt;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Metres from the hole's centre at ground level.
        cupAt=(modelMatrix*vec4(position,1.)).xyz-vec3(${centre
          .toArray()
          .map((n) => n.toFixed(4))
          .join()});`,
      );
    shader.fragmentShader =
      vary +
      'uniform bool flagIn;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float deep=max(0.,-cupAt.y);
        if(deep>0.&&length(cupAt.xz)<${radius + 0.002}){
          vec3 toSun=directionalLights[0].direction*mat3(viewMatrix);
          // Where the ray to the sun leaves the ground, and how near it passes the pole.
          vec2 exit=cupAt.xz+toSun.xz*deep/max(.05,toSun.y);
          float open=1.-smoothstep(${radius - 0.004},${radius + 0.002},length(exit));
          vec2 across=normalize(vec2(-toSun.z,toSun.x));
          if(flagIn&&length(cupAt.xz)>.02&&dot(cupAt.xz,toSun.xz)<0.)
            open*=smoothstep(.011,.017,abs(dot(cupAt.xz,across)));
          reflectedLight.directDiffuse*=open;
          reflectedLight.directSpecular*=open;
          float sky=1./(1.+pow(deep/${radius},2.)*.9);
          reflectedLight.indirectDiffuse*=sky;
          reflectedLight.indirectSpecular*=sky;
          totalEmissiveRadiance*=sky;
        }`,
      );
  };
  return material;
}

// The cut side of the green: grass, then pale thatch, then dark soil with roots.
function cutTexture() {
  const w = 2048,
    h = 160,
    rand = random('cup');
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d')!;
  const layers = context.createLinearGradient(0, 0, 0, h);
  layers.addColorStop(0, '#7f9f42');
  layers.addColorStop(0.24, '#8a9350');
  layers.addColorStop(0.36, '#b39a68');
  layers.addColorStop(0.52, '#80633f');
  layers.addColorStop(1, '#5f4730');
  context.fillStyle = layers;
  context.fillRect(0, 0, w, h);
  // Crumbs of soil and sand.
  for (let i = 0; i < 9000; i++) {
    const size = 1 + 3 * rand() ** 2;
    const light = 20 + 45 * rand();
    context.fillStyle = `hsl(32 28% ${light}% / 0.4)`;
    context.fillRect(rand() * w, h * (0.36 + 0.64 * rand()), size, size);
  }
  // Stems and roots, thinning out with depth.
  context.lineCap = 'round';
  for (let i = 0; i < 5200; i++) {
    const x = rand() * w,
      top = h * 0.75 * rand() ** 2.2,
      long = 10 + 26 * rand(),
      green = top < 0.2 * h;
    context.strokeStyle = green
      ? `hsl(${78 + 18 * rand()} 48% ${32 + 26 * rand()}% / 0.8)`
      : `hsl(${36 + 10 * rand()} 32% ${32 + 30 * rand()}% / 0.55)`;
    context.lineWidth = green ? 2 + 2.5 * rand() : 0.8 + 1.2 * rand();
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x + (rand() - 0.5) * 12, top + long);
    context.stroke();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// An open tube seen from inside, following the slope of the green.
function tube(rise: Rise, r: number, top: number, bottom: number) {
  const geometry = new T.CylinderGeometry(r, r, top - bottom, sides, 1, true).translate(
    0,
    (top + bottom) / 2,
    0,
  );
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++)
    position.setY(i, position.getY(i) + rise(position.getX(i), position.getZ(i)));
  // Face the middle, both in winding and for light.
  const { normal } = geometry.attributes;
  for (let i = 0; i < normal.count; i++)
    normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  const index = geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  return geometry;
}

// Mown blades standing around the edge. A few lean over it, so the turf reads as
// thick and the cut is never a perfect circle.
function fringe(rise: Rise) {
  const rand = random('cup fringe');
  const positions: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 2600; i++) {
    const angle = rand() * 2 * Math.PI,
      // Thickest at the edge, fading into the painted green.
      out = rand() ** 2,
      r = radius - 0.0006 + 0.03 * out,
      tall = (0.004 + 0.004 * rand()) * (1 - 0.75 * out),
      half = 0.0004 + 0.0004 * rand();
    const x = r * Math.cos(angle),
      z = r * Math.sin(angle),
      y = rise(x, z) - 0.0005,
      turn = rand() * Math.PI,
      sideX = half * Math.cos(turn),
      sideZ = half * Math.sin(turn);
    const inward = 0.0025 * (1 - out) * rand(),
      leanX = -inward * Math.cos(angle) + 0.003 * (rand() - 0.5),
      leanZ = -inward * Math.sin(angle) + 0.003 * (rand() - 0.5);
    positions.push(x - sideX, y, z - sideZ, x + sideX, y, z + sideZ);
    positions.push(x + leanX, y + tall, z + leanZ);
    const shade = 0.75 + 0.5 * rand(),
      dry = 0.04 * rand() ** 3,
      // Shaded between its neighbours, but not where it stands alone.
      root = 0.65 + 0.4 * out;
    for (const light of [root, root, 1.2])
      colors.push((0.15 + dry) * shade * light, 0.27 * shade * light, 0.045 * shade * light);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  // Lit like the ground they stand on, whichever way they face.
  geometry.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      positions.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal=normalize(vNormal);',
    );
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

export type Cup = ReturnType<typeof golfCup>;
// The hole: a cut through the turf with a white liner set below it. The green's
// paint in golf.glsl leaves the opening clear. Shade anything that goes into it.
export function golfCup(height: Ground['height'], [x, z]: Point) {
  const centre = new T.Vector3(x, height(x, z), z);
  const rise: Rise = (dx, dz) => height(x + dx, z + dz) - centre.y;
  const shade = <M extends T.Material>(material: M) => shadeInCup(material, centre);
  const plastic = shade(new T.MeshStandardMaterial({ color: 0xe9e8e2, roughness: 0.45 }));
  const soil = shade(new T.MeshLambertMaterial({ map: cutTexture() }));
  const inner = radius - 0.002;
  const object = new T.Group().add(
    new T.Mesh(tube(rise, radius, 0, -turf - 0.004), soil),
    new T.Mesh(tube(rise, inner, -turf, -cupDepth), plastic),
    // The liner's top edge, and its floor.
    new T.Mesh(
      new T.RingGeometry(inner, radius, sides).rotateX(-Math.PI / 2).translate(0, -turf, 0),
      plastic,
    ),
    new T.Mesh(
      new T.CircleGeometry(radius, sides).rotateX(-Math.PI / 2).translate(0, -cupDepth, 0),
      plastic,
    ),
    fringe(rise),
  );
  return { object, shade };
}
