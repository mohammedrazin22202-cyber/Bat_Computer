// Automated Contingency Protocol Engine (Batcomputer Tower-of-Babel Override System).
// Pure functions previewProtocol() and executeProtocol() run identically in browser and Node tests.

function addDaysKey(dk, days) {
  const [y, m, d] = dk.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export const DEFAULT_PROTOCOLS = [
  {
    id: 'proto-headache',
    name: 'Headache / Migraine',
    trigger: 'Throbbing headache, eye strain, or light sensitivity',
    note: 'Drink water, dim the screen (Night Watch ON), step away from bright screens, and rest in a quiet room.',
    severity: 'crimson',
    actions: {
      reschedule: 'standard', moveDays: 1, floorMode: true, exitFloorMode: false,
      freezeStreak: false, nightWatch: true, stopFocus: true, logWater: true,
      setMood: 'tired', addBlockTitle: 'Rest & Dark Room Recovery', addBlockMins: 60, addBlockCategory: 'Personal'
    }
  },
  {
    id: 'proto-low-energy',
    name: 'Low Energy / Burnout',
    trigger: 'Drained, foggy, zero willpower to start',
    note: 'Switch to minimum viable floors. Protect the chain, finish just your #1 objective, and recover guilt-free.',
    severity: 'amber',
    actions: {
      reschedule: 'standard_high', moveDays: 1, floorMode: true, exitFloorMode: false,
      freezeStreak: false, nightWatch: false, stopFocus: false, logWater: true,
      setMood: 'low', addBlockTitle: '20m Walk Outside', addBlockMins: 20, addBlockCategory: 'Health'
    }
  },
  {
    id: 'proto-sick',
    name: 'Sick / Fever Day',
    trigger: 'Illness, fever, or body demanding full rest',
    note: 'Streak frozen. Zero guilt. Healing IS the mission today.',
    severity: 'crimson',
    actions: {
      reschedule: 'all', moveDays: 1, floorMode: true, exitFloorMode: false,
      freezeStreak: true, nightWatch: true, stopFocus: true, logWater: true,
      setMood: 'low', addBlockTitle: 'Full Rest & Fluids', addBlockMins: 120, addBlockCategory: 'Personal'
    }
  },
  {
    id: 'proto-travel',
    name: 'Travel / Transit Day',
    trigger: 'Flights, long drives, or disrupted schedule',
    note: 'Streak protected. Focus only on Reading, Water, and Salah while in transit.',
    severity: 'amber',
    actions: {
      reschedule: 'non_critical', moveDays: 1, floorMode: true, exitFloorMode: false,
      freezeStreak: true, nightWatch: false, stopFocus: false, logWater: true,
      setMood: 'steady', addBlockTitle: '', addBlockMins: 0, addBlockCategory: 'Personal'
    }
  },
  {
    id: 'proto-zero-time',
    name: 'Zero-Time Emergency',
    trigger: 'Unexpected crisis blew up your whole day',
    note: 'Keep only Critical urgent tasks alive. Everything else shifts to tomorrow automatically.',
    severity: 'crimson',
    actions: {
      reschedule: 'non_critical', moveDays: 1, floorMode: true, exitFloorMode: false,
      freezeStreak: false, nightWatch: false, stopFocus: false, logWater: false,
      setMood: 'steady', addBlockTitle: 'Rapid Reset & Triage', addBlockMins: 15, addBlockCategory: 'Admin'
    }
  },
  {
    id: 'proto-comeback',
    name: 'Full Comeback (Lock-In)',
    trigger: 'Rested, clear head, ready to attack the day',
    note: 'Floor Mode lifted. Streak unfrozen. Standard lighting restored. Execute.',
    severity: 'calm',
    actions: {
      reschedule: 'none', moveDays: 1, floorMode: false, exitFloorMode: true,
      freezeStreak: false, nightWatch: false, stopFocus: false, logWater: false,
      setMood: 'locked', addBlockTitle: 'Deep Work Sprint', addBlockMins: 90, addBlockCategory: 'Deep Work'
    }
  }
];

function shouldMoveTodo(t, rule, todayKey) {
  if (!t || t.completed) return false;
  if (t.dueDate && t.dueDate > todayKey) return false;
  if (rule === 'all') return true;
  if (rule === 'standard') return (t.priority || 'standard') === 'standard';
  if (rule === 'standard_high') return t.priority === 'standard' || t.priority === 'high' || !t.priority;
  if (rule === 'non_critical') return t.priority !== 'critical';
  return false;
}

export function previewProtocol(protocol, state, todayKey) {
  const a = protocol?.actions || {};
  const targetDate = addDaysKey(todayKey, Number(a.moveDays || 1));
  const todosToMove = a.reschedule && a.reschedule !== 'none'
    ? (state.todos || []).filter((t) => shouldMoveTodo(t, a.reschedule, todayKey))
    : [];
  const effects = [];
  if (a.reschedule && a.reschedule !== 'none') {
    effects.push(`Move ${todosToMove.length} task(s) (${a.reschedule.replace('_', '+')}) → ${targetDate}`);
  }
  if (a.floorMode) effects.push('Enable Floor Mode (minimum targets)');
  if (a.exitFloorMode) effects.push('Restore full targets (exit Floor Mode)');
  if (a.freezeStreak) effects.push(`Freeze streak for ${todayKey}`);
  if (a.nightWatch) effects.push('Enable Night Watch (dimmed red-light screen)');
  if (a.stopFocus) effects.push('Pause active Focus Timer');
  if (a.logWater) effects.push('Log +0.5L Water');
  if (a.setMood) effects.push(`Log mood: ${a.setMood}`);
  if (a.addBlockTitle && Number(a.addBlockMins) > 0) effects.push(`Add "${a.addBlockTitle}" (${a.addBlockMins}m)`);
  return { targetDate, todosToMove, effects };
}

export function applyProtocolToState(protocol, state, todayKey, nowMin = 660) {
  const a = protocol?.actions || {};
  const prev = previewProtocol(protocol, state, todayKey);
  const movedTodos = [];

  for (const t of prev.todosToMove) {
    movedTodos.push({ id: t.id, oldDueDate: t.dueDate || '' });
    t.dueDate = prev.targetDate;
  }

  state.meta = state.meta || {};
  const metaSnap = {
    floorModeDate: state.meta.floorModeDate || '',
    freezeDates: [...(state.meta.freezeDates || [])],
    moodLog: { ...(state.meta.moodLog || {}) },
    timeBlocks: JSON.parse(JSON.stringify(state.meta.timeBlocks || {}))
  };

  if (a.floorMode) state.meta.floorModeDate = todayKey;
  if (a.exitFloorMode && state.meta.floorModeDate === todayKey) state.meta.floorModeDate = '';
  if (a.freezeStreak) {
    const s = new Set(state.meta.freezeDates || []);
    s.add(todayKey);
    state.meta.freezeDates = [...s].sort();
  }
  if (a.setMood) {
    state.meta.moodLog = { ...(state.meta.moodLog || {}), [todayKey]: a.setMood };
  }

  let addedBlock = null;
  if (a.addBlockTitle && Number(a.addBlockMins) > 0) {
    const startMin = Math.max(360, Math.min(1380, Math.round(nowMin / 15) * 15));
    addedBlock = {
      id: `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: a.addBlockTitle,
      startMin,
      durationMins: Number(a.addBlockMins),
      category: a.addBlockCategory || 'Personal',
      todoId: '',
      habitId: '',
      done: false
    };
    const map = { ...(state.meta.timeBlocks || {}) };
    map[todayKey] = [...(map[todayKey] || []), addedBlock];
    state.meta.timeBlocks = map;
  }

  const summary = prev.effects.join(' · ') || 'Protocol triggered';
  state.meta.protocolLog = [
    { id: `plog-${Date.now().toString(36)}`, protocolId: protocol.id, name: protocol.name, date: todayKey, at: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }), summary },
    ...(state.meta.protocolLog || [])
  ].slice(0, 120);

  return { movedTodos, metaSnap, addedBlock, summary };
}

export function renderProtocolsView({ state, todayKey, hasRevert, esc, ICONS }) {
  const protocols = state.meta?.protocols?.length ? state.meta.protocols : DEFAULT_PROTOCOLS;
  const log = state.meta?.protocolLog || [];
  const sevStyle = {
    crimson: { border: 'var(--crimson)', tag: 'var(--crimson)' },
    amber: { border: 'var(--amber)', tag: 'var(--amber)' },
    calm: { border: 'var(--ok)', tag: 'var(--ok)' }
  };

  return `
    <div class="space-y-4 fade-in">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold">Contingency Protocols</h2>
          <p class="text-xs text-[var(--text-muted)]">One-click automated overrides for headaches, low energy, sickness, travel, or crises. Full preview & revert.</p>
        </div>
        <div class="flex items-center gap-2">
          ${hasRevert ? `<button id="btn-revert-proto" class="btn-secondary px-3 py-1.5 text-xs">Revert Last Protocol</button>` : ''}
          <button id="btn-new-proto" class="btn-primary px-3 py-1.5 text-xs">+ Custom Protocol</button>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        ${protocols.map((p) => {
          const s = sevStyle[p.severity] || sevStyle.amber;
          const prev = previewProtocol(p, state, todayKey);
          return `
            <article class="panel p-4 flex flex-col justify-between gap-3" style="border-top:2.5px solid ${s.border};">
              <div class="space-y-2">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="mono text-[9.5px] uppercase tracking-wider" style="color:${s.tag};">Override Protocol</p>
                    <h3 class="display text-base font-bold text-[var(--text)] mt-0.5">${esc(p.name)}</h3>
                  </div>
                  ${!p.id.startsWith('proto-') || protocols.length > 1 ? `<button data-del-proto="${p.id}" class="btn-icon btn-icon-danger p-1 shrink-0" title="Delete protocol">${ICONS.x}</button>` : ''}
                </div>
                <p class="text-xs text-[var(--text-dim)] italic">IF: ${esc(p.trigger)}</p>
                <ul class="space-y-1 pt-1 border-t border-[var(--line-soft)]">
                  ${prev.effects.map((ef) => `<li class="mono text-[10px] text-[var(--text-sec)]">→ ${esc(ef)}</li>`).join('') || `<li class="mono text-[10px] text-[var(--text-dim)]">No automated mutations</li>`}
                </ul>
              </div>
              <button data-run-proto="${p.id}" class="${p.severity === 'crimson' ? 'btn-danger' : p.severity === 'calm' ? 'btn-habit-go' : 'btn-primary'} w-full py-2 text-xs">Activate Protocol</button>
            </article>
          `;
        }).join('')}
      </div>

      <section class="panel p-4 space-y-2.5">
        <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Protocol Activation Log</h3>
        <div class="space-y-1.5 max-h-[200px] overflow-y-auto scroll-thin">
          ${log.slice(0, 12).map((l) => `
            <div class="panel-inset px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="min-w-0">
                <span class="font-semibold text-[var(--text)]">${esc(l.name)}</span>
                <span class="mono text-[10px] text-[var(--text-dim)] ml-2">${esc(l.date)} · ${esc(l.at)}</span>
              </div>
              <span class="mono text-[10px] text-[var(--amber)] truncate max-w-full">${esc(l.summary)}</span>
            </div>
          `).join('') || `<p class="mono text-xs text-[var(--text-dim)]">No contingency protocols triggered yet. Stay ready.</p>`}
        </div>
      </section>
    </div>
  `;
}
