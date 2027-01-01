import type { GolfHole } from './golfHole';
import { mix, smooth, type Point } from './shapes.ts';

// A detailed picture of a hole from above, for choosing one. The map in play, from
// golfMap.ts, is plainer, to be read at a glance and be small enough to send to the phone.

type Color = readonly [red: number, green: number, blue: number];
const color = (hex: number): Color => [hex >> 16, (hex >> 8) & 255, hex & 255];
const ink = color(0x14264a),
  white = color(0xffffff),
  rough = color(0x5f8f4c),
  fairway = color(0x93c866),
  putting = color(0xd2f29a),
  sand = color(0xefdba4),
  grain = color(0xa98a45),
  snowy = color(0xf3f6fa),
  foam = color(0xe8f4fa),
  shallow = color(0x3d8cc4),
  middling = color(0x347fb8),
  deep = color(0x2c72aa),
  rocks = {
    cliff: color(0xa08f7c),
    limestone: color(0xc9bda3),
    sandstone: color(0xc9a27c),
    lava: color(0x84797a),
  };
// Pixels between places measured. Those between are blended.
const step = 4;
// Metres to show around the short grass.
const margin = 24;

// Where a picture this size looks: the metres at its top left, and pixels to a metre.
export function frameHole({ tee, pin, venue }: GolfHole, width: number, height: number) {
  const { left, right, far, near } = venue.area,
    xs = [tee[0], pin[0]],
    zs = [tee[1], pin[1]];
  for (let x = left; x <= right; x += 4)
    for (let z = far; z <= near; z += 4) {
      const [mown, green] = venue.surfaces(x, z);
      if (Math.min(mown, green) > 0) continue;
      xs.push(x);
      zs.push(z);
    }
  const middle = (all: number[]) => (Math.min(...all) + Math.max(...all)) / 2,
    across = (all: number[]) => Math.max(...all) - Math.min(...all) + 2 * margin,
    scale = Math.min(width / across(xs), height / across(zs));
  return { x: middle(xs) - width / scale / 2, z: middle(zs) - height / scale / 2, scale };
}
export type Frame = ReturnType<typeof frameHole>;

// The ground and water as red, green, blue and alpha for each pixel.
export function paintGround(hole: GolfHole, frame: Frame, width: number, height: number) {
  const { venue, shore } = hole,
    { rock, snow = Infinity } = venue,
    { scale } = frame;
  const columns = Math.ceil(width / step) + 1,
    rows = Math.ceil(height / step) + 1;
  const field = () => new Float32Array(columns * rows);
  const [mown, green, sandy, inside, wet, depth, stone, tall] = Array.from({ length: 8 }, field);
  for (let r = 0, k = 0; r < rows; r++)
    for (let c = 0; c < columns; c++, k++) {
      const x = frame.x + (c * step) / scale,
        z = frame.z + (r * step) / scale,
        y = venue.height(x, z);
      [mown[k], green[k], sandy[k], inside[k]] = venue.surfaces(x, z);
      tall[k] = y;
      wet[k] = Math.min(shore(x, z), 1000);
      depth[k] = Math.max(-1, (venue.waterline?.(x, z) ?? -Infinity) - y);
      stone[k] = rock ? Math.min(rock.edge(x, z), 1000) : 1000;
    }
  // Metres between height lines, for about a dozen of them.
  const relief = tall.reduce((a, b) => Math.max(a, b)) - tall.reduce((a, b) => Math.min(a, b)),
    gap = [2, 3, 5, 10, 20].find((metres) => relief / metres < 14) ?? 40;

  const pixels = new Uint8ClampedArray(width * height * 4);
  let red = 0,
    lime = 0,
    blue = 0;
  function lay([r, g, b]: Color, share: number) {
    if (share <= 0) return;
    red = mix(red, r, share);
    lime = mix(lime, g, share);
    blue = mix(blue, b, share);
  }
  // How much of a pixel lies inside an edge this many metres away, or on a line along it.
  const cover = (metres: number) => Math.min(1, Math.max(0, 0.5 - metres * scale));
  const line = (metres: number, wide: number) => cover(Math.abs(metres) - wide / 2 / scale);

  for (let py = 0, at = 0; py < height; py++)
    for (let px = 0; px < width; px++, at += 4) {
      const u = (px + 0.5) / step,
        v = (py + 0.5) / step,
        c = Math.floor(u),
        r = Math.floor(v),
        k = r * columns + c,
        tu = u - c,
        tv = v - r;
      const read = (from: Float32Array) =>
        mix(mix(from[k], from[k + 1], tu), mix(from[k + columns], from[k + columns + 1], tu), tv);
      // Rise per metre to the right and down the page.
      const slope = (from: Float32Array) => {
        const [a, b, d, e] = [from[k], from[k + 1], from[k + columns], from[k + columns + 1]];
        return [(mix(b - a, e - d, tv) * scale) / step, (mix(d - a, e - b, tu) * scale) / step];
      };
      const y = read(tall),
        [east, south] = slope(tall),
        steep = Math.hypot(east, south);
      const toGreen = read(green),
        toSand = read(sandy),
        // Only exact at the edge, so allow for how fast it changes.
        toWater = read(wet) / Math.max(0.02, Math.hypot(...slope(wet)));

      [red, lime, blue] = rough;
      if (rock) lay(rocks[rock.scan], cover(read(stone)));
      lay(snowy, cover((snow - y) * 2) * (1 - smooth(1, 1.6, steep)));
      lay(fairway, cover(Math.min(read(mown), toGreen - 1.2)));
      lay(sand, cover(toSand));
      // Two grains to each square of 9 pixels.
      const spot = (x: number, y: number) => Math.hypot((px % 9) - x, (py % 9) - y) < 1.2;
      if (toSand * scale < -2 && (spot(2, 2) || spot(6, 6))) lay(grain, 0.6);
      // Lit from the top left.
      const lit = 0.55 * (east + south);
      lay(lit > 0 ? white : ink, Math.min(lit > 0 ? 0.26 : 0.42, Math.abs(lit)));
      const nearest = Math.round(y / gap),
        major = nearest % 5 === 0;
      if (steep > 0.01)
        lay(ink, line((y - nearest * gap) / steep, major ? 2 : 1.2) * (major ? 0.32 : 0.22));

      const water = cover(toWater),
        down = read(depth);
      if (water) {
        lay(shallow, water);
        lay(middling, water * smooth(1.6, 1.9, down));
        lay(deep, water * smooth(3.6, 3.9, down));
        // Falling water. A bed can be as steep, but lies deeper.
        lay(white, water * smooth(0.6, 1, steep) * smooth(2, 1.6, down) * 0.6);
      }
      lay(foam, line(toWater, 3) * smooth(1, 0.6, down));
      lay(putting, cover(toGreen) * (1 - cover(toSand)));
      lay(ink, line(toGreen, 2.4));

      const past = -read(inside);
      if (past > 0) {
        lay(ink, 0.24 * cover(-past));
        if ((px + py) % 18 < 2) lay(white, 0.16);
      }
      lay(ink, 0.35 * line(past, 7));
      lay(white, line(past, 3.4));
      pixels[at] = red;
      pixels[at + 1] = lime;
      pixels[at + 2] = blue;
      pixels[at + 3] = 255;
    }
  return pixels;
}

// Trees in the woods are dark, and those in play stand out.
function paintTrees(to: OffscreenCanvasRenderingContext2D, { venue }: GolfHole, frame: Frame) {
  const { scale } = frame;
  const place = ([x, z]: Point) => [(x - frame.x) * scale, (z - frame.z) * scale] as const;
  const dot = (x: number, y: number, r: number, fill: string) => {
    to.fillStyle = fill;
    to.beginPath();
    to.arc(x, y, r, 0, 7);
    to.fill();
  };
  const sorted = venue.trees.map((tree) => ({
    tree,
    inPlay: venue.surfaces(tree.x, tree.z)[3] > 0,
  }));
  for (const { tree, inPlay } of sorted.sort((a, b) => +a.inPlay - +b.inPlay)) {
    const [x, y] = place([tree.x, tree.z]),
      r = Math.max(inPlay ? 5.5 : 4, 0.9 * tree.radius * scale);
    dot(x + 0.4 * r, y + 0.5 * r, r, 'rgb(20 38 74 / 30%)');
    if (inPlay) dot(x, y, r + 1.6, '#eaf7d8');
    dot(x, y, r, inPlay ? '#1f7a3d' : '#2f5a34');
    dot(x - 0.25 * r, y - 0.25 * r, 0.45 * r, inPlay ? '#5fae6c' : '#4f8350');
  }
}

// The whole picture, as an address for an image.
export async function holePicture(hole: GolfHole, frame: Frame, width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height),
    context = canvas.getContext('2d')!;
  context.putImageData(new ImageData(paintGround(hole, frame, width, height), width, height), 0, 0);
  paintTrees(context, hole, frame);
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
  return new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => {
      done(reader.result as string);
    };
    reader.onerror = () => {
      fail(reader.error!);
    };
    reader.readAsDataURL(blob);
  });
}
