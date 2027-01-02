import { qualities, type Quality } from './graphics/quality';
import { keep, kept } from './keep';
import { grades, pace, unknown, type Grade } from './pace';

const key = 'graphics';
interface Saved {
  choice?: Grade | 'auto';
  // What it had settled on by itself, to begin with next time.
  auto?: Grade;
}
const names = { auto: 'Auto', high: 'High', medium: 'Medium', low: 'Low' };
// While working on the game, a busy computer should not change how it looks.
const usual = import.meta.env.DEV ? 'high' : 'auto';

function load(): Saved {
  try {
    const { choice, auto } = JSON.parse(localStorage.getItem(key) ?? '{}') as Saved;
    return {
      choice: choice && choice in names ? choice : undefined,
      auto: auto && auto in qualities ? auto : undefined,
    };
  } catch {
    return {};
  }
}

// The choice of graphics in the menu. Returns what to call after every frame.
export function graphicsSetting(
  select: HTMLSelectElement,
  set: (quality: Quality) => void,
  // Nothing changes while this is so, such as during a swing.
  busy: () => boolean,
) {
  const saved = load();
  let known = (kept('pace') as ReturnType<typeof unknown> | null) ?? unknown(),
    paced = pace(saved.auto ?? 'high', known),
    shown: Grade | undefined;
  const choice = () => saved.choice ?? usual;
  const auto = new Option('', 'auto');
  select.replaceChildren(auto, ...grades.map((grade) => new Option(names[grade], grade)));
  select.value = choice();

  function store() {
    try {
      localStorage.setItem(key, JSON.stringify(saved));
    } catch (error) {
      // Private browsing can refuse. Then it is only for this page.
      console.warn(error);
    }
  }
  function apply() {
    const chosen = choice(),
      grade = chosen === 'auto' ? paced.grade() : chosen;
    auto.textContent = chosen === 'auto' ? `Auto (${names[grade].toLowerCase()})` : names.auto;
    if (grade === shown) return;
    shown = grade;
    set(qualities[grade]);
  }
  select.addEventListener('change', () => {
    saved.choice = select.value as Saved['choice'];
    // What it knew may be from a busier time.
    known = unknown();
    paced = pace(saved.auto ?? 'high', known);
    store();
    apply();
  });
  apply();

  return (time: number) => {
    if (choice() !== 'auto' || busy()) return;
    paced.frame(time);
    if (paced.grade() === shown) return;
    saved.auto = paced.grade();
    keep('pace', known);
    store();
    apply();
  };
}
