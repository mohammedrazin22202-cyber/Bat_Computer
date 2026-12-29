// Smart natural-language parser for CLEAR YOUR HEAD + schedule overlap lane layout.
// Pure ES module (zero DOM dependency) so it runs identically in browser and Node tests.

const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
};
const WEEKDAYS = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };

function fmtIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addD(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

export function parseTimeToMin(raw) {
  const m = String(raw || '').match(/(?:^|\s)(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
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

export function parseDurationMins(raw) {
  const hm = String(raw || '').match(/\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  if (hm) return Math.max(15, Math.min(480, Math.round(Number(hm[1]) * 60)));
  const mm = String(raw || '').match(/\b(\d{2,3})\s*(?:m|min|mins|minute|minutes)\b/i);
  if (mm) return Math.max(15, Math.min(480, Math.round(Number(mm[1]))));
  return null;
}

export function parseRecurrence(raw) {
  const low = String(raw || '').toLowerCase();
  if (/\b(every\s+weekday|weekdays|mon-fri|m-f)\b/.test(low)) return 'weekdays';
  if (/\b(every\s+week|weekly)\b/.test(low)) return 'weekly';
  if (/\b(every\s+day|everyday|daily)\b/.test(low)) return 'daily';
  return 'none';
}

export function parsePriority(raw) {
  if (/!(urgent|critical|p0|asap)\b|\b(urgent|asap|critical)\b/i.test(raw)) return 'critical';
  if (/!(high|p1)\b/i.test(raw)) return 'high';
  return 'standard';
}

export function parseDateFromText(raw, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const low = String(raw || '').toLowerCase();
  if (/\b(tomorrow|tmr|tmrw)\b/.test(low)) return { date: fmtIso(addD(today, 1)), token: 'tomorrow' };
  if (/\btoday\b/.test(low)) return { date: fmtIso(today), token: 'today' };

  const md = low.match(/\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})\b/);
  if (md) {
    const mon = MONTHS[md[1]];
    const day = Number(md[2]);
    let yr = today.getFullYear();
    const cand = new Date(yr, mon, day);
    if (cand < today) cand.setFullYear(yr + 1);
    return { date: fmtIso(cand), token: md[0] };
  }

  const wd = low.match(/\b(?:on\s+|next\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/);
  if (wd) {
    const targetDow = WEEKDAYS[wd[1]];
    let diff = (targetDow - today.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    return { date: fmtIso(addD(today, diff)), token: wd[0] };
  }
  return { date: fmtIso(today), token: '' };
}

export function inferCategory(text) {
  const s = String(text || '').toLowerCase();
  if (/gym|run|workout|stretch|walk|yoga|cardio|lift|marathon/.test(s)) return 'Health';
  if (/read|book|study|course|paper|pages/.test(s)) return 'Reading';
  if (/call|zoom|meet|email|admin|bill|tax|dentist|invoice/.test(s)) return 'Admin';
  return 'Deep Work';
}

export function parseBrainDumpItem(part, ctx = {}) {
  const now = ctx.now || new Date();
  const goals = ctx.goals || [];
  const raw = String(part || '').trim();
  const low = raw.toLowerCase();
  if (!raw) return null;

  // Goal hashtag (#app, #run, #book)
  let goalId = '';
  let goalLabel = '';
  const tagMatch = raw.match(/#([a-z0-9_-]+)/i);
  if (tagMatch) {
    const kw = tagMatch[1].toLowerCase();
    const hit = goals.find((g) => (g.title || '').toLowerCase().includes(kw) || (g.category || '').toLowerCase().includes(kw) || (g.kind || '').toLowerCase().includes(kw));
    if (hit) { goalId = hit.id; goalLabel = hit.title; }
  }

  // 1. Note / Idea / Journal
  const noteMatch = raw.match(/^(idea|note|journal|book|workout|meeting|quote|thought)\s*:\s*(.+)$/i);
  if (noteMatch) {
    const tagMap = { idea: 'Idea', note: 'Idea', thought: 'Idea', quote: 'Idea', journal: 'Journal', book: 'Book', workout: 'Workout', meeting: 'Meeting' };
    const text = noteMatch[2].trim();
    return { kind: 'note', title: text.slice(0, 60), body: text, tag: tagMap[noteMatch[1].toLowerCase()] || 'Idea', badge: `Note · ${tagMap[noteMatch[1].toLowerCase()] || 'Idea'}` };
  }

  // 2. Grocery
  if (/^(buy|get|pick up|grab|grocery|groceries)\b/i.test(raw) || /\b(milk|eggs|bread|oats?|protein|bananas?|apples?|spinach|yogurt|chicken|rice|coffee|beans|electrolytes|onions?|tomatoes?|avocados?)\b/i.test(low)) {
    const cleanName = raw.replace(/^(buy|get|pick up|grab|groceries?:?)\s+/i, '').trim();
    const category = /egg|chicken|meat|fish|protein/i.test(cleanName) ? 'Protein' : /milk|yogurt|cheese/i.test(cleanName) ? 'Dairy' : /apple|banana|spinach|onion|tomato|avocado/i.test(cleanName) ? 'Produce' : /coffee|water|electrolyte/i.test(cleanName) ? 'Drinks' : 'Pantry';
    return { kind: 'grocery', name: cleanName, category, badge: `Grocery · ${category}` };
  }

  // 3. Habit quick log
  if (/\b(drank water|water done|gym done|worked out|read done|slept)\b/i.test(low)) {
    const numMatch = low.match(/(\d+(?:\.\d+)?)/);
    const key = /water/.test(low) ? 'water' : /gym|worked out/.test(low) ? 'gym' : /read/.test(low) ? 'read' : 'sleep';
    return { kind: 'habit', habitKey: key, value: numMatch ? Number(numMatch[1]) : null, badge: `Habit · ${key}${numMatch ? ` ${numMatch[1]}` : ''}` };
  }

  // Shared modifiers
  const durationMins = parseDurationMins(raw);
  const recurrence = parseRecurrence(raw);
  const priority = parsePriority(raw);
  const { date: dueDate } = parseDateFromText(raw, now);
  const timeMin = parseTimeToMin(raw);

  const clean = raw
    .replace(/#[a-z0-9_-]+/ig, '')
    .replace(/!(urgent|critical|high|p0|p1|asap)\b/ig, '')
    .replace(/\b(every\s+weekday|every\s+week|every\s+day|everyday|weekdays|weekly|daily|mon-fri|m-f)\b/ig, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/ig, '')
    .replace(/\b(at\s+)?\d{1,2}(:\d{2})?\s*(am|pm)\b/ig, '')
    .replace(/\b(at\s+)?\d{1,2}:\d{2}\b/ig, '')
    .replace(/\b(tomorrow|tmr|tmrw|today)\b/ig, '')
    .replace(/\b(on\s+|next\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/ig, '')
    .replace(/\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+\d{1,2}\b/ig, '')
    .replace(/\b(urgent|asap|critical)\b/ig, '')
    .replace(/\s+/g, ' ')
    .trim() || raw;

  // 4. Time block when explicit time is present
  if (timeMin !== null) {
    const startMin = Math.max(360, Math.min(1380, Math.floor(timeMin / 15) * 15));
    const dur = durationMins || 60;
    const hh = String(Math.floor(startMin / 60)).padStart(2, '0');
    const mm = String(startMin % 60).padStart(2, '0');
    return {
      kind: 'block',
      title: clean,
      date: dueDate,
      startMin,
      durationMins: dur,
      category: inferCategory(clean),
      goalId,
      badge: `Block ${hh}:${mm} · ${dur}m`
    };
  }

  // 5. Task default
  return {
    kind: 'task',
    title: clean,
    dueDate,
    priority,
    recurrence,
    estMins: durationMins || 0,
    category: inferCategory(clean) === 'Deep Work' ? 'App' : inferCategory(clean),
    goalId,
    goalLabel,
    badge: `Task${priority !== 'standard' ? ` · ${priority}` : ''}${recurrence !== 'none' ? ` · ${recurrence}` : ''}${durationMins ? ` · ${durationMins}m` : ''}${goalLabel ? ` · #${tagMatch[1]}` : ''}`
  };
}

export function parseBrainDump(raw, ctx = {}) {
  return String(raw || '').split(/[\n,;]+/).map((s) => parseBrainDumpItem(s, ctx)).filter(Boolean);
}

// Compute side-by-side non-overlapping lanes + conflict flags for schedule blocks.
export function layoutOverlapLanes(blocks) {
  const sorted = [...(blocks || [])].sort((a, b) => Number(a.startMin) - Number(b.startMin) || Number(b.durationMins) - Number(a.durationMins));
  const placed = [];
  let cluster = [];
  let clusterEnd = -1;

  function flushCluster() {
    if (!cluster.length) return;
    const laneEnds = [];
    const assignments = cluster.map((blk) => {
      let lane = laneEnds.findIndex((end) => end <= Number(blk.startMin));
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(0); }
      laneEnds[lane] = Number(blk.startMin) + Math.max(15, Number(blk.durationMins || 60));
      return { block: blk, col: lane };
    });
    const cols = laneEnds.length;
    assignments.forEach((a) => placed.push({ ...a, cols, conflict: cols > 1 }));
    cluster = [];
    clusterEnd = -1;
  }

  for (const blk of sorted) {
    const start = Number(blk.startMin);
    const end = start + Math.max(15, Number(blk.durationMins || 60));
    if (cluster.length && start >= clusterEnd) flushCluster();
    cluster.push(blk);
    if (end > clusterEnd) clusterEnd = end;
  }
  flushCluster();
  return placed;
}
