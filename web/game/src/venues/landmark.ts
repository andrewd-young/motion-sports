import * as T from 'three';
import type { Plan } from './golfHole';

// Small silhouettes for scale, placed by the course designer outside the playing lanes.
// Bake all the timbers, glazing and sailcloth into a single static mesh per hole.
export function addLandmark(
  scene: T.Scene,
  { kind, at: [x, z], yaw }: NonNullable<Plan['landmark']>,
  height: Plan['land'],
  waterLevel = 0,
) {
  const positions: number[] = [],
    colors: number[] = [];
  const unit = new T.BoxGeometry().toNonIndexed().getAttribute('position');
  const p = new T.Vector3(),
    tint = new T.Color();
  const cedar = 0x75472f,
    rail = 0xb08056,
    trim = 0x44382f,
    ivory = 0xf5e6c5;
  function vertex(a: number, b: number, c: number) {
    positions.push(a, b, c);
    colors.push(tint.r, tint.g, tint.b);
  }
  function beam(
    color: number,
    a: number,
    b: number,
    c: number,
    w: number,
    h: number,
    d: number,
    roll = 0,
  ) {
    tint.setHex(color);
    const cos = Math.cos(roll),
      sin = Math.sin(roll);
    for (let i = 0; i < unit.count; i++) {
      p.fromBufferAttribute(unit, i);
      vertex(a + w * p.x * cos - h * p.y * sin, b + w * p.x * sin + h * p.y * cos, c + d * p.z);
    }
  }
  let y = height(x, z);
  if (kind === 'sailboat') {
    y = waterLevel;
    type Corner = [number, number, number];
    function panel(color: number, a: Corner, b: Corner, c: Corner, d: Corner) {
      tint.setHex(color);
      for (const v of [a, b, c, a, c, d]) vertex(...v);
    }
    // Cross sections run from transom to bow. A light gunwale separates
    // the sheer of the dark hull from the deck in the long view.
    const stations = [
      [-3.8, 0.83, 0.65],
      [-2, 1.22, 0.59],
      [0.55, 1.28, 0.61],
      [2.4, 0.85, 0.74],
      [4.15, 0.035, 0.96],
    ];
    for (let i = 1; i < stations.length; i++) {
      const [a, w, h] = stations[i - 1],
        [b, v, g] = stations[i];
      panel(rail, [a, h, -w], [b, g, -v], [b, g, v], [a, h, w]);
      for (const side of [-1, 1]) {
        const l = w * side,
          r = v * side;
        panel(
          0x173650,
          [a, h - 0.14, l],
          [b, g - 0.14, r],
          [b - 0.38, -0.36, r * 0.68],
          [a - 0.38, -0.36, l * 0.68],
        );
        panel(ivory, [a, h, l], [b, g, r], [b, g - 0.14, r], [a, h - 0.14, l]);
      }
    }
    panel(
      0x173650,
      [-3.8, 0.65, -0.83],
      [-3.8, 0.65, 0.83],
      [-4.18, -0.36, 0.56],
      [-4.18, -0.36, -0.56],
    );
    beam(ivory, -0.38, 0.84, 0, 3.28, 0.55, 1.78);
    beam(0x263c4c, -0.45, 1.19, 0, 2.69, 0.35, 1.61);
    beam(ivory, -0.45, 1.42, 0, 2.94, 0.13, 1.78);
    for (const a of [-1.2, -0.29, 0.63]) beam(ivory, a, 1.2, 0, 0.1, 0.41, 1.65);
    beam(trim, 0.45, 5.4, 0, 0.095, 9.6, 0.095);
    beam(rail, -1.46, 1.77, 0, 3.92, 0.095, 0.095);
    // Bow the canvas between mast and clew. A coloured band stays
    // legible after the small fittings have disappeared.
    for (const jib of [false, true]) {
      function cloth(u: number, t: number): Corner {
        const foot = jib ? 1.54 - 0.37 * u : 1.85 + 0.06 * u;
        const span = (1 - t) * (jib ? 3.22 : -3.82);
        return [
          (jib ? 0.57 : 0.37) + span * u,
          foot * (1 - t) + (jib ? 9.24 : 9.93) * t,
          (1 - t) * (0.12 * u + 0.57 * Math.sin(u * Math.PI)),
        ];
      }
      const cuts = [0, 0.62, 0.72, 0.75, 1];
      for (let k = 1; k < cuts.length; k++) {
        const a = cuts[k - 1],
          b = cuts[k];
        const tone = k === 2 ? 0xce682f : k === 3 ? 0x344e62 : jib ? 0xf1dbb0 : 0xfffaed;
        for (let i = 0; i < 6; i++) {
          const u = i / 6,
            v = (i + 1) / 6;
          panel(tone, cloth(u, a), cloth(v, a), cloth(v, b), cloth(u, b));
        }
      }
    }
  } else {
    const high = kind === 'lookout',
      floor = high ? 4.3 : 0.65;
    beam(cedar, 0, floor, 0, 8.4, 0.36, 6.4);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const a = 3.65 * side,
          c = 2.7 * end;
        const ground =
          height(
            x + a * Math.cos(yaw) + c * Math.sin(yaw),
            z - a * Math.sin(yaw) + c * Math.cos(yaw),
          ) -
          y -
          0.45;
        const top = floor + (high ? 1.28 : 3.15);
        beam(cedar, a, (top + ground) / 2, c, 0.31, top - ground, 0.31);
      }
      if (high) {
        beam(rail, 0, floor + 1.21, side * 2.7, 7.6, 0.15, 0.15);
        beam(rail, side * 3.65, floor + 1.21, 0, 0.15, 0.15, 5.5);
        beam(trim, 0, floor / 2, side * 2.7, 8.4, 0.21, 0.21, side * 0.5);
      }
    }
    if (kind === 'pergola') {
      for (const side of [-1, 1]) beam(cedar, 0, 3.8, 2.7 * side, 8.9, 0.3, 0.23);
      for (let i = -9; i <= 9; i++) beam(rail, i * 0.46, 4, 0, 0.29, 0.23, 7.3);
      beam(ivory, 0, 3.66, 0, 7, 0.08, 5);
    } else if (kind === 'chalet') {
      beam(cedar, 0, 1.67, 0, 7.45, 4.3, 5.4);
      beam(trim, 2.25, 4.65, -1, 0.8, 3, 0.85);
      for (const side of [-1, 1]) {
        beam(0x873e2e, 2.17 * side, 4.68, 0, 5.04, 0.28, 7, -side * 0.43);
        tint.setHex(rail);
        vertex(-3.72, 3.8, 2.68 * side);
        vertex(3.72, 3.8, 2.68 * side);
        vertex(0, 5.62, 2.68 * side);
        for (let i = -2; i <= 2; i++) beam(0x324554, i * 1.35, 2.48, 2.72 * side, 1.1, 1.45, 0.12);
        beam(rail, 0, 1.68, 2.82 * side, 7, 0.16, 0.28);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
