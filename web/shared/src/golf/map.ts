import { colorOf } from '../party.ts';
import { fullBackswing, sizeNames, sizes, type HoleMap, type ShotState } from './messages.ts';

// Draws the hole from above, for the game page and the phone page alike. The viewBox is
// in metres with x right and z down, so a page can turn a tap into a place.

export type MapBox = HoleMap['box'];
type Point = readonly [x: number, z: number];

const ground = '#54793F',
  tree = '#3F6233',
  fills = {
    fairway: '#74A055',
    green: '#97BE6C',
    sand: '#D8C8A2',
    cliff: '#8D877B',
    limestone: '#C2B8A0',
    sandstone: '#A5795A',
    lava: '#4C4749',
    snow: '#E9EEF2',
    water: '#69A7C2',
  };

function draw(parent: Element, name: string, attributes: Record<string, string | number>) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, `${value}`);
  parent.append(element);
  return element;
}

// An arc centred on the ball, crossing the line of play this many metres out.
export function ringAt(ball: Point, target: Point, distance: number) {
  const heading = Math.atan2(target[1] - ball[1], target[0] - ball[0]);
  // About 20 m to either side, less up close.
  const half = Math.min(0.5, 20 / Math.max(distance, 1));
  const end = (angle: number) =>
    `${(ball[0] + distance * Math.cos(angle)).toFixed(1)} ${(ball[1] + distance * Math.sin(angle)).toFixed(1)}`;
  return `M${end(heading - half)}A${distance} ${distance} 0 0 1 ${end(heading + half)}`;
}

// With swings, it marks how far each size of swing goes, and fills the way there as the
// club goes back, to match the marks on the dial.
export function golfMap(svg: SVGSVGElement, swings = false) {
  svg.style.background = ground;
  const scenery = draw(svg, 'g', {}),
    marks = draw(svg, 'g', { stroke: '#fff', 'stroke-linejoin': 'round' });
  // Marks are drawn in pixels of a page-wide map, then scaled to stay readable.
  const zone = draw(marks, 'circle', {
    r: 13,
    fill: 'none',
    'stroke-width': 3.5,
    'stroke-dasharray': '8 5.6',
    visibility: 'hidden',
  });
  const pin = draw(marks, 'g', { visibility: 'hidden' });
  draw(pin, 'path', { d: 'M0 0V-40', 'stroke-width': 4, 'stroke-linecap': 'round' });
  draw(pin, 'path', { d: 'M0 -42l30 12l-30 12z', 'stroke-width': 3.5, fill: '#D9342B' });
  const others = draw(marks, 'g', {});
  // Where a ball that cost a penalty was lost. Under the ball, which may be dropped close by.
  const lost = draw(marks, 'g', { visibility: 'hidden' });
  draw(lost, 'circle', { r: 13, fill: '#D9342B', 'stroke-width': 3.5 });
  draw(lost, 'path', { d: 'M-5 -5L5 5M5 -5L-5 5', 'stroke-width': 4, 'stroke-linecap': 'round' });
  const aim = draw(marks, 'g', { visibility: 'hidden' });
  const line = draw(aim, 'path', { fill: 'none' });
  const fill = draw(aim, 'path', { stroke: '#1B6FD0', visibility: 'hidden' });
  const lines = (swings ? sizes : []).map((size) => {
    const group = draw(aim, 'g', {}),
      arc = draw(group, 'path', { fill: 'none', 'stroke-linecap': 'round' }),
      name = draw(group, 'text', {
        y: 11,
        'font-size': 33,
        'stroke-width': 7,
        'paint-order': 'stroke',
        fill: '#fff',
        stroke: ground,
      });
    name.textContent = sizeNames[size];
    return { size, group, arc, name };
  });
  const dot = (r: number, fill: string) => {
    const at = draw(aim, 'g', {});
    draw(at, 'circle', { r, fill, 'stroke-width': 3.5 });
    return at;
  };
  const ball = dot(5, '#fff'),
    practice = dot(7.5, '#1B6FD0'),
    target = dot(11, '#FFD24A');

  let whole: MapBox | undefined,
    chosen: MapBox | undefined,
    pinAt: Point = [0, 0],
    zoneAt: Point | undefined,
    current: ShotState | undefined,
    lying: readonly { number: number; at: readonly [number, number, number] }[] = [],
    // Metres to one pixel of a mark.
    scale = 1,
    // Degrees the club is back.
    back = 0;

  function place(mark: Element, [x, z]: Point, scale: number) {
    mark.setAttribute('transform', `translate(${x} ${z}) scale(${scale})`);
  }
  function arrange() {
    const matrix = svg.getScreenCTM();
    if (!matrix || !svg.clientWidth) return;
    // Small maps get smaller marks, but not in proportion.
    scale = Math.min(1, svg.clientWidth / 390) ** 0.75 / Math.hypot(matrix.a, matrix.b);
    place(pin, pinAt, scale);
    if (zoneAt) place(zone, zoneAt, scale);
    lying.forEach(({ at: [x, , z] }, i) => {
      place(others.children[i]!, [x, z], scale);
    });
    const penalty = current?.last?.penalty;
    lost.setAttribute('visibility', penalty ? 'inherit' : 'hidden');
    if (penalty) place(lost, penalty.at, scale);
    if (!current) return;
    const { ball: from, target: to, practice: tried } = current;
    line.setAttribute('d', `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`);
    line.setAttribute('stroke-width', `${4.5 * scale}`);
    place(ball, from, scale);
    place(target, to, scale);
    if (swings) markSwings(current);
    practice.setAttribute('visibility', tried ? 'inherit' : 'hidden');
    if (tried) {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1,
        t = tried.distance / length;
      place(practice, [from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1])], scale);
    }
  }
  // Lines across the way, each as far as its size of swing goes.
  function markSwings({ ball, target, distances, phase }: ShotState) {
    for (const { size, group, arc, name } of lines) {
      const distance = distances[sizes.indexOf(size)];
      group.toggleAttribute('hidden', !distance || phase !== 'ready');
      if (!distance) continue;
      arc.setAttribute('d', ringAt(ball, target, distance));
      arc.setAttribute('stroke-width', `${3.5 * scale}`);
      const { x, y } = (arc as SVGPathElement).getPointAtLength(0);
      place(name, [x, y], scale);
      // Outside its end of the line, whichever way the shot faces.
      const outside =
        x <
        ball[0] +
          (distance * (target[0] - ball[0])) / Math.hypot(target[0] - ball[0], target[1] - ball[1]);
      name.setAttribute('x', outside ? '-10' : '10');
      name.setAttribute('text-anchor', outside ? 'end' : 'start');
    }
    fillBack();
  }
  // How far the ball would go for a backswing this long, at the usual speed for it.
  function reach(distances: readonly number[]) {
    const step = Math.min(sizes.length, (sizes.length * back) / fullBackswing),
      i = Math.min(sizes.length - 1, Math.floor(step)),
      before = distances[i - 1] ?? 0;
    return before + (step - i) * (distances[i]! - before);
  }
  // Fill the way as the club goes back, then as far as a practice went.
  function fillBack() {
    if (!current) return;
    const { ball, target, distances, phase, mode, practice } = current,
      distance =
        phase !== 'ready' || !distances.length
          ? 0
          : back > 1
            ? reach(distances)
            : mode === 'practice'
              ? (practice?.distance ?? 0)
              : 0;
    fill.setAttribute('visibility', distance ? 'inherit' : 'hidden');
    if (!distance) return;
    const t = distance / (Math.hypot(target[0] - ball[0], target[1] - ball[1]) || 1);
    fill.setAttribute(
      'd',
      `M${ball[0]} ${ball[1]}L${ball[0] + t * (target[0] - ball[0])} ${ball[1] + t * (target[1] - ball[1])}`,
    );
    fill.setAttribute('stroke-width', `${9 * scale}`);
  }
  function frame() {
    const box = chosen ?? whole;
    if (!box) return;
    const { left, right, far, near } = box;
    svg.setAttribute('viewBox', `${left} ${far} ${right - left} ${near - far}`);
    arrange();
  }
  new ResizeObserver(arrange).observe(svg);

  return {
    hole({ box, pin: at, drop, areas, course, trees }: HoleMap) {
      scenery.replaceChildren();
      // Outlines of a kind share a path, so one inside another cuts a hole in it.
      const paths = new Map<keyof typeof fills, string>();
      for (const { kind, outline } of areas)
        paths.set(kind, `${paths.get(kind) ?? ''}M${outline.join(' ')}Z`);
      for (const [kind, d] of paths)
        draw(scenery, 'path', { d, fill: fills[kind], 'fill-rule': 'evenodd' });
      let crowns = '';
      for (let i = 0; i < trees.length; i += 3) {
        const [x, z, r] = trees.slice(i, i + 3);
        crowns += `M${x! - r!} ${z}a${r} ${r} 0 1 0 ${2 * r!} 0a${r} ${r} 0 1 0 ${-2 * r!} 0`;
      }
      // Beside the swings, trees only hint at where the woods are.
      draw(scenery, 'path', { d: crowns, fill: tree, opacity: swings ? 0.3 : 1 });
      // Darken everything out of bounds, and mark the edge. The square reaches past any page,
      // so it is left out of the dashes.
      const edge = course.map((each) => `M${each.join(' ')}Z`).join('');
      draw(scenery, 'path', {
        d: `M-9999 -9999H9999V9999H-9999Z${edge}`,
        'fill-rule': 'evenodd',
        fill: '#16241A',
        'fill-opacity': 0.4,
      });
      draw(scenery, 'path', {
        d: edge,
        fill: 'none',
        stroke: '#fff',
        'stroke-width': 1.5,
        'stroke-dasharray': '4 3',
        'vector-effect': 'non-scaling-stroke',
      });
      whole = box;
      pinAt = at;
      pin.setAttribute('visibility', 'inherit');
      zoneAt = drop;
      zone.setAttribute('visibility', drop ? 'inherit' : 'hidden');
      frame();
    },
    // The other players' balls.
    others: (balls: typeof lying) => {
      lying = balls;
      others.replaceChildren();
      for (const { number } of balls)
        draw(others, 'circle', { r: 10, fill: colorOf(number)[0], 'stroke-width': 3.5 });
      arrange();
    },
    shot(state: ShotState | undefined) {
      current = state;
      aim.setAttribute('visibility', state ? 'inherit' : 'hidden');
      arrange();
    },
    // How far back the club is, in degrees. Call as often as every frame.
    back(degrees: number) {
      const next = Math.round(Math.min(fullBackswing, Math.max(0, degrees)));
      if (next === back) return;
      back = next;
      fillBack();
    },
    // Show part of the hole, or all of it.
    view(box?: MapBox) {
      chosen = box;
      frame();
    },
  };
}
