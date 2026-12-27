import {
  isoDate, parseIso, addDays, getMonday, getWeekKey, getWeekDays,
  formatShortDate, formatLongDate, daysUntil, uid, esc, formatTimer,
  svgRing, svgAreaChart, ICONS, timeToCutoff
} from './utils.js';
import { SyncClient } from './api.js';
import { Holo3D } from './holo3d.js';
import { buildSeedData } from './seed.js';
import { getHourlyQuote } from './quotes.js';

let quoteOffset = 0;
let lastQuoteHour = Math.floor(Date.now() / 3_600_000);
setInterval(() => {
  const curHour = Math.floor(Date.now() / 3_600_000);
  if (curHour !== lastQuoteHour) {
    lastQuoteHour = curHour;
    quoteOffset = 0;
  }
  const q = getHourlyQuote(quoteOffset);
  const qt = document.getElementById('hourly-quote-text');
  const qs = document.getElementById('hourly-quote-src');
  const qm = document.getElementById('hourly-quote-meta');
  if (qt) qt.textContent = `“${q.text}”`;
  if (qs) qs.textContent = `— ${q.source}`;
  if (qm) qm.textContent = `#${q.index}/${q.total} · next in ${q.minsLeft}m`;
}, 60_000);

const THEME_KEY = 'batcomputer_2027_theme';

let state = buildSeedData();
let syncInfo = { status: 'local', label: 'Local mode', pending: 0 };
let activeTab = 'overview';
let todoView = 'list'; // 'list' | 'board'
let todoFilter = 'all';
let todoSearch = '';
let habitWeekOffset = 0;
let calMonthOffset = 0;
let selectedCalDate = isoDate(new Date());
let selectedReviewId = null;
let groceryView = 'list'; // 'list' | 'aisles'
let groceryFilter = 'all';
let groceryCat = 'All';
let holoFullscreen = false;
let dragTodoId = null;

// Multi-step Undo Stack
const undoStack = [];
function pushUndo(label, undoFn) {
  undoStack.push({ label, undoFn });
  if (undoStack.length > 20) undoStack.shift();
}
async function performUndo() {
  const entry = undoStack.pop();
  if (!entry) { toast('Nothing to undo'); return; }
  await entry.undoFn();
  toast(`Undid: ${entry.label}`);
  render();
}

// Focus Timer
const FOCUS_MODES = {
  focus25: { label: '25m focus', mins: 25 },
  deep50: { label: '50m deep work', mins: 50 },
  break5: { label: '5m break', mins: 5 },
  break15: { label: '15m reset', mins: 15 }
};
const focus = { open: false, minimized: false, mode: 'focus25', durationSec: 1500, remainingSec: 1500, running: false, todoId: null, timer: null };

// Command Palette
let cmdOpen = false, cmdQuery = '', cmdIndex = 0;

const holo = new Holo3D();
const sync = new SyncClient((info) => {
  syncInfo = info;
  const pill = document.getElementById('sync-pill');
  if (pill) pill.innerHTML = syncPillInner();
});

// ---------- Domain Helpers ----------
function isHabitDone(h, key) {
  return Number((h.logs || {})[key] || 0) >= Number(h.target || 1);
}

function streaks(h) {
  const logs = h.logs || {};
  const doneKeys = Object.keys(logs).filter((k) => isHabitDone(h, k)).sort();
  let cur = 0;
  let d = new Date(); d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (!isHabitDone(h, isoDate(d))) d = addDays(d, -1);
  while (isHabitDone(h, isoDate(d))) { cur += 1; d = addDays(d, -1); }
  let best = 0, run = 0, prev = null;
  for (const k of doneKeys) {
    const dt = parseIso(k);
    run = prev && Math.round((dt - prev) / 86400000) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = dt;
  }
  return { current: cur, best: Math.max(best, cur) };
}

function todoStatus(t) {
  if (t.completed) return 'done';
  return t.status === 'in_progress' ? 'in_progress' : 'todo';
}

function computeStats() {
  const totalTodos = state.todos.length;
  const doneTodos = state.todos.filter((t) => t.completed).length;
  const todoPct = totalTodos ? Math.round((doneTodos / totalTodos) * 100) : 0;

  const todayKey = isoDate(new Date());
  const elapsed = getWeekDays(0).filter((x) => x.key <= todayKey);
  const denom = state.habits.length * Math.max(1, elapsed.length);
  let hits = 0;
  state.habits.forEach((h) => elapsed.forEach((x) => { if (isHabitDone(h, x.key)) hits += 1; }));
  const habitPct = denom ? Math.round((hits / denom) * 100) : 0;

  const goalPct = state.goals.length
    ? Math.round(state.goals.reduce((s, g) => s + Math.min(100, (Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100), 0) / state.goals.length)
    : 0;

  const bestStreak = state.habits.reduce((m, h) => Math.max(m, streaks(h).current), 0);
  return { totalTodos, doneTodos, todoPct, habitPct, goalPct, bestStreak, overall: Math.round(todoPct * 0.35 + habitPct * 0.35 + goalPct * 0.30) };
}

function getNonNegotiable() {
  const pinnedId = state.meta?.nonNegotiableId;
  if (pinnedId) {
    const found = state.todos.find((t) => t.id === pinnedId);
    if (found) return found;
  }
  return state.todos
    .filter((t) => !t.completed)
    .sort((a, b) => ({ critical: 0, high: 1, standard: 2 }[a.priority] ?? 2) - ({ critical: 0, high: 1, standard: 2 }[b.priority] ?? 2))[0] || null;
}

async function setNonNegotiable(id) {
  state.meta = { ...(state.meta || {}), nonNegotiableId: id };
  render();
  await sync.send('PATCH', '/api/meta', { nonNegotiableId: id }, state);
  toast('Locked as tonight’s Non-Negotiable');
}

function computeVulnerabilities() {
  const todayKey = isoDate(new Date());
  const cutoff = timeToCutoff(23, 0);
  const issues = [];

  const nn = getNonNegotiable();
  if (nn && !nn.completed) {
    issues.push({ severity: 'high', label: `Non-Negotiable open: ${nn.title}`, action: 'focus', id: nn.id, cta: 'Focus' });
  }

  const urgentOpen = state.todos.filter((t) => !t.completed && t.priority === 'critical').length;
  if (urgentOpen > 0) {
    issues.push({ severity: 'critical', label: `${urgentOpen} urgent directive${urgentOpen > 1 ? 's' : ''} unresolved tonight`, action: 'tab', tab: 'today', cta: 'Open' });
  }

  state.habits.forEach((h) => {
    const val = Number((h.logs || {})[todayKey] || 0);
    if (val < Number(h.target || 1)) {
      const s = streaks(h).current;
      issues.push({
        severity: s > 0 ? 'critical' : 'warn',
        label: s > 0 ? `${h.name} (${s}d streak at risk — ${val}/${h.target} ${h.unit})` : `${h.name} incomplete (${val}/${h.target} ${h.unit})`,
        action: 'habit',
        id: h.id,
        delta: h.step || 1,
        cta: `+${h.step || 1}`
      });
    }
  });

  if (cutoff.passed) {
    issues.push({ severity: 'critical', label: 'Past 23:00 sleep cutoff — close session and recover', action: 'audit', cta: 'Audit' });
  }

  const verdict = issues.length === 0
    ? 'Zero exposures. Standard met.'
    : issues.some((i) => i.severity === 'critical')
      ? `${issues.length} exposure${issues.length > 1 ? 's' : ''} open. Fix tonight.`
      : `${issues.length} gap${issues.length > 1 ? 's' : ''} remaining before 23:00.`;

  return { issues, verdict, cutoff };
}

function openNightlyAuditModal() {
  const todayKey = isoDate(new Date());
  const nn = getNonNegotiable();
  const missed = state.habits.filter((h) => !isHabitDone(h, todayKey));
  const openTasks = state.todos.filter((t) => !t.completed);
  openModal({
    title: 'Nightly Shutdown Audit',
    submitLabel: 'Commit Debrief',
    maxWidth: 'max-w-lg',
    bodyHtml: `
      <div class="panel-inset p-3.5 space-y-1">
        <p class="mono text-[10px] uppercase tracking-widest text-[var(--crimson)]">Non-Negotiable Check</p>
        <p class="text-sm font-medium">${nn ? esc(nn.title) : 'None locked today.'}</p>
        <p class="mono text-xs ${nn?.completed ? 'text-[var(--ok)]' : 'text-[var(--amber)]'}">${nn ? (nn.completed ? 'STATUS: EXECUTED' : 'STATUS: INCOMPLETE — NO EXCUSES') : 'Pick one before tomorrow.'}</p>
      </div>
      <div class="space-y-1.5">
        <p class="mono text-[10px] uppercase tracking-widest text-[var(--text-dim)]">Missed Today (${missed.length})</p>
        ${missed.length ? missed.map((h) => `<div class="panel-inset px-3 py-2 flex items-center justify-between text-xs">
          <span>${esc(h.name)} (${Number((h.logs || {})[todayKey] || 0)}/${h.target} ${esc(h.unit)})</span>
          <span class="mono text-[var(--crimson)]">EXPOSED</span>
        </div>`).join('') : `<p class="mono text-xs text-[var(--ok)]">All protocols closed.</p>`}
      </div>
      <label class="block mono text-[10px] uppercase tracking-widest text-[var(--text-dim)]">Tomorrow’s Single Non-Negotiable
        <select name="nextId" class="field w-full px-2.5 py-2 text-xs mt-1.5">
          <option value="">Keep current</option>
          ${openTasks.map((t) => `<option value="${esc(t.id)}" ${t.id === state.meta?.nonNegotiableId ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}
        </select>
      </label>
      <label class="block mono text-[10px] uppercase tracking-widest text-[var(--text-dim)]">Root Cause / One Lesson (No Excuses)
        <textarea name="lesson" rows="2" placeholder="What caused today’s miss? How do you prevent it tomorrow?" class="field w-full p-2.5 text-xs mt-1.5"></textarea>
      </label>
    `,
    onSubmit: async (fd) => {
      const nextId = String(fd.get('nextId') || '');
      const lesson = String(fd.get('lesson') || '').trim();
      if (nextId) {
        state.meta = { ...(state.meta || {}), nonNegotiableId: nextId };
        await sync.send('PATCH', '/api/meta', { nonNegotiableId: nextId }, state);
      }
      if (lesson) {
        const latest = [...state.reviews].sort((a, b) => (b.weekKey || '').localeCompare(a.weekKey || ''))[0];
        if (latest) {
          latest.didntGoWell = latest.didntGoWell || [];
          latest.didntGoWell.unshift({ id: uid('ri'), text: `[${todayKey}] ${lesson}` });
          await sync.send('PATCH', `/api/reviews/${latest.id}`, { didntGoWell: latest.didntGoWell }, state);
        }
      }
      render();
      toast('Nightly audit logged. Lights out by 23:00.');
    }
  });
}

function goalPaceText(g) {
  const target = Math.max(1, Number(g.target || 1));
  const cur = Math.max(0, Number(g.current || 0));
  if (cur >= target) return 'Completed';
  const rem = Number((target - cur).toFixed(1));
  const dLeft = daysUntil(g.deadline);
  if (dLeft === null) return `${rem} ${g.unit || ''} left`;
  if (dLeft <= 0) return `${rem} ${g.unit || ''} left · past due`;
  const mLeft = Math.max(0.1, dLeft / 30.4);
  const wLeft = Math.max(0.1, dLeft / 7);
  return rem / mLeft >= 0.8 && target <= 24
    ? `Need ${(rem / mLeft).toFixed(1)} ${g.unit || ''}/mo`
    : `Need ${(rem / wLeft).toFixed(1)} ${g.unit || ''}/wk`;
}

// ---------- UI Chrome ----------
function toast(msg, { tone = 'default', undoable = false } = {}) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  const border = tone === 'urgent' ? 'var(--urgent)' : tone === 'ok' ? 'var(--ok)' : 'var(--border-strong)';
  el.className = 'panel px-3.5 py-2.5 flex items-center gap-3 text-xs fade-in';
  el.style.borderColor = border;
  el.style.boxShadow = 'var(--shadow-md)';
  el.innerHTML = `<span>${esc(msg)}</span>${undoable ? `<button class="text-[var(--accent)] font-semibold hover:underline cursor-pointer">Undo</button>` : ''}`;
  if (undoable) {
    el.querySelector('button').onclick = async () => { el.remove(); await performUndo(); };
  }
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.18s ease';
    setTimeout(() => el.remove(), 200);
  }, undoable ? 4500 : 2400);
}

function syncPillInner() {
  const dot = syncInfo.status === 'atlas' ? 'var(--ok)' : syncInfo.status === 'pending' ? 'var(--accent)' : syncInfo.status === 'offline' ? 'var(--urgent)' : 'var(--info)';
  return `<span class="w-1.5 h-1.5 rounded-full" style="background:${dot};"></span><span>${esc(syncInfo.label)}</span>`;
}

function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
}
function toggleTheme() {
  applyTheme((document.documentElement.getAttribute('data-theme') || 'dark') === 'dark' ? 'light' : 'dark');
  render();
}

function priorityPill(p) {
  if (p === 'critical') return `<span class="px-1.5 py-0.5 text-[10px] mono uppercase tracking-wider font-semibold" style="background:var(--crimson-soft);color:var(--crimson);border:1px solid var(--crimson-line);">Urgent</span>`;
  if (p === 'high') return `<span class="px-1.5 py-0.5 text-[10px] mono uppercase tracking-wider font-semibold" style="background:var(--amber-soft);color:var(--amber);border:1px solid var(--amber-line);">High</span>`;
  return `<span class="px-1.5 py-0.5 text-[10px] mono uppercase tracking-wider text-[var(--text-dim)]" style="border:1px solid var(--hairline);">Normal</span>`;
}

let railCollapsed = localStorage.getItem('batcomputer_rail_collapsed') === '1';

// ---------- Left Command Rail (Desktop) + Mobile Bottom Dock ----------
function renderHeader() {
  const st = computeStats();
  const theme = document.documentElement.getAttribute('data-theme') || 'dark';
  const openTodos = state.todos.filter((t) => !t.completed).length;
  const openGroc = state.groceries.filter((g) => !g.checked).length;
  const cutoff = timeToCutoff(23, 0);

  const groups = [
    {
      title: 'Command',
      items: [
        { id: 'overview', num: '01', label: 'Overview', short: 'Home', icon: ICONS.overview },
        { id: 'training', num: '02', label: 'Training', short: 'Train', icon: ICONS.shield }
      ]
    },
    {
      title: 'Execution',
      items: [
        { id: 'today', num: '03', label: 'Today', short: 'Today', icon: ICONS.today, count: openTodos || '' },
        { id: 'calendar', num: '04', label: 'Calendar', short: 'Cal', icon: ICONS.calendar },
        { id: 'habits', num: '05', label: 'Habits', short: 'Habits', icon: ICONS.habits, count: st.bestStreak ? `${st.bestStreak}d` : '' }
      ]
    },
    {
      title: 'Archive',
      items: [
        { id: 'goals', num: '06', label: 'Goals', short: 'Goals', icon: ICONS.goals, count: `${st.goalPct}%` },
        { id: 'review', num: '07', label: 'Review', short: 'Review', icon: ICONS.review },
        { id: 'groceries', num: '08', label: 'Groceries', short: 'Supply', icon: ICONS.groceries, count: openGroc || '' }
      ]
    }
  ];
  const allTabs = groups.flatMap((g) => g.items);

  return `
    <aside class="cmd-rail ${railCollapsed ? 'collapsed' : ''}" aria-label="Batcomputer navigation">
      <div class="space-y-6">
        <button data-tab="overview" class="rail-brand flex items-center gap-3 w-full text-left cursor-pointer px-1">
          <div class="w-10 h-9 shrink-0 rounded-lg flex items-center justify-center border border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)]">
            ${ICONS.bat}
          </div>
          <div class="rail-meta min-w-0">
            <div class="display text-base font-bold tracking-[0.14em] leading-none text-[var(--text)]">Batcomputer</div>
            <div class="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--text-dim)] mt-1 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-[var(--crimson)] pulse-red"></span>
              <span>Oracle · 2027</span>
            </div>
          </div>
        </button>

        <nav class="space-y-5">
          ${groups.map((g) => `
            <div>
              <p class="rail-group-title">${g.title}</p>
              <div class="space-y-0.5">
                ${g.items.map((t) => `
                  <button data-tab="${t.id}" class="rail-item ${activeTab === t.id ? 'active' : ''}" title="${t.label}">
                    <span class="rail-num">${t.num}</span>
                    <span class="rail-icon shrink-0">${t.icon}</span>
                    <span class="rail-label">${t.label}</span>
                    ${t.count !== undefined && t.count !== '' ? `<span class="rail-badge">${t.count}</span>` : ''}
                  </button>
                `).join('')}
              </div>
            </div>
          `).join('')}
        </nav>
      </div>

      <div class="space-y-2.5 pt-4 border-t border-[var(--line)]">
        <div class="rail-meta px-2.5 py-2 rounded-lg bg-[rgba(255,255,255,0.03)] border border-[var(--line-soft)] space-y-1">
          <div class="flex justify-between mono text-[9.5px] uppercase tracking-wider">
            <span class="text-[var(--text-dim)]">Cutoff 23:00</span>
            <span class="${cutoff.passed ? 'text-[var(--crimson)]' : 'text-[var(--amber)]'}">${esc(cutoff.label)}</span>
          </div>
          <p class="mono text-[9.5px] text-[var(--text-dim)]">${esc(formatLongDate(new Date()))}</p>
        </div>

        <button id="btn-cmd" class="btn-secondary w-full px-2.5 py-2 text-[11px] flex items-center justify-between gap-2" title="Command palette (Ctrl+K)">
          <span class="flex items-center gap-2">${ICONS.search}<span class="rail-label">Command</span></span>
          <kbd class="rail-meta mono text-[10px] text-[var(--text-dim)]">⌘K</kbd>
        </button>

        <button id="btn-focus" class="btn-secondary w-full px-2.5 py-2 text-[11px] flex items-center justify-center gap-2 ${focus.running ? 'text-[var(--amber)] border-[var(--amber-line)]' : ''}" title="Focus timer">
          ${ICONS.timer}
          <span class="rail-label mono">${focus.running ? formatTimer(focus.remainingSec) : 'Focus Timer'}</span>
        </button>

        <div class="flex items-center justify-between gap-1 pt-1">
          <span id="sync-pill" class="rail-meta px-2 py-1 text-[10px] mono flex items-center gap-1.5 text-[var(--text-sec)] truncate">
            ${syncPillInner()}
          </span>
          <div class="flex items-center gap-0.5 ${railCollapsed ? 'mx-auto flex-col' : ''}">
            <button id="btn-undo" class="btn-icon p-1.5" title="Undo (Ctrl+Z)" ${undoStack.length === 0 ? 'style="opacity:0.3"' : ''}>${ICONS.undo}</button>
            <button id="btn-theme" class="btn-icon p-1.5" title="Toggle theme">${theme === 'dark' ? ICONS.sun : ICONS.moon}</button>
            <button id="btn-rail-toggle" class="btn-icon p-1.5" title="${railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}">${railCollapsed ? ICONS.next : ICONS.prev}</button>
          </div>
        </div>
      </div>
    </aside>

    <!-- Mobile Compact Topbar + Floating Bottom Dock -->
    <div class="mobile-topbar">
      <button data-tab="overview" class="flex items-center gap-2.5 cursor-pointer">
        <div class="w-9 h-8 rounded-lg flex items-center justify-center border border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)]">${ICONS.bat}</div>
        <span class="display text-base font-bold tracking-[0.14em]">Batcomputer</span>
      </button>
      <div class="flex items-center gap-1">
        <button id="btn-cmd-m" class="btn-icon p-1.5">${ICONS.search}</button>
        <button id="btn-focus-m" class="btn-icon p-1.5">${ICONS.timer}</button>
        <button id="btn-theme-m" class="btn-icon p-1.5">${theme === 'dark' ? ICONS.sun : ICONS.moon}</button>
      </div>
    </div>

    <nav class="mobile-dock scroll-thin" aria-label="Mobile navigation">
      ${allTabs.map((t) => `
        <button data-tab="${t.id}" class="dock-btn ${activeTab === t.id ? 'active' : ''}">
          ${t.icon}
          <span>${t.short || t.label.slice(0, 6)}</span>
        </button>
      `).join('')}
    </nav>
  `;
}

// ---------- VIEW: OVERVIEW ----------
function renderOverview() {
  const st = computeStats();
  const todayKey = isoDate(new Date());
  const openTodos = state.todos
    .filter((t) => !t.completed)
    .sort((a, b) => ({ critical: 0, high: 1, standard: 2 }[a.priority] ?? 2) - ({ critical: 0, high: 1, standard: 2 }[b.priority] ?? 2));
  const latestRev = [...state.reviews].sort((a, b) => (b.weekKey || '').localeCompare(a.weekKey || ''))[0];
  const vuln = computeVulnerabilities();
  const nn = getNonNegotiable();
  const q = getHourlyQuote(quoteOffset);

  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const hmCells = [];
  for (let off = -83; off <= 0; off++) {
    const dt = addDays(base, off);
    const k = isoDate(dt);
    const hits = state.habits.filter((h) => isHabitDone(h, k)).length;
    hmCells.push({ k, label: formatShortDate(dt), hits, total: state.habits.length || 1, ratio: hits / Math.max(1, state.habits.length), isToday: off === 0 });
  }

  return `
    <div class="space-y-5 fade-in">
      <!-- Widescreen Cinematic Batcave Glass Console -->
      <section class="batcave-hero reg-frame holo-box ${holoFullscreen ? 'fullscreen' : 'min-h-[296px] lg:min-h-[308px]'} grid grid-cols-1 lg:grid-cols-12">
        <div class="${holoFullscreen ? 'hidden' : 'lg:col-span-5'} p-5 flex flex-col justify-between gap-3.5 relative z-10 border-b lg:border-b-0 lg:border-r border-[var(--hairline)]">
          <div>
            <p class="mono text-[10px] uppercase tracking-[0.22em] text-[var(--crimson)]">${esc(vuln.verdict)}</p>
            <div class="flex items-baseline gap-4 mt-2">
              <span class="display text-5xl sm:text-6xl font-bold leading-none text-[var(--text)]">${st.overall}<span class="text-2xl text-[var(--amber)]">%</span></span>
              <div class="mono text-[11px] uppercase tracking-wider text-[var(--text-sec)] leading-snug">
                <div>Operational</div>
                <div class="text-[var(--text-dim)]">Readiness // 2027</div>
              </div>
            </div>
          </div>

          <div class="space-y-2">
            ${state.goals.slice(0, 3).map((g) => {
              const pct = Math.min(100, Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100));
              return `<div class="space-y-1">
                <div class="flex justify-between mono text-[10px] uppercase tracking-wider">
                  <span class="text-[var(--text-sec)] truncate pr-2">${esc(g.title)}</span>
                  <span class="text-[var(--amber)]">${pct}%</span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${pct >= 100 ? 'var(--ok)' : 'var(--amber)'};"></div></div>
              </div>`;
            }).join('')}
          </div>

          <div class="flex items-center justify-between gap-2 pt-1 flex-wrap">
            <div class="flex gap-1">
              ${[['emblem', 'Emblem'], ['city', 'Gotham Map'], ['data', 'Telemetry']].map(([m, l]) => `
                <button data-holo-mode="${m}" class="px-2.5 py-1 mono text-[10px] uppercase tracking-wider border cursor-pointer transition ${holo.mode === m ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber)]' : 'border-[var(--hairline)] text-[var(--text-dim)] hover:text-[var(--text)]'}">${l}</button>
              `).join('')}
            </div>
            <div class="flex gap-1">
              <button id="btn-audit" class="px-2.5 py-1 mono text-[10px] uppercase tracking-wider border border-[var(--crimson-line)] bg-[var(--crimson-soft)] text-[var(--crimson)] cursor-pointer hover:brightness-110">Audit</button>
              <button id="holo-reset" class="px-2 py-1 mono text-[10px] uppercase border border-[var(--hairline)] text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer">Reset</button>
              <button id="holo-full" class="p-1.5 border border-[var(--hairline)] text-[var(--text-dim)] hover:text-[var(--amber)] cursor-pointer" title="Toggle fullscreen">${holoFullscreen ? ICONS.x : ICONS.expand}</button>
            </div>
          </div>
        </div>

        <div class="${holoFullscreen ? 'col-span-12 h-full' : 'lg:col-span-7 h-[280px] lg:h-full lg:min-h-[308px]'} relative">
          <canvas id="holo-canvas" aria-label="Interactive 3D Batcomputer display"></canvas>
          ${holoFullscreen ? `<button id="holo-full-exit" class="absolute top-3 right-3 px-3 py-1.5 mono text-[11px] uppercase bg-[var(--panel-solid)] border border-[var(--amber-line)] text-[var(--amber)] cursor-pointer z-20">Exit Fullscreen</button>` : ''}
          <div class="absolute bottom-2.5 right-3.5 mono text-[10px] uppercase tracking-widest text-[var(--text-dim)] pointer-events-none">
            360° Orbit · Scroll Zoom
          </div>
          <div class="absolute top-2.5 left-3.5 mono text-[10px] uppercase tracking-widest text-[var(--text-dim)] pointer-events-none">
            ${holo.mode === 'emblem' ? 'SIGIL // MK-07' : holo.mode === 'city' ? 'SECTOR // GOTHAM CITY' : 'DATA // LIVE ATLAS'}
          </div>
        </div>
      </section>

      <!-- Hourly Rotating Quote Strip (500 Unique Quotes) -->
      <section class="panel px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div class="min-w-0 flex-1 space-y-0.5 border-l-2 border-[var(--amber)] pl-3.5">
          <p id="hourly-quote-text" class="text-sm text-[var(--text)] leading-snug">“${esc(q.text)}”</p>
          <p class="mono text-[11px] text-[var(--text-dim)]">
            <span id="hourly-quote-src">— ${esc(q.source)}</span>
            <span class="mx-1.5 opacity-40">·</span>
            <span id="hourly-quote-meta">#${q.index}/${q.total} · next in ${q.minsLeft}m</span>
          </p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button id="q-prev" class="btn-icon p-1.5" title="Previous quote">${ICONS.prev}</button>
          <button id="q-next" class="btn-icon p-1.5" title="Next quote">${ICONS.next}</button>
        </div>
      </section>

      <!-- Flat Hairline KPI Ribbon -->
      <div class="kpi-ribbon">
        <div class="kpi-cell">
          <p class="mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-dim)]">Directives Closed</p>
          <p class="display text-3xl font-bold mt-1 text-[var(--text)]">${st.doneTodos}<span class="text-lg text-[var(--text-dim)] font-normal">/${st.totalTodos}</span></p>
        </div>
        <div class="kpi-cell">
          <p class="mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-dim)]">Weekly Protocols</p>
          <p class="display text-3xl font-bold mt-1 text-[var(--amber)]">${st.habitPct}<span class="text-lg">%</span></p>
        </div>
        <div class="kpi-cell">
          <p class="mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-dim)]">Exposures Open</p>
          <p class="display text-3xl font-bold mt-1 ${vuln.issues.length ? 'text-[var(--crimson)]' : 'text-[var(--ok)]'}">${vuln.issues.length}</p>
        </div>
        <div class="kpi-cell">
          <p class="mono text-[10px] uppercase tracking-[0.16em] text-[var(--text-dim)]">Cutoff 23:00</p>
          <p class="display text-2xl sm:text-3xl font-bold mt-1 ${vuln.cutoff.passed ? 'text-[var(--crimson)]' : 'text-[var(--text)]'}">${esc(vuln.cutoff.label)}</p>
        </div>
      </div>

      <!-- The Non-Negotiable + Live Vulnerability Scan -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section class="lg:col-span-7 panel reg-frame p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="display text-sm font-bold tracking-[0.14em] text-[var(--text)]">Non-Negotiable & Directives</h2>
            <button data-tab="today" class="mono text-[11px] uppercase tracking-wider text-[var(--amber)] hover:underline cursor-pointer">Open Ledger →</button>
          </div>
          <div class="cinema-rule"></div>
          ${nn ? `
            <div class="panel-inset row-urgent px-4 py-3 flex items-center gap-3">
              <button data-toggle-todo="${nn.id}" class="check ${nn.completed ? 'on' : ''}">${nn.completed ? ICONS.check : ''}</button>
              <div class="flex-1 min-w-0">
                <p class="mono text-[10px] uppercase tracking-widest text-[var(--crimson)]">#1 Non-Negotiable Tonight</p>
                <p class="text-sm font-semibold truncate ${nn.completed ? 'line-through text-[var(--text-dim)]' : ''}">${esc(nn.title)}</p>
              </div>
              ${!nn.completed ? `<button data-focus-todo="${nn.id}" class="btn-primary px-2.5 py-1 text-[10px]">Execute</button>` : `<span class="mono text-[10px] text-[var(--ok)]">DONE</span>`}
            </div>
          ` : ''}
          <div class="space-y-1.5">
            ${openTodos.filter((t) => t.id !== nn?.id).slice(0, 3).map((t) => `
              <div class="panel-inset px-3.5 py-2.5 flex items-center gap-3">
                <button data-toggle-todo="${t.id}" class="check" aria-label="Complete ${esc(t.title)}"></button>
                <span class="text-sm flex-1 min-w-0 truncate">${esc(t.title)}</span>
                ${priorityPill(t.priority)}
                <button data-lock-nn="${t.id}" class="btn-secondary px-1.5 py-0.5 text-[10px]" title="Lock as #1 Non-Negotiable">#1</button>
                <button data-focus-todo="${t.id}" class="btn-icon p-1.5" title="Start focus timer">${ICONS.timer}</button>
              </div>
            `).join('') || `<p class="mono text-xs text-[var(--text-dim)] py-3 text-center uppercase">Secondary queue clear.</p>`}
          </div>
        </section>

        <section class="lg:col-span-5 panel p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="display text-sm font-bold tracking-[0.14em] text-[var(--crimson)]">Exposure Scan</h2>
            <span class="mono text-[10px] uppercase text-[var(--text-dim)]">${vuln.issues.length} FLAG${vuln.issues.length === 1 ? '' : 'S'}</span>
          </div>
          <div class="cinema-rule"></div>
          <div class="space-y-2">
            ${vuln.issues.length ? vuln.issues.slice(0, 5).map((iss) => `
              <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span class="min-w-0 truncate ${iss.severity === 'critical' ? 'text-[var(--text)]' : 'text-[var(--text-sec)]'}">${esc(iss.label)}</span>
                <button data-vuln-action="${iss.action}" data-vuln-id="${esc(iss.id || '')}" data-vuln-tab="${esc(iss.tab || '')}" data-vuln-delta="${iss.delta || 1}" class="btn-secondary px-2 py-0.5 text-[10px] shrink-0 uppercase">${esc(iss.cta)}</button>
              </div>
            `).join('') : `<div class="panel-inset p-5 text-center mono text-xs text-[var(--ok)] uppercase tracking-wider">No exposures detected. Hold the standard.</div>`}
          </div>
        </section>
      </div>

      <!-- Heatmap + Top 3 Priorities -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section class="lg:col-span-7 panel p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="display text-sm font-bold tracking-[0.14em]">12-Week Discipline Log</h2>
            <div class="flex items-center gap-1.5 mono text-[10px] uppercase text-[var(--text-dim)]">
              <span>0</span>
              <span class="w-2.5 h-2.5 bg-[var(--panel-inset)] border border-[var(--hairline)]"></span>
              <span class="w-2.5 h-2.5" style="background:rgba(242,184,36,0.38)"></span>
              <span class="w-2.5 h-2.5" style="background:var(--amber)"></span>
              <span>MAX</span>
            </div>
          </div>
          <div class="overflow-x-auto scroll-thin pb-1">
            <div class="grid grid-flow-col grid-rows-7 gap-1 w-max">
              ${hmCells.map((c) => {
                const bg = c.ratio === 0 ? 'var(--panel-inset)' : c.ratio < 0.5 ? 'rgba(242,184,36,0.28)' : c.ratio < 1 ? 'rgba(242,184,36,0.62)' : 'var(--amber)';
                return `<div class="hm-cell w-3.5 h-3.5 border ${c.isToday ? 'border-[var(--crimson)]' : 'border-[var(--hairline)]'}" style="background:${bg};" data-tip="${esc(`${c.label}: ${c.hits}/${c.total} habits`)}"></div>`;
              }).join('')}
            </div>
          </div>
          <div class="pt-3 border-t border-[var(--hairline)] flex items-center justify-between flex-wrap gap-2">
            <span class="mono text-[11px] text-[var(--text-dim)]">JSON ARCHIVE // ATLAS SYNC</span>
            <div class="flex gap-2">
              <button id="btn-export" class="btn-secondary px-2.5 py-1 text-[11px] uppercase flex items-center gap-1.5">${ICONS.download} Export</button>
              <button id="btn-import" class="btn-secondary px-2.5 py-1 text-[11px] uppercase flex items-center gap-1.5">${ICONS.upload} Import</button>
            </div>
          </div>
        </section>

        <section class="lg:col-span-5 panel p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="display text-sm font-bold tracking-[0.14em] text-[var(--amber)]">Priority Focus</h2>
            <button data-tab="review" class="mono text-[11px] uppercase text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer">Debrief →</button>
          </div>
          <div class="cinema-rule"></div>
          <div class="space-y-2">
            ${latestRev?.topThree?.length ? latestRev.topThree.slice(0, 3).map((item, i) => `
              <div class="panel-inset p-3 flex items-start gap-2.5 ${item.done ? 'opacity-55' : ''}">
                <span class="mono text-[11px] text-[var(--crimson)] mt-0.5">0${i + 1}</span>
                <button data-ov-top3="${latestRev.id}" data-item-id="${item.id}" class="check ${item.done ? 'on' : ''} mt-0.5">${item.done ? ICONS.check : ''}</button>
                <span class="text-sm leading-snug ${item.done ? 'line-through text-[var(--text-dim)]' : ''}">${esc(item.text)}</span>
              </div>
            `).join('') : `<p class="mono text-xs text-[var(--text-dim)]">Add Top 3 in Review.</p>`}
          </div>
        </section>
      </div>
    </div>
  `;
}

// ---------- VIEW: TODAY (Targeted search updates + Real Drag-and-Drop Kanban) ----------
function getFilteredTodos() {
  const q = todoSearch.trim().toLowerCase();
  return state.todos
    .filter((t) => todoFilter === 'active' ? !t.completed : todoFilter === 'done' ? t.completed : todoFilter === 'critical' ? t.priority === 'critical' : true)
    .filter((t) => !q || t.title.toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q))
    .sort((a, b) => a.completed !== b.completed ? (a.completed ? 1 : -1) : ({ critical: 0, high: 1, standard: 2 }[a.priority] ?? 2) - ({ critical: 0, high: 1, standard: 2 }[b.priority] ?? 2));
}

function renderTodoCard(t, isBoard = false) {
  const recBadge = t.recurrence && t.recurrence !== 'none'
    ? `<span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">${ICONS.repeat} ${esc(t.recurrence)}</span>`
    : '';
  return `
    <div class="panel-inset ${t.priority === 'critical' && !t.completed ? 'row-urgent' : ''} p-3.5 flex items-start gap-3 transition hover:border-[var(--border-strong)] ${t.completed ? 'opacity-55' : ''} ${isBoard ? 'draggable-card' : ''}"
      ${isBoard ? `draggable="true" data-drag-id="${t.id}"` : ''}>
      <button data-toggle-todo="${t.id}" class="check ${t.completed ? 'on' : ''} mt-0.5" aria-label="Toggle ${esc(t.title)}">${t.completed ? ICONS.check : ''}</button>
      <div class="flex-1 min-w-0 space-y-1.5">
        <p class="text-sm font-medium ${t.completed ? 'line-through text-[var(--text-muted)]' : ''}">${esc(t.title)}</p>
        <div class="flex flex-wrap items-center gap-2">
          ${priorityPill(t.priority)}
          <span class="text-[11px] text-[var(--text-muted)]">${esc(t.category || 'Life')}</span>
          ${t.dueDate ? `<span class="mono text-[11px] text-[var(--text-muted)]">${esc(t.dueDate)}</span>` : ''}
          ${t.dueTime ? `<span class="mono text-[11px] text-[var(--text-muted)]">${esc(t.dueTime)}</span>` : ''}
          ${recBadge}
          ${Number(t.focusMins || 0) > 0 ? `<span class="mono text-[11px] text-[var(--accent)]">${t.focusMins}m focus</span>` : ''}
        </div>
        ${!isBoard && t.notes ? `<p class="text-xs text-[var(--text-secondary)]">${esc(t.notes)}</p>` : ''}
      </div>
      <div class="flex items-center gap-0.5 shrink-0">
        ${!t.completed ? `<button data-focus-todo="${t.id}" class="btn-icon p-1.5" title="Start focus timer">${ICONS.timer}</button>` : ''}
        <button data-edit-todo="${t.id}" class="btn-icon p-1.5" title="Edit">${ICONS.edit}</button>
        <button data-del-todo="${t.id}" class="btn-icon btn-icon-danger p-1.5" title="Delete">${ICONS.trash}</button>
      </div>
    </div>
  `;
}

function renderTodoItemsMarkup() {
  const filtered = getFilteredTodos();
  if (todoView === 'list') {
    return `<div class="space-y-2">${filtered.length ? filtered.map((t) => renderTodoCard(t, false)).join('') : `<div class="panel-inset p-8 text-center text-sm text-[var(--text-muted)]">No matching tasks.</div>`}</div>`;
  }
  const cols = [
    ['todo', 'Queued'],
    ['in_progress', 'In progress'],
    ['done', 'Done']
  ];
  return `<div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
    ${cols.map(([col, label]) => {
      const items = filtered.filter((t) => todoStatus(t) === col);
      return `<div class="kanban-col p-3 space-y-2 min-h-[160px]" data-drop-col="${col}">
        <div class="flex items-center justify-between px-1 pb-1">
          <span class="text-xs font-semibold text-[var(--text-secondary)]">${label}</span>
          <span class="mono text-xs text-[var(--text-muted)]">${items.length}</span>
        </div>
        <div class="space-y-2">
          ${items.length ? items.map((t) => renderTodoCard(t, true)).join('') : `<p class="text-xs text-[var(--text-muted)] text-center py-6 border border-dashed border-[var(--border)] rounded-lg">Drop tasks here</p>`}
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

function renderToday() {
  const doneCount = state.todos.filter((t) => t.completed).length;
  return `
    <section class="panel p-5 space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Today</h2>
          <p class="text-xs text-[var(--text-muted)]">Tasks, recurring habits, and drag-and-drop board.</p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <div class="flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-inset)]">
            <button data-todo-view="list" class="px-2.5 py-1 rounded-md text-xs cursor-pointer ${todoView === 'list' ? 'bg-[var(--surface)] text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}">List</button>
            <button data-todo-view="board" class="px-2.5 py-1 rounded-md text-xs cursor-pointer ${todoView === 'board' ? 'bg-[var(--surface)] text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}">Board</button>
          </div>
          ${doneCount > 0 ? `<button id="btn-clear-done" class="btn-secondary px-3 py-1.5 text-xs">Clear done</button>` : ''}
          <button id="btn-new-todo" class="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">${ICONS.plus} New task</button>
        </div>
      </div>

      <form id="quick-todo" class="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <input id="qt-title" required placeholder="Add a task..." class="field px-3 py-2 text-sm sm:col-span-5" />
        <select id="qt-cat" class="field px-2.5 py-2 text-xs sm:col-span-2"><option>App</option><option>Health</option><option>Reading</option><option>Life</option><option>Admin</option></select>
        <select id="qt-pri" class="field px-2.5 py-2 text-xs sm:col-span-2"><option value="standard">Normal</option><option value="high">High</option><option value="critical">Urgent</option></select>
        <select id="qt-rec" class="field px-2.5 py-2 text-xs sm:col-span-2"><option value="none">One-time</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option></select>
        <button type="submit" class="btn-primary px-3 py-2 text-xs sm:col-span-1">Add</button>
      </form>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex gap-1.5">
          ${[['all', 'All'], ['active', 'Active'], ['done', 'Done'], ['critical', 'Urgent']].map(([id, l]) => `
            <button data-todo-filter="${id}" class="px-2.5 py-1 rounded-md text-xs cursor-pointer border ${todoFilter === id ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium' : 'border-[var(--border)] text-[var(--text-muted)]'}">${l}</button>
          `).join('')}
        </div>
        <input id="todo-search" type="search" value="${esc(todoSearch)}" placeholder="Filter tasks..." class="field px-3 py-1.5 text-xs w-full sm:w-56" />
      </div>

      <div id="todo-list-container">${renderTodoItemsMarkup()}</div>
    </section>
  `;
}

// ---------- VIEW: CALENDAR (New!) ----------
function renderCalendar() {
  const now = new Date();
  const viewDate = new Date(now.getFullYear(), now.getMonth() + calMonthOffset, 1);
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const monthLabel = viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const firstDow = (viewDate.getDay() + 6) % 7; // Mon=0
  const gridStart = addDays(viewDate, -firstDow);
  const todayKey = isoDate(now);

  const cells = Array.from({ length: 42 }, (_, i) => {
    const dt = addDays(gridStart, i);
    const key = isoDate(dt);
    const inMonth = dt.getMonth() === month;
    const dueTodos = state.todos.filter((t) => t.dueDate === key);
    const deadlines = state.goals.filter((g) => g.deadline === key);
    const habitHits = state.habits.filter((h) => isHabitDone(h, key)).length;
    return { dt, key, inMonth, isToday: key === todayKey, isSelected: key === selectedCalDate, dueTodos, deadlines, habitHits };
  });

  const selTodos = state.todos.filter((t) => t.dueDate === selectedCalDate);
  const selDeadlines = state.goals.filter((g) => g.deadline === selectedCalDate);

  return `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 fade-in">
      <section class="lg:col-span-8 panel p-5 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-base font-semibold">${esc(monthLabel)}</h2>
          <div class="flex items-center gap-1.5">
            <button id="cal-prev" class="btn-secondary p-1.5">${ICONS.prev}</button>
            <button id="cal-today" class="btn-secondary px-2.5 py-1.5 text-xs">Today</button>
            <button id="cal-next" class="btn-secondary p-1.5">${ICONS.next}</button>
          </div>
        </div>
        <div class="grid grid-cols-7 gap-1.5 text-center text-[11px] text-[var(--text-muted)] font-medium">
          ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div>${d}</div>`).join('')}
        </div>
        <div class="grid grid-cols-7 gap-1.5">
          ${cells.map((c) => `
            <button data-cal-date="${c.key}" class="cal-day min-h-[62px] sm:min-h-[72px] p-1.5 flex flex-col justify-between text-left ${c.inMonth ? '' : 'muted'} ${c.isToday ? 'today' : ''} ${c.isSelected ? 'selected' : ''}">
              <span class="mono text-xs ${c.isToday ? 'text-[var(--accent)] font-semibold' : ''}">${c.dt.getDate()}</span>
              <div class="space-y-0.5">
                ${c.deadlines.length ? `<div class="h-1.5 rounded-full bg-[var(--accent)]" title="${esc(c.deadlines.map((g) => g.title).join(', '))}"></div>` : ''}
                <div class="flex items-center gap-1 flex-wrap">
                  ${c.habitHits > 0 ? `<span class="mono text-[10px] text-[var(--ok)]">${c.habitHits}/${state.habits.length}</span>` : ''}
                  ${c.dueTodos.length > 0 ? `<span class="mono text-[10px] text-[var(--text-secondary)]">· ${c.dueTodos.length}t</span>` : ''}
                </div>
              </div>
            </button>
          `).join('')}
        </div>
      </section>

      <aside class="lg:col-span-4 panel p-5 space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-xs text-[var(--text-muted)]">Selected day</p>
            <h3 class="text-sm font-semibold mono">${esc(selectedCalDate)}</h3>
          </div>
          <button id="cal-add-todo" class="btn-primary px-2.5 py-1.5 text-xs flex items-center gap-1">${ICONS.plus} Task</button>
        </div>

        ${selDeadlines.length ? `<div class="space-y-1.5"><p class="text-xs text-[var(--accent)] font-medium">Goal deadlines</p>${selDeadlines.map((g) => `<div class="panel-inset px-3 py-2 text-xs font-medium">${esc(g.title)}</div>`).join('')}</div>` : ''}

        <div class="space-y-1.5">
          <p class="text-xs text-[var(--text-muted)]">Tasks due (${selTodos.length})</p>
          ${selTodos.length ? selTodos.map((t) => `<div class="panel-inset px-3 py-2 flex items-center gap-2"><button data-toggle-todo="${t.id}" class="check ${t.completed ? 'on' : ''}">${t.completed ? ICONS.check : ''}</button><span class="text-xs flex-1 ${t.completed ? 'line-through text-[var(--text-muted)]' : ''}">${esc(t.title)}</span></div>`).join('') : `<p class="text-xs text-[var(--text-muted)]">No tasks scheduled.</p>`}
        </div>

        <div class="space-y-1.5 pt-2 border-t border-[var(--border)]">
          <p class="text-xs text-[var(--text-muted)]">Habits on ${esc(selectedCalDate)}</p>
          ${state.habits.map((h) => {
            const val = Number((h.logs || {})[selectedCalDate] || 0);
            const done = val >= Number(h.target || 1);
            return `<div class="panel-inset px-3 py-2 flex items-center justify-between gap-2">
              <span class="text-xs font-medium">${esc(h.name)}</span>
              <div class="flex items-center gap-2">
                <span class="mono text-[11px] text-[var(--text-muted)]">${val}/${h.target} ${esc(h.unit)}</span>
                <button data-toggle-habit="${h.id}" data-habit-date="${selectedCalDate}" class="check ${done ? 'on' : ''}">${done ? ICONS.check : ''}</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      </aside>
    </div>
  `;
}

// ---------- VIEW: HABITS ----------
function renderHabits() {
  const days = getWeekDays(habitWeekOffset);
  const todayKey = isoDate(new Date());
  const rangeLabel = `${formatShortDate(days[0].date)} – ${formatShortDate(days[6].date)}`;

  return `
    <div class="space-y-4 fade-in">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${state.habits.map((h) => {
          const cur = Number((h.logs || {})[todayKey] || 0);
          const pct = Math.min(100, Math.round((cur / Math.max(0.1, Number(h.target || 1))) * 100));
          const trend = [];
          for (let i = -13; i <= 0; i++) trend.push({ value: Number((h.logs || {})[isoDate(addDays(new Date(), i))] || 0) });
          return `<div class="panel p-4 space-y-2.5">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span style="color:${h.color || 'var(--accent)'};">${ICONS[h.icon] || ICONS.target}</span>
                <span class="text-sm font-semibold">${esc(h.name)}</span>
              </div>
              <span class="mono text-xs text-[var(--text-muted)]">${cur}/${h.target} ${esc(h.unit)}</span>
            </div>
            <div class="bar-track h-1.5"><div class="bar-fill" style="width:${pct}%;background:${h.color || 'var(--accent)'};"></div></div>
            ${svgAreaChart(trend, h.color || 'var(--accent)', 48)}
            <div class="flex gap-1.5">
              <button data-step-habit="${h.id}" data-delta="${-(h.step || 1)}" class="btn-secondary flex-1 py-1 text-xs mono">−${h.step || 1}</button>
              <button data-step-habit="${h.id}" data-delta="${h.step || 1}" class="btn-primary flex-1 py-1 text-xs mono">+${h.step || 1}</button>
            </div>
          </div>`;
        }).join('')}
      </div>

      <section class="panel p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-semibold">Weekly tracker</h2>
            <p class="text-xs text-[var(--text-muted)]">Click any cell to toggle, or Shift+Click to enter an exact number.</p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <div class="flex items-center gap-1 panel-inset p-0.5">
              <button id="hab-prev" class="btn-icon p-1.5">${ICONS.prev}</button>
              <span class="px-2 text-xs mono">${esc(rangeLabel)}</span>
              <button id="hab-next" class="btn-icon p-1.5">${ICONS.next}</button>
            </div>
            ${habitWeekOffset !== 0 ? `<button id="hab-today" class="btn-secondary px-2.5 py-1.5 text-xs">This week</button>` : ''}
            <button id="btn-new-habit" class="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">${ICONS.plus} Add habit</button>
          </div>
        </div>

        <div class="overflow-x-auto scroll-thin">
          <table class="w-full min-w-[680px] border-separate border-spacing-y-2">
            <thead>
              <tr class="text-[11px] text-[var(--text-muted)]">
                <th class="text-left pb-1 pl-2 font-medium">Habit</th>
                ${days.map((d) => `<th class="text-center pb-1 font-medium ${d.isToday ? 'text-[var(--accent)]' : ''}"><div>${d.label}</div><div class="mono">${d.dayNum}</div></th>`).join('')}
                <th class="text-center pb-1 font-medium">Streak</th>
                <th class="text-right pb-1 pr-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.habits.map((h) => {
                const s = streaks(h);
                const col = h.color || 'var(--accent)';
                return `<tr class="panel-inset">
                  <td class="py-2.5 pl-3 pr-2 rounded-l-lg">
                    <div class="text-sm font-medium">${esc(h.name)}</div>
                    <div class="mono text-[11px] text-[var(--text-muted)]">Target ${h.target} ${esc(h.unit)}</div>
                  </td>
                  ${days.map((d) => {
                    const val = Number((h.logs || {})[d.key] || 0);
                    const done = val >= Number(h.target || 1);
                    return `<td class="py-2 text-center">
                      <button data-toggle-habit="${h.id}" data-habit-date="${d.key}" class="w-9 h-9 rounded-lg mx-auto flex items-center justify-center border transition cursor-pointer ${done ? '' : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'}"
                        style="${done ? `background:${col}24;border-color:${col};color:${col};` : ''}">
                        ${done ? ICONS.check : `<span class="mono text-[11px]">${val > 0 ? val : '·'}</span>`}
                      </button>
                    </td>`;
                  }).join('')}
                  <td class="py-2 text-center">
                    <div class="inline-flex items-center gap-1 mono text-xs font-semibold text-[var(--accent)]">${ICONS.flame} ${s.current}d</div>
                    <div class="mono text-[10px] text-[var(--text-muted)]">best ${s.best}d</div>
                  </td>
                  <td class="py-2 pr-3 rounded-r-lg text-right">
                    <div class="inline-flex items-center gap-0.5">
                      <button data-log-habit="${h.id}" data-log-date="${todayKey}" class="btn-secondary px-2 py-1 text-[11px]">Log</button>
                      <button data-edit-habit="${h.id}" class="btn-icon p-1.5">${ICONS.edit}</button>
                      <button data-del-habit="${h.id}" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
                    </div>
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

// ---------- VIEW: GOALS (Dedicated Run Log, Book Shelf & Milestones!) ----------
function renderGoals() {
  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">2027 goals</h2>
          <p class="text-xs text-[var(--text-muted)]">Dedicated mileage log, book shelf, and launch milestones.</p>
        </div>
        <button id="btn-new-goal" class="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">${ICONS.plus} Add goal</button>
      </div>

      <div class="grid grid-cols-1 gap-4">
        ${state.goals.map((g) => {
          const target = Math.max(1, Number(g.target || 1));
          const cur = Math.max(0, Number(g.current || 0));
          const pct = Math.min(100, Math.round((cur / target) * 100));
          const step = target > 50 ? 5 : 1;
          const isRun = g.kind === 'running' || /marathon|run/i.test(g.title);
          const isBooks = g.kind === 'books' || /book/i.test(g.title);

          let subPanel = '';
          if (isRun) {
            const runs = [...(g.runLogs || [])].sort((a, b) => a.date.localeCompare(b.date));
            let acc = 0;
            const cumPts = runs.map((r) => { acc += Number(r.distance || 0); return { value: acc }; });
            subPanel = `
              <div class="pt-4 border-t border-[var(--border)] grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div class="lg:col-span-5 panel-inset p-3.5 space-y-2">
                  <p class="text-xs font-medium text-[var(--text-secondary)]">Logged runs cumulative km</p>
                  ${svgAreaChart(cumPts, 'var(--accent)', 80)}
                  <form data-add-run="${g.id}" class="grid grid-cols-12 gap-1.5 pt-2">
                    <input name="distance" type="number" step="0.1" min="0.1" required placeholder="km" class="field px-2 py-1.5 text-xs col-span-3" />
                    <input name="durationMin" type="number" min="0" placeholder="min" class="field px-2 py-1.5 text-xs col-span-3" />
                    <input name="note" placeholder="Note" class="field px-2 py-1.5 text-xs col-span-4" />
                    <button type="submit" class="btn-primary text-xs col-span-2">+</button>
                  </form>
                </div>
                <div class="lg:col-span-7 space-y-1.5 max-h-[190px] overflow-y-auto scroll-thin pr-1">
                  ${[...runs].reverse().map((r) => `
                    <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div class="flex items-center gap-3 min-w-0">
                        <span class="mono text-[var(--text-muted)]">${esc(r.date)}</span>
                        <span class="mono font-semibold text-[var(--accent)]">${r.distance} km</span>
                        ${r.durationMin ? `<span class="mono text-[var(--text-muted)]">${r.durationMin}m</span>` : ''}
                        <span class="text-[var(--text-secondary)] truncate">${esc(r.note || '')}</span>
                      </div>
                      <button data-del-run="${g.id}" data-run-id="${r.id}" class="btn-icon btn-icon-danger p-1">${ICONS.x}</button>
                    </div>
                  `).join('') || `<p class="text-xs text-[var(--text-muted)]">No runs logged yet.</p>`}
                </div>
              </div>
            `;
          } else if (isBooks) {
            const books = g.books || [];
            const statusCol = { finished: 'var(--ok)', reading: 'var(--accent)', queued: 'var(--text-muted)' };
            subPanel = `
              <div class="pt-4 border-t border-[var(--border)] space-y-3">
                <form data-add-book="${g.id}" class="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input name="title" required placeholder="Book title" class="field px-3 py-1.5 text-xs sm:col-span-5" />
                  <input name="author" placeholder="Author" class="field px-3 py-1.5 text-xs sm:col-span-4" />
                  <select name="status" class="field px-2.5 py-1.5 text-xs sm:col-span-2"><option value="queued">Queued</option><option value="reading">Reading</option><option value="finished">Finished</option></select>
                  <button type="submit" class="btn-primary px-3 py-1.5 text-xs sm:col-span-1">+</button>
                </form>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  ${books.map((b) => `
                    <div class="panel-inset px-3 py-2.5 flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <p class="text-xs font-medium truncate">${esc(b.title)}</p>
                        <p class="text-[11px] text-[var(--text-muted)] truncate">${esc(b.author || 'Unknown')}</p>
                        <button data-cycle-book="${g.id}" data-book-id="${b.id}" class="mt-1.5 text-[11px] font-medium cursor-pointer hover:underline" style="color:${statusCol[b.status] || 'var(--text-muted)'};">${esc(b.status)}</button>
                      </div>
                      <button data-del-book="${g.id}" data-book-id="${b.id}" class="btn-icon btn-icon-danger p-1">${ICONS.x}</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          } else {
            const ms = g.milestones || [];
            subPanel = `
              <div class="pt-4 border-t border-[var(--border)] space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-xs text-[var(--text-muted)]">Milestones (${ms.filter((m) => m.done).length}/${ms.length})</span>
                  <button data-add-ms="${g.id}" class="btn-secondary px-2 py-1 text-[11px]">+ Milestone</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  ${ms.map((m) => `
                    <div class="panel-inset px-3 py-2 flex items-center gap-2">
                      <button data-toggle-ms="${g.id}" data-ms-id="${m.id}" class="check ${m.done ? 'on' : ''}">${m.done ? ICONS.check : ''}</button>
                      <span class="text-xs flex-1 ${m.done ? 'line-through text-[var(--text-muted)]' : ''}">${esc(m.title)}</span>
                      <button data-del-ms="${g.id}" data-ms-id="${m.id}" class="btn-icon btn-icon-danger p-1">${ICONS.x}</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          }

          return `
            <article class="panel p-5 space-y-4">
              <div class="flex flex-wrap items-start justify-between gap-4">
                <div class="flex items-center gap-4">
                  ${svgRing(pct, 66, 5, pct >= 100 ? 'var(--ok)' : 'var(--accent)')}
                  <div>
                    <div class="flex items-center gap-2">
                      <span class="text-xs text-[var(--text-muted)]">${esc(g.category || 'Goal')}</span>
                      ${g.deadline ? `<span class="mono text-xs text-[var(--text-muted)]">· due ${esc(g.deadline)}</span>` : ''}
                    </div>
                    <h3 class="text-base font-semibold">${esc(g.title)}</h3>
                    <p class="text-xs text-[var(--text-secondary)] mt-0.5"><span class="mono">${cur}/${target} ${esc(g.unit || '')}</span> · ${esc(goalPaceText(g))}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1.5">
                  <button data-step-goal="${g.id}" data-delta="${-step}" class="btn-secondary w-8 h-8 mono text-xs">−</button>
                  <button data-step-goal="${g.id}" data-delta="${step}" class="btn-secondary w-8 h-8 mono text-xs">+</button>
                  <button data-edit-goal="${g.id}" class="btn-icon p-1.5">${ICONS.edit}</button>
                  <button data-del-goal="${g.id}" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
                </div>
              </div>
              <div class="bar-track h-1.5"><div class="bar-fill" style="width:${pct}%;background:${pct >= 100 ? 'var(--ok)' : 'var(--accent)'};"></div></div>
              ${g.notes ? `<p class="text-xs text-[var(--text-secondary)]">${esc(g.notes)}</p>` : ''}
              ${subPanel}
            </article>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// ---------- VIEW: WEEKLY REVIEW ----------
function renderReview() {
  const reviews = [...state.reviews].sort((a, b) => (b.weekKey || '').localeCompare(a.weekKey || ''));
  if (reviews.length && !reviews.find((r) => r.id === selectedReviewId)) selectedReviewId = reviews[0].id;
  const active = reviews.find((r) => r.id === selectedReviewId);
  let weekHitPct = 0;
  let weakest = null;
  if (active?.weekKey) {
    const mon = parseIso(active.weekKey);
    const keys = [0, 1, 2, 3, 4, 5, 6].map((i) => isoDate(addDays(mon, i)));
    let hits = 0;
    state.habits.forEach((h) => {
      const hHits = keys.filter((k) => isHabitDone(h, k)).length;
      hits += hHits;
      if (!weakest || hHits < weakest.hits) weakest = { name: h.name, hits: hHits };
    });
    weekHitPct = state.habits.length ? Math.round((hits / (state.habits.length * 7)) * 100) : 0;
  }

  return `
    <div class="space-y-4 fade-in">
      <div class="panel p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="display text-base font-bold tracking-[0.14em]">After-Action Debrief</h2>
            <p class="text-xs text-[var(--text-muted)]">Own every miss. Identify the root cause. Set the next 3 non-negotiables.</p>
          </div>
          <button id="btn-new-review" class="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">${ICONS.plus} New debrief</button>
        </div>
        <div class="flex gap-1.5 overflow-x-auto scroll-thin pb-1">
          ${reviews.map((r) => `<button data-sel-review="${r.id}" class="px-3 py-1.5 text-xs border whitespace-nowrap cursor-pointer ${r.id === selectedReviewId ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium' : 'border-[var(--border)] text-[var(--text-muted)]'}">${esc(r.label || r.weekKey)} · ${esc(r.weekKey)}</button>`).join('')}
        </div>
      </div>

      ${!active ? `<div class="panel p-10 text-center text-sm text-[var(--text-muted)]">No debriefs yet.</div>` : `
        <div class="panel p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-4 text-xs text-[var(--text-secondary)] flex-wrap">
            <span>Execution: <strong class="mono text-[var(--text)]">${weekHitPct}%</strong></span>
            <span>Closed: <strong class="mono text-[var(--text)]">${state.todos.filter((t) => t.completed).length}/${state.todos.length}</strong></span>
            ${weakest ? `<span>Weakest link: <strong class="mono text-[var(--crimson)]">${esc(weakest.name)} (${weakest.hits}/7)</strong></span>` : ''}
          </div>
          <div class="flex items-center gap-3">
            <label class="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              Score
              <input id="rev-score" type="range" min="1" max="10" value="${Number(active.score || 7)}" class="w-24 accent-[var(--accent)]" />
              <span id="rev-score-val" class="mono font-semibold text-[var(--text)]">${Number(active.score || 7)}/10</span>
            </label>
            <button data-edit-review="${active.id}" class="btn-icon p-1.5">${ICONS.edit}</button>
            <button data-del-review="${active.id}" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          ${[
            ['wentWell', 'What held', 'What executed cleanly...'],
            ['didntGoWell', 'Root cause of failure', 'Where you slipped & why...'],
            ['topThree', 'Next 3 non-negotiables', 'Set non-negotiable...']
          ].map(([field, title, ph]) => `
            <div class="panel p-4 flex flex-col gap-3">
              <div class="flex items-center justify-between">
                <h3 class="text-sm font-semibold">${title}</h3>
                <span class="mono text-xs text-[var(--text-muted)]">${(active[field] || []).length}</span>
              </div>
              <div class="space-y-2 flex-1">
                ${(active[field] || []).map((it) => `
                  <div class="panel-inset p-2.5 flex items-start gap-2">
                    ${field === 'topThree' ? `<button data-toggle-top3="${it.id}" class="check ${it.done ? 'on' : ''} mt-0.5">${it.done ? ICONS.check : ''}</button>` : ''}
                    <div class="flex-1 min-w-0">
                      <p class="text-xs leading-relaxed ${it.done ? 'line-through text-[var(--text-muted)]' : ''}">${esc(it.text)}</p>
                      ${field === 'topThree' && !it.done ? `<button data-promote-top3="${it.id}" class="text-[11px] text-[var(--accent)] hover:underline mt-1 cursor-pointer">→ Add to Today</button>` : ''}
                    </div>
                    <button data-del-rev-item="${field}" data-item-id="${it.id}" class="btn-icon btn-icon-danger p-1">${ICONS.x}</button>
                  </div>
                `).join('')}
              </div>
              <form data-add-rev-item="${field}" class="flex gap-1.5 pt-2 border-t border-[var(--border)]">
                <input name="text" required placeholder="${ph}" class="field px-2.5 py-1.5 text-xs flex-1" />
                <button type="submit" class="btn-primary px-3 text-xs">+</button>
              </form>
            </div>
          `).join('')}
        </div>

        <div class="panel p-4 space-y-2">
          <div class="flex items-center justify-between">
            <label for="rev-notes" class="text-xs text-[var(--text-muted)]">Notes</label>
            <button id="btn-save-notes" class="btn-secondary px-2.5 py-1 text-xs">Save notes</button>
          </div>
          <textarea id="rev-notes" rows="3" class="field w-full p-3 text-sm">${esc(active.notes || '')}</textarea>
        </div>
      `}
    </div>
  `;
}

// ---------- VIEW: GROCERIES ----------
function renderGroceries() {
  const cats = ['All', 'Produce', 'Protein', 'Dairy', 'Pantry', 'Drinks', 'Other'];
  const staples = [
    { name: 'Eggs', qty: '12 pcs', category: 'Protein' },
    { name: 'Greek yogurt', qty: '1 tub', category: 'Dairy' },
    { name: 'Rolled oats', qty: '1 kg', category: 'Pantry' },
    { name: 'Spinach', qty: '1 bag', category: 'Produce' },
    { name: 'Bananas', qty: '1 bunch', category: 'Produce' },
    { name: 'Electrolytes', qty: '1 box', category: 'Drinks' },
    { name: 'Coffee beans', qty: '500 g', category: 'Drinks' }
  ];
  const total = state.groceries.length;
  const done = state.groceries.filter((g) => g.checked).length;
  const filtered = state.groceries
    .filter((g) => groceryFilter === 'todo' ? !g.checked : groceryFilter === 'done' ? g.checked : true)
    .filter((g) => groceryCat === 'All' || (g.category || 'Other') === groceryCat)
    .sort((a, b) => Number(a.checked) - Number(b.checked));

  const row = (g) => `
    <div class="panel-inset px-3.5 py-2.5 flex items-center gap-3 ${g.checked ? 'opacity-55' : ''}">
      <button data-toggle-groc="${g.id}" class="check ${g.checked ? 'on' : ''}">${g.checked ? ICONS.check : ''}</button>
      <div class="flex-1 min-w-0">
        <p class="text-sm truncate ${g.checked ? 'line-through text-[var(--text-muted)]' : ''}">${esc(g.name)}</p>
        <p class="text-[11px] text-[var(--text-muted)]">${g.qty ? `${esc(g.qty)} · ` : ''}${esc(g.category || 'Other')}</p>
      </div>
      <button data-edit-groc="${g.id}" class="btn-icon p-1.5">${ICONS.edit}</button>
      <button data-del-groc="${g.id}" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
    </div>
  `;

  return `
    <section class="panel p-5 space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Groceries</h2>
          <p class="text-xs text-[var(--text-muted)]"><span class="mono">${done}/${total}</span> in cart</p>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <div class="flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-inset)]">
            <button data-groc-view="list" class="px-2.5 py-1 rounded-md text-xs cursor-pointer ${groceryView === 'list' ? 'bg-[var(--surface)] text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}">List</button>
            <button data-groc-view="aisles" class="px-2.5 py-1 rounded-md text-xs cursor-pointer ${groceryView === 'aisles' ? 'bg-[var(--surface)] text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}">Aisles</button>
          </div>
          <button id="btn-copy-groc" class="btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1.5">${ICONS.copy} Copy</button>
          ${done > 0 ? `<button id="btn-clear-groc" class="btn-secondary px-2.5 py-1.5 text-xs">Clear (${done})</button>` : ''}
        </div>
      </div>

      <form id="quick-groc" class="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <input id="qg-name" required placeholder="Add item..." class="field px-3 py-2 text-sm sm:col-span-6" />
        <input id="qg-qty" placeholder="Qty" class="field px-3 py-2 text-xs sm:col-span-2" />
        <select id="qg-cat" class="field px-2.5 py-2 text-xs sm:col-span-2"><option>Produce</option><option>Protein</option><option>Dairy</option><option>Pantry</option><option>Drinks</option><option>Other</option></select>
        <button type="submit" class="btn-primary px-3 py-2 text-xs sm:col-span-2">Add</button>
      </form>

      <div class="flex gap-1.5 overflow-x-auto scroll-thin pb-1 items-center">
        <span class="text-[11px] text-[var(--text-muted)] shrink-0 mr-1">Staples:</span>
        ${staples.map((s, i) => `<button data-staple="${i}" class="btn-secondary px-2.5 py-1 text-[11px] shrink-0">+ ${esc(s.name)}</button>`).join('')}
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex gap-1.5">
          ${[['all', 'All'], ['todo', 'To buy'], ['done', 'In cart']].map(([id, l]) => `<button data-groc-filter="${id}" class="px-2.5 py-1 rounded-md text-xs cursor-pointer border ${groceryFilter === id ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium' : 'border-[var(--border)] text-[var(--text-muted)]'}">${l}</button>`).join('')}
        </div>
        <div class="flex gap-1 overflow-x-auto scroll-thin">
          ${cats.map((c) => `<button data-groc-cat="${c}" class="px-2 py-1 rounded-md text-[11px] cursor-pointer ${groceryCat === c ? 'bg-[var(--surface-inset)] text-[var(--text)] font-medium border border-[var(--border-strong)]' : 'text-[var(--text-muted)]'}">${c}</button>`).join('')}
        </div>
      </div>

      ${groceryView === 'list'
        ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${filtered.length ? filtered.map(row).join('') : `<p class="sm:col-span-2 text-center text-sm text-[var(--text-muted)] py-8">List is empty.</p>`}</div>`
        : `<div class="grid grid-cols-1 md:grid-cols-3 gap-3">${cats.slice(1).map((c) => {
            const list = filtered.filter((g) => (g.category || 'Other') === c);
            if (!list.length) return '';
            return `<div class="space-y-2"><p class="text-xs font-semibold text-[var(--text-secondary)] px-1">${c} (${list.length})</p>${list.map(row).join('')}</div>`;
          }).join('')}</div>`
      }
    </section>
  `;
}

// ---------- Focus Timer ----------
function stopFocus() { if (focus.timer) { clearInterval(focus.timer); focus.timer = null; } }
function startFocus(todoId = null) {
  focus.open = true; focus.minimized = false;
  if (todoId !== null) focus.todoId = todoId;
  if (!focus.running) {
    focus.running = true;
    focus.timer = setInterval(async () => {
      if (focus.remainingSec > 0) { focus.remainingSec -= 1; renderFocus(); }
      else {
        stopFocus(); focus.running = false;
        if (focus.mode === 'focus25' || focus.mode === 'deep50') {
          const mins = FOCUS_MODES[focus.mode].mins;
          state.meta = { ...(state.meta || {}), totalFocusMinutes: Number(state.meta?.totalFocusMinutes || 0) + mins, focusSessions: Number(state.meta?.focusSessions || 0) + 1 };
          if (focus.todoId) {
            const t = state.todos.find((x) => x.id === focus.todoId);
            if (t) { t.focusMins = Number(t.focusMins || 0) + mins; await sync.send('PATCH', `/api/todos/${t.id}`, { focusMins: t.focusMins }, state); }
          }
          await sync.send('PATCH', '/api/meta', { totalFocusMinutes: state.meta.totalFocusMinutes, focusSessions: state.meta.focusSessions }, state);
          toast(`Focus complete (+${mins} min)`, { tone: 'ok' });
          render();
        } else toast('Break complete.');
        focus.remainingSec = focus.durationSec; renderFocus();
      }
    }, 1000);
  }
  renderFocus();
}
function renderFocus() {
  const root = document.getElementById('focus-root');
  if (!focus.open) { root.innerHTML = ''; return; }
  const fm = FOCUS_MODES[focus.mode];
  const pct = Math.round(((focus.durationSec - focus.remainingSec) / Math.max(1, focus.durationSec)) * 100);
  const pinned = focus.todoId ? state.todos.find((t) => t.id === focus.todoId) : null;
  if (focus.minimized) {
    root.innerHTML = `<button id="f-expand" class="fixed bottom-4 left-4 z-40 panel px-3.5 py-2 flex items-center gap-2 text-xs mono cursor-pointer" style="box-shadow:var(--shadow-md);"><span class="w-1.5 h-1.5 rounded-full bg-[var(--accent)]"></span>${formatTimer(focus.remainingSec)}</button>`;
    document.getElementById('f-expand').onclick = () => { focus.minimized = false; renderFocus(); };
    return;
  }
  root.innerHTML = `
    <div class="fixed bottom-4 left-4 z-40 w-[290px] panel p-4 space-y-3 fade-in" style="box-shadow:var(--shadow-md);">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold">Focus timer</span>
        <div class="flex gap-1"><button id="f-min" class="btn-icon px-2 py-0.5 text-xs">_</button><button id="f-close" class="btn-icon p-1">${ICONS.x}</button></div>
      </div>
      <div class="flex gap-1">${Object.entries(FOCUS_MODES).map(([k, v]) => `<button data-f-mode="${k}" class="px-2 py-1 rounded text-[11px] border cursor-pointer ${focus.mode === k ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border)] text-[var(--text-muted)]'}">${v.mins}m</button>`).join('')}</div>
      <div class="flex items-center gap-3">
        ${svgRing(pct, 68, 5, 'var(--accent)', formatTimer(focus.remainingSec))}
        <div class="min-w-0 flex-1">
          <p class="text-xs text-[var(--text-muted)]">${esc(fm.label)}</p>
          <p class="text-xs font-medium line-clamp-2 mt-0.5">${pinned ? esc(pinned.title) : 'Free session'}</p>
        </div>
      </div>
      <div class="flex gap-2">
        <button id="f-toggle" class="btn-primary flex-1 py-1.5 text-xs">${focus.running ? 'Pause' : 'Start'}</button>
        <button id="f-reset" class="btn-secondary px-3 py-1.5 text-xs">Reset</button>
      </div>
    </div>
  `;
  document.getElementById('f-min').onclick = () => { focus.minimized = true; renderFocus(); };
  document.getElementById('f-close').onclick = () => { stopFocus(); focus.running = false; focus.open = false; renderFocus(); };
  document.getElementById('f-reset').onclick = () => { stopFocus(); focus.running = false; focus.remainingSec = focus.durationSec; renderFocus(); };
  document.getElementById('f-toggle').onclick = () => { if (focus.running) { stopFocus(); focus.running = false; renderFocus(); } else startFocus(); };
  document.querySelectorAll('[data-f-mode]').forEach((b) => {
    b.onclick = () => { stopFocus(); focus.running = false; focus.mode = b.dataset.fMode; focus.durationSec = FOCUS_MODES[focus.mode].mins * 60; focus.remainingSec = focus.durationSec; renderFocus(); };
  });
}

// ---------- Training Doctrine: How Batman Would Train Young Bruce ----------
const DEFAULT_CODE_RULES = [
  { id: 'rule-1', text: 'Lights out by 23:00 — protect recovery.', logs: {} },
  { id: 'rule-2', text: 'Never miss the same protocol twice in a row.', logs: {} },
  { id: 'rule-3', text: 'No feeds or scrolling before the first task is closed.', logs: {} },
  { id: 'rule-4', text: 'Train hard or walk 45 minutes — no exceptions.', logs: {} },
  { id: 'rule-5', text: 'Close every night with an honest written audit.', logs: {} }
];

const DEFAULT_CONTINGENCIES = [
  { id: 'if-1', trigger: 'I feel too tired to run or train', response: 'Lace up anyway and complete 10 controlled minutes. Momentum decides.' },
  { id: 'if-2', trigger: 'Work or errands run past 19:00', response: 'Drop every secondary task. Execute the #1 Non-Negotiable only.' },
  { id: 'if-3', trigger: 'I missed a habit yesterday', response: 'Schedule it first tomorrow morning. Never allow two misses back-to-back.' },
  { id: 'if-4', trigger: 'I reach for my phone after 22:30', response: 'Leave it outside the bedroom on charge. Lights out at 23:00.' }
];

function computeDoctrine() {
  const todayKey = isoDate(new Date());
  const weekDays = getWeekDays(0);
  const elapsed = weekDays.filter((d) => d.key <= todayKey);
  const denom = Math.max(1, elapsed.length);

  const habitWeekPct = (match) => {
    const h = state.habits.find((x) => match.test(x.name));
    if (!h) return 50;
    return Math.round((elapsed.filter((d) => isHabitDone(h, d.key)).length / denom) * 100);
  };
  const goalPctOf = (match) => {
    const g = state.goals.find((x) => match.test(x.title));
    if (!g) return 0;
    return Math.min(100, Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100));
  };

  const gymPct = habitWeekPct(/gym|workout|run/i);
  const sleepPct = habitWeekPct(/sleep/i);
  const waterPct = habitWeekPct(/water|hydrat/i);
  const readPct = habitWeekPct(/read/i);
  const runGoal = goalPctOf(/marathon|run/i);
  const bookGoal = goalPctOf(/book/i);
  const appGoal = goalPctOf(/app|launch/i);
  const focusScore = Math.min(100, Math.round((Number(state.meta?.totalFocusMinutes || 0) / 120) * 100));

  const appTasks = state.todos.filter((t) => t.category === 'App' || t.priority === 'critical');
  const appTaskPct = appTasks.length ? Math.round((appTasks.filter((t) => t.completed).length / appTasks.length) * 100) : 0;

  const rules = state.meta?.codeRules || [];
  const rulesKept = rules.filter((r) => Number((r.logs || {})[todayKey] || 0) >= 1).length;
  const rulesPct = rules.length ? Math.round((rulesKept / rules.length) * 100) : 0;

  const overallHabit = computeStats().habitPct;
  const hasDebrief = state.reviews.length > 0 ? 100 : 30;

  const body = Math.round((gymPct + sleepPct + waterPct + runGoal) / 4);
  const mind = Math.round((readPct + bookGoal + focusScore) / 3);
  const craft = Math.round((appGoal * 0.65) + (appTaskPct * 0.35));
  const discipline = Math.round((overallHabit * 0.5) + (rulesPct * 0.35) + (hasDebrief * 0.15));

  const pillars = [
    { key: 'BODY', score: body, detail: `Gym ${gymPct}% · Sleep ${sleepPct}% · Water ${waterPct}% · Marathon ${runGoal}%`, order: 'Close hydration and recovery tonight. Strength collapses without sleep.' },
    { key: 'MIND', score: mind, detail: `Reading ${readPct}% · Books ${bookGoal}% · Focus ${Number(state.meta?.totalFocusMinutes || 0)}/120m`, order: 'Run one uninterrupted focus block and read 30 pages without distractions.' },
    { key: 'CRAFT', score: craft, detail: `App ${appGoal}% · Critical tasks ${appTaskPct}%`, order: 'Move your #1 build directive forward before opening anything secondary.' },
    { key: 'DISCIPLINE', score: discipline, detail: `Code ${rulesKept}/${rules.length} kept · Habits ${overallHabit}%`, order: 'Keep every rule in your Code today. Integrity is built in private.' }
  ];

  const weakest = [...pillars].sort((a, b) => a.score - b.score)[0];
  const avg = Math.round((body + mind + craft + discipline) / 4);
  const bestStreak = computeStats().bestStreak;

  let stage = { num: 'I', name: 'Year Zero', req: 'Hit 50% pillar avg + 5d streak to advance.' };
  if (body >= 75 && mind >= 75 && craft >= 75 && discipline >= 75) {
    stage = { num: 'IV', name: 'The Knight', req: 'All four pillars at peak standard. Maintain.' };
  } else if (avg >= 65 && body >= 45 && mind >= 45 && craft >= 45 && discipline >= 45 && state.reviews.length >= 1) {
    stage = { num: 'III', name: 'The Detective', req: 'Raise all 4 pillars to 75%+ to reach Stage IV.' };
  } else if (avg >= 50 && bestStreak >= 5) {
    stage = { num: 'II', name: 'Discipline', req: 'Reach 65% avg with no pillar under 45% to advance.' };
  }

  return { pillars, weakest, avg, stage, rulesKept, rulesTotal: rules.length };
}

function svgRadar4(pillars) {
  const w = 360, h = 216, cx = w / 2, cy = h / 2, r = 72;
  const pt = (idx, pct) => {
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]; // top=BODY, right=MIND, bottom=CRAFT, left=DISCIPLINE
    const rad = (Math.max(8, pct) / 100) * r;
    return [cx + Math.cos(angles[idx]) * rad, cy + Math.sin(angles[idx]) * rad];
  };
  const ringPoly = (ratio) => [0, 1, 2, 3].map((i) => pt(i, ratio * 100).map((n) => n.toFixed(1)).join(',')).join(' ');
  const dataPoly = pillars.map((p, i) => pt(i, p.score).map((n) => n.toFixed(1)).join(',')).join(' ');
  const labelPos = [[cx, 16], [cx + r + 10, cy + 4], [cx, h - 8], [cx - r - 10, cy + 4]];
  const anchors = ['middle', 'start', 'middle', 'end'];

  return `<svg viewBox="0 0 ${w} ${h}" class="w-full max-w-[360px] mx-auto overflow-visible">
    <polygon points="${ringPoly(1)}" fill="none" stroke="var(--hairline-strong)" stroke-width="1"/>
    <polygon points="${ringPoly(0.66)}" fill="none" stroke="var(--hairline)" stroke-width="1"/>
    <polygon points="${ringPoly(0.33)}" fill="none" stroke="var(--hairline)" stroke-width="1"/>
    <line x1="${cx}" y1="${cy - r}" x2="${cx}" y2="${cy + r}" stroke="var(--hairline)" stroke-width="1"/>
    <line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="var(--hairline)" stroke-width="1"/>
    <polygon points="${dataPoly}" fill="rgba(224,49,49,0.22)" stroke="var(--amber)" stroke-width="2"/>
    ${pillars.map((p, i) => {
      const [x, y] = pt(i, p.score);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="var(--amber)"/>`;
    }).join('')}
    ${pillars.map((p, i) => `<text x="${labelPos[i][0]}" y="${labelPos[i][1]}" text-anchor="${anchors[i]}" fill="var(--text-sec)" font-size="10" font-family="Consolas, monospace">${p.key} ${p.score}%</text>`).join('')}
  </svg>`;
}

function renderTraining() {
  const doc = computeDoctrine();
  const todayKey = isoDate(new Date());
  const rules = state.meta?.codeRules || [];
  const contingencies = state.meta?.contingencies || [];
  const nn = getNonNegotiable();
  const stages = [
    ['I', 'Year Zero', 'Build the base'],
    ['II', 'Discipline', '50% avg + 5d streak'],
    ['III', 'The Detective', '65% avg, no weak link'],
    ['IV', 'The Knight', 'All 4 pillars ≥ 75%']
  ];

  return `
    <div class="space-y-5 fade-in">
      <!-- Full-bleed Unobstructed Photographic Crucible Banner -->
      <section class="training-hero p-7 sm:p-10 min-h-[340px] flex flex-col justify-between gap-8">
        <div class="max-w-xl space-y-5 relative z-10">
          <div class="space-y-1.5">
            <p class="mono text-[11px] uppercase tracking-[0.22em] text-[var(--amber)]">Training Doctrine · Stage ${doc.stage.num}</p>
            <h2 class="display text-5xl sm:text-6xl font-bold tracking-[0.04em] leading-none">${esc(doc.stage.name)}</h2>
            <p class="text-sm text-[var(--text-sec)] max-w-md">${esc(doc.stage.req)}</p>
          </div>
          <div class="pl-4 border-l-2 border-[var(--crimson)] space-y-2 max-w-lg">
            <p class="mono text-[10px] uppercase tracking-[0.2em] text-[var(--crimson)]">Today’s Order — Weakest Pillar: ${doc.weakest.key} (${doc.weakest.score}%)</p>
            <p class="text-base text-[var(--text)] leading-relaxed font-medium">${esc(doc.weakest.order)}</p>
            <div class="flex flex-wrap items-center gap-2.5 pt-2">
              <button id="btn-begin-drill" class="btn-primary px-4 py-2 text-xs">${nn && !nn.completed ? 'Begin Drill (Focus #1)' : 'Start 25m Drill'}</button>
              <button id="btn-open-audit-tr" class="btn-secondary px-4 py-2 text-xs font-medium backdrop-blur-sm">Nightly Audit</button>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap gap-x-8 gap-y-2 pt-4 border-t border-[var(--line)] relative z-10 max-w-2xl">
          ${stages.map(([num, name, desc]) => `
            <div class="${doc.stage.num === num ? 'opacity-100' : 'opacity-45'}">
              <p class="mono text-[10px] ${doc.stage.num === num ? 'text-[var(--amber)] font-semibold' : 'text-[var(--text-dim)]'}">0${['I','II','III','IV'].indexOf(num)+1} · ${name.toUpperCase()}</p>
              <p class="text-[11px] text-[var(--text-sec)]">${desc}</p>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- 4-Pillar Radar + Breakdown -->
      <section class="panel p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div class="lg:col-span-5">${svgRadar4(doc.pillars)}</div>
        <div class="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
          ${doc.pillars.map((p) => `
            <div class="space-y-1.5 pb-3 border-b border-[var(--line-soft)]">
              <div class="flex justify-between mono text-xs">
                <span class="font-semibold text-[var(--text)]">${p.key}</span>
                <span class="font-semibold ${p.key === doc.weakest.key ? 'text-[var(--crimson)]' : 'text-[var(--amber)]'}">${p.score}%</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${p.score}%;background:${p.key === doc.weakest.key ? 'var(--crimson)' : 'var(--amber)'};"></div></div>
              <p class="text-xs text-[var(--text-dim)]">${esc(p.detail)}</p>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- Personal Code + Contingency Protocols -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section class="lg:col-span-6 panel p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="display text-sm font-bold tracking-[0.14em]">The Code (Kept Promises)</h3>
              <p class="text-xs text-[var(--text-dim)]">Rules you keep even when nobody is watching.</p>
            </div>
            <span class="mono text-xs text-[var(--amber)]">${doc.rulesKept}/${doc.rulesTotal}</span>
          </div>
          <div class="cinema-rule"></div>
          <div class="space-y-1.5">
            ${rules.map((r) => {
              const kept = Number((r.logs || {})[todayKey] || 0) >= 1;
              return `<div class="panel-inset px-3.5 py-2.5 flex items-center gap-3">
                <button data-toggle-rule="${r.id}" class="check ${kept ? 'on' : ''}">${kept ? ICONS.check : ''}</button>
                <span class="text-sm flex-1 ${kept ? 'text-[var(--text)]' : 'text-[var(--text-sec)]'}">${esc(r.text)}</span>
                <button data-del-rule="${r.id}" class="btn-icon btn-icon-danger p-1">${ICONS.x}</button>
              </div>`;
            }).join('')}
          </div>
          <form id="form-add-rule" class="flex gap-2 pt-2 border-t border-[var(--hairline)]">
            <input name="text" required placeholder="Add a non-negotiable standard..." class="field px-3 py-2 text-xs flex-1" />
            <button type="submit" class="btn-primary px-3 py-2 text-xs">+</button>
          </form>
        </section>

        <section class="lg:col-span-6 panel p-5 space-y-4">
          <div>
            <h3 class="display text-sm font-bold tracking-[0.14em] text-[var(--amber)]">Contingency Protocols (If → Then)</h3>
            <p class="text-xs text-[var(--text-dim)]">Decide the countermeasure before friction hits.</p>
          </div>
          <div class="cinema-rule"></div>
          <div class="space-y-2">
            ${contingencies.map((c) => `
              <div class="panel-inset p-3 flex items-start justify-between gap-2">
                <div class="space-y-1 text-xs min-w-0">
                  <p><span class="mono text-[var(--crimson)] uppercase">IF</span> <span class="text-[var(--text)] font-medium">${esc(c.trigger)}</span></p>
                  <p><span class="mono text-[var(--amber)] uppercase">THEN</span> <span class="text-[var(--text-sec)]">${esc(c.response)}</span></p>
                </div>
                <button data-del-cont="${c.id}" class="btn-icon btn-icon-danger p-1 shrink-0">${ICONS.x}</button>
              </div>
            `).join('')}
          </div>
          <form id="form-add-cont" class="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-[var(--hairline)]">
            <input name="trigger" required placeholder="IF (trigger)..." class="field px-3 py-2 text-xs sm:col-span-5" />
            <input name="response" required placeholder="THEN (response)..." class="field px-3 py-2 text-xs sm:col-span-6" />
            <button type="submit" class="btn-primary px-3 py-2 text-xs sm:col-span-1">+</button>
          </form>
        </section>
      </div>
    </div>
  `;
}

// ---------- Command Palette (Ctrl+K) ----------
function getCommands() {
  return [
    { group: 'Go', label: 'Overview', action: () => { activeTab = 'overview'; render(); } },
    { group: 'Go', label: 'Training Doctrine (The Crucible)', action: () => { activeTab = 'training'; render(); } },
    { group: 'Action', label: 'Open Nightly Shutdown Audit', action: () => openNightlyAuditModal() },
    { group: 'Go', label: 'Today (list & Kanban board)', action: () => { activeTab = 'today'; render(); } },
    { group: 'Go', label: 'Calendar', action: () => { activeTab = 'calendar'; render(); } },
    { group: 'Go', label: 'Habits', action: () => { activeTab = 'habits'; render(); } },
    { group: 'Go', label: '2027 Goals (runs & books)', action: () => { activeTab = 'goals'; render(); } },
    { group: 'Go', label: 'Weekly Review', action: () => { activeTab = 'review'; render(); } },
    { group: 'Go', label: 'Groceries', action: () => { activeTab = 'groceries'; render(); } },
    { group: 'Action', label: 'New task', action: () => { activeTab = 'today'; render(); openTodoModal(); } },
    { group: 'Action', label: 'Start 25m focus timer', action: () => startFocus() },
    { group: 'Action', label: 'Undo last change (Ctrl+Z)', action: () => performUndo() },
    { group: 'Action', label: 'Toggle theme', action: () => toggleTheme() },
    { group: 'Action', label: 'Export JSON backup', action: () => exportBackup() },
    ...state.habits.map((h) => ({ group: 'Log', label: `${h.name} (+${h.step || 1} ${h.unit})`, action: () => stepHabit(h.id, h.step || 1) }))
  ];
}
function openCmd() { cmdOpen = true; cmdQuery = ''; cmdIndex = 0; renderCmd(); }
function closeCmd() { cmdOpen = false; document.getElementById('cmd-root').innerHTML = ''; }
function renderCmd() {
  const root = document.getElementById('cmd-root');
  if (!cmdOpen) { root.innerHTML = ''; return; }
  const q = cmdQuery.trim().toLowerCase();
  const list = getCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  if (q.length > 2) {
    list.unshift({
      group: 'Create', label: `Add task: "${cmdQuery.trim()}"`,
      action: async () => {
        const doc = { id: uid('todo'), title: cmdQuery.trim(), category: 'App', priority: 'standard', recurrence: 'none', dueDate: isoDate(new Date()), dueTime: '', completed: false, status: 'todo', focusMins: 0, notes: '', createdAt: isoDate(new Date()) };
        state.todos.unshift(doc);
        activeTab = 'today'; render();
        await sync.send('POST', '/api/todos', doc, state);
        toast('Task added');
      }
    });
  }
  cmdIndex = Math.min(cmdIndex, Math.max(0, list.length - 1));
  root.innerHTML = `<div id="cmd-bg" class="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-3" style="background:rgba(0,0,0,0.55);backdrop-filter:blur(4px);">
    <div class="panel w-full max-w-lg overflow-hidden fade-in" style="box-shadow:var(--shadow-md);">
      <div class="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border)]">
        <span class="text-[var(--text-muted)]">${ICONS.search}</span>
        <input id="cmd-in" value="${esc(cmdQuery)}" placeholder="Jump, log, or create a task..." class="flex-1 bg-transparent text-sm focus:outline-none" autocomplete="off" />
        <kbd class="mono text-[10px] text-[var(--text-muted)]">ESC</kbd>
      </div>
      <div class="max-h-[50vh] overflow-y-auto scroll-thin p-1.5 space-y-0.5">
        ${list.map((c, i) => `<button data-cmd="${i}" class="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2.5 text-xs cursor-pointer ${i === cmdIndex ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'hover:bg-[var(--surface-hover)]'}">
          <span class="mono text-[10px] text-[var(--text-muted)] w-12 shrink-0">${esc(c.group)}</span>
          <span class="truncate">${esc(c.label)}</span>
        </button>`).join('')}
      </div>
    </div>
  </div>`;
  const inp = document.getElementById('cmd-in'); inp.focus(); inp.setSelectionRange(cmdQuery.length, cmdQuery.length);
  document.getElementById('cmd-bg').onclick = (e) => { if (e.target.id === 'cmd-bg') closeCmd(); };
  inp.oninput = (e) => { cmdQuery = e.target.value; cmdIndex = 0; renderCmd(); };
  inp.onkeydown = (e) => {
    if (e.key === 'Escape') closeCmd();
    else if (e.key === 'ArrowDown') { e.preventDefault(); cmdIndex = Math.min(list.length - 1, cmdIndex + 1); renderCmd(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cmdIndex = Math.max(0, cmdIndex - 1); renderCmd(); }
    else if (e.key === 'Enter' && list[cmdIndex]) { e.preventDefault(); const a = list[cmdIndex].action; closeCmd(); a(); }
  };
  document.querySelectorAll('[data-cmd]').forEach((b) => { b.onclick = () => { const a = list[Number(b.dataset.cmd)]?.action; closeCmd(); if (a) a(); }; });
}

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdOpen ? closeCmd() : openCmd(); }
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); performUndo(); }
  else if (e.key === 'Escape' && holoFullscreen) { holoFullscreen = false; render(); }
});

// ---------- Shared Actions with Undo ----------
async function stepHabit(habitId, delta, dateKey = isoDate(new Date())) {
  const h = state.habits.find((x) => x.id === habitId); if (!h) return;
  h.logs = h.logs || {};
  const prev = h.logs[dateKey];
  const next = Math.max(0, Number((Number(prev || 0) + Number(delta)).toFixed(2)));
  if (next === 0) delete h.logs[dateKey]; else h.logs[dateKey] = next;
  pushUndo(`${h.name} log`, async () => {
    if (prev === undefined) delete h.logs[dateKey]; else h.logs[dateKey] = prev;
    await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
  });
  render();
  await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
  toast(`${h.name}: ${next}/${h.target} ${h.unit}`, { undoable: true });
}

async function deleteTodo(id) {
  const t = state.todos.find((x) => x.id === id); if (!t) return;
  const idx = state.todos.indexOf(t);
  state.todos = state.todos.filter((x) => x.id !== id);
  pushUndo(`delete "${t.title}"`, async () => {
    state.todos.splice(idx, 0, t);
    await sync.send('POST', '/api/todos', t, state);
  });
  render();
  await sync.send('DELETE', `/api/todos/${t.id}`, undefined, state);
  toast('Task deleted', { undoable: true });
}

function exportBackup() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...state }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `batcomputer-2027-backup-${isoDate(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Backup exported', { tone: 'ok' });
}

document.getElementById('import-input').onchange = async (e) => {
  const file = e.target.files?.[0]; if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed.todos) || !Array.isArray(parsed.habits) || !Array.isArray(parsed.goals)) throw new Error('Invalid');
    if (sync.apiMode) {
      const res = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed) });
      if (!res.ok) throw new Error('Server rejected import');
    }
    state = { meta: parsed.meta || state.meta, todos: parsed.todos, habits: parsed.habits, goals: parsed.goals, reviews: parsed.reviews || [], groceries: parsed.groceries || [] };
    sync.saveLocal(state); render(); toast('Backup restored', { tone: 'ok' });
  } catch (_) { toast('Invalid JSON backup', { tone: 'urgent' }); }
  e.target.value = '';
};

// ---------- Modals ----------
function openModal({ title, bodyHtml, submitLabel = 'Save', onSubmit, maxWidth = 'max-w-md' }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div id="m-bg" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" style="background:rgba(0,0,0,0.55);backdrop-filter:blur(4px);">
    <div class="panel w-full ${maxWidth} p-5 max-h-[90vh] overflow-y-auto scroll-thin fade-in" style="box-shadow:var(--shadow-md);">
      <div class="flex items-center justify-between pb-3 border-b border-[var(--border)]">
        <h3 class="text-sm font-semibold">${esc(title)}</h3>
        <button id="m-x" class="btn-icon p-1">${ICONS.x}</button>
      </div>
      <form id="m-form" class="mt-4 space-y-3.5">${bodyHtml}
        <div class="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
          <button type="button" id="m-cancel" class="btn-secondary px-3.5 py-1.5 text-xs">Cancel</button>
          <button type="submit" class="btn-primary px-3.5 py-1.5 text-xs">${esc(submitLabel)}</button>
        </div>
      </form>
    </div>
  </div>`;
  const close = () => { root.innerHTML = ''; window.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);
  document.getElementById('m-x').onclick = close;
  document.getElementById('m-cancel').onclick = close;
  document.getElementById('m-bg').onclick = (e) => { if (e.target.id === 'm-bg') close(); };
  document.getElementById('m-form').onsubmit = async (e) => { e.preventDefault(); const ok = await onSubmit(new FormData(e.target)); if (ok !== false) close(); };
}

function openTodoModal(ex = null, presetDate = '') {
  openModal({
    title: ex ? 'Edit task' : 'New task',
    bodyHtml: `
      <label class="block text-xs text-[var(--text-muted)]">Title<input name="title" required value="${esc(ex?.title || '')}" class="field w-full px-3 py-2 text-sm mt-1" /></label>
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Category<select name="category" class="field w-full px-2.5 py-2 text-xs mt-1">${['App', 'Health', 'Reading', 'Life', 'Admin'].map((c) => `<option ${(ex?.category || 'App') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="block text-xs text-[var(--text-muted)]">Priority<select name="priority" class="field w-full px-2.5 py-2 text-xs mt-1">${[['standard', 'Normal'], ['high', 'High'], ['critical', 'Urgent']].map(([v, l]) => `<option value="${v}" ${(ex?.priority || 'standard') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <label class="block text-xs text-[var(--text-muted)]">Date<input name="dueDate" type="date" value="${esc(ex?.dueDate || presetDate || isoDate(new Date()))}" class="field w-full px-2 py-2 text-xs mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Time<input name="dueTime" type="time" value="${esc(ex?.dueTime || '')}" class="field w-full px-2 py-2 text-xs mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Repeat<select name="recurrence" class="field w-full px-2 py-2 text-xs mt-1">${[['none', 'None'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly']].map(([v, l]) => `<option value="${v}" ${(ex?.recurrence || 'none') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <label class="block text-xs text-[var(--text-muted)]">Notes<textarea name="notes" rows="2" class="field w-full p-2.5 text-xs mt-1">${esc(ex?.notes || '')}</textarea></label>
    `,
    onSubmit: async (fd) => {
      const p = {
        title: String(fd.get('title') || '').trim(),
        category: String(fd.get('category')),
        priority: String(fd.get('priority')),
        dueDate: String(fd.get('dueDate') || ''),
        dueTime: String(fd.get('dueTime') || ''),
        recurrence: String(fd.get('recurrence') || 'none'),
        notes: String(fd.get('notes') || '').trim()
      };
      if (!p.title) return false;
      if (ex) { Object.assign(ex, p); render(); await sync.send('PATCH', `/api/todos/${ex.id}`, p, state); }
      else { const d = { id: uid('todo'), ...p, completed: false, status: 'todo', focusMins: 0, createdAt: isoDate(new Date()) }; state.todos.unshift(d); render(); await sync.send('POST', '/api/todos', d, state); }
    }
  });
}

function openHabitModal(ex = null) {
  openModal({
    title: ex ? 'Edit habit' : 'New habit',
    bodyHtml: `
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Name<input name="name" required value="${esc(ex?.name || '')}" class="field w-full px-3 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Icon<select name="icon" class="field w-full px-2.5 py-2 text-xs mt-1">${['dumbbell', 'book', 'droplet', 'moon', 'target'].map((i) => `<option ${(ex?.icon || 'target') === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <label class="block text-xs text-[var(--text-muted)]">Target<input name="target" type="number" step="0.1" min="0.1" value="${esc(ex?.target ?? 1)}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Unit<input name="unit" value="${esc(ex?.unit || 'session')}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Color<input name="color" type="color" value="${esc(ex?.color || '#e5b93b')}" class="field w-full h-9 p-1 mt-1" /></label>
      </div>`,
    onSubmit: async (fd) => {
      const p = { name: String(fd.get('name') || '').trim(), icon: String(fd.get('icon')), target: Math.max(0.1, Number(fd.get('target') || 1)), unit: String(fd.get('unit') || 'session').trim(), color: String(fd.get('color') || '#e5b93b') };
      if (!p.name) return false;
      if (ex) { Object.assign(ex, p); render(); await sync.send('PATCH', `/api/habits/${ex.id}`, p, state); }
      else { const d = { id: uid('habit'), ...p, step: p.target >= 10 ? 5 : 0.5, logs: {} }; state.habits.push(d); render(); await sync.send('POST', '/api/habits', d, state); }
    }
  });
}

function openHabitLogModal(h, dk) {
  openModal({
    title: `Log ${h.name} (${dk})`,
    maxWidth: 'max-w-xs',
    bodyHtml: `<label class="block text-xs text-[var(--text-muted)]">Amount (${esc(h.unit)})<input name="val" type="number" step="0.1" min="0" value="${Number((h.logs || {})[dk] || 0)}" class="field w-full px-3 py-2 text-base mono mt-1" /></label>`,
    onSubmit: async (fd) => {
      const v = Math.max(0, Number(fd.get('val') || 0));
      h.logs = h.logs || {};
      if (v === 0) delete h.logs[dk]; else h.logs[dk] = v;
      render(); await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
    }
  });
}

function openGoalModal(ex = null) {
  openModal({
    title: ex ? 'Edit goal' : 'New 2027 goal',
    bodyHtml: `
      <label class="block text-xs text-[var(--text-muted)]">Title<input name="title" required value="${esc(ex?.title || '')}" class="field w-full px-3 py-2 text-sm mt-1" /></label>
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Category<input name="category" value="${esc(ex?.category || 'Personal')}" class="field w-full px-2.5 py-2 text-xs mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Deadline<input name="deadline" type="date" value="${esc(ex?.deadline || '2027-12-31')}" class="field w-full px-2.5 py-2 text-xs mt-1" /></label>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <label class="block text-xs text-[var(--text-muted)]">Current<input name="current" type="number" step="0.1" value="${esc(ex?.current ?? 0)}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Target<input name="target" type="number" step="0.1" min="0.1" value="${esc(ex?.target ?? 10)}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Unit<input name="unit" value="${esc(ex?.unit || 'steps')}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
      </div>
      <label class="block text-xs text-[var(--text-muted)]">Notes<textarea name="notes" rows="2" class="field w-full p-2.5 text-xs mt-1">${esc(ex?.notes || '')}</textarea></label>`,
    onSubmit: async (fd) => {
      const p = { title: String(fd.get('title') || '').trim(), category: String(fd.get('category') || 'Personal').trim(), deadline: String(fd.get('deadline') || ''), current: Math.max(0, Number(fd.get('current') || 0)), target: Math.max(0.1, Number(fd.get('target') || 1)), unit: String(fd.get('unit') || '').trim(), notes: String(fd.get('notes') || '').trim() };
      if (!p.title) return false;
      if (ex) { Object.assign(ex, p); render(); await sync.send('PATCH', `/api/goals/${ex.id}`, p, state); }
      else { const d = { id: uid('goal'), kind: 'standard', status: 'on_track', ...p, milestones: [] }; state.goals.push(d); render(); await sync.send('POST', '/api/goals', d, state); }
    }
  });
}

function openReviewModal(ex = null) {
  openModal({
    title: ex ? 'Edit review' : 'New weekly review',
    maxWidth: 'max-w-sm',
    bodyHtml: `
      <label class="block text-xs text-[var(--text-muted)]">Label<input name="label" required value="${esc(ex?.label || 'Weekly review')}" class="field w-full px-3 py-2 text-sm mt-1" /></label>
      <label class="block text-xs text-[var(--text-muted)]">Week start<input name="weekKey" type="date" required value="${esc(ex?.weekKey || getWeekKey(new Date()))}" class="field w-full px-3 py-2 text-xs mt-1" /></label>`,
    onSubmit: async (fd) => {
      const label = String(fd.get('label') || '').trim(), weekKey = String(fd.get('weekKey') || '').trim();
      if (!label || !weekKey) return false;
      if (ex) { ex.label = label; ex.weekKey = weekKey; render(); await sync.send('PATCH', `/api/reviews/${ex.id}`, { label, weekKey }, state); }
      else { const d = { id: uid('rev'), weekKey, label, score: 7, wentWell: [], didntGoWell: [], topThree: [], notes: '' }; state.reviews.unshift(d); selectedReviewId = d.id; render(); await sync.send('POST', '/api/reviews', d, state); }
    }
  });
}

function openGrocModal(ex = null) {
  openModal({
    title: ex ? 'Edit item' : 'Add item',
    maxWidth: 'max-w-sm',
    bodyHtml: `
      <label class="block text-xs text-[var(--text-muted)]">Item<input name="name" required value="${esc(ex?.name || '')}" class="field w-full px-3 py-2 text-sm mt-1" /></label>
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Qty<input name="qty" value="${esc(ex?.qty || '')}" class="field w-full px-2.5 py-2 text-xs mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Category<select name="category" class="field w-full px-2.5 py-2 text-xs mt-1">${['Produce', 'Protein', 'Dairy', 'Pantry', 'Drinks', 'Other'].map((c) => `<option ${(ex?.category || 'Produce') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      </div>`,
    onSubmit: async (fd) => {
      const p = { name: String(fd.get('name') || '').trim(), qty: String(fd.get('qty') || '').trim(), category: String(fd.get('category') || 'Other') };
      if (!p.name) return false;
      if (ex) { Object.assign(ex, p); render(); await sync.send('PATCH', `/api/groceries/${ex.id}`, p, state); }
      else { const d = { id: uid('groc'), ...p, checked: false }; state.groceries.unshift(d); render(); await sync.send('POST', '/api/groceries', d, state); }
    }
  });
}

// ---------- Render & Event Wiring ----------
function bindTodoListEvents() {
  document.querySelectorAll('[data-toggle-todo]').forEach((b) => {
    b.onclick = async () => {
      const t = state.todos.find((x) => x.id === b.dataset.toggleTodo); if (!t) return;
      t.completed = !t.completed; t.status = t.completed ? 'done' : 'todo';
      render();
      await sync.send('PATCH', `/api/todos/${t.id}`, { completed: t.completed, status: t.status }, state);
    };
  });
  document.querySelectorAll('[data-focus-todo]').forEach((b) => { b.onclick = () => startFocus(b.dataset.focusTodo); });
  document.querySelectorAll('[data-edit-todo]').forEach((b) => { b.onclick = () => { const t = state.todos.find((x) => x.id === b.dataset.editTodo); if (t) openTodoModal(t); }; });
  document.querySelectorAll('[data-del-todo]').forEach((b) => { b.onclick = () => deleteTodo(b.dataset.delTodo); });

  // HTML5 Drag-and-Drop on Kanban columns
  document.querySelectorAll('[data-drag-id]').forEach((card) => {
    card.ondragstart = () => { dragTodoId = card.dataset.dragId; card.classList.add('dragging'); };
    card.ondragend = () => { card.classList.remove('dragging'); dragTodoId = null; document.querySelectorAll('.kanban-col').forEach((c) => c.classList.remove('drag-over')); };
  });
  document.querySelectorAll('[data-drop-col]').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('drag-over'); };
    col.ondragleave = () => col.classList.remove('drag-over');
    col.ondrop = async (e) => {
      e.preventDefault(); col.classList.remove('drag-over');
      if (!dragTodoId) return;
      const t = state.todos.find((x) => x.id === dragTodoId); if (!t) return;
      const next = col.dataset.dropCol;
      t.status = next; t.completed = next === 'done';
      render();
      await sync.send('PATCH', `/api/todos/${t.id}`, { status: t.status, completed: t.completed }, state);
    };
  });
}

function render() {
  const views = {
    overview: renderOverview,
    training: renderTraining,
    today: renderToday,
    calendar: renderCalendar,
    habits: renderHabits,
    goals: renderGoals,
    review: renderReview,
    groceries: renderGroceries
  };
  document.getElementById('app').innerHTML = `<div class="shell">${renderHeader()}<main class="main-stage">${(views[activeTab] || renderOverview)()}</main></div>`;
  bindEvents();
  if (activeTab === 'overview') {
    holo.mount(document.getElementById('holo-canvas'), () => state, (tab) => { activeTab = tab; render(); }, isHabitDone);
  } else {
    holo.unmount();
  }
}

function bindEvents() {
  document.getElementById('btn-theme')?.addEventListener('click', toggleTheme);
  document.getElementById('btn-theme-m')?.addEventListener('click', toggleTheme);
  document.getElementById('btn-cmd')?.addEventListener('click', openCmd);
  document.getElementById('btn-cmd-m')?.addEventListener('click', openCmd);
  document.getElementById('btn-undo')?.addEventListener('click', performUndo);
  document.getElementById('btn-focus')?.addEventListener('click', () => { focus.open = true; focus.minimized = false; renderFocus(); });
  document.getElementById('btn-focus-m')?.addEventListener('click', () => { focus.open = true; focus.minimized = false; renderFocus(); });
  document.getElementById('btn-rail-toggle')?.addEventListener('click', () => {
    railCollapsed = !railCollapsed;
    localStorage.setItem('batcomputer_rail_collapsed', railCollapsed ? '1' : '0');
    render();
  });
  document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { holoFullscreen = false; activeTab = b.dataset.tab; render(); }; });

  // Heatmap tooltip
  const tip = document.getElementById('tip');
  document.querySelectorAll('[data-tip]').forEach((el) => {
    el.onmouseenter = (e) => { tip.textContent = el.dataset.tip; tip.classList.remove('hidden'); tip.style.left = `${Math.min(window.innerWidth - 190, e.clientX + 10)}px`; tip.style.top = `${e.clientY - 32}px`; };
    el.onmouseleave = () => tip.classList.add('hidden');
  });

  bindTodoListEvents();

  if (activeTab === 'training') {
    document.getElementById('btn-begin-drill')?.addEventListener('click', () => {
      const nn = getNonNegotiable();
      startFocus(nn && !nn.completed ? nn.id : null);
    });
    document.getElementById('btn-open-audit-tr')?.addEventListener('click', openNightlyAuditModal);
    document.querySelectorAll('[data-toggle-rule]').forEach((b) => {
      b.onclick = async () => {
        const todayKey = isoDate(new Date());
        const r = (state.meta?.codeRules || []).find((x) => x.id === b.dataset.toggleRule);
        if (!r) return;
        r.logs = r.logs || {};
        if (Number(r.logs[todayKey] || 0) >= 1) delete r.logs[todayKey];
        else r.logs[todayKey] = 1;
        render();
        await sync.send('PATCH', '/api/meta', { codeRules: state.meta.codeRules }, state);
      };
    });
    document.querySelectorAll('[data-del-rule]').forEach((b) => {
      b.onclick = async () => {
        state.meta.codeRules = (state.meta?.codeRules || []).filter((x) => x.id !== b.dataset.delRule);
        render();
        await sync.send('PATCH', '/api/meta', { codeRules: state.meta.codeRules }, state);
      };
    });
    document.getElementById('form-add-rule')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = e.target.querySelector('[name="text"]').value.trim();
      if (!text) return;
      state.meta.codeRules = [...(state.meta?.codeRules || []), { id: uid('rule'), text, logs: {} }];
      render();
      await sync.send('PATCH', '/api/meta', { codeRules: state.meta.codeRules }, state);
      toast('Standard added to your Code');
    });
    document.querySelectorAll('[data-del-cont]').forEach((b) => {
      b.onclick = async () => {
        state.meta.contingencies = (state.meta?.contingencies || []).filter((x) => x.id !== b.dataset.delCont);
        render();
        await sync.send('PATCH', '/api/meta', { contingencies: state.meta.contingencies }, state);
      };
    });
    document.getElementById('form-add-cont')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const trigger = e.target.querySelector('[name="trigger"]').value.trim();
      const response = e.target.querySelector('[name="response"]').value.trim();
      if (!trigger || !response) return;
      state.meta.contingencies = [...(state.meta?.contingencies || []), { id: uid('if'), trigger, response }];
      render();
      await sync.send('PATCH', '/api/meta', { contingencies: state.meta.contingencies }, state);
      toast('Contingency locked');
    });
  }

  if (activeTab === 'overview') {
    document.querySelectorAll('[data-holo-mode]').forEach((b) => { b.onclick = () => { holo.mode = b.dataset.holoMode; render(); }; });
    document.getElementById('holo-reset')?.addEventListener('click', () => holo.reset());
    document.getElementById('holo-full')?.addEventListener('click', () => { holoFullscreen = !holoFullscreen; render(); });
    document.getElementById('holo-full-exit')?.addEventListener('click', () => { holoFullscreen = false; render(); });
    document.getElementById('btn-audit')?.addEventListener('click', openNightlyAuditModal);
    document.getElementById('q-prev')?.addEventListener('click', () => { quoteOffset -= 1; render(); });
    document.getElementById('q-next')?.addEventListener('click', () => { quoteOffset += 1; render(); });
    document.querySelectorAll('[data-lock-nn]').forEach((b) => { b.onclick = () => setNonNegotiable(b.dataset.lockNn); });
    document.querySelectorAll('[data-vuln-action]').forEach((b) => {
      b.onclick = () => {
        const act = b.dataset.vulnAction;
        if (act === 'focus') startFocus(b.dataset.vulnId);
        else if (act === 'tab') { activeTab = b.dataset.vulnTab; render(); }
        else if (act === 'habit') stepHabit(b.dataset.vulnId, Number(b.dataset.vulnDelta || 1));
        else if (act === 'audit') openNightlyAuditModal();
      };
    });
    document.getElementById('btn-export')?.addEventListener('click', exportBackup);
    document.getElementById('btn-import')?.addEventListener('click', () => document.getElementById('import-input').click());
    document.querySelectorAll('[data-step-habit]').forEach((b) => { b.onclick = () => stepHabit(b.dataset.stepHabit, Number(b.dataset.delta || 1)); });
    document.querySelectorAll('[data-ov-top3]').forEach((b) => {
      b.onclick = async () => {
        const rev = state.reviews.find((r) => r.id === b.dataset.ovTop3);
        const it = (rev?.topThree || []).find((x) => x.id === b.dataset.itemId); if (!it) return;
        it.done = !it.done; render();
        await sync.send('PATCH', `/api/reviews/${rev.id}`, { topThree: rev.topThree }, state);
      };
    });
  }

  if (activeTab === 'today') {
    document.getElementById('btn-new-todo')?.addEventListener('click', () => openTodoModal());
    document.querySelectorAll('[data-todo-view]').forEach((b) => { b.onclick = () => { todoView = b.dataset.todoView; render(); }; });
    document.querySelectorAll('[data-todo-filter]').forEach((b) => { b.onclick = () => { todoFilter = b.dataset.todoFilter; render(); }; });
    document.getElementById('btn-clear-done')?.addEventListener('click', async () => {
      const done = state.todos.filter((t) => t.completed);
      state.todos = state.todos.filter((t) => !t.completed);
      pushUndo(`clear ${done.length} tasks`, async () => {
        state.todos.push(...done);
        await Promise.all(done.map((t) => sync.send('POST', '/api/todos', t, state)));
      });
      render();
      await Promise.all(done.map((t) => sync.send('DELETE', `/api/todos/${t.id}`, undefined, state)));
      toast(`Cleared ${done.length} completed tasks`, { undoable: true });
    });
    document.getElementById('quick-todo')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('qt-title').value.trim(); if (!title) return;
      const doc = { id: uid('todo'), title, category: document.getElementById('qt-cat').value, priority: document.getElementById('qt-pri').value, recurrence: document.getElementById('qt-rec').value, dueDate: isoDate(new Date()), dueTime: '', completed: false, status: 'todo', focusMins: 0, notes: '', createdAt: isoDate(new Date()) };
      state.todos.unshift(doc); render();
      await sync.send('POST', '/api/todos', doc, state);
    });
    // Targeted DOM update — input NEVER loses focus!
    const search = document.getElementById('todo-search');
    if (search) {
      search.oninput = (e) => {
        todoSearch = e.target.value;
        document.getElementById('todo-list-container').innerHTML = renderTodoItemsMarkup();
        bindTodoListEvents();
      };
    }
  }

  if (activeTab === 'calendar') {
    document.getElementById('cal-prev')?.addEventListener('click', () => { calMonthOffset -= 1; render(); });
    document.getElementById('cal-next')?.addEventListener('click', () => { calMonthOffset += 1; render(); });
    document.getElementById('cal-today')?.addEventListener('click', () => { calMonthOffset = 0; selectedCalDate = isoDate(new Date()); render(); });
    document.getElementById('cal-add-todo')?.addEventListener('click', () => openTodoModal(null, selectedCalDate));
    document.querySelectorAll('[data-cal-date]').forEach((b) => { b.onclick = () => { selectedCalDate = b.dataset.calDate; render(); }; });
    document.querySelectorAll('[data-toggle-habit]').forEach((b) => {
      b.onclick = async () => {
        const h = state.habits.find((x) => x.id === b.dataset.toggleHabit);
        const dk = b.dataset.habitDate; if (!h || !dk) return;
        h.logs = h.logs || {};
        if (isHabitDone(h, dk)) delete h.logs[dk]; else h.logs[dk] = Number(h.target || 1);
        render(); await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
      };
    });
  }

  if (activeTab === 'habits') {
    document.getElementById('hab-prev')?.addEventListener('click', () => { habitWeekOffset -= 1; render(); });
    document.getElementById('hab-next')?.addEventListener('click', () => { habitWeekOffset += 1; render(); });
    document.getElementById('hab-today')?.addEventListener('click', () => { habitWeekOffset = 0; render(); });
    document.getElementById('btn-new-habit')?.addEventListener('click', () => openHabitModal());
    document.querySelectorAll('[data-step-habit]').forEach((b) => { b.onclick = () => stepHabit(b.dataset.stepHabit, Number(b.dataset.delta || 1)); });
    document.querySelectorAll('[data-toggle-habit]').forEach((b) => {
      b.onclick = async (e) => {
        const h = state.habits.find((x) => x.id === b.dataset.toggleHabit);
        const dk = b.dataset.habitDate; if (!h || !dk) return;
        if (e.shiftKey) { openHabitLogModal(h, dk); return; }
        h.logs = h.logs || {};
        if (isHabitDone(h, dk)) delete h.logs[dk]; else h.logs[dk] = Number(h.target || 1);
        render(); await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
      };
    });
    document.querySelectorAll('[data-log-habit]').forEach((b) => { b.onclick = () => { const h = state.habits.find((x) => x.id === b.dataset.logHabit); if (h) openHabitLogModal(h, b.dataset.logDate); }; });
    document.querySelectorAll('[data-edit-habit]').forEach((b) => { b.onclick = () => { const h = state.habits.find((x) => x.id === b.dataset.editHabit); if (h) openHabitModal(h); }; });
    document.querySelectorAll('[data-del-habit]').forEach((b) => {
      b.onclick = async () => {
        const h = state.habits.find((x) => x.id === b.dataset.delHabit); if (!h) return;
        const idx = state.habits.indexOf(h);
        state.habits = state.habits.filter((x) => x.id !== h.id);
        pushUndo(`delete "${h.name}"`, async () => { state.habits.splice(idx, 0, h); await sync.send('POST', '/api/habits', h, state); });
        render(); await sync.send('DELETE', `/api/habits/${h.id}`, undefined, state);
        toast('Habit removed', { undoable: true });
      };
    });
  }

  if (activeTab === 'goals') {
    document.getElementById('btn-new-goal')?.addEventListener('click', () => openGoalModal());
    document.querySelectorAll('[data-edit-goal]').forEach((b) => { b.onclick = () => { const g = state.goals.find((x) => x.id === b.dataset.editGoal); if (g) openGoalModal(g); }; });
    document.querySelectorAll('[data-del-goal]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.delGoal); if (!g) return;
        const idx = state.goals.indexOf(g);
        state.goals = state.goals.filter((x) => x.id !== g.id);
        pushUndo(`delete "${g.title}"`, async () => { state.goals.splice(idx, 0, g); await sync.send('POST', '/api/goals', g, state); });
        render(); await sync.send('DELETE', `/api/goals/${g.id}`, undefined, state);
        toast('Goal deleted', { undoable: true });
      };
    });
    document.querySelectorAll('[data-step-goal]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.stepGoal); if (!g) return;
        g.current = Math.max(0, Math.min(Number(g.target || 1), Number((Number(g.current || 0) + Number(b.dataset.delta || 0)).toFixed(1))));
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { current: g.current }, state);
      };
    });
    // Run log add/delete
    document.querySelectorAll('[data-add-run]').forEach((f) => {
      f.onsubmit = async (e) => {
        e.preventDefault();
        const g = state.goals.find((x) => x.id === f.dataset.addRun); if (!g) return;
        const dist = Number(f.querySelector('[name="distance"]').value);
        if (!dist || dist <= 0) return;
        g.runLogs = g.runLogs || [];
        g.runLogs.push({ id: uid('run'), date: isoDate(new Date()), distance: dist, durationMin: Number(f.querySelector('[name="durationMin"]').value || 0), note: f.querySelector('[name="note"]').value.trim() });
        g.current = Number((Number(g.current || 0) + dist).toFixed(1));
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { runLogs: g.runLogs, current: g.current }, state);
        toast(`Logged ${dist} km`);
      };
    });
    document.querySelectorAll('[data-del-run]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.delRun); if (!g) return;
        const r = (g.runLogs || []).find((x) => x.id === b.dataset.runId); if (!r) return;
        g.runLogs = g.runLogs.filter((x) => x.id !== r.id);
        g.current = Math.max(0, Number((Number(g.current || 0) - Number(r.distance || 0)).toFixed(1)));
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { runLogs: g.runLogs, current: g.current }, state);
      };
    });
    // Book shelf add/cycle/delete
    document.querySelectorAll('[data-add-book]').forEach((f) => {
      f.onsubmit = async (e) => {
        e.preventDefault();
        const g = state.goals.find((x) => x.id === f.dataset.addBook); if (!g) return;
        const title = f.querySelector('[name="title"]').value.trim(); if (!title) return;
        g.books = g.books || [];
        g.books.push({ id: uid('bk'), title, author: f.querySelector('[name="author"]').value.trim(), status: f.querySelector('[name="status"]').value, rating: 0, finishedAt: '' });
        g.current = g.books.filter((b) => b.status === 'finished').length;
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { books: g.books, current: g.current }, state);
      };
    });
    document.querySelectorAll('[data-cycle-book]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.cycleBook);
        const bk = (g?.books || []).find((x) => x.id === b.dataset.bookId); if (!bk) return;
        const next = { queued: 'reading', reading: 'finished', finished: 'queued' }[bk.status] || 'reading';
        bk.status = next; bk.finishedAt = next === 'finished' ? isoDate(new Date()) : '';
        g.current = g.books.filter((x) => x.status === 'finished').length;
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { books: g.books, current: g.current }, state);
      };
    });
    document.querySelectorAll('[data-del-book]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.delBook); if (!g) return;
        g.books = (g.books || []).filter((x) => x.id !== b.dataset.bookId);
        g.current = g.books.filter((x) => x.status === 'finished').length;
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { books: g.books, current: g.current }, state);
      };
    });
    // Milestones
    document.querySelectorAll('[data-add-ms]').forEach((b) => {
      b.onclick = () => {
        const g = state.goals.find((x) => x.id === b.dataset.addMs); if (!g) return;
        openModal({ title: 'Add milestone', maxWidth: 'max-w-sm', bodyHtml: `<input name="title" required class="field w-full px-3 py-2 text-sm" placeholder="Milestone..." />`, onSubmit: async (fd) => { const t = String(fd.get('title') || '').trim(); if (!t) return false; g.milestones = g.milestones || []; g.milestones.push({ id: uid('ms'), title: t, done: false }); render(); await sync.send('PATCH', `/api/goals/${g.id}`, { milestones: g.milestones }, state); } });
      };
    });
    document.querySelectorAll('[data-toggle-ms]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.toggleMs);
        const m = (g?.milestones || []).find((x) => x.id === b.dataset.msId); if (!m) return;
        m.done = !m.done;
        if (g.kind === 'standard') { g.current = g.milestones.filter((x) => x.done).length; g.target = g.milestones.length; }
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { milestones: g.milestones, current: g.current, target: g.target }, state);
      };
    });
    document.querySelectorAll('[data-del-ms]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.delMs); if (!g) return;
        g.milestones = (g.milestones || []).filter((x) => x.id !== b.dataset.msId);
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { milestones: g.milestones }, state);
      };
    });
  }

  if (activeTab === 'review') {
    document.getElementById('btn-new-review')?.addEventListener('click', () => openReviewModal());
    document.querySelectorAll('[data-sel-review]').forEach((b) => { b.onclick = () => { selectedReviewId = b.dataset.selReview; render(); }; });
    const active = state.reviews.find((r) => r.id === selectedReviewId);
    if (active) {
      document.querySelector('[data-edit-review]')?.addEventListener('click', () => openReviewModal(active));
      document.querySelector('[data-del-review]')?.addEventListener('click', async () => {
        const idx = state.reviews.indexOf(active);
        state.reviews = state.reviews.filter((r) => r.id !== active.id);
        pushUndo('delete review', async () => { state.reviews.splice(idx, 0, active); selectedReviewId = active.id; await sync.send('POST', '/api/reviews', active, state); });
        selectedReviewId = state.reviews[0]?.id || null;
        render(); await sync.send('DELETE', `/api/reviews/${active.id}`, undefined, state);
        toast('Review deleted', { undoable: true });
      });
      const sc = document.getElementById('rev-score'), sv = document.getElementById('rev-score-val');
      if (sc && sv) { sc.oninput = () => { sv.textContent = `${sc.value}/10`; }; sc.onchange = async () => { active.score = Number(sc.value); await sync.send('PATCH', `/api/reviews/${active.id}`, { score: active.score }, state); }; }
      document.getElementById('btn-save-notes')?.addEventListener('click', async () => { active.notes = document.getElementById('rev-notes').value; await sync.send('PATCH', `/api/reviews/${active.id}`, { notes: active.notes }, state); toast('Notes saved', { tone: 'ok' }); });
      document.querySelectorAll('[data-add-rev-item]').forEach((f) => {
        f.onsubmit = async (e) => {
          e.preventDefault();
          const fld = f.dataset.addRevItem, txt = f.querySelector('input').value.trim(); if (!txt) return;
          active[fld] = active[fld] || [];
          active[fld].push(fld === 'topThree' ? { id: uid('t3'), text: txt, done: false } : { id: uid('ri'), text: txt });
          render(); await sync.send('PATCH', `/api/reviews/${active.id}`, { [fld]: active[fld] }, state);
        };
      });
      document.querySelectorAll('[data-toggle-top3]').forEach((b) => { b.onclick = async () => { const it = (active.topThree || []).find((x) => x.id === b.dataset.toggleTop3); if (!it) return; it.done = !it.done; render(); await sync.send('PATCH', `/api/reviews/${active.id}`, { topThree: active.topThree }, state); }; });
      document.querySelectorAll('[data-promote-top3]').forEach((b) => {
        b.onclick = async () => {
          const it = (active.topThree || []).find((x) => x.id === b.dataset.promoteTop3); if (!it) return;
          const doc = { id: uid('todo'), title: it.text, category: 'App', priority: 'high', recurrence: 'none', dueDate: isoDate(new Date()), dueTime: '', completed: false, status: 'todo', focusMins: 0, notes: 'From weekly review', createdAt: isoDate(new Date()) };
          state.todos.unshift(doc); await sync.send('POST', '/api/todos', doc, state);
          toast('Added to Today', { tone: 'ok' });
        };
      });
      document.querySelectorAll('[data-del-rev-item]').forEach((b) => {
        b.onclick = async () => {
          const fld = b.dataset.delRevItem;
          active[fld] = (active[fld] || []).filter((x) => x.id !== b.dataset.itemId);
          render(); await sync.send('PATCH', `/api/reviews/${active.id}`, { [fld]: active[fld] }, state);
        };
      });
    }
  }

  if (activeTab === 'groceries') {
    const staples = [
      { name: 'Eggs', qty: '12 pcs', category: 'Protein' },
      { name: 'Greek yogurt', qty: '1 tub', category: 'Dairy' },
      { name: 'Rolled oats', qty: '1 kg', category: 'Pantry' },
      { name: 'Spinach', qty: '1 bag', category: 'Produce' },
      { name: 'Bananas', qty: '1 bunch', category: 'Produce' },
      { name: 'Electrolytes', qty: '1 box', category: 'Drinks' },
      { name: 'Coffee beans', qty: '500 g', category: 'Drinks' }
    ];
    document.querySelectorAll('[data-groc-view]').forEach((b) => { b.onclick = () => { groceryView = b.dataset.grocView; render(); }; });
    document.querySelectorAll('[data-groc-filter]').forEach((b) => { b.onclick = () => { groceryFilter = b.dataset.grocFilter; render(); }; });
    document.querySelectorAll('[data-groc-cat]').forEach((b) => { b.onclick = () => { groceryCat = b.dataset.grocCat; render(); }; });
    document.getElementById('btn-copy-groc')?.addEventListener('click', async () => {
      const txt = state.groceries.filter((g) => !g.checked).map((g) => `• ${g.name}${g.qty ? ` (${g.qty})` : ''}`).join('\n');
      if (!txt) return toast('Nothing left to buy');
      try { await navigator.clipboard.writeText(txt); toast('Shopping list copied', { tone: 'ok' }); } catch (_) { toast('Copy blocked by browser', { tone: 'urgent' }); }
    });
    document.getElementById('btn-clear-groc')?.addEventListener('click', async () => {
      const removed = state.groceries.filter((g) => g.checked);
      state.groceries = state.groceries.filter((g) => !g.checked);
      pushUndo(`clear ${removed.length} items`, async () => { state.groceries.push(...removed); await Promise.all(removed.map((g) => sync.send('POST', '/api/groceries', g, state))); });
      render();
      if (sync.apiMode) await sync.send('POST', '/api/groceries/clear-checked', undefined, state);
      else sync.saveLocal(state);
      toast(`Cleared ${removed.length} items`, { undoable: true });
    });
    document.querySelectorAll('[data-staple]').forEach((b) => {
      b.onclick = async () => {
        const doc = { id: uid('groc'), ...staples[Number(b.dataset.staple)], checked: false };
        state.groceries.unshift(doc); render(); await sync.send('POST', '/api/groceries', doc, state);
      };
    });
    document.getElementById('quick-groc')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('qg-name').value.trim(); if (!name) return;
      const doc = { id: uid('groc'), name, qty: document.getElementById('qg-qty').value.trim(), category: document.getElementById('qg-cat').value, checked: false };
      state.groceries.unshift(doc); render(); await sync.send('POST', '/api/groceries', doc, state);
    });
    document.querySelectorAll('[data-toggle-groc]').forEach((b) => {
      b.onclick = async () => {
        const g = state.groceries.find((x) => x.id === b.dataset.toggleGroc); if (!g) return;
        g.checked = !g.checked; render(); await sync.send('PATCH', `/api/groceries/${g.id}`, { checked: g.checked }, state);
      };
    });
    document.querySelectorAll('[data-edit-groc]').forEach((b) => { b.onclick = () => { const g = state.groceries.find((x) => x.id === b.dataset.editGroc); if (g) openGrocModal(g); }; });
    document.querySelectorAll('[data-del-groc]').forEach((b) => {
      b.onclick = async () => {
        const g = state.groceries.find((x) => x.id === b.dataset.delGroc); if (!g) return;
        const idx = state.groceries.indexOf(g);
        state.groceries = state.groceries.filter((x) => x.id !== g.id);
        pushUndo(`remove "${g.name}"`, async () => { state.groceries.splice(idx, 0, g); await sync.send('POST', '/api/groceries', g, state); });
        render(); await sync.send('DELETE', `/api/groceries/${g.id}`, undefined, state);
        toast('Item removed', { undoable: true });
      };
    });
  }
}

// ---------- Boot ----------
(async function boot() {
  try { const t = localStorage.getItem(THEME_KEY); if (t === 'light' || t === 'dark') applyTheme(t); } catch (_) {}
  state = await sync.bootstrap(buildSeedData);
  // Gracefully hydrate new optional fields for existing Atlas documents
  state.goals.forEach((g) => {
    if (!g.kind) g.kind = /marathon|run/i.test(g.title) ? 'running' : /book/i.test(g.title) ? 'books' : 'standard';
    if (g.kind === 'running' && !Array.isArray(g.runLogs)) g.runLogs = buildSeedData().goals[0].runLogs;
    if (g.kind === 'books' && !Array.isArray(g.books)) g.books = buildSeedData().goals[1].books;
  });
  state.todos.forEach((t) => { if (!t.dueDate) t.dueDate = isoDate(new Date()); if (!t.recurrence) t.recurrence = 'none'; });
  state.meta = state.meta || {};
  if (!Array.isArray(state.meta.codeRules) || state.meta.codeRules.length === 0) state.meta.codeRules = DEFAULT_CODE_RULES.map((r) => ({ ...r, logs: {} }));
  if (!Array.isArray(state.meta.contingencies) || state.meta.contingencies.length === 0) state.meta.contingencies = DEFAULT_CONTINGENCIES.map((c) => ({ ...c }));
  if (state.reviews?.length) selectedReviewId = state.reviews[0].id;
  render();
  renderFocus();
})();
