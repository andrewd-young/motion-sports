// One message over everything, for when there is no playing on.
const box = document.querySelector<HTMLElement>('#notice')!,
  button = box.querySelector('button')!;
let press: () => void = () => undefined;
button.addEventListener('click', () => {
  press();
});

export function notice(title: string, more: string, action?: { name: string; press: () => void }) {
  box.querySelector('h2')!.textContent = title;
  box.querySelector('p')!.textContent = more;
  button.hidden = !action;
  if (action) {
    button.textContent = action.name;
    press = action.press;
  }
  box.hidden = false;
}
export function clearNotice() {
  box.hidden = true;
}
