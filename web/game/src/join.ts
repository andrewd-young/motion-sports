import { encode } from 'uqr';
import { keep, take } from './keep';

// Where the page's address is kept, so the next hole shows the code at once.
const kept = 'phone page';

// A code that opens the phone page. Returns how to show or hide it. Shows nothing when
// the server does not know the page's address.
export function joinCode(box: HTMLElement) {
  let wanted = false,
    drawn = false;
  async function find() {
    const response = await fetch('/api/phone'),
      link = response.ok ? await response.text() : '';
    if (!link) return;
    keep(kept, link);
    draw(link);
  }
  function draw(link: string) {
    const page = new URL(link, location.href);
    const sport = new URLSearchParams(location.search).get('sport');
    if (sport) page.searchParams.set('sport', sport);
    const { data, size } = encode(page.href, { border: 0 });
    const squares = data.flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : [])),
    );
    const svg = box.querySelector('svg')!;
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.querySelector('path')!.setAttribute('d', squares.join(''));
    drawn = true;
    box.hidden = !wanted;
  }
  const last = take(kept);
  if (typeof last === 'string') {
    box.classList.add('carried');
    draw(last);
  }
  find().catch(console.error);
  return (on: boolean) => {
    wanted = on;
    box.hidden = !wanted || !drawn;
  };
}
