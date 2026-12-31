// Victory Archive view + Guided Morning Briefing, Evening Debrief, and Overdue Triage modals.

export function renderArchiveView(state, esc, ICONS) {
  const archived = [...(state.meta?.archivedTodos || [])].sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const groups = new Map();
  for (const t of archived) {
    const month = (t.completedAt || 'Unknown').slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(t);
  }
  const totalFocus = archived.reduce((s, t) => s + Number(t.focusMins || 0), 0);

  return `
    <section class="panel p-5 space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Victory Archive</h2>
          <p class="text-xs text-[var(--text-muted)]">Permanent log of everything you shipped across 2027.</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="chip" style="color:var(--ok);border-color:var(--ok);">${archived.length} shipped</span>
          <span class="chip">${(totalFocus / 60).toFixed(1)}h focused</span>
        </div>
      </div>

      ${archived.length ? [...groups.entries()].map(([month, items]) => `
        <div class="space-y-1.5">
          <p class="mono text-[10.5px] uppercase tracking-wider text-[var(--amber)]">${esc(month)} · ${items.length} closed</p>
          ${items.map((t) => `
            <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="text-[var(--ok)] shrink-0">${ICONS.check}</span>
                <span class="font-medium text-[var(--text)] truncate">${esc(t.title)}</span>
                <span class="chip">${esc(t.category || 'Life')}</span>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="mono text-[10.5px] text-[var(--text-dim)]">${esc(t.completedAt || '')}</span>
                <button data-restore-archive="${t.id}" title="Restore this task back to active Tasks" class="btn-util px-2 py-0.5 text-[10px]">Restore</button>
              </div>
            </div>
          `).join('')}
        </div>
      `).join('') : `<div class="panel-inset p-10 text-center text-xs text-[var(--text-dim)] mono">Archive is empty. Use "Clear done" on List & Board to permanently archive finished tasks here instead of losing them.</div>`}
    </section>
  `;
}

export function openMorningBriefing({ state, todayKey, esc, openModal, sync, render, toast }) {
  const openToday = state.todos.filter((t) => !t.completed && (!t.dueDate || t.dueDate <= todayKey)).slice(0, 6);
  const mood = (state.meta?.moodLog || {})[todayKey] || 'steady';
  openModal({
    title: `Morning Briefing — ${todayKey}`,
    submitLabel: 'Lock Day & Auto-Slot',
    maxWidth: 'max-w-lg',
    bodyHtml: `
      <p class="text-xs text-[var(--text-sec)]">90 seconds. Pick your readiness, select up to 3 mission-critical tasks, and slot them cleanly into your morning.</p>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Current Readiness
        <select name="mood" class="field w-full px-3 py-2 text-xs mt-1">
          ${[['locked', 'Locked In'], ['sharp', 'Sharp'], ['steady', 'Steady'], ['tired', 'Tired'], ['low', 'Low Energy']].map(([v, l]) => `<option value="${v}" ${mood === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </label>
      <div class="space-y-1.5">
        <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Choose Top Tasks to Auto-Slot (starting 09:00)</p>
        ${openToday.length ? openToday.map((t, i) => `
          <label class="panel-inset px-3 py-2 flex items-center gap-2.5 text-xs cursor-pointer">
            <input type="checkbox" name="pick" value="${esc(t.id)}" ${i < 3 ? 'checked' : ''} />
            <span class="flex-1 text-[var(--text)]">${esc(t.title)}</span>
            <span class="mono text-[10px] text-[var(--text-dim)]">~${t.estMins || 60}m</span>
          </label>
        `).join('') : `<p class="mono text-xs text-[var(--text-dim)]">No open tasks due today.</p>`}
      </div>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">One Intention for Today
        <input name="intention" value="${esc((state.meta?.dailyJournal || {})[todayKey] || '')}" placeholder="e.g. Ship before checking social media." class="field w-full px-3 py-2 text-xs mt-1" />
      </label>
    `,
    onSubmit: async (fd) => {
      const mLog = { ...(state.meta?.moodLog || {}), [todayKey]: String(fd.get('mood') || 'steady') };
      const jMap = { ...(state.meta?.dailyJournal || {}) };
      const intention = String(fd.get('intention') || '').trim();
      if (intention) jMap[todayKey] = intention;
      const picks = fd.getAll('pick').map(String).slice(0, 3);
      const tMap = { ...(state.meta?.timeBlocks || {}) };
      const curList = [...(tMap[todayKey] || [])];
      let cursorMin = 540;
      for (const id of picks) {
        const t = state.todos.find((x) => x.id === id);
        if (!t || curList.some((b) => b.todoId === id)) continue;
        const dur = Math.max(30, Math.min(180, Number(t.estMins || 60)));
        curList.push({ id: `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, title: t.title, startMin: cursorMin, durationMins: dur, category: t.category === 'Health' ? 'Health' : t.category === 'Reading' ? 'Reading' : 'Deep Work', todoId: t.id, habitId: '', done: false });
        cursorMin = Math.min(1320, cursorMin + dur + 15);
      }
      tMap[todayKey] = curList;
      state.meta = { ...(state.meta || {}), moodLog: mLog, dailyJournal: jMap, timeBlocks: tMap };
      render();
      await sync.send('PATCH', '/api/meta', { moodLog: mLog, dailyJournal: jMap, timeBlocks: tMap }, state);
      toast(`Day locked — ${picks.length} block(s) slotted`, { tone: 'ok' });
    }
  });
}

export function openEveningDebrief({ state, todayKey, tmrKey, esc, openModal, sync, render, toast }) {
  const unfinished = state.todos.filter((t) => !t.completed && (!t.dueDate || t.dueDate <= todayKey));
  openModal({
    title: `Evening Debrief — ${todayKey}`,
    submitLabel: 'Seal Day & Roll Over',
    maxWidth: 'max-w-lg',
    bodyHtml: `
      <p class="text-xs text-[var(--text-sec)]">Close the loop cleanly. Roll unfinished tasks to tomorrow so nothing drags as silent guilt.</p>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">One Line Summary of Today
        <input name="line" value="${esc((state.meta?.dailyJournal || {})[todayKey] || '')}" placeholder="What moved the needle today?" class="field w-full px-3 py-2 text-xs mt-1" />
      </label>
      <label class="inline-flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
        <input type="checkbox" name="rollover" checked /> Roll over ${unfinished.length} unfinished task(s) to tomorrow (${tmrKey})
      </label>
      <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Tomorrow’s #1 Priority (Optional)
        <input name="tmrTop" placeholder="e.g. Finish onboarding polish before 11am" class="field w-full px-3 py-2 text-xs mt-1" />
      </label>
    `,
    onSubmit: async (fd) => {
      const line = String(fd.get('line') || '').trim();
      if (line) {
        const jMap = { ...(state.meta?.dailyJournal || {}), [todayKey]: line };
        state.meta = { ...(state.meta || {}), dailyJournal: jMap };
        await sync.send('PATCH', '/api/meta', { dailyJournal: jMap }, state);
      }
      if (fd.get('rollover') === 'on') {
        for (const t of unfinished) {
          t.dueDate = tmrKey;
          await sync.send('PATCH', `/api/todos/${t.id}`, { dueDate: tmrKey }, state);
        }
      }
      const tmrTop = String(fd.get('tmrTop') || '').trim();
      if (tmrTop) {
        const doc = { id: `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, title: tmrTop, category: 'App', priority: 'critical', status: 'todo', recurrence: 'none', dueDate: tmrKey, dueTime: '', completed: false, focusMins: 0, estMins: 60, subtasks: [], notes: 'Locked from Evening Debrief', createdAt: todayKey };
        state.todos.unshift(doc);
        await sync.send('POST', '/api/todos', doc, state);
      }
      render();
      toast('Evening debrief sealed. Rest up.', { tone: 'ok' });
    }
  });
}

export function openOverdueTriage({ state, todayKey, tmrKey, nextWeekKey, esc, openModal, sync, render, toast }) {
  const overdue = state.todos.filter((t) => !t.completed && t.dueDate && t.dueDate < todayKey);
  if (!overdue.length) { toast('Zero overdue tasks. Clean slate.', { tone: 'ok' }); return; }
  openModal({
    title: `Triage Overdue (${overdue.length})`,
    submitLabel: 'Apply Decisions',
    maxWidth: 'max-w-lg',
    bodyHtml: `
      <p class="text-xs text-[var(--text-sec)]">Decide once for every overdue task — zero zombie backlog.</p>
      <div class="space-y-2 max-h-[50vh] overflow-y-auto scroll-thin">
        ${overdue.map((t) => `
          <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <p class="font-medium text-[var(--text)] truncate">${esc(t.title)}</p>
              <p class="mono text-[10px] text-[var(--crimson)]">Due ${esc(t.dueDate)}</p>
            </div>
            <select name="ov_${esc(t.id)}" class="field px-2 py-1 text-xs shrink-0">
              <option value="today">Today</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="nextweek">Next Week</option>
              <option value="drop">Drop</option>
            </select>
          </div>
        `).join('')}
      </div>
    `,
    onSubmit: async (fd) => {
      let dropped = 0, moved = 0;
      for (const t of overdue) {
        const act = String(fd.get(`ov_${t.id}`) || 'today');
        if (act === 'drop') {
          state.todos = state.todos.filter((x) => x.id !== t.id);
          await sync.send('DELETE', `/api/todos/${t.id}`, undefined, state);
          dropped += 1;
        } else {
          t.dueDate = act === 'tomorrow' ? tmrKey : act === 'nextweek' ? nextWeekKey : todayKey;
          await sync.send('PATCH', `/api/todos/${t.id}`, { dueDate: t.dueDate }, state);
          moved += 1;
        }
      }
      render();
      toast(`Triaged: ${moved} rescheduled, ${dropped} dropped`, { tone: 'ok' });
    }
  });
}
