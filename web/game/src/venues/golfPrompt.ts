import type { Screen, ShotState } from 'shared/golf/messages';

// Shown with a ring that fills as the player does.
export const holdStill = 'Hold still';

// What the player should do now, in a few words, or nothing when the page says enough.
// The game decides what a swing would do, but while it waits for a choice, only the phone
// knows which buttons the player has in front of them.
export function nextStep(
  { phase, mode }: Pick<ShotState, 'phase' | 'mode'>,
  // Whether a swing would not count yet, and degrees the club is back from the ball.
  { screen, waiting, back }: { screen?: Screen; waiting: boolean; back: number },
  // Whether the last practice is still on show, until the next one starts.
  measured: boolean,
) {
  if (phase !== 'ready') return '';
  if (screen === 'blocked') return 'Check your phone';
  if (mode === 'choose') {
    if (screen === 'turn') return 'Tap I’m ready on your phone';
    if (screen === 'result') return 'Tap Next on your phone';
    if (screen === 'aim-map') return 'Aim on your phone, then tap Aim here';
    return 'Set up on your phone, then tap Play shot';
  }
  // The phone is being read, not held over the ball.
  if (measured && screen === 'practised') return 'Practice again or tap Play shot';
  if (waiting) return holdStill;
  // Out of the way once the swing starts.
  if (back > 20) return '';
  return mode === 'practice' ? 'Practice swing' : 'Swing';
}
