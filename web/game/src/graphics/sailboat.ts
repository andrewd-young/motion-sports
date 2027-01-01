import { silhouette, type Corner } from './silhouette';

const rail = 0xb08056,
  trim = 0x44382f,
  ivory = 0xf5e6c5;

// A moored sailboat about 8 metres long, its bow toward +x and the water at its origin.
export function sailboat() {
  const { beam, panel, mesh } = silhouette();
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
  return mesh();
}
