import { baseball, type DerbyState } from 'shared/derby';
import { pitches, score, type Result } from './rules';

export type Phase = 'intro' | 'ready' | 'align' | 'pitch' | 'flight' | 'result' | 'final';

// Baseball is measured in feet.
export const feet = (metres: number) => Math.round(metres * 3.281) + '\u00a0ft';

export function derbyHud() {
  const hud = document.createElement('section');
  hud.id = 'derby';
  hud.innerHTML = `
 <div class="pill stat"></div>
 <section class="panel play-card">
   <h2></h2><div class="body">
   <p class="metric"></p><p class="choice"></p><p class="note"></p>
   <div class="innings"></div></div>
 </section>
 <section class="panel summary">
   ${baseball}<h2>Breakwater Park</h2>
   <div class="body"><h3></h3><div class="copy"></div>
    <div class="awards"><p>Over the wall<span>1 pt</span></p>
     <p class="bonus">Over the orange<span>2 pts</span></p></div>
    <p class="cue"></p><button class="primary"></button></div>
 </section>
 <div class="result-banner"></div>
 <div class="pill play-prompt"></div>
 <section class="panel field">
   <svg viewBox="-106 -4 212 135" aria-label="Bonus section">
    <path d="M0 122L-87 35A123 123 0 0 1 87 35Z" fill="#7bbe56" stroke="white" stroke-width="3"/>
    <g fill="none" stroke="#1e5b3c" stroke-width="15" transform="translate(0 122)">
     <path d="M-81  -81A115 115 0 0 1 -31 -111"/>
     <path d="M-28 -112A115 115 0 0 1 28 -112"/>
     <path d="M31 -111A115 115 0 0 1 81 -81"/>
    </g>
    <path d="M0 122L-34 88L0 54L34 88Z" fill="none" stroke="#dd9b64" stroke-width="10"/>
    <path d="M0 122L-87 35 M0 122L87 35" stroke="white" stroke-width="2"/>
    <path d="M-5 117h10v6l-5 4-5-4Z" fill="white"/>
   </svg>
   <div class="timing"><b></b><i></i></div>
   <div class="ends"><span>Early</span><span>Late</span></div>
 </section>`;
  document.body.append(hud);
  const find = (s: string) => hud.querySelector<HTMLElement>(s)!;
  const button = hud.querySelector('button')!,
    cursor = find('.timing i'),
    prompt = find('.play-prompt');
  const strip = find('.innings');
  const slots = pitches.map(() => strip.appendChild(document.createElement('span')));
  let shown = '';
  return {
    button,
    prompt,
    cursor,
    // How far a ball in the air has gone.
    distance(text: string) {
      if (text === shown) return;
      shown = prompt.textContent = text;
    },
    show(phase: Phase, state: DerbyState, results: Result[], best: number, phone: boolean) {
      const wide = phase === 'intro' || phase === 'final',
        result = phase === 'result';
      const { homers, points, longest } = score(results);
      const index = Math.min(results.length - Number(result), pitches.length - 1);
      const pitch = pitches[index];
      hud.className = phase;
      hud.classList.toggle('phone', phone);
      find('.stat').textContent = wide
        ? 'Best · ' + best + ' pts'
        : homers + ' HR  ·  ' + points + (points === 1 ? ' pt' : ' pts');
      find('.summary').hidden = !wide;
      find('.play-card').hidden = wide;
      find('.field').hidden = wide || result || phase === 'flight';
      find('.result-banner').hidden = !result;
      prompt.hidden = wide || result;
      shown = '';
      if (wide) {
        find('h3').textContent = state.title;
        find('.copy').textContent = state.detail;
        find('.awards').hidden = phase !== 'intro';
        // The phone has the button, so point to it there.
        const cue = phone && !button.disabled;
        find('.cue').hidden = !cue;
        find('.cue').textContent = `Tap ${state.button} on your phone`;
        button.hidden = cue;
        button.textContent =
          phase === 'intro' && !button.disabled ? 'Play without a phone' : state.button;
      } else {
        find('.play-card h2').textContent = 'Pitch ' + (index + 1) + ' of ' + pitches.length;
        find('.metric').textContent = points + (points === 1 ? ' pt' : ' pts');
        find('.choice').textContent = result
          ? results[index].timing
          : ['Left field', 'Center field', 'Right field'][pitch.target + 1];
        find('.note').textContent = result
          ? 'Longest · ' + feet(longest)
          : index === pitches.length - 1
            ? 'Double points'
            : 'Bonus zone';
        slots.forEach((slot, i) => {
          slot.className = results[i]?.points ? 'scored' : i === index ? 'current' : '';
          slot.textContent = results[i] ? String(results[i].points) : '';
        });
        const banner = find('.result-banner');
        banner.textContent = state.title;
        banner.classList.toggle('bonus', result && results[index].bonus);
        if (result) banner.appendChild(document.createElement('small')).textContent = state.detail;
        prompt.textContent = result
          ? ''
          : phase === 'ready'
            ? state.title + ' · ' + (phone ? `Tap ${state.button} on your phone` : 'Space to pitch')
            : state.title;
        find('.field')
          .querySelectorAll('g path')
          .forEach((path, i) =>
            path.setAttribute('stroke', i === pitch.target + 1 ? '#ff732e' : '#1e5b3c'),
          );
        find('.timing b').style.left = 50 + (pitch.target * 100) / 6 + '%';
        cursor.hidden = phase !== 'pitch';
      }
    },
  };
}
