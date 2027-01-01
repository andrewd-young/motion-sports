// What this phone remembers: who the player is, and their place in the last room. Only the
// name and hand are of use in another.
export interface Saved {
  name: string;
  left: boolean;
  code?: string;
  // Random, and proves to the server which player this is.
  id?: string;
}
const key = 'player';

export function load(): Saved {
  try {
    return {
      name: '',
      left: false,
      ...(JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Saved>),
    };
  } catch {
    return { name: '', left: false };
  }
}
export function store(saved: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(saved));
  } catch (error) {
    // Private browsing can refuse. Then a reload starts over.
    console.warn(error);
  }
}

// Not randomUUID, which needs HTTPS even to develop with.
export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
