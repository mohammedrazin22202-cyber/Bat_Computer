// "Break Glass" Impulse Shield (SOS 60s Urge-Surf) + Full-Screen Focus Cockpit w/ Distraction Parking Lot.

import { getTone } from './tone.js';

export function openSosShield({ state, chain, tonePreset, esc, onDone }) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  const tone = getTone(tonePreset);
  const rules = state.meta?.contingencies || [];
  const rule = rules[0];
  let secs = 60;
  let timer = null;

  root.innerHTML = `
    <div id="sos-bg" class="fixed inset-0 z-[70] flex items-center justify-center p-4" style="background:rgba(4,5,8,0.94);backdrop-filter:blur(12px);">
      <div class="panel w-full max-w-md p-6 space-y-5 text-center fade-in" style="border-color:rgba(229,83,83,0.6);box-shadow:0 0 60px -18px rgba(229,83,83,0.65);">
        <p class="mono text-[10px] uppercase tracking-[0.22em] text-[var(--crimson)] font-bold">Emergency Protocol · Impulse Shield</p>
        <h2 class="display text-2xl font-bold text-[var(--text)]">Hold the Line</h2>
        <p class="text-xs text-[var(--text-sec)] leading-relaxed">${esc(tone.sosPrompt)}</p>

        <div class="py-4">
          <div class="display text-5xl font-bold text-[var(--amber)] tabular-nums" id="sos-timer">60</div>
          <p class="mono text-[10.5px] text-[var(--text-dim)] mt-2" id="sos-breath">Inhale 4s · Hold 4s · Exhale 4s</p>
        </div>

        <div class="panel-inset p-3.5 text-left space-y-1.5">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--crimson)]">At Stake Right Now</p>
          <p class="text-sm font-semibold text-[var(--text)]">${chain} ${chain === 1 ? 'Day' : 'Days'} unbroken chain</p>
          ${rule ? `<p class="text-xs text-[var(--text-sec)] pt-1 border-t border-[var(--line-soft)]"><span class="mono text-[var(--crimson)]">IF</span> ${esc(rule.trigger)}<br/><span class="mono text-[var(--amber)]">THEN</span> ${esc(rule.response)}</p>` : ''}
        </div>

        <div class="flex gap-2">
          <button id="sos-close" title="Close shield without logging" class="btn-secondary flex-1 py-2 text-xs">Close</button>
          <button id="sos-win" title="Confirm you resisted the impulse and resume focus" class="btn-primary flex-1 py-2 text-xs">Urge Passed — Resume</button>
        </div>
      </div>
    </div>
  `;

  const close = (won = false) => {
    clearInterval(timer);
    root.innerHTML = '';
    if (won && onDone) onDone();
  };
  document.getElementById('sos-close').onclick = () => close(false);
  document.getElementById('sos-win').onclick = () => close(true);

  timer = setInterval(() => {
    secs -= 1;
    const tEl = document.getElementById('sos-timer');
    const bEl = document.getElementById('sos-breath');
    if (tEl) tEl.textContent = String(Math.max(0, secs));
    if (bEl) {
      const phase = (60 - secs) % 12;
      bEl.textContent = phase < 4 ? 'Inhale slowly...' : phase < 8 ? 'Hold...' : 'Exhale completely...';
    }
    if (secs <= 0) {
      clearInterval(timer);
      if (bEl) bEl.textContent = 'Craving peaked and passed. Choose your move.';
    }
  }, 1000);
}

export function openFocusCockpit({ focus, todo, formatTimer, esc, mixer, onToggleRun, onParkThought, onClose }) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  let tick = null;

  const paint = () => {
    const subs = todo?.subtasks || [];
    root.innerHTML = `
      <div id="ck-bg" class="fixed inset-0 z-[65] flex flex-col items-center justify-center p-6" style="background:radial-gradient(circle at 50% 25%, rgba(244,196,48,0.10), rgba(5,6,9,0.97) 68%);backdrop-filter:blur(14px);">
        <button id="ck-exit" title="Return to main view (timer keeps running)" class="btn-secondary absolute top-5 right-5 px-3 py-1.5 text-xs">Exit Cockpit (ESC)</button>
        <div class="w-full max-w-xl text-center space-y-6 fade-in">
          <p class="mono text-[10.5px] uppercase tracking-[0.24em] text-[var(--amber)]">Mission Cockpit · Locked In</p>
          <h1 class="display text-3xl sm:text-4xl font-bold text-[var(--text)] leading-tight">${esc(todo?.title || 'Deep Work Session')}</h1>
          <div id="ck-time" class="display text-6xl sm:text-7xl font-bold text-[var(--amber)] tabular-nums tracking-wider">${formatTimer(focus.remainingSec)}</div>

          ${subs.length ? `
            <div class="panel-inset p-3.5 text-left space-y-1.5 max-w-md mx-auto">
              ${subs.map((s) => `<div class="text-xs flex items-center gap-2 ${s.done ? 'line-through text-[var(--text-dim)]' : 'text-[var(--text)]'}"><span>${s.done ? '✓' : '○'}</span><span>${esc(s.text)}</span></div>`).join('')}
            </div>
          ` : ''}

          <div class="flex items-center justify-center gap-3">
            <button id="ck-toggle" title="Pause or resume the active focus timer" class="btn-primary px-6 py-2.5 text-sm">${focus.running ? 'Pause' : 'Resume'}</button>
            <button id="ck-audio" title="Toggle background focus ambience audio" class="btn-secondary px-4 py-2.5 text-xs">${mixer.active ? 'Ambience On' : 'Start Ambience'}</button>
          </div>

          <form id="ck-park-form" class="clear-head-bar max-w-md mx-auto mt-4">
            <span class="mono text-[9.5px] uppercase text-[var(--text-dim)] shrink-0">Park Thought</span>
            <input id="ck-park-in" placeholder="Stray idea? Capture without breaking flow..." class="flex-1 min-w-0 bg-transparent text-xs text-[var(--text)] focus:outline-none py-1" autocomplete="off" />
            <button type="submit" title="Save distracting thought so you can stay focused" class="btn-util px-2.5 py-1 text-[10.5px] shrink-0">Park</button>
          </form>
        </div>
      </div>
    `;
    document.getElementById('ck-exit').onclick = close;
    document.getElementById('ck-toggle').onclick = () => { onToggleRun(); paint(); };
    document.getElementById('ck-audio').onclick = () => { mixer.toggle(); paint(); };
    document.getElementById('ck-park-form').onsubmit = async (e) => {
      e.preventDefault();
      const inp = document.getElementById('ck-park-in');
      const v = inp?.value.trim();
      if (!v) return;
      inp.value = '';
      await onParkThought(v);
    };
  };

  const close = () => {
    clearInterval(tick);
    window.removeEventListener('keydown', onEsc);
    root.innerHTML = '';
    if (onClose) onClose();
  };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onEsc);
  paint();
  tick = setInterval(() => {
    const tEl = document.getElementById('ck-time');
    if (tEl) tEl.textContent = formatTimer(focus.remainingSec);
    else close();
  }, 400);
}
