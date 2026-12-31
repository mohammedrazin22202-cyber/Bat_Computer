// Dedicated Journal Engine — long-form entries, templates, prompts, filters, stats & Markdown export.

export const JOURNAL_CATEGORIES = [
  { id: 'daily', label: 'Daily Log' },
  { id: 'reflection', label: 'Reflection' },
  { id: 'gratitude', label: 'Gratitude' },
  { id: 'braindump', label: 'Brain Dump' },
  { id: 'deen', label: 'Deen' },
  { id: 'work', label: 'Work / Build' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'idea', label: 'Idea' },
  { id: 'win', label: 'Win' },
  { id: 'vent', label: 'Vent / Clear' }
];

export const JOURNAL_MOODS = [
  { id: 'locked', label: 'Locked In' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'steady', label: 'Steady' },
  { id: 'tired', label: 'Tired' },
  { id: 'low', label: 'Low' }
];

export const JOURNAL_TEMPLATES = [
  {
    id: 'morning',
    label: 'Morning Check-In',
    category: 'daily',
    title: 'Morning Check-In',
    body: [
      'How I feel waking up:',
      '',
      'The ONE thing that makes today a win:',
      '- ',
      '',
      'What might distract or slow me down (and how I handle it):',
      '- ',
      '',
      'Grateful for today:',
      '- '
    ].join('\n')
  },
  {
    id: 'evening',
    label: 'Evening Debrief',
    category: 'reflection',
    title: 'Evening Debrief',
    body: [
      'What went well today:',
      '- ',
      '',
      'Where I slipped or felt friction:',
      '- ',
      '',
      'One honest lesson from today:',
      '',
      'First step tomorrow morning:'
    ].join('\n')
  },
  {
    id: 'braindump',
    label: 'Free Brain Dump',
    category: 'braindump',
    title: 'Brain Dump',
    body: [
      'Everything sitting in my head right now (no filter):',
      '- ',
      '',
      'What actually matters in the next 24 hours:',
      '- '
    ].join('\n')
  },
  {
    id: 'gratitude',
    label: 'Gratitude & Shukr',
    category: 'gratitude',
    title: 'Gratitude & Shukr',
    body: [
      '3 blessings I almost overlooked today:',
      '1. ',
      '2. ',
      '3. ',
      '',
      'Alhamdulillah — one moment I want to remember:'
    ].join('\n')
  },
  {
    id: 'muhasabah',
    label: 'Muhasabah',
    category: 'deen',
    title: 'Nightly Muhasabah',
    body: [
      'How were my prayers and focus with Allah today?',
      '',
      'A habit, word, or choice I want to improve tomorrow:',
      '',
      'A dua on my heart right now:'
    ].join('\n')
  },
  {
    id: 'decision',
    label: 'Decision Log',
    category: 'work',
    title: 'Decision Record',
    body: [
      'Decision to make:',
      '',
      'Options I considered:',
      '- ',
      '- ',
      '',
      'My choice & why:',
      '',
      'What I expect to happen (and when to revisit):'
    ].join('\n')
  }
];

export const JOURNAL_PROMPTS = [
  'What is one truth about today I have been avoiding writing down?',
  'If I repeated today 365 times, where would I be next December?',
  'What drained my energy today, and what quietly restored it?',
  'What am I proud of handling well that the old me would have avoided?',
  'Which task or worry is taking up 80% of my headspace right now?',
  'What did I read, learn, or notice today that actually stuck?',
  'Who deserves a message, thank-you, or dua today?',
  'Where did I trade long-term respect for short-term comfort?',
  'What would make tomorrow feel calm, focused, and completely mine?',
  'If someone read only my actions today, what would they say my priorities are?',
  'What small promise did I keep to myself today?',
  'What is one thing I can simplify or stop carrying this week?',
  'Describe today in three honest words — then explain the hardest one.',
  'What fear showed up recently, and what is the real worst-case scenario?',
  'What blessing in my life right now did I once pray or work hard for?',
  'How did I show up for my body, my mind, and my Deen today?'
];

export function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function computeJournalStats(entries = [], todayKey = '') {
  const list = Array.isArray(entries) ? entries : [];
  let totalWords = 0;
  let pinnedCount = 0;
  const dateSet = new Set();
  for (const e of list) {
    totalWords += countWords(e?.body);
    if (e?.pinned) pinnedCount += 1;
    if (/^\d{4}-\d{2}-\d{2}$/.test(e?.date || '')) dateSet.add(e.date);
  }

  let streak = 0;
  if (todayKey && /^\d{4}-\d{2}-\d{2}$/.test(todayKey)) {
    const [y, m, d] = todayKey.split('-').map(Number);
    const cursor = new Date(y, m - 1, d);
    // Allow unbroken streak if written today OR yesterday
    const fmt = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    if (!dateSet.has(fmt(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (dateSet.has(fmt(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  return {
    totalEntries: list.length,
    totalWords,
    activeDays: dateSet.size,
    pinnedCount,
    streak,
    todayWritten: Boolean(todayKey && dateSet.has(todayKey))
  };
}

export function filterJournalEntries(entries = [], { query = '', category = 'all', mood = 'all', pinnedOnly = false } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return [...entries]
    .filter((e) => {
      if (category && category !== 'all' && e.category !== category) return false;
      if (mood && mood !== 'all' && e.mood !== mood) return false;
      if (pinnedOnly && !e.pinned) return false;
      if (!q) return true;
      const hay = [
        e.title || '',
        e.body || '',
        e.date || '',
        e.category || '',
        e.mood || '',
        Array.isArray(e.tags) ? e.tags.join(' ') : ''
      ].join(' ').toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      const dCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dCmp !== 0) return dCmp;
      const tCmp = String(b.time || '').localeCompare(String(a.time || ''));
      if (tCmp !== 0) return tCmp;
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    });
}

export function formatJournalMarkdown(entries = []) {
  const sorted = [...entries].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) ||
    String(b.time || '').localeCompare(String(a.time || ''))
  );
  const lines = ['# Batcomputer — 2027 Journal Export', '', `Exported: ${new Date().toISOString().slice(0, 10)} · ${sorted.length} entries`, ''];
  for (const e of sorted) {
    const cat = JOURNAL_CATEGORIES.find((c) => c.id === e.category)?.label || e.category || 'Daily Log';
    const mood = JOURNAL_MOODS.find((m) => m.id === e.mood)?.label || '';
    const tags = Array.isArray(e.tags) && e.tags.length ? e.tags.map((t) => `#${t}`).join(' ') : '';
    const meta = [e.date, e.time, cat, mood ? `Mood: ${mood}` : '', e.pinned ? 'Pinned' : '', tags].filter(Boolean).join(' · ');
    lines.push('---', '', `## ${e.title || 'Untitled Entry'}`, `*${meta}*`, '', String(e.body || '').trim(), '');
  }
  return lines.join('\n');
}

export function formatEntryMarkdown(e) {
  if (!e) return '';
  const cat = JOURNAL_CATEGORIES.find((c) => c.id === e.category)?.label || e.category || 'Daily Log';
  const mood = JOURNAL_MOODS.find((m) => m.id === e.mood)?.label || '';
  const tags = Array.isArray(e.tags) && e.tags.length ? e.tags.map((t) => `#${t}`).join(' ') : '';
  const meta = [e.date, e.time, cat, mood ? `Mood: ${mood}` : '', tags].filter(Boolean).join(' · ');
  return `## ${e.title || 'Untitled Entry'}\n*${meta}*\n\n${String(e.body || '').trim()}`;
}

export function parseTagsInput(raw) {
  if (!raw) return [];
  return [...new Set(
    String(raw)
      .split(/[,#]+/)
      .map((s) => s.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''))
      .filter((s) => s.length > 0 && s.length <= 24)
  )].slice(0, 10);
}

export function renderJournalListMarkup(filtered, activeId, esc) {
  if (!filtered.length) {
    return `<div class="py-10 px-3 text-center space-y-2">
      <p class="mono text-xs text-[var(--text-dim)]">No entries match your filter yet.</p>
      <p class="text-[11px] text-[var(--text-dim)]">Hit <span class="text-[var(--amber)]">+ New Entry</span> or pick a template to start writing.</p>
    </div>`;
  }
  return filtered.map((e) => {
    const catLabel = JOURNAL_CATEGORIES.find((c) => c.id === e.category)?.label || e.category || 'Daily';
    const moodObj = JOURNAL_MOODS.find((m) => m.id === e.mood);
    const preview = String(e.body || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    const words = countWords(e.body);
    const isAct = e.id === activeId;
    return `
      <button type="button" data-jrn-sel="${esc(e.id)}" class="w-full text-left panel-inset p-3 space-y-1.5 cursor-pointer transition ${isAct ? 'border-[var(--amber)] bg-[var(--amber-soft)]' : 'hover:border-[var(--line-strong)]'}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="mono text-[10px] text-[var(--amber)] flex items-center gap-1.5">
              <span>${esc(e.date || '')}${e.time ? ` · ${esc(e.time)}` : ''}</span>
              ${e.pinned ? '<span title="Pinned">★</span>' : ''}
            </div>
            <div class="text-xs font-semibold text-[var(--text)] truncate mt-0.5">${esc(e.title || 'Untitled Entry')}</div>
          </div>
          <span class="chip shrink-0">${esc(catLabel)}</span>
        </div>
        <p class="text-[11px] text-[var(--text-dim)] line-clamp-2 leading-snug">${esc(preview || 'Empty page — click to write...')}</p>
        <div class="flex items-center justify-between gap-2 mono text-[9.5px] text-[var(--text-dim)]">
          <span class="truncate">${moodObj ? esc(moodObj.label) : ''}${e.tags?.length ? `${moodObj ? ' · ' : ''}${e.tags.slice(0, 3).map((t) => `#${esc(t)}`).join(' ')}` : ''}</span>
          <span class="shrink-0">${words}w</span>
        </div>
      </button>
    `;
  }).join('');
}

export function renderJournalView({
  entries = [],
  dailyJournal = {},
  todayKey = '',
  selectedId = null,
  ui = {},
  esc,
  ICONS,
  infoBtn = () => '',
  infoBox = () => ''
}) {
  const {
    search = '',
    category = 'all',
    mood = 'all',
    pinnedOnly = false,
    zen = false,
    showOneLiners = false
  } = ui;

  const stats = computeJournalStats(entries, todayKey);
  const filtered = filterJournalEntries(entries, { query: search, category, mood, pinnedOnly });
  const active = filtered.find((e) => e.id === selectedId)
    || entries.find((e) => e.id === selectedId)
    || filtered[0]
    || null;
  const activeWords = countWords(active?.body);
  const readMin = Math.max(1, Math.ceil(activeWords / 200));
  const oneLiners = Object.entries(dailyJournal || {})
    .filter(([, v]) => String(v || '').trim().length > 0)
    .sort(([a], [b]) => b.localeCompare(a));

  return `
    <div class="space-y-4 fade-in">
      <!-- Header & Stats Strip -->
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="mono text-[10.5px] text-[var(--text-dim)] uppercase tracking-[0.1em]">Private encrypted-feel workspace · synced to Atlas</p>
          <h1 class="display text-2xl font-bold text-[var(--text)] flex items-center gap-2.5 mt-0.5">Journal ${infoBtn('journal-main')}</h1>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" id="jrn-export-md" class="btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5" title="Download all entries as Markdown">${ICONS.download} Export .md</button>
          <button type="button" id="jrn-new-btn" title="Start a blank journal entry" class="btn-primary px-3.5 py-1.5 text-xs flex items-center gap-1.5">${ICONS.plus} New Entry</button>
        </div>
      </div>

      ${infoBox('journal-main')}

      ${zen ? '' : `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="panel p-3.5">
            <div class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Journal Streak</div>
            <div class="display text-2xl font-bold ${stats.streak > 0 ? 'text-[var(--amber)]' : 'text-[var(--text)]'} mt-0.5">${stats.streak} <span class="mono text-xs font-normal text-[var(--text-dim)]">day${stats.streak === 1 ? '' : 's'}</span></div>
          </div>
          <div class="panel p-3.5">
            <div class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Total Entries</div>
            <div class="display text-2xl font-bold text-[var(--text)] mt-0.5">${stats.totalEntries}</div>
          </div>
          <div class="panel p-3.5">
            <div class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Words Written</div>
            <div class="display text-2xl font-bold text-[var(--text)] mt-0.5">${stats.totalWords.toLocaleString()}</div>
          </div>
          <div class="panel p-3.5">
            <div class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Today</div>
            <div class="display text-lg font-bold mt-1 ${stats.todayWritten ? 'text-[var(--emerald)]' : 'text-[var(--text-muted)]'}">${stats.todayWritten ? 'Logged today' : 'Not yet written'}</div>
          </div>
        </div>
      `}

      <!-- Main Split Workspace -->
      <div class="grid grid-cols-1 ${zen ? '' : 'lg:grid-cols-12'} gap-4 items-start">
        ${zen ? '' : `
          <aside class="lg:col-span-4 panel p-4 space-y-3">
            <div class="flex items-center gap-2">
              <button type="button" data-jrn-view="entries" title="Show full journal entries" class="flex-1 py-1.5 rounded text-xs mono border cursor-pointer ${!showOneLiners ? 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)] font-semibold' : 'border-[var(--line)] text-[var(--text-dim)]'}">Entries (${entries.length})</button>
              <button type="button" data-jrn-view="oneliners" title="Show One-Line-a-Day notes to expand into full entries" class="flex-1 py-1.5 rounded text-xs mono border cursor-pointer ${showOneLiners ? 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)] font-semibold' : 'border-[var(--line)] text-[var(--text-dim)]'}">1-Liners (${oneLiners.length})</button>
            </div>

            ${showOneLiners ? `
              <div class="space-y-2 max-h-[540px] overflow-y-auto scroll-thin pr-0.5">
                <p class="mono text-[10px] text-[var(--text-dim)]">Saved from Command Center → One Line a Day. Click any to turn it into a full entry.</p>
                ${oneLiners.length ? oneLiners.map(([dk, txt]) => `
                  <button type="button" data-jrn-promote="${esc(dk)}" class="w-full text-left panel-inset p-2.5 space-y-1 cursor-pointer hover:border-[var(--amber-line)] transition">
                    <div class="mono text-[10px] text-[var(--amber)] flex items-center justify-between">
                      <span>${esc(dk)}</span>
                      <span class="text-[var(--text-dim)]">Expand →</span>
                    </div>
                    <p class="text-xs text-[var(--text-sec)] leading-snug">${esc(txt)}</p>
                  </button>
                `).join('') : `<p class="mono text-xs text-[var(--text-dim)] py-6 text-center">No one-line entries yet.</p>`}
              </div>
            ` : `
              <input id="jrn-search" type="search" value="${esc(search)}" placeholder="Search title, words, #tags, date..." class="field w-full px-3 py-1.5 text-xs" />

              <div class="flex items-center gap-1.5">
                <select id="jrn-cat-filter" class="field flex-1 px-2 py-1 text-[11px] mono">
                  <option value="all" ${category === 'all' ? 'selected' : ''}>All categories</option>
                  ${JOURNAL_CATEGORIES.map((c) => `<option value="${c.id}" ${category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
                </select>
                <select id="jrn-mood-filter" class="field px-2 py-1 text-[11px] mono">
                  <option value="all" ${mood === 'all' ? 'selected' : ''}>Any mood</option>
                  ${JOURNAL_MOODS.map((m) => `<option value="${m.id}" ${mood === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                </select>
                <button type="button" id="jrn-pin-filter" class="px-2 py-1 rounded text-[11px] mono border cursor-pointer ${pinnedOnly ? 'border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)] font-semibold' : 'border-[var(--line)] text-[var(--text-dim)]'}" title="Show pinned only">★</button>
              </div>

              <div id="jrn-list" class="space-y-1.5 max-h-[500px] overflow-y-auto scroll-thin pr-0.5">
                ${renderJournalListMarkup(filtered, active?.id || null, esc)}
              </div>
            `}
          </aside>
        `}

        <!-- Editor Pane -->
        <section class="${zen ? 'max-w-4xl w-full mx-auto' : 'lg:col-span-8'} panel p-5 space-y-4">
          ${active ? `
            <!-- Top Actions Bar -->
            <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <div class="flex flex-wrap items-center gap-2">
                <input id="jrn-date" type="date" value="${esc(active.date || todayKey)}" class="field px-2 py-1 text-xs mono" />
                <input id="jrn-time" type="time" value="${esc(active.time || '09:00')}" class="field px-2 py-1 text-xs mono" />
                <select id="jrn-cat" class="field px-2 py-1 text-xs">
                  ${JOURNAL_CATEGORIES.map((c) => `<option value="${c.id}" ${active.category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
                </select>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" id="jrn-prompt-btn" class="btn-secondary px-2.5 py-1 text-xs" title="Insert a reflection prompt">Prompt</button>
                <button type="button" id="jrn-mic-btn" class="btn-secondary px-2.5 py-1 text-xs" title="Dictate with microphone">Mic</button>
                <button type="button" id="jrn-pin-btn" title="Pin this entry to the top of your journal list" class="${active.pinned ? 'btn-habit-go' : 'btn-secondary'} px-2.5 py-1 text-xs">${active.pinned ? '★ Pinned' : 'Pin'}</button>
                <button type="button" id="jrn-copy-btn" class="btn-icon p-1.5" title="Copy entry as Markdown">${ICONS.copy}</button>
                <button type="button" id="jrn-zen-btn" class="btn-icon p-1.5 ${zen ? 'text-[var(--amber)]' : ''}" title="${zen ? 'Exit focus write mode' : 'Expand focus write mode'}">${ICONS.expand}</button>
                <button type="button" id="jrn-del-btn" class="btn-icon btn-icon-danger p-1.5" title="Delete entry">${ICONS.trash}</button>
              </div>
            </div>

            <!-- Templates Strip -->
            <div class="flex items-center gap-1.5 overflow-x-auto scroll-thin pb-0.5">
              <span class="mono text-[9.5px] uppercase tracking-wider text-[var(--text-dim)] shrink-0 mr-1">Templates:</span>
              ${JOURNAL_TEMPLATES.map((t) => `
                <button type="button" data-jrn-tpl="${t.id}" title="Insert ${esc(t.label)} template" class="px-2 py-0.5 rounded text-[10.5px] mono border border-[var(--line)] text-[var(--text-sec)] hover:border-[var(--amber-line)] hover:text-[var(--amber)] cursor-pointer whitespace-nowrap shrink-0 transition">${esc(t.label)}</button>
              `).join('')}
            </div>

            <!-- Title -->
            <input id="jrn-title" value="${esc(active.title || '')}" maxlength="160" placeholder="Give this entry a title..." class="w-full bg-transparent display text-2xl font-bold text-[var(--text)] focus:outline-none placeholder:text-[var(--text-dim)]/60" />

            <!-- Mood + Tags -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1 flex-wrap">
                ${JOURNAL_MOODS.map((m) => `
                  <button type="button" data-jrn-mood="${m.id}" title="Tag this entry’s mood as ${esc(m.label)}" class="mood-btn ${active.mood === m.id ? 'on' : ''}">${esc(m.label)}</button>
                `).join('')}
              </div>
              <input id="jrn-tags" value="${esc((active.tags || []).join(', '))}" placeholder="tags: work, lesson, ramadan" class="field px-2.5 py-1 text-[11px] mono w-full sm:w-52" />
            </div>

            <!-- Main Writing Canvas -->
            <textarea id="jrn-body" rows="${zen ? 20 : 14}" maxlength="20000" placeholder="Write everything freely — wins, worries, lessons, prayers, plans, ideas, unfinished thoughts. Nobody else reads this." class="field w-full p-4 text-[14.5px] leading-relaxed resize-y min-h-[280px] focus:border-[var(--amber-line)]">${esc(active.body || '')}</textarea>

            <!-- Footer Metadata -->
            <div class="flex flex-wrap items-center justify-between gap-2 mono text-[10.5px] text-[var(--text-dim)] pt-1">
              <span id="jrn-save-status">Autosaves as you type</span>
              <span id="jrn-metrics">${activeWords} word${activeWords === 1 ? '' : 's'} · ${String(active.body || '').length.toLocaleString()} chars · ~${readMin} min read</span>
            </div>
          ` : `
            <div class="py-16 text-center space-y-4">
              <div class="w-12 h-12 rounded-xl mx-auto flex items-center justify-center border border-[var(--amber-line)] bg-[var(--amber-soft)] text-[var(--amber)]">${ICONS.journal || ICONS.edit}</div>
              <div class="space-y-1">
                <h2 class="display text-xl font-bold text-[var(--text)]">Your private journal</h2>
                <p class="text-sm text-[var(--text-dim)] max-w-md mx-auto">A single calm place for daily logs, late-night brain dumps, gratitude, Deen reflections, wins, and honest resets.</p>
              </div>
              <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button type="button" id="jrn-empty-new" class="btn-primary px-4 py-2 text-xs">Write First Entry</button>
                ${JOURNAL_TEMPLATES.slice(0, 3).map((t) => `
                  <button type="button" data-jrn-tpl-new="${t.id}" class="btn-secondary px-3 py-2 text-xs">${esc(t.label)}</button>
                `).join('')}
              </div>
            </div>
          `}
        </section>
      </div>
    </div>
  `;
}
