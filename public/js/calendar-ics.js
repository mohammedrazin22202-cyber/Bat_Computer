// Pure ES module: .ics Calendar Import/Export + Energy-Aware "Auto-Plan My Day" Scheduler.

function pad(n) { return String(n).padStart(2, '0'); }

function parseIcsDate(raw) {
  const m = String(raw || '').match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  const [, yy, mo, dd, hh, mm, ss, isZ] = m;
  if (hh === undefined) return { date: `${yy}-${mo}-${dd}`, min: 540, allDay: true };
  if (isZ) {
    const dt = new Date(Date.UTC(Number(yy), Number(mo) - 1, Number(dd), Number(hh), Number(mm), Number(ss || 0)));
    return { date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`, min: dt.getHours() * 60 + dt.getMinutes(), allDay: false };
  }
  return { date: `${yy}-${mo}-${dd}`, min: Number(hh) * 60 + Number(mm), allDay: false };
}

export function parseIcsEvents(icsText) {
  const events = [];
  const rawEvents = String(icsText || '').replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1);
  for (const chunk of rawEvents) {
    const body = chunk.split('END:VEVENT')[0] || '';
    const get = (key) => {
      const m = body.match(new RegExp(`^${key}(?:;[^:]*)?:(.+)$`, 'm'));
      return m ? m[1].trim() : '';
    };
    const title = get('SUMMARY').replace(/\\,/g, ',').replace(/\\n/g, ' ');
    const st = parseIcsDate(get('DTSTART'));
    const en = parseIcsDate(get('DTEND'));
    if (!title || !st || st.allDay) continue;
    const durationMins = en && en.date === st.date ? Math.max(15, Math.min(480, en.min - st.min)) : 60;
    const startMin = Math.max(360, Math.min(1380, st.min));
    events.push({ date: st.date, title: title.slice(0, 140), startMin, durationMins, category: 'Admin' });
  }
  return events;
}

export function exportBlocksToIcs(timeBlocks) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Batcomputer//2027 Planner//EN'];
  for (const [dk, arr] of Object.entries(timeBlocks || {})) {
    const [yy, mo, dd] = dk.split('-');
    for (const b of arr || []) {
      const sh = Math.floor(Number(b.startMin) / 60), sm = Number(b.startMin) % 60;
      const endMin = Number(b.startMin) + Number(b.durationMins || 60);
      const eh = Math.floor(endMin / 60), em = endMin % 60;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${b.id}@batcomputer.local`,
        `DTSTART:${yy}${mo}${dd}T${pad(sh)}${pad(sm)}00`,
        `DTEND:${yy}${mo}${dd}T${pad(Math.min(23, eh))}${pad(eh >= 24 ? 59 : em)}00`,
        `SUMMARY:${String(b.title || '').replace(/[\r\n,;]/g, ' ')}`,
        `CATEGORIES:${String(b.category || 'Deep Work')}`,
        'END:VEVENT'
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// Energy-Aware "Auto-Plan My Day": packs unscheduled tasks into open gaps without overlapping.
export function autoPlanDay({ dateKey, tasks, existingBlocks, dayStartMin = 540, dayEndMin = 1320 }) {
  const busy = (existingBlocks || []).map((b) => [Number(b.startMin), Number(b.startMin) + Math.max(15, Number(b.durationMins || 60))]);
  const scheduledIds = new Set((existingBlocks || []).map((b) => b.todoId).filter(Boolean));
  const candidates = (tasks || [])
    .filter((t) => !t.completed && !scheduledIds.has(t.id) && (!t.dueDate || t.dueDate <= dateKey))
    .sort((a, b) => {
      const pr = { critical: 0, high: 1, standard: 2 };
      return (pr[a.priority] ?? 2) - (pr[b.priority] ?? 2);
    });

  const fits = (start, dur) => {
    const end = start + dur;
    if (start < dayStartMin || end > dayEndMin) return false;
    return !busy.some(([s, e]) => start < e && end > s);
  };

  const added = [];
  for (const t of candidates) {
    const dur = Math.max(30, Math.min(180, Number(t.estMins || (t.energy === 'shallow' ? 30 : 60))));
    // Match preferred window by energy tag
    const prefStart = t.energy === 'deep' ? 540 : t.energy === 'physical' ? 1020 : 780;
    let slot = null;
    for (let m = prefStart; m <= dayEndMin - dur; m += 15) {
      if (fits(m, dur)) { slot = m; break; }
    }
    if (slot === null) {
      for (let m = dayStartMin; m <= dayEndMin - dur; m += 15) {
        if (fits(m, dur)) { slot = m; break; }
      }
    }
    if (slot === null) continue;
    busy.push([slot, slot + dur]);
    added.push({
      id: `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: t.title,
      startMin: slot,
      durationMins: dur,
      category: t.energy === 'physical' ? 'Health' : t.energy === 'shallow' ? 'Admin' : 'Deep Work',
      todoId: t.id,
      habitId: '',
      done: false
    });
  }
  return added;
}
