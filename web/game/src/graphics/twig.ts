import * as T from 'three';
import { random } from './random';

// A single filtered lookup supplies blade brightness, two local slopes and
// coverage. Premultiply all three data channels before building mip levels.
export function twigTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const rand = random('summer branches');
  ctx.scale(4, 4);
  ctx.translate(128, 128);
  ctx.lineCap = 'round';

  function stem(length: number, width: number) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length, 0);
    ctx.strokeStyle = 'rgb(38 128 128)';
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function blade(angle: number) {
    ctx.save();
    ctx.rotate(angle);
    stem(2, 0.42);
    ctx.translate(1.8, 0);
    const length = 9 + rand() * 8;
    const width = length * (0.14 + 0.17 * rand());
    const roll = (rand() - 0.5) * 140,
      tilt = (rand() - 0.5) * 116;
    const value = 76 + rand() * 134;
    for (const side of [-1, 1]) {
      // A shallow fold along the midrib and a slightly unequal leaf base.
      const slope = roll + side * 31;
      const green = 128 + tilt * Math.cos(angle) - slope * Math.sin(angle);
      const blue = 128 - tilt * Math.sin(angle) - slope * Math.cos(angle);
      const pigment = (v: number) => `rgb(${v} ${green} ${blue})`;
      const w = width * side;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(
        length * (side > 0 ? 0.05 : 0.16),
        1.55 * w,
        length * 0.49,
        1.13 * w,
        length,
        0,
      );
      ctx.closePath();
      const gradient = ctx.createLinearGradient(0, 0, length, 0);
      gradient.addColorStop(0, pigment(value * 0.68));
      gradient.addColorStop(1, pigment(value * 1.15));
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.strokeStyle = pigment(value * 1.28);
      ctx.lineWidth = 0.18;
      for (let i = 1; i <= 4; i++) {
        const t = i * 0.15;
        ctx.beginPath();
        ctx.moveTo(t * length, 0);
        ctx.lineTo((t + 0.19) * length, w * (1 - t));
        ctx.stroke();
      }
    }
    ctx.strokeStyle = `rgb(236 ${128 + tilt * Math.cos(angle)} ${128 - tilt * Math.sin(angle)})`;
    ctx.lineWidth = 0.36;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length * 0.91, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Stagger the forks along each branch so no dark wheel of stems
  // converges at the centre when viewed against the sky.
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + rand() * 0.5;
    ctx.save();
    ctx.rotate(a);
    const reach = 44 + rand() * 15;
    stem(reach, 0.76);
    for (let fork = 0; fork < 4; fork++) {
      ctx.save();
      ctx.translate(reach * (0.13 + 0.29 * fork), 0);
      const bend = fork === 3 ? rand() * 0.56 - 0.28 : (fork % 2 ? 1 : -1) * (0.65 + rand() * 0.8);
      ctx.rotate(bend);
      const step = 3.25 + rand() * 1.1;
      stem(11 * step, 0.46);
      for (let j = 0; j < 12; j++) {
        const turn = (j % 2 ? 1 : -1) * (0.52 + rand() * 1.12);
        ctx.save();
        ctx.translate((j + (j === 11 ? 0 : rand() * 0.45)) * step, 0);
        ctx.rotate(-a - bend);
        blade(a + bend + turn);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.premultiplyAlpha = true;
  return tex;
}

// Start a texture in the same three channels. X runs along the branch from its base.
function branchCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(0, height / 2);
  ctx.lineCap = 'round';
  return {
    ctx,
    texture: () => {
      const tex = new T.CanvasTexture(canvas);
      tex.premultiplyAlpha = true;
      tex.anisotropy = 4;
      return tex;
    },
  };
}

// A flat conifer bough about 1.8 m long: twigs either side of a stem, each set with
// needles that point forward.
export function needleTexture() {
  const { ctx, texture } = branchCanvas(1024, 737);
  const rand = random('needles');
  function twig(x: number, y: number, angle: number, length: number, depth: number) {
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    ctx.strokeStyle = 'rgb(58 128 128)';
    ctx.lineWidth = depth ? 2.4 : 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx * length, y + dy * length);
    ctx.stroke();
    // New growth at the end of a twig is paler.
    const shade = 80 + rand() * 60;
    for (let s = depth ? 4 : 40; s < length; s += 2.9) {
      const t = s / length;
      for (const side of [-1, 1]) {
        const lean = angle + side * (0.72 + 0.42 * rand()) * (1 - 0.5 * t ** 3),
          reach = (12 + 8 * rand()) * (1 - 0.35 * t);
        const value = Math.min(255, shade * (0.7 + 0.75 * t) * (0.6 + 0.8 * rand()));
        ctx.strokeStyle = `rgb(${value} ${128 + (rand() - 0.5) * 60} ${128 + side * 26})`;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(x + dx * s, y + dy * s);
        ctx.lineTo(x + dx * s + Math.cos(lean) * reach, y + dy * s + Math.sin(lean) * reach);
        ctx.stroke();
      }
    }
    if (depth === 2) return;
    // Twigs are longest a third of the way out.
    const step = depth ? 38 : 33;
    for (let s = depth ? 34 : 30, i = 0; s < length - 20; s += step * (0.8 + 0.4 * rand()), i++) {
      const t = s / length,
        side = i % 2 ? 1 : -1;
      const reach = depth
        ? length * 0.34 * (1 - t)
        : 372 * Math.min(1, 0.45 + 1.9 * t) * (1 - t) ** 0.72 * (0.78 + 0.3 * rand());
      if (reach < 16) continue;
      twig(x + dx * s, y + dy * s, angle + side * (0.86 + 0.2 * rand()), reach, depth + 1);
    }
  }
  twig(2, 0, 0, 985, 0);
  return texture();
}

// A coconut frond: long leaflets either side of a rib, leaning further forward toward
// the tip.
export function frondTexture() {
  const { ctx, texture } = branchCanvas(1024, 266);
  const rand = random('frond');
  const pairs = 84;
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.5) / pairs,
      x = 60 + 925 * t;
    for (const side of [-1, 1]) {
      const lean = side * (1.2 - 0.75 * t + (rand() - 0.5) * 0.16),
        reach = 128 * Math.min(1, 0.5 + 2.6 * t) * (1 - t ** 3.2) * (0.86 + 0.2 * rand()) + 12;
      const dx = Math.cos(lean),
        dy = Math.sin(lean),
        width = 6.6 + 1.8 * rand();
      const value = 105 + 90 * rand();
      // A leaflet folds along its middle, so its halves face different ways.
      for (const half of [-1, 1]) {
        const gradient = ctx.createLinearGradient(x, 0, x + dx * reach, dy * reach);
        const paint = (v: number) =>
          `rgb(${Math.min(255, v)} ${128 + half * 34 * dy} ${128 - half * 34 * dx})`;
        gradient.addColorStop(0, paint(value * 0.7));
        gradient.addColorStop(1, paint(value * 1.2));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.quadraticCurveTo(
          x + dx * reach * 0.4 - dy * width * half,
          dy * reach * 0.4 + dx * width * half,
          x + dx * reach,
          dy * reach,
        );
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.strokeStyle = 'rgb(225 128 128)';
  for (let x = 0; x < 1000; x += 20) {
    ctx.lineWidth = 9 - 7.5 * (x / 1000);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 20, 0);
    ctx.stroke();
  }
  return texture();
}
