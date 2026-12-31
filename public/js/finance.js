// Finance & Discipline Ledger view (monthly savings target, no-spend streak, impulse tracker).

export function computeFinanceStats(finance, todayKey) {
  const f = finance || {};
  const target = Math.max(1, Number(f.monthlySavingsTarget || 1000));
  const current = Math.max(0, Number(f.savingsCurrent || 0));
  const pct = Math.min(100, Math.round((current / target) * 100));
  const expenses = Array.isArray(f.expenses) ? f.expenses : [];
  const monthPrefix = todayKey.slice(0, 7);
  const monthSpent = expenses.filter((e) => (e.date || '').startsWith(monthPrefix)).reduce((s, e) => s + Number(e.amount || 0), 0);
  const impulseCount = expenses.filter((e) => e.impulse && (e.date || '').startsWith(monthPrefix)).length;
  const noSpendSet = new Set(Array.isArray(f.noSpendDays) ? f.noSpendDays : []);

  let streak = 0;
  const [yy, mm, dd] = todayKey.split('-').map(Number);
  let d = new Date(yy, mm - 1, dd);
  const toKey = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  if (!noSpendSet.has(toKey(d))) d.setDate(d.getDate() - 1);
  while (noSpendSet.has(toKey(d))) { streak += 1; d.setDate(d.getDate() - 1); }

  return { currency: f.currency || '$', target, current, pct, monthSpent, impulseCount, noSpendToday: noSpendSet.has(todayKey), noSpendStreak: streak, expenses };
}

export function renderFinanceView(state, todayKey, esc, ICONS, svgRing) {
  const fs = computeFinanceStats(state.meta?.finance, todayKey);
  const recent = [...fs.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 30);

  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Finance & Spend Discipline</h2>
          <p class="text-xs text-[var(--text-muted)]">Monthly savings pace, impulse-spend check, and no-spend streak.</p>
        </div>
        <div class="flex items-center gap-2">
          <button id="fin-nospend-btn" title="Toggle today as a zero-unnecessary-spending day" class="${fs.noSpendToday ? 'btn-habit-go' : 'btn-secondary'} px-3 py-1.5 text-xs">${fs.noSpendToday ? 'No-Spend Logged ✓' : 'Log No-Spend Day'}</button>
          <button id="fin-target-btn" title="Set currency, monthly savings goal & current savings" class="btn-secondary px-3 py-1.5 text-xs">Edit Target</button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="panel p-4 flex items-center gap-3">
          ${svgRing(fs.pct, 58, 5, fs.pct >= 100 ? 'var(--ok)' : 'var(--amber)')}
          <div>
            <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Savings Pace</p>
            <p class="display text-lg font-bold text-[var(--text)]">${esc(fs.currency)}${fs.current.toLocaleString()}</p>
            <p class="mono text-[10px] text-[var(--text-dim)]">of ${esc(fs.currency)}${fs.target.toLocaleString()}</p>
          </div>
        </div>
        <div class="panel p-4">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">No-Spend Streak</p>
          <p class="display text-2xl font-bold text-[var(--ok)] mt-1">${fs.noSpendStreak} ${fs.noSpendStreak === 1 ? 'Day' : 'Days'}</p>
          <p class="mono text-[10px] text-[var(--text-dim)]">Zero unnecessary buys</p>
        </div>
        <div class="panel p-4">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Spent This Month</p>
          <p class="display text-2xl font-bold text-[var(--text)] mt-1">${esc(fs.currency)}${fs.monthSpent.toFixed(0)}</p>
          <p class="mono text-[10px] text-[var(--text-dim)]">${fs.expenses.length} entries logged</p>
        </div>
        <div class="panel p-4">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Impulse Buys</p>
          <p class="display text-2xl font-bold ${fs.impulseCount > 0 ? 'text-[var(--crimson)]' : 'text-[var(--ok)]'} mt-1">${fs.impulseCount}</p>
          <p class="mono text-[10px] text-[var(--text-dim)]">This month</p>
        </div>
      </div>

      <section class="panel p-4 space-y-3">
        <form id="fin-add-expense" class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <input name="label" required placeholder="Expense (e.g. Coffee, Protein tub)" class="field px-3 py-2 text-xs sm:col-span-4" />
          <div class="relative sm:col-span-2">
            <span class="mono text-xs text-[var(--text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">${esc(fs.currency)}</span>
            <input name="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" class="field w-full pl-6 pr-2.5 py-2 text-xs mono" />
          </div>
          <select name="category" class="field px-2.5 py-2 text-xs sm:col-span-2"><option>Food</option><option>Fitness</option><option>Gear</option><option>Transport</option><option>Fun</option><option>General</option></select>
          <label class="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border border-[var(--line)] bg-[var(--card-soft)] text-xs text-[var(--text-sec)] sm:col-span-2 cursor-pointer hover:border-[var(--crimson-line)]"><input type="checkbox" name="impulse" /> Impulse</label>
          <button type="submit" title="Record this expense" class="btn-primary px-3 py-2 text-xs sm:col-span-2">Log Spend</button>
        </form>

        <div class="space-y-1.5 max-h-[320px] overflow-y-auto scroll-thin">
          ${recent.length ? recent.map((ex) => `
            <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="mono text-[var(--text-dim)]">${esc(ex.date)}</span>
                <span class="font-medium text-[var(--text)] truncate">${esc(ex.label)}</span>
                <span class="chip">${esc(ex.category)}</span>
                ${ex.impulse ? `<span class="chip" style="color:var(--crimson);border-color:var(--crimson-line);">Impulse</span>` : ''}
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="mono font-semibold text-[var(--amber)]">${esc(fs.currency)}${Number(ex.amount).toFixed(2)}</span>
                <button data-del-expense="${ex.id}" title="Delete this expense" class="btn-icon btn-icon-danger p-1">${ICONS.x}</button>
              </div>
            </div>
          `).join('') : `<p class="mono text-xs text-[var(--text-dim)] py-6 text-center">No expenses logged yet. Keep the streak clean.</p>`}
        </div>
      </section>
    </div>
  `;
}
