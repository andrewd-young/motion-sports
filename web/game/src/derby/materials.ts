import * as T from 'three';
import { random } from '../graphics/random';

// Draw a texture once. Each covers its surface from 0 to 1, in pixels of the given size.
function drawn(wide: number, tall: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = tall;
  draw(canvas.getContext('2d')!);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = T.RepeatWrapping;
  return texture;
}
// Stains that run down from above, and a scatter of specks.
function weather(
  context: CanvasRenderingContext2D,
  rand: () => number,
  wide: number,
  tall: number,
  amount: number,
) {
  for (let i = 0; i < 90 * amount; i++) {
    const x = rand() * wide,
      y = rand() * tall * 0.5,
      long = tall * (0.15 + 0.5 * rand());
    const fade = context.createLinearGradient(0, y, 0, y + long);
    fade.addColorStop(0, `rgb(52 44 34 / ${0.16 * rand()})`);
    fade.addColorStop(1, 'rgb(52 44 34 / 0)');
    context.fillStyle = fade;
    context.fillRect(x, y, 2 + 9 * rand(), long);
  }
  for (let i = 0; i < 1400 * amount; i++) {
    context.fillStyle = rand() < 0.5 ? 'rgb(30 24 18 / 9%)' : 'rgb(255 255 255 / 12%)';
    context.fillRect(rand() * wide, rand() * tall, 1 + 3 * rand(), 1 + 3 * rand());
  }
}

// Upright boards in pale gray, to be colored by the material they go on like a stain.
export function boards(count: number) {
  const wide = 1024,
    tall = 768,
    rand = random('boards');
  return drawn(wide, tall, (context) => {
    const board = wide / count;
    for (let i = 0; i < count; i++) {
      const shade = 176 + 62 * rand();
      context.fillStyle = `rgb(${shade} ${shade * 0.985} ${shade * 0.96})`;
      context.fillRect(i * board, 0, board, tall);
      // Grain wanders a little as it runs up the board.
      for (let k = 0; k < 15; k++) {
        const x = i * board + board * rand();
        context.strokeStyle = `rgb(40 30 22 / ${0.05 + 0.13 * rand()})`;
        context.lineWidth = 0.6 + 1.6 * rand();
        context.beginPath();
        context.moveTo(x, 0);
        context.bezierCurveTo(
          x + 8 * (rand() - 0.5),
          tall / 3,
          x + 8 * (rand() - 0.5),
          (2 * tall) / 3,
          x + 6 * (rand() - 0.5),
          tall,
        );
        context.stroke();
      }
      context.fillStyle = 'rgb(20 15 10 / 72%)';
      context.fillRect(i * board, 0, 3.5, tall);
      context.fillStyle = 'rgb(255 255 255 / 22%)';
      context.fillRect(i * board + 3.5, 0, 2, tall);
      for (const y of [0.14, 0.86]) {
        context.fillStyle = 'rgb(35 28 22 / 65%)';
        context.beginPath();
        context.arc((i + 0.5) * board, y * tall, 3.2, 0, 7);
        context.fill();
      }
    }
    weather(context, rand, wide, tall, 1);
    // Mud splashed up from the track.
    const mud = context.createLinearGradient(0, tall * 0.8, 0, tall);
    mud.addColorStop(0, 'rgb(120 72 40 / 0)');
    mud.addColorStop(1, 'rgb(120 72 40 / 45%)');
    context.fillStyle = mud;
    context.fillRect(0, tall * 0.8, wide, tall * 0.2);
  });
}

// Painted masonry in bands, chipped and streaked by the sea air.
export function paintedStone(bands: readonly string[]) {
  const wide = 1024,
    tall = 1024,
    rand = random('lighthouse');
  return drawn(wide, tall, (context) => {
    bands.forEach((color, i) => {
      context.fillStyle = color;
      context.fillRect(0, (i * tall) / bands.length, wide, tall / bands.length + 1);
    });
    // Courses of stone show through the paint.
    const courses = 44;
    for (let j = 0; j < courses; j++) {
      const y = (j * tall) / courses;
      context.fillStyle = 'rgb(50 40 34 / 15%)';
      context.fillRect(0, y, wide, 1.6);
      for (let i = 0; i < 26; i++) {
        const x = ((i + (j % 2) / 2) * wide) / 26;
        context.fillRect(x, y, 1.6, tall / courses);
        context.fillStyle = `rgb(${rand() < 0.5 ? '40 32 26' : '255 250 240'} / ${0.09 * rand()})`;
        context.fillRect(x, y, wide / 26, tall / courses);
        context.fillStyle = 'rgb(50 40 34 / 15%)';
      }
    }
    weather(context, rand, wide, tall, 2.2);
  });
}

// Zinc-dipped steel: a patchwork of dull crystals, streaked where rain has run.
export function galvanized() {
  const size = 512,
    rand = random('galvanized');
  return drawn(size, size, (context) => {
    context.fillStyle = '#a9afb0';
    context.fillRect(0, 0, size, size);
    for (let i = 0; i < 2600; i++) {
      const x = rand() * size,
        y = rand() * size,
        r = 6 + 16 * rand();
      context.fillStyle = `rgb(${rand() < 0.5 ? '96 106 112' : '214 219 218'} / ${0.22 * rand()})`;
      context.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = 1.257 * (k + 0.7 * rand());
        context.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
      }
      context.fill();
    }
    weather(context, rand, size, size, 1.3);
  });
}

// The glass of a floodlight: a hot middle in a ridged reflector, and a dim rim.
export function lens() {
  const size = 128,
    half = size / 2;
  return drawn(size, size, (context) => {
    const shine = context.createRadialGradient(half, half, 0, half, half, half);
    shine.addColorStop(0, '#ffffff');
    shine.addColorStop(0.3, '#fffdf6');
    shine.addColorStop(0.75, '#dfdccf');
    shine.addColorStop(1, '#8f8d84');
    context.fillStyle = shine;
    context.fillRect(0, 0, size, size);
    context.strokeStyle = 'rgb(60 62 60 / 28%)';
    context.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      context.beginPath();
      context.moveTo(half + 0.32 * half * Math.cos(a), half + 0.32 * half * Math.sin(a));
      context.lineTo(half + half * Math.cos(a), half + half * Math.sin(a));
      context.stroke();
    }
    context.beginPath();
    context.arc(half, half, 0.32 * half, 0, 7);
    context.stroke();
  });
}

// Ash for a bat, from the knob at the bottom to the tip. Grain runs its length and meets
// itself around the back. Bands are where paint goes, as shares of the length.
export function ash(bands: readonly (readonly [from: number, to: number, color: string])[]) {
  const wide = 512,
    tall = 2048,
    rand = random('ash');
  return drawn(wide, tall, (context) => {
    context.fillStyle = '#c4803c';
    context.fillRect(0, 0, wide, tall);
    // Broad light and dark growth, then fine pores.
    for (const [count, width, dark] of [
      [26, 30, 0.3],
      [60, 7, 0.55],
      [420, 2, 0.5],
    ]) {
      for (let i = 0; i < count; i++) {
        const x = rand() * wide,
          from = count > 100 ? rand() * tall : -20,
          to = count > 100 ? from + 60 + 340 * rand() : tall + 20,
          bend = 34 * (rand() - 0.5),
          tone = rand() < 0.72 ? '84 40 12' : '246 196 128';
        context.strokeStyle = `rgb(${tone} / ${dark * (0.35 + 0.65 * rand())})`;
        context.lineWidth = width * (0.4 + 0.8 * rand());
        for (const around of [-wide, 0, wide]) {
          context.beginPath();
          context.moveTo(x + around, from);
          context.bezierCurveTo(
            x + around + bend,
            from + (to - from) / 3,
            x + around - bend,
            from + (2 * (to - from)) / 3,
            x + around,
            to,
          );
          context.stroke();
        }
      }
    }
    // The maker's mark, burned in on both sides of the barrel.
    context.fillStyle = context.strokeStyle = 'rgb(62 28 10 / 82%)';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const x of [0.25, 0.75]) {
      context.save();
      context.translate(x * wide, 0.33 * tall);
      context.rotate(-Math.PI / 2);
      // The barrel is as wide around as it is, but the texture is not.
      context.scale(1, 0.95);
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(0, 0, 190, 62, 0, 0, 7);
      context.stroke();
      context.font = '700 46px Georgia, serif';
      context.fillText('BREAKWATER', 0, -8, 320);
      context.font = '700 24px Georgia, serif';
      context.fillText('ASH', 0, 32);
      context.restore();
    }
    for (const [from, to, color] of bands) {
      context.fillStyle = color;
      context.fillRect(0, (1 - to) * tall, wide, (to - from) * tall);
    }
  });
}

// Tape wound around a handle, overlapping as it climbs.
export function tape() {
  const size = 128;
  const texture = drawn(size, size, (context) => {
    context.fillStyle = '#1d3a5c';
    context.fillRect(0, 0, size, size);
    // One turn of tape climbs as far as it is wide, so the edges meet.
    for (let y = 0; y < size; y++) {
      const edge = y / size;
      context.fillStyle = `rgb(${edge > 0.9 ? '120 150 185' : '5 14 26'} / ${edge > 0.9 ? 0.3 : 0.5 * (1 - edge)})`;
      for (const up of [0, size]) {
        context.beginPath();
        context.moveTo(0, y + up);
        context.lineTo(size, y + up - size);
        context.lineTo(size, y + up - size + 1.5);
        context.lineTo(0, y + up + 1.5);
        context.fill();
      }
    }
  });
  texture.wrapT = T.RepeatWrapping;
  return texture;
}
