// RPG & Keepsake Systems:
// Memento Mori ("Saturdays Left in 2027"), Boss-Fight HP Mode, Branching Skill Tree,
// 90-Day Seasons & Monthly Wrapped Poster, Time-Capsule Vault, Decision Journal w/ Calibration %,
// Habit-Stacking Domino Builder, and 2027 Annual Case File Printable Keepsake.

import { infoBtn, infoBox } from './info-tabs.js';

export function computeMementoMori(now = new Date(), flagshipGoal = null) {
  const year = 2027;
  const targetStart = new Date(year, 0, 1);
  const targetEnd = new Date(year, 11, 31);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const refStart = today < targetStart ? targetStart : today;
  const daysLeft2027 = Math.max(0, Math.ceil((targetEnd - refStart) / 86400000));
  const pctLeft = today < targetStart ? 100 : Math.max(0, Math.min(100, Math.round((daysLeft2027 / 365) * 100)));
  let saturdays = 0;
  for (let d = new Date(refStart); d <= targetEnd; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 6) saturdays += 1;
  }
  const flagshipDays = flagshipGoal?.deadline ? Math.max(0, Math.ceil((new Date(`${flagshipGoal.deadline}T00:00:00`) - today) / 86400000)) : daysLeft2027;
  return { daysLeft2027, pctLeft, saturdays, flagshipTitle: flagshipGoal?.title || '2027 Mission', flagshipDays, isPre2027: today < targetStart };
}

export function computeSeasonRank(state, disc) {
  const closed = (state.todos || []).filter((t) => t.completed).length + (state.meta?.archivedTodos || []).length;
  const focusHrs = Math.floor(Number(state.meta?.totalFocusMinutes || 0) / 60);
  const goalsPct = (state.goals || []).length
    ? state.goals.reduce((s, g) => s + Math.min(1, Number(g.current || 0) / Math.max(1, Number(g.target || 1))), 0) / state.goals.length
    : 0;
  const workouts = (state.meta?.workouts || []).length;
  const xp = closed * 25 + focusHrs * 40 + workouts * 30 + (disc?.saved30 || 0) * 20 + Math.round(goalsPct * 500);
  const tiers = [
    { name: 'Year Zero', min: 0 },
    { name: 'Vigilante', min: 300 },
    { name: 'Detective', min: 800 },
    { name: 'Dark Knight', min: 1600 },
    { name: 'Gotham Legend', min: 3000 }
  ];
  let cur = tiers[0], next = tiers[1];
  for (let i = 0; i < tiers.length; i++) {
    if (xp >= tiers[i].min) { cur = tiers[i]; next = tiers[i + 1] || null; }
  }
  const pct = next ? Math.min(100, Math.round(((xp - cur.min) / (next.min - cur.min)) * 100)) : 100;
  const q = Math.floor(new Date().getMonth() / 3) + 1;
  return { xp, rank: cur.name, nextRank: next?.name || 'Max Rank', pct, season: `Q${q}` };
}

export function renderBossFightView(state, esc, daysUntil) {
  return `
    <div class="grid grid-cols-1 gap-4 fade-in">
      ${(state.goals || []).map((g) => {
        const target = Math.max(1, Number(g.target || 1));
        const cur = Math.min(target, Number(g.current || 0));
        const hpLeft = Math.max(0, Number((target - cur).toFixed(1)));
        const hpPct = Math.max(0, Math.min(100, Math.round((hpLeft / target) * 100)));
        const dmgPct = 100 - hpPct;
        const dLeft = g.deadline ? Math.max(1, daysUntil(g.deadline)) : 180;
        const dailyNeeded = hpLeft > 0 ? (hpLeft / dLeft).toFixed(2) : '0';
        const defeated = hpLeft <= 0;
        return `
          <article class="panel p-5 space-y-3" style="border-left:3px solid ${defeated ? 'var(--ok)' : 'var(--crimson)'};">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="mono text-[10px] uppercase tracking-[0.2em] ${defeated ? 'text-[var(--ok)]' : 'text-[var(--crimson)]'}">${defeated ? 'Boss Defeated' : 'Active Boss Fight'}</p>
                <h3 class="display text-xl font-bold text-[var(--text)] mt-0.5">${esc(g.title)}</h3>
              </div>
              <div class="text-right">
                <p class="display text-2xl font-bold ${defeated ? 'text-[var(--ok)]' : 'text-[var(--amber)]'}">${hpLeft} <span class="mono text-xs text-[var(--text-dim)]">/ ${target} HP</span></p>
                <p class="mono text-[10px] text-[var(--text-dim)]">${defeated ? 'Victory achieved' : `Need ${dailyNeeded} ${esc(g.unit || 'pts')}/day (${dLeft}d)`}</p>
              </div>
            </div>
            <div class="w-full h-3.5 rounded-full bg-[var(--card-soft)] border border-[var(--line)] overflow-hidden">
              <div class="h-full transition-all duration-500" style="width:${hpPct}%;background:${defeated ? 'var(--ok)' : 'linear-gradient(90deg, #ef4444, #f59e0b)'};"></div>
            </div>
            <div class="flex items-center justify-between mono text-[10.5px] text-[var(--text-sec)]">
              <span>Remaining HP: <strong class="text-[var(--amber)]">${hpPct}%</strong> · Progress: <strong class="text-[var(--ok)]">${dmgPct}%</strong></span>
              <div class="flex items-center gap-1.5">
                <button data-step-goal="${g.id}" data-delta="${target > 50 ? 5 : 1}" title="Deal progress damage to this goal" class="btn-primary px-3 py-1 text-[11px]">Strike (+${target > 50 ? 5 : 1} ${esc(g.unit || '')})</button>
                <button data-edit-goal="${g.id}" title="Edit this goal’s target, deadline & notes" class="btn-util px-2.5 py-1 text-[11px]">Details</button>
              </div>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

export function renderHabitStacksPanel(state, todayKey, esc, ICONS) {
  const stacks = state.meta?.habitStacks || [];
  return `
    <section class="panel p-4 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Domino Chains</p>
          <h3 class="display text-sm font-bold uppercase text-[var(--text)] flex items-center gap-2">Habit Stacks ${infoBtn('prog-stacks')}</h3>
        </div>
        <button id="btn-add-stack" title="Create a new domino habit chain" class="btn-secondary px-2.5 py-1 text-xs">+ Stack</button>
      </div>
      ${infoBox('prog-stacks')}
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${stacks.map((stk) => {
          const steps = stk.steps || [];
          const doneN = steps.filter((s) => s.doneDate === todayKey).length;
          return `
            <div class="panel-inset p-3 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-[var(--text)]">${esc(stk.name)}</span>
                <div class="flex items-center gap-2">
                  <span class="chip" style="color:${doneN === steps.length && steps.length ? 'var(--ok)' : 'var(--amber)'};">${doneN}/${steps.length}</span>
                  <button data-del-stack="${stk.id}" title="Delete this habit stack" class="btn-icon btn-icon-danger p-0.5">${ICONS.x}</button>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                ${steps.map((s, idx) => {
                  const on = s.doneDate === todayKey;
                  return `<button type="button" data-toggle-stack-step="${stk.id}" data-step-id="${s.id}" title="Toggle this step complete for today" class="px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer transition ${on ? 'bg-[var(--amber)] border-[var(--amber)] text-[var(--ink-on-amber)]' : 'bg-[var(--card-soft)] border-[var(--line)] text-[var(--text-sec)] hover:border-[var(--amber-line)]'}">${on ? '✓ ' : ''}${esc(s.label)}</button>${idx < steps.length - 1 ? `<span class="mono text-[10px] text-[var(--text-dim)]">→</span>` : ''}`;
                }).join('')}
              </div>
            </div>
          `;
        }).join('') || `<div class="flex flex-wrap items-center justify-between gap-2 col-span-full"><p class="mono text-xs text-[var(--text-dim)]">Chain triggers into effortless habits.</p><div class="flex gap-1.5"><button type="button" data-seed-stack="morning" class="btn-util px-2.5 py-1 text-[10.5px]">+ Morning Ignition</button><button type="button" data-seed-stack="evening" class="btn-util px-2.5 py-1 text-[10.5px]">+ Evening Shutdown</button></div></div>`}
      </div>
    </section>
  `;
}

export function renderVaultView(state, disc, todayKey, esc, ICONS) {
  const sr = computeSeasonRank(state, disc);
  const capsules = [...(state.meta?.capsules || [])].sort((a, b) => (a.unlockDate || '').localeCompare(b.unlockDate || ''));
  const decisions = [...(state.meta?.decisions || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const resolved = decisions.filter((d) => d.outcome === 'right' || d.outcome === 'wrong');
  const calPct = resolved.length ? Math.round((resolved.filter((d) => d.outcome === 'right').length / resolved.length) * 100) : null;

  // Skill Tree nodes unlocked honestly from real state!
  const focusHrs = Number(state.meta?.totalFocusMinutes || 0) / 60;
  const runGoal = (state.goals || []).find((g) => g.kind === 'running' || /run|marathon/i.test(g.title));
  const bookGoal = (state.goals || []).find((g) => g.kind === 'books' || /book/i.test(g.title));
  const appGoal = (state.goals || []).find((g) => g.kind === 'standard' || /app|launch/i.test(g.title));
  const branches = [
    { name: 'Body', nodes: [['Base', true], ['50 km', Number(runGoal?.current || 0) >= 50], ['150 km', Number(runGoal?.current || 0) >= 150], ['Half Marathon', Number(runGoal?.current || 0) >= Number(runGoal?.target || 320)]] },
    { name: 'Mind', nodes: [['Reader', Number(bookGoal?.current || 0) >= 1], ['3 Books', Number(bookGoal?.current || 0) >= 3], ['6 Books', Number(bookGoal?.current || 0) >= 6], ['12 Books', Number(bookGoal?.current || 0) >= 12]] },
    { name: 'Build', nodes: [['Idea', true], ['MVP', Number(appGoal?.current || 0) >= 3], ['Beta', Number(appGoal?.current || 0) >= 5], ['Shipped', Number(appGoal?.current || 0) >= Number(appGoal?.target || 7)]] },
    { name: 'Discipline', nodes: [['1h Focus', focusHrs >= 1], ['10h Focus', focusHrs >= 10], ['7d Chain', (disc?.chain || 0) >= 7], ['30d Iron', (disc?.chain || 0) >= 30]] }
  ];

  return `
    <div class="space-y-4 fade-in">
      <!-- 90-Day Seasons & Rank + Keepsake / Wrapped Actions -->
      <section class="panel p-5 flex flex-wrap items-center justify-between gap-4">
        <div class="space-y-1 flex-1 min-w-[220px]">
          <p class="mono text-[10px] uppercase tracking-[0.18em] text-[var(--amber)]">${sr.season} 2027 Season · Rank Progression</p>
          <h2 class="display text-2xl font-bold text-[var(--text)]">${esc(sr.rank)} <span class="mono text-xs font-normal text-[var(--text-dim)]">· ${sr.xp} XP</span></h2>
          <div class="bar-track max-w-md h-2"><div class="bar-fill" style="width:${sr.pct}%;background:var(--amber);"></div></div>
          <p class="mono text-[10px] text-[var(--text-dim)]">${sr.pct}% to ${esc(sr.nextRank)}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button id="btn-wrapped" title="View printable monthly progress poster" class="btn-habit-go px-3.5 py-2 text-xs">Monthly Wrapped</button>
          <button id="btn-casefile" title="Generate printable 2027 annual report (PDF)" class="btn-primary px-3.5 py-2 text-xs">2027 Case File (PDF)</button>
          <button id="btn-backups-modal" title="Browse and restore automatic 30-day snapshots" class="btn-secondary px-3 py-2 text-xs">Backups</button>
          <button id="btn-quickadd-info" title="Setup phone/CLI webhook for instant capture" class="btn-secondary px-3 py-2 text-xs">Phone API</button>
        </div>
      </section>

      <!-- Branching Skill Tree -->
      <section class="panel p-4 space-y-3">
        <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Real-Life Skill Tree</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          ${branches.map((br) => `
            <div class="panel-inset p-3 space-y-2">
              <p class="mono text-[10.5px] uppercase tracking-wider text-[var(--amber)] font-semibold">${br.name}</p>
              <div class="flex flex-col gap-1.5">
                ${br.nodes.map(([lbl, unlocked], i) => `
                  <div class="flex items-center gap-2 text-xs">
                    <span class="w-4 h-4 rounded-full border inline-flex items-center justify-center text-[9px] shrink-0 ${unlocked ? 'bg-[var(--amber)] border-[var(--amber)] text-[var(--ink-on-amber)] font-bold' : 'border-[var(--line-strong)] text-[var(--text-dim)]'}">${unlocked ? '✓' : i + 1}</span>
                    <span class="${unlocked ? 'text-[var(--text)] font-medium' : 'text-[var(--text-dim)]'}">${esc(lbl)}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <!-- Time-Capsule Vault -->
        <section class="panel p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Future-Self Time Capsules</h3>
              <p class="mono text-[10px] text-[var(--text-dim)]">Sealed until unlock date arrives.</p>
            </div>
            <button id="btn-add-capsule" title="Write a sealed letter locked until a future date" class="btn-secondary px-2.5 py-1 text-xs">+ Seal Letter</button>
          </div>
          <div class="space-y-2 max-h-[260px] overflow-y-auto scroll-thin">
            ${capsules.map((c) => {
              const unlocked = todayKey >= (c.unlockDate || '2027-12-31');
              return `
                <div class="panel-inset p-3 space-y-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-semibold text-[var(--text)]">${unlocked ? '🔓 ' : '🔒 '}${esc(c.title)}</span>
                    <div class="flex items-center gap-1.5">
                      <span class="mono text-[10px] ${unlocked ? 'text-[var(--ok)]' : 'text-[var(--amber)]'}">${unlocked ? 'Unlocked' : `Opens ${c.unlockDate}`}</span>
                      <button data-del-capsule="${c.id}" title="Delete this time capsule" class="btn-icon btn-icon-danger p-0.5">${ICONS.x}</button>
                    </div>
                  </div>
                  <p class="text-xs ${unlocked ? 'text-[var(--text-sec)]' : 'text-[var(--text-dim)] select-none blur-[4px]'} leading-relaxed">${esc(c.body)}</p>
                </div>
              `;
            }).join('') || `<p class="mono text-xs text-[var(--text-dim)] py-4">No sealed letters yet. Write one to yourself on Dec 31, 2027.</p>`}
          </div>
        </section>

        <!-- Decision Journal & Calibration -->
        <section class="panel p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Decision Journal</h3>
              <p class="mono text-[10px] text-[var(--text-dim)]">${calPct !== null ? `Calibration: ${calPct}% right (${resolved.length} scored)` : 'Log predictions & score later'}</p>
            </div>
            <button id="btn-add-decision" title="Log a decision with confidence % to calibrate later" class="btn-secondary px-2.5 py-1 text-xs">+ Decision</button>
          </div>
          <div class="space-y-2 max-h-[260px] overflow-y-auto scroll-thin">
            ${decisions.map((d) => `
              <div class="panel-inset p-3 space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="text-xs font-semibold text-[var(--text)]">${esc(d.decision)}</p>
                    <p class="mono text-[10px] text-[var(--text-dim)]">${d.date} · ${d.confidence}% conf${d.revisitDate ? ` · revisit ${d.revisitDate}` : ''}</p>
                  </div>
                  <button data-del-decision="${d.id}" title="Delete this decision record" class="btn-icon btn-icon-danger p-0.5 shrink-0">${ICONS.x}</button>
                </div>
                ${d.expected ? `<p class="text-[11px] text-[var(--text-sec)]">${esc(d.expected)}</p>` : ''}
                <div class="flex items-center gap-1.5">
                  <button data-score-dec="${d.id}" data-outcome="right" title="Mark this decision as right" class="px-2 py-0.5 rounded text-[10px] mono border cursor-pointer ${d.outcome === 'right' ? 'bg-[var(--ok)]/20 border-[var(--ok)] text-[var(--ok)]' : 'border-[var(--line)] text-[var(--text-dim)]'}">Right</button>
                  <button data-score-dec="${d.id}" data-outcome="wrong" title="Mark this decision as wrong" class="px-2 py-0.5 rounded text-[10px] mono border cursor-pointer ${d.outcome === 'wrong' ? 'bg-[var(--crimson-soft)] border-[var(--crimson)] text-[var(--crimson)]' : 'border-[var(--line)] text-[var(--text-dim)]'}">Wrong</button>
                </div>
              </div>
            `).join('') || `<p class="mono text-xs text-[var(--text-dim)] py-4">Track big bets and verify whether your instincts were right 90 days later.</p>`}
          </div>
        </section>
      </div>
    </div>
  `;
}

export function openWrappedModal({ state, disc, esc }) {
  const sr = computeSeasonRank(state, disc);
  const focusHrs = (Number(state.meta?.totalFocusMinutes || 0) / 60).toFixed(1);
  const books = (state.goals || []).find((g) => g.kind === 'books')?.current || 0;
  const km = (state.goals || []).find((g) => g.kind === 'running')?.current || 0;
  const wins = (state.reviews || []).flatMap((r) => (r.wentWell || []).map((w) => w.text)).slice(0, 4);
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div id="wr-bg" class="fixed inset-0 z-50 flex items-center justify-center p-4" style="background:rgba(0,0,0,0.75);backdrop-filter:blur(8px);">
      <div class="panel w-full max-w-md p-6 space-y-5 fade-in text-center" style="border:1.5px solid var(--amber);background:radial-gradient(circle at 50% 0%, var(--amber-soft), var(--glass-strong) 70%);">
        <p class="mono text-[10px] uppercase tracking-[0.26em] text-[var(--amber)]">Batcomputer · Wrapped Report</p>
        <h2 class="display text-3xl font-bold text-[var(--text)]">${esc(new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))}</h2>
        <div class="grid grid-cols-2 gap-3 text-left">
          <div class="panel-inset p-3"><p class="mono text-[9.5px] text-[var(--text-dim)] uppercase">Rank</p><p class="display text-lg font-bold text-[var(--amber)]">${esc(sr.rank)}</p></div>
          <div class="panel-inset p-3"><p class="mono text-[9.5px] text-[var(--text-dim)] uppercase">Focus Hours</p><p class="display text-lg font-bold text-[var(--text)]">${focusHrs}h</p></div>
          <div class="panel-inset p-3"><p class="mono text-[9.5px] text-[var(--text-dim)] uppercase">30d Integrity</p><p class="display text-lg font-bold text-[var(--ok)]">${disc.integrityPct}%</p></div>
          <div class="panel-inset p-3"><p class="mono text-[9.5px] text-[var(--text-dim)] uppercase">Run / Books</p><p class="display text-lg font-bold text-[var(--text)]">${km} km · ${books}b</p></div>
        </div>
        ${wins.length ? `<div class="text-left space-y-1"><p class="mono text-[10px] uppercase text-[var(--text-dim)]">Top Wins</p>${wins.map((w) => `<p class="text-xs text-[var(--text-sec)]">• ${esc(w)}</p>`).join('')}</div>` : ''}
        <div class="flex gap-2">
          <button id="wr-print" class="btn-secondary flex-1 py-2 text-xs">Print Poster</button>
          <button id="wr-close" class="btn-primary flex-1 py-2 text-xs">Close</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('wr-close').onclick = () => { root.innerHTML = ''; };
  document.getElementById('wr-print').onclick = () => window.print();
}

export function openCaseFileModal({ state, disc, esc }) {
  const sr = computeSeasonRank(state, disc);
  const journal = Object.entries(state.meta?.dailyJournal || {}).sort(([a], [b]) => b.localeCompare(a)).slice(0, 10);
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div id="cf-bg" class="fixed inset-0 z-50 flex items-center justify-center p-4" style="background:rgba(0,0,0,0.75);backdrop-filter:blur(8px);">
      <div class="panel w-full max-w-2xl max-h-[88vh] overflow-y-auto scroll-thin p-7 space-y-5 fade-in">
        <div class="flex items-start justify-between border-b border-[var(--line)] pb-4">
          <div>
            <p class="mono text-[10px] uppercase tracking-[0.26em] text-[var(--amber)]">Wayne Enterprises Archive · Confidential</p>
            <h2 class="display text-3xl font-bold text-[var(--text)] mt-1">2027 Annual Case File</h2>
          </div>
          <button id="cf-x" class="btn-secondary px-3 py-1.5 text-xs">Close</button>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div class="panel-inset p-3"><p class="mono text-[10px] text-[var(--text-dim)]">Rank / XP</p><p class="display text-lg font-bold text-[var(--amber)]">${esc(sr.rank)} · ${sr.xp}</p></div>
          <div class="panel-inset p-3"><p class="mono text-[10px] text-[var(--text-dim)]">Shipped Tasks</p><p class="display text-lg font-bold text-[var(--text)]">${(state.meta?.archivedTodos || []).length + state.todos.filter((t) => t.completed).length}</p></div>
          <div class="panel-inset p-3"><p class="mono text-[10px] text-[var(--text-dim)]">30d Integrity</p><p class="display text-lg font-bold text-[var(--ok)]">${disc.integrityPct}%</p></div>
        </div>
        <div class="space-y-2">
          <p class="mono text-[10.5px] uppercase tracking-wider text-[var(--amber)]">Goals Ledger</p>
          ${(state.goals || []).map((g) => `<div class="panel-inset px-3 py-2 flex justify-between text-xs"><span class="font-medium text-[var(--text)]">${esc(g.title)}</span><span class="mono text-[var(--amber)]">${g.current}/${g.target} ${esc(g.unit || '')}</span></div>`).join('')}
        </div>
        <div class="space-y-1.5">
          <p class="mono text-[10.5px] uppercase tracking-wider text-[var(--amber)]">Highlighted Journal Lines</p>
          ${journal.map(([dk, txt]) => `<p class="text-xs text-[var(--text-sec)]"><span class="mono text-[var(--amber)] mr-2">${dk}</span>${esc(txt)}</p>`).join('') || `<p class="mono text-xs text-[var(--text-dim)]">No journal lines logged yet.</p>`}
        </div>
        <div class="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
          <button id="cf-print" class="btn-primary px-4 py-2 text-xs">Print / Save as PDF</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('cf-x').onclick = () => { root.innerHTML = ''; };
  document.getElementById('cf-print').onclick = () => window.print();
}
