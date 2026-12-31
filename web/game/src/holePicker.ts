import { holeNames } from './venues/holes';

// Jump between holes while developing: pick one from the list, or press [ and ].
export function holePicker() {
  const picker = document.createElement('select');
  picker.id = 'holes';
  picker.className = 'pill';
  picker.ariaLabel = 'Hole';
  holeNames.forEach((name, i) => {
    // The practice hole comes first, so the rest number themselves.
    const title = name.replaceAll('-', ' ');
    picker.add(new Option(i ? `${i} ${title}` : title, name));
  });
  const asked = new URLSearchParams(location.search).get('hole') ?? '';
  picker.selectedIndex = Math.max(0, holeNames.indexOf(asked));

  function open(index: number) {
    const url = new URL(location.href);
    url.searchParams.set('hole', holeNames[(index + holeNames.length) % holeNames.length]);
    location.assign(url);
  }
  const now = picker.selectedIndex;
  picker.addEventListener('change', () => {
    open(picker.selectedIndex);
  });
  // The game's keys would otherwise pick a hole by its first letter while the list has focus.
  picker.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey) return;
    if (/^([^ ]|ArrowLeft|ArrowRight)$/.test(event.key)) event.preventDefault();
  });
  window.addEventListener('keydown', ({ key, repeat, metaKey, ctrlKey }) => {
    if (repeat || metaKey || ctrlKey) return;
    if (key === '[') open(now - 1);
    if (key === ']') open(now + 1);
  });
  document.body.append(picker);
}
