import type { Plant } from '../graphics/plants';
import { noise, random } from '../graphics/random';
import type { Habit, Tree } from '../graphics/trees';
import type { Venue } from '../graphics/venue';
import paint from './golf.glsl?raw';

// A placeholder hole. The fairway winds away from the tee toward -z.
const fairway = 13;
const center = (z: number) => 14 * Math.sin(z * 0.018);

function height(x: number, z: number) {
  return 14 * noise(x * 0.012 + 5, z * 0.012 + 9) + 3 * noise(x * 0.04, z * 0.04);
}

const rand = random('golf');
// A random spot in the rough, at least `clear` metres from the fairway.
function inRough(length: number, clear: number, depth: number) {
  const z = 30 - rand() * length,
    side = rand() < 0.5 ? -1 : 1;
  return { x: center(z) + side * (fairway + clear + rand() * depth), z };
}

const habits: Habit[] = ['round', 'vase', 'round', 'column'];
const trees = Array.from({ length: 60 }, (): Tree => ({
  ...inRough(210, 8, 28),
  radius: 2.6 + rand() * 1.8,
  habit: habits[Math.floor(rand() * habits.length)],
}));

const plants = Array.from({ length: 900 }, (): Plant => {
  const size = 0.8 + rand() * 0.6;
  return {
    ...inRough(130, 4, 20),
    kind: rand() < 0.7 ? 'bent' : 'sedge',
    yaw: rand() * 6.28,
    scale: [size, size, size],
  };
});

export const golf: Venue = {
  ground: { half: 400, step: 4 },
  height,
  grass: (x, z) => Math.min(1, Math.max(0, (Math.abs(x - center(z)) - fairway) / 2)),
  trees,
  plants,
  paint,
};
