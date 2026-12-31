// Shared date, formatting, escaping, icons, and mini SVG helpers.

export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseIso(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

export function getMonday(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return d;
}

export function getWeekKey(date) {
  return isoDate(getMonday(date));
}

export function getWeekDays(offset = 0) {
  const now = new Date();
  const mon = addDays(getMonday(now), offset * 7);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return labels.map((label, i) => {
    const dt = addDays(mon, i);
    return { label, date: dt, key: isoDate(dt), dayNum: dt.getDate(), isToday: isoDate(dt) === isoDate(now) };
  });
}

export function formatShortDate(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatLongDate(date) {
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseIso(dateStr) - start) / 86400000);
}

export function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatTimer(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export const BAT_PRINCIPLES = [
  'Discipline outlasts motivation.',
  'Preparation removes panic.',
  'No zero days.',
  'Control the controllable. Cut the noise.',
  'Every missed target reveals a flaw in the system.',
  'Do it tired. Do it anyway.',
  'One non-negotiable beats ten half-measures.'
];

export function dailyPrinciple() {
  const now = new Date();
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  return BAT_PRINCIPLES[dayOfYear % BAT_PRINCIPLES.length];
}

export function timeToCutoff(hour = 23, minute = 0) {
  const now = new Date();
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0);
  const diffMs = cutoff - now;
  if (diffMs <= 0) return { passed: true, label: 'PAST 23:00', hrs: 0, mins: 0 };
  const minsTotal = Math.floor(diffMs / 60000);
  const hrs = Math.floor(minsTotal / 60);
  const mins = minsTotal % 60;
  return { passed: false, label: `${String(hrs).padStart(2, '0')}H ${String(mins).padStart(2, '0')}M`, hrs, mins };
}

export function svgRing(pct, size = 60, stroke = 5, color = 'var(--accent)', label = null) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const off = c - (clamped / 100) * c;
  return `<div class="relative inline-flex items-center justify-center shrink-0" style="width:${size}px;height:${size}px;">
    <svg width="${size}" height="${size}" class="-rotate-90" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--border)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="transition:stroke-dashoffset 0.35s ease;"/>
    </svg>
    <span class="absolute mono font-semibold ${size >= 96 ? 'text-xl' : 'text-[11px]'}" style="color:var(--text);">${label ?? `${Math.round(clamped)}%`}</span>
  </div>`;
}

export function svgAreaChart(points, color = 'var(--accent)', height = 64) {
  if (!points || points.length < 2) return `<div class="h-14 flex items-center justify-center text-xs text-[var(--text-muted)]">Add 2+ entries for trend</div>`;
  const w = 260;
  const max = Math.max(1, ...points.map((p) => p.value));
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = height - 6 - ((p.value / max) * (height - 14));
    return [x, y];
  });
  const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w},${height} L0,${height} Z`;
  const [lx, ly] = coords[coords.length - 1];
  return `<svg viewBox="0 0 ${w} ${height}" class="w-full h-16" preserveAspectRatio="none">
    <path d="${area}" fill="${color}" opacity="0.14"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.5" fill="${color}"/>
  </svg>`;
}

// Sculpted Arkham Sovereign Batman silhouette (wide swept razor wings, 114 pts)
export const BAT_HALF = [
  [0, -14.5], [6.8, -14.5], [10.0, -33.5], [14.2, -13.0], [17.05, -12.32], [20.09, -12.52],
  [23.25, -13.58], [26.46, -15.5], [29.66, -18.26], [32.78, -21.86], [35.75, -26.28], [38.5, -31.5],
  [44.7, -30.11], [51.04, -28.93], [57.52, -27.98], [64.15, -27.28], [70.91, -26.82], [77.81, -26.62],
  [84.85, -26.7], [92.02, -27.06], [99.32, -27.7], [106.75, -28.65], [114.31, -29.91], [122.0, -31.5],
  [115.37, -27.15], [109.29, -22.8], [103.76, -18.45], [98.78, -14.1], [94.38, -9.75], [90.54, -5.4],
  [87.27, -1.05], [84.59, 3.3], [82.5, 7.65], [81.0, 12.0], [76.51, 8.24], [72.04, 5.6],
  [67.65, 4.06], [63.35, 3.59], [59.19, 4.17], [55.19, 5.78], [51.38, 8.38], [47.81, 11.97],
  [44.5, 16.5], [40.02, 13.19], [35.61, 11.17], [31.3, 10.35], [27.1, 10.62], [23.06, 11.86],
  [19.2, 13.98], [15.55, 16.86], [12.14, 20.41], [9.0, 24.5], [6.7, 27.84], [4.78, 30.87],
  [3.19, 33.62], [1.89, 36.13], [0.84, 38.41], [0.0, 40.5]
];

export const BAT_CONTOUR = (() => {
  const left = [];
  for (let i = BAT_HALF.length - 2; i >= 1; i--) left.push([-BAT_HALF[i][0], BAT_HALF[i][1]]);
  return BAT_HALF.concat(left);
})();

export const ICONS = {
  bat: `<svg viewBox="-126 -38 252 84" class="w-8 h-3.5" fill="currentColor" aria-hidden="true"><path d="M0.0,-14.5 L6.8,-14.5 L10.0,-33.5 L14.2,-13.0 L17.1,-12.3 L20.1,-12.5 L23.2,-13.6 L26.5,-15.5 L29.7,-18.3 L32.8,-21.9 L35.8,-26.3 L38.5,-31.5 L44.7,-30.1 L51.0,-28.9 L57.5,-28.0 L64.2,-27.3 L70.9,-26.8 L77.8,-26.6 L84.8,-26.7 L92.0,-27.1 L99.3,-27.7 L106.8,-28.6 L114.3,-29.9 L122.0,-31.5 L115.4,-27.1 L109.3,-22.8 L103.8,-18.4 L98.8,-14.1 L94.4,-9.8 L90.5,-5.4 L87.3,-1.1 L84.6,3.3 L82.5,7.7 L81.0,12.0 L76.5,8.2 L72.0,5.6 L67.7,4.1 L63.4,3.6 L59.2,4.2 L55.2,5.8 L51.4,8.4 L47.8,12.0 L44.5,16.5 L40.0,13.2 L35.6,11.2 L31.3,10.3 L27.1,10.6 L23.1,11.9 L19.2,14.0 L15.6,16.9 L12.1,20.4 L9.0,24.5 L6.7,27.8 L4.8,30.9 L3.2,33.6 L1.9,36.1 L0.8,38.4 L0.0,40.5 L-0.8,38.4 L-1.9,36.1 L-3.2,33.6 L-4.8,30.9 L-6.7,27.8 L-9.0,24.5 L-12.1,20.4 L-15.6,16.9 L-19.2,14.0 L-23.1,11.9 L-27.1,10.6 L-31.3,10.3 L-35.6,11.2 L-40.0,13.2 L-44.5,16.5 L-47.8,12.0 L-51.4,8.4 L-55.2,5.8 L-59.2,4.2 L-63.4,3.6 L-67.7,4.1 L-72.0,5.6 L-76.5,8.2 L-81.0,12.0 L-82.5,7.7 L-84.6,3.3 L-87.3,-1.1 L-90.5,-5.4 L-94.4,-9.8 L-98.8,-14.1 L-103.8,-18.4 L-109.3,-22.8 L-115.4,-27.1 L-122.0,-31.5 L-114.3,-29.9 L-106.8,-28.6 L-99.3,-27.7 L-92.0,-27.1 L-84.8,-26.7 L-77.8,-26.6 L-70.9,-26.8 L-64.2,-27.3 L-57.5,-28.0 L-51.0,-28.9 L-44.7,-30.1 L-38.5,-31.5 L-35.8,-26.3 L-32.8,-21.9 L-29.7,-18.3 L-26.5,-15.5 L-23.2,-13.6 L-20.1,-12.5 L-17.1,-12.3 L-14.2,-13.0 L-10.0,-33.5 L-6.8,-14.5 Z"/></svg>`,
  overview: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`,
  today: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>`,
  calendar: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
  habits: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  goals: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>`,
  review: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>`,
  groceries: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>`,
  check: `<svg viewBox="0 0 24 24" class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M9 6V4h6v2"/></svg>`,
  search: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  timer: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="currentColor"><path d="M12.5 2s.8 3.2-1.2 5.4c-.7.8-1.8 1.5-1.8 1.5s-.3-1.4-1.2-2.2C6 8.8 5 11.4 5 13.7A7 7 0 0 0 12 21a7 7 0 0 0 7-7c0-3.2-2-6.1-3.5-7.8-.2 1.2-.8 2.1-1.6 2.7C14.7 6.5 14 4 12.5 2z"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  download: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>`,
  expand: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6.4 2.6L3 13"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>`,
  next: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>`,
  repeat: `<svg viewBox="0 0 24 24" class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>`,
  dumbbell: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 6.5l11 11M18 22l4-4M2 6l4-4M3 10l7-7M14 21l7-7"/></svg>`,
  book: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  journal: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 7h7M9 11h5"/></svg>`,
  droplet: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z"/></svg>`,
  target: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
  physique: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 20 6.5 20 17.5 12 22 4 17.5 4 6.5 12 2"/><path d="M8 12h2l1.5-3.5L13 15l1.5-3H16"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9"/><path d="M8 19v2M12 17v4M16 19v2"/></svg>`,
  x: `<svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`
};
