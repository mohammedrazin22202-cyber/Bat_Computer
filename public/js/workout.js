// Muscle-specific Workout Logger + PR Detector (powers the live Anatomy view!).

import { infoBtn, infoBox } from './info-tabs.js';

// Per-muscle-group intensity calculator (0..100%) driven by real logged workouts!
const MUSCLE_RULES = [
  ['chest', /chest|bench|push-?up|fly|dip|pec|incline|decline/i],
  ['back', /back|pull-?up|row|lat|deadlift|chin-?up|trap|shrug/i],
  ['shoulders', /shoulder|ohp|overhead|military|lateral|delt|front raise|face pull/i],
  ['arms', /arm|bicep|tricep|curl|extension|skull|hammer|preacher/i],
  ['core', /core|ab\b|abs\b|plank|crunch|sit-?up|leg raise|twist|hollow/i],
  ['legs', /leg|squat|lunge|calf|calves|hamstring|quad|rdl|glute|hip thrust|run|jog|sprint/i]
];

export function classifyMuscle(exercise, split = 'full') {
  const txt = String(exercise || '');
  for (const [m, rx] of MUSCLE_RULES) {
    if (rx.test(txt)) return m;
  }
  if (split === 'push') return 'chest';
  if (split === 'pull') return 'back';
  if (split === 'legs') return 'legs';
  if (split === 'core') return 'core';
  return 'chest';
}

export function computeMuscleLevels(workouts, todayKey = '') {
  const list = Array.isArray(workouts) ? workouts : [];
  const countsToday = { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
  const counts7d = { chest: 0, back: 0, shoulders: 0, arms: 0, core: 0, legs: 0 };
  const ref = todayKey ? new Date(`${todayKey}T00:00:00`) : new Date();
  const cut = new Date(ref);
  cut.setDate(cut.getDate() - 6);
  const cutKey = `${cut.getFullYear()}-${String(cut.getMonth() + 1).padStart(2, '0')}-${String(cut.getDate()).padStart(2, '0')}`;

  for (const w of list) {
    const m = classifyMuscle(w.exercise, w.split);
    const dk = w.date || '';
    if (dk === todayKey) countsToday[m] += 1;
    if (dk >= cutKey) counts7d[m] += 1;
  }
  const levels = {};
  for (const m of Object.keys(counts7d)) {
    // 1 session = 30%, 2 = 60%, 3 = 85%, 4+ = 100% (plus bonus if done today)
    const raw = counts7d[m] * 30 + (countsToday[m] > 0 ? 15 : 0);
    levels[m] = Math.min(100, raw);
  }
  return { levels, countsToday, counts7d };
}

export function computeWorkoutStats(workouts) {
  const list = Array.isArray(workouts) ? workouts : [];
  const prMap = new Map(); // exercise.toLowerCase() -> max weightKg
  const splitCounts = { push: 0, pull: 0, legs: 0, core: 0, full: 0 };
  const recentCutoff = new Date();
  recentCutoff.setDate(recentCutoff.getDate() - 14);
  const cutoffKey = `${recentCutoff.getFullYear()}-${String(recentCutoff.getMonth() + 1).padStart(2, '0')}-${String(recentCutoff.getDate()).padStart(2, '0')}`;

  let totalVolume = 0;
  for (const w of list) {
    const key = (w.exercise || '').trim().toLowerCase();
    const wt = Number(w.weightKg || 0);
    if (key && wt > (prMap.get(key) || 0)) prMap.set(key, wt);
    if ((w.date || '') >= cutoffKey) {
      totalVolume += Number(w.sets || 0) * Number(w.reps || 0) * Math.max(1, wt);
      splitCounts[w.split || 'full'] = (splitCounts[w.split || 'full'] || 0) + 1;
    }
  }
  const prs = [...prMap.entries()].map(([ex, wt]) => ({ exercise: ex, weightKg: wt })).sort((a, b) => b.weightKg - a.weightKg);
  return { totalVolume: Math.round(totalVolume), splitCounts, prs, count14d: list.filter((w) => (w.date || '') >= cutoffKey).length };
}

export function renderWorkoutLogger(state, esc, ICONS) {
  const workouts = [...(state.meta?.workouts || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const st = computeWorkoutStats(workouts);

  return `
    <section class="panel p-4 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Strength Telemetry</p>
          <h3 class="display text-sm font-bold uppercase text-[var(--text)] flex items-center gap-2">Workout Logger & PRs ${infoBtn('body-workout')}</h3>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="chip" style="color:var(--amber);border-color:var(--amber-line);">${st.count14d} sets/logs (14d)</span>
          <span class="chip">${(st.totalVolume / 1000).toFixed(1)}t vol</span>
        </div>
      </div>
      ${infoBox('body-workout')}

      <form id="form-add-workout" class="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
        <label class="block sm:col-span-2">
          <span class="mono text-[9.5px] uppercase text-[var(--text-dim)]">Split</span>
          <select name="split" class="field w-full px-2 py-1.5 text-xs mt-0.5">
            <option value="push">Push</option>
            <option value="pull">Pull</option>
            <option value="legs">Legs</option>
            <option value="core">Core</option>
            <option value="full">Full</option>
          </select>
        </label>
        <label class="block col-span-2 sm:col-span-4">
          <span class="mono text-[9.5px] uppercase text-[var(--text-dim)]">Exercise</span>
          <input name="exercise" required placeholder="e.g. Bench Press" class="field w-full px-2.5 py-1.5 text-xs mt-0.5" />
        </label>
        <label class="block sm:col-span-1">
          <span class="mono text-[9.5px] uppercase text-[var(--text-dim)]">Sets</span>
          <input name="sets" type="number" min="1" max="30" value="3" class="field w-full px-2 py-1.5 text-xs mono mt-0.5" />
        </label>
        <label class="block sm:col-span-1">
          <span class="mono text-[9.5px] uppercase text-[var(--text-dim)]">Reps</span>
          <input name="reps" type="number" min="1" max="200" value="8" class="field w-full px-2 py-1.5 text-xs mono mt-0.5" />
        </label>
        <label class="block sm:col-span-2">
          <span class="mono text-[9.5px] uppercase text-[var(--text-dim)]">Weight (kg)</span>
          <input name="weightKg" type="number" step="0.5" min="0" value="60" placeholder="kg" class="field w-full px-2 py-1.5 text-xs mono mt-0.5" />
        </label>
        <button type="submit" title="Save this exercise set/rep/weight entry & update muscle map" class="btn-primary px-2.5 py-1.5 text-xs col-span-2 sm:col-span-2 h-[33px]">Log Lift</button>
      </form>

      ${st.prs.length ? `
        <div class="flex flex-wrap gap-1.5">
          ${st.prs.slice(0, 5).map((p) => `<span class="chip" style="color:var(--ok);border-color:var(--ok);">PR · ${esc(p.exercise)} ${p.weightKg}kg</span>`).join('')}
        </div>
      ` : ''}

      <div class="space-y-1 max-h-[160px] overflow-y-auto scroll-thin">
        ${workouts.slice(0, 12).map((w) => `
          <div class="panel-inset px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <span class="mono text-[10px] text-[var(--text-dim)]">${esc(w.date)}</span>
              <span class="chip uppercase">${esc(w.split)}</span>
              <span class="font-medium text-[var(--text)] truncate">${esc(w.exercise)}</span>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="mono text-[11px] text-[var(--amber)]">${w.sets}×${w.reps} @ ${w.weightKg}kg</span>
              <button data-del-workout="${w.id}" title="Delete this workout entry" class="btn-icon btn-icon-danger p-0.5">${ICONS.x}</button>
            </div>
          </div>
        `).join('') || `<p class="mono text-[11px] text-[var(--text-dim)] py-2">Log your first lift — the Body map lights up the muscle split you train.</p>`}
      </div>
    </section>
  `;
}
