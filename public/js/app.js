import {
  isoDate, parseIso, addDays, getMonday, getWeekKey, getWeekDays,
  formatShortDate, formatLongDate, daysUntil, uid, esc, formatTimer,
  svgRing, svgAreaChart, ICONS, timeToCutoff
} from './utils.js';
import { SyncClient } from './api.js';
import { Holo3D } from './holo3d.js';
import { renderAnatomySvg } from './anatomy.js';
import { CaveAudio } from './rain.js';
import { buildSeedData } from './seed.js';
import { getHourlyQuote } from './quotes.js';
import { parseBrainDump, layoutOverlapLanes, inferCategory } from './parser.js';
import { computeCorrelations, computeWeeklyDigest, fetchAiCoachDigest, getStoredAiKey, setStoredAiKey } from './insights-engine.js';
import { renderFinanceView } from './finance.js';
import { renderArchiveView, openMorningBriefing, openEveningDebrief, openOverdueTriage } from './rituals.js';
import { createShortcutHandler } from './shortcuts.js';
import { AmbienceMixer } from './audio-mixer.js';
import { getTone, speakBriefing } from './tone.js';
import { parseIcsEvents, exportBlocksToIcs, autoPlanDay } from './calendar-ics.js';
import { computeWorkoutStats, computeMuscleLevels, renderWorkoutLogger } from './workout.js';
import {
  normalizeNutrition, computeDayNutrition, renderNutritionView
} from './nutrition.js';
import { openSosShield, openFocusCockpit } from './sos-cockpit.js';
import {
  computeMementoMori, renderBossFightView, renderHabitStacksPanel,
  renderVaultView, openWrappedModal, openCaseFileModal
} from './rpg-vault.js';
import {
  defaultDeen, getCachedPrayerTimes, fetchPrayerTimes, renderDeenView, DHIKR_PRESETS
} from './deen.js';
import {
  DEFAULT_PROTOCOLS, previewProtocol, applyProtocolToState, renderProtocolsView
} from './protocols.js';
import {
  JOURNAL_TEMPLATES, JOURNAL_PROMPTS, countWords, filterJournalEntries,
  formatJournalMarkdown, formatEntryMarkdown, parseTagsInput,
  renderJournalListMarkup, renderJournalView
} from './journal.js';
import { infoBtn, infoBox, toggleInfoInPlace, setAllInfoOpen } from './info-tabs.js';
import { attachHoldConfirm, initMagneticButtons, snapshotActivePills, syncInteractions, triggerSquash } from './interactions.js';

// Single delegated click listener — toggles ANY mini info tab or weekly priorities in 0ms without re-rendering!
document.addEventListener('click', (e) => {
  const prioBtn = e.target.closest?.('[data-toggle-weekly-prio]');
  if (prioBtn) {
    e.preventDefault();
    const list = document.getElementById('weekly-prio-list');
    const isOpen = list ? list.classList.toggle('hidden') === false : false;
    try { localStorage.setItem('batcomputer_weekly_prio_open', isOpen ? '1' : '0'); } catch (_) {}
    prioBtn.setAttribute('aria-expanded', String(isOpen));
    prioBtn.setAttribute('title', isOpen ? 'Hide weekly priorities' : 'Show weekly priorities');
    prioBtn.querySelector('svg')?.style.setProperty('transform', isOpen ? 'rotate(180deg)' : 'rotate(0deg)');
    return;
  }
  const btn = e.target.closest?.('[data-info-toggle]');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  toggleInfoInPlace(btn.dataset.infoToggle);
});

// Global instant floating tooltip (#tip) for EVERY [data-tip] and interactive [title] button/dot app-wide
(() => {
  let activeTipEl = null;
  const TIP_SEL = '[data-tip], button[title], a[title], input[title], select[title], .habit-dot[title], .water-dot[title], .info-toggle[title], .score-ring-wrap[title], .chip[title]';
  const showTip = (el, clientX, clientY) => {
    const tip = document.getElementById('tip');
    if (!tip || !el) return;
    if (el.hasAttribute('title')) {
      el.dataset.tipOrig = el.getAttribute('title') || '';
      el.removeAttribute('title');
    }
    const text = el.dataset.tip || el.dataset.tipOrig || '';
    if (!text) return;
    activeTipEl = el;
    tip.textContent = text;
    tip.classList.remove('hidden');
    const r = tip.getBoundingClientRect();
    const br = el.getBoundingClientRect();
    const x = clientX != null ? clientX + 12 : br.left + br.width / 2 - r.width / 2;
    const y = clientY != null ? clientY - r.height - 12 : br.top - r.height - 8;
    tip.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 10, x))}px`;
    tip.style.top = `${Math.max(8, y < 8 ? br.bottom + 8 : y)}px`;
  };
  const hideTip = () => {
    if (activeTipEl && activeTipEl.dataset.tipOrig !== undefined && !activeTipEl.hasAttribute('title')) {
      activeTipEl.setAttribute('title', activeTipEl.dataset.tipOrig);
      delete activeTipEl.dataset.tipOrig;
    }
    activeTipEl = null;
    document.getElementById('tip')?.classList.add('hidden');
  };
  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest?.(TIP_SEL);
    if (!el) return;
    if (el === activeTipEl) return;
    hideTip();
    showTip(el, e.clientX, e.clientY);
  });
  document.addEventListener('pointermove', (e) => {
    if (!activeTipEl) return;
    const tip = document.getElementById('tip');
    if (!tip || tip.classList.contains('hidden')) return;
    const r = tip.getBoundingClientRect();
    const x = Math.max(8, Math.min(window.innerWidth - r.width - 10, e.clientX + 12));
    const y = e.clientY - r.height - 12;
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.max(8, y < 8 ? e.clientY + 18 : y)}px`;
  });
  document.addEventListener('pointerout', (e) => {
    if (!activeTipEl) return;
    if (!e.relatedTarget || !activeTipEl.contains(e.relatedTarget)) hideTip();
  });
  document.addEventListener('pointerdown', hideTip);
  window.addEventListener('scroll', hideTip, { passive: true, capture: true });
})();

const tasbihState = { presetId: 'subhan', count: 0 };
let cachedPrayerTimings = null;
let lastProtocolBackup = null;

const mixer = new AmbienceMixer();
let mixerOpen = false;
let tonePreset = localStorage.getItem('batcomputer_tone') || 'batman';
let speechRec = null;
let sseSource = null;

const ACCENT_KEY = 'batcomputer_accent';
const DEFAULT_SCHED_TEMPLATES = [
  { id: 'tpl-deep', name: 'Weekday Deep Work', blocks: [{ title: 'Deep Work Sprint', startMin: 540, durationMins: 120, category: 'Deep Work' }, { title: 'Admin & Email', startMin: 720, durationMins: 45, category: 'Admin' }, { title: 'Gym / Strength', startMin: 1080, durationMins: 60, category: 'Health' }, { title: 'Reading Wind-Down', startMin: 1290, durationMins: 30, category: 'Reading' }] },
  { id: 'tpl-weekend', name: 'Weekend Reset', blocks: [{ title: 'Long Run', startMin: 480, durationMins: 75, category: 'Health' }, { title: 'Weekly Review & Plan', startMin: 660, durationMins: 45, category: 'Deep Work' }, { title: 'Reading Block', startMin: 900, durationMins: 60, category: 'Reading' }] },
  { id: 'tpl-race', name: 'Race Prep Day', blocks: [{ title: 'Mobility & Warmup', startMin: 420, durationMins: 30, category: 'Health' }, { title: 'Tempo / Intervals', startMin: 465, durationMins: 75, category: 'Health' }, { title: 'Recovery & Hydration', startMin: 1260, durationMins: 30, category: 'Health' }] },
  { id: 'tpl-low', name: 'Low-Energy Recovery', blocks: [{ title: 'One Anchor Task (Floor)', startMin: 600, durationMins: 45, category: 'Deep Work' }, { title: '20m Walk Outside', startMin: 960, durationMins: 30, category: 'Health' }, { title: 'Early Sleep Prep', startMin: 1320, durationMins: 30, category: 'Reading' }] }
];

let aiDigestText = '';
let aiDigestBusy = false;

function applyAccent(preset) {
  const valid = ['gold', 'cyan', 'crimson', 'silver'].includes(preset) ? preset : 'gold';
  document.documentElement.setAttribute('data-accent', valid);
  try { localStorage.setItem(ACCENT_KEY, valid); } catch (_) {}
}
applyAccent(localStorage.getItem(ACCENT_KEY) || 'gold');

let lastQuoteHour = Math.floor(Date.now() / 3_600_000);
let lastDateKey = isoDate(new Date());
setInterval(() => {
  const curDateKey = isoDate(new Date());
  if (curDateKey !== lastDateKey) {
    lastDateKey = curDateKey;
    recordDailyLogin();
    render();
    toast('New day started — check-in logged.', { tone: 'ok' });
    return;
  }
  // Opt-in browser reminder notifications (20:00 streak check & 22:30 wind-down)
  if (state.meta?.remindersEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const rKey20 = `${curDateKey}-2000`;
    const rKey2230 = `${curDateKey}-2230`;
    if (hm === '20:00' && !lastReminderSent[rKey20]) {
      lastReminderSent[rKey20] = true;
      const openHabits = state.habits.filter((h) => !isHabitDone(h, curDateKey)).length;
      if (openHabits > 0) new Notification('Batcomputer — Evening Check', { body: `${openHabits} daily habit(s) still open before 23:00.` });
    }
    if (hm === '22:30' && !lastReminderSent[rKey2230]) {
      lastReminderSent[rKey2230] = true;
      new Notification('Batcomputer — Wind Down', { body: '30 minutes to 23:00 cutoff. Seal your Nightly Verdict and rest.' });
    }
  }
  const curHour = Math.floor(Date.now() / 3_600_000);
  if (curHour !== lastQuoteHour) {
    lastQuoteHour = curHour;
    const qt = document.getElementById('hourly-quote-text');
    if (qt) qt.textContent = `“${getHourlyQuote(0).text}”`;
  }
}, 60_000);

window.addEventListener('beforeunload', (e) => {
  if (sync.queue && sync.queue.length > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});

try { localStorage.removeItem('batcomputer_night_watch'); document.documentElement.removeAttribute('data-watch'); } catch (_) {}

function playBootIntro(force = false) {
  try {
    if (!force && sessionStorage.getItem('batcomputer_boot_seen') === '1') return;
    sessionStorage.setItem('batcomputer_boot_seen', '1');
  } catch (_) {}
  const root = document.getElementById('boot-root');
  if (!root) return;
  root.innerHTML = `
    <div id="boot-overlay" role="presentation" title="Click to enter">
      <div class="boot-bat flex justify-center"><img src="/oracle-icon.png" alt="Oracle" class="w-24 h-24 rounded-2xl object-cover shadow-2xl" /></div>
      <div class="boot-lines">
        <span>Gotham Network · Encrypted Link</span>
        <span>Case Archive · 2027 Ready</span>
        <span>Welcome back, Mr. Wayne.</span>
      </div>
    </div>
  `;
  const ov = document.getElementById('boot-overlay');
  const dismiss = () => {
    ov?.classList.add('skip');
    setTimeout(() => { root.innerHTML = ''; }, 240);
  };
  ov?.addEventListener('click', dismiss);
  setTimeout(() => { if (document.getElementById('boot-overlay') === ov) root.innerHTML = ''; }, 2750);
}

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
let selectedJournalId = null;
let journalPromptIdx = 0;
let journalRec = null;
const journalUi = { search: '', category: 'all', mood: 'all', pinnedOnly: false, zen: false, showOneLiners: false };
let bodyMode = 'map'; // 'map' | 'nutrition'
let nutritionDate = isoDate(new Date());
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

const IS_MAC = /mac/i.test(navigator.platform || navigator.userAgent || '');
const CMD_KEY = IS_MAC ? '⌘K' : 'Ctrl+K';

const holo = new Holo3D();
const caveAudio = new CaveAudio();
let tasksMode = 'tasks'; // 'tasks' | 'schedule' | 'calendar'
let progressMode = 'habits'; // 'habits' | 'goals' | 'review' | 'notes' | 'insights' | 'year'
let scheduleDate = isoDate(new Date());
let scheduleView = 'week'; // 'day' | 'week'
let goalsView = 'cards'; // 'cards' | 'map' | 'boss'
let goalsHorizon = 'all'; // 'all' | 'today' | 'week' | 'month' | 'year'

function goalHorizonInfo(deadline) {
  if (!deadline) return { key: 'year', label: 'No deadline', color: 'var(--text-dim)' };
  const dLeft = daysUntil(deadline);
  if (dLeft < 0) return { key: 'today', label: `${Math.abs(dLeft)}d overdue`, color: 'var(--crimson)' };
  if (dLeft === 0) return { key: 'today', label: 'Due Today', color: 'var(--crimson)' };
  if (dLeft <= 7) return { key: 'week', label: dLeft === 1 ? 'Due Tomorrow' : `This Week (${dLeft}d)`, color: 'var(--amber)' };
  if (dLeft <= 31) return { key: 'month', label: `This Month (${dLeft}d)`, color: '#38bdf8' };
  return { key: 'year', label: 'Long-term', color: 'var(--text-dim)' };
}

function horizonDate(preset) {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === 'today') return isoDate(base);
  if (preset === 'week') {
    const mon = getMonday(base);
    return isoDate(addDays(mon, 6));
  }
  if (preset === 'month') {
    return isoDate(new Date(base.getFullYear(), base.getMonth() + 1, 0));
  }
  return `${Math.max(2027, base.getFullYear())}-12-31`;
}
let heatmapYear = new Date().getFullYear() >= 2027 ? new Date().getFullYear() : 2027;
let lastSortSummary = '';
let dragBlockInfo = null;
let dragSchedTodoId = null;
let noteFilterTag = 'All';
let noteSearch = '';
let selectedNoteId = null;
let lastReminderSent = {};
let anatomyLayer = 'all'; // 'all' | 'muscle' | 'neural' | 'cardio'
let anatomyView = 'front'; // 'front' | 'back'
let anatomyZone = 'upper'; // 'mind' | 'upper' | 'core' | 'legs'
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

function rollingDays(count = 7) {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out = [];
  for (let off = -(count - 1); off <= 0; off++) out.push({ key: isoDate(addDays(base, off)) });
  return out;
}

function computeStats() {
  const totalTodos = state.todos.length;
  const doneTodos = state.todos.filter((t) => t.completed).length;
  const todoPct = totalTodos ? Math.round((doneTodos / totalTodos) * 100) : 0;

  // Rolling last-7-days window so Monday mornings never reset your progress to 0%!
  const days = rollingDays(7);
  const denom = state.habits.length * Math.max(1, days.length);
  let hits = 0;
  state.habits.forEach((h) => days.forEach((x) => { if (isHabitDone(h, x.key)) hits += 1; }));
  const habitPct = denom ? Math.round((hits / denom) * 100) : 0;

  const goalPct = state.goals.length
    ? Math.round(state.goals.reduce((s, g) => s + Math.min(100, (Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100), 0) / state.goals.length)
    : 0;

  const bestStreak = state.habits.reduce((m, h) => Math.max(m, streaks(h).current), 0);
  // Single source of truth score across Command, Body, and sidebar
  const overall = Math.round(todoPct * 0.30 + habitPct * 0.40 + goalPct * 0.30);
  return { totalTodos, doneTodos, todoPct, habitPct, goalPct, bestStreak, overall };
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
  const prevId = state.meta?.nonNegotiableId || '';
  const todayKey = isoDate(new Date());
  const pact = (state.meta?.dailyPacts || {})[todayKey];
  if (pact && pact.taskId && pact.taskId !== id) {
    const ok = await confirmDialog('Replace pinned focus?', `You signed a Daily Pact for “${pact.taskTitle}”. Switching your primary objective will clear today’s mismatched pact.`);
    if (!ok) return;
    delete state.meta.dailyPacts[todayKey];
  }
  state.meta = { ...(state.meta || {}), nonNegotiableId: id };
  pushUndo('pin primary objective', async () => {
    state.meta.nonNegotiableId = prevId;
    await sync.send('PATCH', '/api/meta', { nonNegotiableId: prevId }, state);
  });
  render();
  await sync.send('PATCH', '/api/meta', { nonNegotiableId: id, dailyPacts: state.meta.dailyPacts || {} }, state);
  toast('Pinned as primary objective', { undoable: true });
}

function computeVulnerabilities() {
  const todayKey = isoDate(new Date());
  const cutoff = timeToCutoff(23, 0);
  const issues = [];

  const nn = getNonNegotiable();
  if (nn && !nn.completed) {
    issues.push({ severity: 'high', label: `Non-Negotiable open: ${nn.title}`, action: 'focus', id: nn.id, cta: 'Focus' });
  }

  const urgentList = state.todos.filter((t) => !t.completed && t.priority === 'critical');
  if (urgentList.length > 0 && (!nn || nn.id !== urgentList[0].id || urgentList.length > 1)) {
    const first = urgentList.find((t) => !nn || t.id !== nn.id) || urgentList[0];
    issues.push({ severity: 'critical', label: `Urgent task: ${first.title}`, action: 'tab', tab: 'tasks', cta: 'View' });
  }

  state.habits.forEach((h) => {
    const val = Number((h.logs || {})[todayKey] || 0);
    const target = Number(h.target || 1);
    if (val < target) {
      const s = streaks(h).current;
      const isSleep = /sleep/i.test(h.name);
      const isRead = /read/i.test(h.name);
      const delta = isSleep ? Math.max(0, target - val) : isRead ? 10 : Number(h.step || 1);
      const cta = isSleep ? `Log ${target}h` : isRead ? '+10p' : h.unit === 'session' ? 'Done' : `+${delta}${h.unit === 'L' ? 'L' : ''}`;
      issues.push({
        severity: s > 0 ? 'high' : 'warn',
        label: `${h.name}: ${val} / ${target} ${h.unit}${s > 0 ? ` (${s}d streak)` : ''}`,
        action: 'habit',
        id: h.id,
        delta,
        cta
      });
    }
  });

  if (cutoff.passed) {
    issues.push({ severity: 'critical', label: 'Past 23:00 — wrap up and rest', action: 'audit', cta: 'Review' });
  }

  const verdict = issues.length === 0
    ? 'Everything done for today.'
    : `${issues.length} item${issues.length > 1 ? 's' : ''} left before 23:00`;

  return { issues, verdict, cutoff };
}

// ---------- EVERYDAY LOGIN / CHECK-IN LEDGER ----------
function fmtLoginTime(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function computeLoginStats() {
  const log = state.meta?.loginLog || {};
  const keys = Object.keys(log).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = isoDate(base);

  let current = 0;
  let d = new Date(base);
  if (!log[isoDate(d)]) d = addDays(d, -1);
  while (log[isoDate(d)]) { current += 1; d = addDays(d, -1); }

  let best = 0, run = 0, prev = null;
  for (const k of keys) {
    const dt = parseIso(k);
    run = prev && Math.round((dt - prev) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = dt;
  }

  const days30 = [];
  for (let off = -29; off <= 0; off++) {
    const dt = addDays(base, off);
    const dk = isoDate(dt);
    days30.push({ key: dk, label: formatShortDate(dt), entry: log[dk] || null, isToday: off === 0 });
  }

  return {
    log,
    totalDays: keys.length,
    current,
    best,
    today: log[todayKey] || null,
    todayKey,
    days30,
    recent: [...keys].reverse().slice(0, 14).map((k) => ({ key: k, label: formatShortDate(parseIso(k)), ...log[k] }))
  };
}

async function recordDailyLogin() {
  const nowIso = new Date().toISOString();
  const dk = isoDate(new Date());
  // Fresh 2027 launch — start counting daily logins strictly from 2027-01-01
  if (dk < '2027-01-01') return;
  state.meta = state.meta || {};
  const log = { ...(state.meta.loginLog || {}) };
  if (log[dk]) {
    log[dk] = { firstAt: log[dk].firstAt || nowIso, lastAt: nowIso, count: Number(log[dk].count || 1) + 1 };
  } else {
    log[dk] = { firstAt: nowIso, lastAt: nowIso, count: 1 };
  }
  state.meta.loginLog = log;
  await sync.send('PATCH', '/api/meta', { loginLog: log }, state);
}

function openLoginLogModal() {
  const ls = computeLoginStats();
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div id="lg-bg" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" style="background:rgba(0,0,0,0.62);backdrop-filter:blur(5px);">
    <div class="panel w-full max-w-lg p-5 max-h-[88vh] overflow-y-auto scroll-thin space-y-4">
      <div class="flex items-center justify-between pb-3 border-b border-[var(--line)]">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--amber)]">Attendance Record</p>
          <h3 class="display text-lg font-bold text-[var(--text)]">Daily Login Log</h3>
        </div>
        <button id="lg-x" class="btn-icon" aria-label="Close">${ICONS.x}</button>
      </div>

      <div class="grid grid-cols-3 gap-2.5">
        <div class="panel-interactive p-3">
          <p class="mono text-[10px] uppercase text-[var(--text-dim)]">Current Streak</p>
          <p class="display text-xl font-bold text-[var(--amber)] mt-0.5">${ls.current} ${ls.current === 1 ? 'Day' : 'Days'}</p>
        </div>
        <div class="panel-interactive p-3">
          <p class="mono text-[10px] uppercase text-[var(--text-dim)]">Best Streak</p>
          <p class="display text-xl font-bold text-[var(--text)] mt-0.5">${ls.best} ${ls.best === 1 ? 'Day' : 'Days'}</p>
        </div>
        <div class="panel-interactive p-3">
          <p class="mono text-[10px] uppercase text-[var(--text-dim)]">Total Days</p>
          <p class="display text-xl font-bold text-[var(--text)] mt-0.5">${ls.totalDays}</p>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex justify-between mono text-[10px] text-[var(--text-dim)]">
          <span>Last 30 days</span>
          <span>Gold = Logged in</span>
        </div>
        <div class="grid grid-cols-10 gap-1.5">
          ${ls.days30.map((d) => `
            <div class="h-6 rounded-[4px] border flex items-center justify-center mono text-[9.5px] ${d.isToday ? 'ring-1 ring-[var(--text)]' : ''}"
              style="background:${d.entry ? 'var(--amber)' : 'var(--card-soft)'};border-color:${d.entry ? 'var(--amber-line)' : 'var(--line-soft)'};color:${d.entry ? 'var(--ink-on-amber)' : 'var(--text-dim)'};"
              title="${esc(d.entry ? `${d.label}: first ${fmtLoginTime(d.entry.firstAt)}, last ${fmtLoginTime(d.entry.lastAt)} (${d.entry.count}x)` : `${d.label}: no login`)}">
              ${parseIso(d.key).getDate()}
            </div>
          `).join('')}
        </div>
      </div>

      <div class="space-y-1 pt-2 border-t border-[var(--line-soft)]">
        <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)] mb-1.5">Recent Check-Ins</p>
        ${ls.recent.length ? ls.recent.map((r) => `
          <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="font-medium text-[var(--text)]">${esc(r.label)} <span class="mono text-[10px] text-[var(--text-dim)]">${esc(r.key)}</span></span>
            <span class="mono text-[10.5px] text-[var(--text-sec)]">First ${fmtLoginTime(r.firstAt)} · Last ${fmtLoginTime(r.lastAt)} · ${r.count}×</span>
          </div>
        `).join('') : `<p class="text-xs text-[var(--text-dim)] py-2">No logins recorded yet.</p>`}
      </div>
    </div>
  </div>`;
  const close = () => { root.innerHTML = ''; window.removeEventListener('keydown', onK); };
  const onK = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onK);
  document.getElementById('lg-x').onclick = close;
  document.getElementById('lg-bg').onclick = (e) => { if (e.target.id === 'lg-bg') close(); };
}

// ---------- DISCIPLINE & CONSISTENCY ENGINE ----------
function habitFloor(h) {
  const n = (h.name || '').toLowerCase();
  if (/read/.test(n)) return { value: 5, label: '5p floor' };
  if (/water|hydrat/.test(n)) return { value: 1.5, label: '1.5L floor' };
  if (/sleep/.test(n)) return { value: 6.5, label: '6.5h floor' };
  return { value: Math.min(1, Number(h.target || 1)), label: '10m floor' };
}

function daySaved(dk) {
  if ((state.meta?.freezeDates || []).includes(dk)) return 'floor';
  const log = (state.meta?.disciplineLog || {})[dk];
  if (log?.verdict === 'kept' || log?.verdict === 'floor' || log?.verdict === 'broken') return log.verdict;
  // HONEST MATH: require actual habit progress logged on dk (never reward 0/0/0/0 because of a seeded task!)
  const activeHabits = state.habits.filter((h) => !h.paused);
  const fullCount = activeHabits.filter((h) => isHabitDone(h, dk)).length;
  const floorCount = activeHabits.filter((h) => Number((h.logs || {})[dk] || 0) >= habitFloor(h).value).length;
  if (fullCount >= Math.min(2, activeHabits.length || 1)) return 'kept';
  if (floorCount >= 1 || fullCount >= 1) return 'floor';
  return 'broken';
}

function isRestDay(h, dk) {
  // Strength / gym allows 2 recovery rest days per week without flagging Never Miss Twice
  if (!/gym|strength|train|workout/i.test(h.name || '')) return false;
  const base = parseIso(dk);
  let hits = 0;
  for (let off = -6; off <= 0; off++) {
    if (isHabitDone(h, isoDate(addDays(base, off)))) hits += 1;
  }
  return hits >= 5;
}

function computeDiscipline() {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = isoDate(base);
  const yestKey = isoDate(addDays(base, -1));

  // Unbroken No-Zero-Day chain (counts today if secured, or carries from yesterday if today still open)
  let chain = 0;
  const startOff = daySaved(todayKey) !== 'broken' ? 0 : -1;
  for (let off = startOff; off >= -365; off--) {
    const dk = isoDate(addDays(base, off));
    if (daySaved(dk) !== 'broken') chain += 1;
    else break;
  }

  // 30-day integrity rate (days kept or saved by floor / days elapsed)
  let saved30 = 0;
  for (let off = -29; off <= 0; off++) {
    if (daySaved(isoDate(addDays(base, off))) !== 'broken') saved30 += 1;
  }
  const integrityPct = Math.round((saved30 / 30) * 100);

  // 14-day accountability ribbon
  const ribbon = [];
  for (let off = -13; off <= 0; off++) {
    const dt = addDays(base, off);
    const dk = isoDate(dt);
    const log = (state.meta?.disciplineLog || {})[dk];
    ribbon.push({ key: dk, label: formatShortDate(dt), status: daySaved(dk), reason: log?.reason || '', isToday: off === 0 });
  }

  // Never Miss Twice detector: missed yesterday (respecting Gym rest days!) AND still incomplete today
  const twiceRisk = state.habits
    .filter((h) => Number((h.logs || {})[yestKey] || 0) <= 0 && !isHabitDone(h, todayKey) && !isRestDay(h, yestKey))
    .map((h) => ({ habit: h, floor: habitFloor(h) }));

  const todayStatus = daySaved(todayKey);
  const pact = (state.meta?.dailyPacts || {})[todayKey] || null;
  const floorMode = state.meta?.floorModeDate === todayKey;

  return { chain, integrityPct, saved30, ribbon, twiceRisk, todayStatus, pact, floorMode, todayKey };
}

function openPactModal() {
  const todayKey = isoDate(new Date());
  const nn = getNonNegotiable();
  const existing = (state.meta?.dailyPacts || {})[todayKey] || {};
  openModal({
    title: 'Daily Commitment Pact',
    submitLabel: 'Sign Pact',
    maxWidth: 'max-w-md',
    bodyHtml: `
      <p class="text-xs text-[var(--text-sec)] leading-relaxed">Decide once. Remove negotiation later. A signed pact eliminates excuses when motivation drops.</p>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Non-Negotiable Objective
        <input name="taskTitle" required value="${esc(existing.taskTitle || nn?.title || '')}" class="field w-full px-3 py-2 text-sm mt-1" />
      </label>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Deadline Today
        <select name="deadline" class="field w-full px-3 py-2 text-sm mt-1">
          ${['12:00', '14:00', '18:00', '21:00', '22:30'].map((t) => `<option ${existing.deadline === t || (!existing.deadline && t === '21:00') ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </label>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">If I feel tired or tempted to skip, I will:
        <input name="fallback" required value="${esc(existing.fallback || 'Do just 5 minutes with phone in another room.')}" class="field w-full px-3 py-2 text-sm mt-1" />
      </label>
    `,
    onSubmit: async (fd) => {
      const pacts = { ...(state.meta?.dailyPacts || {}) };
      pacts[todayKey] = {
        taskId: nn?.id || '',
        taskTitle: String(fd.get('taskTitle') || '').trim(),
        deadline: String(fd.get('deadline') || '21:00'),
        fallback: String(fd.get('fallback') || '').trim(),
        committedAt: new Date().toISOString()
      };
      state.meta = { ...(state.meta || {}), dailyPacts: pacts };
      caveAudio.confirm();
      render();
      await sync.send('PATCH', '/api/meta', { dailyPacts: pacts }, state);
      toast('Daily pact signed. Hold the line.', { tone: 'ok' });
    }
  });
}

async function applyHabitFloor(habitId) {
  const h = state.habits.find((x) => x.id === habitId);
  if (!h) return;
  const dk = isoDate(new Date());
  const fl = habitFloor(h);
  h.logs = h.logs || {};
  const prev = h.logs[dk];
  h.logs[dk] = Math.max(Number(h.logs[dk] || 0), fl.value);
  pushUndo(`${h.name} floor`, async () => {
    if (prev === undefined) delete h.logs[dk]; else h.logs[dk] = prev;
    await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
  });
  caveAudio.confirm();
  render();
  await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
  toast(`${h.name} floor saved (${fl.label})`, { tone: 'ok', undoable: true });
}

async function toggleFloorMode() {
  const dk = isoDate(new Date());
  const prev = state.meta?.floorModeDate || '';
  const next = prev === dk ? '' : dk;
  state.meta = { ...(state.meta || {}), floorModeDate: next };
  pushUndo('Floor Mode toggle', async () => {
    state.meta.floorModeDate = prev;
    await sync.send('PATCH', '/api/meta', { floorModeDate: prev }, state);
  });
  caveAudio.tick();
  render();
  await sync.send('PATCH', '/api/meta', { floorModeDate: next }, state);
  toast(next ? 'Floor Mode on — save your chain' : 'Full targets restored', { undoable: true });
}

function openDayBackfillModal(dk) {
  const log = (state.meta?.disciplineLog || {})[dk] || {};
  const verdict = daySaved(dk);
  openModal({
    title: `Log Day — ${dk}`,
    submitLabel: 'Save Day',
    maxWidth: 'max-w-md',
    bodyHtml: `
      <div class="flex items-center justify-between panel-interactive px-3.5 py-2.5">
        <span class="text-xs text-[var(--text-sec)]">Computed status</span>
        <span class="chip" style="color:${verdict === 'kept' ? 'var(--ok)' : verdict === 'floor' ? 'var(--amber)' : 'var(--crimson)'};border-color:${verdict === 'kept' ? 'var(--ok)' : verdict === 'floor' ? 'var(--amber-line)' : 'var(--crimson-line)'};">${verdict.toUpperCase()}</span>
      </div>
      <div class="space-y-2">
        ${state.habits.map((h) => `
          <label class="flex items-center justify-between gap-3 text-xs text-[var(--text-sec)]">
            <span>${esc(h.name)} <span class="text-[var(--text-dim)]">(target ${h.target} ${esc(h.unit)})</span></span>
            <input name="h_${esc(h.id)}" type="number" step="0.5" min="0" value="${Number((h.logs || {})[dk] || 0)}" class="field w-24 px-2.5 py-1.5 text-xs mono text-right" />
          </label>
        `).join('')}
      </div>
      <label class="block text-xs text-[var(--text-dim)]">Note / reason
        <input name="reason" value="${esc(log.reason || '')}" placeholder="Optional context for this day" class="field w-full px-3 py-2 text-xs mt-1" />
      </label>
    `,
    onSubmit: async (fd) => {
      for (const h of state.habits) {
        const val = Number(fd.get(`h_${h.id}`) || 0);
        h.logs = h.logs || {};
        if (val > 0) h.logs[dk] = val; else delete h.logs[dk];
        await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
      }
      const reason = String(fd.get('reason') || '').trim();
      const dLog = { ...(state.meta?.disciplineLog || {}) };
      if (reason || dLog[dk]) {
        dLog[dk] = { verdict: daySaved(dk), reason, savedAt: new Date().toISOString() };
        state.meta = { ...(state.meta || {}), disciplineLog: dLog };
        await sync.send('PATCH', '/api/meta', { disciplineLog: dLog }, state);
      }
      render();
      toast(`Updated ${dk}`, { tone: 'ok' });
    }
  });
}

function confirmDialog(title, message, confirmLabel = 'Confirm') {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div id="cf-bg" class="fixed inset-0 z-50 flex items-center justify-center p-4" style="background:rgba(0,0,0,0.62);backdrop-filter:blur(4px);">
      <div class="panel w-full max-w-sm p-5 space-y-4">
        <h3 class="display text-base font-bold text-[var(--text)]">${esc(title)}</h3>
        <p class="text-sm text-[var(--text-sec)] leading-relaxed whitespace-pre-line">${esc(message)}</p>
        <div class="flex justify-end gap-2 pt-2 border-t border-[var(--line-soft)]">
          <button id="cf-no" class="btn-secondary px-3.5 py-2 text-xs">Cancel</button>
          <button id="cf-yes" class="btn-danger px-3.5 py-2 text-xs">${esc(confirmLabel)}</button>
        </div>
      </div>
    </div>`;
    const finish = (val) => { root.innerHTML = ''; window.removeEventListener('keydown', onK); resolve(val); };
    const onK = (e) => { if (e.key === 'Escape') finish(false); };
    window.addEventListener('keydown', onK);
    document.getElementById('cf-no').onclick = () => finish(false);
    attachHoldConfirm(document.getElementById('cf-yes'), {
      durationMs: 1100,
      tone: 'danger',
      holdLabel: 'Keep holding…',
      onCompleteAudio: () => caveAudio.confirm(),
      onConfirm: () => finish(true)
    });
    document.getElementById('cf-bg').onclick = (e) => { if (e.target.id === 'cf-bg') finish(false); };
  });
}

async function startFreshData() {
  const ok = await confirmDialog('Start fresh?', 'This resets all sample tasks, habit logs, goals progress, reviews, and groceries back to zero so you can track your real 2027.', 'Reset Everything');
  if (!ok) return;
  const freshHabits = [
    { id: 'habit-gym', name: 'Gym', subtitle: 'Strength & conditioning', icon: 'dumbbell', target: 1, unit: 'session', step: 1, color: '#f4c430', logs: {} },
    { id: 'habit-reading', name: 'Reading', subtitle: 'Daily reading', icon: 'book', target: 30, unit: 'pages', step: 10, color: '#9ec5fe', logs: {} },
    { id: 'habit-water', name: 'Water', subtitle: 'Hydration target', icon: 'droplet', target: 3, unit: 'L', step: 0.5, color: '#34d399', logs: {} },
    { id: 'habit-sleep', name: 'Sleep', subtitle: 'Overnight recovery', icon: 'moon', target: 7.5, unit: 'hrs', step: 0.5, color: '#a3a8b8', logs: {} }
  ];
  const freshGoals = [
    { id: 'goal-half-marathon', title: 'Run a Half Marathon', kind: 'running', category: 'Fitness', current: 0, target: 320, unit: 'km', deadline: '2027-05-16', status: 'on_track', notes: '', milestones: [], runLogs: [] },
    { id: 'goal-read-12-books', title: 'Read 12 Books', kind: 'books', category: 'Mind', current: 0, target: 12, unit: 'books', deadline: '2027-12-31', status: 'on_track', notes: '', milestones: [], books: [] },
    { id: 'goal-launch-app', title: 'Launch One App', kind: 'standard', category: 'Work', current: 0, target: 7, unit: 'phases', deadline: '2027-09-30', status: 'on_track', notes: '', milestones: [] }
  ];
  // Clear remote docs best-effort, then persist fresh starter state
  for (const t of state.todos) await sync.send('DELETE', `/api/todos/${t.id}`, undefined, state);
  for (const h of state.habits) await sync.send('DELETE', `/api/habits/${h.id}`, undefined, state);
  for (const g of state.goals) await sync.send('DELETE', `/api/goals/${g.id}`, undefined, state);
  for (const r of state.reviews) await sync.send('DELETE', `/api/reviews/${r.id}`, undefined, state);
  for (const gr of state.groceries) await sync.send('DELETE', `/api/groceries/${gr.id}`, undefined, state);
  state.todos = []; state.habits = freshHabits; state.goals = freshGoals; state.reviews = []; state.groceries = [];
  state.meta = { key: 'planner_meta', title: 'Oracle', totalFocusMinutes: 0, focusSessions: 0, dailyPacts: {}, disciplineLog: {}, contingencies: state.meta?.contingencies || [], codeRules: [] };
  for (const h of freshHabits) await sync.send('POST', '/api/habits', h, state);
  for (const g of freshGoals) await sync.send('POST', '/api/goals', g, state);
  await sync.send('PATCH', '/api/meta', { totalFocusMinutes: 0, focusSessions: 0, dailyPacts: {}, disciplineLog: {}, nonNegotiableId: '' }, state);
  sync.saveLocal(state);
  render();
  toast('Fresh slate ready for 2027.', { tone: 'ok' });
}

function openNightlyAuditModal() {
  const todayKey = isoDate(new Date());
  const nn = getNonNegotiable();
  const missed = state.habits.filter((h) => !isHabitDone(h, todayKey));
  const openTasks = state.todos.filter((t) => !t.completed);
  const autoVerdict = daySaved(todayKey);
  const existingLog = (state.meta?.disciplineLog || {})[todayKey] || {};
  openModal({
    title: 'Nightly Verdict',
    submitLabel: 'Seal Record',
    maxWidth: 'max-w-lg',
    bodyHtml: `
      <div class="panel-interactive p-3.5 flex items-center justify-between gap-3">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Objective Computed Verdict</p>
          <p class="text-sm font-semibold mt-0.5">${nn ? esc(nn.title) : 'No objective pinned'}</p>
        </div>
        <span class="chip px-2.5 py-1 text-xs" style="color:${autoVerdict === 'kept' ? 'var(--ok)' : autoVerdict === 'floor' ? 'var(--amber)' : 'var(--crimson)'};border-color:${autoVerdict === 'kept' ? 'var(--ok)' : autoVerdict === 'floor' ? 'var(--amber-line)' : 'var(--crimson-line)'};">${autoVerdict.toUpperCase()}</span>
      </div>
      <div class="space-y-1.5">
        <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Still Open Today (${missed.length})</p>
        ${missed.length ? missed.map((h) => `<div class="panel-inset px-3 py-1.5 flex items-center justify-between text-xs">
          <span>${esc(h.name)} (${Number((h.logs || {})[todayKey] || 0)}/${h.target} ${esc(h.unit)})</span>
          <span class="mono text-[var(--crimson)]">OPEN</span>
        </div>`).join('') : `<p class="mono text-xs text-[var(--ok)]">All daily habits complete.</p>`}
      </div>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Tomorrow’s Primary Objective
        <select name="nextId" class="field w-full px-2.5 py-2 text-xs mt-1">
          <option value="">Keep current</option>
          ${openTasks.map((t) => `<option value="${esc(t.id)}" ${t.id === state.meta?.nonNegotiableId ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}
        </select>
      </label>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Honest Cause (If missed or rescued)
        <textarea name="lesson" rows="2" placeholder="No excuses. What caused friction, and how do you block it tomorrow?" class="field w-full p-2.5 text-xs mt-1">${esc(existingLog.reason || '')}</textarea>
      </label>
    `,
    onSubmit: async (fd) => {
      const nextId = String(fd.get('nextId') || '');
      const verdict = autoVerdict;
      const lesson = String(fd.get('lesson') || '').trim();
      const dLog = { ...(state.meta?.disciplineLog || {}) };
      dLog[todayKey] = { verdict, reason: lesson, savedAt: new Date().toISOString() };
      const patch = { disciplineLog: dLog };
      state.meta = { ...(state.meta || {}), disciplineLog: dLog };
      if (nextId) {
        state.meta.nonNegotiableId = nextId;
        patch.nonNegotiableId = nextId;
      }
      await sync.send('PATCH', '/api/meta', patch, state);
      // Only log misses/floors to "didn't go well" (never pollute with wins!)
      if (lesson && verdict !== 'kept') {
        const latest = [...state.reviews].sort((a, b) => (b.weekKey || '').localeCompare(a.weekKey || ''))[0];
        if (latest) {
          latest.didntGoWell = latest.didntGoWell || [];
          latest.didntGoWell.unshift({ id: uid('ri'), text: `[${todayKey} · ${verdict.toUpperCase()}] ${lesson}` });
          await sync.send('PATCH', `/api/reviews/${latest.id}`, { didntGoWell: latest.didntGoWell }, state);
        }
      }
      caveAudio.confirm();
      render();
      toast(`Day sealed: ${verdict.toUpperCase()}.`, { tone: verdict === 'broken' ? 'urgent' : 'ok' });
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
  const dot = syncInfo.status === 'atlas' ? 'var(--ok)' : syncInfo.status === 'pending' ? 'var(--amber)' : syncInfo.status === 'offline' ? 'var(--crimson)' : 'var(--platinum)';
  const text = syncInfo.status === 'atlas'
    ? 'Saved'
    : syncInfo.status === 'pending'
      ? `${syncInfo.pending || 1} unsaved`
      : syncInfo.status === 'offline'
        ? (syncInfo.label || 'Offline')
        : 'Local';
  return `<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${dot};"></span><span>${esc(text)}</span>`;
}

function priorityPill(p) {
  if (p === 'critical') return `<span class="chip" style="background:var(--crimson-soft);color:var(--crimson);border-color:var(--crimson-line);">Urgent</span>`;
  if (p === 'high') return `<span class="chip" style="background:var(--amber-soft);color:var(--amber);border-color:var(--amber-line);">High</span>`;
  return `<span class="chip">Normal</span>`;
}

let railCollapsed = localStorage.getItem('batcomputer_rail_collapsed') === '1';

// ---------- Clean 5-Tab Navigation: Desktop Left Rail + Zero-Scroll Mobile Dock ----------
function renderHeader() {
  const st = computeStats();
  const openTodos = state.todos.filter((t) => !t.completed).length;
  const openGroc = state.groceries.filter((g) => !g.checked).length;
  const jrnCount = Array.isArray(state.journal) ? state.journal.length : 0;

  const navItems = [
    { id: 'overview', num: '01', label: 'Command', short: 'Home', icon: ICONS.overview, count: `${st.overall}%`, tip: 'Command Center (1) — daily overview, focus & vitals' },
    { id: 'physique', num: '02', label: 'Body', short: 'Body', icon: ICONS.physique, tip: 'Body (2) — muscle map, workouts & food/calories' },
    { id: 'tasks', num: '03', label: 'Tasks', short: 'Tasks', icon: ICONS.today, count: openTodos || '', tip: 'Tasks (3) — list, Kanban board, schedule & calendar' },
    { id: 'progress', num: '04', label: 'Progress', short: 'Goals', icon: ICONS.goals, count: `${st.goalPct}%`, tip: 'Progress (4) — habits, goals, review, insights, deen & protocols' },
    { id: 'journal', num: '05', label: 'Journal', short: 'Journal', icon: ICONS.journal, count: jrnCount || '', tip: 'Journal (5) — private long-form entries, templates & prompts' },
    { id: 'groceries', num: '06', label: 'List', short: 'List', icon: ICONS.groceries, count: openGroc || '', tip: 'List (6) — shopping & groceries by aisle' }
  ];

  const isActive = (id) => {
    if (id === 'tasks') return activeTab === 'tasks' || activeTab === 'today' || activeTab === 'calendar';
    if (id === 'progress') return activeTab === 'progress' || activeTab === 'habits' || activeTab === 'goals' || activeTab === 'review';
    return activeTab === id;
  };

  return `
    <aside class="cmd-rail ${railCollapsed ? 'collapsed' : ''}" aria-label="Main navigation">
      <div class="space-y-7">
        <button id="rail-bat-brand" data-tab="overview" title="Click for Command Center · Right-click for tools, Accent & SOS" class="rail-brand flex items-center gap-3 w-full text-left cursor-pointer px-1">
          <img src="/oracle-icon.png" alt="Oracle" class="w-10 h-10 shrink-0 rounded-lg object-cover" />
          <div class="rail-meta min-w-0">
            <div class="display text-base font-bold tracking-[0.12em] uppercase leading-none text-[var(--text)]">Batcomputer</div>
            <div class="mono text-[10px] text-[var(--text-dim)] mt-1 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-[var(--crimson)]" style="box-shadow:0 0 8px var(--crimson);"></span>
              <span>Gotham · ${esc(formatShortDate(new Date()))}</span>
            </div>
          </div>
        </button>

        <nav class="space-y-1.5">
          ${navItems.map((t) => `
            <button data-tab="${t.id}" class="rail-item ${isActive(t.id) ? 'active' : ''}" title="${esc(t.tip || t.label)}">
              <span class="rail-num">${t.num}</span>
              <span class="rail-icon shrink-0">${t.icon}</span>
              <span class="rail-label">${t.label}</span>
              ${t.count !== undefined && t.count !== '' ? `<span class="rail-badge">${t.count}</span>` : ''}
            </button>
          `).join('')}
        </nav>
      </div>

      <div class="space-y-2 pt-3 border-t border-[var(--line)]">
        <div class="flex items-center justify-between gap-1 pt-1">
          <button id="sync-pill" class="rail-meta px-1.5 py-1 text-[10.5px] mono flex items-center gap-1.5 text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer rounded" title="Click to retry sync">
            ${syncPillInner()}
          </button>
          <div class="flex items-center ${railCollapsed ? 'mx-auto flex-col' : ''}">
            <button id="btn-undo" class="btn-icon" title="Undo (Ctrl+Z)" ${undoStack.length === 0 ? 'style="opacity:0.35"' : ''}>${ICONS.undo}</button>
            <button id="btn-rail-toggle" class="btn-icon" title="${railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}">${railCollapsed ? ICONS.next : ICONS.prev}</button>
          </div>
        </div>
      </div>
    </aside>

    <!-- Mobile Topbar + Zero-Scroll 5-Icon Bottom Dock -->
    <div class="mobile-topbar">
      <button data-tab="overview" class="flex items-center gap-2.5 cursor-pointer">
        <img src="/oracle-icon.png" alt="Oracle" class="w-8 h-8 shrink-0 rounded-lg object-cover" />
        <span class="display text-base font-bold tracking-[0.1em] uppercase">Batcomputer</span>
      </button>
      <div class="flex items-center gap-1">
        <button id="btn-cmd-m" class="btn-icon p-1.5" aria-label="Search">${ICONS.search}</button>
        <button id="btn-focus-m" class="btn-icon p-1.5" aria-label="Timer">${ICONS.timer}</button>
      </div>
    </div>

    <nav class="mobile-dock" aria-label="Mobile navigation">
      ${navItems.map((t) => `
        <button data-tab="${t.id}" class="dock-btn ${isActive(t.id) ? 'active' : ''}">
          ${t.icon}
          <span>${t.short}</span>
        </button>
      `).join('')}
    </nav>
  `;
}

// ---------- VIEW: COMMAND (WORK FIRST, ZERO TRUNCATION, COMPACT 3D SIGIL) ----------
function renderOverview() {
  const st = computeStats();
  const disc = computeDiscipline();
  const loginStats = computeLoginStats();
  const todayKey = isoDate(new Date());
  // Only show tasks due today or overdue (or undated) on Command — never dump Jan 2027 backlog here!
  const openTodos = state.todos
    .filter((t) => !t.completed && (!t.dueDate || t.dueDate <= todayKey))
    .sort((a, b) => ({ critical: 0, high: 1, standard: 2 }[a.priority] ?? 2) - ({ critical: 0, high: 1, standard: 2 }[b.priority] ?? 2));
  const futureCount = state.todos.filter((t) => !t.completed && t.dueDate && t.dueDate > todayKey).length;
  const latestRev = [...state.reviews].sort((a, b) => (b.weekKey || '').localeCompare(a.weekKey || ''))[0];
  const vuln = computeVulnerabilities();
  const nn = getNonNegotiable();
  const q = getHourlyQuote(0);
  const rules = state.meta?.contingencies || [];

  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // Align 12-week heatmap to Mon–Sun columns ending on the current week
  const curMon = getMonday(base);
  const startMon = addDays(curMon, -11 * 7);
  const hmWeeks = [];
  let hmActiveDays = 0;
  let hmTotalHits = 0;
  let hmTotalPossible = 0;
  const hmHabitCount = Math.max(1, state.habits.length);
  for (let w = 0; w < 12; w++) {
    const wStart = addDays(startMon, w * 7);
    const prevWStart = w > 0 ? addDays(startMon, (w - 1) * 7) : null;
    const monthLbl = (w === 0 || wStart.getMonth() !== prevWStart.getMonth())
      ? wStart.toLocaleDateString('en-US', { month: 'short' })
      : '';
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = addDays(wStart, d);
      const k = isoDate(dt);
      const isFuture = dt > base;
      const hits = isFuture ? 0 : state.habits.filter((h) => isHabitDone(h, k)).length;
      if (!isFuture) {
        if (hits > 0) hmActiveDays += 1;
        hmTotalHits += hits;
        hmTotalPossible += hmHabitCount;
      }
      days.push({
        k,
        label: formatShortDate(dt),
        hits,
        total: hmHabitCount,
        ratio: isFuture ? -1 : hits / hmHabitCount,
        isFuture,
        isToday: k === todayKey
      });
    }
    hmWeeks.push({ monthLbl, days });
  }
  const hmPct = hmTotalPossible ? Math.round((hmTotalHits / hmTotalPossible) * 100) : 0;
  const prioOpen = (() => { try { return localStorage.getItem('batcomputer_weekly_prio_open') === '1'; } catch { return false; } })();

  return `
    <div class="space-y-3.5 fade-in">
      <!-- Clean Unified Header Row (no Scotch-tape gradient, matching metric sizes!) -->
      ${(() => {
        const mm = computeMementoMori(new Date(), state.goals[0]);
        const tn = getTone(tonePreset);
        return `
        <div class="flex flex-wrap items-center justify-between gap-2 px-1 mono text-[10.5px] text-[var(--text-sec)]">
          <span>${esc(tn.greeting())} · <strong class="text-[var(--amber)]">${mm.saturdays} Saturdays left</strong> in 2027 · ${mm.pctLeft}% ahead</span>
          <div class="flex items-center gap-2 flex-wrap">
            <button type="button" id="btn-goto-deen" class="btn-util px-2.5 py-1 text-[10.5px] text-emerald-300" title="Deen & Reflection (Salah, Quran, Tasbih)">Deen</button>
            <button type="button" id="btn-goto-protocols" class="btn-util px-2.5 py-1 text-[10.5px] text-[var(--amber)]" title="Contingency Protocols (automated overrides)">Protocols</button>
            <button type="button" id="btn-speak-brief" class="btn-util px-2.5 py-1 text-[10.5px]" title="Spoken Morning Briefing (Alt+B)">Speak</button>
          </div>
        </div>`;
      })()}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="mono text-[11px] text-[var(--text-sec)]">Gotham · ${esc(formatShortDate(new Date()))} · ${esc(vuln.verdict)}</p>
          <h1 class="display text-2xl font-bold text-[var(--text)] tracking-[0.04em] flex items-center gap-2.5">Command Center ${infoBtn('cmd-main')}</h1>
        </div>
        <div class="flex items-center gap-4 flex-wrap">
          <div class="score-ring-wrap" title="Daily overall score">${svgRing(st.overall, 52, 4.5, st.overall >= 75 ? 'var(--ok)' : 'var(--amber)')}</div>
          <div class="h-7 w-px bg-[var(--line)]"></div>
          <div>
            <p class="mono text-[10px] text-[var(--text-dim)] uppercase tracking-wider whitespace-nowrap">Sleep by 23:00</p>
            <p class="display text-xl font-bold leading-tight whitespace-nowrap ${vuln.cutoff.passed ? 'text-[var(--crimson)]' : 'text-[var(--text)]'}">${esc(vuln.cutoff.label)}</p>
          </div>
          <button id="btn-briefing" class="btn-secondary px-2.5 py-1.5" title="Guided 90s Morning Briefing or Evening Debrief">${new Date().getHours() >= 19 ? 'Evening Debrief' : 'Morning Brief'}</button>
          <button id="btn-audit" class="btn-danger px-3 py-1.5" title="End-of-day audit: verifies today's completed habits & logs reasons">Nightly Verdict</button>
        </div>
      </div>

      <!-- Compact Discipline Chain Bar (labeled 14-day clickable strip, calm secondary Pact button) -->
      ${infoBox('cmd-main')}
      <section class="panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-4 flex-wrap">
          <div class="whitespace-nowrap">
            <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)] block">No-Zero Chain</span>
            <span class="display text-lg font-bold ${disc.todayStatus === 'broken' ? 'text-[var(--crimson)]' : 'text-[var(--amber)]'}">${disc.chain} ${disc.chain === 1 ? 'Day' : 'Days'}</span>
          </div>
          <div class="h-6 w-px bg-[var(--line)] hidden sm:block"></div>
          <div class="whitespace-nowrap">
            <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)] block">30-Day Integrity</span>
            <span class="display text-lg font-bold text-[var(--text)]">${disc.integrityPct}% <span class="mono text-[10px] text-[var(--text-dim)] font-normal">${disc.saved30}/30</span></span>
          </div>
          <div class="h-6 w-px bg-[var(--line)] hidden sm:block"></div>
          <button type="button" id="btn-login-log" class="text-left whitespace-nowrap cursor-pointer rounded px-1.5 py-0.5 -mx-1.5 transition hover:bg-[var(--row-hover)]" title="View daily login history">
            <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)] block">Login Streak</span>
            <span class="display text-lg font-bold text-[var(--ok)]">${loginStats.current} ${loginStats.current === 1 ? 'Day' : 'Days'} <span class="mono text-[10px] text-[var(--text-dim)] font-normal">${loginStats.today ? `${fmtLoginTime(loginStats.today.firstAt)} · ${loginStats.today.count}×` : ''}</span></span>
          </button>
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-1">
              ${loginStats.days30.slice(-14).map((d) => {
                const cnt = d.entry ? Number(d.entry.count || 1) : 0;
                const bg = cnt >= 3 ? 'var(--ok)' : cnt > 0 ? 'rgba(74,222,128,0.52)' : 'rgba(255,255,255,0.08)';
                const tipTxt = d.entry
                  ? `${d.label}: ${cnt} login${cnt === 1 ? '' : 's'} · first ${fmtLoginTime(d.entry.firstAt)} (click for history)`
                  : `${d.label}: No login recorded (click for history)`;
                return `<button type="button" data-open-login-log class="w-3.5 h-4 rounded-[4px] border border-[var(--line-soft)] cursor-pointer transition hover:scale-110 ${d.isToday ? 'ring-1 ring-[var(--text)]' : ''}" style="background:${bg};" data-tip="${esc(tipTxt)}" aria-label="${esc(tipTxt)}"></button>`;
              }).join('')}
            </div>
            <div class="flex justify-between gap-2 mono text-[9px] text-[var(--text-dim)]">
              <span>13d ago</span>
              <span>${loginStats.days30.slice(-14).filter((d) => d.entry).length}/14 logged · ${loginStats.totalDays}d total</span>
              <span>Today</span>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2.5">
          <span class="chip" data-tip="${disc.todayStatus === 'kept' ? 'Today’s minimum habit target is complete' : disc.todayStatus === 'floor' ? 'Saved using Floor Mode minimum target' : 'Log at least one habit today to keep your No-Zero Chain alive'}" style="color:${disc.todayStatus === 'kept' ? 'var(--ok)' : disc.todayStatus === 'floor' ? 'var(--amber)' : 'var(--crimson)'};border-color:${disc.todayStatus === 'kept' ? 'var(--ok)' : disc.todayStatus === 'floor' ? 'var(--amber-line)' : 'var(--crimson-line)'};">${disc.todayStatus === 'kept' ? 'Today Kept' : disc.todayStatus === 'floor' ? 'Floor Saved' : 'Open Today'}</span>
          <button id="btn-pact" class="btn-secondary px-3 py-1.5" title="Commit to today’s #1 task with a deadline and a 5-minute fallback plan" style="${disc.pact ? '' : 'border-color:var(--amber-line);color:var(--amber);'}">${disc.pact ? 'Edit Pact' : 'Sign Pact'}</button>
          ${infoBtn('cmd-discipline')}
        </div>
      </section>
      ${infoBox('cmd-discipline')}

      <!-- ABOVE THE FOLD: 8-col Work Surface + 4-col Compact Bat Emblem (Clear Your Head moved to Bat Logo right-click menu!) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section class="lg:col-span-8 panel p-4 space-y-3 overflow-hidden">
          <div class="flex items-center justify-between gap-2">
            <h2 class="display text-sm font-bold uppercase tracking-[0.06em] text-[var(--text)] flex items-center gap-2">Today’s Focus ${infoBtn('cmd-focus')}</h2>
            <div class="flex items-center gap-3">
              ${(() => {
                const overdueN = state.todos.filter((t) => !t.completed && t.dueDate && t.dueDate < todayKey).length;
                return overdueN > 0 ? `<button id="btn-triage-overdue" class="btn-rescue px-2.5 py-0.5 text-[10.5px]" title="Quickly reschedule, complete, or drop overdue tasks">Triage ${overdueN} Overdue</button>` : '';
              })()}
              <button data-tab="tasks" class="mono text-[11px] text-[var(--amber)] hover:underline cursor-pointer" title="Open full Tasks list, Kanban board, Schedule & Calendar">All tasks${futureCount ? ` (+${futureCount} later)` : ''} →</button>
            </div>
          </div>
          ${infoBox('cmd-focus')}

          ${nn ? `
            <div class="row-focus px-3.5 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
              <div class="flex items-start gap-3 flex-1 min-w-0">
                <button data-toggle-todo="${nn.id}" class="check mt-0.5 ${nn.completed ? 'on' : ''}" aria-label="Complete primary objective">${nn.completed ? ICONS.check : ''}</button>
                <div class="flex-1 min-w-0">
                  <p class="mono text-[10px] uppercase tracking-wider text-[var(--amber)]">Primary Objective</p>
                  <p class="text-[14.5px] font-semibold leading-snug text-[var(--text)] ${nn.completed ? 'line-through text-[var(--text-dim)]' : ''}">${esc(nn.title)}</p>
                  ${disc.pact && (!disc.pact.taskId || disc.pact.taskId === nn.id) ? `<p class="mono text-[10.5px] text-[var(--text-sec)] mt-0.5">Pact signed · by ${esc(disc.pact.deadline)} · fallback: ${esc(disc.pact.fallback)}</p>` : ''}
                </div>
              </div>
              ${!nn.completed ? `<button data-focus-todo="${nn.id}" class="btn-primary px-3.5 py-2 shrink-0 self-start sm:self-center" title="Start focus timer on this task and dim distracting UI">Start Focus</button>` : `<span class="chip" style="color:var(--ok);border-color:var(--ok);">Done</span>`}
            </div>
          ` : ''}

          <div class="space-y-0.5">
            ${openTodos.filter((t) => t.id !== nn?.id).slice(0, 4).map((t) => `
              <div class="panel-inset px-3 py-2 flex items-start gap-3">
                <button data-toggle-todo="${t.id}" class="check mt-0.5" aria-label="Complete ${esc(t.title)}"></button>
                <span class="text-sm flex-1 leading-snug text-[var(--text)]">${esc(t.title)}${t.dueDate && t.dueDate < todayKey ? ` <span class="mono text-[10px] text-[var(--crimson)] ml-1">Overdue</span>` : ''}</span>
                <div class="flex items-center gap-2.5 shrink-0 mt-0.5">
                  ${priorityPill(t.priority)}
                  <button data-lock-nn="${t.id}" class="btn-util px-2 py-0.5 text-[10.5px]" title="Pin as Primary Objective">Pin</button>
                </div>
              </div>
            `).join('') || `<p class="mono text-xs text-[var(--text-dim)] py-3 text-center">No other tasks due today.</p>`}
          </div>

          <div class="pt-3 border-t border-[var(--line-soft)] space-y-2">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <p class="mono text-[10.5px] uppercase tracking-wider text-[var(--text-dim)] flex items-center gap-1.5">Today’s Habits (${st.habitPct}% last 7d) ${infoBtn('cmd-habits')}${disc.floorMode ? ' · <span class="text-[var(--amber)]">Floor Mode</span>' : ''}${(state.meta?.freezeDates || []).includes(todayKey) ? ' · <span class="text-sky-300">Frozen</span>' : ''}</p>
              <div class="flex items-center gap-2 flex-wrap">
                ${disc.twiceRisk.slice(0, 2).map((r) => `<button data-floor-habit="${r.habit.id}" class="btn-rescue px-2 py-0.5 text-[10px]" title="Log smaller minimum target to prevent two misses in a row">Save ${esc(r.habit.name)}</button>`).join('')}
                <button id="btn-floor-mode" type="button" role="switch" aria-checked="${disc.floorMode ? 'true' : 'false'}" class="squash-switch ${disc.floorMode ? 'on' : ''}" title="${disc.floorMode ? 'Switch back to full daily habit targets' : 'Low-energy day mode: lower today’s targets to protect your streak'}"><span class="squash-track" aria-hidden="true"><span class="squash-thumb"></span></span><span>Floor Mode</span></button>
                <button data-tab="habits" class="mono text-[11px] text-[var(--amber)] hover:underline cursor-pointer" title="Open weekly habit matrix and streak history">Weekly grid →</button>
              </div>
            </div>
            ${infoBox('cmd-habits')}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              ${(() => {
                const showHabitDots = (() => { try { return localStorage.getItem('batcomputer_habit_dots_open') === '1'; } catch { return false; } })();
                return state.habits.map((h) => {
                const val = Number((h.logs || {})[todayKey] || 0);
                const fl = habitFloor(h);
                const fullTarget = Number(h.target || 1);
                const target = disc.floorMode ? fl.value : fullTarget;
                const done = val >= target;
                const isSleep = /sleep/i.test(h.name);
                const isRead = /read/i.test(h.name);
                const delta = isSleep ? Math.max(0, target - val) : disc.floorMode ? Math.max(0, fl.value - val) : isRead ? 10 : Number(h.step || 1);
                const minusDelta = isRead ? 10 : Number(h.step || 1);
                const cta = done ? (val >= fullTarget ? 'Done' : 'Floor') : (disc.floorMode ? fl.label : isSleep ? `Log ${target}h` : isRead ? '+10p' : h.unit === 'session' ? 'Log' : `+${delta}${h.unit === 'L' ? 'L' : ''}`);
                const dots14 = [];
                for (let o = -13; o <= 0; o++) {
                  const dt = addDays(base, o);
                  const dk = isoDate(dt);
                  const dv = Number((h.logs || {})[dk] || 0);
                  const statusTxt = dv >= fullTarget ? 'Hit ✓' : dv > 0 ? 'Partial' : 'Not logged';
                  dots14.push(`<button type="button" data-open-day="${dk}" class="habit-dot cursor-pointer ${dv >= fullTarget ? 'on' : dv > 0 ? 'partial' : ''}" data-tip="${esc(`${formatShortDate(dt)} · ${h.name}: ${dv}/${fullTarget} ${h.unit} (${statusTxt}) — click to edit`)}" aria-label="${esc(`${formatShortDate(dt)} ${h.name} ${statusTxt}`)}"></button>`);
                }
                const ctaTip = done
                  ? `${h.name} target already hit today`
                  : (disc.floorMode
                      ? `Log Floor Mode minimum (${fl.label}) for ${h.name}`
                      : `Add +${delta} ${h.unit} to today’s ${h.name} log`);
                return `<div data-habit-card="${h.id}" class="panel-interactive px-3 py-2 flex items-center justify-between gap-2" title="Right-click for 14-day dots & options">
                  <div class="min-w-0">
                    <p class="text-xs font-semibold text-[var(--text)]">${esc(h.name)}</p>
                    <p class="mono text-[10.5px] ${done ? 'text-[var(--ok)]' : 'text-[var(--text-dim)]'}">${val} / ${target} ${esc(h.unit)}</p>
                    <div class="habit-dots-row ${showHabitDots ? '' : 'hidden'} flex items-center gap-[2px] mt-1">${dots14.join('')}<span class="mono text-[8.5px] text-[var(--text-dim)] ml-1.5 opacity-75">14d</span></div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    ${val > 0 ? `<button data-step-habit="${h.id}" data-delta="${-minusDelta}" class="btn-icon w-6 h-6 text-xs mono" title="Subtract ${minusDelta} ${esc(h.unit)} from ${esc(h.name)}" aria-label="Subtract ${esc(h.name)}">−</button>` : ''}
                    <button ${done ? 'disabled' : (disc.floorMode ? `data-floor-habit="${h.id}"` : `data-step-habit="${h.id}" data-delta="${delta}"`)} title="${esc(ctaTip)}" class="${done ? 'btn-util opacity-60 cursor-default' : 'btn-habit-go'} px-3 py-1 text-[11px]">${cta}</button>
                  </div>
                </div>`;
              }).join('');
              })()}
            </div>
          </div>
        </section>

        <!-- Compact 4-col Bat Emblem Stage (controls hidden — right-click card for Emblem/Gotham/Stats/Reset/Fullscreen!) -->
        <section id="holo-card" class="lg:col-span-4 batcave-hero reticle-corners holo-box flex flex-col ${holoFullscreen ? 'fullscreen' : ''}" title="Right-click for Emblem / Gotham / Stats / Reset / Fullscreen">
          <div class="${holoFullscreen ? 'flex-1 h-full' : 'h-[262px]'} relative w-full">
            <canvas id="holo-canvas" aria-label="Interactive 3D Bat emblem — right-click for controls"></canvas>
            ${holoFullscreen ? `<button id="holo-full-exit" class="btn-secondary absolute top-3 right-3 px-3 py-1.5 text-xs z-20">Exit</button>` : ''}
          </div>

          <div class="${holoFullscreen ? 'hidden' : ''} px-4 py-3 border-t border-[var(--line-soft)] flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p id="hourly-quote-text" class="text-xs text-[var(--text-sec)] leading-relaxed">“${esc(q.text)}”</p>
            </div>
            <div class="flex items-center shrink-0">
              ${infoBtn('cmd-holo')}
            </div>
          </div>
          <div class="px-3 pb-2.5">${infoBox('cmd-holo')}</div>
        </section>
      </div>

      <!-- Tactical Vitals Row: Liquid-Fill Water + 7-Day Sleep Bars + One Line a Day & Mood -->
      ${(() => {
        const wHabit = state.habits.find((h) => /water|hydrat/i.test(`${h.id} ${h.name}`));
        const sHabit = state.habits.find((h) => /sleep|recover/i.test(`${h.id} ${h.name}`));
        const wVal = wHabit ? Number((wHabit.logs || {})[todayKey] || 0) : 0;
        const wTgt = wHabit ? Math.max(0.5, Number(wHabit.target || 3)) : 3;
        const wPct = Math.min(100, Math.round((wVal / wTgt) * 100));
        const wDots = Array.from({ length: 8 }, (_, i) => i + 1 <= Math.round((wVal / wTgt) * 8));
        const sTgt = sHabit ? Number(sHabit.target || 7.5) : 7.5;
        const sBars = [];
        for (let off = -6; off <= 0; off++) {
          const dt = addDays(base, off);
          const dk = isoDate(dt);
          const sv = sHabit ? Number((sHabit.logs || {})[dk] || 0) : 0;
          sBars.push({ dk, day: dt.toLocaleDateString('en-US', { weekday: 'narrow' }), sv, hPct: Math.min(100, Math.round((sv / 10) * 100)) });
        }
        const curMood = (state.meta?.moodLog || {})[todayKey] || '';
        const curLine = (state.meta?.dailyJournal || {})[todayKey] || '';
        return `
          <div class="grid grid-cols-1 md:grid-cols-12 gap-4">
            <section class="md:col-span-4 panel p-4 flex items-center gap-4">
              <div class="water-vessel" aria-label="Hydration level ${wPct}%">
                <div class="water-fill" style="height:${wPct}%;"></div>
              </div>
              <div class="flex-1 min-w-0 space-y-2">
                <div class="flex items-baseline justify-between gap-2">
                  <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)] flex items-center gap-1.5">Hydration ${infoBtn('cmd-vitals')}</span>
                  <span class="display text-lg font-bold text-[var(--text)]">${wVal}<span class="mono text-xs text-[var(--text-dim)]">/${wTgt}${esc(wHabit?.unit || 'L')}</span></span>
                </div>
                <div class="flex items-center gap-1.5">${wDots.map((on) => `<span class="water-dot ${on ? 'on' : ''}"></span>`).join('')}</div>
                <div class="flex items-center gap-1.5 pt-0.5">
                  <button ${wHabit ? `data-step-habit="${wHabit.id}" data-delta="${-(wHabit.step || 0.5)}"` : 'disabled'} title="Subtract ${wHabit?.step || 0.5}${esc(wHabit?.unit || 'L')} from today’s water log" class="btn-util px-2.5 py-1 text-xs mono">−</button>
                  <button ${wHabit ? `data-step-habit="${wHabit.id}" data-delta="${wHabit.step || 0.5}"` : 'disabled'} title="Log +${wHabit?.step || 0.5}${esc(wHabit?.unit || 'L')} water today" class="btn-habit-go px-3 py-1 text-xs mono flex-1">+${wHabit?.step || 0.5}${esc(wHabit?.unit || 'L')}</button>
                </div>
                ${infoBox('cmd-vitals')}
              </div>
            </section>

            <section class="md:col-span-4 panel p-4 space-y-2.5">
              <div class="flex items-baseline justify-between gap-2">
                <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">7-Day Sleep</span>
                <span class="mono text-xs text-[var(--amber)]">${sBars[6].sv}h today · goal ${sTgt}h</span>
              </div>
              <div class="grid grid-cols-7 gap-1.5 items-end h-[56px]">
                ${sBars.map((b) => `
                  <button type="button" data-open-day="${b.dk}" class="flex flex-col items-center justify-end gap-1 h-full cursor-pointer group" title="${b.dk}: ${b.sv}h (click to edit)">
                    <div class="w-full flex-1 flex items-end bg-[var(--card-soft)] rounded-[4px] overflow-hidden border border-[var(--line-soft)]">
                      <div class="w-full rounded-t-[3px] transition-all duration-300" style="height:${Math.max(b.sv > 0 ? 10 : 0, b.hPct)}%;background:${b.sv >= sTgt ? 'linear-gradient(180deg,#4ade80,#16a34a)' : b.sv > 0 ? 'linear-gradient(180deg,#ffe066,#f4c430)' : 'transparent'};"></div>
                    </div>
                    <span class="mono text-[9.5px] ${b.dk === todayKey ? 'text-[var(--amber)] font-bold' : 'text-[var(--text-dim)]'}">${b.day}</span>
                  </button>
                `).join('')}
              </div>
            </section>

            <section class="md:col-span-4 panel p-4 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">One Line a Day</span>
                <div class="flex items-center gap-2">
                  <span id="one-line-status" class="mono text-[9.5px] text-[var(--text-dim)]">${curLine ? 'Saved' : '5s log'}</span>
                  <button type="button" data-tab="journal" class="mono text-[10px] text-[var(--amber)] hover:underline cursor-pointer" title="Open full private Journal (shortcut: 5)">Journal →</button>
                </div>
              </div>
              <input id="one-line-input" value="${esc(curLine)}" maxlength="300" placeholder="One honest sentence about today..." class="field w-full px-3 py-1.5 text-xs" />
              <div class="flex items-center gap-1 flex-wrap">
                ${[['locked', 'Locked In', 'Deep focus, high execution'], ['sharp', 'Sharp', 'Clear mind and steady energy'], ['steady', 'Steady', 'Normal, solid baseline day'], ['tired', 'Tired', 'Low energy — prioritize recovery'], ['low', 'Low', 'Heavy or stressed day — use Floor Mode']].map(([id, lbl, tip]) => `
                  <button type="button" data-mood="${id}" title="${tip}" class="mood-btn ${curMood === id ? 'on' : ''}">${lbl}</button>
                `).join('')}
              </div>
            </section>
          </div>
        `;
      })()}

      <!-- Bottom Row: 2027 Goals + Clickable 12-Week Consistency Heatmap -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section class="lg:col-span-5 panel p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="display text-sm font-bold uppercase tracking-[0.06em]">2027 Goals</h2>
            <button data-tab="goals" class="mono text-[11px] text-[var(--amber)] hover:underline cursor-pointer" title="Open full Goals tracker (cards, mind-map & boss fight)">Open →</button>
          </div>
          <div class="space-y-3">
            ${state.goals.slice(0, 3).map((g) => {
              const pct = Math.min(100, Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100));
              return `<div class="space-y-1.5">
                <div class="flex justify-between gap-2 text-xs">
                  <span class="font-medium text-[var(--text)] truncate">${esc(g.title)}</span>
                  <span class="mono text-[var(--amber)] shrink-0">${g.current}/${g.target} ${esc(g.unit || '')} · ${pct}%</span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${pct >= 100 ? 'var(--ok)' : 'var(--amber)'};"></div></div>
              </div>`;
            }).join('')}
          </div>
          ${latestRev?.topThree?.length ? `
            <div class="pt-2 border-t border-[var(--line-soft)]">
              <button type="button" data-toggle-weekly-prio aria-expanded="${prioOpen}" title="${prioOpen ? 'Hide weekly priorities' : 'Show weekly priorities'}" class="w-full flex items-center justify-end py-0.5 text-[var(--text-dim)] hover:text-[var(--amber)] transition cursor-pointer">
                <svg viewBox="0 0 24 24" class="w-4 h-4 transition-transform duration-200" style="transform:rotate(${prioOpen ? '180deg' : '0deg'});" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
              </button>
              <div id="weekly-prio-list" class="${prioOpen ? '' : 'hidden'} space-y-1.5 pt-2">
                ${latestRev.topThree.slice(0, 3).map((item, i) => `
                  <button data-ov-top3="${latestRev.id}" data-item-id="${item.id}" class="panel-inset w-full px-2.5 py-1.5 flex items-start gap-2 text-left cursor-pointer">
                    <span class="check mt-0.5 ${item.done ? 'on' : ''}">${item.done ? ICONS.check : ''}</span>
                    <span class="text-xs flex-1 leading-snug ${item.done ? 'line-through text-[var(--text-dim)]' : 'text-[var(--text)]'}">${i + 1}. ${esc(item.text)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </section>

        <section id="consistency-card" class="lg:col-span-7 panel p-4 space-y-3" title="Right-click for Export / Import / Start Fresh">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <h2 class="display text-sm font-bold uppercase tracking-[0.06em] flex items-center gap-2">12-Week Consistency ${infoBtn('cmd-consistency')}</h2>
            <div class="flex items-center gap-3">
              <button data-goto-year="1" class="mono text-[11px] text-[var(--amber)] hover:underline cursor-pointer" title="Open full 365-day habit matrix aligned Jan–Dec">Full 365-Day Year →</button>
              <div class="flex items-center gap-1 mono text-[10px] text-[var(--text-dim)]">
                <span>Less</span>
                <span class="w-2.5 h-2.5 rounded-[3px] bg-[var(--card-soft)] border border-[var(--line)]"></span>
                <span class="w-2.5 h-2.5 rounded-[3px]" style="background:rgba(244,196,48,0.34)"></span>
                <span class="w-2.5 h-2.5 rounded-[3px]" style="background:rgba(244,196,48,0.68)"></span>
                <span class="w-2.5 h-2.5 rounded-[3px]" style="background:var(--amber)"></span>
                <span>More</span>
              </div>
            </div>
          </div>

          <div class="space-y-1.5">
            <!-- Month Labels Row -->
            <div class="grid items-end gap-1.5" style="grid-template-columns:18px repeat(12,minmax(0,1fr));">
              <span></span>
              ${hmWeeks.map((wk) => `<span class="mono text-[9.5px] uppercase tracking-wide text-[var(--text-dim)] leading-none truncate">${wk.monthLbl}</span>`).join('')}
            </div>

            <!-- 7 Weekday Rows × 12 Full-Width Balanced Columns -->
            <div class="grid gap-1.5" style="grid-template-columns:18px repeat(12,minmax(0,1fr));">
              ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((wd, rowIdx) => `
                <span class="mono text-[9.5px] text-[var(--text-dim)] flex items-center justify-center leading-none">${rowIdx % 2 === 0 ? wd : ''}</span>
                ${hmWeeks.map((wk) => {
                  const c = wk.days[rowIdx];
                  if (c.isFuture) {
                    return `<span class="block w-full h-[18px] rounded-[4px] border border-dashed border-[var(--line-soft)] opacity-30" aria-hidden="true"></span>`;
                  }
                  const bg = c.ratio === 0 ? 'var(--card-soft)' : c.ratio < 0.5 ? 'rgba(244,196,48,0.30)' : c.ratio < 1 ? 'rgba(244,196,48,0.64)' : 'var(--amber)';
                  return `<button type="button" data-open-day="${c.k}" class="hm-cell block w-full h-[18px] rounded-[4px] border ${c.isToday ? 'border-[var(--crimson)] ring-1 ring-[var(--crimson)]/60' : 'border-[var(--line-soft)]'}" style="background:${bg};" data-tip="${esc(`${c.label}: ${c.hits}/${c.total} habits (click to edit)`)}"></button>`;
                }).join('')}
              `).join('')}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5 mono text-[10px] text-[var(--text-dim)]">
            <span><span class="text-[var(--amber)] font-semibold">${hmActiveDays}</span> active days · <span class="text-[var(--text)]">${hmPct}%</span> completion</span>
            <span>Click any tile · Right-click for Export / Import / Reset</span>
          </div>
          ${infoBox('cmd-consistency')}
        </section>
      </div>
    </div>
  `;
}

// ---------- VIEW: TODAY (Targeted search updates + Real Drag-and-Drop Kanban) ----------
function getFilteredTodos() {
  const q = todoSearch.trim().toLowerCase();
  const todayKey = isoDate(new Date());
  return state.todos
    .filter((t) => {
      if (todoFilter === 'today') return !t.completed && (!t.dueDate || t.dueDate === todayKey);
      if (todoFilter === 'overdue') return !t.completed && t.dueDate && t.dueDate < todayKey;
      if (todoFilter === 'upcoming') return !t.completed && t.dueDate && t.dueDate > todayKey;
      if (todoFilter === 'active') return !t.completed;
      if (todoFilter === 'done') return t.completed;
      if (todoFilter === 'critical') return t.priority === 'critical';
      return true;
    })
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
          ${Number(t.estMins || 0) > 0 ? `<span class="chip">~${t.estMins}m</span>` : ''}
          ${Array.isArray(t.subtasks) && t.subtasks.length ? `<span class="chip">${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length} steps</span>` : ''}
          ${Number(t.focusMins || 0) > 0 ? `<span class="mono text-[11px] text-[var(--accent)]">${t.focusMins}m focus</span>` : ''}
        </div>
        ${isBoard ? `<div class="flex items-center gap-1 pt-1.5">
          <button data-cycle-status="${t.id}" class="btn-util px-1.5 py-0.5 text-[10px] lg:hidden" title="Move column">Move →</button>
          ${!t.completed ? `<button data-focus-todo="${t.id}" class="btn-icon p-1" title="Start focus timer">${ICONS.timer}</button>` : ''}
          <button data-edit-todo="${t.id}" class="btn-icon p-1" title="Edit">${ICONS.edit}</button>
          <button data-del-todo="${t.id}" class="btn-icon btn-icon-danger p-1" title="Delete">${ICONS.trash}</button>
        </div>` : ''}
        ${!isBoard && Array.isArray(t.subtasks) && t.subtasks.length ? `
          <div class="pt-1 space-y-1">
            ${t.subtasks.map((st) => `
              <button data-toggle-subtask="${t.id}" data-sub-id="${st.id}" class="flex items-center gap-2 text-xs text-left cursor-pointer hover:text-[var(--text)] ${st.done ? 'line-through text-[var(--text-dim)]' : 'text-[var(--text-sec)]'}">
                <span class="w-3.5 h-3.5 rounded-[3px] border inline-flex items-center justify-center shrink-0 ${st.done ? 'bg-[var(--amber)] border-[var(--amber)] text-[var(--ink-on-amber)]' : 'border-[var(--line-strong)]'}">${st.done ? '✓' : ''}</span>
                <span>${esc(st.text)}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
        ${!isBoard && t.notes ? `<p class="text-xs text-[var(--text-secondary)]">${esc(t.notes)}</p>` : ''}
      </div>
      <div class="flex items-center gap-0.5 shrink-0 ${isBoard ? 'hidden' : ''}">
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
            <button data-todo-view="list" title="Show tasks as a checklist" class="px-2.5 py-1 rounded-md text-xs cursor-pointer ${todoView === 'list' ? 'bg-[var(--surface)] text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}">List</button>
            <button data-todo-view="board" title="Show tasks as a drag-and-drop Kanban board" class="px-2.5 py-1 rounded-md text-xs cursor-pointer ${todoView === 'board' ? 'bg-[var(--surface)] text-[var(--text)] font-medium' : 'text-[var(--text-muted)]'}">Board</button>
          </div>
          ${doneCount > 0 ? `<button id="btn-clear-done" title="Move all completed tasks into Archive" class="btn-secondary px-3 py-1.5 text-xs">Clear done</button>` : ''}
          <button id="btn-new-todo" class="btn-secondary px-3 py-1.5 text-xs" title="Open full task form with subtasks, due time, goal link & energy">Detailed Form</button>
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
        <div class="flex gap-1.5 flex-wrap">
          ${[['all', 'All'], ['today', 'Today'], ['overdue', 'Overdue'], ['upcoming', 'Upcoming'], ['active', 'Active'], ['done', 'Done'], ['critical', 'Urgent']].map(([id, l]) => `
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
            <button id="cal-prev" title="Previous month" class="btn-secondary p-1.5">${ICONS.prev}</button>
            <button id="cal-today" title="Jump back to the current month and day" class="btn-secondary px-2.5 py-1.5 text-xs">Today</button>
            <button id="cal-next" title="Next month" class="btn-secondary p-1.5">${ICONS.next}</button>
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
              <button id="hab-prev" title="Previous week" class="btn-icon p-1.5">${ICONS.prev}</button>
              <span class="px-2 text-xs mono">${esc(rangeLabel)}</span>
              <button id="hab-next" title="Next week" class="btn-icon p-1.5">${ICONS.next}</button>
            </div>
            ${habitWeekOffset !== 0 ? `<button id="hab-today" class="btn-secondary px-2.5 py-1.5 text-xs">This week</button>` : ''}
            <button id="btn-freeze-today" type="button" role="switch" aria-checked="${(state.meta?.freezeDates || []).includes(todayKey) ? 'true' : 'false'}" class="squash-switch ${(state.meta?.freezeDates || []).includes(todayKey) ? 'on' : ''}" title="Freeze streak for sick/travel day"><span class="squash-track" aria-hidden="true"><span class="squash-thumb"></span></span><span class="squash-switch-label">${(state.meta?.freezeDates || []).includes(todayKey) ? 'Frozen' : 'Freeze'}</span></button>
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
                      <button data-move-habit="${h.id}" data-dir="-1" class="btn-icon p-1 text-[10px]" title="Move up">↑</button>
                      <button data-move-habit="${h.id}" data-dir="1" class="btn-icon p-1 text-[10px]" title="Move down">↓</button>
                      <button data-pause-habit="${h.id}" class="btn-util px-2 h-7 text-[10.5px]" title="Pause/Resume habit">${h.paused ? 'Resume' : 'Pause'}</button>
                      <button data-log-habit="${h.id}" data-log-date="${todayKey}" class="btn-secondary px-2.5 h-7 text-[11px]">Log</button>
                      <button data-edit-habit="${h.id}" title="Edit habit name, target & schedule" class="btn-icon p-1.5">${ICONS.edit}</button>
                      <button data-del-habit="${h.id}" title="Delete this habit" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
                    </div>
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
      ${renderHabitStacksPanel(state, todayKey, esc, ICONS)}
    </div>
  `;
}

// ---------- VIEW: GOALS (Cards OR Interactive Radial Mind-Map!) ----------
function renderGoalsMindMap() {
  const cx = 420, cy = 250, rOrbit = 148;
  const goals = state.goals || [];
  const totalPct = goals.length
    ? Math.round(goals.reduce((s, g) => s + Math.min(100, (Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100), 0) / goals.length)
    : 0;

  return `
    <div class="panel p-4 overflow-x-auto scroll-thin">
      <div class="flex items-center justify-between mb-2">
        <p class="mono text-[11px] text-[var(--text-dim)]">Click any goal node to inspect or edit progress</p>
        <span class="chip" style="color:var(--amber);border-color:var(--amber-line);">${totalPct}% Mission Avg</span>
      </div>
      <svg viewBox="0 0 840 500" class="w-full max-w-[920px] mx-auto block" role="img" aria-label="2027 Goals Radial Mind-Map">
        <defs>
          <radialGradient id="mmHubGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="rgba(244,196,48,0.40)" />
            <stop offset="100%" stop-color="rgba(244,196,48,0)" />
          </radialGradient>
        </defs>
        <circle cx="${cx}" cy="${cy}" r="115" fill="url(#mmHubGlow)" />
        <circle cx="${cx}" cy="${cy}" r="${rOrbit}" fill="none" stroke="rgba(244,196,48,0.14)" stroke-dasharray="4 6" />
        ${goals.map((g, i) => {
          const angle = (-Math.PI / 2) + (i * (2 * Math.PI / Math.max(1, goals.length)));
          const gx = cx + Math.cos(angle) * rOrbit;
          const gy = cy + Math.sin(angle) * rOrbit;
          const pct = Math.min(100, Math.round((Number(g.current || 0) / Math.max(1, Number(g.target || 1))) * 100));
          const circ = 2 * Math.PI * 40;
          const dashOff = circ - (pct / 100) * circ;
          const col = pct >= 100 ? '#4ade80' : '#f4c430';
          const shortTitle = g.title.length > 22 ? `${g.title.slice(0, 20)}…` : g.title;
          const msList = (g.milestones || []).slice(0, 2);
          const isTop = Math.sin(angle) < -0.5;
          const isRight = Math.cos(angle) >= 0;
          return `
            <line x1="${cx}" y1="${cy}" x2="${gx}" y2="${gy}" stroke="${col}" stroke-opacity="0.40" stroke-width="1.5" stroke-dasharray="4 4" />
            <g class="mindmap-node" data-edit-goal="${g.id}" transform="translate(${gx},${gy})">
              <circle r="46" fill="rgba(13,15,20,0.97)" stroke="rgba(255,255,255,0.10)" stroke-width="1" />
              <circle r="40" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="4.5" />
              <circle r="40" fill="none" stroke="${col}" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${dashOff}" transform="rotate(-90)" />
              <text y="-2" text-anchor="middle" fill="${col}" font-family="Bodoni Moda, Georgia, serif" font-weight="700" font-size="16">${pct}%</text>
              <text y="14" text-anchor="middle" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="8.5">${esc(`${g.current}/${g.target}`)}</text>
              <text y="62" text-anchor="middle" fill="#f8fafc" font-family="Space Grotesk, sans-serif" font-weight="600" font-size="11.5">${esc(shortTitle)}</text>
              <text y="76" text-anchor="middle" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="9">${esc(g.category || 'Goal')}</text>
            </g>
            ${msList.map((m, mi) => {
              const mx = isTop ? (gx + (mi === 0 ? -158 : 158)) : (gx + (isRight ? 150 : -150));
              const my = isTop ? (gy - 16) : (gy - 18 + mi * 34);
              const mShort = m.title.length > 26 ? `${m.title.slice(0, 24)}…` : m.title;
              const lx1 = isTop ? (gx + (mi === 0 ? -46 : 46)) : (gx + (isRight ? 46 : -46));
              const lx2 = isTop ? (mx + (mi === 0 ? 78 : -78)) : (mx + (isRight ? -78 : 78));
              return `
                <line x1="${lx1}" y1="${gy}" x2="${lx2}" y2="${my}" stroke="${m.done ? 'rgba(74,222,128,0.45)' : 'rgba(148,163,184,0.32)'}" stroke-width="1" />
                <g class="mm-ms-pill" data-toggle-ms="${g.id}" data-ms-id="${m.id}">
                  <title>${esc(m.title)} (click to toggle)</title>
                  <rect x="${mx - 78}" y="${my - 12}" width="156" height="24" rx="6" fill="rgba(15,17,22,0.96)" stroke="${m.done ? '#4ade80' : 'rgba(148,163,184,0.32)'}" />
                  <text x="${mx}" y="${my + 3.5}" text-anchor="middle" fill="${m.done ? '#4ade80' : '#cbd5e1'}" font-family="JetBrains Mono, monospace" font-size="8.8">${esc(m.done ? '✓ ' : '')}${esc(mShort)}</text>
                </g>
              `;
            }).join('')}
          `;
        }).join('')}
        <g transform="translate(${cx},${cy})">
          <circle r="54" fill="rgba(13,15,20,0.98)" stroke="#f4c430" stroke-width="2" />
          <text y="-7" text-anchor="middle" fill="#f4c430" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="2">2027</text>
          <text y="10" text-anchor="middle" fill="#f8fafc" font-family="Bodoni Moda, Georgia, serif" font-weight="700" font-size="15">MISSION</text>
          <text y="26" text-anchor="middle" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="9">${goals.length} GOALS</text>
        </g>
      </svg>
    </div>
  `;
}

function renderGoals() {
  const visibleGoals = state.goals.filter((g) => {
    if (goalsHorizon === 'all') return true;
    const h = goalHorizonInfo(g.deadline).key;
    if (goalsHorizon === 'week') return h === 'today' || h === 'week';
    if (goalsHorizon === 'month') return h === 'today' || h === 'week' || h === 'month';
    return h === goalsHorizon;
  });
  const hCounts = {
    all: state.goals.length,
    today: state.goals.filter((g) => goalHorizonInfo(g.deadline).key === 'today').length,
    week: state.goals.filter((g) => ['today', 'week'].includes(goalHorizonInfo(g.deadline).key)).length,
    month: state.goals.filter((g) => ['today', 'week', 'month'].includes(goalHorizonInfo(g.deadline).key)).length,
    year: state.goals.filter((g) => goalHorizonInfo(g.deadline).key === 'year').length
  };
  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Goals</h2>
          <p class="text-xs text-[var(--text-muted)]">Set deadlines for today, this week, this month, or long-term — with run logs, books & milestones.</p>
        </div>
        <div class="flex items-center gap-2">
          <div class="mode-bar">
            <button data-goals-view="cards" title="Detailed goal cards with run logs, books & milestones" class="btn-mode ${goalsView === 'cards' ? 'active' : ''}">Cards</button>
            <button data-goals-view="map" title="Interactive radial mind-map of goals & milestones" class="btn-mode ${goalsView === 'map' ? 'active' : ''}">Mind-Map</button>
            <button data-goals-view="boss" title="Boss Fight HP bars showing remaining work" class="btn-mode ${goalsView === 'boss' ? 'active' : ''}">Boss Fight</button>
          </div>
          <button id="btn-new-goal" title="Create a goal due today, this week, this month, or any date" class="btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5">${ICONS.plus} Add goal</button>
        </div>
      </div>

      ${goalsView === 'cards' ? `
        <div class="flex items-center gap-1.5 flex-wrap">
          ${[['all', 'All'], ['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['year', 'Long-term']].map(([id, lbl]) => `
            <button type="button" data-goals-horizon="${id}" title="Filter goals due within ${lbl.toLowerCase()}" class="px-2.5 py-1 rounded-md text-[11px] mono border cursor-pointer transition ${goalsHorizon === id ? 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)] font-semibold' : 'border-[var(--line)] text-[var(--text-dim)] hover:text-[var(--text)]'}">${lbl}${hCounts[id] ? ` <span class="opacity-70">${hCounts[id]}</span>` : ''}</button>
          `).join('')}
        </div>
      ` : ''}

      ${goalsView === 'map' ? renderGoalsMindMap() : goalsView === 'boss' ? renderBossFightView(state, esc, daysUntil) : `
      <div class="grid grid-cols-1 gap-4">
        ${visibleGoals.length ? visibleGoals.map((g) => {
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
                    <button type="submit" class="btn-primary px-2 py-1.5 text-xs col-span-2" aria-label="Log run">Log</button>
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
                  <button type="submit" class="btn-primary px-2 py-1.5 text-xs sm:col-span-1" aria-label="Add book">Add</button>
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
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="text-xs text-[var(--text-muted)]">${esc(g.category || 'Goal')}</span>
                      ${g.deadline ? (() => {
                        const hi = goalHorizonInfo(g.deadline);
                        return `<span class="chip" style="color:${hi.color};border-color:${hi.color === 'var(--text-dim)' ? 'var(--line)' : hi.color};">${esc(hi.label)}</span><span class="mono text-[11px] text-[var(--text-muted)]">due ${esc(g.deadline)}</span>`;
                      })() : ''}
                    </div>
                    <h3 class="text-base font-semibold">${esc(g.title)}</h3>
                    <p class="text-xs text-[var(--text-secondary)] mt-0.5"><span class="mono">${cur}/${target} ${esc(g.unit || '')}</span> · ${esc(goalPaceText(g))}</p>
                  </div>
                </div>
                <div class="flex items-center gap-1.5">
                  <button data-step-goal="${g.id}" data-delta="${-step}" class="btn-secondary w-8 h-8 mono text-xs">−</button>
                  <button data-step-goal="${g.id}" data-delta="${step}" class="btn-secondary w-8 h-8 mono text-xs">+</button>
                  <button data-edit-goal="${g.id}" title="Edit goal title, target, deadline & notes" class="btn-icon p-1.5">${ICONS.edit}</button>
                  <button data-del-goal="${g.id}" title="Delete this goal" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
                </div>
              </div>
              <div class="bar-track h-1.5"><div class="bar-fill" style="width:${pct}%;background:${pct >= 100 ? 'var(--ok)' : 'var(--accent)'};"></div></div>
              ${g.notes ? `<p class="text-xs text-[var(--text-secondary)]">${esc(g.notes)}</p>` : ''}
              ${subPanel}
            </article>
          `;
        }).join('') : `<div class="panel p-8 text-center space-y-2"><p class="mono text-xs text-[var(--text-dim)]">No goals due within this timeframe yet.</p><button type="button" data-goals-horizon="all" class="btn-secondary px-3 py-1.5 text-xs">Show all goals</button></div>`}
      </div>`}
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
            <button data-edit-review="${active.id}" title="Edit review title or score" class="btn-icon p-1.5">${ICONS.edit}</button>
            <button data-del-review="${active.id}" title="Delete this weekly review" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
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
    <div class="panel-inset px-3.5 py-2.5 flex items-center gap-3 ${g.checked ? 'opacity-70' : ''}">
      <button data-toggle-groc="${g.id}" class="check ${g.checked ? 'on' : ''}">${g.checked ? ICONS.check : ''}</button>
      <div class="flex-1 min-w-0">
        <p class="text-sm leading-snug ${g.checked ? 'line-through' : 'text-[var(--text)]'}">${esc(g.name)}</p>
        <p class="text-[11px] text-[var(--text-sec)]">${g.qty ? `${esc(g.qty)} · ` : ''}${esc(g.category || 'Other')}</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button data-edit-groc="${g.id}" title="Edit item name, qty & aisle" class="btn-icon p-1.5">${ICONS.edit}</button>
        <button data-del-groc="${g.id}" title="Remove item from shopping list" class="btn-icon btn-icon-danger p-1.5">${ICONS.trash}</button>
      </div>
    </div>
  `;

  return `
    <section class="panel p-5 space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold flex items-center gap-2">Groceries ${infoBtn('groceries')}</h2>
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
      ${infoBox('groceries')}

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
        : `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">${cats.slice(1).map((c) => {
            const list = filtered.filter((g) => (g.category || 'Other') === c);
            if (!list.length) return '';
            return `<div class="space-y-2"><p class="text-xs font-semibold text-[var(--text-secondary)] px-1">${c} (${list.length})</p>${list.map(row).join('')}</div>`;
          }).join('')}</div>`
      }
    </section>
  `;
}

// ---------- Background-Accurate Focus Timer (Date.now() + localStorage persisted) ----------
const FOCUS_STORE_KEY = 'batcomputer_focus_state_v1';
function saveFocusState() {
  try {
    localStorage.setItem(FOCUS_STORE_KEY, JSON.stringify({
      open: focus.open, minimized: focus.minimized, running: focus.running,
      mode: focus.mode, durationSec: focus.durationSec, remainingSec: focus.remainingSec,
      todoId: focus.todoId, endAt: focus.endAt || 0
    }));
  } catch (_) {}
}
function loadFocusState() {
  try {
    const s = JSON.parse(localStorage.getItem(FOCUS_STORE_KEY) || 'null');
    if (!s) return;
    // Never auto-open the floating focus panel on reload — only open when user clicks Timer
    focus.open = false; focus.minimized = false;
    focus.mode = FOCUS_MODES[s.mode] ? s.mode : 'focus25';
    focus.durationSec = Number(s.durationSec) || FOCUS_MODES[focus.mode].mins * 60;
    focus.todoId = s.todoId || null;
    if (s.running && s.endAt > Date.now()) {
      focus.endAt = s.endAt;
      focus.remainingSec = Math.max(1, Math.ceil((s.endAt - Date.now()) / 1000));
      focus.running = false;
      startFocus(focus.todoId, true);
    } else {
      focus.remainingSec = Math.max(0, Number(s.remainingSec) || focus.durationSec);
      focus.running = false;
      saveFocusState();
    }
  } catch (_) {}
}
function closeCtxMenu() {
  document.getElementById('bc-ctx-menu')?.remove();
  window.removeEventListener('keydown', onCtxEsc);
  document.removeEventListener('mousedown', onCtxOut);
}
function onCtxEsc(e) { if (e.key === 'Escape') closeCtxMenu(); }
function onCtxOut(e) {
  const m = document.getElementById('bc-ctx-menu');
  if (m && !m.contains(e.target)) closeCtxMenu();
}
function openContextMenu(x, y, items) {
  closeCtxMenu();
  const el = document.createElement('div');
  el.id = 'bc-ctx-menu';
  el.className = 'ctx-menu fade-in';
  el.innerHTML = items.map((it, i) => it.sep
    ? `<div class="ctx-sep"></div>`
    : `<button type="button" data-ctx-idx="${i}" class="ctx-item ${it.active ? 'active' : ''} ${it.danger ? 'danger' : ''}"><span>${esc(it.label)}</span>${it.active ? '<span>●</span>' : ''}</button>`
  ).join('');
  document.body.appendChild(el);
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, x))}px`;
  el.style.top = `${Math.max(8, Math.min(window.innerHeight - r.height - 8, y))}px`;
  el.querySelectorAll('[data-ctx-idx]').forEach((btn) => {
    btn.onclick = () => {
      const fn = items[Number(btn.dataset.ctxIdx)]?.action;
      closeCtxMenu();
      if (fn) fn();
    };
  });
  window.addEventListener('keydown', onCtxEsc);
  setTimeout(() => document.addEventListener('mousedown', onCtxOut), 0);
}

function stopFocus() {
  if (focus.timer) { clearInterval(focus.timer); focus.timer = null; }
  focus.endAt = 0;
  document.title = 'Oracle';
  document.body.classList.remove('is-focusing');
  saveFocusState();
}
function startFocus(todoId = null, resuming = false) {
  if (!resuming) { focus.open = true; focus.minimized = false; }
  if (todoId !== null) focus.todoId = todoId;
  if (!focus.running) {
    focus.running = true;
    document.body.classList.add('is-focusing');
    focus.endAt = resuming && focus.endAt > Date.now() ? focus.endAt : Date.now() + focus.remainingSec * 1000;
    saveFocusState();
    focus.timer = setInterval(async () => {
      const left = Math.max(0, Math.ceil((focus.endAt - Date.now()) / 1000));
      focus.remainingSec = left;
      if (left > 0) {
        const formatted = formatTimer(left);
        document.title = `${formatted} · Oracle`;
        // In-place update (zero blinking — never rebuilds innerHTML/fade-in every second!)
        const txtEl = document.querySelector('#focus-root .ring-text, #focus-root text');
        if (txtEl) txtEl.textContent = formatted;
        const arc = document.querySelector('#focus-root circle:nth-of-type(2)');
        if (arc) {
          const dash = Number(arc.getAttribute('stroke-dasharray') || 0);
          if (dash > 0) {
            const pctNow = (focus.durationSec - left) / Math.max(1, focus.durationSec);
            arc.setAttribute('stroke-dashoffset', String(dash * (1 - pctNow)));
          }
        }
        const railTimer = document.querySelector('#btn-focus .rail-label');
        if (railTimer) railTimer.textContent = formatted;
      } else {
        stopFocus(); focus.running = false;
        caveAudio.focusComplete();
        if (focus.mode === 'focus25' || focus.mode === 'deep50') {
          const mins = FOCUS_MODES[focus.mode].mins;
          state.meta = { ...(state.meta || {}), totalFocusMinutes: Number(state.meta?.totalFocusMinutes || 0) + mins, focusSessions: Number(state.meta?.focusSessions || 0) + 1 };
          if (focus.todoId) {
            const t = state.todos.find((x) => x.id === focus.todoId);
            if (t) { t.focusMins = Number(t.focusMins || 0) + mins; await sync.send('PATCH', `/api/todos/${t.id}`, { focusMins: t.focusMins }, state); }
          }
          await sync.send('PATCH', '/api/meta', { totalFocusMinutes: state.meta.totalFocusMinutes, focusSessions: state.meta.focusSessions }, state);
          toast(`Focus complete (+${mins} min)`, { tone: 'ok' });
          if (state.meta?.remindersEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('Batcomputer — Focus Complete', { body: `+${mins} min logged.` });
          }
          render();
        } else toast('Break complete.');
        focus.remainingSec = focus.durationSec;
        saveFocusState();
        renderFocus();
      }
    }, 500);
  }
  renderFocus();
}
function renderFocus() {
  const root = document.getElementById('focus-root');
  document.body.classList.toggle('is-focusing', focus.running);
  if (!focus.open) { root.innerHTML = ''; return; }
  const fm = FOCUS_MODES[focus.mode];
  const pct = Math.round(((focus.durationSec - focus.remainingSec) / Math.max(1, focus.durationSec)) * 100);
  const pinned = focus.todoId ? state.todos.find((t) => t.id === focus.todoId) : null;
  root.innerHTML = `
    <div class="fixed bottom-4 left-4 z-50 w-[290px] panel p-4 space-y-3" style="box-shadow:var(--shadow-md);">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold">Focus timer</span>
        <div class="flex gap-1"><button id="f-cockpit" class="btn-util px-2 py-0.5 text-[10px]" title="Full-Screen Mission Cockpit">Cockpit</button><button id="f-min" class="btn-icon px-2 py-0.5 text-xs">_</button><button id="f-close" class="btn-icon p-1">${ICONS.x}</button></div>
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
  document.getElementById('f-cockpit').onclick = () => {
    openFocusCockpit({
      focus, todo: pinned, formatTimer, esc, mixer,
      onToggleRun: () => { if (focus.running) { stopFocus(); focus.running = false; renderFocus(); } else startFocus(); },
      onParkThought: async (text) => { await sortBrainDump(text); },
      onClose: () => renderFocus()
    });
  };
  document.getElementById('f-min').onclick = () => { focus.open = false; focus.minimized = false; saveFocusState(); renderFocus(); };
  document.getElementById('f-close').onclick = () => { stopFocus(); focus.running = false; focus.open = false; focus.minimized = false; saveFocusState(); renderFocus(); };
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

// ---------- VIEW: BODY (Surgical Front/Back Holographic Anatomy) ----------
function computeLiveBioMetrics() {
  const days = rollingDays(7);
  const todayKey = isoDate(new Date());
  const gym = state.habits.find((h) => /gym|strength|train|workout/i.test(`${h.id} ${h.name}`));
  const read = state.habits.find((h) => /read/i.test(`${h.id} ${h.name}`));
  const water = state.habits.find((h) => /water|hydrat/i.test(`${h.id} ${h.name}`));
  const sleep = state.habits.find((h) => /sleep|recover/i.test(`${h.id} ${h.name}`));
  const runGoal = state.goals.find((g) => g.kind === 'running' || /run|marathon/i.test(g.title));
  const bookGoal = state.goals.find((g) => g.kind === 'books' || /book|read/i.test(g.title));

  const hitCount = (h) => (h ? days.filter((d) => isHabitDone(h, d.key)).length : 0);
  const weekRatio = (h) => (h ? hitCount(h) / days.length : 0);
  const clamp01 = (v) => Math.max(0.05, Math.min(1, v));

  const gymHits = hitCount(gym);
  const strength = clamp01(weekRatio(gym) * 0.78 + (gym ? Math.min(1, streaks(gym).current / 14) : 0) * 0.22);

  const runPct = runGoal ? Math.min(1, Number(runGoal.current || 0) / Math.max(1, Number(runGoal.target || 1))) : 0;
  const cardio = clamp01(runPct * 0.72 + weekRatio(water) * 0.28);

  const bookPct = bookGoal ? Math.min(1, Number(bookGoal.current || 0) / Math.max(1, Number(bookGoal.target || 1))) : 0;
  const focusPct = Math.min(1, Number(state.meta?.totalFocusMinutes || 0) / 600);
  const mind = clamp01(bookPct * 0.45 + weekRatio(read) * 0.35 + focusPct * 0.20);

  const recovery = clamp01(weekRatio(sleep) * 0.58 + weekRatio(water) * 0.42);
  const st = computeStats();

  const muscleInfo = computeMuscleLevels(state.meta?.workouts || [], todayKey);
  return {
    strength, cardio, mind, recovery, overall: st.overall,
    muscles: muscleInfo.levels,
    muscleCountsToday: muscleInfo.countsToday,
    muscleCounts7d: muscleInfo.counts7d,
    gym, read, water, sleep, runGoal, bookGoal,
    gymDays: gymHits,
    gymStreakDays: gym ? streaks(gym).current : 0,
    readDays: hitCount(read),
    readPagesToday: read ? Number((read.logs || {})[todayKey] || 0) : 0,
    waterToday: water ? Number((water.logs || {})[todayKey] || 0) : 0,
    sleepToday: sleep ? Number((sleep.logs || {})[todayKey] || 0) : 0,
    sleepDays: hitCount(sleep),
    waterDays: hitCount(water),
    runKm: runGoal ? Number(runGoal.current || 0) : 0,
    runTarget: runGoal ? Number(runGoal.target || 320) : 320,
    booksDone: bookGoal ? Number(bookGoal.current || 0) : 0,
    booksTarget: bookGoal ? Number(bookGoal.target || 12) : 12,
    focusMins: Number(state.meta?.totalFocusMinutes || 0)
  };
}

function renderPhysiqueDossier(live) {
  const sel = anatomyZone || 'upper';
  const mindPct = Math.round(live.mind * 100);
  const strPct = Math.round(live.strength * 100);
  const recPct = Math.round(live.recovery * 100);
  const endPct = Math.round(live.cardio * 100);

  const recentRuns = (live.runGoal?.runLogs || []).reduce((s, r) => s + Number(r.distance || 0), 0);
  const projectedRun30d = Math.min(live.runTarget, Number((live.runKm + (recentRuns / 2) * 4).toFixed(1)));
  const projectedBooks30d = Math.min(live.booksTarget, live.booksDone + (live.readDays >= 4 ? 1 : 0));

  const zones = {
    mind: {
      title: 'Mind & Reading',
      accent: 'var(--platinum)',
      pct: mindPct,
      effect: 'Every reading session and finished book expands the active neural network across the head and spine.',
      stats: [
        ['Books Finished', `${live.booksDone} / ${live.booksTarget}`],
        ['Read Last 7d', `${live.readDays} of 7 days`],
        ['Pages Today', `${live.readPagesToday} ${live.read?.unit || 'pages'}`],
        ['30d Projection', `${projectedBooks30d} / ${live.booksTarget} books`]
      ],
      ctaId: 'bio-act-read',
      ctaLabel: '+10 Pages',
      gotoTab: 'goals'
    },
    upper: {
      title: 'Strength & Upper Body',
      accent: 'var(--amber)',
      pct: strPct,
      effect: 'Consistent strength workouts build brightness and fiber intensity across shoulders, chest, arms, and back.',
      stats: [
        ['Last 7 Days', `${live.gymDays} of 7 sessions`],
        ['Current Streak', live.gymStreakDays > 0 ? `${live.gymStreakDays} days` : 'Starts today'],
        ['Today Status', live.gym && isHabitDone(live.gym, isoDate(new Date())) ? 'Logged' : 'Open'],
        ['Focus Target', 'Strength & V-taper']
      ],
      ctaId: 'bio-act-gym',
      ctaLabel: 'Log Gym',
      gotoTab: 'habits'
    },
    core: {
      title: 'Recovery & Vitals',
      accent: recPct < 45 ? 'var(--crimson)' : 'var(--amber)',
      pct: recPct,
      effect: 'Sleep and water stabilize your heart pulse, core resilience, and daily recovery readiness.',
      stats: [
        ['Sleep Today', `${live.sleepToday} / ${live.sleep?.target || 7.5} hrs`],
        ['Water Today', `${live.waterToday} / ${live.water?.target || 3} L`],
        ['Sleep Last 7d', `${live.sleepDays} of 7 nights`],
        ['Water Last 7d', `${live.waterDays} of 7 days`]
      ],
      ctaId: 'bio-act-water',
      ctaLabel: '+0.5 L Water',
      gotoTab: 'habits'
    },
    legs: {
      title: 'Endurance & Legs',
      accent: 'var(--amber)',
      pct: endPct,
      effect: 'Every logged run powers up quads, calves, and lower-body arterial flow toward your half marathon.',
      stats: [
        ['Distance Logged', `${live.runKm} / ${live.runTarget} km`],
        ['Goal Progress', `${Math.round((live.runKm / Math.max(1, live.runTarget)) * 100)}%`],
        ['Remaining', `${Math.max(0, live.runTarget - live.runKm).toFixed(1)} km`],
        ['30d Pace Forecast', `${projectedRun30d} km`]
      ],
      ctaId: 'bio-act-run',
      ctaLabel: '+3 km Run',
      gotoTab: 'goals'
    }
  };

  const z = zones[sel] || zones.upper;
  const rows = [
    { key: 'mind', label: 'Mind', sub: `${live.booksDone}/${live.booksTarget} books · ${live.readDays}d read`, pct: mindPct, cls: 'active-platinum', col: 'var(--platinum)' },
    { key: 'upper', label: 'Strength', sub: `${live.gymDays} of 7 days gym`, pct: strPct, cls: 'active-amber', col: 'var(--amber)' },
    { key: 'core', label: 'Recovery', sub: `${live.sleepToday}h sleep · ${live.waterToday}L water`, pct: recPct, cls: recPct < 45 ? 'active-crimson' : 'active-amber', col: recPct < 45 ? 'var(--crimson)' : 'var(--amber)' },
    { key: 'legs', label: 'Endurance', sub: `${live.runKm} / ${live.runTarget} km logged`, pct: endPct, cls: 'active-amber', col: 'var(--amber)' }
  ];

  return `
    <section class="panel p-4 space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Per-Muscle Growth (7d)</p>
          <h3 class="display text-sm font-bold uppercase text-[var(--text)] flex items-center gap-2">Train a Muscle → Watch It Light Up ${infoBtn('body-muscles')}</h3>
        </div>
        <span class="mono text-xs text-[var(--amber)] font-semibold">${live.overall}% overall</span>
      </div>
      ${infoBox('body-muscles')}
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        ${[['chest', 'Chest'], ['back', 'Back'], ['shoulders', 'Shoulders'], ['arms', 'Arms'], ['core', 'Core'], ['legs', 'Legs']].map(([k, lbl]) => {
          const pct = live.muscles?.[k] || 0;
          const todayN = live.muscleCountsToday?.[k] || 0;
          const wkN = live.muscleCounts7d?.[k] || 0;
          return `<div class="panel-inset p-2.5 space-y-1.5">
            <div class="flex items-center justify-between gap-1">
              <span class="text-xs font-semibold text-[var(--text)]">${lbl}</span>
              <span class="mono text-[10.5px] font-bold text-[var(--amber)]">${pct}%</span>
            </div>
            <div class="bar-track h-1.5"><div class="bar-fill" style="width:${pct}%;background:var(--amber);"></div></div>
            <div class="flex items-center justify-between gap-1">
              <span class="mono text-[9.5px] text-[var(--text-dim)]">${todayN > 0 ? `${todayN}× today` : `${wkN}× / 7d`}</span>
              <button type="button" data-quick-muscle="${k}" title="Log 1 quick workout session for ${lbl} and boost its glow on the body map" class="btn-habit-go px-2 py-0.5 text-[10px]">+1 ${lbl}</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>

    <section class="panel p-4 space-y-2.5">
      <div class="flex items-center justify-between">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Live Progress</p>
          <h3 class="display text-sm font-bold uppercase text-[var(--text)]">Body Systems</h3>
        </div>
      </div>
      <div class="space-y-0.5">
        ${rows.map((r) => `
          <button data-bio-zone="${r.key}" class="bio-zone-row w-full text-left px-3 py-2 flex items-center justify-between gap-3 ${sel === r.key ? r.cls : ''}">
            <div class="min-w-0">
              <div class="display text-xs font-bold uppercase tracking-[0.06em] text-[var(--text)]">${r.label}</div>
              <div class="mono text-[10px] text-[var(--text-dim)]">${esc(r.sub)}</div>
            </div>
            <div class="flex items-center gap-2.5 shrink-0">
              <div class="w-16 h-1.5 rounded-full bg-[var(--card-soft)] overflow-hidden">
                <div class="h-full rounded-full transition-all duration-300" style="width:${r.pct}%;background:${r.col};"></div>
              </div>
              <span class="mono text-xs font-semibold w-9 text-right" style="color:${r.col};">${r.pct}%</span>
            </div>
          </button>
        `).join('')}
      </div>
    </section>

    <section class="panel p-4 space-y-3" style="border-top: 2px solid ${z.accent};">
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="mono text-[10px] uppercase tracking-wider" style="color:${z.accent};">Selected System</p>
          <h3 class="display text-base font-bold text-[var(--text)] mt-0.5">${z.title}</h3>
        </div>
        <span class="display text-2xl font-bold leading-none" style="color:${z.accent};">${z.pct}%</span>
      </div>
      <p class="text-xs text-[var(--text-sec)] leading-relaxed">${z.effect}</p>
      <div class="grid grid-cols-2 gap-x-4 gap-y-2 pt-2 border-t border-[var(--line-soft)]">
        ${z.stats.map(([k, v]) => `
          <div>
            <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">${k}</p>
            <p class="display text-sm font-bold text-[var(--text)] mt-0.5">${esc(v)}</p>
          </div>
        `).join('')}
      </div>
      <div class="flex items-center gap-2 pt-1">
        <button id="${z.ctaId}" class="btn-primary px-4 py-2 flex-1">${z.ctaLabel}</button>
        <button data-tab="${z.gotoTab}" class="btn-secondary px-4 py-2">Details →</button>
      </div>
    </section>
  `;
}

function renderPhysique() {
  const live = computeLiveBioMetrics();
  const todayKey = isoDate(new Date());
  const nutToday = computeDayNutrition(state.meta?.nutrition, todayKey);
  const subBar = `
    <div class="subtab-bar shrink-0" role="tablist">
      <button type="button" data-body-mode="map" title="Interactive muscle map, per-muscle strength & workout logger" class="subtab-btn ${bodyMode === 'map' ? 'active' : ''}">Body & Workouts</button>
      <button type="button" data-body-mode="nutrition" title="Log daily food, calories, macros & quick-add staples" class="subtab-btn ${bodyMode === 'nutrition' ? 'active' : ''}">Food & Calories${nutToday.calories > 0 ? ` · ${nutToday.calories.toLocaleString()}` : ''}</button>
    </div>
  `;

  if (bodyMode === 'nutrition') {
    return `
      <div class="space-y-4 fade-in">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p class="mono text-[11px] text-[var(--text-dim)]">Daily calories, macros, meal log & quick-add favorites</p>
            <h1 class="display text-2xl font-bold text-[var(--text)] mt-0.5">Food & Calories</h1>
          </div>
          ${subBar}
        </div>
        ${renderNutritionView({ state, dateKey: nutritionDate, todayKey, esc, ICONS, svgRing })}
      </div>
    `;
  }

  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="mono text-[11px] text-[var(--text-dim)]">Click any muscle group or callout to inspect progress and log work</p>
          <h1 class="display text-2xl font-bold text-[var(--text)] mt-0.5 flex items-center gap-2.5">Body & Mind Progress ${infoBtn('body-main')}</h1>
          ${infoBox('body-main')}
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          ${subBar}
          <div class="mode-bar" title="Switch body camera angle">
            ${[['front', 'Front'], ['back', 'Back']].map(([v, l]) => `
              <button data-anat-view="${v}" class="btn-mode ${anatomyView === v ? 'active' : ''}" title="${v === 'front' ? 'Front view: chest, abs, quads' : 'Back view: traps, lats, lower back'}">${l}</button>
            `).join('')}
          </div>
          <div class="h-5 w-px bg-[var(--line)] hidden sm:block"></div>
          <div class="mode-bar" title="Filter body diagram overlay">
            ${[['all', 'All'], ['muscle', 'Muscle'], ['neural', 'Mind'], ['cardio', 'Cardio']].map(([m, l]) => `
              <button data-anat-layer="${m}" class="btn-mode ${anatomyLayer === m ? 'active' : ''}" title="Show ${l} overlay on body">${l}</button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section class="xl:col-span-7 anatomy-chamber reticle-corners p-4 flex items-center justify-start sm:pl-4 min-h-[500px]">
          <div class="w-full max-w-[390px]">
            ${renderAnatomySvg({ stats: live, layer: anatomyLayer, view: anatomyView, selectedZone: anatomyZone })}
          </div>
          <span class="hidden sm:block absolute bottom-3 right-4 mono text-[10px] uppercase tracking-[0.22em] text-[rgba(244,196,48,0.65)] pointer-events-none">Wayne Biomed</span>
        </section>
        <div id="bio-dossier" class="xl:col-span-5 space-y-4">
          ${renderPhysiqueDossier(live)}
        </div>
      </div>
      ${renderWorkoutLogger(state, esc, ICONS)}
    </div>
  `;
}

// ---------- NEW: Schedule (Day + Multi-Day Drag-Drop Week), Brain-Dump Auto-Sorter, Notes, Insights, Year Heatmap & Mind-Map ----------
function parseTimeToMin(raw) {
  const m = String(raw || '').match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!m) return null;
  let hh = Number(m[1]);
  const mm = Number(m[2] || 0);
  const ap = (m[3] || '').toLowerCase();
  if (!ap && !m[2]) return null;
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function fmtMin(min) {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function schedCatClass(cat) {
  const c = String(cat || '').toLowerCase();
  if (/health|gym|run|workout/.test(c)) return 'cat-health';
  if (/read|book|study|learn/.test(c)) return 'cat-reading';
  if (/admin|errand|meeting|call/.test(c)) return 'cat-admin';
  return '';
}

function inferSchedCat(text) {
  const s = text.toLowerCase();
  if (/gym|run|workout|stretch|walk|yoga|cardio/.test(s)) return 'Health';
  if (/read|book|study|course|paper/.test(s)) return 'Reading';
  if (/call|zoom|meet|email|admin|bill|tax|dentist/.test(s)) return 'Admin';
  return 'Deep Work';
}

function getBlocksForDate(dk) {
  const map = state.meta?.timeBlocks || {};
  return Array.isArray(map[dk]) ? map[dk] : [];
}

function setBlocksForDate(dk, list) {
  const map = { ...(state.meta?.timeBlocks || {}) };
  if (list.length) map[dk] = list;
  else delete map[dk];
  state.meta = { ...(state.meta || {}), timeBlocks: map };
}

function nextRecurringDate(fromKey, rec) {
  const base = fromKey ? parseIso(fromKey) : new Date();
  let dt = addDays(base, rec === 'weekly' ? 7 : 1);
  if (rec === 'weekdays') {
    while (dt.getDay() === 0 || dt.getDay() === 6) dt = addDays(dt, 1);
  }
  return isoDate(dt);
}

async function maybeRespawnRecurring(todo) {
  const rec = todo.recurrence || 'none';
  if (!todo.completed || rec === 'none') return;
  const nextDue = nextRecurringDate(todo.dueDate || isoDate(new Date()), rec);
  const exists = state.todos.some((x) => !x.completed && x.id !== todo.id && x.title === todo.title && x.recurrence === rec && x.dueDate === nextDue);
  if (exists) return;
  const clone = {
    id: uid('todo'),
    title: todo.title,
    category: todo.category || 'Life',
    priority: todo.priority || 'standard',
    status: 'todo',
    recurrence: rec,
    dueDate: nextDue,
    dueTime: todo.dueTime || '',
    completed: false,
    focusMins: 0,
    estMins: Number(todo.estMins || 0),
    subtasks: (todo.subtasks || []).map((s) => ({ id: uid('st'), text: s.text, done: false })),
    notes: todo.notes || '',
    createdAt: isoDate(new Date())
  };
  state.todos.unshift(clone);
  await sync.send('POST', '/api/todos', clone, state);
  toast(`Next "${clone.title}" scheduled for ${nextDue}`, { tone: 'ok' });
}

async function sortBrainDump(raw) {
  const items = parseBrainDump(raw, { now: new Date(), goals: state.goals });
  if (!items.length) return;
  const todayKey = isoDate(new Date());
  const counts = { tasks: 0, blocks: 0, groceries: 0, notes: 0, habits: 0 };
  let metaDirty = false;
  const notesList = [...(state.meta?.quickNotes || [])];

  for (const it of items) {
    if (it.kind === 'note') {
      notesList.unshift({ id: uid('note'), title: it.title, body: it.body, tag: it.tag, pinned: false, updatedAt: new Date().toISOString() });
      counts.notes += 1; metaDirty = true;
    } else if (it.kind === 'grocery') {
      const gDoc = { id: uid('groc'), name: it.name, qty: '', category: it.category, checked: false };
      state.groceries.unshift(gDoc);
      await sync.send('POST', '/api/groceries', gDoc, state);
      counts.groceries += 1;
    } else if (it.kind === 'habit') {
      const rx = it.habitKey === 'water' ? /water/i : it.habitKey === 'gym' ? /gym/i : it.habitKey === 'read' ? /read/i : /sleep/i;
      const h = state.habits.find((x) => rx.test(x.name));
      if (h) {
        h.logs = h.logs || {};
        const step = it.value !== null ? it.value : Number(h.step || 1);
        h.logs[todayKey] = it.value !== null ? Math.max(step, Number(h.logs[todayKey] || 0)) : Number((Number(h.logs[todayKey] || 0) + step).toFixed(2));
        await sync.send('PATCH', `/api/habits/${h.id}`, { logs: h.logs }, state);
        counts.habits += 1;
      }
    } else if (it.kind === 'block') {
      const list = [...getBlocksForDate(it.date)];
      list.push({ id: uid('blk'), title: it.title, startMin: it.startMin, durationMins: it.durationMins, category: it.category, todoId: '', habitId: '', done: false });
      setBlocksForDate(it.date, list);
      counts.blocks += 1; metaDirty = true;
    } else if (it.kind === 'task') {
      const tDoc = { id: uid('todo'), title: it.title, category: it.category, priority: it.priority, status: 'todo', recurrence: it.recurrence, dueDate: it.dueDate, dueTime: '', completed: false, focusMins: 0, estMins: it.estMins || 0, goalId: it.goalId || '', subtasks: [], notes: 'Sorted from Clear Your Head', createdAt: todayKey };
      state.todos.unshift(tDoc);
      await sync.send('POST', '/api/todos', tDoc, state);
      counts.tasks += 1;
    }
  }

  if (metaDirty) {
    state.meta.quickNotes = notesList.slice(0, 120);
    await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks || {}, quickNotes: state.meta.quickNotes }, state);
  }
  const bits = [];
  if (counts.tasks) bits.push(`${counts.tasks} task${counts.tasks > 1 ? 's' : ''}`);
  if (counts.blocks) bits.push(`${counts.blocks} scheduled block${counts.blocks > 1 ? 's' : ''}`);
  if (counts.groceries) bits.push(`${counts.groceries} grocer${counts.groceries > 1 ? 'ies' : 'y'}`);
  if (counts.notes) bits.push(`${counts.notes} note${counts.notes > 1 ? 's' : ''}`);
  if (counts.habits) bits.push(`${counts.habits} habit log${counts.habits > 1 ? 's' : ''}`);
  lastSortSummary = bits.length ? `Sorted → ${bits.join(' · ')}` : '';
  caveAudio.confirm();
  render();
  toast(lastSortSummary || 'Sorted', { tone: 'ok' });
}

function openTimeBlockModal(dateKey, presetStartMin = 540, ex = null) {
  const startMin = ex ? Number(ex.startMin) : Number(presetStartMin);
  openModal({
    title: ex ? `Edit Block — ${dateKey}` : `Schedule Block — ${dateKey}`,
    submitLabel: ex ? 'Save Block' : 'Add Block',
    maxWidth: 'max-w-sm',
    bodyHtml: `
      <label class="block text-xs text-[var(--text-muted)]">Title<input name="title" required value="${esc(ex?.title || '')}" placeholder="e.g. Deep work — API ship" class="field w-full px-3 py-2 text-sm mt-1" /></label>
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Date<input name="date" type="date" required value="${esc(dateKey)}" class="field w-full px-2 py-2 text-xs mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Category<select name="category" class="field w-full px-2 py-2 text-xs mt-1">${['Deep Work', 'Health', 'Reading', 'Admin', 'Personal'].map((c) => `<option ${(ex?.category || 'Deep Work') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Start Time<select name="startMin" class="field w-full px-2 py-2 text-xs mono mt-1">${Array.from({ length: 36 }, (_, i) => 360 + i * 30).map((m) => `<option value="${m}" ${m === startMin ? 'selected' : ''}>${fmtMin(m)}</option>`).join('')}</select></label>
        <label class="block text-xs text-[var(--text-muted)]">Duration<select name="durationMins" class="field w-full px-2 py-2 text-xs mono mt-1">${[15, 30, 45, 60, 90, 120, 180].map((d) => `<option value="${d}" ${(ex?.durationMins || 60) === d ? 'selected' : ''}>${d} min</option>`).join('')}</select></label>
      </div>
      ${ex ? `<div class="flex items-center justify-between pt-2 border-t border-[var(--line-soft)]">
        <label class="inline-flex items-center gap-2 text-xs text-[var(--text-sec)] cursor-pointer"><input type="checkbox" name="done" ${ex.done ? 'checked' : ''} /> Mark complete</label>
        <button type="button" id="blk-del-btn" class="mono text-[11px] text-[var(--crimson)] hover:underline cursor-pointer">Delete block</button>
      </div>` : ''}
    `,
    onSubmit: async (fd) => {
      const targetDate = String(fd.get('date') || dateKey);
      const blk = {
        id: ex?.id || uid('blk'),
        title: String(fd.get('title') || '').trim(),
        startMin: Number(fd.get('startMin') || presetStartMin),
        durationMins: Number(fd.get('durationMins') || 60),
        category: String(fd.get('category') || 'Deep Work'),
        todoId: ex?.todoId || '',
        done: ex ? fd.get('done') === 'on' : false
      };
      if (!blk.title) return false;
      if (ex) setBlocksForDate(dateKey, getBlocksForDate(dateKey).filter((x) => x.id !== ex.id));
      setBlocksForDate(targetDate, [...getBlocksForDate(targetDate), blk]);
      render();
      await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
      toast(ex ? 'Block updated' : 'Block scheduled', { tone: 'ok' });
    }
  });
  if (ex) {
    document.getElementById('blk-del-btn')?.addEventListener('click', async () => {
      setBlocksForDate(dateKey, getBlocksForDate(dateKey).filter((x) => x.id !== ex.id));
      document.getElementById('modal-root').innerHTML = '';
      render();
      await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
      toast('Block removed');
    });
  }
}

function renderSchedule() {
  const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06:00 -> 23:00
  const HOUR_PX = 48;
  const now = new Date();
  const todayKey = isoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNowLine = nowMin >= 360 && nowMin <= 1440;
  const nowTopPx = ((nowMin - 360) / 60) * HOUR_PX;

  const anchor = parseIso(scheduleDate);
  const mon = getMonday(anchor);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const dt = addDays(mon, i);
    const key = isoDate(dt);
    return { key, dt, label: dt.toLocaleDateString('en-US', { weekday: 'short' }), dayNum: dt.getDate(), isToday: key === todayKey };
  });
  const cols = scheduleView === 'week' ? weekDays : [{ key: scheduleDate, dt: anchor, label: anchor.toLocaleDateString('en-US', { weekday: 'long' }), dayNum: anchor.getDate(), isToday: scheduleDate === todayKey }];

  const scheduledTodoIds = new Set();
  Object.values(state.meta?.timeBlocks || {}).forEach((arr) => arr.forEach((b) => { if (b.todoId) scheduledTodoIds.add(b.todoId); }));
  const unscheduled = state.todos.filter((t) => !t.completed && !scheduledTodoIds.has(t.id) && (!t.dueDate || t.dueDate <= todayKey)).slice(0, 8);
  const dayBlocks = getBlocksForDate(scheduleDate);
  const totalMins = cols.reduce((s, c) => s + getBlocksForDate(c.key).reduce((a, b) => a + Number(b.durationMins || 60), 0), 0);

  return `
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 fade-in">
      <section class="xl:col-span-9 panel p-4 space-y-3 overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <div class="mode-bar">
              <button data-sched-view="day" title="Single-day hourly schedule view" class="btn-mode ${scheduleView === 'day' ? 'active' : ''}">Day</button>
              <button data-sched-view="week" title="7-day drag-and-drop week schedule" class="btn-mode ${scheduleView === 'week' ? 'active' : ''}">Week</button>
            </div>
            <div class="flex items-center gap-1 panel-inset p-0.5">
              <button id="sched-prev" title="Previous day/week" class="btn-icon p-1">${ICONS.prev}</button>
              <span class="mono text-xs px-2 whitespace-nowrap">${scheduleView === 'week' ? `${formatShortDate(weekDays[0].dt)} – ${formatShortDate(weekDays[6].dt)}` : formatShortDate(anchor)}</span>
              <button id="sched-next" title="Next day/week" class="btn-icon p-1">${ICONS.next}</button>
            </div>
            <button id="sched-today" title="Jump back to today’s schedule" class="btn-secondary px-2.5 py-1 text-xs">Today</button>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="chip">${(totalMins / 60).toFixed(1)}h planned</span>
            <button id="sched-autoplan-btn" class="btn-habit-go px-2.5 py-1.5 text-xs" title="Energy-aware Auto-Plan today's open tasks">Auto-Plan</button>
            <button id="sched-ics-in-btn" class="btn-util px-2 py-1.5 text-[11px]" title="Import external .ics calendar">Import .ics</button>
            <button id="sched-ics-out-btn" class="btn-util px-2 py-1.5 text-[11px]" title="Export schedule as .ics">Export .ics</button>
            <button id="sched-add-btn" class="btn-primary px-3 py-1.5 text-xs flex items-center gap-1">${ICONS.plus} Block</button>
            <input id="ics-file-in" type="file" accept=".ics,text/calendar" class="hidden" />
          </div>
        </div>

        <div class="overflow-x-auto scroll-thin">
          <div style="min-width:${scheduleView === 'week' ? '640px' : '320px'};">
            <div class="grid gap-0 border-b border-[var(--line)] pb-2 mb-0" style="grid-template-columns:44px repeat(${cols.length}, minmax(0,1fr));">
              <div></div>
              ${cols.map((c) => `
                <button data-sched-day="${c.key}" class="text-center py-1 rounded cursor-pointer transition hover:bg-[var(--row-hover)] ${c.key === scheduleDate ? 'bg-[var(--amber-soft)]' : ''}">
                  <div class="mono text-[10px] uppercase ${c.isToday ? 'text-[var(--amber)] font-bold' : 'text-[var(--text-dim)]'}">${c.label}</div>
                  <div class="display text-sm font-bold ${c.isToday ? 'text-[var(--amber)]' : 'text-[var(--text)]'}">${c.dayNum}</div>
                </button>
              `).join('')}
            </div>

            <div class="relative grid" style="grid-template-columns:44px repeat(${cols.length}, minmax(0,1fr));">
              <div class="relative">
                ${HOURS.map((h) => `<div style="height:${HOUR_PX}px;" class="mono text-[9.5px] text-[var(--text-dim)] pr-1.5 text-right pt-0.5">${String(h).padStart(2, '0')}:00</div>`).join('')}
              </div>
              ${cols.map((c) => {
                const blks = getBlocksForDate(c.key);
                return `<div class="relative border-l border-[var(--line-soft)]" style="height:${HOURS.length * HOUR_PX}px;">
                  ${HOURS.map((h) => `<div class="sched-slot cursor-pointer" style="height:${HOUR_PX}px;" data-slot-date="${c.key}" data-slot-min="${h * 60}" title="Click to add block or drop a task"></div>`).join('')}
                  ${c.isToday && showNowLine ? `<div class="sched-now-line" style="top:${nowTopPx}px;"></div>` : ''}
                  ${layoutOverlapLanes(blks).map(({ block: b, col, cols: laneCount, conflict }) => {
                    const topPx = Math.max(0, ((Number(b.startMin) - 360) / 60) * HOUR_PX);
                    const hPx = Math.max(26, (Number(b.durationMins || 60) / 60) * HOUR_PX - 2);
                    const wPct = 100 / laneCount;
                    const leftPct = col * wPct;
                    return `<div class="sched-block ${schedCatClass(b.category)} ${b.done ? 'done' : ''} ${conflict ? 'conflict' : ''}" draggable="true" data-drag-blk="${b.id}" data-drag-blk-date="${c.key}" data-edit-blk="${b.id}" data-edit-blk-date="${c.key}" style="top:${topPx}px;height:${hPx}px;left:calc(${leftPct}% + 2px);right:auto;width:calc(${wPct}% - 4px);" title="${conflict ? 'Time conflict — drag to resolve' : ''}">
                      <div class="flex items-start justify-between gap-1">
                        <span class="text-[11px] font-semibold leading-tight truncate">${conflict ? '⚠ ' : ''}${esc(b.title)}</span>
                        <button type="button" data-toggle-blk="${b.id}" data-blk-date="${c.key}" class="shrink-0 w-3.5 h-3.5 rounded-[3px] border text-[9px] flex items-center justify-center ${b.done ? 'bg-[var(--amber)] border-[var(--amber)] text-[#090a0d]' : 'border-[var(--line-strong)]'}" title="Toggle complete">${b.done ? '✓' : ''}</button>
                      </div>
                      ${hPx >= 36 ? `<div class="mono text-[9.5px] text-[var(--text-sec)] mt-0.5">${fmtMin(b.startMin)} · ${b.durationMins}m</div>` : ''}
                      <div class="sched-resize" data-resize-blk="${b.id}" data-resize-blk-date="${c.key}" title="Drag bottom edge to resize (15m snap)"></div>
                    </div>`;
                  }).join('')}
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </section>

      <aside class="xl:col-span-3 panel p-4 space-y-3">
        <div>
          <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Unscheduled Tasks</h3>
          <p class="mono text-[10px] text-[var(--text-dim)] mt-0.5">Drag onto any hour or click Slot.</p>
        </div>
        <div class="space-y-1.5 max-h-[540px] overflow-y-auto scroll-thin">
          ${unscheduled.length ? unscheduled.map((t) => `
            <div class="panel-inset p-2.5 space-y-2 draggable-card" draggable="true" data-drag-sched-todo="${t.id}">
              <p class="text-xs font-medium text-[var(--text)] leading-snug">${esc(t.title)}</p>
              <div class="flex items-center justify-between gap-2">
                <span class="mono text-[10px] text-[var(--text-dim)]">${t.estMins ? `~${t.estMins}m · ` : ''}${esc(t.category || 'Life')}</span>
                <button data-slot-todo="${t.id}" class="btn-habit-go px-2.5 py-0.5 text-[10px] shrink-0">Slot</button>
              </div>
            </div>
          `).join('') : `<p class="mono text-xs text-[var(--text-dim)] py-4 text-center">All today’s tasks are scheduled.</p>`}
        </div>
        <div class="pt-3 border-t border-[var(--line-soft)] space-y-2">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Templates → ${scheduleDate}</p>
          <div class="flex flex-col gap-1">
            ${(state.meta?.scheduleTemplates?.length ? state.meta.scheduleTemplates : DEFAULT_SCHED_TEMPLATES).map((tpl) => `
              <button type="button" data-apply-tpl="${esc(tpl.id)}" class="btn-util px-2.5 py-1.5 text-[11px] justify-between w-full">
                <span class="truncate">${esc(tpl.name)}</span>
                <span class="mono text-[9.5px] text-[var(--text-dim)]">${tpl.blocks.length}b</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div class="pt-3 border-t border-[var(--line-soft)] space-y-1.5">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Summary (${scheduleDate})</p>
          <p class="text-xs text-[var(--text-sec)]">${dayBlocks.filter((b) => b.done).length}/${dayBlocks.length} blocks closed · ${(dayBlocks.reduce((s, b) => s + Number(b.durationMins || 60), 0) / 60).toFixed(1)}h blocked</p>
        </div>
      </aside>
    </div>
  `;
}

// Unified Tasks Hub — List & Board | Drag-Drop Schedule | Calendar | Victory Archive!
function renderTasksHub() {
  const infoKey = `tasks-${tasksMode === 'tasks' ? 'list' : tasksMode}`;
  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <h1 class="display text-2xl font-bold text-[var(--text)] flex items-center gap-2.5">Tasks ${infoBtn(infoKey)}</h1>
        <div class="subtab-bar overflow-x-auto overflow-y-hidden max-w-full" role="tablist">
          <button data-tasks-mode="tasks" title="Task list and drag-and-drop Kanban board" class="subtab-btn ${tasksMode === 'tasks' ? 'active' : ''}">List & Board</button>
          <button data-tasks-mode="schedule" title="Day & week time-blocking schedule (drag, resize, Auto-Plan, .ics)" class="subtab-btn ${tasksMode === 'schedule' ? 'active' : ''}">Schedule</button>
          <button data-tasks-mode="calendar" title="Monthly calendar of due dates, goals & habit hits" class="subtab-btn ${tasksMode === 'calendar' ? 'active' : ''}">Calendar</button>
          <button data-tasks-mode="archive" title="Cleared completed tasks with 1-click Restore" class="subtab-btn ${tasksMode === 'archive' ? 'active' : ''}">Archive</button>
        </div>
      </div>
      ${infoBox(infoKey)}
      ${tasksMode === 'calendar' ? renderCalendar()
        : tasksMode === 'schedule' ? renderSchedule()
        : tasksMode === 'archive' ? renderArchiveView(state, esc, ICONS)
        : renderToday()}
    </div>
  `;
}

// ---------- VIEW: QUICK NOTES & DAILY JOURNAL VAULT ----------
function renderNotes() {
  const tags = ['All', 'Idea', 'Journal', 'Book', 'Workout', 'Meeting'];
  const all = [...(state.meta?.quickNotes || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const q = noteSearch.trim().toLowerCase();
  const list = all.filter((n) => (noteFilterTag === 'All' || n.tag === noteFilterTag) && (!q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q)));
  if (!selectedNoteId || !list.some((n) => n.id === selectedNoteId)) selectedNoteId = list[0]?.id || null;
  const active = list.find((n) => n.id === selectedNoteId) || null;
  const journalEntries = Object.entries(state.meta?.dailyJournal || {}).sort(([a], [b]) => b.localeCompare(a)).slice(0, 7);

  return `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 fade-in">
      <section class="lg:col-span-4 panel p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="display text-sm font-bold uppercase tracking-[0.06em]">Notes Vault</h2>
          <div class="flex items-center gap-1.5">
            <button type="button" data-tab="journal" class="btn-secondary px-2 py-1 text-[11px]">Journal →</button>
            <button id="btn-new-note" class="btn-primary px-2.5 py-1 text-xs flex items-center gap-1">${ICONS.plus} Note</button>
          </div>
        </div>
        <input id="note-search" type="search" value="${esc(noteSearch)}" placeholder="Search notes..." class="field w-full px-3 py-1.5 text-xs" />
        <div class="flex gap-1 flex-nowrap overflow-x-auto scroll-thin">
          ${tags.map((tg) => `<button data-note-tag="${tg}" class="px-1.5 py-0.5 rounded text-[10px] mono border cursor-pointer whitespace-nowrap shrink-0 ${noteFilterTag === tg ? 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)] font-semibold' : 'border-[var(--line)] text-[var(--text-dim)]'}">${tg}</button>`).join('')}
        </div>
        <div class="space-y-1.5 max-h-[380px] overflow-y-auto scroll-thin">
          ${list.length ? list.map((n) => `
            <button data-sel-note="${n.id}" class="w-full text-left panel-inset p-2.5 space-y-1 cursor-pointer transition ${active?.id === n.id ? 'border-[var(--amber)] bg-[var(--amber-soft)]' : 'hover:border-[var(--line-strong)]'}">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold truncate text-[var(--text)]">${n.pinned ? '📌 ' : ''}${esc(n.title || 'Untitled')}</span>
                <span class="chip">${esc(n.tag)}</span>
              </div>
              <p class="text-[11px] text-[var(--text-dim)] truncate">${esc(n.body || 'Empty note')}</p>
            </button>
          `).join('') : `<p class="mono text-xs text-[var(--text-dim)] py-6 text-center">No notes yet. Click + Note or use Clear Your Head.</p>`}
        </div>
      </section>

      <section class="lg:col-span-8 space-y-4">
        <div class="panel p-5 space-y-3">
          ${active ? `
            <div class="flex flex-wrap items-center justify-between gap-2">
              <input id="note-title-in" value="${esc(active.title)}" placeholder="Note title..." class="flex-1 min-w-[180px] bg-transparent display text-lg font-bold text-[var(--text)] focus:outline-none" />
              <div class="flex items-center gap-1.5">
                <select id="note-tag-in" class="field px-2 py-1 text-xs">
                  ${tags.slice(1).map((tg) => `<option ${active.tag === tg ? 'selected' : ''}>${tg}</option>`).join('')}
                </select>
                <button id="note-pin-btn" class="${active.pinned ? 'btn-habit-go' : 'btn-secondary'} px-2.5 py-1 text-xs">${active.pinned ? 'Pinned' : 'Pin'}</button>
                <button id="note-del-btn" class="btn-icon btn-icon-danger p-1.5" title="Delete note">${ICONS.trash}</button>
              </div>
            </div>
            <textarea id="note-body-in" rows="9" placeholder="Write thoughts, book highlights, workout notes, or ideas..." class="field w-full p-3 text-sm leading-relaxed">${esc(active.body)}</textarea>
            <div class="flex items-center justify-between mono text-[10.5px] text-[var(--text-dim)]">
              <span id="note-save-status">Autosaves as you type</span>
              <span>${esc((active.updatedAt || '').slice(0, 10))}</span>
            </div>
          ` : `<p class="mono text-xs text-[var(--text-dim)] py-12 text-center">Select a note or create a new one.</p>`}
        </div>

        <div class="panel p-4 space-y-2.5">
          <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Recent One-Line Journal Entries</p>
          ${journalEntries.length ? journalEntries.map(([dk, txt]) => `
            <div class="panel-inset px-3 py-2 flex items-start justify-between gap-3 text-xs">
              <span class="mono text-[var(--amber)] shrink-0">${dk}</span>
              <span class="text-[var(--text-sec)] flex-1">${esc(txt)}</span>
            </div>
          `).join('') : `<p class="mono text-xs text-[var(--text-dim)]">Log your first sentence on Command Center → One Line a Day.</p>`}
        </div>
      </section>
    </div>
  `;
}

// ---------- VIEW: WEEKLY INSIGHTS & GOAL PACE DASHBOARD ----------
function renderInsights() {
  const days = [];
  const base = new Date();
  const baseDay = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  for (let off = -6; off <= 0; off++) {
    const dt = addDays(baseDay, off);
    const dk = isoDate(dt);
    const hits = state.habits.filter((h) => isHabitDone(h, dk)).length;
    const pct = state.habits.length ? Math.round((hits / state.habits.length) * 100) : 0;
    days.push({ dk, lbl: dt.toLocaleDateString('en-US', { weekday: 'short' }), hits, total: state.habits.length, pct });
  }
  const avgPct = days.length ? Math.round(days.reduce((s, d) => s + d.pct, 0) / days.length) : 0;
  const bestDay = [...days].sort((a, b) => b.pct - a.pct)[0];
  const worstDay = [...days].sort((a, b) => a.pct - b.pct)[0];
  const focusHrs = (Number(state.meta?.totalFocusMinutes || 0) / 60).toFixed(1);
  const closedCount = state.todos.filter((t) => t.completed).length;

  const habitRates = state.habits.map((h) => {
    const hits = days.filter((d) => isHabitDone(h, d.dk)).length;
    return { h, hits, pct: Math.round((hits / 7) * 100) };
  }).sort((a, b) => a.pct - b.pct);
  const weakest = habitRates[0] || null;

  const goalDiagnostics = state.goals.map((g) => {
    const target = Math.max(1, Number(g.target || 1));
    const cur = Number(g.current || 0);
    const pct = Math.min(100, Math.round((cur / target) * 100));
    const dLeft = g.deadline ? Math.max(1, daysUntil(g.deadline)) : 365;
    const expectedPct = g.deadline ? Math.max(1, Math.min(100, Math.round(((365 - Math.min(365, dLeft)) / 365) * 100))) : 15;
    const status = pct >= 100 ? 'Complete' : pct >= expectedPct + 5 ? 'Ahead' : pct >= expectedPct - 10 ? 'On Track' : 'Behind';
    const col = status === 'Complete' || status === 'Ahead' ? 'var(--ok)' : status === 'On Track' ? 'var(--amber)' : 'var(--crimson)';
    return { g, pct, expectedPct, status, col, dLeft };
  });

  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Weekly Insights & Goal Pace</h2>
          <p class="text-xs text-[var(--text-muted)]">Honest 7-day execution metrics, weak links, and printable sheet.</p>
        </div>
        <button id="btn-print-plan" title="Print today’s plan or save as PDF" class="btn-secondary px-3 py-1.5 text-xs">Print Daily Plan</button>
      </div>

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="panel p-4"><p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Focus Hours</p><p class="display text-2xl font-bold text-[var(--amber)] mt-1">${focusHrs}h</p><p class="mono text-[10px] text-[var(--text-dim)]">${Number(state.meta?.focusSessions || 0)} sessions</p></div>
        <div class="panel p-4"><p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Tasks Closed</p><p class="display text-2xl font-bold text-[var(--text)] mt-1">${closedCount}</p><p class="mono text-[10px] text-[var(--text-dim)]">${state.todos.filter((t) => !t.completed).length} still open</p></div>
        <div class="panel p-4"><p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Weekly Habit Rate</p><p class="display text-2xl font-bold ${avgPct >= 70 ? 'text-[var(--ok)]' : 'text-[var(--amber)]'} mt-1">${avgPct}%</p><p class="mono text-[10px] text-[var(--text-dim)]">Last 7 days</p></div>
        <div class="panel p-4"><p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Best / Weakest</p><p class="display text-lg font-bold text-[var(--text)] mt-1.5">${bestDay?.lbl || '—'} (${bestDay?.pct || 0}%) <span class="text-[var(--text-dim)]">/</span> <span class="text-[var(--crimson)]">${worstDay?.lbl || '—'}</span></p><p class="mono text-[10px] text-[var(--text-dim)]">Click bars to backfill</p></div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section class="lg:col-span-7 panel p-4 space-y-3">
          <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">7-Day Execution Chart</h3>
          <svg viewBox="0 0 420 175" class="w-full h-[175px] block">
            ${days.map((d, i) => {
              const x = 18 + i * 56;
              const barH = d.pct > 0 ? Math.max(6, Math.round((d.pct / 100) * 104)) : 3;
              const y = 138 - barH;
              const col = d.pct >= 80 ? '#4ade80' : d.pct >= 40 ? '#f4c430' : 'rgba(229,83,83,0.75)';
              return `<g data-open-day="${d.dk}" style="cursor:pointer;">
                <rect x="${x}" y="34" width="36" height="104" rx="6" fill="rgba(255,255,255,0.04)" />
                <rect x="${x}" y="${y}" width="36" height="${barH}" rx="6" fill="${col}" />
                <text x="${x + 18}" y="${Math.max(16, y - 8)}" text-anchor="middle" fill="#cbd5e1" font-family="JetBrains Mono, monospace" font-size="9.5">${d.pct}%</text>
                <text x="${x + 18}" y="158" text-anchor="middle" fill="#94a3b8" font-family="JetBrains Mono, monospace" font-size="10">${d.lbl}</text>
              </g>`;
            }).join('')}
          </svg>
        </section>

        <section class="lg:col-span-5 panel p-4 space-y-3">
          <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Weakest Habit Spotter</h3>
          ${weakest ? `
            <div class="panel-inset p-3.5 space-y-1.5" style="border-left:2.5px solid var(--crimson);">
              <p class="text-sm font-semibold text-[var(--text)]">${esc(weakest.h.name)}</p>
              <p class="mono text-xs text-[var(--crimson)]">${weakest.hits}/7 days hit (${weakest.pct}%)</p>
              <p class="text-xs text-[var(--text-sec)]">Drop to its minimum floor today instead of skipping — protect the chain.</p>
              <button data-floor-habit="${weakest.h.id}" class="btn-rescue px-3 py-1.5 mt-1">Apply Floor Now</button>
            </div>
          ` : `<p class="mono text-xs text-[var(--text-dim)]">No habits tracked yet.</p>`}
          <div class="space-y-1.5 pt-1">
            ${habitRates.map((r) => `
              <div class="flex items-center justify-between text-xs gap-2">
                <span class="text-[var(--text-sec)]">${esc(r.h.name)}</span>
                <div class="flex items-center gap-2 flex-1 max-w-[160px]">
                  <div class="bar-track flex-1"><div class="bar-fill" style="width:${r.pct}%;background:${r.pct >= 70 ? 'var(--ok)' : r.pct >= 40 ? 'var(--amber)' : 'var(--crimson)'};"></div></div>
                  <span class="mono text-[10px] w-8 text-right">${r.pct}%</span>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      </div>

      <section class="panel p-4 space-y-3">
        <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">2027 Goal Pace Diagnostics</h3>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          ${goalDiagnostics.map((d) => `
            <div class="panel-inset p-3.5 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <span class="text-sm font-semibold text-[var(--text)] leading-snug">${esc(d.g.title)}</span>
                <span class="chip shrink-0" style="color:${d.col};border-color:${d.col};">${d.status}</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${d.pct}%;background:${d.col};"></div></div>
              <p class="mono text-[10.5px] text-[var(--text-dim)]">${d.g.current}/${d.g.target} ${esc(d.g.unit || '')} · ${d.pct}% (${d.dLeft}d left)</p>
            </div>
          `).join('')}
        </div>
      </section>

      ${(() => {
        const corrs = computeCorrelations(state, isHabitDone);
        const digest = computeWeeklyDigest(state, isHabitDone);
        const hasKey = Boolean(getStoredAiKey());
        return `
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section class="lg:col-span-6 panel p-4 space-y-3">
              <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Habit ↔ Mood Correlations</h3>
              <div class="space-y-2">
                ${corrs.map((c) => `
                  <div class="panel-inset p-3 space-y-1">
                    <span class="mono text-[10px] uppercase tracking-wider text-[var(--amber)]">${esc(c.label)}</span>
                    <p class="text-xs text-[var(--text-sec)] leading-relaxed">${esc(c.text)}</p>
                  </div>
                `).join('')}
              </div>
            </section>
            <section class="lg:col-span-6 panel p-4 space-y-3">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Weekly Strategy Digest</h3>
                <div class="flex items-center gap-1.5">
                  <button id="btn-ai-key" class="btn-util px-2 py-1 text-[10px]">${hasKey ? 'Key Set' : 'AI Key'}</button>
                  <button id="btn-ai-coach" class="btn-habit-go px-2.5 py-1 text-[10.5px]" ${aiDigestBusy ? 'disabled' : ''}>${aiDigestBusy ? 'Thinking…' : 'AI Debrief'}</button>
                </div>
              </div>
              <p class="text-xs font-semibold text-[var(--text)]">${esc(digest.headline)}</p>
              <ul class="space-y-1.5 text-xs text-[var(--text-sec)]">
                ${digest.orders.map((o) => `<li class="panel-inset px-3 py-2">→ ${esc(o)}</li>`).join('')}
              </ul>
              ${aiDigestText ? `<div class="panel-inset p-3 text-xs text-[var(--text)] leading-relaxed whitespace-pre-wrap" style="border-left:2.5px solid var(--amber);">${esc(aiDigestText)}</div>` : ''}
            </section>
          </div>
        `;
      })()}
    </div>
  `;
}

// ---------- VIEW: FULL 365-DAY YEAR HEATMAP (Reels 1, 2 & 3!) ----------
function renderYearHeatmap() {
  const year = heatmapYear;
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const todayKey = isoDate(new Date());
  const firstDow = start.getDay(); // 0=Sun
  const cells = [];
  for (let p = 0; p < firstDow; p++) cells.push({ pad: true });
  let daysHit = 0, perfectDays = 0, totalDays = 0;
  for (let dt = new Date(start); dt <= end; dt = addDays(dt, 1)) {
    const dk = isoDate(dt);
    const hits = state.habits.filter((h) => isHabitDone(h, dk)).length;
    const total = Math.max(1, state.habits.length);
    const ratio = hits / total;
    if (hits > 0) daysHit += 1;
    if (hits >= state.habits.length && state.habits.length > 0) perfectDays += 1;
    totalDays += 1;
    cells.push({ pad: false, dk, label: formatShortDate(dt), hits, total: state.habits.length, ratio, isToday: dk === todayKey });
  }
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">${year} — One Square Per Day</h2>
          <p class="text-xs text-[var(--text-muted)]">Click any square to inspect or log that day.</p>
        </div>
        <div class="flex items-center gap-2">
          <div class="mode-bar">
            <button data-hm-year="2026" class="btn-mode ${year === 2026 ? 'active' : ''}">2026</button>
            <button data-hm-year="2027" class="btn-mode ${year === 2027 ? 'active' : ''}">2027</button>
          </div>
          <span class="chip" style="color:var(--amber);border-color:var(--amber-line);">${daysHit}/${totalDays} active</span>
          <span class="chip" style="color:var(--ok);border-color:var(--ok);">${perfectDays} perfect</span>
        </div>
      </div>

      <section class="panel p-5 space-y-3">
        <div class="year-hm-wrap scroll-thin pb-1">
          <div class="year-hm-inner space-y-2">
            <div class="grid mono text-[10px] text-[var(--text-dim)]" style="grid-template-columns:repeat(53,minmax(0,1fr));gap:3px;">
              ${months.map((m, mi) => {
                const startDt = new Date(year, mi, 1);
                const doy = Math.floor((startDt - new Date(year, 0, 1)) / 86400000);
                const col = Math.min(53, Math.floor((doy + firstDow) / 7) + 1);
                return `<span style="grid-column:${col} / span 3;white-space:nowrap;">${m}</span>`;
              }).join('')}
            </div>
            <div class="year-hm-grid">
              ${cells.map((c) => {
                if (c.pad) return `<span class="w-full aspect-square"></span>`;
                const bg = c.ratio === 0 ? 'var(--card-soft)' : c.ratio < 0.5 ? 'rgba(244,196,48,0.28)' : c.ratio < 1 ? 'rgba(244,196,48,0.62)' : 'var(--amber)';
                return `<button type="button" data-open-day="${c.dk}" class="year-hm-cell ${c.isToday ? 'today' : ''}" style="background:${bg};" data-tip="${esc(`${c.label}: ${c.hits}/${c.total} habits (click to edit)`)}"></button>`;
              }).join('')}
            </div>
          </div>
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-[var(--line-soft)] mono text-[10px] text-[var(--text-dim)]">
          <span>Every completed day lights up gold. Zero excuses.</span>
          <div class="flex items-center gap-1.5">
            <span>Less</span>
            <span class="year-hm-cell !w-[11px] !h-[11px]" style="background:var(--card-soft);"></span>
            <span class="year-hm-cell !w-[11px] !h-[11px]" style="background:rgba(244,196,48,0.28);"></span>
            <span class="year-hm-cell !w-[11px] !h-[11px]" style="background:rgba(244,196,48,0.62);"></span>
            <span class="year-hm-cell !w-[11px] !h-[11px]" style="background:var(--amber);"></span>
            <span>More</span>
          </div>
        </div>
      </section>
    </div>
  `;
}

// Unified Progress Hub — Habits | Goals | Review | Notes | Insights | Year | Finance!
function renderProgressHub() {
  const pInfoKey = `prog-${progressMode}`;
  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <h1 class="display text-2xl font-bold text-[var(--text)] flex items-center gap-2.5">Progress ${infoBtn(pInfoKey)}</h1>
        <div class="subtab-bar overflow-x-auto overflow-y-hidden max-w-full" role="tablist">
          <button data-progress-mode="habits" title="Weekly habit grid, streaks, stacks, pauses & freeze days" class="subtab-btn ${progressMode === 'habits' ? 'active' : ''}">Habits</button>
          <button data-progress-mode="goals" title="2027 goals: cards, run logs, book shelf, mind-map & boss fight" class="subtab-btn ${progressMode === 'goals' ? 'active' : ''}">Goals</button>
          <button data-progress-mode="review" title="Weekly review: score, wins, misses & top 3 priorities" class="subtab-btn ${progressMode === 'review' ? 'active' : ''}">Review</button>
          <button data-progress-mode="notes" title="Quick scratchpad notes & recent 1-line entries" class="subtab-btn ${progressMode === 'notes' ? 'active' : ''}">Notes</button>
          <button data-progress-mode="insights" title="7-day stats, goal pace, habit↔mood correlations & AI debrief" class="subtab-btn ${progressMode === 'insights' ? 'active' : ''}">Insights</button>
          <button data-progress-mode="year" title="Full 365-day habit heatmap aligned Jan–Dec" class="subtab-btn ${progressMode === 'year' ? 'active' : ''}">Year</button>
          <button data-progress-mode="finance" title="Savings pace, impulse spend log & no-spend streak" class="subtab-btn ${progressMode === 'finance' ? 'active' : ''}">Finance</button>
          <button data-progress-mode="vault" title="Season XP, skill tree, time capsules, wrapped & backups" class="subtab-btn ${progressMode === 'vault' ? 'active' : ''}">Vault</button>
          <button data-progress-mode="deen" title="5 daily prayers, Quran khatam, tasbih, adhkar, shukr, duas & Qibla" class="subtab-btn ${progressMode === 'deen' ? 'active' : ''}">Deen</button>
          <button data-progress-mode="protocols" title="One-click contingency overrides (headache, burnout, sick, travel)" class="subtab-btn ${progressMode === 'protocols' ? 'active' : ''}">Protocols</button>
        </div>
      </div>
      ${infoBox(pInfoKey)}
      ${progressMode === 'goals' ? renderGoals()
        : progressMode === 'review' ? renderReview()
        : progressMode === 'notes' ? renderNotes()
        : progressMode === 'insights' ? renderInsights()
        : progressMode === 'year' ? renderYearHeatmap()
        : progressMode === 'finance' ? renderFinanceView(state, isoDate(new Date()), esc, ICONS, svgRing)
        : progressMode === 'vault' ? renderVaultView(state, computeDiscipline(), isoDate(new Date()), esc, ICONS)
        : progressMode === 'deen' ? renderDeenView({ state, todayKey: isoDate(new Date()), esc, ICONS, svgRing, tasbihState, timings: cachedPrayerTimings })
        : progressMode === 'protocols' ? renderProtocolsView({ state, todayKey: isoDate(new Date()), hasRevert: Boolean(lastProtocolBackup), esc, ICONS })
        : renderHabits()}
    </div>
  `;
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
    { group: 'Go', label: 'Command Center', action: () => { activeTab = 'overview'; render(); } },
    { group: 'Go', label: 'Body & Mind Progress', action: () => { activeTab = 'physique'; bodyMode = 'map'; render(); } },
    { group: 'Go', label: 'Food & Calories (Nutrition Log)', action: () => { activeTab = 'physique'; bodyMode = 'nutrition'; render(); } },
    { group: 'Go', label: 'Tasks (List & Board)', action: () => { activeTab = 'tasks'; tasksMode = 'tasks'; render(); } },
    { group: 'Go', label: 'Daily & Week Schedule (Drag & Drop)', action: () => { activeTab = 'tasks'; tasksMode = 'schedule'; render(); } },
    { group: 'Go', label: 'Calendar', action: () => { activeTab = 'tasks'; tasksMode = 'calendar'; render(); } },
    { group: 'Go', label: 'Habits', action: () => { activeTab = 'progress'; progressMode = 'habits'; render(); } },
    { group: 'Go', label: 'Goals (Runs & Books)', action: () => { activeTab = 'progress'; progressMode = 'goals'; goalsView = 'cards'; render(); } },
    { group: 'Go', label: 'Goals Radial Mind-Map', action: () => { activeTab = 'progress'; progressMode = 'goals'; goalsView = 'map'; render(); } },
    { group: 'Go', label: 'Weekly Review', action: () => { activeTab = 'progress'; progressMode = 'review'; render(); } },
    { group: 'Go', label: 'Quick Notes & Journal Vault', action: () => { activeTab = 'progress'; progressMode = 'notes'; render(); } },
    { group: 'Go', label: 'Journal — Write Everything (6 / g+j)', action: () => { activeTab = 'journal'; render(); } },
    { group: 'Action', label: 'New Journal Entry', action: () => { activeTab = 'journal'; createJournalEntry(); } },
    { group: 'Go', label: 'Weekly Insights & Goal Pace', action: () => { activeTab = 'progress'; progressMode = 'insights'; render(); } },
    { group: 'Go', label: '2027 365-Day Year Heatmap', action: () => { activeTab = 'progress'; progressMode = 'year'; render(); } },
    { group: 'Go', label: 'Shopping List', action: () => { activeTab = 'groceries'; render(); } },
    { group: 'Go', label: 'Finance & Spend Discipline', action: () => { activeTab = 'progress'; progressMode = 'finance'; render(); } },
    { group: 'Go', label: 'Vault (Skill Tree, Capsules, Decisions, Case File)', action: () => { activeTab = 'progress'; progressMode = 'vault'; render(); } },
    { group: 'Go', label: 'Deen & Reflection (Salah, Quran, Tasbih, Duas)', action: () => { activeTab = 'progress'; progressMode = 'deen'; render(); } },
    { group: 'Go', label: 'Contingency Protocols (Headache, Low Energy, Sick)', action: () => { activeTab = 'progress'; progressMode = 'protocols'; render(); } },
    { group: 'Action', label: 'Run Headache / Migraine Protocol', action: () => { activeTab = 'progress'; progressMode = 'protocols'; render(); const p = (state.meta?.protocols || DEFAULT_PROTOCOLS).find((x) => /headache/i.test(x.name)); if (p) triggerProtocolWithConfirm(p); } },
    { group: 'Go', label: 'Goals Boss Fight Mode', action: () => { activeTab = 'progress'; progressMode = 'goals'; goalsView = 'boss'; render(); } },
    { group: 'Action', label: 'Break Glass · SOS Impulse Shield', action: () => openSosShield({ state, chain: computeDiscipline().chain, tonePreset, esc }) },
    { group: 'Action', label: 'Speak Alfred Morning Briefing (Alt+B)', action: () => triggerSpeakBriefing() },
    { group: 'Action', label: 'Open 4-Channel Ambience Mixer', action: () => toggleMixerPopover() },
    { group: 'Action', label: 'Monthly Wrapped Poster', action: () => openWrappedModal({ state, disc: computeDiscipline(), esc }) },
    { group: 'Action', label: '2027 Annual Case File (PDF)', action: () => openCaseFileModal({ state, disc: computeDiscipline(), esc }) },
    { group: 'Action', label: 'Backup Time Machine (30-Day Snapshots)', action: () => openBackupsModal() },
    { group: 'Action', label: 'Phone Quick-Add API Setup', action: () => openQuickAddInfoModal() },
    { group: 'Action', label: 'Show All Module Info Tabs', action: () => { setAllInfoOpen(true); render(); toast('All info tabs opened'); } },
    { group: 'Action', label: 'Hide All Module Info Tabs', action: () => { setAllInfoOpen(false); render(); toast('All info tabs hidden'); } },
    { group: 'Action', label: 'Toggle Browser Reminders (Alerts)', action: () => toggleReminders() },
    { group: 'Action', label: 'Print Daily Plan', action: () => { activeTab = 'progress'; progressMode = 'insights'; render(); setTimeout(() => window.print(), 120); } },
    { group: 'Action', label: 'View Daily Login Log (Check-In History)', action: () => openLoginLogModal() },
    { group: 'Action', label: 'Replay Batcomputer Boot Intro', action: () => playBootIntro(true) },
    { group: 'Action', label: 'Nightly Review', action: () => openNightlyAuditModal() },
    { group: 'Action', label: 'New task', action: () => { activeTab = 'tasks'; tasksMode = 'tasks'; render(); openTodoModal(); } },
    { group: 'Action', label: 'Start 25m focus timer', action: () => startFocus() },
    { group: 'Action', label: 'Undo last change (Ctrl+Z)', action: () => performUndo() },
    { group: 'Action', label: 'Start Fresh (Clear Demo Data)', action: () => startFreshData() },
    { group: 'Action', label: 'Export JSON backup', action: () => exportBackup() },
    ...state.todos.slice(0, 20).filter((t) => !t.completed).map((t) => ({
      group: 'Task', label: t.title, action: () => { activeTab = 'tasks'; tasksMode = 'tasks'; todoSearch = t.title.slice(0, 24); render(); }
    })),
    ...state.groceries.slice(0, 20).filter((g) => !g.checked).map((g) => ({
      group: 'List', label: `Check off ${g.name}`, action: async () => { g.checked = true; render(); await sync.send('PATCH', `/api/groceries/${g.id}`, { checked: true }, state); toast(`Checked ${g.name}`, { tone: 'ok' }); }
    })),
    ...state.goals.map((g) => ({
      group: 'Goal', label: `${g.title} (${g.current}/${g.target} ${g.unit || ''})`, action: () => { activeTab = 'progress'; progressMode = 'goals'; render(); }
    })),
    ...state.habits.map((h) => {
      const isRead = /read/i.test(h.name);
      const step = isRead ? 10 : Number(h.step || 1);
      return { group: 'Log', label: `${h.name} (+${step} ${h.unit})`, action: () => stepHabit(h.id, step) };
    })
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

const chordHandler = createShortcutHandler({
  isBlocked: () => cmdOpen || Boolean(document.getElementById('modal-root')?.innerHTML.trim()),
  navigate: (tab, mode) => {
    activeTab = tab;
    if (tab === 'tasks' && mode) tasksMode = mode;
    if (tab === 'progress' && mode) progressMode = mode;
    render();
  },
  focusClearHead: () => {
    openClearHeadModal();
  }
});
window.addEventListener('keydown', chordHandler);

window.addEventListener('keydown', (e) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdOpen ? closeCmd() : openCmd(); }
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); performUndo(); }
  else if (e.key === 'Escape' && holoFullscreen) { holoFullscreen = false; render(); }
  else if (!typing && !cmdOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const map = { '1': 'overview', '2': 'physique', '3': 'tasks', '4': 'progress', '5': 'journal', '6': 'groceries' };
    if (map[e.key]) { activeTab = map[e.key]; render(); }
  }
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
  // Cross-module auto-link (#3): logging Reading pages bumps active book's currentPage
  if (/read/i.test(h.name) && Number(delta) > 0) {
    const bookGoal = state.goals.find((g) => g.kind === 'books' || /book/i.test(g.title));
    const readingBk = (bookGoal?.books || []).find((b) => b.status === 'reading');
    if (bookGoal && readingBk) {
      readingBk.currentPage = Math.max(0, Number(readingBk.currentPage || 0) + Number(delta));
      await sync.send('PATCH', `/api/goals/${bookGoal.id}`, { books: bookGoal.books }, state);
    }
  }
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
    state = { meta: parsed.meta || state.meta, todos: parsed.todos, habits: parsed.habits, goals: parsed.goals, reviews: parsed.reviews || [], groceries: parsed.groceries || [], journal: Array.isArray(parsed.journal) ? parsed.journal : [] };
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
  let isDirty = false;
  const formEl = document.getElementById('m-form');
  formEl.addEventListener('input', () => { isDirty = true; });
  const tryClose = async () => {
    if (isDirty) {
      const ok = window.confirm('Discard unsaved changes?');
      if (!ok) return;
    }
    close();
  };
  const onKey = (e) => { if (e.key === 'Escape') tryClose(); };
  window.addEventListener('keydown', onKey);
  document.getElementById('m-x').onclick = close;
  document.getElementById('m-cancel').onclick = close;
  document.getElementById('m-bg').onclick = (e) => { if (e.target.id === 'm-bg') tryClose(); };
  formEl.onsubmit = async (e) => { e.preventDefault(); isDirty = false; const ok = await onSubmit(new FormData(e.target)); if (ok !== false) close(); };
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
      <div class="grid grid-cols-3 gap-2">
        <label class="block text-xs text-[var(--text-muted)]">Est. Minutes<input name="estMins" type="number" min="0" max="1440" step="5" value="${esc(ex?.estMins || '')}" placeholder="e.g. 30" class="field w-full px-3 py-2 text-xs mono mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Energy<select name="energy" class="field w-full px-2 py-2 text-xs mt-1">${[['deep', 'Deep'], ['shallow', 'Shallow'], ['physical', 'Physical']].map(([v, l]) => `<option value="${v}" ${(ex?.energy || 'deep') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="block text-xs text-[var(--text-muted)]">Link Goal<select name="goalId" class="field w-full px-2 py-2 text-xs mt-1"><option value="">None</option>${state.goals.map((g) => `<option value="${esc(g.id)}" ${ex?.goalId === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>
      </div>
      <label class="block text-xs text-[var(--text-muted)]">Subtasks (one per line)<textarea name="subtasks" rows="3" placeholder="Step 1&#10;Step 2&#10;Step 3" class="field w-full p-2.5 text-xs mt-1">${esc((ex?.subtasks || []).map((s) => s.text).join('\n'))}</textarea></label>
      <label class="block text-xs text-[var(--text-muted)]">Notes<textarea name="notes" rows="2" class="field w-full p-2.5 text-xs mt-1">${esc(ex?.notes || '')}</textarea></label>
    `,
    onSubmit: async (fd) => {
      const existingSubs = ex?.subtasks || [];
      const subLines = String(fd.get('subtasks') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 30);
      const subtasks = subLines.map((text) => {
        const match = existingSubs.find((s) => s.text === text);
        return match ? match : { id: uid('st'), text, done: false };
      });
      const p = {
        title: String(fd.get('title') || '').trim(),
        category: String(fd.get('category')),
        priority: String(fd.get('priority')),
        dueDate: String(fd.get('dueDate') || ''),
        dueTime: String(fd.get('dueTime') || ''),
        recurrence: String(fd.get('recurrence') || 'none'),
        estMins: Math.max(0, Math.min(1440, Number(fd.get('estMins') || 0))),
        energy: String(fd.get('energy') || 'deep'),
        goalId: String(fd.get('goalId') || ''),
        subtasks,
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

function openClearHeadModal() {
  openModal({
    title: 'Clear Your Head — Auto-Sorter',
    submitLabel: 'Sort →',
    maxWidth: 'max-w-lg',
    bodyHtml: `
      <p class="mono text-[10.5px] text-[var(--text-dim)] leading-relaxed">Type messy thoughts separated by commas. Supports times (6pm), durations (90m), recurrence (every weekday), priority (!high / !urgent), #goal tags, groceries (buy eggs), and notes (idea: ...).</p>
      <div class="flex items-center gap-2">
        <input id="ch-modal-input" name="raw" required autocomplete="off" placeholder="e.g. gym 6pm 90m, buy eggs, idea: clean UI, ship fix !high" class="field flex-1 px-3 py-2.5 text-sm" />
        <button type="button" id="ch-modal-mic" class="btn-icon mic-btn p-2 shrink-0" title="Dictate thoughts by voice" aria-label="Voice capture"><svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg></button>
      </div>
      <div id="ch-modal-preview" class="sort-preview-row hidden"></div>
    `,
    onSubmit: async (fd) => {
      const raw = String(fd.get('raw') || '').trim();
      if (!raw) return false;
      await sortBrainDump(raw);
    }
  });
  setTimeout(() => {
    const inp = document.getElementById('ch-modal-input');
    const prev = document.getElementById('ch-modal-preview');
    inp?.focus();
    inp?.addEventListener('input', () => {
      const val = inp.value.trim();
      if (!val || !prev) { prev?.classList.add('hidden'); return; }
      const items = parseBrainDump(val, { now: new Date(), goals: state.goals });
      if (!items.length) { prev.classList.add('hidden'); return; }
      prev.classList.remove('hidden');
      prev.innerHTML = items.map((it) => `<span class="sort-chip ${it.kind}">${it.kind.toUpperCase()}: ${esc(it.title)}</span>`).join('');
    });
    document.getElementById('ch-modal-mic')?.addEventListener('click', () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return toast('Voice capture not supported in this browser');
      try {
        const rec = new SR();
        rec.lang = 'en-US';
        rec.interimResults = false;
        rec.onresult = (ev) => {
          const txt = ev.results?.[0]?.[0]?.transcript || '';
          if (txt && inp) {
            inp.value = inp.value ? `${inp.value}, ${txt}` : txt;
            inp.dispatchEvent(new Event('input'));
          }
        };
        rec.start();
        toast('Listening…');
      } catch (_) { toast('Could not start microphone'); }
    });
  }, 0);
}

function openGoalModal(ex = null) {
  const defaultDate = ex?.deadline || horizonDate('week');
  const presets = [
    ['today', 'Today', horizonDate('today')],
    ['week', 'This Week', horizonDate('week')],
    ['month', 'This Month', horizonDate('month')],
    ['year', 'This Year', horizonDate('year')]
  ];
  openModal({
    title: ex ? 'Edit goal' : 'New goal',
    bodyHtml: `
      <label class="block text-xs text-[var(--text-muted)]">Title<input name="title" required placeholder="e.g. Finish landing page draft" value="${esc(ex?.title || '')}" class="field w-full px-3 py-2 text-sm mt-1" /></label>
      <div class="space-y-1.5">
        <span class="block text-xs text-[var(--text-muted)]">Complete within</span>
        <div class="grid grid-cols-4 gap-1.5">
          ${presets.map(([id, lbl, dt]) => `
            <button type="button" data-goal-preset="${dt}" title="Set deadline to ${dt}" class="px-2 py-1.5 rounded-md text-[11px] mono border cursor-pointer transition ${defaultDate === dt ? 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)] font-semibold' : 'border-[var(--line)] bg-[var(--card-soft)] text-[var(--text-sec)] hover:border-[var(--amber-line)]'}">${lbl}</button>
          `).join('')}
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-xs text-[var(--text-muted)]">Category<input name="category" value="${esc(ex?.category || 'Personal')}" class="field w-full px-2.5 py-2 text-xs mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Deadline<input id="goal-deadline-in" name="deadline" type="date" value="${esc(defaultDate)}" class="field w-full px-2.5 py-2 text-xs mt-1" /></label>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <label class="block text-xs text-[var(--text-muted)]">Current<input name="current" type="number" step="0.1" value="${esc(ex?.current ?? 0)}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Target<input name="target" type="number" step="0.1" min="0.1" value="${esc(ex?.target ?? 1)}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
        <label class="block text-xs text-[var(--text-muted)]">Unit<input name="unit" value="${esc(ex?.unit || 'done')}" class="field w-full px-2.5 py-2 text-sm mt-1" /></label>
      </div>
      <label class="block text-xs text-[var(--text-muted)]">Notes<textarea name="notes" rows="2" class="field w-full p-2.5 text-xs mt-1">${esc(ex?.notes || '')}</textarea></label>`,
    onSubmit: async (fd) => {
      const p = { title: String(fd.get('title') || '').trim(), category: String(fd.get('category') || 'Personal').trim(), deadline: String(fd.get('deadline') || ''), current: Math.max(0, Number(fd.get('current') || 0)), target: Math.max(0.1, Number(fd.get('target') || 1)), unit: String(fd.get('unit') || '').trim(), notes: String(fd.get('notes') || '').trim() };
      if (!p.title) return false;
      if (ex) { Object.assign(ex, p); render(); await sync.send('PATCH', `/api/goals/${ex.id}`, p, state); }
      else { const d = { id: uid('goal'), kind: 'standard', status: 'on_track', ...p, milestones: [] }; state.goals.push(d); render(); await sync.send('POST', '/api/goals', d, state); }
    }
  });
  setTimeout(() => {
    const dlIn = document.getElementById('goal-deadline-in');
    document.querySelectorAll('[data-goal-preset]').forEach((btn) => {
      btn.onclick = () => {
        if (dlIn) dlIn.value = btn.dataset.goalPreset;
        document.querySelectorAll('[data-goal-preset]').forEach((x) => {
          const on = x === btn;
          x.classList.toggle('border-[var(--amber-line)]', on);
          x.classList.toggle('bg-[var(--amber-soft)]', on);
          x.classList.toggle('text-[var(--amber)]', on);
          x.classList.toggle('font-semibold', on);
          x.classList.toggle('border-[var(--line)]', !on);
          x.classList.toggle('bg-[var(--card-soft)]', !on);
          x.classList.toggle('text-[var(--text-sec)]', !on);
        });
      };
    });
  }, 0);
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
      // Cross-module auto-link (#3): completing a goal-linked task bumps its goal progress
      if (t.completed && t.goalId) {
        const g = state.goals.find((x) => x.id === t.goalId);
        if (g && Number(g.current || 0) < Number(g.target || 1)) {
          g.current = Math.min(Number(g.target || 1), Number((Number(g.current || 0) + 1).toFixed(1)));
          await sync.send('PATCH', `/api/goals/${g.id}`, { current: g.current }, state);
          toast(`+1 progress → ${g.title}`, { tone: 'ok' });
        }
      }
      render();
      await sync.send('PATCH', `/api/todos/${t.id}`, { completed: t.completed, status: t.status }, state);
      await maybeRespawnRecurring(t);
      if (t.completed) render();
    };
  });
  document.querySelectorAll('[data-toggle-subtask]').forEach((b) => {
    b.onclick = async () => {
      const t = state.todos.find((x) => x.id === b.dataset.toggleSubtask); if (!t) return;
      const st = (t.subtasks || []).find((s) => s.id === b.dataset.subId); if (!st) return;
      st.done = !st.done;
      render();
      await sync.send('PATCH', `/api/todos/${t.id}`, { subtasks: t.subtasks }, state);
    };
  });
  document.querySelectorAll('[data-focus-todo]').forEach((b) => { b.onclick = () => startFocus(b.dataset.focusTodo); });
  document.querySelectorAll('[data-edit-todo]').forEach((b) => { b.onclick = () => { const t = state.todos.find((x) => x.id === b.dataset.editTodo); if (t) openTodoModal(t); }; });
  document.querySelectorAll('[data-del-todo]').forEach((b) => { b.onclick = () => deleteTodo(b.dataset.delTodo); });

  // HTML5 Drag-and-Drop on Kanban columns
  document.querySelectorAll('[data-cycle-status]').forEach((b) => {
    b.onclick = async () => {
      const t = state.todos.find((x) => x.id === b.dataset.cycleStatus); if (!t) return;
      const order = ['todo', 'in_progress', 'done'];
      const next = order[(order.indexOf(todoStatus(t)) + 1) % order.length];
      t.status = next; t.completed = next === 'done';
      render();
      await sync.send('PATCH', `/api/todos/${t.id}`, { status: t.status, completed: t.completed }, state);
      toast(`Moved to ${next.replace('_', ' ')}`);
    };
  });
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

let lastRenderedRoute = '';
function render() {
  // Normalize deep links into clean 5-tab hubs
  if (activeTab === 'today') { activeTab = 'tasks'; tasksMode = 'tasks'; }
  else if (activeTab === 'calendar') { activeTab = 'tasks'; tasksMode = 'calendar'; }
  else if (activeTab === 'habits') { activeTab = 'progress'; progressMode = 'habits'; }
  else if (activeTab === 'goals') { activeTab = 'progress'; progressMode = 'goals'; }
  else if (activeTab === 'review') { activeTab = 'progress'; progressMode = 'review'; }

  const scrollY = window.scrollY;
  const views = {
    overview: renderOverview,
    physique: renderPhysique,
    tasks: renderTasksHub,
    progress: renderProgressHub,
    journal: () => renderJournalView({
      entries: Array.isArray(state.journal) ? state.journal : [],
      dailyJournal: state.meta?.dailyJournal || {},
      todayKey: isoDate(new Date()),
      selectedId: selectedJournalId,
      ui: journalUi,
      esc,
      ICONS,
      infoBtn,
      infoBox
    }),
    groceries: renderGroceries,
    training: renderTraining
  };
  const appEl = document.getElementById('app');
  const routeKey = `${activeTab}:${tasksMode}:${progressMode}:${bodyMode}`;
  const isSameRoute = routeKey === lastRenderedRoute;
  lastRenderedRoute = routeKey;
  appEl.classList.toggle('no-view-fade', isSameRoute);
  snapshotActivePills();
  appEl.innerHTML = `<div class="shell">${renderHeader()}<main class="main-stage">${(views[activeTab] || renderOverview)()}</main></div>`;
  document.getElementById('tip')?.classList.add('hidden');
  bindEvents();
  syncInteractions(appEl);
  if (activeTab === 'overview') {
    holo.mount(document.getElementById('holo-canvas'), () => state, (tab) => { activeTab = tab; render(); }, isHabitDone);
  } else {
    holo.unmount();
  }
  requestAnimationFrame(() => window.scrollTo(0, scrollY));
}

function bindPhysiqueDossierEvents() {
  document.querySelectorAll('[data-bio-zone]').forEach((b) => {
    b.onclick = () => {
      anatomyZone = b.dataset.bioZone;
      render();
    };
  });
  const live = computeLiveBioMetrics();
  document.getElementById('bio-act-gym')?.addEventListener('click', () => {
    if (live.gym) stepHabit(live.gym.id, live.gym.step || 1);
    else toast('Add a Gym habit first');
  });
  document.getElementById('bio-act-read')?.addEventListener('click', () => {
    if (live.read) stepHabit(live.read.id, 10);
    else toast('Add a Reading habit first');
  });
  document.getElementById('bio-act-water')?.addEventListener('click', () => {
    if (live.water) stepHabit(live.water.id, 0.5);
    else toast('Add a Water habit first');
  });
  document.getElementById('bio-act-run')?.addEventListener('click', async () => {
    if (!live.runGoal) { toast('Add a Running goal first'); return; }
    const g = live.runGoal;
    g.runLogs = g.runLogs || [];
    g.runLogs.push({ id: uid('run'), date: isoDate(new Date()), distance: 3.0, durationMin: 17, note: 'Logged from Body view' });
    g.current = Number((Number(g.current || 0) + 3).toFixed(1));
    render();
    await sync.send('PATCH', `/api/goals/${g.id}`, { current: g.current, runLogs: g.runLogs }, state);
    toast('+3.0 km logged', { tone: 'ok' });
  });
}

async function toggleReminders() {
  if (typeof Notification === 'undefined') {
    toast('Browser does not support notifications', { tone: 'urgent' });
    return;
  }
  const next = !state.meta?.remindersEnabled;
  if (next && Notification.permission !== 'granted') {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      toast('Notification permission denied', { tone: 'urgent' });
      return;
    }
  }
  state.meta = { ...(state.meta || {}), remindersEnabled: next };
  render();
  await sync.send('PATCH', '/api/meta', { remindersEnabled: next }, state);
  toast(next ? 'Reminders active (Focus, 20:00, 22:30)' : 'Reminders muted', { tone: 'ok' });
}

function triggerSpeakBriefing() {
  const todayKey = isoDate(new Date());
  const sH = state.habits.find((h) => /sleep/i.test(h.name));
  const sleep = sH ? Number((sH.logs || {})[todayKey] || 0) : 0;
  const openCount = state.todos.filter((t) => !t.completed && (!t.dueDate || t.dueDate <= todayKey)).length;
  const topTask = getNonNegotiable()?.title || '';
  const ok = speakBriefing({ tonePreset, sleep, chain: computeDiscipline().chain, openCount, topTask });
  toast(ok ? 'Speaking briefing…' : 'Speech synthesis unavailable', { tone: ok ? 'ok' : 'urgent' });
}

function closeMixerPopover() {
  mixerOpen = false;
  document.getElementById('mixer-pop')?.remove();
  window.removeEventListener('keydown', onMixerEsc);
  document.removeEventListener('mousedown', onMixerOutside);
}
function onMixerEsc(e) { if (e.key === 'Escape') closeMixerPopover(); }
function onMixerOutside(e) {
  const pop = document.getElementById('mixer-pop');
  if (!pop) return;
  if (!pop.contains(e.target) && !e.target.closest?.('#btn-rain')) closeMixerPopover();
}

function toggleMixerPopover() {
  if (mixerOpen) { closeMixerPopover(); return; }
  mixerOpen = true;
  let el = document.getElementById('mixer-pop');
  if (!el) {
    el = document.createElement('div');
    el.id = 'mixer-pop';
    el.className = 'mixer-popover space-y-2.5 fade-in';
    document.body.appendChild(el);
  }
  el.innerHTML = `
    <div class="flex items-center justify-between">
      <span class="mono text-[10px] uppercase tracking-wider text-[var(--amber)] font-semibold">Ambience Mixer</span>
      <button id="mix-x" class="btn-icon p-0.5" aria-label="Close ambience mixer">${ICONS.x}</button>
    </div>
    ${[['rain', 'Gotham Rain'], ['thunder', 'Distant Thunder'], ['hum', 'Cave Server Hum'], ['brown', 'Brown Noise']].map(([k, lbl]) => `
      <label class="block space-y-1">
        <span class="flex justify-between mono text-[10px] text-[var(--text-sec)]"><span>${lbl}</span><span id="mix-v-${k}">${Math.round(mixer.levels[k] * 100)}%</span></span>
        <input type="range" min="0" max="100" value="${Math.round(mixer.levels[k] * 100)}" data-mix-ch="${k}" />
      </label>
    `).join('')}
    <button id="mix-power" class="${mixer.active ? 'btn-danger' : 'btn-primary'} w-full py-1.5 text-xs">${mixer.active ? 'Mute All' : 'Start Mixer'}</button>
  `;
  document.getElementById('mix-x').onclick = closeMixerPopover;
  document.getElementById('mix-power').onclick = () => { mixer.toggle(); closeMixerPopover(); toggleMixerPopover(); render(); };
  window.addEventListener('keydown', onMixerEsc);
  setTimeout(() => document.addEventListener('mousedown', onMixerOutside), 0);
  el.querySelectorAll('[data-mix-ch]').forEach((inp) => {
    inp.oninput = () => {
      const ch = inp.dataset.mixCh;
      mixer.setChannel(ch, Number(inp.value) / 100);
      const lbl = document.getElementById(`mix-v-${ch}`);
      if (lbl) lbl.textContent = `${inp.value}%`;
    };
  });
}

async function openBackupsModal() {
  let backups = [];
  try {
    const res = await fetch('/api/backups');
    if (res.ok) backups = (await res.json()).backups || [];
  } catch {}
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div id="bk-bg" class="fixed inset-0 z-50 flex items-center justify-center p-4" style="background:rgba(0,0,0,0.68);backdrop-filter:blur(6px);">
    <div class="panel w-full max-w-md p-5 space-y-4 fade-in">
      <div class="flex items-center justify-between border-b border-[var(--line)] pb-3">
        <div><h3 class="text-sm font-semibold">Backup Time Machine</h3><p class="mono text-[10px] text-[var(--text-dim)]">Automatic daily snapshots (latest 30 kept).</p></div>
        <button id="bk-x" class="btn-icon p-1">${ICONS.x}</button>
      </div>
      <button id="bk-now" class="btn-habit-go w-full py-2 text-xs">Create Snapshot Now</button>
      <div class="space-y-1.5 max-h-[260px] overflow-y-auto scroll-thin">
        ${backups.length ? backups.map((b) => `
          <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="mono text-[var(--text)]">${esc(b.date)} <span class="text-[var(--text-dim)]">${(b.sizeBytes / 1024).toFixed(1)} KB</span></span>
            <button data-restore-bk="${esc(b.name)}" class="btn-util px-2.5 py-1 text-[10.5px]">Restore</button>
          </div>
        `).join('') : `<p class="mono text-xs text-[var(--text-dim)] text-center py-4">No snapshots yet. Click Create Snapshot Now.</p>`}
      </div>
    </div>
  </div>`;
  document.getElementById('bk-x').onclick = () => { root.innerHTML = ''; };
  document.getElementById('bk-now').onclick = async () => {
    const r = await fetch('/api/backups/now', { method: 'POST' });
    toast(r.ok ? 'Snapshot created' : 'Snapshot failed', { tone: r.ok ? 'ok' : 'urgent' });
    openBackupsModal();
  };
  initMagneticButtons(root);
  root.querySelectorAll('[data-restore-bk]').forEach((btn) => {
    attachHoldConfirm(btn, {
      durationMs: 1100,
      tone: 'danger',
      holdLabel: 'Hold to restore…',
      onCompleteAudio: () => caveAudio.confirm(),
      onConfirm: async () => {
        const r = await fetch('/api/backups/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: btn.dataset.restoreBk }) });
        if (r.ok) { root.innerHTML = ''; toast('Snapshot restored — reloading…', { tone: 'ok' }); setTimeout(() => location.reload(), 600); }
        else toast('Restore failed', { tone: 'urgent' });
      }
    });
  });
}

function openQuickAddInfoModal() {
  const origin = location.origin;
  const cmd = `curl -X POST "${origin}/api/quick-add" -H "Content-Type: application/json" -H "Authorization: Bearer YOUR_TOKEN" -d "{\\"text\\":\\"buy whey protein, gym 6pm 90m\\"}"`;
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div id="qa-bg" class="fixed inset-0 z-50 flex items-center justify-center p-4" style="background:rgba(0,0,0,0.68);backdrop-filter:blur(6px);">
    <div class="panel w-full max-w-lg p-5 space-y-3 fade-in">
      <div class="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
        <h3 class="text-sm font-semibold">Phone / Shortcut Quick-Add API</h3>
        <button id="qa-x" class="btn-icon p-1">${ICONS.x}</button>
      </div>
      <p class="text-xs text-[var(--text-sec)] leading-relaxed">Set <code>QUICK_ADD_TOKEN</code> in your <code>.env</code> to call this endpoint from iOS Shortcuts, Android Quick Tiles, Raycast, or terminal:</p>
      <pre class="panel-inset p-3 mono text-[10.5px] overflow-x-auto text-[var(--amber)] whitespace-pre-wrap">${esc(cmd)}</pre>
      <button id="qa-copy" class="btn-primary px-4 py-1.5 text-xs">Copy cURL</button>
    </div>
  </div>`;
  document.getElementById('qa-x').onclick = () => { root.innerHTML = ''; };
  document.getElementById('qa-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(cmd); toast('Copied cURL snippet', { tone: 'ok' }); } catch { toast('Copy blocked', { tone: 'urgent' }); }
  };
}

async function triggerProtocolWithConfirm(protocol) {
  const todayKey = isoDate(new Date());
  const prev = previewProtocol(protocol, state, todayKey);
  const ok = await confirmDialog(
    `Activate "${protocol.name}"?`,
    `${protocol.note ? `${protocol.note}\n\n` : ''}This will run:\n• ${prev.effects.join('\n• ') || 'No changes.'}`,
    'Activate Protocol'
  );
  if (!ok) return;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const res = applyProtocolToState(protocol, state, todayKey, nowMin);
  lastProtocolBackup = { ...res, protocolName: protocol.name };

  const a = protocol.actions || {};
  if (a.stopFocus && focus.running) {
    stopFocus(); focus.running = false; renderFocus();
  }
  if (a.logWater) {
    const wH = state.habits.find((h) => /water|hydrat/i.test(h.name));
    if (wH) {
      wH.logs = wH.logs || {};
      wH.logs[todayKey] = Number((Number(wH.logs[todayKey] || 0) + 0.5).toFixed(2));
      await sync.send('PATCH', `/api/habits/${wH.id}`, { logs: wH.logs }, state);
    }
  }
  for (const mv of res.movedTodos) {
    const t = state.todos.find((x) => x.id === mv.id);
    if (t) await sync.send('PATCH', `/api/todos/${t.id}`, { dueDate: t.dueDate }, state);
  }
  await sync.send('PATCH', '/api/meta', {
    floorModeDate: state.meta.floorModeDate,
    freezeDates: state.meta.freezeDates,
    moodLog: state.meta.moodLog,
    timeBlocks: state.meta.timeBlocks,
    protocolLog: state.meta.protocolLog
  }, state);
  caveAudio.confirm();
  render();
  toast(`${protocol.name} active — ${res.movedTodos.length} task(s) rescheduled`, { tone: 'ok' });
}

async function revertLastProtocol() {
  if (!lastProtocolBackup) return;
  const b = lastProtocolBackup;
  lastProtocolBackup = null;
  for (const mv of b.movedTodos) {
    const t = state.todos.find((x) => x.id === mv.id);
    if (t) {
      t.dueDate = mv.oldDueDate;
      await sync.send('PATCH', `/api/todos/${t.id}`, { dueDate: t.dueDate }, state);
    }
  }
  state.meta.floorModeDate = b.metaSnap.floorModeDate;
  state.meta.freezeDates = b.metaSnap.freezeDates;
  state.meta.moodLog = b.metaSnap.moodLog;
  state.meta.timeBlocks = b.metaSnap.timeBlocks;
  await sync.send('PATCH', '/api/meta', {
    floorModeDate: state.meta.floorModeDate,
    freezeDates: state.meta.freezeDates,
    moodLog: state.meta.moodLog,
    timeBlocks: state.meta.timeBlocks
  }, state);
  render();
  toast(`Reverted "${b.protocolName}"`, { tone: 'ok' });
}

function bindEvents() {
  document.getElementById('rail-bat-brand')?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const curAccent = document.documentElement.getAttribute('data-accent') || 'gold';
    const setAccent = async (preset, label) => {
      applyAccent(preset);
      state.meta = { ...(state.meta || {}), accentPreset: preset };
      caveAudio.tick();
      render();
      await sync.send('PATCH', '/api/meta', { accentPreset: preset }, state);
      toast(`Accent switched to ${label}`, { tone: 'ok' });
    };
    openContextMenu(e.clientX, e.clientY, [
      { label: `Search Everything (${CMD_KEY})`, action: () => openCmd() },
      { label: mixer.active || caveAudio.active ? 'Audio Mixer (On)' : 'Audio Mixer', active: mixer.active || caveAudio.active, action: () => toggleMixerPopover() },
      { label: focus.running ? `Focus Timer (${formatTimer(focus.remainingSec)})` : 'Focus Timer', active: focus.running, action: () => { focus.open = !focus.open; focus.minimized = false; saveFocusState(); renderFocus(); } },
      { sep: true },
      { label: 'Clear Your Head (c)', action: () => openClearHeadModal() },
      { label: state.meta?.remindersEnabled ? 'Alerts: On' : 'Alerts: Off', active: Boolean(state.meta?.remindersEnabled), action: () => toggleReminders() },
      { sep: true },
      { label: 'Accent: Gotham Gold', active: curAccent === 'gold', action: () => setAccent('gold', 'Gotham Gold') },
      { label: 'Accent: Arkham Cyan', active: curAccent === 'cyan', action: () => setAccent('cyan', 'Arkham Cyan') },
      { label: 'Accent: Beyond Crimson', active: curAccent === 'crimson', action: () => setAccent('crimson', 'Beyond Crimson') },
      { label: 'Accent: Stealth Silver', active: curAccent === 'silver', action: () => setAccent('silver', 'Stealth Silver') },
      { sep: true },
      { label: 'Break Glass · SOS', danger: true, action: () => openSosShield({ state, chain: computeDiscipline().chain, tonePreset, esc, onDone: () => toast('Line held. Respect.', { tone: 'ok' }) }) }
    ]);
  });

  document.getElementById('btn-cmd-m')?.addEventListener('click', openCmd);
  document.getElementById('btn-focus-m')?.addEventListener('click', () => { focus.open = !focus.open; focus.minimized = false; saveFocusState(); renderFocus(); });
  document.getElementById('btn-undo')?.addEventListener('click', performUndo);
  document.getElementById('btn-rail-toggle')?.addEventListener('click', () => {
    railCollapsed = !railCollapsed;
    localStorage.setItem('batcomputer_rail_collapsed', railCollapsed ? '1' : '0');
    render();
  });
  document.querySelectorAll('[data-accent-pick]').forEach((b) => {
    b.onclick = async () => {
      const preset = b.dataset.accentPick;
      applyAccent(preset);
      state.meta = { ...(state.meta || {}), accentPreset: preset };
      caveAudio.tick();
      render();
      await sync.send('PATCH', '/api/meta', { accentPreset: preset }, state);
      toast(`Accent switched to ${preset}`, { tone: 'ok' });
    };
  });
  document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { caveAudio.tick(); holoFullscreen = false; activeTab = b.dataset.tab; render(); }; });

  document.getElementById('sync-pill')?.addEventListener('click', async () => {
    if (sync.queue.length > 0) {
      toast(`Retrying ${sync.queue.length} unsaved change(s)…`);
      await sync.flushQueue();
      render();
    } else toast(sync.apiMode ? 'All changes saved to cloud.' : 'Saved in local browser storage.');
  });
  document.getElementById('btn-fresh')?.addEventListener('click', startFreshData);
  document.querySelectorAll('[data-open-day]').forEach((el) => {
    el.addEventListener('click', () => openDayBackfillModal(el.dataset.openDay));
  });

  // Global instant hover tooltip is handled once via delegated listeners below.
  bindTodoListEvents();

  document.querySelectorAll('[data-tasks-mode]').forEach((b) => {
    b.onclick = () => { tasksMode = b.dataset.tasksMode; render(); };
  });
  document.querySelectorAll('[data-progress-mode]').forEach((b) => {
    b.onclick = () => { progressMode = b.dataset.progressMode; render(); };
  });

  if (activeTab === 'physique') {
    document.querySelectorAll('[data-body-mode]').forEach((b) => {
      b.onclick = () => { bodyMode = b.dataset.bodyMode; render(); };
    });
    if (bodyMode === 'nutrition') {
      bindNutritionEvents();
      return;
    }
    document.querySelectorAll('[data-anat-layer]').forEach((b) => {
      b.onclick = () => { anatomyLayer = b.dataset.anatLayer; render(); };
    });
    document.querySelectorAll('[data-anat-view]').forEach((b) => {
      b.onclick = () => { anatomyView = b.dataset.anatView; render(); };
    });
    document.getElementById('form-add-workout')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const doc = {
        id: uid('wo'),
        date: isoDate(new Date()),
        split: String(fd.get('split') || 'full'),
        exercise: String(fd.get('exercise') || '').trim(),
        sets: Math.max(1, Number(fd.get('sets') || 3)),
        reps: Math.max(1, Number(fd.get('reps') || 8)),
        weightKg: Math.max(0, Number(fd.get('weightKg') || 0))
      };
      if (!doc.exercise) return;
      const prevPr = Math.max(0, ...(state.meta?.workouts || []).filter((w) => w.exercise.toLowerCase() === doc.exercise.toLowerCase()).map((w) => Number(w.weightKg || 0)));
      state.meta.workouts = [doc, ...(state.meta?.workouts || [])].slice(0, 200);
      // Auto-tick Gym habit when logging a lift!
      const gymH = state.habits.find((h) => /gym|workout|train/i.test(h.name));
      if (gymH && !isHabitDone(gymH, doc.date)) {
        gymH.logs = gymH.logs || {};
        gymH.logs[doc.date] = Number(gymH.target || 1);
        await sync.send('PATCH', `/api/habits/${gymH.id}`, { logs: gymH.logs }, state);
      }
      render();
      await sync.send('PATCH', '/api/meta', { workouts: state.meta.workouts }, state);
      toast(doc.weightKg > prevPr && prevPr > 0 ? `NEW PR! ${doc.exercise} ${doc.weightKg}kg` : `Logged ${doc.exercise}`, { tone: 'ok' });
    });
    document.querySelectorAll('[data-quick-muscle]').forEach((b) => {
      b.onclick = async () => {
        const m = b.dataset.quickMuscle;
        const map = { chest: ['push', 'Chest Session'], back: ['pull', 'Back Session'], shoulders: ['push', 'Shoulders Session'], arms: ['pull', 'Arms Session'], core: ['core', 'Core Session'], legs: ['legs', 'Legs Session'] };
        const [split, exercise] = map[m] || ['full', 'Workout'];
        const todayKey = isoDate(new Date());
        const doc = { id: uid('wo'), date: todayKey, split, exercise, sets: 3, reps: 10, weightKg: 40 };
        state.meta.workouts = [doc, ...(state.meta?.workouts || [])].slice(0, 200);
        const gymH = state.habits.find((h) => /gym|workout|train/i.test(h.name));
        if (gymH && !isHabitDone(gymH, todayKey)) {
          gymH.logs = gymH.logs || {};
          gymH.logs[todayKey] = Number(gymH.target || 1);
          await sync.send('PATCH', `/api/habits/${gymH.id}`, { logs: gymH.logs }, state);
        }
        caveAudio.confirm();
        render();
        await sync.send('PATCH', '/api/meta', { workouts: state.meta.workouts }, state);
        toast(`+1 ${m[0].toUpperCase() + m.slice(1)} logged — strength boosted!`, { tone: 'ok' });
      };
    });
    document.querySelectorAll('[data-del-workout]').forEach((b) => {
      b.onclick = async () => {
        state.meta.workouts = (state.meta?.workouts || []).filter((x) => x.id !== b.dataset.delWorkout);
        render();
        await sync.send('PATCH', '/api/meta', { workouts: state.meta.workouts }, state);
      };
    });
    bindPhysiqueDossierEvents();
  }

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
    document.querySelectorAll('[data-habit-card]').forEach((card) => {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const isShown = (() => { try { return localStorage.getItem('batcomputer_habit_dots_open') === '1'; } catch { return false; } })();
        openContextMenu(e.clientX, e.clientY, [
          {
            label: isShown ? 'Hide 14-day dots' : 'Show 14-day dots',
            active: isShown,
            action: () => {
              const next = !isShown;
              try { localStorage.setItem('batcomputer_habit_dots_open', next ? '1' : '0'); } catch (_) {}
              document.querySelectorAll('.habit-dots-row').forEach((r) => r.classList.toggle('hidden', !next));
            }
          },
          { sep: true },
          { label: 'Edit / Backfill Today', action: () => openDayBackfillModal(isoDate(new Date())) },
          { label: 'Open Weekly Habit Grid', action: () => { activeTab = 'progress'; progressMode = 'habits'; render(); } }
        ]);
      });
    });

    document.getElementById('holo-card')?.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY, [
        { label: 'Mode: Emblem', active: holo.mode === 'emblem', action: () => { holo.mode = 'emblem'; render(); } },
        { label: 'Mode: Gotham', active: holo.mode === 'city', action: () => { holo.mode = 'city'; render(); } },
        { label: 'Mode: Stats', active: holo.mode === 'data', action: () => { holo.mode = 'data'; render(); } },
        { sep: true },
        { label: 'Reset 3D View', action: () => holo.reset() },
        { label: holoFullscreen ? 'Exit Fullscreen' : 'Maximize Fullscreen', action: () => { holoFullscreen = !holoFullscreen; render(); } }
      ]);
    });
    document.getElementById('consistency-card')?.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY, [
        { label: 'Export JSON Backup', action: () => exportBackup() },
        { label: 'Import JSON Backup', action: () => document.getElementById('import-input')?.click() },
        { sep: true },
        { label: 'Full 365-Day Year', action: () => { activeTab = 'progress'; progressMode = 'year'; render(); } },
        { sep: true },
        { label: 'Start Fresh (Reset)', danger: true, action: () => startFreshData() }
      ]);
    });
    document.getElementById('holo-full-exit')?.addEventListener('click', () => { holoFullscreen = false; render(); });
    document.getElementById('btn-goto-deen')?.addEventListener('click', () => { activeTab = 'progress'; progressMode = 'deen'; render(); });
    document.getElementById('btn-goto-protocols')?.addEventListener('click', () => { activeTab = 'progress'; progressMode = 'protocols'; render(); });
    document.getElementById('btn-speak-brief')?.addEventListener('click', triggerSpeakBriefing);
    document.getElementById('btn-voice-mic')?.addEventListener('click', () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { toast('Voice recognition not supported in this browser', { tone: 'urgent' }); return; }
      const btn = document.getElementById('btn-voice-mic');
      if (speechRec) { speechRec.stop(); speechRec = null; btn?.classList.remove('listening'); return; }
      speechRec = new SR();
      speechRec.lang = 'en-US'; speechRec.interimResults = true; speechRec.continuous = false;
      btn?.classList.add('listening');
      speechRec.onresult = (e) => {
        const transcript = Array.from(e.results).map((r) => r[0].transcript).join(' ');
        const inp = document.getElementById('clear-head-input');
        if (inp) { inp.value = transcript; inp.dispatchEvent(new Event('input')); }
      };
      speechRec.onend = () => { speechRec = null; btn?.classList.remove('listening'); };
      speechRec.onerror = () => { speechRec = null; btn?.classList.remove('listening'); toast('Mic access blocked or unavailable', { tone: 'urgent' }); };
      speechRec.start();
    });
    document.getElementById('btn-briefing')?.addEventListener('click', () => {
      const todayKey = isoDate(new Date());
      const tmrKey = isoDate(addDays(new Date(), 1));
      if (new Date().getHours() >= 19) openEveningDebrief({ state, todayKey, tmrKey, esc, openModal, sync, render, toast });
      else openMorningBriefing({ state, todayKey, esc, openModal, sync, render, toast });
    });
    document.getElementById('btn-triage-overdue')?.addEventListener('click', () => {
      const todayKey = isoDate(new Date());
      openOverdueTriage({ state, todayKey, tmrKey: isoDate(addDays(new Date(), 1)), nextWeekKey: isoDate(addDays(new Date(), 7)), esc, openModal, sync, render, toast });
    });
    document.getElementById('btn-alerts')?.addEventListener('click', toggleReminders);
    document.getElementById('btn-audit')?.addEventListener('click', openNightlyAuditModal);
    document.getElementById('btn-pact')?.addEventListener('click', openPactModal);
    document.getElementById('btn-login-log')?.addEventListener('click', openLoginLogModal);
    document.querySelectorAll('[data-open-login-log]').forEach((b) => { b.onclick = openLoginLogModal; });
    document.getElementById('btn-floor-mode')?.addEventListener('click', toggleFloorMode);
    document.querySelectorAll('[data-floor-habit]').forEach((b) => { b.onclick = () => applyHabitFloor(b.dataset.floorHabit); });
    document.getElementById('form-clear-head')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = document.getElementById('clear-head-input');
      const val = inp?.value.trim();
      if (!val) return;
      inp.value = '';
      await sortBrainDump(val);
    });
    document.getElementById('clear-head-input')?.addEventListener('input', (e) => {
      const row = document.getElementById('sort-preview-row');
      if (!row) return;
      const val = e.target.value.trim();
      if (!val) { row.innerHTML = ''; row.classList.add('hidden'); return; }
      const preview = parseBrainDump(val, { now: new Date(), goals: state.goals });
      if (!preview.length) { row.innerHTML = ''; row.classList.add('hidden'); return; }
      row.innerHTML = preview.slice(0, 6).map((it) => `<span class="sort-chip kind-${it.kind}">${esc(it.badge)}</span>`).join('');
      row.classList.remove('hidden');
    });
    document.getElementById('btn-dismiss-sort')?.addEventListener('click', () => { lastSortSummary = ''; render(); });
    document.querySelectorAll('[data-goto-year]').forEach((b) => { b.onclick = () => { activeTab = 'progress'; progressMode = 'year'; render(); }; });
    document.querySelectorAll('[data-mood]').forEach((b) => {
      b.onclick = async () => {
        const todayKey = isoDate(new Date());
        const mLog = { ...(state.meta?.moodLog || {}) };
        mLog[todayKey] = b.dataset.mood;
        state.meta = { ...(state.meta || {}), moodLog: mLog };
        caveAudio.tick();
        render();
        await sync.send('PATCH', '/api/meta', { moodLog: mLog }, state);
      };
    });
    let oneLineT = null;
    document.getElementById('one-line-input')?.addEventListener('input', (e) => {
      const todayKey = isoDate(new Date());
      const jMap = { ...(state.meta?.dailyJournal || {}) };
      const txt = e.target.value;
      if (txt.trim()) jMap[todayKey] = txt.trim(); else delete jMap[todayKey];
      state.meta = { ...(state.meta || {}), dailyJournal: jMap };
      const stEl = document.getElementById('one-line-status');
      if (stEl) stEl.textContent = 'Saving…';
      clearTimeout(oneLineT);
      oneLineT = setTimeout(async () => {
        await sync.send('PATCH', '/api/meta', { dailyJournal: jMap }, state);
        const stEl2 = document.getElementById('one-line-status');
        if (stEl2) stEl2.textContent = 'Saved ✓';
      }, 650);
    });
    document.getElementById('btn-add-reflex')?.addEventListener('click', () => {
      openModal({
        title: 'New If → Then Reflex',
        submitLabel: 'Add Rule',
        bodyHtml: `
          <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">IF (trigger / obstacle)
            <input name="trigger" required placeholder="e.g. I feel too tired for the gym at 6pm" class="field w-full px-3 py-2 text-sm mt-1" />
          </label>
          <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">THEN (automatic response)
            <input name="response" required placeholder="e.g. Change clothes and do 10 minutes of push-ups & mobility." class="field w-full px-3 py-2 text-sm mt-1" />
          </label>
        `,
        onSubmit: async (fd) => {
          const list = [...(state.meta?.contingencies || [])];
          list.push({ id: uid('if'), trigger: String(fd.get('trigger') || '').trim(), response: String(fd.get('response') || '').trim() });
          state.meta = { ...(state.meta || {}), contingencies: list };
          render();
          await sync.send('PATCH', '/api/meta', { contingencies: list }, state);
          toast('Reflex rule saved', { tone: 'ok' });
        }
      });
    });
    document.querySelectorAll('[data-del-reflex]').forEach((b) => {
      b.onclick = async () => {
        const prev = [...(state.meta?.contingencies || [])];
        const removed = prev.find((x) => x.id === b.dataset.delReflex);
        const list = prev.filter((x) => x.id !== b.dataset.delReflex);
        state.meta = { ...(state.meta || {}), contingencies: list };
        pushUndo(`remove "${removed?.trigger || 'rule'}"`, async () => {
          state.meta.contingencies = prev;
          await sync.send('PATCH', '/api/meta', { contingencies: prev }, state);
        });
        render();
        await sync.send('PATCH', '/api/meta', { contingencies: list }, state);
        toast('Reflex rule removed', { undoable: true });
      };
    });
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

  if (activeTab === 'tasks' && tasksMode === 'tasks') {
    document.getElementById('btn-new-todo')?.addEventListener('click', () => openTodoModal());
    document.querySelectorAll('[data-todo-view]').forEach((b) => { b.onclick = () => { todoView = b.dataset.todoView; render(); }; });
    document.querySelectorAll('[data-todo-filter]').forEach((b) => { b.onclick = () => { todoFilter = b.dataset.todoFilter; render(); }; });
    attachHoldConfirm(document.getElementById('btn-clear-done'), {
      durationMs: 800,
      tone: 'amber',
      holdLabel: 'Hold to clear…',
      onCompleteAudio: () => caveAudio.confirm(),
      onConfirm: async () => {
        const done = state.todos.filter((t) => t.completed);
        if (!done.length) return;
        const todayKey = isoDate(new Date());
        const newlyArchived = done.map((t) => ({ id: t.id, title: t.title, category: t.category || 'Life', priority: t.priority || 'standard', completedAt: todayKey, focusMins: Number(t.focusMins || 0), goalId: t.goalId || '' }));
        const prevArchive = [...(state.meta?.archivedTodos || [])];
        state.meta = { ...(state.meta || {}), archivedTodos: [...newlyArchived, ...prevArchive].slice(0, 500) };
        state.todos = state.todos.filter((t) => !t.completed);
        pushUndo(`archive ${done.length} tasks`, async () => {
          state.todos.push(...done);
          state.meta.archivedTodos = prevArchive;
          await Promise.all(done.map((t) => sync.send('POST', '/api/todos', t, state)));
          await sync.send('PATCH', '/api/meta', { archivedTodos: prevArchive }, state);
        });
        render();
        await Promise.all(done.map((t) => sync.send('DELETE', `/api/todos/${t.id}`, undefined, state)));
        await sync.send('PATCH', '/api/meta', { archivedTodos: state.meta.archivedTodos }, state);
        toast(`Archived ${done.length} task(s) to Victory Archive`, { tone: 'ok', undoable: true });
      }
    });
    document.getElementById('quick-todo')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('qt-title').value.trim(); if (!title) return;
      const doc = { id: uid('todo'), title, category: document.getElementById('qt-cat').value, priority: document.getElementById('qt-pri').value, recurrence: document.getElementById('qt-rec').value, dueDate: isoDate(new Date()), dueTime: '', completed: false, status: 'todo', focusMins: 0, notes: '', createdAt: isoDate(new Date()) };
      state.todos.unshift(doc); render();
      document.getElementById('qt-title')?.focus();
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

  if (activeTab === 'tasks' && tasksMode === 'archive') {
    document.querySelectorAll('[data-restore-archive]').forEach((b) => {
      b.onclick = async () => {
        const arc = (state.meta?.archivedTodos || []).find((x) => x.id === b.dataset.restoreArchive);
        if (!arc) return;
        state.meta.archivedTodos = state.meta.archivedTodos.filter((x) => x.id !== arc.id);
        const doc = { id: uid('todo'), title: arc.title, category: arc.category || 'Life', priority: arc.priority || 'standard', status: 'todo', recurrence: 'none', dueDate: isoDate(new Date()), dueTime: '', completed: false, focusMins: Number(arc.focusMins || 0), estMins: 0, goalId: arc.goalId || '', subtasks: [], notes: 'Restored from Archive', createdAt: isoDate(new Date()) };
        state.todos.unshift(doc);
        render();
        await sync.send('POST', '/api/todos', doc, state);
        await sync.send('PATCH', '/api/meta', { archivedTodos: state.meta.archivedTodos }, state);
        toast('Restored to active tasks', { tone: 'ok' });
      };
    });
  }

  if (activeTab === 'tasks' && tasksMode === 'schedule') {
    document.querySelectorAll('[data-sched-view]').forEach((b) => { b.onclick = () => { scheduleView = b.dataset.schedView; render(); }; });
    document.getElementById('sched-prev')?.addEventListener('click', () => {
      scheduleDate = isoDate(addDays(parseIso(scheduleDate), scheduleView === 'week' ? -7 : -1));
      render();
    });
    document.getElementById('sched-next')?.addEventListener('click', () => {
      scheduleDate = isoDate(addDays(parseIso(scheduleDate), scheduleView === 'week' ? 7 : 1));
      render();
    });
    document.getElementById('sched-today')?.addEventListener('click', () => { scheduleDate = isoDate(new Date()); render(); });
    document.getElementById('sched-add-btn')?.addEventListener('click', () => openTimeBlockModal(scheduleDate, 540));
    document.getElementById('sched-autoplan-btn')?.addEventListener('click', async () => {
      const existing = getBlocksForDate(scheduleDate);
      const added = autoPlanDay({ dateKey: scheduleDate, tasks: state.todos, existingBlocks: existing });
      if (!added.length) { toast('No open slots or unscheduled tasks left'); return; }
      setBlocksForDate(scheduleDate, [...existing, ...added]);
      caveAudio.confirm();
      render();
      await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
      toast(`Auto-planned ${added.length} task(s) on ${scheduleDate}`, { tone: 'ok' });
    });
    document.getElementById('sched-ics-out-btn')?.addEventListener('click', () => {
      const ics = exportBlocksToIcs(state.meta?.timeBlocks || {});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
      a.download = `batcomputer-2027-schedule.ics`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('Exported .ics calendar', { tone: 'ok' });
    });
    document.getElementById('sched-ics-in-btn')?.addEventListener('click', () => document.getElementById('ics-file-in')?.click());
    document.getElementById('ics-file-in')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      const text = await file.text();
      const events = parseIcsEvents(text);
      if (!events.length) { toast('No timed events found in .ics', { tone: 'urgent' }); return; }
      for (const ev of events.slice(0, 60)) {
        const list = getBlocksForDate(ev.date);
        list.push({ id: uid('blk'), title: ev.title, startMin: ev.startMin, durationMins: ev.durationMins, category: ev.category, todoId: '', habitId: '', done: false });
        setBlocksForDate(ev.date, list);
      }
      render();
      await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
      toast(`Imported ${events.length} event(s) from .ics`, { tone: 'ok' });
      e.target.value = '';
    });
    document.querySelectorAll('[data-sched-day]').forEach((b) => { b.onclick = () => { scheduleDate = b.dataset.schedDay; render(); }; });

    document.querySelectorAll('[data-slot-date]').forEach((slot) => {
      slot.onclick = () => openTimeBlockModal(slot.dataset.slotDate, Number(slot.dataset.slotMin));
      slot.ondragover = (e) => { e.preventDefault(); slot.classList.add('drag-over'); };
      slot.ondragleave = () => slot.classList.remove('drag-over');
      slot.ondrop = async (e) => {
        e.preventDefault(); slot.classList.remove('drag-over');
        const targetDate = slot.dataset.slotDate;
        const targetMin = Number(slot.dataset.slotMin);
        if (dragBlockInfo) {
          const fromList = getBlocksForDate(dragBlockInfo.date);
          const blk = fromList.find((x) => x.id === dragBlockInfo.id);
          if (blk) {
            setBlocksForDate(dragBlockInfo.date, fromList.filter((x) => x.id !== blk.id));
            blk.startMin = targetMin;
            setBlocksForDate(targetDate, [...getBlocksForDate(targetDate), blk]);
            dragBlockInfo = null;
            render();
            await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
            toast(`Moved to ${targetDate} ${fmtMin(targetMin)}`);
          }
        } else if (dragSchedTodoId) {
          const t = state.todos.find((x) => x.id === dragSchedTodoId);
          if (t) {
            const blk = { id: uid('blk'), title: t.title, startMin: targetMin, durationMins: Math.max(15, Math.min(240, Number(t.estMins || 60))), category: inferSchedCat(`${t.category} ${t.title}`), todoId: t.id, done: false };
            setBlocksForDate(targetDate, [...getBlocksForDate(targetDate), blk]);
            dragSchedTodoId = null;
            render();
            await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
            toast(`Scheduled "${t.title}" at ${fmtMin(targetMin)}`, { tone: 'ok' });
          }
        }
      };
    });

    document.querySelectorAll('[data-drag-blk]').forEach((el) => {
      el.ondragstart = (e) => {
        e.stopPropagation();
        dragBlockInfo = { id: el.dataset.dragBlk, date: el.dataset.dragBlkDate };
        dragSchedTodoId = null;
        el.classList.add('dragging');
      };
      el.ondragend = () => { el.classList.remove('dragging'); dragBlockInfo = null; document.querySelectorAll('.sched-slot').forEach((s) => s.classList.remove('drag-over')); };
    });

    document.querySelectorAll('[data-edit-blk]').forEach((el) => {
      el.onclick = (e) => {
        if (e.target.closest('[data-toggle-blk]')) return;
        const dk = el.dataset.editBlkDate;
        const blk = getBlocksForDate(dk).find((x) => x.id === el.dataset.editBlk);
        if (blk) openTimeBlockModal(dk, blk.startMin, blk);
      };
    });

    document.querySelectorAll('[data-toggle-blk]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const dk = btn.dataset.blkDate;
        const list = [...getBlocksForDate(dk)];
        const blk = list.find((x) => x.id === btn.dataset.toggleBlk);
        if (!blk) return;
        blk.done = !blk.done;
        setBlocksForDate(dk, list);
        // Cross-module auto-link (#3): completing a Health/Gym block logs the Gym habit!
        if (blk.done && /health|gym|workout|run/i.test(`${blk.category} ${blk.title}`)) {
          const gymH = state.habits.find((h) => /gym|workout|train/i.test(h.name));
          if (gymH && !isHabitDone(gymH, dk)) {
            gymH.logs = gymH.logs || {};
            gymH.logs[dk] = Number(gymH.target || 1);
            await sync.send('PATCH', `/api/habits/${gymH.id}`, { logs: gymH.logs }, state);
            toast(`Auto-logged ${gymH.name} for ${dk}`, { tone: 'ok' });
          }
        }
        render();
        await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
      };
    });

    // Apply schedule template (#9)
    document.querySelectorAll('[data-apply-tpl]').forEach((btn) => {
      btn.onclick = async () => {
        const listTpls = state.meta?.scheduleTemplates?.length ? state.meta.scheduleTemplates : DEFAULT_SCHED_TEMPLATES;
        const tpl = listTpls.find((x) => x.id === btn.dataset.applyTpl);
        if (!tpl) return;
        const existing = getBlocksForDate(scheduleDate);
        const added = tpl.blocks.map((b) => ({ id: uid('blk'), title: b.title, startMin: b.startMin, durationMins: b.durationMins, category: b.category, todoId: '', habitId: '', done: false }));
        setBlocksForDate(scheduleDate, [...existing, ...added]);
        caveAudio.confirm();
        render();
        await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
        toast(`Applied "${tpl.name}" (+${added.length} blocks)`, { tone: 'ok' });
      };
    });

    // Drag bottom edge to resize schedule block in 15m increments (#10)
    document.querySelectorAll('[data-resize-blk]').forEach((handle) => {
      handle.onmousedown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const dk = handle.dataset.resizeBlkDate;
        const blkId = handle.dataset.resizeBlk;
        const blk = getBlocksForDate(dk).find((x) => x.id === blkId);
        if (!blk) return;
        const startY = e.clientY;
        const startDur = Number(blk.durationMins || 60);
        const el = handle.closest('.sched-block');
        const onMove = (me) => {
          const deltaPx = me.clientY - startY;
          const deltaMin = Math.round((deltaPx / 48) * 60 / 15) * 15;
          const nextDur = Math.max(15, Math.min(480, startDur + deltaMin));
          blk.durationMins = nextDur;
          if (el) el.style.height = `${Math.max(26, (nextDur / 60) * 48 - 2)}px`;
        };
        const onUp = async () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          render();
          await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
          toast(`Resized to ${blk.durationMins}m`);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      };
    });

    document.querySelectorAll('[data-drag-sched-todo]').forEach((el) => {
      el.ondragstart = () => { dragSchedTodoId = el.dataset.dragSchedTodo; dragBlockInfo = null; el.classList.add('dragging'); };
      el.ondragend = () => { el.classList.remove('dragging'); dragSchedTodoId = null; };
    });

    document.querySelectorAll('[data-slot-todo]').forEach((btn) => {
      btn.onclick = async () => {
        const t = state.todos.find((x) => x.id === btn.dataset.slotTodo); if (!t) return;
        const used = new Set(getBlocksForDate(scheduleDate).map((b) => Math.floor(b.startMin / 60)));
        const nowH = Math.max(6, Math.min(22, new Date().getHours() + 1));
        let chosen = nowH;
        for (let h = nowH; h <= 22; h++) { if (!used.has(h)) { chosen = h; break; } }
        const blk = { id: uid('blk'), title: t.title, startMin: chosen * 60, durationMins: Math.max(15, Math.min(240, Number(t.estMins || 60))), category: inferSchedCat(`${t.category} ${t.title}`), todoId: t.id, done: false };
        setBlocksForDate(scheduleDate, [...getBlocksForDate(scheduleDate), blk]);
        render();
        await sync.send('PATCH', '/api/meta', { timeBlocks: state.meta.timeBlocks }, state);
        toast(`Slotted "${t.title}" at ${fmtMin(chosen * 60)}`, { tone: 'ok' });
      };
    });
  }

  if (activeTab === 'tasks' && tasksMode === 'calendar') {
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

  if (activeTab === 'progress' && progressMode === 'habits') {
    document.getElementById('hab-prev')?.addEventListener('click', () => { habitWeekOffset -= 1; render(); });
    document.getElementById('hab-next')?.addEventListener('click', () => { habitWeekOffset += 1; render(); });
    document.getElementById('hab-today')?.addEventListener('click', () => { habitWeekOffset = 0; render(); });
    document.getElementById('btn-new-habit')?.addEventListener('click', () => openHabitModal());
    document.getElementById('btn-add-stack')?.addEventListener('click', () => {
      openModal({
        title: 'New Habit Stack (Domino Chain)',
        maxWidth: 'max-w-sm',
        bodyHtml: `
          <label class="block text-xs text-[var(--text-muted)]">Stack Name<input name="name" required placeholder="e.g. Morning Ignition" class="field w-full px-3 py-2 text-sm mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Steps (comma or arrow separated)<input name="steps" required placeholder="Coffee, 500ml Water, 10m Read, Focus" class="field w-full px-3 py-2 text-xs mt-1" /></label>
        `,
        onSubmit: async (fd) => {
          const name = String(fd.get('name') || '').trim();
          const steps = String(fd.get('steps') || '').split(/[,→>]+/).map((s) => s.trim()).filter(Boolean).slice(0, 10).map((label) => ({ id: uid('ss'), label, doneDate: '' }));
          if (!name || !steps.length) return false;
          state.meta.habitStacks = [...(state.meta?.habitStacks || []), { id: uid('stk'), name, steps }];
          render();
          await sync.send('PATCH', '/api/meta', { habitStacks: state.meta.habitStacks }, state);
          toast('Habit stack created', { tone: 'ok' });
        }
      });
    });
    document.querySelectorAll('[data-toggle-stack-step]').forEach((b) => {
      b.onclick = async () => {
        const stk = (state.meta?.habitStacks || []).find((x) => x.id === b.dataset.toggleStackStep);
        const st = (stk?.steps || []).find((x) => x.id === b.dataset.stepId);
        if (!st) return;
        const tk = isoDate(new Date());
        st.doneDate = st.doneDate === tk ? '' : tk;
        caveAudio.tick();
        render();
        await sync.send('PATCH', '/api/meta', { habitStacks: state.meta.habitStacks }, state);
      };
    });
    document.querySelectorAll('[data-seed-stack]').forEach((b) => {
      b.onclick = async () => {
        const isMorning = b.dataset.seedStack === 'morning';
        const stk = {
          id: uid('stk'),
          name: isMorning ? 'Morning Ignition' : 'Evening Shutdown',
          steps: (isMorning ? ['500ml Water', 'Fajr / Quiet 5m', '10m Read', 'Deep Work'] : ['Clear Desk', 'Write 1-Line Log', 'Plan Top 3', 'Phone Away']).map((label) => ({ id: uid('ss'), label, doneDate: '' }))
        };
        state.meta.habitStacks = [...(state.meta?.habitStacks || []), stk];
        render();
        await sync.send('PATCH', '/api/meta', { habitStacks: state.meta.habitStacks }, state);
        toast(`Added "${stk.name}" stack`, { tone: 'ok' });
      };
    });
    document.querySelectorAll('[data-del-stack]').forEach((b) => {
      b.onclick = async () => {
        state.meta.habitStacks = (state.meta?.habitStacks || []).filter((x) => x.id !== b.dataset.delStack);
        render();
        await sync.send('PATCH', '/api/meta', { habitStacks: state.meta.habitStacks }, state);
      };
    });
    document.getElementById('btn-freeze-today')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const todayKey = isoDate(new Date());
      const cur = new Set(state.meta?.freezeDates || []);
      const wasFrozen = cur.has(todayKey);
      const nextFrozen = !wasFrozen;
      if (wasFrozen) cur.delete(todayKey); else cur.add(todayKey);
      state.meta = { ...(state.meta || {}), freezeDates: [...cur].sort() };
      // Update switch in place so the page doesn't flash and the squash animation plays uninterrupted
      btn.classList.toggle('on', nextFrozen);
      btn.setAttribute('aria-checked', nextFrozen ? 'true' : 'false');
      const lbl = btn.querySelector('.squash-switch-label');
      if (lbl) lbl.textContent = nextFrozen ? 'Frozen' : 'Freeze';
      caveAudio.tick();
      triggerSquash(btn, nextFrozen ? 'on' : 'off');
      await sync.send('PATCH', '/api/meta', { freezeDates: state.meta.freezeDates }, state);
      toast(wasFrozen ? 'Day unfrozen' : 'Streak frozen for today (vacation/recovery)', { tone: 'ok' });
    });
    document.querySelectorAll('[data-move-habit]').forEach((b) => {
      b.onclick = async () => {
        const idx = state.habits.findIndex((x) => x.id === b.dataset.moveHabit);
        const target = idx + Number(b.dataset.dir);
        if (idx < 0 || target < 0 || target >= state.habits.length) return;
        const [item] = state.habits.splice(idx, 1);
        state.habits.splice(target, 0, item);
        state.habits.forEach((h, i) => { h.order = i; });
        render();
        await Promise.all(state.habits.map((h) => sync.send('PATCH', `/api/habits/${h.id}`, { order: h.order }, state)));
      };
    });
    document.querySelectorAll('[data-pause-habit]').forEach((b) => {
      b.onclick = async () => {
        const h = state.habits.find((x) => x.id === b.dataset.pauseHabit); if (!h) return;
        h.paused = !h.paused;
        render();
        await sync.send('PATCH', `/api/habits/${h.id}`, { paused: h.paused }, state);
        toast(h.paused ? `${h.name} paused` : `${h.name} resumed`);
      };
    });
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
        const ok = await confirmDialog(`Delete "${h.name}"?`, 'This will remove the habit and its logged history (you can undo right after).', 'Delete Habit');
        if (!ok) return;
        const idx = state.habits.indexOf(h);
        state.habits = state.habits.filter((x) => x.id !== h.id);
        pushUndo(`delete "${h.name}"`, async () => { state.habits.splice(idx, 0, h); await sync.send('POST', '/api/habits', h, state); });
        render(); await sync.send('DELETE', `/api/habits/${h.id}`, undefined, state);
        toast('Habit removed', { undoable: true });
      };
    });
  }

  if (activeTab === 'progress' && progressMode === 'goals') {
    document.querySelectorAll('[data-goals-view]').forEach((b) => { b.onclick = () => { goalsView = b.dataset.goalsView; render(); }; });
    document.querySelectorAll('[data-goals-horizon]').forEach((b) => { b.onclick = () => { goalsHorizon = b.dataset.goalsHorizon; render(); }; });
    document.querySelectorAll('[data-toggle-ms]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.toggleMs);
        const m = (g?.milestones || []).find((x) => x.id === b.dataset.msId); if (!m) return;
        m.done = !m.done;
        if (g.kind === 'standard') { g.current = g.milestones.filter((x) => x.done).length; g.target = Math.max(1, g.milestones.length); }
        render(); await sync.send('PATCH', `/api/goals/${g.id}`, { milestones: g.milestones, current: g.current, target: g.target }, state);
      };
    });
    document.getElementById('btn-new-goal')?.addEventListener('click', () => openGoalModal());
    document.querySelectorAll('[data-edit-goal]').forEach((b) => { b.onclick = () => { const g = state.goals.find((x) => x.id === b.dataset.editGoal); if (g) openGoalModal(g); }; });
    document.querySelectorAll('[data-del-goal]').forEach((b) => {
      b.onclick = async () => {
        const g = state.goals.find((x) => x.id === b.dataset.delGoal); if (!g) return;
        const ok = await confirmDialog(`Delete "${g.title}"?`, 'All run logs, books, and milestones under this goal will be removed (undo available briefly).', 'Delete Goal');
        if (!ok) return;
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

  if (activeTab === 'progress' && progressMode === 'review') {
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
      let noteSaveT = null;
      document.getElementById('rev-notes')?.addEventListener('input', (e) => {
        active.notes = e.target.value;
        clearTimeout(noteSaveT);
        noteSaveT = setTimeout(async () => {
          await sync.send('PATCH', `/api/reviews/${active.id}`, { notes: active.notes }, state);
          const btn = document.getElementById('btn-save-notes');
          if (btn) btn.textContent = 'Saved ✓';
        }, 700);
      });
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

  if (activeTab === 'progress' && progressMode === 'notes') {
    document.getElementById('btn-new-note')?.addEventListener('click', async () => {
      const n = { id: uid('note'), title: 'New note', body: '', tag: noteFilterTag === 'All' ? 'Idea' : noteFilterTag, pinned: false, updatedAt: new Date().toISOString() };
      state.meta.quickNotes = [n, ...(state.meta?.quickNotes || [])];
      selectedNoteId = n.id;
      render();
      document.getElementById('note-title-in')?.select();
      await sync.send('PATCH', '/api/meta', { quickNotes: state.meta.quickNotes }, state);
    });
    document.querySelectorAll('[data-note-tag]').forEach((b) => { b.onclick = () => { noteFilterTag = b.dataset.noteTag; render(); }; });
    document.querySelectorAll('[data-sel-note]').forEach((b) => { b.onclick = () => { selectedNoteId = b.dataset.selNote; render(); }; });
    const ns = document.getElementById('note-search');
    if (ns) ns.oninput = (e) => { noteSearch = e.target.value; render(); const n2 = document.getElementById('note-search'); if (n2) { n2.focus(); n2.setSelectionRange(noteSearch.length, noteSearch.length); } };

    const activeNote = (state.meta?.quickNotes || []).find((n) => n.id === selectedNoteId);
    if (activeNote) {
      let saveT = null;
      const scheduleNoteSave = () => {
        activeNote.updatedAt = new Date().toISOString();
        const st = document.getElementById('note-save-status');
        if (st) st.textContent = 'Saving…';
        clearTimeout(saveT);
        saveT = setTimeout(async () => {
          await sync.send('PATCH', '/api/meta', { quickNotes: state.meta.quickNotes }, state);
          const st2 = document.getElementById('note-save-status');
          if (st2) st2.textContent = 'Saved ✓';
        }, 650);
      };
      document.getElementById('note-title-in')?.addEventListener('input', (e) => { activeNote.title = e.target.value; scheduleNoteSave(); });
      document.getElementById('note-body-in')?.addEventListener('input', (e) => { activeNote.body = e.target.value; scheduleNoteSave(); });
      document.getElementById('note-tag-in')?.addEventListener('change', async (e) => {
        activeNote.tag = e.target.value;
        activeNote.updatedAt = new Date().toISOString();
        render();
        await sync.send('PATCH', '/api/meta', { quickNotes: state.meta.quickNotes }, state);
      });
      document.getElementById('note-pin-btn')?.addEventListener('click', async () => {
        activeNote.pinned = !activeNote.pinned;
        activeNote.updatedAt = new Date().toISOString();
        render();
        await sync.send('PATCH', '/api/meta', { quickNotes: state.meta.quickNotes }, state);
      });
      document.getElementById('note-del-btn')?.addEventListener('click', async () => {
        const ok = await confirmDialog('Delete note?', `Remove "${activeNote.title || 'Untitled'}" permanently?`, 'Delete Note');
        if (!ok) return;
        state.meta.quickNotes = (state.meta.quickNotes || []).filter((x) => x.id !== activeNote.id);
        selectedNoteId = state.meta.quickNotes[0]?.id || null;
        render();
        await sync.send('PATCH', '/api/meta', { quickNotes: state.meta.quickNotes }, state);
        toast('Note deleted');
      });
    }
  }

  if (activeTab === 'progress' && progressMode === 'insights') {
    document.getElementById('btn-print-plan')?.addEventListener('click', () => window.print());
    document.querySelectorAll('[data-floor-habit]').forEach((b) => { b.onclick = () => applyHabitFloor(b.dataset.floorHabit); });
    document.getElementById('btn-ai-key')?.addEventListener('click', () => {
      openModal({
        title: 'Gemini AI Coach Key (Local Only)',
        submitLabel: 'Save Key',
        maxWidth: 'max-w-sm',
        bodyHtml: `<p class="text-xs text-[var(--text-sec)]">Stored strictly in your browser’s localStorage — never sent to our server or committed to git. Leave blank to clear.</p><input name="key" type="password" value="${esc(getStoredAiKey())}" placeholder="AIza..." class="field w-full px-3 py-2 text-xs mono" />`,
        onSubmit: async (fd) => {
          setStoredAiKey(String(fd.get('key') || ''));
          render();
          toast(getStoredAiKey() ? 'Gemini key saved locally' : 'AI key cleared', { tone: 'ok' });
        }
      });
    });
    document.getElementById('btn-ai-coach')?.addEventListener('click', async () => {
      const key = getStoredAiKey();
      if (!key) { toast('Add your Gemini API key first (AI Key button)'); return; }
      aiDigestBusy = true; render();
      try {
        aiDigestText = await fetchAiCoachDigest(state, isHabitDone, key);
        toast('AI Debrief ready', { tone: 'ok' });
      } catch (err) {
        toast(`AI Coach error: ${err.message}`, { tone: 'urgent' });
      } finally {
        aiDigestBusy = false; render();
      }
    });
  }

  if (activeTab === 'progress' && progressMode === 'finance') {
    const ensureFin = () => {
      state.meta.finance = state.meta.finance || { currency: '$', monthlySavingsTarget: 1000, savingsCurrent: 0, noSpendDays: [], expenses: [] };
      return state.meta.finance;
    };
    document.getElementById('fin-nospend-btn')?.addEventListener('click', async () => {
      const f = ensureFin();
      const dk = isoDate(new Date());
      const set = new Set(f.noSpendDays || []);
      if (set.has(dk)) set.delete(dk); else set.add(dk);
      f.noSpendDays = [...set].sort();
      render();
      await sync.send('PATCH', '/api/meta', { finance: f }, state);
      toast(set.has(dk) ? 'No-Spend Day logged!' : 'No-Spend removed', { tone: 'ok' });
    });
    document.getElementById('fin-target-btn')?.addEventListener('click', () => {
      const f = ensureFin();
      openModal({
        title: 'Edit Savings Target',
        maxWidth: 'max-w-xs',
        bodyHtml: `
          <label class="block text-xs text-[var(--text-muted)]">Currency<input name="currency" value="${esc(f.currency || '$')}" maxlength="4" class="field w-full px-3 py-2 text-xs mono mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Monthly Target<input name="target" type="number" min="1" value="${esc(f.monthlySavingsTarget || 1000)}" class="field w-full px-3 py-2 text-xs mono mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Saved So Far<input name="current" type="number" min="0" value="${esc(f.savingsCurrent || 0)}" class="field w-full px-3 py-2 text-xs mono mt-1" /></label>
        `,
        onSubmit: async (fd) => {
          f.currency = String(fd.get('currency') || '$').trim() || '$';
          f.monthlySavingsTarget = Math.max(1, Number(fd.get('target') || 1000));
          f.savingsCurrent = Math.max(0, Number(fd.get('current') || 0));
          render();
          await sync.send('PATCH', '/api/meta', { finance: f }, state);
          toast('Savings target updated', { tone: 'ok' });
        }
      });
    });
    document.getElementById('fin-add-expense')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = ensureFin();
      const fd = new FormData(e.target);
      const label = String(fd.get('label') || '').trim();
      const amount = Number(fd.get('amount') || 0);
      if (!label || amount <= 0) return;
      f.expenses = [{ id: uid('exp'), date: isoDate(new Date()), label, amount, category: String(fd.get('category') || 'General'), impulse: fd.get('impulse') === 'on' }, ...(f.expenses || [])].slice(0, 300);
      render();
      await sync.send('PATCH', '/api/meta', { finance: f }, state);
      toast(`Logged ${f.currency}${amount.toFixed(2)}`);
    });
    document.querySelectorAll('[data-del-expense]').forEach((b) => {
      b.onclick = async () => {
        const f = ensureFin();
        f.expenses = (f.expenses || []).filter((x) => x.id !== b.dataset.delExpense);
        render();
        await sync.send('PATCH', '/api/meta', { finance: f }, state);
      };
    });
  }

  if (activeTab === 'progress' && progressMode === 'year') {
    document.querySelectorAll('[data-hm-year]').forEach((b) => { b.onclick = () => { heatmapYear = Number(b.dataset.hmYear); render(); }; });
  }

  if (activeTab === 'progress' && progressMode === 'vault') {
    document.getElementById('btn-wrapped')?.addEventListener('click', () => openWrappedModal({ state, disc: computeDiscipline(), esc }));
    document.getElementById('btn-casefile')?.addEventListener('click', () => openCaseFileModal({ state, disc: computeDiscipline(), esc }));
    document.getElementById('btn-backups-modal')?.addEventListener('click', openBackupsModal);
    document.getElementById('btn-quickadd-info')?.addEventListener('click', openQuickAddInfoModal);
    document.getElementById('btn-add-capsule')?.addEventListener('click', () => {
      openModal({
        title: 'Seal Future-Self Time Capsule',
        maxWidth: 'max-w-md',
        bodyHtml: `
          <label class="block text-xs text-[var(--text-muted)]">Title<input name="title" required placeholder="e.g. To me at end of 2027" class="field w-full px-3 py-2 text-sm mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Unlock Date<input name="unlockDate" type="date" required value="2027-12-31" class="field w-full px-3 py-2 text-xs mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Letter<textarea name="body" required rows="4" placeholder="Write honestly to your future self..." class="field w-full p-2.5 text-xs mt-1"></textarea></label>
        `,
        onSubmit: async (fd) => {
          const cap = { id: uid('cap'), title: String(fd.get('title') || '').trim(), unlockDate: String(fd.get('unlockDate') || '2027-12-31'), body: String(fd.get('body') || '').trim(), createdAt: isoDate(new Date()) };
          if (!cap.title || !cap.body) return false;
          state.meta.capsules = [cap, ...(state.meta?.capsules || [])];
          render();
          await sync.send('PATCH', '/api/meta', { capsules: state.meta.capsules }, state);
          toast(`Capsule sealed until ${cap.unlockDate}`, { tone: 'ok' });
        }
      });
    });
    document.querySelectorAll('[data-del-capsule]').forEach((b) => {
      b.onclick = async () => {
        state.meta.capsules = (state.meta?.capsules || []).filter((x) => x.id !== b.dataset.delCapsule);
        render();
        await sync.send('PATCH', '/api/meta', { capsules: state.meta.capsules }, state);
      };
    });
    document.getElementById('btn-add-decision')?.addEventListener('click', () => {
      openModal({
        title: 'Log Decision & Prediction',
        maxWidth: 'max-w-md',
        bodyHtml: `
          <label class="block text-xs text-[var(--text-muted)]">Decision<input name="decision" required placeholder="e.g. Launch MVP before polishing settings" class="field w-full px-3 py-2 text-sm mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Expected Outcome<input name="expected" placeholder="What do you predict happens?" class="field w-full px-3 py-2 text-xs mt-1" /></label>
          <div class="grid grid-cols-2 gap-3">
            <label class="block text-xs text-[var(--text-muted)]">Confidence %<input name="confidence" type="number" min="0" max="100" value="75" class="field w-full px-2.5 py-1.5 text-xs mono mt-1" /></label>
            <label class="block text-xs text-[var(--text-muted)]">Revisit Date<input name="revisitDate" type="date" value="${isoDate(addDays(new Date(), 90))}" class="field w-full px-2.5 py-1.5 text-xs mt-1" /></label>
          </div>
        `,
        onSubmit: async (fd) => {
          const dec = { id: uid('dec'), date: isoDate(new Date()), revisitDate: String(fd.get('revisitDate') || ''), decision: String(fd.get('decision') || '').trim(), expected: String(fd.get('expected') || '').trim(), confidence: Number(fd.get('confidence') || 75), outcome: 'pending' };
          if (!dec.decision) return false;
          state.meta.decisions = [dec, ...(state.meta?.decisions || [])];
          render();
          await sync.send('PATCH', '/api/meta', { decisions: state.meta.decisions }, state);
          toast('Decision logged', { tone: 'ok' });
        }
      });
    });
    document.querySelectorAll('[data-score-dec]').forEach((b) => {
      b.onclick = async () => {
        const d = (state.meta?.decisions || []).find((x) => x.id === b.dataset.scoreDec);
        if (!d) return;
        d.outcome = b.dataset.outcome;
        render();
        await sync.send('PATCH', '/api/meta', { decisions: state.meta.decisions }, state);
      };
    });
    document.querySelectorAll('[data-del-decision]').forEach((b) => {
      b.onclick = async () => {
        state.meta.decisions = (state.meta?.decisions || []).filter((x) => x.id !== b.dataset.delDecision);
        render();
        await sync.send('PATCH', '/api/meta', { decisions: state.meta.decisions }, state);
      };
    });
  }

  if (activeTab === 'progress' && progressMode === 'deen') {
    const todayKey = isoDate(new Date());
    const ensureDeen = () => {
      state.meta.deen = { ...defaultDeen(), ...(state.meta?.deen || {}) };
      return state.meta.deen;
    };
    const saveDeen = () => sync.send('PATCH', '/api/meta', { deen: state.meta.deen }, state);

    document.getElementById('deen-city-btn')?.addEventListener('click', () => {
      const d = ensureDeen();
      openModal({
        title: 'Prayer Times City Setup',
        maxWidth: 'max-w-sm',
        bodyHtml: `
          <p class="text-xs text-[var(--text-sec)]">Uses the free Aladhan API (cached daily in your browser). Leave blank to skip auto times.</p>
          <label class="block text-xs text-[var(--text-muted)]">City<input name="city" value="${esc(d.city)}" placeholder="e.g. Mumbai, London, Dubai" class="field w-full px-3 py-2 text-xs mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Country<input name="country" value="${esc(d.country)}" placeholder="e.g. India, UK, UAE" class="field w-full px-3 py-2 text-xs mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Calculation Method<select name="method" class="field w-full px-2.5 py-2 text-xs mt-1">${[[1, 'Karachi'], [2, 'ISNA'], [3, 'MWL'], [4, 'Umm Al-Qura'], [5, 'Egyptian'], [8, 'Gulf'], [15, 'Moonsighting']].map(([v, l]) => `<option value="${v}" ${Number(d.method) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        `,
        onSubmit: async (fd) => {
          d.city = String(fd.get('city') || '').trim();
          d.country = String(fd.get('country') || '').trim();
          d.method = Number(fd.get('method') || 2);
          cachedPrayerTimings = await fetchPrayerTimes(d, todayKey);
          render();
          await saveDeen();
          toast(cachedPrayerTimings ? `Prayer times updated for ${d.city}` : 'Saved city (times unavailable offline)', { tone: 'ok' });
        }
      });
    });

    document.querySelectorAll('[data-prayer-cycle]').forEach((btn) => {
      btn.onclick = async () => {
        const d = ensureDeen();
        const k = btn.dataset.prayerCycle;
        d.prayers[todayKey] = d.prayers[todayKey] || { fajr: 'none', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none', witr: false, tahajjud: false };
        const next = { none: 'prayed', prayed: 'jamaah', jamaah: 'none' }[d.prayers[todayKey][k] || 'none'];
        d.prayers[todayKey][k] = next;
        caveAudio.tick();
        render();
        await saveDeen();
      };
    });

    document.querySelectorAll('[data-deen-extra]').forEach((btn) => {
      btn.onclick = async () => {
        const d = ensureDeen();
        const k = btn.dataset.deenExtra;
        d.prayers[todayKey] = d.prayers[todayKey] || { fajr: 'none', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none', witr: false, tahajjud: false };
        d.prayers[todayKey][k] = !d.prayers[todayKey][k];
        render();
        await saveDeen();
      };
    });

    document.getElementById('deen-fast-btn')?.addEventListener('click', async () => {
      const d = ensureDeen();
      const set = new Set(d.fastingDays || []);
      if (set.has(todayKey)) set.delete(todayKey); else set.add(todayKey);
      d.fastingDays = [...set].sort();
      render();
      await saveDeen();
      toast(set.has(todayKey) ? 'Fast logged — Taqabbal Allah' : 'Fast removed', { tone: 'ok' });
    });

    document.querySelectorAll('[data-quran-step]').forEach((btn) => {
      btn.onclick = async () => {
        const d = ensureDeen();
        const delta = Number(btn.dataset.quranStep);
        d.quranPages = Math.max(0, Number(d.quranPages || 0) + delta);
        d.quranLog[todayKey] = Math.max(0, Number(d.quranLog[todayKey] || 0) + delta);
        caveAudio.tick();
        render();
        await saveDeen();
      };
    });

    document.querySelectorAll('[data-adhkar-toggle]').forEach((btn) => {
      btn.onclick = async () => {
        const d = ensureDeen();
        const id = btn.dataset.adhkarToggle;
        const set = new Set(d.adhkar[todayKey] || []);
        if (set.has(id)) set.delete(id); else set.add(id);
        d.adhkar[todayKey] = [...set];
        render();
        await saveDeen();
      };
    });

    document.querySelectorAll('[data-dhikr-preset]').forEach((btn) => {
      btn.onclick = () => {
        tasbihState.presetId = btn.dataset.dhikrPreset;
        tasbihState.count = 0;
        render();
      };
    });

    let tasbihSaveT = null;
    document.getElementById('btn-tasbih-tap')?.addEventListener('click', () => {
      const d = ensureDeen();
      tasbihState.count += 1;
      d.dhikrTotal[todayKey] = Number(d.dhikrTotal[todayKey] || 0) + 1;
      caveAudio.tick();
      // In-place DOM update for instant zero-lag tapping + debounced Atlas write
      const preset = DHIKR_PRESETS.find((x) => x.id === tasbihState.presetId) || DHIKR_PRESETS[0];
      const orb = document.getElementById('btn-tasbih-tap');
      if (orb) {
        const cntEl = orb.querySelector('.display');
        if (cntEl) cntEl.innerHTML = `${tasbihState.count} <span class="mono text-xs text-[var(--text-dim)]">/ ${preset.target}</span>`;
        const hintEl = orb.querySelector('span:last-child');
        if (hintEl) hintEl.textContent = tasbihState.count >= preset.target ? 'Complete — MashaAllah' : 'Tap to count';
      }
      const totEl = document.getElementById('dhikr-today-lbl');
      if (totEl) totEl.textContent = `${d.dhikrTotal[todayKey]} today`;
      clearTimeout(tasbihSaveT);
      tasbihSaveT = setTimeout(() => saveDeen(), 500);
    });
    document.getElementById('btn-tasbih-reset')?.addEventListener('click', () => { tasbihState.count = 0; render(); });

    document.getElementById('deen-qibla-btn')?.addEventListener('click', () => {
      if (!navigator.geolocation) { toast('Geolocation unavailable', { tone: 'urgent' }); return; }
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const d = ensureDeen();
        d.lat = Number(pos.coords.latitude.toFixed(4));
        d.lng = Number(pos.coords.longitude.toFixed(4));
        render();
        await saveDeen();
        toast('Qibla bearing calibrated', { tone: 'ok' });
      }, () => toast('Location permission denied', { tone: 'urgent' }));
    });

    let shukrT = null;
    document.getElementById('deen-shukr-in')?.addEventListener('input', (e) => {
      const d = ensureDeen();
      const val = e.target.value.trim();
      if (val) d.shukr[todayKey] = val; else delete d.shukr[todayKey];
      clearTimeout(shukrT);
      shukrT = setTimeout(() => saveDeen(), 700);
    });

    document.getElementById('form-add-dua')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = ensureDeen();
      const text = e.target.querySelector('[name="text"]').value.trim();
      if (!text) return;
      d.duas = [{ id: uid('dua'), text, answered: false, createdAt: todayKey }, ...(d.duas || [])];
      render(); await saveDeen();
    });
    document.querySelectorAll('[data-toggle-dua]').forEach((b) => {
      b.onclick = async () => {
        const d = ensureDeen();
        const item = (d.duas || []).find((x) => x.id === b.dataset.toggleDua);
        if (!item) return;
        item.answered = !item.answered;
        render(); await saveDeen();
      };
    });
    document.querySelectorAll('[data-del-dua]').forEach((b) => {
      b.onclick = async () => {
        const d = ensureDeen();
        d.duas = (d.duas || []).filter((x) => x.id !== b.dataset.delDua);
        render(); await saveDeen();
      };
    });

    document.getElementById('form-add-sadaqah')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = ensureDeen();
      const fd = new FormData(e.target);
      const note = String(fd.get('note') || '').trim();
      if (!note) return;
      d.sadaqah = [{ id: uid('sdq'), date: todayKey, note, amount: Math.max(0, Number(fd.get('amount') || 0)) }, ...(d.sadaqah || [])];
      render(); await saveDeen();
      toast('Good deed logged', { tone: 'ok' });
    });
    document.querySelectorAll('[data-del-sadaqah]').forEach((b) => {
      b.onclick = async () => {
        const d = ensureDeen();
        d.sadaqah = (d.sadaqah || []).filter((x) => x.id !== b.dataset.delSadaqah);
        render(); await saveDeen();
      };
    });
  }

  if (activeTab === 'progress' && progressMode === 'protocols') {
    document.getElementById('btn-revert-proto')?.addEventListener('click', revertLastProtocol);
    document.querySelectorAll('[data-run-proto]').forEach((b) => {
      b.onclick = () => {
        const p = (state.meta?.protocols?.length ? state.meta.protocols : DEFAULT_PROTOCOLS).find((x) => x.id === b.dataset.runProto);
        if (p) triggerProtocolWithConfirm(p);
      };
    });
    document.querySelectorAll('[data-del-proto]').forEach((b) => {
      attachHoldConfirm(b, {
        durationMs: 800,
        variant: 'ring',
        tone: 'danger',
        onCompleteAudio: () => caveAudio.confirm(),
        onConfirm: async () => {
          const cur = state.meta?.protocols?.length ? [...state.meta.protocols] : [...DEFAULT_PROTOCOLS];
          state.meta.protocols = cur.filter((x) => x.id !== b.dataset.delProto);
          render();
          await sync.send('PATCH', '/api/meta', { protocols: state.meta.protocols }, state);
          toast('Protocol removed');
        }
      });
    });
    document.getElementById('btn-new-proto')?.addEventListener('click', () => {
      openModal({
        title: 'Create Custom Contingency Protocol',
        submitLabel: 'Save Protocol',
        maxWidth: 'max-w-md',
        bodyHtml: `
          <label class="block text-xs text-[var(--text-muted)]">Protocol Name<input name="name" required placeholder="e.g. Exam Week / Bad Mood" class="field w-full px-3 py-2 text-sm mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Trigger (IF...)<input name="trigger" required placeholder="e.g. Feeling overwhelmed or migraine starting" class="field w-full px-3 py-1.5 text-xs mt-1" /></label>
          <div class="grid grid-cols-2 gap-2">
            <label class="block text-xs text-[var(--text-muted)]">Move Tasks<select name="reschedule" class="field w-full px-2 py-1.5 text-xs mt-1"><option value="none">Do not move</option><option value="standard" selected>Moderate/Low only</option><option value="standard_high">Standard + High</option><option value="non_critical">All non-critical</option><option value="all">All open today</option></select></label>
            <label class="block text-xs text-[var(--text-muted)]">Move By<select name="moveDays" class="field w-full px-2 py-1.5 text-xs mt-1"><option value="1">Tomorrow (+1d)</option><option value="2">+2 days</option><option value="7">Next week (+7d)</option></select></label>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs text-[var(--text-sec)] pt-1">
            <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="floorMode" checked /> Enable Floor Mode</label>
            <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="freezeStreak" /> Freeze Streak</label>
            <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="logWater" /> Log +0.5L Water</label>
            <label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" name="stopFocus" /> Pause Focus Timer</label>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <label class="block text-xs text-[var(--text-muted)] col-span-2">Auto-Insert Block (optional)<input name="addBlockTitle" placeholder="e.g. Rest 60m" class="field w-full px-2 py-1.5 text-xs mt-1" /></label>
            <label class="block text-xs text-[var(--text-muted)]">Mins<input name="addBlockMins" type="number" min="0" max="240" value="0" class="field w-full px-2 py-1.5 text-xs mono mt-1" /></label>
          </div>
          <label class="block text-xs text-[var(--text-muted)]">Severity<select name="severity" class="field w-full px-2 py-1.5 text-xs mt-1"><option value="amber">Amber (Warning)</option><option value="crimson">Crimson (Emergency)</option><option value="calm">Green (Reset / Comeback)</option></select></label>
          <label class="block text-xs text-[var(--text-muted)]">Guidance Note<input name="note" placeholder="Reminder shown when triggered..." class="field w-full px-3 py-1.5 text-xs mt-1" /></label>
        `,
        onSubmit: async (fd) => {
          const proto = {
            id: uid('cproto'),
            name: String(fd.get('name') || '').trim(),
            trigger: String(fd.get('trigger') || '').trim(),
            note: String(fd.get('note') || '').trim(),
            severity: String(fd.get('severity') || 'amber'),
            actions: {
              reschedule: String(fd.get('reschedule') || 'none'),
              moveDays: Number(fd.get('moveDays') || 1),
              floorMode: fd.get('floorMode') === 'on',
              exitFloorMode: false,
              freezeStreak: fd.get('freezeStreak') === 'on',
              stopFocus: fd.get('stopFocus') === 'on',
              logWater: fd.get('logWater') === 'on',
              setMood: '',
              addBlockTitle: String(fd.get('addBlockTitle') || '').trim(),
              addBlockMins: Number(fd.get('addBlockMins') || 0),
              addBlockCategory: 'Personal'
            }
          };
          if (!proto.name) return false;
          const cur = state.meta?.protocols?.length ? [...state.meta.protocols] : [...DEFAULT_PROTOCOLS];
          state.meta.protocols = [proto, ...cur];
          render();
          await sync.send('PATCH', '/api/meta', { protocols: state.meta.protocols }, state);
          toast(`Protocol "${proto.name}" saved`, { tone: 'ok' });
        }
      });
    });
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
    attachHoldConfirm(document.getElementById('btn-clear-groc'), {
      durationMs: 800,
      tone: 'amber',
      holdLabel: 'Hold to clear…',
      onCompleteAudio: () => caveAudio.confirm(),
      onConfirm: async () => {
        const removed = state.groceries.filter((g) => g.checked);
        state.groceries = state.groceries.filter((g) => !g.checked);
        pushUndo(`clear ${removed.length} items`, async () => { state.groceries.push(...removed); await Promise.all(removed.map((g) => sync.send('POST', '/api/groceries', g, state))); });
        render();
        if (sync.apiMode) await sync.send('POST', '/api/groceries/clear-checked', undefined, state);
        else sync.saveLocal(state);
        toast(`Cleared ${removed.length} items`, { undoable: true });
      }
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
      state.groceries.unshift(doc); render();
      document.getElementById('qg-name')?.focus();
      await sync.send('POST', '/api/groceries', doc, state);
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

  if (activeTab === 'journal') bindJournalEvents();
}

function bindNutritionEvents() {
  const ensureNutrition = () => {
    const n = normalizeNutrition(state.meta?.nutrition);
    state.meta = { ...(state.meta || {}), nutrition: n };
    return n;
  };
  const saveNutrition = async () => {
    await sync.send('PATCH', '/api/meta', { nutrition: state.meta.nutrition }, state);
  };
  const shiftDate = (delta) => {
    const [y, m, d] = nutritionDate.split('-').map(Number);
    nutritionDate = isoDate(addDays(new Date(y, m - 1, d), delta));
    render();
  };

  document.getElementById('nut-prev-day')?.addEventListener('click', () => shiftDate(-1));
  document.getElementById('nut-next-day')?.addEventListener('click', () => shiftDate(1));
  document.getElementById('nut-today-btn')?.addEventListener('click', () => { nutritionDate = isoDate(new Date()); render(); });
  document.getElementById('nut-date')?.addEventListener('change', (e) => { if (e.target.value) { nutritionDate = e.target.value; render(); } });
  document.querySelectorAll('[data-nut-day]').forEach((b) => {
    b.onclick = () => { nutritionDate = b.dataset.nutDay; render(); };
  });

  document.getElementById('nut-targets-btn')?.addEventListener('click', () => {
    const n = ensureNutrition();
    openModal({
      title: 'Daily Calorie & Macro Targets',
      submitLabel: 'Save Targets',
      maxWidth: 'max-w-sm',
      bodyHtml: `
        <div class="grid grid-cols-2 gap-3">
          <label class="block text-xs text-[var(--text-muted)] col-span-2">Calories (kcal)<input name="calories" type="number" min="500" max="10000" required value="${n.targets.calories}" class="field w-full px-3 py-2 text-sm mono mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Protein (g)<input name="protein" type="number" min="0" max="600" value="${n.targets.protein}" class="field w-full px-3 py-2 text-sm mono mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)]">Carbs (g)<input name="carbs" type="number" min="0" max="1200" value="${n.targets.carbs}" class="field w-full px-3 py-2 text-sm mono mt-1" /></label>
          <label class="block text-xs text-[var(--text-muted)] col-span-2">Fat (g)<input name="fat" type="number" min="0" max="400" value="${n.targets.fat}" class="field w-full px-3 py-2 text-sm mono mt-1" /></label>
        </div>
      `,
      onSubmit: async (fd) => {
        n.targets = {
          calories: Math.max(500, Math.min(10000, Math.round(Number(fd.get('calories')) || 2200))),
          protein: Math.max(0, Math.min(600, Math.round(Number(fd.get('protein')) || 0))),
          carbs: Math.max(0, Math.min(1200, Math.round(Number(fd.get('carbs')) || 0))),
          fat: Math.max(0, Math.min(400, Math.round(Number(fd.get('fat')) || 0)))
        };
        render();
        await saveNutrition();
        toast('Nutrition targets updated', { tone: 'ok' });
      }
    });
  });

  document.getElementById('nut-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    const calories = Math.max(0, Math.min(10000, Math.round(Number(fd.get('calories')) || 0)));
    if (!name) return;
    const n = ensureNutrition();
    const entry = {
      id: uid('food'),
      date: nutritionDate,
      time: nowHm(),
      meal: String(fd.get('meal') || 'snack'),
      name,
      calories,
      protein: Math.max(0, Math.round(Number(fd.get('protein')) || 0)),
      carbs: Math.max(0, Math.round(Number(fd.get('carbs')) || 0)),
      fat: Math.max(0, Math.round(Number(fd.get('fat')) || 0))
    };
    n.logs.unshift(entry);
    n.logs = n.logs.slice(0, 500);
    render();
    await saveNutrition();
    toast(`Logged ${name} (${calories} kcal)`, { tone: 'ok' });
  });

  document.querySelectorAll('[data-nut-quick]').forEach((b) => {
    b.onclick = async () => {
      const n = ensureNutrition();
      const qf = n.quickFoods.find((x) => x.id === b.dataset.nutQuick);
      if (!qf) return;
      n.logs.unshift({
        id: uid('food'),
        date: nutritionDate,
        time: nowHm(),
        meal: qf.meal || 'snack',
        name: qf.name,
        calories: qf.calories,
        protein: qf.protein || 0,
        carbs: qf.carbs || 0,
        fat: qf.fat || 0
      });
      n.logs = n.logs.slice(0, 500);
      render();
      await saveNutrition();
      toast(`Added ${qf.name} (${qf.calories} kcal)`, { tone: 'ok' });
    };
  });

  document.querySelectorAll('[data-nut-del-quick]').forEach((b) => {
    b.onclick = async () => {
      const n = ensureNutrition();
      n.quickFoods = n.quickFoods.filter((x) => x.id !== b.dataset.nutDelQuick);
      render();
      await saveNutrition();
    };
  });

  document.querySelectorAll('[data-nut-fav]').forEach((b) => {
    b.onclick = async () => {
      const n = ensureNutrition();
      const item = n.logs.find((x) => x.id === b.dataset.nutFav);
      if (!item) return;
      const exists = n.quickFoods.some((q) => q.name.toLowerCase() === item.name.toLowerCase() && q.calories === item.calories);
      if (exists) return toast('Already in Quick Add');
      n.quickFoods.unshift({ id: uid('qf'), name: item.name, calories: item.calories, protein: item.protein || 0, carbs: item.carbs || 0, fat: item.fat || 0, meal: item.meal || 'snack' });
      n.quickFoods = n.quickFoods.slice(0, 40);
      render();
      await saveNutrition();
      toast(`Saved "${item.name}" to Quick Add`, { tone: 'ok' });
    };
  });

  document.querySelectorAll('[data-nut-dup]').forEach((b) => {
    b.onclick = async () => {
      const n = ensureNutrition();
      const item = n.logs.find((x) => x.id === b.dataset.nutDup);
      if (!item) return;
      n.logs.unshift({ ...item, id: uid('food'), date: nutritionDate, time: nowHm() });
      n.logs = n.logs.slice(0, 500);
      render();
      await saveNutrition();
      toast(`Logged ${item.name} again`, { tone: 'ok' });
    };
  });

  document.querySelectorAll('[data-nut-del]').forEach((b) => {
    b.onclick = async () => {
      const n = ensureNutrition();
      const item = n.logs.find((x) => x.id === b.dataset.nutDel);
      if (!item) return;
      const idx = n.logs.indexOf(item);
      n.logs = n.logs.filter((x) => x.id !== item.id);
      pushUndo(`remove "${item.name}"`, async () => {
        const n2 = ensureNutrition();
        n2.logs.splice(Math.max(0, idx), 0, item);
        await saveNutrition();
      });
      render();
      await saveNutrition();
      toast('Food removed', { undoable: true });
    };
  });
}

function nowHm() {
  const n = new Date();
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}

async function createJournalEntry(opts = {}) {
  if (!Array.isArray(state.journal)) state.journal = [];
  const nowIso = new Date().toISOString();
  const doc = {
    id: uid('jrn'),
    date: opts.date || isoDate(new Date()),
    time: opts.time || nowHm(),
    title: opts.title ?? '',
    body: opts.body ?? '',
    category: opts.category || (journalUi.category !== 'all' ? journalUi.category : 'daily'),
    mood: opts.mood ?? ((state.meta?.moodLog || {})[isoDate(new Date())] || ''),
    tags: Array.isArray(opts.tags) ? opts.tags : [],
    pinned: Boolean(opts.pinned),
    createdAt: nowIso,
    updatedAt: nowIso
  };
  journalUi.showOneLiners = false;
  state.journal.unshift(doc);
  selectedJournalId = doc.id;
  render();
  setTimeout(() => {
    const target = opts.title ? document.getElementById('jrn-body') : document.getElementById('jrn-title');
    if (target) { target.focus(); if (target.tagName === 'TEXTAREA') target.setSelectionRange(target.value.length, target.value.length); }
  }, 20);
  await sync.send('POST', '/api/journal', doc, state);
}

function bindJournalEvents() {
  if (!Array.isArray(state.journal)) state.journal = [];
  const entries = state.journal;
  const filtered = filterJournalEntries(entries, {
    query: journalUi.search,
    category: journalUi.category,
    mood: journalUi.mood,
    pinnedOnly: journalUi.pinnedOnly
  });
  const active = filtered.find((e) => e.id === selectedJournalId)
    || entries.find((e) => e.id === selectedJournalId)
    || filtered[0]
    || null;
  if (active) selectedJournalId = active.id;

  const refreshListOnly = () => {
    const listEl = document.getElementById('jrn-list');
    if (!listEl) return;
    const f = filterJournalEntries(state.journal, {
      query: journalUi.search,
      category: journalUi.category,
      mood: journalUi.mood,
      pinnedOnly: journalUi.pinnedOnly
    });
    listEl.innerHTML = renderJournalListMarkup(f, selectedJournalId, esc);
    listEl.querySelectorAll('[data-jrn-sel]').forEach((b) => {
      b.onclick = () => { selectedJournalId = b.dataset.jrnSel; render(); };
    });
  };

  document.getElementById('jrn-new-btn')?.addEventListener('click', () => createJournalEntry());
  document.getElementById('jrn-empty-new')?.addEventListener('click', () => createJournalEntry());
  document.getElementById('jrn-export-md')?.addEventListener('click', () => {
    if (!state.journal.length) return toast('No journal entries to export yet');
    const md = formatJournalMarkdown(state.journal);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `batcomputer-journal-${isoDate(new Date())}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`Exported ${state.journal.length} journal entries`, { tone: 'ok' });
  });

  document.querySelectorAll('[data-jrn-view]').forEach((b) => {
    b.onclick = () => { journalUi.showOneLiners = b.dataset.jrnView === 'oneliners'; render(); };
  });
  document.querySelectorAll('[data-jrn-promote]').forEach((b) => {
    b.onclick = () => {
      const dk = b.dataset.jrnPromote;
      const line = (state.meta?.dailyJournal || {})[dk] || '';
      const mood = (state.meta?.moodLog || {})[dk] || '';
      createJournalEntry({ date: dk, title: `Reflection — ${dk}`, body: `${line}\n\n`, category: 'reflection', mood });
    };
  });
  document.querySelectorAll('[data-jrn-tpl-new]').forEach((b) => {
    b.onclick = () => {
      const tpl = JOURNAL_TEMPLATES.find((t) => t.id === b.dataset.jrnTplNew);
      if (tpl) createJournalEntry({ title: tpl.title, body: tpl.body, category: tpl.category });
    };
  });
  document.querySelectorAll('[data-jrn-sel]').forEach((b) => {
    b.onclick = () => { selectedJournalId = b.dataset.jrnSel; render(); };
  });

  const searchIn = document.getElementById('jrn-search');
  if (searchIn) searchIn.oninput = (e) => { journalUi.search = e.target.value; refreshListOnly(); };
  document.getElementById('jrn-cat-filter')?.addEventListener('change', (e) => { journalUi.category = e.target.value; render(); });
  document.getElementById('jrn-mood-filter')?.addEventListener('change', (e) => { journalUi.mood = e.target.value; render(); });
  document.getElementById('jrn-pin-filter')?.addEventListener('click', () => { journalUi.pinnedOnly = !journalUi.pinnedOnly; render(); });

  if (!active) return;

  let saveTimer = null;
  const setStatus = (txt) => {
    const el = document.getElementById('jrn-save-status');
    if (el) el.textContent = txt;
  };
  const updateMetrics = () => {
    const w = countWords(active.body);
    const rm = Math.max(1, Math.ceil(w / 200));
    const el = document.getElementById('jrn-metrics');
    if (el) el.textContent = `${w} word${w === 1 ? '' : 's'} · ${String(active.body || '').length.toLocaleString()} chars · ~${rm} min read`;
  };
  const scheduleSave = (patchFn) => {
    active.updatedAt = new Date().toISOString();
    setStatus('Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const patch = patchFn();
      const ok = await sync.send('PATCH', `/api/journal/${active.id}`, { ...patch, updatedAt: active.updatedAt }, state);
      setStatus(ok ? 'Saved ✓' : 'Saved locally (queued)');
      refreshListOnly();
    }, 550);
  };
  const saveNow = async (patch) => {
    active.updatedAt = new Date().toISOString();
    setStatus('Saving…');
    const ok = await sync.send('PATCH', `/api/journal/${active.id}`, { ...patch, updatedAt: active.updatedAt }, state);
    setStatus(ok ? 'Saved ✓' : 'Saved locally (queued)');
  };

  document.getElementById('jrn-title')?.addEventListener('input', (e) => {
    active.title = e.target.value;
    scheduleSave(() => ({ title: active.title }));
  });
  document.getElementById('jrn-body')?.addEventListener('input', (e) => {
    active.body = e.target.value;
    updateMetrics();
    scheduleSave(() => ({ body: active.body }));
  });
  document.getElementById('jrn-tags')?.addEventListener('input', (e) => {
    active.tags = parseTagsInput(e.target.value);
    scheduleSave(() => ({ tags: active.tags }));
  });
  document.getElementById('jrn-date')?.addEventListener('change', async (e) => {
    active.date = e.target.value || isoDate(new Date());
    await saveNow({ date: active.date });
    refreshListOnly();
  });
  document.getElementById('jrn-time')?.addEventListener('change', async (e) => {
    active.time = e.target.value || nowHm();
    await saveNow({ time: active.time });
    refreshListOnly();
  });
  document.getElementById('jrn-cat')?.addEventListener('change', async (e) => {
    active.category = e.target.value;
    await saveNow({ category: active.category });
    refreshListOnly();
  });
  document.querySelectorAll('[data-jrn-mood]').forEach((b) => {
    b.onclick = async () => {
      const m = b.dataset.jrnMood;
      active.mood = active.mood === m ? '' : m;
      document.querySelectorAll('[data-jrn-mood]').forEach((x) => x.classList.toggle('on', x.dataset.jrnMood === active.mood));
      await saveNow({ mood: active.mood });
      refreshListOnly();
    };
  });
  document.getElementById('jrn-pin-btn')?.addEventListener('click', async () => {
    active.pinned = !active.pinned;
    render();
    await saveNow({ pinned: active.pinned });
  });
  document.getElementById('jrn-zen-btn')?.addEventListener('click', () => {
    journalUi.zen = !journalUi.zen;
    render();
    setTimeout(() => document.getElementById('jrn-body')?.focus(), 20);
  });
  document.getElementById('jrn-copy-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(formatEntryMarkdown(active));
      toast('Copied entry as Markdown', { tone: 'ok' });
    } catch (_) {
      toast('Clipboard unavailable', { tone: 'urgent' });
    }
  });
  document.getElementById('jrn-prompt-btn')?.addEventListener('click', () => {
    const prompt = JOURNAL_PROMPTS[journalPromptIdx % JOURNAL_PROMPTS.length];
    journalPromptIdx += 1;
    const sep = active.body.trim() ? '\n\n' : '';
    active.body = `${active.body}${sep}> ${prompt}\n`;
    const ta = document.getElementById('jrn-body');
    if (ta) {
      ta.value = active.body;
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      ta.scrollTop = ta.scrollHeight;
    }
    updateMetrics();
    scheduleSave(() => ({ body: active.body }));
  });
  document.querySelectorAll('[data-jrn-tpl]').forEach((b) => {
    b.onclick = async () => {
      const tpl = JOURNAL_TEMPLATES.find((t) => t.id === b.dataset.jrnTpl);
      if (!tpl) return;
      if (active.body.trim().length > 0) {
        const sep = '\n\n';
        active.body = `${active.body}${sep}${tpl.body}`;
      } else {
        active.title = active.title || tpl.title;
        active.category = tpl.category;
        active.body = tpl.body;
      }
      render();
      await saveNow({ title: active.title, category: active.category, body: active.body });
      setTimeout(() => document.getElementById('jrn-body')?.focus(), 20);
    };
  });
  document.getElementById('jrn-mic-btn')?.addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast('Voice dictation not supported in this browser');
    const btn = document.getElementById('jrn-mic-btn');
    if (journalRec) {
      try { journalRec.stop(); } catch (_) {}
      journalRec = null;
      if (btn) btn.textContent = 'Mic';
      return;
    }
    try {
      journalRec = new SR();
      journalRec.lang = 'en-US';
      journalRec.interimResults = false;
      journalRec.continuous = true;
      if (btn) btn.textContent = 'Stop';
      journalRec.onresult = (ev) => {
        let added = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) added += `${ev.results[i][0].transcript} `;
        }
        if (added.trim()) {
          const sp = active.body && !/\s$/.test(active.body) ? ' ' : '';
          active.body = `${active.body}${sp}${added.trim()}`;
          const ta = document.getElementById('jrn-body');
          if (ta) { ta.value = active.body; ta.scrollTop = ta.scrollHeight; }
          updateMetrics();
          scheduleSave(() => ({ body: active.body }));
        }
      };
      journalRec.onerror = () => { journalRec = null; if (btn) btn.textContent = 'Mic'; };
      journalRec.onend = () => { journalRec = null; if (btn) btn.textContent = 'Mic'; };
      journalRec.start();
    } catch (_) {
      journalRec = null;
      if (btn) btn.textContent = 'Mic';
      toast('Could not start microphone');
    }
  });
  document.getElementById('jrn-del-btn')?.addEventListener('click', async () => {
    const ok = await confirmDialog('Delete journal entry?', `Remove "${active.title || active.date || 'Untitled'}" permanently?`, 'Delete Entry');
    if (!ok) return;
    const removed = active;
    const idx = state.journal.indexOf(removed);
    state.journal = state.journal.filter((x) => x.id !== removed.id);
    selectedJournalId = state.journal[0]?.id || null;
    pushUndo(`delete journal entry`, async () => {
      state.journal.splice(Math.max(0, idx), 0, removed);
      await sync.send('POST', '/api/journal', removed, state);
    });
    render();
    await sync.send('DELETE', `/api/journal/${removed.id}`, undefined, state);
    toast('Entry deleted', { undoable: true });
  });
}

// Optional Passcode Gate (#19) — only active when APP_PASSCODE is set in .env
async function ensureAuthenticated() {
  try {
    const res = await fetch('/api/auth/status');
    if (!res.ok) return true;
    const { required, authenticated } = await res.json();
    if (!required || authenticated) return true;
    return await new Promise((resolve) => {
      document.getElementById('app').innerHTML = `
        <div class="min-h-screen flex items-center justify-center p-4">
          <form id="auth-form" class="panel p-7 w-full max-w-sm space-y-4 text-center">
            <img src="/oracle-icon.png" alt="Oracle" class="w-16 h-16 mx-auto rounded-2xl object-cover" />
            <h1 class="display text-xl font-bold tracking-[0.06em]">Batcomputer Locked</h1>
            <p class="mono text-[11px] text-[var(--text-dim)]">Enter passcode to access your 2027 planner.</p>
            <input name="passcode" type="password" required autofocus placeholder="Passcode" class="field w-full px-3 py-2 text-sm text-center" />
            <p id="auth-err" class="mono text-[11px] text-[var(--crimson)] hidden">Invalid passcode.</p>
            <button type="submit" class="btn-primary w-full py-2 text-xs">Unlock</button>
          </form>
        </div>`;
      document.getElementById('auth-form').onsubmit = async (e) => {
        e.preventDefault();
        const passcode = new FormData(e.target).get('passcode');
        const lr = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }) });
        if (lr.ok) resolve(true);
        else document.getElementById('auth-err').classList.remove('hidden');
      };
    });
  } catch (_) {
    return true;
  }
}

// ---------- Boot ----------
(async function boot() {
  try { localStorage.removeItem('batcomputer_2027_theme'); document.documentElement.setAttribute('data-theme', 'dark'); } catch (_) {}
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  await ensureAuthenticated();
  state = await sync.bootstrap(buildSeedData);
  // Gracefully hydrate new optional fields for existing Atlas documents
  state.goals.forEach((g) => {
    if (!g.kind) g.kind = /marathon|run/i.test(g.title) ? 'running' : /book/i.test(g.title) ? 'books' : 'standard';
    if (g.kind === 'running' && !Array.isArray(g.runLogs)) g.runLogs = buildSeedData().goals[0].runLogs;
    if (g.kind === 'books' && !Array.isArray(g.books)) g.books = buildSeedData().goals[1].books;
  });
  state.todos.forEach((t) => { if (!t.dueDate) t.dueDate = isoDate(new Date()); if (!t.recurrence) t.recurrence = 'none'; });
  state.meta = state.meta || {};
  if (state.meta.accentPreset) applyAccent(state.meta.accentPreset);
  if (state.meta.tonePreset) tonePreset = state.meta.tonePreset;
  if (!Array.isArray(state.meta.workouts)) state.meta.workouts = [];
  if (!Array.isArray(state.meta.capsules)) state.meta.capsules = [];
  if (!Array.isArray(state.meta.decisions)) state.meta.decisions = [];
  if (!Array.isArray(state.meta.habitStacks)) state.meta.habitStacks = [];
  if (!state.meta.deen) state.meta.deen = defaultDeen();
  // Clean legacy null->0 coerced coordinates from earlier save before Qibla guard
  if (state.meta.deen.lat === 0 && state.meta.deen.lng === 0 && !state.meta.deen.city) {
    state.meta.deen.lat = null;
    state.meta.deen.lng = null;
  }
  window.addEventListener('online', () => sync.flushQueue());
  document.addEventListener('visibilitychange', async () => {
    if (!document.hidden && sync.apiMode && sync.queue.length === 0) {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (typing) return;
      try {
        const r = await fetch('/api/state', { cache: 'no-store' });
        if (r.ok) {
          const fresh = await r.json();
          if (fresh?.meta?.updatedAt && fresh.meta.updatedAt !== state.meta?.updatedAt) {
            state = fresh;
            render();
          }
        }
      } catch {}
    }
  });
  if (!Array.isArray(state.meta.protocols) || state.meta.protocols.length === 0) state.meta.protocols = DEFAULT_PROTOCOLS.map((p) => ({ ...p, actions: { ...p.actions } }));
  if (!Array.isArray(state.meta.protocolLog)) state.meta.protocolLog = [];
  cachedPrayerTimings = getCachedPrayerTimes(isoDate(new Date()));
  if (!cachedPrayerTimings && state.meta.deen.city && state.meta.deen.country) {
    fetchPrayerTimes(state.meta.deen, isoDate(new Date())).then((t) => { if (t) { cachedPrayerTimings = t; if (progressMode === 'deen') render(); } });
  }
  if (!Array.isArray(state.meta.codeRules) || state.meta.codeRules.length === 0) state.meta.codeRules = DEFAULT_CODE_RULES.map((r) => ({ ...r, logs: {} }));
  if (!Array.isArray(state.meta.contingencies) || state.meta.contingencies.length === 0) state.meta.contingencies = DEFAULT_CONTINGENCIES.map((c) => ({ ...c }));
  if (!Array.isArray(state.meta.scheduleTemplates) || state.meta.scheduleTemplates.length === 0) state.meta.scheduleTemplates = DEFAULT_SCHED_TEMPLATES.map((t) => ({ ...t }));
  if (!state.meta.finance) state.meta.finance = { currency: '$', monthlySavingsTarget: 1000, savingsCurrent: 0, noSpendDays: [], expenses: [] };
  if (!Array.isArray(state.meta.archivedTodos)) state.meta.archivedTodos = [];
  if (!Array.isArray(state.meta.freezeDates)) state.meta.freezeDates = [];
  if (state.habits.some((h) => typeof h.order === 'number')) state.habits.sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99));
  if (state.reviews?.length) selectedReviewId = state.reviews[0].id;
  await recordDailyLogin();
  // Live multi-tab / multi-device SSE sync (#1)
  if ('EventSource' in window && sync.apiMode && !sseSource) {
    try {
      sseSource = new EventSource('/api/events');
      sseSource.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(ev.data || '{}');
          if (msg.source === 'connected' || msg.source === 'quick-add' || msg.source === 'restore') {
            if (msg.source !== 'connected') {
              const fresh = await sync.bootstrap(buildSeedData);
              if (fresh) { state = fresh; render(); }
            }
          }
        } catch {}
      };
    } catch {}
  }
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); triggerSpeakBriefing(); }
  });
  render();
  loadFocusState();
  renderFocus();
  playBootIntro(false);
})();
