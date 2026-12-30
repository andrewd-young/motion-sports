import { fullBackswing, sizeNames, sizes, type Practice, type Size } from './messages.ts';

const colors = { track: '#D3DEE8', fill: '#1B6FD0', ink: '#16324F', quiet: '#4F657A' };
const radius = 84;

export function svgElement<Name extends keyof SVGElementTagNameMap>(
  name: Name,
  attributes: Record<string, string | number>,
) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, `${value}`);
  return element;
}

// A point this many degrees back from the ball, which is straight down.
function at(degrees: number, r: number) {
  const angle = (degrees * Math.PI) / 180;
  return { x: -r * Math.sin(angle), y: r * Math.cos(angle) };
}

// How far back the club is, against how far back to take it.
export function golfDial(svg: SVGSVGElement) {
  svg.setAttribute('viewBox', '-124 -122 188 222');
  const end = at(fullBackswing, radius);
  const arc = {
    d: `M0 ${radius}A${radius} ${radius} 0 1 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
    // Measure along the line in degrees.
    pathLength: fullBackswing,
    fill: 'none',
    'stroke-width': 9,
    'stroke-linecap': 'round',
  };
  const fill = svgElement('path', { ...arc, stroke: colors.fill, visibility: 'hidden' }),
    club = svgElement('g', {});
  club.append(
    svgElement('path', {
      d: 'M0 20V62',
      stroke: '#8C9EAE',
      'stroke-width': 4,
      'stroke-linecap': 'round',
    }),
    svgElement('path', {
      d: 'M0 0V24',
      stroke: colors.ink,
      'stroke-width': 7,
      'stroke-linecap': 'round',
    }),
    svgElement('path', {
      d: 'M2 56L2 70Q-10 73 -17 68Q-18 63 -13 62Z',
      fill: '#8C9EAE',
      stroke: '#8C9EAE',
      'stroke-width': 2,
      'stroke-linejoin': 'round',
    }),
  );
  svg.append(svgElement('path', { ...arc, stroke: colors.track }), fill, club);
  const marks = sizes.map((size) => {
    const degrees = size * fullBackswing,
      dot = at(degrees, radius),
      label = at(degrees, 108);
    const circle = svgElement('circle', { cx: dot.x, cy: dot.y }),
      text = svgElement('text', { x: label.x, y: label.y + 6, 'text-anchor': 'middle' });
    text.textContent = sizeNames[size];
    svg.append(circle, text);
    return { size, degrees, circle, text };
  });

  let wanted: Size | undefined,
    shown = NaN;
  function paint() {
    for (const { size, degrees, circle } of marks) {
      if (size === wanted) continue;
      circle.setAttribute('fill', shown >= degrees ? '#fff' : '#7F92A3');
    }
  }
  return {
    target(size: Size) {
      if (size === wanted) return;
      wanted = size;
      svg.setAttribute('aria-label', `Take the club back to ${sizeNames[size]}`);
      for (const { size: other, circle, text } of marks) {
        const chosen = other === size;
        circle.setAttribute('r', chosen ? '9' : '3');
        circle.setAttribute('stroke', chosen ? colors.ink : 'none');
        circle.setAttribute('stroke-width', '3');
        if (chosen) circle.setAttribute('fill', '#FFD24A');
        text.setAttribute('font-size', chosen ? '23' : '18');
        text.setAttribute('fill', chosen ? colors.ink : colors.quiet);
      }
      paint();
    },
    // Runs every frame. Turning through the ball counts as not being back at all.
    back(degrees: number) {
      const next = Math.round(2 * Math.min(270, Math.max(0, degrees))) / 2;
      if (next === shown) return;
      shown = next;
      club.setAttribute('transform', `rotate(${next})`);
      fill.setAttribute('visibility', next < 1 ? 'hidden' : 'visible');
      fill.setAttribute('stroke-dasharray', `${Math.min(next, fullBackswing)} 999`);
      paint();
    },
  };
}

// A swing within this share of the speed it needed was well paced.
const near = 0.08;
export function pace({ speed, needed }: Practice) {
  const off = speed / needed.speed - 1;
  return off < -near ? 'slow' : off > near ? 'fast' : 'good';
}

// The speed of a swing against the band around what it needed.
export function speedBar(svg: SVGSVGElement) {
  const left = 5,
    length = 186,
    middle = left + 0.62 * length,
    half = 17;
  svg.setAttribute('viewBox', '0 0 196 26');
  const dot = svgElement('circle', {
    cy: 13,
    r: 7.5,
    fill: colors.fill,
    stroke: '#fff',
    'stroke-width': 2.5,
  });
  const line = { 'stroke-linecap': 'round', fill: 'none' };
  svg.append(
    svgElement('path', {
      ...line,
      d: `M${left} 13H${left + length}`,
      stroke: colors.track,
      'stroke-width': 8,
    }),
    svgElement('path', {
      ...line,
      d: `M${middle - half} 13H${middle + half}`,
      stroke: '#FFD24A',
      'stroke-width': 14,
    }),
    dot,
  );
  return (practice: Practice) => {
    const { speed, needed } = practice,
      x = middle + (half / near) * (speed / needed.speed - 1),
      word = pace(practice);
    dot.setAttribute('cx', Math.min(188, Math.max(8, x)).toFixed(1));
    svg.setAttribute('aria-label', word === 'good' ? 'Good speed' : `Too ${word}`);
  };
}
