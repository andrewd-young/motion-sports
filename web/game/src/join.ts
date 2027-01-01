import { encode } from 'uqr';

// Shows a code that opens the phone page, until told to stop. Shows nothing when the
// server does not know the page's address.
export function joinCode(box: HTMLElement) {
  async function draw() {
    const response = await fetch('/api/phone'),
      link = response.ok ? await response.text() : '';
    if (!link) return;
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
    box.hidden = false;
  }
  draw().catch(console.error);
  return () => {
    box.remove();
  };
}
