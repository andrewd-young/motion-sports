const screens = document.querySelectorAll<HTMLElement>('main > section');

// Show one of the screens in index.html.
export function show(id: string) {
  for (const screen of screens)
    if (screen.hidden !== (screen.id !== id)) screen.hidden = !screen.hidden;
}

// Closed, an iPhone Duo has Safari's bars down one side, which leaves the page narrower
// than the screen. Safari then fades out the top of the page, but reports no safe area
// there, so the styles have to keep clear of it.
// Other devices have narrow pages too, without the fade.
function fit() {
  document.documentElement.classList.toggle(
    'side-bars',
    navigator.userAgent.includes('iPhone') && screen.width - innerWidth > 40,
  );
}
window.addEventListener('resize', fit);
fit();
