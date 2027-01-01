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
