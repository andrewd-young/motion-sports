import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spring } from './spring.ts';

void test('a spring settles without swinging past, the same at any frame rate', () => {
  const after = (frames: number) => {
    const s = spring(18);
    s.off = 10;
    for (let i = 0; i < frames; i++) {
      s.step(0.2 / frames);
      assert.ok(s.off > 0);
    }
    return s.off;
  };
  assert.ok(Math.abs(after(6) - after(48)) < 1e-9);
  assert.ok(after(12) < 1.5);
});
