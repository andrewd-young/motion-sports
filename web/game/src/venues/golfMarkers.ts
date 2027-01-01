import { badge } from 'shared/party';
import * as T from 'three';
import type { Lying } from './golfPlay';

// The players' numbers, over the balls of those who are not playing just now. They are part
// of the page rather than the scene, so that they stay sharp and can be read from far off.
export function golfMarkers(camera: T.Camera) {
  const box = document.querySelector<HTMLElement>('#markers')!,
    at = new T.Vector3();
  let marks: { at: Lying['at']; mark: HTMLElement }[] = [];
  return {
    set(lying: readonly Lying[]) {
      marks = lying.map(({ number, at }) => ({ at, mark: badge(number) }));
      box.replaceChildren(...marks.map(({ mark }) => mark));
    },
    // Call once per frame, after the camera has moved.
    frame(on: boolean, width: number, height: number) {
      if (box.hidden === on) box.hidden = !on;
      if (!on || !marks.length) return;
      camera.updateMatrixWorld();
      for (const {
        at: [x, y, z],
        mark,
      } of marks) {
        at.set(x, y, z).project(camera);
        const shown = at.z < 1 && Math.abs(at.x) < 1.1 && Math.abs(at.y) < 1.1;
        if (mark.hidden === shown) mark.hidden = !shown;
        if (shown)
          mark.style.translate = `${((at.x + 1) * width) / 2}px ${((1 - at.y) * height) / 2}px`;
      }
    },
  };
}
