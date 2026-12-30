const screens = document.querySelectorAll<HTMLElement>('main > section');

// Show one of the screens in index.html.
export function show(id: string) {
  for (const screen of screens)
    if (screen.hidden !== (screen.id !== id)) screen.hidden = !screen.hidden;
}
