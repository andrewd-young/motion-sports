// Who is playing, as both pages show them. It is the same for every sport.
export interface Person {
  // From 1, and theirs until they leave. Eight colors are hard to tell apart, so it goes
  // wherever the color does.
  number: number;
  name: string;
  // Which of the room's phones is theirs.
  slot: number;
  connected: boolean;
}

// The longest name, in characters. The server cuts off the rest.
export const longestName = 10;

const navy = '#16324f',
  white = '#fff';
// Behind a number, and for the number itself.
const colors = [
  ['#ffd24a', navy],
  ['#4fb3e8', navy],
  ['#c9342a', white],
  ['#f7a8cc', navy],
  ['#1e7b45', white],
  ['#6d3fb0', white],
  ['#ff8f3d', navy],
  [navy, white],
] as const;
export const colorOf = (number: number) => colors[(number - 1) % colors.length]!;

// A player's number in their color.
export function badge(number: number) {
  const element = document.createElement('span'),
    [back, front] = colorOf(number);
  element.className = 'badge';
  element.textContent = `${number}`;
  element.style.background = back;
  element.style.color = front;
  return element;
}

// A name that may be in any alphabet, kept from turning the text around it.
export function nameTag(name: string) {
  const element = document.createElement('bdi');
  element.textContent = name;
  return element;
}

export const possessive = (name: string) => `${name}’s`;
