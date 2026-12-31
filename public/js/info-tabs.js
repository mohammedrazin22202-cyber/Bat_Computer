// Reusable toggleable Mini Info Tab system for every module & sub-module.
// Persists open/closed state per module ID in localStorage (defaults OFF for clean UI).

const STORAGE_KEY = 'batcomputer_info_open_v1';

export const INFO_COPY = {
  'cmd-main': 'Your daily command hub. Press 1–5 to switch tabs, Ctrl+K for global search, and c to jump straight into Clear Your Head.',
  'cmd-discipline': 'No-Zero Chain counts consecutive days with real logged habits (never fake credit). The 14-day green strip tracks your daily logins (brighter green = more visits) — click any square or Login Streak for full check-in history.',
  'cmd-clearhead': 'Type messy thoughts separated by commas and press Sort →. Supports times (6pm), durations (90m), recurrence (every weekday), priority (!high/!urgent), #goal tags, groceries (buy eggs), notes (idea: ...), and voice mic.',
  'cmd-focus': 'Pin your #1 task as Primary Objective. Starting the timer dims the rest of the app so you stay locked in; use Cockpit for full-screen focus with a distraction parking lot.',
  'cmd-habits': 'Right-click any habit card to show or hide its 14-day dot matrix (gold = target hit, click a dot to edit that day). Toggle Floor Mode on low-energy days to use smaller minimum targets and keep your chain alive.',
  'cmd-holo': 'Interactive 3D Bat emblem & living Gotham skyline. Drag to orbit, scroll to zoom. Right-click anywhere on this card for Emblem / Gotham / Stats, Reset View, and Fullscreen.',
  'cmd-vitals': 'Hydration glass syncs directly with your Water habit. Click any 7-Day Sleep bar to edit hours. One Line a Day autosaves after you stop typing.',
  'cmd-consistency': '12-week habit heatmap — click any square to log or edit that day. Right-click anywhere on this card for Export JSON, Import JSON, Full Year view, or Start Fresh.',
  'body-main': 'Front / Back switch the camera angle. All / Muscle / Mind / Cardio filter which overlay lines appear. Each muscle lights up individually based on your logged workouts.',
  'body-muscles': 'Every +1 button logs a real workout session for that specific muscle and immediately boosts its glow on the body diagram (and ticks your Gym habit).',
  'body-workout': 'Log exercises with sets × reps × weight (kg). Automatically detects personal records (PRs), calculates 14-day volume, and powers the per-muscle body heatmap.',
  'body-nutrition': 'Log food and calories grouped by meal with optional protein, carbs & fat. Tap any Quick Add item for 1-click logging, star any logged food to save it as a staple, edit your daily targets, and click any 7-day bar to switch days.',
  'tasks-list': 'Use the inline bar + Add for fast capture, or Detailed Form for subtasks, due time, estimate, energy level, and goal links. Switch to Board for drag-and-drop Kanban columns.',
  'tasks-schedule': 'Drag tasks onto hour slots (06:00–23:00), drag block bottoms to resize (15m snap), use Auto-Plan for energy-aware slotting, or Import/Export .ics calendars.',
  'tasks-calendar': 'Monthly overview combining task due dates, goal deadlines, and habit hits. Click any day to add tasks or toggle habits for that exact date.',
  'tasks-archive': 'Permanent log of every task cleared via "Clear done" — grouped by month with focus time and 1-click Restore.',
  'prog-habits': 'Click a cell to toggle, Shift+Click to enter an exact number. Use ↑/↓ to reorder, Pause during recovery, or Freeze Day to protect streaks on sick/travel days.',
  'prog-stacks': 'Habit Stacking links triggers into domino chains (e.g. Water → Read → Deep Work). Check off each step in sequence every day.',
  'prog-goals': 'Switch between Cards (detailed run logs, book shelf, milestones), Mind-Map (radial graph — click milestone pills directly), and Boss Fight (remaining HP bars).',
  'prog-review': 'Weekly reflection workspace. Score the week (1–10), capture wins & misses, and promote Top 3 priorities directly into Tasks.',
  'prog-notes': 'Searchable notes vault with tag filters, pinning, and debounced autosave — plus your recent One-Line-a-Day journal entries below.',
  'prog-insights': 'Real 7-day execution metrics, Goal Pace diagnostics, Weakest Habit Spotter, 30-day Habit↔Mood correlations, Weekly Strategy Digest, and optional Gemini AI Debrief (local key only).',
  'prog-year': 'Full 365-day matrix aligned Jan–Dec. Toggle 2026 / 2027 and click any square to inspect or backfill that day.',
  'prog-finance': 'Track monthly savings pace, unnecessary impulse buys, and your unbroken No-Spend Streak.',
  'prog-vault': '90-day Season XP & Rank, real-life Skill Tree unlocked by logged data, sealed Future-Self Time Capsules, Decision Journal calibration, Monthly Wrapped, 2027 Case File PDF, Backups, and Phone Quick-Add API.',
  'prog-deen': 'Track 5 daily prayers (Open → Prayed → Jama’ah), Witr/Tahajjud, Fasting, Quran Khatam (604p), Digital Tasbih, Adhkar, Shukr, Duas, Sadaqah, city prayer times (Aladhan API), and optional Qibla compass.',
  'prog-protocols': 'Executable one-click overrides for headaches, burnout, sickness, travel, or crises. Shows a live dry-run preview before moving tasks or toggling modes, with full Revert Last Protocol undo.',
  'journal-main': 'Your private long-form journal synced to MongoDB Atlas. Write with templates (Morning Check-In, Evening Debrief, Brain Dump, Gratitude, Muhasabah, Decision Log), mood & #tags, reflection prompts, voice dictation, focus write mode, and 1-click Markdown export. Switch to 1-Liners to expand old One-Line-a-Day notes into full entries.',
  'groceries': 'Switch between List and 2-column Aisles views, tap Staples for instant adds, or Copy the unchecked shopping list to your clipboard.'
};

function loadMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

const openMap = loadMap();

function saveMap() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(openMap)); } catch {}
}

export function isInfoOpen(id) {
  return Boolean(openMap[id]);
}

export function setAllInfoOpen(flag) {
  for (const k of Object.keys(INFO_COPY)) openMap[k] = Boolean(flag);
  saveMap();
}

export function toggleInfoInPlace(id) {
  openMap[id] = !openMap[id];
  saveMap();
  const isOpen = openMap[id];
  document.querySelectorAll(`[data-info-toggle="${id}"]`).forEach((btn) => {
    btn.classList.toggle('on', isOpen);
    btn.setAttribute('aria-expanded', String(isOpen));
  });
  document.querySelectorAll(`[data-info-panel="${id}"]`).forEach((box) => {
    box.classList.toggle('open', isOpen);
  });
}

export function infoBtn(id) {
  const on = isInfoOpen(id);
  return `<button type="button" data-info-toggle="${id}" class="info-toggle ${on ? 'on' : ''}" title="${on ? 'Hide info' : 'Show info'}" aria-label="Toggle module info" aria-expanded="${on}">i</button>`;
}

export function infoBox(id, customText = '') {
  const txt = customText || INFO_COPY[id] || '';
  if (!txt) return '';
  return `<div data-info-panel="${id}" class="info-panel ${isInfoOpen(id) ? 'open' : ''}">${txt}</div>`;
}
