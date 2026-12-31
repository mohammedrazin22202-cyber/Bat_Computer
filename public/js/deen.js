// Deen & Reflection module (Islamic spirituality — calm, authentic, respectful).
// Pure helpers exported for automated unit testing (Qibla bearing, prayer streaks, next prayer).

const KAABA_LAT = 21.4225;
const KAABA_LNG = 39.8262;

export const PRAYERS = [
  ['fajr', 'Fajr'],
  ['dhuhr', 'Dhuhr'],
  ['asr', 'Asr'],
  ['maghrib', 'Maghrib'],
  ['isha', 'Isha']
];

export const ADHKAR_LIST = [
  ['morning', 'Morning Adhkar'],
  ['evening', 'Evening Adhkar'],
  ['kursi', 'Ayatul Kursi'],
  ['mulk', 'Surah Al-Mulk']
];

export const DHIKR_PRESETS = [
  { id: 'subhan', arabic: 'سُبْحَانَ اللَّهِ', label: 'SubhanAllah', target: 33 },
  { id: 'alhamd', arabic: 'الْحَمْدُ لِلَّهِ', label: 'Alhamdulillah', target: 33 },
  { id: 'akbar', arabic: 'اللَّهُ أَكْبَرُ', label: 'Allahu Akbar', target: 34 },
  { id: 'astagh', arabic: 'أَسْتَغْفِرُ اللَّهَ', label: 'Astaghfirullah', target: 100 },
  { id: 'tahlil', arabic: 'لَا إِلَهَ إِلَّا اللَّهُ', label: 'La ilaha illallah', target: 100 },
  { id: 'salawat', arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ', label: 'Salawat', target: 100 }
];

export const DAILY_VERSES = [
  { text: 'Verily, with hardship comes ease.', ref: 'Quran 94:6' },
  { text: 'Allah does not burden a soul beyond that it can bear.', ref: 'Quran 2:286' },
  { text: 'So remember Me; I will remember you.', ref: 'Quran 2:152' },
  { text: 'And He is with you wherever you are.', ref: 'Quran 57:4' },
  { text: 'And whoever relies upon Allah — then He is sufficient for him.', ref: 'Quran 65:3' },
  { text: 'Indeed, in the remembrance of Allah do hearts find rest.', ref: 'Quran 13:28' },
  { text: 'My mercy encompasses all things.', ref: 'Quran 7:156' },
  { text: 'Do not despair of the mercy of Allah.', ref: 'Quran 39:53' },
  { text: 'The most beloved deeds to Allah are those that are most consistent, even if small.', ref: 'Sahih al-Bukhari' },
  { text: 'Take advantage of five before five: your youth, health, wealth, free time, and life.', ref: 'Musnad Ahmad' },
  { text: 'Tie your camel first, then put your trust in Allah.', ref: 'Jami at-Tirmidhi' },
  { text: 'Indeed, Allah is with the patient.', ref: 'Quran 2:153' }
];

export function computeQiblaBearing(lat, lng) {
  if (lat === null || lng === null || lat === undefined || lng === undefined || lat === '' || lng === '') return null;
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const φ1 = toRad(Number(lat));
  const φ2 = toRad(KAABA_LAT);
  const Δλ = toRad(KAABA_LNG - Number(lng));
  const y = Math.sin(Δλ);
  const x = Math.cos(φ1) * Math.tan(φ2) - Math.sin(φ1) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function getNextPrayer(timings, now = new Date()) {
  if (!timings || typeof timings !== 'object') return null;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const order = [['Fajr', timings.Fajr], ['Dhuhr', timings.Dhuhr], ['Asr', timings.Asr], ['Maghrib', timings.Maghrib], ['Isha', timings.Isha]];
  for (const [name, hhmm] of order) {
    const m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/);
    if (!m) continue;
    const min = Number(m[1]) * 60 + Number(m[2]);
    if (min > nowMin) {
      const diff = min - nowMin;
      return { name, time: `${m[1].padStart(2, '0')}:${m[2]}`, inLabel: `${Math.floor(diff / 60)}h ${diff % 60}m` };
    }
  }
  const f = String(timings.Fajr || '').match(/(\d{1,2}):(\d{2})/);
  if (f) {
    const diff = 1440 - nowMin + Number(f[1]) * 60 + Number(f[2]);
    return { name: 'Fajr', time: `${f[1].padStart(2, '0')}:${f[2]}`, inLabel: `${Math.floor(diff / 60)}h ${diff % 60}m` };
  }
  return null;
}

export function computePrayerStreak(prayersMap, todayKey) {
  const map = prayersMap || {};
  const isFull = (dk) => {
    const p = map[dk];
    if (!p) return false;
    return PRAYERS.every(([k]) => p[k] === 'prayed' || p[k] === 'jamaah');
  };
  let streak = 0;
  const [yy, mm, dd] = todayKey.split('-').map(Number);
  const d = new Date(yy, mm - 1, dd);
  const toK = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  if (!isFull(toK(d))) d.setDate(d.getDate() - 1);
  while (isFull(toK(d))) { streak += 1; d.setDate(d.getDate() - 1); }
  return streak;
}

export function defaultDeen() {
  return {
    city: '',
    country: '',
    method: 2,
    lat: null,
    lng: null,
    quranPages: 0,
    quranDailyTarget: 4,
    quranLog: {},
    prayers: {},
    adhkar: {},
    dhikrTotal: {},
    fastingDays: [],
    sadaqah: [],
    duas: [],
    shukr: {}
  };
}

export function getCachedPrayerTimes(todayKey) {
  try {
    const raw = JSON.parse(localStorage.getItem('batcomputer_prayer_times') || 'null');
    if (raw && raw.dateKey === todayKey && raw.timings) return raw.timings;
  } catch {}
  return null;
}

export async function fetchPrayerTimes(deen, todayKey) {
  if (!deen?.city || !deen?.country) return null;
  try {
    const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(deen.city)}&country=${encodeURIComponent(deen.country)}&method=${Number(deen.method || 2)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const timings = data?.data?.timings;
    if (timings) {
      try { localStorage.setItem('batcomputer_prayer_times', JSON.stringify({ dateKey: todayKey, timings })); } catch {}
      return timings;
    }
  } catch {}
  return null;
}

export function getDailyVerse(now = new Date()) {
  const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  return DAILY_VERSES[dayOfYear % DAILY_VERSES.length];
}

export function renderDeenView({ state, todayKey, esc, ICONS, svgRing, tasbihState, timings }) {
  const d = { ...defaultDeen(), ...(state.meta?.deen || {}) };
  const pDay = d.prayers[todayKey] || { fajr: 'none', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none', witr: false, tahajjud: false };
  const prayedCount = PRAYERS.filter(([k]) => pDay[k] === 'prayed' || pDay[k] === 'jamaah').length;
  const prayerStreak = computePrayerStreak(d.prayers, todayKey);
  const nextP = getNextPrayer(timings);
  const verse = getDailyVerse();
  const quranPages = Number(d.quranPages || 0);
  const khatamCount = Math.floor(quranPages / 604);
  const curCyclePages = quranPages % 604;
  const quranPct = Math.round((curCyclePages / 604) * 100);
  const qToday = Number(d.quranLog[todayKey] || 0);
  const adhkarToday = new Set(d.adhkar[todayKey] || []);
  const dhikrToday = Number(d.dhikrTotal[todayKey] || 0);
  const fastingToday = (d.fastingDays || []).includes(todayKey);
  const qibla = computeQiblaBearing(d.lat, d.lng);
  const preset = DHIKR_PRESETS.find((x) => x.id === tasbihState.presetId) || DHIKR_PRESETS[0];
  const tasbihPct = Math.min(100, Math.round((tasbihState.count / preset.target) * 100));

  return `
    <div class="space-y-4 fade-in">
      <!-- Peaceful Verse Banner -->
      <section class="panel deen-banner p-5 flex flex-wrap items-center justify-between gap-4">
        <div class="space-y-1 max-w-2xl">
          <p class="mono text-[10px] uppercase tracking-[0.22em] text-emerald-300">Deen & Reflection · Peace & Discipline</p>
          <p class="display text-lg sm:text-xl font-semibold text-[var(--text)] leading-snug">“${esc(verse.text)}”</p>
          <p class="mono text-[10.5px] text-[var(--text-dim)]">— ${esc(verse.ref)}</p>
        </div>
        <div class="flex items-center gap-3">
          ${nextP ? `<div class="text-right"><p class="mono text-[9.5px] uppercase text-emerald-300">Next Prayer · ${esc(nextP.name)}</p><p class="display text-xl font-bold text-[var(--text)]">${esc(nextP.time)} <span class="mono text-xs text-[var(--text-dim)]">in ${esc(nextP.inLabel)}</span></p></div>` : ''}
          <button id="deen-city-btn" title="Set your city to fetch live daily prayer times" class="btn-secondary px-3 py-1.5 text-xs">${d.city ? esc(d.city) : 'Set City'}</button>
        </div>
      </section>

      <!-- 5 Daily Prayers (Salah) Tracker -->
      <section class="panel p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="display text-sm font-bold uppercase tracking-[0.06em] text-[var(--text)]">Daily Salah (${prayedCount}/5)</h2>
            <p class="mono text-[10px] text-[var(--text-dim)]">Click to cycle: Open → Prayed → Jama’ah</p>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="chip whitespace-nowrap" style="color:#34d399;border-color:rgba(52,211,153,0.45);">${prayerStreak}d full streak</span>
            <button data-deen-extra="witr" title="Mark today’s Witr prayer complete" class="mood-btn whitespace-nowrap ${pDay.witr ? 'deen-pill-on' : ''}">Witr</button>
            <button data-deen-extra="tahajjud" title="Mark today’s Tahajjud night prayer complete" class="mood-btn whitespace-nowrap ${pDay.tahajjud ? 'deen-pill-on' : ''}">Tahajjud</button>
            <button id="deen-fast-btn" title="Toggle fasting status for today" class="mood-btn whitespace-nowrap ${fastingToday ? 'deen-pill-on' : ''}">${fastingToday ? 'Fasting ✓' : 'Fast Today'}</button>
          </div>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
          ${PRAYERS.map(([k, lbl]) => {
            const st = pDay[k] || 'none';
            const timeStr = timings?.[lbl] ? String(timings[lbl]).slice(0, 5) : '';
            const cls = st === 'jamaah' ? 'deen-prayer-jamaah' : st === 'prayed' ? 'deen-prayer-done' : '';
            return `
              <button type="button" data-prayer-cycle="${k}" title="Click to cycle ${lbl}: Open → Prayed → Jama’ah" class="deen-prayer-card ${cls}">
                <span class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">${lbl}${timeStr ? ` · ${timeStr}` : ''}</span>
                <span class="display text-sm font-bold mt-1 block">${st === 'jamaah' ? 'Jama’ah ✓✓' : st === 'prayed' ? 'Prayed ✓' : 'Open'}</span>
              </button>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Quran Khatam + Digital Tasbih + Qibla/Adhkar -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- Quran Tracker -->
        <section class="lg:col-span-4 panel p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Quran Khatam</h3>
            <span class="chip">${khatamCount > 0 ? `${khatamCount} Khatam` : `Juz ${Math.floor(curCyclePages / 20) + 1}/30`}</span>
          </div>
          <div class="flex items-center gap-4">
            ${svgRing(quranPct, 74, 5.5, '#34d399')}
            <div class="space-y-1">
              <p class="display text-xl font-bold text-[var(--text)]">${curCyclePages} <span class="mono text-xs text-[var(--text-dim)]">/ 604p</span></p>
              <p class="mono text-[10.5px] ${qToday >= d.quranDailyTarget ? 'text-emerald-300' : 'text-[var(--text-dim)]'}">Today: ${qToday} / ${d.quranDailyTarget} pages</p>
            </div>
          </div>
          <div class="grid grid-cols-4 gap-1.5">
            <button data-quran-step="-1" title="Subtract 1 page from today’s Quran log" class="btn-util py-1.5 text-xs mono">−1</button>
            <button data-quran-step="1" title="Add 1 page to today’s Quran log" class="btn-habit-go py-1.5 text-xs mono">+1p</button>
            <button data-quran-step="4" title="Add 4 pages (~1 quarter Juz) to Quran log" class="btn-habit-go py-1.5 text-xs mono">+4p</button>
            <button data-quran-step="20" title="Add 20 pages (1 full Juz) to Quran log" class="btn-secondary py-1.5 text-[11px] mono">+Juz</button>
          </div>
          <div class="pt-2 border-t border-[var(--line-soft)] space-y-1.5">
            <p class="mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Daily Adhkar</p>
            <div class="grid grid-cols-2 gap-1.5">
              ${ADHKAR_LIST.map(([id, lbl]) => `
                <button type="button" data-adhkar-toggle="${id}" title="Toggle ${lbl} completion for today" class="panel-inset px-2 py-1.5 text-[11px] text-left cursor-pointer flex items-center gap-1.5 ${adhkarToday.has(id) ? 'border-emerald-400/50 text-emerald-300' : 'text-[var(--text-sec)]'}">
                  <span>${adhkarToday.has(id) ? '✓' : '○'}</span><span class="truncate">${lbl}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </section>

        <!-- Digital Tasbih (Dhikr Counter) -->
        <section class="lg:col-span-4 panel p-4 space-y-3 text-center">
          <div class="flex items-center justify-between text-left">
            <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Tasbih (Dhikr)</h3>
            <span id="dhikr-today-lbl" class="mono text-[10.5px] text-emerald-300">${dhikrToday} today</span>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            ${DHIKR_PRESETS.map((p) => `<button type="button" data-dhikr-preset="${p.id}" title="Switch Tasbih counter to ${p.label} (target ${p.target})" class="px-1.5 py-1 rounded text-[10px] mono border cursor-pointer truncate ${p.id === preset.id ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300' : 'border-[var(--line)] text-[var(--text-dim)]'}">${p.label}</button>`).join('')}
          </div>
          <button type="button" id="btn-tasbih-tap" class="tasbih-orb mx-auto" aria-label="Count dhikr">
            <span class="text-lg font-semibold text-emerald-200 leading-tight" dir="rtl">${preset.arabic}</span>
            <span class="display text-3xl font-bold text-[var(--text)] mt-1">${tasbihState.count} <span class="mono text-xs text-[var(--text-dim)]">/ ${preset.target}</span></span>
            <span class="mono text-[9.5px] text-[var(--text-dim)] mt-0.5">${tasbihPct >= 100 ? 'Complete — MashaAllah' : 'Tap to count'}</span>
          </button>
          <div class="flex justify-center gap-2">
            <button id="btn-tasbih-reset" title="Reset the current Tasbih session counter to 0" class="btn-util px-3 py-1 text-[10.5px]">Reset Count</button>
          </div>
        </section>

        <!-- Qibla + Shukr + Fast Stats -->
        <section class="lg:col-span-4 panel p-4 space-y-3">
          <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Qibla & Gratitude</h3>
          ${qibla !== null ? `
            <div class="flex items-center gap-3 panel-inset p-3">
              <svg viewBox="0 0 64 64" class="w-14 h-14 shrink-0">
                <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(52,211,153,0.35)" stroke-width="1.5" />
                <text x="32" y="11" text-anchor="middle" fill="#94a3b8" font-size="7" font-family="JetBrains Mono">N</text>
                <g transform="rotate(${qibla.toFixed(1)} 32 32)">
                  <polygon points="32,8 27,32 37,32" fill="#34d399" />
                  <polygon points="32,54 28,32 36,32" fill="rgba(148,163,184,0.35)" />
                </g>
              </svg>
              <div>
                <p class="mono text-[10px] uppercase text-emerald-300">Qibla Bearing</p>
                <p class="display text-xl font-bold text-[var(--text)]">${qibla.toFixed(1)}°</p>
                <p class="mono text-[9.5px] text-[var(--text-dim)]">from True North</p>
              </div>
            </div>
          ` : `<button id="deen-qibla-btn" title="Use browser location to compute Qibla direction from True North" class="panel-inset w-full p-3 text-xs text-[var(--text-sec)] hover:border-emerald-400/50 cursor-pointer text-left">Calculate Qibla direction from browser location (optional) →</button>`}

          <div class="space-y-1.5">
            <label class="block mono text-[10px] uppercase tracking-wider text-[var(--text-dim)]">Alhamdulillah · Today’s Gratitude (Shukr)
              <input id="deen-shukr-in" value="${esc(d.shukr[todayKey] || '')}" placeholder="One blessing you're grateful for today..." class="field w-full px-3 py-1.5 text-xs mt-1" />
            </label>
          </div>
          <p class="mono text-[10px] text-[var(--text-dim)]">Fasting days logged: <strong class="text-emerald-300">${(d.fastingDays || []).length}</strong></p>
        </section>
      </div>

      <!-- Sadaqah & Private Duas -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section class="panel p-4 space-y-3">
          <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Private Duas List</h3>
          <form id="form-add-dua" class="flex gap-2">
            <input name="text" required placeholder="Write a personal dua..." class="field flex-1 px-3 py-1.5 text-xs" />
            <button type="submit" title="Save this dua to your private list" class="btn-primary px-3 py-1.5 text-xs">Add</button>
          </form>
          <div class="space-y-1.5 max-h-[200px] overflow-y-auto scroll-thin">
            ${(d.duas || []).map((dua) => `
              <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <button type="button" data-toggle-dua="${dua.id}" title="Mark this dua as answered (Alhamdulillah)" class="text-left flex-1 cursor-pointer ${dua.answered ? 'text-emerald-300' : 'text-[var(--text)]'}">${dua.answered ? '✓ (Alhamdulillah) ' : ''}${esc(dua.text)}</button>
                <button data-del-dua="${dua.id}" title="Delete this dua" class="btn-icon btn-icon-danger p-0.5">${ICONS.x}</button>
              </div>
            `).join('') || `<p class="mono text-xs text-[var(--text-dim)]">Keep your deepest duas private and mark them answered with gratitude.</p>`}
          </div>
        </section>

        <section class="panel p-4 space-y-3">
          <h3 class="display text-sm font-bold uppercase tracking-[0.06em]">Sadaqah & Good Deeds</h3>
          <form id="form-add-sadaqah" class="grid grid-cols-12 gap-2">
            <input name="note" required placeholder="Charity / kindness / deed..." class="field px-3 py-1.5 text-xs col-span-7" />
            <input name="amount" type="number" step="0.01" min="0" placeholder="Amt" class="field px-2 py-1.5 text-xs mono col-span-3" />
            <button type="submit" title="Log this charity or good deed" class="btn-primary text-xs col-span-2">Log</button>
          </form>
          <div class="space-y-1.5 max-h-[200px] overflow-y-auto scroll-thin">
            ${(d.sadaqah || []).slice(0, 15).map((s) => `
              <div class="panel-inset px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span class="truncate text-[var(--text)]"><span class="mono text-[10px] text-[var(--text-dim)] mr-2">${esc(s.date)}</span>${esc(s.note)}</span>
                <div class="flex items-center gap-2 shrink-0">
                  ${s.amount > 0 ? `<span class="mono text-emerald-300">${s.amount}</span>` : ''}
                  <button data-del-sadaqah="${s.id}" title="Remove this sadaqah entry" class="btn-icon btn-icon-danger p-0.5">${ICONS.x}</button>
                </div>
              </div>
            `).join('') || `<p class="mono text-xs text-[var(--text-dim)]">Even a smile or kind word is sadaqah.</p>`}
          </div>
        </section>
      </div>
    </div>
  `;
}
