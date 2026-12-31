import { svgElement } from 'shared/golf/dial';
import { golfMap, ringAt } from 'shared/golf/map';
import { sizeNames, sizes, type HoleMap, type ShotState } from 'shared/golf/messages';
import { about, distance as measure } from 'shared/golf/words';
import type { Choice } from './golf';

type Point = readonly [x: number, z: number];

// The hole from above, to drag the shot around on.
export function aimMap(aim: (place: Point) => void) {
  const svg = document.querySelector<SVGSVGElement>('#map')!,
    labels = document.querySelector<HTMLElement>('#map-labels')!,
    [top, sheet] = document.querySelectorAll<HTMLElement>('#aim-map > .row, #aim-map > .sheet');
  const map = golfMap(svg),
    over = svgElement('g', { stroke: '#fff', fill: 'none', 'stroke-linecap': 'round' });
  const rings = sizes.map((size) => {
    const path = svgElement('path', { 'stroke-opacity': 0.8 }),
      label = document.createElement('span');
    over.append(path);
    labels.append(label);
    return { size, path, label };
  });
  const halo = svgElement('circle', { fill: '#fff', 'fill-opacity': 0.25 }),
    tried = document.createElement('span');
  over.append(halo);
  // Over the scenery, but under the ball and target.
  svg.insertBefore(over, svg.lastElementChild);
  labels.append(tried);

  let shot: ShotState | undefined,
    before: Choice = {},
    // Where the player wants the ball to finish, until the game is asked.
    place: Point | undefined,
    framed = false;

  // Fit the ball, the pin and every ring between the buttons and the sheet.
  function frame({ ball, target, distances }: ShotState, pin: Point) {
    const { clientWidth: width, clientHeight: height } = svg;
    if (!width) return;
    const length = Math.hypot(target[0] - ball[0], target[1] - ball[1]) || 1,
      reach = (distances.at(-1) ?? length) / length;
    const far: Point = [
      ball[0] + reach * (target[0] - ball[0]),
      ball[1] + reach * (target[1] - ball[1]),
    ];
    const xs = [ball[0], pin[0], far[0]],
      zs = [ball[1], pin[1], far[1]];
    const left = Math.min(...xs),
      right = Math.max(...xs),
      up = Math.min(...zs),
      down = Math.max(...zs);
    const above = top!.offsetTop + top!.offsetHeight + 44,
      below = height - sheet!.offsetTop + 24,
      beside = 70;
    // Pixels to a metre, no closer than a green needs.
    const scale = Math.min(
      16,
      (width - 2 * beside) / Math.max(1, right - left),
      (height - above - below) / Math.max(1, down - up),
    );
    const x = (left + right) / 2,
      free = (above + height - below) / 2,
      z = (up + down) / 2 - (free - height / 2) / scale;
    map.view({
      left: x - width / 2 / scale,
      right: x + width / 2 / scale,
      far: z - height / 2 / scale,
      near: z + height / 2 / scale,
    });
    framed = true;
  }

  function put(label: HTMLElement, text: string, x: number, y: number) {
    const shown = y > top!.offsetTop + top!.offsetHeight + 12 && y < sheet!.offsetTop - 12;
    label.hidden = !shown;
    label.textContent = text;
    label.style.transform = `translate(${x}px, ${y}px)`;
    return shown;
  }

  function draw(now: ShotState) {
    shot = now;
    if (!framed) frame(now, pinAt);
    map.shot(now);
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const scale = matrix.a,
      screen = ([x, z]: Point) => [matrix.a * x + matrix.e, matrix.d * z + matrix.f] as const;
    let last = Infinity;
    // Leave the old rings up until a new club's distances come.
    const known = now.putting || now.distances.length;
    rings.forEach(({ size, path, label }, i) => {
      if (!known) return;
      const distance = now.distances[i];
      path.toggleAttribute('hidden', !distance);
      label.hidden = !distance;
      if (!distance) return;
      path.setAttribute('d', ringAt(now.ball, now.target, distance));
      path.setAttribute('stroke-width', `${3.1 / scale}`);
      path.setAttribute('stroke-dasharray', `${1.5 / scale} ${10 / scale}`);
      const { x, y } = path.getPointAtLength(0),
        [startX, startY] = screen([x, y]);
      // Beside the left end of its ring, and clear of the one before.
      const row = Math.min(startY, last - 24);
      const end = path.getPointAtLength(path.getTotalLength()),
        [endX] = screen([end.x, end.y]);
      const beside =
        startX > 104 ? 24 : Math.min(svg.clientWidth - 124, Math.max(startX, endX) + 10);
      if (put(label, `${sizeNames[size]}  ${about(distance)}`, beside, row)) last = row;
    });
    halo.setAttribute('cx', `${now.target[0]}`);
    halo.setAttribute('cy', `${now.target[1]}`);
    halo.setAttribute('r', `${27 / scale}`);
    halo.setAttribute('stroke-width', `${3.1 / scale}`);
    tried.hidden = !now.practice;
    if (now.practice) {
      const share = now.practice.distance / (now.meant || 1),
        [x, y] = screen([
          now.ball[0] + share * (now.target[0] - now.ball[0]),
          now.ball[1] + share * (now.target[1] - now.ball[1]),
        ]);
      put(tried, `Practice ${measure(now.practice.distance, now.putting)}`, x + 20, y + 4);
    }
  }

  function ask() {
    if (place) aim(place);
    place = undefined;
  }
  function touch({ clientX, clientY }: PointerEvent) {
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    // A finger moves more often than the game can answer.
    if (!place) requestAnimationFrame(ask);
    place = [x, y];
  }
  svg.addEventListener('pointerdown', (event) => {
    svg.setPointerCapture(event.pointerId);
    touch(event);
  });
  svg.addEventListener('pointermove', (event) => {
    if (svg.hasPointerCapture(event.pointerId)) touch(event);
  });
  let pinAt: Point = [0, 0];
  window.addEventListener('resize', () => {
    framed = false;
    if (shot && svg.clientWidth) draw(shot);
  });

  return {
    hole(hole: HoleMap) {
      pinAt = hole.pin;
      map.hole(hole);
    },
    open({ putting, club, goal, turn }: ShotState) {
      before = putting ? { turn } : { club, goal, turn };
      framed = false;
    },
    // The aim when the map opened, for changing one's mind.
    before: () => before,
    draw,
  };
}
