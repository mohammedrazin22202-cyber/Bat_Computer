// Food & Calories Tracker — daily kcal/macro targets, meal-grouped log, quick-add favorites & 7-day trend.

import { infoBtn, infoBox } from './info-tabs.js';

export const MEAL_TYPES = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snack' }
];

export const DEFAULT_NUTRITION_TARGETS = {
  calories: 2200,
  protein: 150,
  carbs: 220,
  fat: 70
};

export const DEFAULT_QUICK_FOODS = [
  { id: 'qf-eggs', name: 'Boiled Eggs (2)', calories: 155, protein: 13, carbs: 1, fat: 11, meal: 'breakfast' },
  { id: 'qf-oats', name: 'Oats & Banana', calories: 340, protein: 11, carbs: 60, fat: 6, meal: 'breakfast' },
  { id: 'qf-shake', name: 'Protein Shake', calories: 160, protein: 30, carbs: 5, fat: 2, meal: 'snack' },
  { id: 'qf-chicken', name: 'Chicken & Rice', calories: 520, protein: 46, carbs: 54, fat: 12, meal: 'lunch' },
  { id: 'qf-yogurt', name: 'Greek Yogurt', calories: 150, protein: 15, carbs: 10, fat: 5, meal: 'snack' },
  { id: 'qf-dates', name: 'Dates (3)', calories: 70, protein: 1, carbs: 18, fat: 0, meal: 'snack' },
  { id: 'qf-almonds', name: 'Almonds (30g)', calories: 175, protein: 6, carbs: 6, fat: 15, meal: 'snack' },
  { id: 'qf-coffee', name: 'Black Coffee', calories: 5, protein: 0, carbs: 1, fat: 0, meal: 'breakfast' }
];

export function normalizeNutrition(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const t = src.targets && typeof src.targets === 'object' ? src.targets : {};
  return {
    targets: {
      calories: Math.max(500, Math.min(10000, Math.round(Number(t.calories) || DEFAULT_NUTRITION_TARGETS.calories))),
      protein: Math.max(0, Math.min(600, Math.round(Number(t.protein) || DEFAULT_NUTRITION_TARGETS.protein))),
      carbs: Math.max(0, Math.min(1200, Math.round(Number(t.carbs) || DEFAULT_NUTRITION_TARGETS.carbs))),
      fat: Math.max(0, Math.min(400, Math.round(Number(t.fat) || DEFAULT_NUTRITION_TARGETS.fat)))
    },
    quickFoods: Array.isArray(src.quickFoods) && src.quickFoods.length > 0
      ? src.quickFoods
      : DEFAULT_QUICK_FOODS.map((f) => ({ ...f })),
    logs: Array.isArray(src.logs) ? src.logs : []
  };
}

export function computeDayNutrition(nutrition, dateKey) {
  const n = normalizeNutrition(nutrition);
  const items = n.logs.filter((l) => l.date === dateKey);
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  const byMeal = { breakfast: [], lunch: [], dinner: [], snack: [] };
  const mealTotals = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };

  for (const it of items) {
    const c = Math.max(0, Number(it.calories || 0));
    calories += c;
    protein += Math.max(0, Number(it.protein || 0));
    carbs += Math.max(0, Number(it.carbs || 0));
    fat += Math.max(0, Number(it.fat || 0));
    const m = MEAL_TYPES.some((x) => x.id === it.meal) ? it.meal : 'snack';
    byMeal[m].push(it);
    mealTotals[m] += c;
  }

  const targetCal = n.targets.calories;
  const remaining = targetCal - Math.round(calories);
  const pct = targetCal > 0 ? Math.min(100, Math.round((calories / targetCal) * 100)) : 0;

  return {
    items,
    byMeal,
    mealTotals,
    calories: Math.round(calories),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    targets: n.targets,
    remaining,
    over: remaining < 0,
    pct
  };
}

export function computeWeeklyCalories(nutrition, anchorDateKey) {
  const n = normalizeNutrition(nutrition);
  const [y, m, d] = String(anchorDateKey).split('-').map(Number);
  const anchor = new Date(y, m - 1, d);
  const days = [];
  for (let off = -6; off <= 0; off++) {
    const dt = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + off);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const cals = Math.round(n.logs.filter((l) => l.date === key).reduce((s, l) => s + Math.max(0, Number(l.calories || 0)), 0));
    days.push({
      key,
      lbl: dt.toLocaleDateString('en-US', { weekday: 'narrow' }),
      calories: cals,
      pctOfTarget: Math.round((cals / Math.max(1, n.targets.calories)) * 100),
      isSelected: key === anchorDateKey
    });
  }
  const logged = days.filter((x) => x.calories > 0);
  const avg = logged.length ? Math.round(logged.reduce((s, x) => s + x.calories, 0) / logged.length) : 0;
  return { days, avg, target: n.targets.calories };
}

export function renderNutritionView({ state, dateKey, todayKey, esc, ICONS, svgRing }) {
  const n = normalizeNutrition(state.meta?.nutrition);
  const day = computeDayNutrition(n, dateKey);
  const week = computeWeeklyCalories(n, dateKey);
  const ringCol = day.over ? 'var(--crimson)' : day.pct >= 85 ? 'var(--ok)' : 'var(--amber)';
  const maxBar = Math.max(week.target * 1.15, ...week.days.map((x) => x.calories), 1);
  const targetLinePct = Math.min(95, Math.round((week.target / maxBar) * 100));

  const macros = [
    { key: 'protein', label: 'Protein', val: day.protein, tgt: n.targets.protein, col: '#38bdf8' },
    { key: 'carbs', label: 'Carbs', val: day.carbs, tgt: n.targets.carbs, col: 'var(--amber)' },
    { key: 'fat', label: 'Fat', val: day.fat, tgt: n.targets.fat, col: '#fb923c' }
  ];

  return `
    <div class="space-y-4 fade-in">
      <!-- Date Switcher & Daily Targets -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <button type="button" id="nut-prev-day" class="btn-secondary px-2 py-1 text-xs" title="Previous day">${ICONS.prev}</button>
          <input id="nut-date" type="date" value="${esc(dateKey)}" class="field px-2.5 py-1 text-xs mono" />
          <button type="button" id="nut-next-day" class="btn-secondary px-2 py-1 text-xs" title="Next day">${ICONS.next}</button>
          ${dateKey !== todayKey ? `<button type="button" id="nut-today-btn" title="Jump back to today’s food log" class="btn-secondary px-2.5 py-1 text-xs">Today</button>` : ''}
        </div>
        <div class="flex items-center gap-2">
          ${infoBtn('body-nutrition')}
          <button type="button" id="nut-targets-btn" title="Set daily calorie, protein, carbs & fat targets" class="btn-secondary px-3 py-1.5 text-xs">Edit Targets</button>
        </div>
      </div>

      ${infoBox('body-nutrition')}

      <!-- Top Summary: Calorie Ring + Macros + 7-Day Trend -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section class="lg:col-span-4 panel p-4 flex items-center gap-4">
          ${svgRing(day.pct, 92, 7, ringCol, `${day.pct}%`)}
          <div class="space-y-1 min-w-0">
            <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Calories · ${dateKey === todayKey ? 'Today' : esc(dateKey)}</p>
            <div class="display text-2xl font-bold text-[var(--text)] leading-none">${day.calories.toLocaleString()} <span class="mono text-xs font-normal text-[var(--text-dim)]">/ ${n.targets.calories.toLocaleString()}</span></div>
            <p class="mono text-xs font-semibold ${day.over ? 'text-[var(--crimson)]' : 'text-[var(--emerald)]'}">
              ${day.over ? `${Math.abs(day.remaining).toLocaleString()} kcal over` : `${day.remaining.toLocaleString()} kcal left`}
            </p>
            <p class="mono text-[10px] text-[var(--text-dim)]">${day.items.length} item${day.items.length === 1 ? '' : 's'} logged</p>
          </div>
        </section>

        <section class="lg:col-span-4 panel p-4 flex flex-col justify-center space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Macros</span>
            <span class="mono text-[10px] text-[var(--text-dim)]">optional per food</span>
          </div>
          ${macros.map((m) => {
            const p = m.tgt > 0 ? Math.min(100, Math.round((m.val / m.tgt) * 100)) : 0;
            return `<div class="space-y-1">
              <div class="flex justify-between text-xs">
                <span class="text-[var(--text)] font-medium">${m.label}</span>
                <span class="mono text-[11px]" style="color:${m.col};">${m.val}g <span class="text-[var(--text-dim)]">/ ${m.tgt}g</span></span>
              </div>
              <div class="bar-track h-1.5"><div class="bar-fill" style="width:${p}%;background:${m.col};"></div></div>
            </div>`;
          }).join('')}
        </section>

        <section class="lg:col-span-4 panel p-4 space-y-2">
          <div class="flex items-baseline justify-between gap-2">
            <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">7-Day Intake</span>
            <span class="mono text-[10.5px] text-[var(--amber)]">${week.avg ? `avg ${week.avg.toLocaleString()} kcal` : 'log to trend'}</span>
          </div>
          <div class="relative grid grid-cols-7 gap-1.5 items-end h-[70px] pt-2">
            <div class="absolute left-0 right-0 border-t border-dashed border-[var(--amber-line)] pointer-events-none" style="bottom:${Math.max(12, targetLinePct)}%;" title="Target ${week.target} kcal"></div>
            ${week.days.map((d) => {
              const hPct = d.calories > 0 ? Math.max(8, Math.min(100, Math.round((d.calories / maxBar) * 100))) : 0;
              const bg = d.calories > week.target * 1.05 ? 'var(--crimson)' : d.calories >= week.target * 0.8 ? 'var(--ok)' : d.calories > 0 ? 'var(--amber)' : 'transparent';
              return `<button type="button" data-nut-day="${d.key}" class="flex flex-col items-center justify-end gap-1 h-full cursor-pointer" title="${d.key}: ${d.calories} kcal">
                <div class="w-full flex-1 flex items-end bg-[var(--card-soft)] rounded-[4px] overflow-hidden border ${d.isSelected ? 'border-[var(--amber)]' : 'border-[var(--line-soft)]'}">
                  <div class="w-full rounded-t-[3px] transition-all duration-300" style="height:${hPct}%;background:${bg};"></div>
                </div>
                <span class="mono text-[9.5px] ${d.isSelected ? 'text-[var(--amber)] font-bold' : 'text-[var(--text-dim)]'}">${d.lbl}</span>
              </button>`;
            }).join('')}
          </div>
        </section>
      </div>

      <!-- Log Food Form -->
      <section class="panel p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="display text-sm font-bold uppercase tracking-[0.06em]">Log Food</h2>
          <span class="mono text-[10px] text-[var(--text-dim)]">Macros optional</span>
        </div>
        <form id="nut-add-form" class="grid grid-cols-2 sm:grid-cols-12 gap-2">
          <input name="name" required maxlength="100" placeholder="What did you eat? (e.g. Grilled chicken bowl)" class="field px-3 py-2 text-xs col-span-2 sm:col-span-4" />
          <input name="calories" type="number" min="0" max="10000" step="1" required placeholder="kcal" class="field px-2.5 py-2 text-xs mono col-span-1 sm:col-span-2" />
          <select name="meal" class="field px-2 py-2 text-xs col-span-1 sm:col-span-2">
            ${MEAL_TYPES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}
          </select>
          <input name="protein" type="number" min="0" max="500" step="1" placeholder="P (g)" class="field px-2 py-2 text-xs mono col-span-1 sm:col-span-1" title="Protein (grams)" />
          <input name="carbs" type="number" min="0" max="800" step="1" placeholder="C (g)" class="field px-2 py-2 text-xs mono col-span-1 sm:col-span-1" title="Carbs (grams)" />
          <input name="fat" type="number" min="0" max="300" step="1" placeholder="F (g)" class="field px-2 py-2 text-xs mono col-span-1 sm:col-span-1" title="Fat (grams)" />
          <button type="submit" title="Log this food item" class="btn-primary px-3 py-2 text-xs col-span-1 sm:col-span-1">Add</button>
        </form>

        <!-- Quick-Add Staples & Saved Favorites -->
        <div class="pt-1 flex items-center gap-1.5 flex-wrap">
          <span class="mono text-[9.5px] uppercase tracking-wider text-[var(--text-dim)] mr-1">Quick Add:</span>
          ${n.quickFoods.map((qf) => `
            <span class="inline-flex items-center rounded border border-[var(--line)] bg-[var(--card-soft)] overflow-hidden">
              <button type="button" data-nut-quick="${esc(qf.id)}" class="px-2 py-1 text-[11px] text-[var(--text-sec)] hover:text-[var(--amber)] hover:bg-[var(--amber-soft)] cursor-pointer transition" title="${qf.protein || 0}P · ${qf.carbs || 0}C · ${qf.fat || 0}F">
                ${esc(qf.name)} <span class="mono text-[10px] text-[var(--amber)]">${qf.calories}</span>
              </button>
              <button type="button" data-nut-del-quick="${esc(qf.id)}" class="px-1.5 py-1 text-[10px] text-[var(--text-dim)] hover:text-[var(--crimson)] cursor-pointer border-l border-[var(--line-soft)]" title="Remove quick-add">×</button>
            </span>
          `).join('')}
        </div>
      </section>

      <!-- Meal-Grouped Log -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${MEAL_TYPES.map((m) => {
          const rows = day.byMeal[m.id];
          const subtotal = Math.round(day.mealTotals[m.id]);
          return `<section class="panel p-4 space-y-2.5">
            <div class="flex items-center justify-between pb-2 border-b border-[var(--line-soft)]">
              <h3 class="display text-sm font-bold uppercase tracking-[0.06em] text-[var(--text)]">${m.label}</h3>
              <span class="mono text-xs font-semibold ${subtotal > 0 ? 'text-[var(--amber)]' : 'text-[var(--text-dim)]'}">${subtotal.toLocaleString()} kcal</span>
            </div>
            ${rows.length ? `<div class="space-y-1.5">
              ${rows.map((it) => `
                <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div class="min-w-0">
                    <div class="font-medium text-[var(--text)] truncate">${esc(it.name)}</div>
                    <div class="mono text-[10px] text-[var(--text-dim)] flex items-center gap-2 flex-wrap">
                      <span class="text-[var(--amber)] font-semibold">${it.calories} kcal</span>
                      ${(it.protein || it.carbs || it.fat) ? `<span>${it.protein || 0}P · ${it.carbs || 0}C · ${it.fat || 0}F</span>` : ''}
                      ${it.time ? `<span>${esc(it.time)}</span>` : ''}
                    </div>
                  </div>
                  <div class="flex items-center gap-0.5 shrink-0">
                    <button type="button" data-nut-fav="${esc(it.id)}" class="btn-icon p-1 text-[11px]" title="Save to Quick Add">★</button>
                    <button type="button" data-nut-dup="${esc(it.id)}" class="btn-icon p-1" title="Log again">${ICONS.plus}</button>
                    <button type="button" data-nut-del="${esc(it.id)}" class="btn-icon btn-icon-danger p-1" title="Remove">${ICONS.trash}</button>
                  </div>
                </div>
              `).join('')}
            </div>` : `<p class="mono text-[11px] text-[var(--text-dim)] py-3 text-center">Nothing logged for ${m.label.toLowerCase()}.</p>`}
          </section>`;
        }).join('')}
      </div>
    </div>
  `;
}
