import * as T from 'three';
import { beforeLit, groveShade, sunVisibility } from './crown';
import type { Daylight } from './daylight';
import { mist, type Foot } from './mist';
import { random } from './random';
import type { Stream, Venue } from './venue';
import { windField } from './wind';
import streamShader from './shaders/stream.glsl?raw';

// Metres under each bank and between rows.
const margin = 1,
  spacing = 1.2;

// Tileable noise: a slope in red and green, a lace of bubbles in blue and clouds in alpha.
function flowNoise() {
  const size = 256,
    data = new Uint8Array(size * size * 4),
    eddies = windField(size, 311),
    rand = random('stream');
  const cells = 20,
    dots = Array.from({ length: cells * cells }, () => [rand(), rand()]);
  const lattices = [8, 16, 32, 64].map((n) => ({ n, at: Array.from({ length: n * n }, rand) }));
  const { lerp, clamp } = T.MathUtils,
    ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x * cells) / size,
        v = (y * cells) / size;
      // Bubbles crowd together, leaving walls of foam between them.
      let first = 9,
        second = 9;
      for (let j = Math.floor(v) - 1; j <= v + 1; j++)
        for (let i = Math.floor(u) - 1; i <= u + 1; i++) {
          const [a, b] = dots[((j + cells) % cells) * cells + ((i + cells) % cells)];
          const d = Math.hypot(i + a - u, j + b - v);
          if (d < first) [first, second] = [d, first];
          else if (d < second) second = d;
        }
      let cloud = 0,
        weight = 0.53;
      for (const { n, at } of lattices) {
        const p = (x * n) / size,
          q = (y * n) / size,
          i = Math.floor(p),
          j = Math.floor(q);
        const value = (a: number, b: number) => at[(b % n) * n + (a % n)],
          row = (b: number) => lerp(value(i, b), value(i + 1, b), ease(p - i));
        cloud += weight * lerp(row(j), row(j + 1), ease(q - j));
        weight /= 2;
      }
      const k = y * size + x;
      // The eddies are the slope turned a quarter.
      data[4 * k] = 255 - eddies[2 * k + 1];
      data[4 * k + 1] = eddies[2 * k];
      data[4 * k + 2] = 255 * Math.min(1, 0.55 * cloud + 0.75 * Math.exp(-5 * (second - first)));
      data[4 * k + 3] = 255 * clamp(0.5 + 1.9 * (cloud - 0.5), 0, 1);
    }
  const texture = new T.DataTexture(data, size, size, T.RGBAFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

type Course = Stream['course'][number];
// Whether each end of a stream is in other water, which it melts into.
type Ends = [first: boolean, last: boolean];

interface Row {
  at: T.Vector3;
  width: number;
  // Unit vectors: level across the stream, and down it.
  across: T.Vector3;
  along: T.Vector3;
  // Metres from the source, seconds the water takes to get here, and metres per second.
  far: number;
  travel: number;
  speed: number;
  // From 0 to 1, how white the water is and how steeply it falls.
  churn: number;
  steep: number;
}

// Rows of points down a stream, close enough to turn and fall smoothly, and how fast the
// water runs at each: gravity against drag.
function rowsOf({ course }: Stream, melts: Ends) {
  const rows: Row[] = [];
  // Its bed is round at an end that is not in other water, so fill that too.
  const past = ([x, y, z, width]: Course, [bx, , bz]: Course): Course => {
    const reach = (width / 2 + margin) / Math.hypot(x - bx, z - bz);
    return [x + reach * (x - bx), y, z + reach * (z - bz), width];
  };
  course = [
    ...(melts[0] ? [] : [past(course[0], course[1])]),
    ...course,
    ...(melts[1] ? [] : [past(course[course.length - 1], course[course.length - 2])]),
  ];
  course.slice(1).forEach(([x, y, z, width], i) => {
    const [ax, ay, az, aw] = course[i],
      from = new T.Vector3(ax, ay, az),
      to = new T.Vector3(x, y, z),
      n = Math.ceil(from.distanceTo(to) / spacing);
    for (let k = i ? 1 : 0; k <= n; k++)
      rows.push({
        at: from.clone().lerp(to, k / n),
        width: T.MathUtils.lerp(aw, width, k / n),
        across: new T.Vector3(),
        along: new T.Vector3(),
        far: 0,
        travel: 0,
        speed: 1.2,
        churn: 0,
        steep: 0,
      });
  });
  const near = (i: number) => rows[T.MathUtils.clamp(i, 0, rows.length - 1)].at,
    ahead = new T.Vector3();
  rows.forEach((row, i) => {
    // Turn over a few metres, so the sides do not cross in a bend.
    const reach = T.MathUtils.clamp(Math.round(row.width / 3 / spacing), 1, 12);
    ahead.subVectors(near(i + reach), near(i - reach));
    row.across.set(-ahead.z, 0, ahead.x).normalize();
    row.along.subVectors(near(i + 1), near(i - 1)).normalize();
    row.steep = T.MathUtils.smoothstep(-row.along.y, 0.45, 0.85);
    if (!i) return;
    const before = rows[i - 1],
      step = row.at.distanceTo(before.at),
      usual = (1.2 * T.MathUtils.clamp(10 / row.width, 0.3, 1.3)) ** 2;
    const energy = before.speed ** 2 + 13 * (before.at.y - row.at.y);
    row.speed = Math.sqrt(
      Math.max(0.1, usual + (energy - usual) * Math.exp(-(row.steep > 0.3 ? 0.14 : 0.24) * step)),
    );
    row.far = before.far + step;
    row.travel = before.travel + step / row.speed;
    // Fast water breaks up at once, and its foam lasts a while after it slows down.
    row.churn = Math.max(
      0.95 * T.MathUtils.smoothstep(row.speed, 1.9, 6.5),
      before.churn * Math.exp(-0.09 * step),
    );
  });
  return rows;
}

// Where falling water lands: the first row of the pool below each drop.
function feetOf(rows: Row[]) {
  const feet: Foot[] = [];
  let top = 0;
  rows.forEach(({ at, width, steep, along }, i) => {
    if (steep < 0.5) return;
    if (!(rows[i - 1]?.steep >= 0.5)) top = at.y;
    if (!(rows[i + 1]?.steep >= 0.5) && top - at.y > 2) {
      const pool = rows[i + 1] ?? rows[i];
      feet.push({
        at: pool.at,
        width,
        drop: top - pool.at.y,
        out: along.clone().setY(0).normalize(),
      });
    }
  });
  return feet;
}

function surfaceOf(rows: Row[], melts: Ends, feet: Foot[], height: Venue['height']) {
  const strips = rows.some((row) => row.steep > 0) ? 18 : 12;
  const position: number[] = [],
    fall: number[] = [],
    flow: number[] = [],
    bed: number[] = [],
    across: number[] = [],
    index: number[] = [],
    brink: number[] = [];
  const length = rows[rows.length - 1].far,
    out = new T.Vector3(),
    p = new T.Vector3();
  let lip = 0,
    span = 0;
  rows.forEach((row, i) => {
    if (!row.steep || !i) {
      lip = row.at.y;
      span = row.width / 2;
    }
    const drop = Math.max(0, lip - row.at.y);
    const arc = Math.min(1, drop / 10);
    const half = row.width / 2 + margin;
    out.crossVectors(row.across, row.along);
    const ends = T.MathUtils.smoothstep(
      Math.min(melts[0] ? row.far : 9, melts[1] ? length - row.far : 9),
      0,
      7,
    );
    for (let k = 0; k <= strips; k++) {
      const side = (2 * k) / strips - 1;
      p.copy(row.at).addScaledVector(row.across, side * half);
      const depth = p.y - height(p.x, p.z);
      // Carry the same folds over the rounded crest as the sheet fans out.
      const x = side * span + rows[0].at.x;
      const ridge = 0.2 * Math.sin(2.3 * x) + 0.11 * Math.sin(3.1 * x);
      p.addScaledVector(
        out,
        (0.47 + 3.2 * arc * (1 - arc) + ridge) * row.steep * (1 - side * side),
      );
      position.push(...p);
      // Water boils where a fall comes down on it, from this stream or another.
      const boil = feet.reduce((most, foot) => {
        // The spray spreads across the plunge pool and fades downstream.
        const dx = p.x - foot.at.x,
          dz = p.z - foot.at.z;
        const along = (dx * foot.out.x + dz * foot.out.z) / (2 + 0.32 * foot.drop);
        const side = (dx * foot.out.z - dz * foot.out.x) / (0.56 * foot.width);
        const rise = (p.y - foot.at.y) / 3;
        return Math.max(most, Math.exp(-0.78 * (side * side + along * along + rise * rise)));
      }, 0);
      fall.push(x, drop, boil);
      flow.push(side * half, row.travel, row.speed, row.churn);
      bed.push(depth, row.steep, ends, side);
      across.push(...row.across);
      if (i && k) {
        const b = i * (strips + 1) + k,
          a = b - strips - 1;
        index.push(a - 1, a, b - 1, a, b, b - 1);
        // Only the dense core can hide the sky. Depth at the wispy
        // edges would draw a hard outline over the rock behind them.
        if (row.steep > 0 && drop < 4 && Math.abs(side - 1 / strips) < 0.68)
          brink.push(...index.slice(-6));
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('fall', new T.Float32BufferAttribute(fall, 3));
  geometry.setAttribute('flow', new T.Float32BufferAttribute(flow, 4));
  geometry.setAttribute('bed', new T.Float32BufferAttribute(bed, 4));
  geometry.setAttribute('across', new T.Float32BufferAttribute(across, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const lipped = new T.BufferGeometry();
  lipped.setAttribute('position', geometry.getAttribute('position'));
  lipped.setIndex(brink);
  return { surface: geometry, lips: lipped };
}

// Lay running water along each stream, with mist where it falls. It is one sheet, and the
// ground shows through it as its bed. Returns an update to run once per frame, a way to
// make rings, and a way to picture what it reflects once the scenery is lit.
export function runStreams(scene: T.Scene, venue: Venue, light: Daylight) {
  const { streams = [], height, water } = venue;
  if (!streams.length) return undefined;
  // One still picture from the middle of the longest does for all of them, because
  // ripples blur it.
  const picture = new T.WebGLCubeRenderTarget(256, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const uniforms = {
    streamNoise: { value: flowNoise() },
    surroundings: { value: picture.texture },
    toSun: { value: light.dir },
    streamTime: { value: 0 },
    streamHit: { value: new T.Vector4(0, 0, 99, 0) },
  };
  const material = new T.MeshLambertMaterial({
    transparent: true,
    // Leave the fraction of background still visible in alpha for ambient occlusion.
    blending: T.CustomBlending,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
    // Shade in corners is worked out from depth, and would outline its frayed sides.
    depthWrite: false,
    // Where two waters meet, the one drawn later wins cleanly.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      `attribute vec4 flow,bed; attribute vec3 across,fall;
      uniform sampler2D streamNoise; uniform float streamTime;
      varying vec4 streamFlow,streamBed; varying vec3 streamFall;
      varying vec3 streamWorld,streamNormal,streamAcross;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        streamFall=fall; streamFlow=flow; streamBed=bed; streamNormal=normal; streamAcross=across;
        // White water heaps up, and falls in clots.
        float heap=textureLod(streamNoise,vec2(flow.x,(flow.y-streamTime)*1.4)/5.3,2.).a-.4;
        transformed+=normal*heap*max(flow.w,fall.z)*.45*(1.-bed.w*bed.w)*bed.z;
        streamWorld=transformed;`,
      );
    shader.fragmentShader =
      streamShader +
      shader.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor=streamColor();')
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight+=mirrored+glinting*streamSun;\n#include <opaque_fragment>',
        );
    sunVisibility(shader, light.crowns.texture, T.ShaderChunk.lights_fragment_begin);
    groveShade(shader, light.grove);
    const sun = 'directLight.color*=cloudSun(receiver);';
    shader.fragmentShader = shader.fragmentShader.replace(
      sun,
      `${sun}\nstreamSun=directLight.color; openSun=directionalLight.color*cloudSun(receiver);`,
    );
    // Spray scatters light all through itself, so no branch or leaf prints its shape on it.
    shader.fragmentShader = beforeLit(
      shader.fragmentShader,
      'streamSun=directLight.color',
      `float spray=max(smoothstep(.2,.7,streamBed.y),smoothstep(.15,.5,streamFall.z));
      directLight.color=mix(directLight.color,openSun,spray);`,
    );
  };
  // Counted as transparent, so that it is drawn after the water it stands for.
  const depthOnly = new T.MeshBasicMaterial({
    colorWrite: false,
    transparent: true,
    side: T.DoubleSide,
  });
  // Whether other water covers a point at the same height.
  const covered = ([x, y, z]: Course, mine: Stream) =>
    (!!water && Math.abs(y - water.level) < 0.3 && height(x, z) < water.level) ||
    streams.some(
      (stream) =>
        stream !== mine &&
        stream.course.some(
          ([a, b, c, width]) => Math.abs(b - y) < 0.3 && Math.hypot(a - x, c - z) < width / 2,
        ),
    );
  const melts = streams.map((stream): Ends => {
    const { course } = stream;
    return [covered(course[0], stream), covered(course[course.length - 1], stream)];
  });
  const courses = streams.map((stream, i) => rowsOf(stream, melts[i])),
    feet = courses.flatMap(feetOf),
    sheets = new T.Group();
  scene.add(sheets);
  courses.forEach((rows, i) => {
    const { surface, lips } = surfaceOf(rows, melts[i], feet, height);
    const mesh = new T.Mesh(surface, material);
    mesh.receiveShadow = true;
    // After still water, and each stream over the ones before it.
    mesh.renderOrder = -0.9 + 0.01 * i;
    sheets.add(mesh);
    // Haze goes by depth, and would be as thick as on what lies behind a fall's lip.
    const solid = new T.Mesh(lips, depthOnly);
    solid.renderOrder = -0.8;
    if (lips.index!.count) sheets.add(solid);
  });
  const haze = mist(scene, feet, uniforms.streamNoise, light);
  const longest = courses.reduce((a, b) => (b[b.length - 1].far > a[a.length - 1].far ? b : a)),
    middle = longest[longest.length >> 1].at;
  return {
    update(seconds: number) {
      uniforms.streamTime.value += seconds;
      uniforms.streamHit.value.z += seconds;
      haze?.(seconds);
    },
    ripple(x: number, z: number, size: number) {
      uniforms.streamHit.value.set(x, z, 0, 0.5 * size);
    },
    reflect(renderer: T.WebGLRenderer) {
      const camera = new T.CubeCamera(0.5, 1300, picture);
      camera.position.copy(middle).setY(middle.y + 1.5);
      // The water cannot be drawn into the picture it reflects.
      sheets.visible = false;
      camera.update(renderer, scene);
      sheets.visible = true;
    },
  };
}
