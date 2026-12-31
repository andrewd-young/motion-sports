import { readdirSync } from 'node:fs';
import type { GolfHole } from '../golfHole';

// Every hole in this folder, for tests, so that a new one is never left out.
const others = ['every.ts', 'index.ts', 'holes.test.ts'];
export const everyHole = () =>
  Promise.all(
    readdirSync(import.meta.dirname)
      .filter((file) => !others.includes(file))
      .map(async (file) => ((await import(`./${file}`)) as { default: GolfHole }).default),
  );
