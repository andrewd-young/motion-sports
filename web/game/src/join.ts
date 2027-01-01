import { encode } from 'uqr';
import { keep, kept } from './keep';

// Where the phone page's address is kept, so the next page shows the code at once.
const page = 'phone page';

// Draws the way in on everything marked .join: a code to scan, and for those who cannot,
// the address and the letters to type. Shows nothing to scan when the server does not know
// the phone page's address.
export function joinCode() {
  const boxes = document.querySelectorAll<HTMLElement>('.join');
  let link = kept(page),
    code = '';
  async function find() {
    const response = await fetch('/api/phone'),
      found = response.ok ? await response.text() : '';
    if (!found || found === link) return;
    keep(page, (link = found));
    draw();
  }
  function draw() {
    if (!code) return;
    const address = typeof link === 'string' ? link.replace(/\/$/, '') : '';
    for (const box of boxes) {
      const svg = box.querySelector('svg')!;
      svg.toggleAttribute('hidden', !address);
      if (address) {
        // What follows the # never reaches a server, so codes stay out of its records.
        const { data, size } = encode(`${address}/#${code}`, { border: 0 });
        const squares = data.flatMap((row, y) =>
          row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : [])),
        );
        svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
        svg.querySelector('path')!.setAttribute('d', squares.join(''));
      }
      box.querySelector('.address')!.textContent = address.replace(/^https?:\/\//, '');
      const letters = box.querySelector('.letters')!;
      letters.setAttribute('aria-label', `Game code ${[...code].join(' ')}`);
      letters.replaceChildren(
        ...[...code].map((letter) => {
          const element = document.createElement('span');
          element.textContent = letter;
          return element;
        }),
      );
    }
  }
  find().catch(console.error);
  return (open: string) => {
    if (open === code) return;
    code = open;
    draw();
  };
}
