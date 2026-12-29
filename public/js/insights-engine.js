// Honest habit ↔ mood ↔ execution correlations + Weekly Strategy Digest engine.
// Supports optional client-side Gemini API key (stored only in browser localStorage).

const AI_KEY_STORAGE = 'batcomputer_gemini_key';

function isoD(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addD(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

export function getStoredAiKey() {
  try { return localStorage.getItem(AI_KEY_STORAGE) || ''; } catch { return ''; }
}
export function setStoredAiKey(key) {
  try {
    if (key) localStorage.setItem(AI_KEY_STORAGE, key.trim());
    else localStorage.removeItem(AI_KEY_STORAGE);
  } catch {}
}

export function computeCorrelations(state, isHabitDone) {
  const insights = [];
  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Array.from({ length: 30 }, (_, i) => isoD(addD(base, -i)));
  const habits = state.habits || [];
  const sleepH = habits.find((h) => /sleep|recover/i.test(h.name));
  const waterH = habits.find((h) => /water|hydrat/i.test(h.name));
  const gymH = habits.find((h) => /gym|workout|train/i.test(h.name));
  const moodLog = state.meta?.moodLog || {};

  // Sleep → overall habit execution rate
  if (sleepH) {
    let goodSleepSum = 0, goodN = 0, lowSleepSum = 0, lowN = 0;
    const otherHabits = habits.filter((h) => h.id !== sleepH.id);
    for (const dk of days) {
      const sv = Number((sleepH.logs || {})[dk] || 0);
      if (sv <= 0 || otherHabits.length === 0) continue;
      const rate = otherHabits.filter((h) => isHabitDone(h, dk)).length / otherHabits.length;
      if (sv >= Number(sleepH.target || 7.5)) { goodSleepSum += rate; goodN += 1; }
      else { lowSleepSum += rate; lowN += 1; }
    }
    if (goodN >= 2 && lowN >= 2) {
      const goodAvg = Math.round((goodSleepSum / goodN) * 100);
      const lowAvg = Math.round((lowSleepSum / lowN) * 100);
      const diff = goodAvg - lowAvg;
      insights.push({
        label: 'Sleep → Discipline',
        text: `On nights you hit ${sleepH.target}h+ sleep, you complete ${goodAvg}% of other habits vs ${lowAvg}% when short (${diff >= 0 ? `+${diff}` : diff} pts).`,
        tone: diff >= 10 ? 'ok' : 'neutral'
      });
    }
  }

  // Gym → mood sharpness
  if (gymH) {
    const moodScore = { locked: 5, sharp: 4, steady: 3, tired: 2, low: 1 };
    let gSum = 0, gN = 0, rSum = 0, rN = 0;
    for (const dk of days) {
      const ms = moodScore[moodLog[dk]];
      if (!ms) continue;
      if (isHabitDone(gymH, dk)) { gSum += ms; gN += 1; }
      else { rSum += ms; rN += 1; }
    }
    if (gN >= 2 && rN >= 2) {
      insights.push({
        label: 'Gym → Mood',
        text: `Average mood on workout days: ${(gSum / gN).toFixed(1)}/5 vs ${(rSum / rN).toFixed(1)}/5 on rest days.`,
        tone: (gSum / gN) > (rSum / rN) ? 'ok' : 'neutral'
      });
    }
  }

  // Hydration consistency
  if (waterH) {
    const hitDays = days.filter((dk) => isHabitDone(waterH, dk)).length;
    insights.push({
      label: 'Hydration Baseline',
      text: `You hit your ${waterH.target}${waterH.unit} water target on ${hitDays} of the last 30 days (${Math.round((hitDays / 30) * 100)}%).`,
      tone: hitDays >= 20 ? 'ok' : hitDays >= 10 ? 'amber' : 'crimson'
    });
  }

  if (insights.length < 2) {
    insights.push({
      label: 'Collecting Signal',
      text: 'Log sleep, mood, and habits for 5+ days to unlock sharper habit-to-mood correlations.',
      tone: 'neutral'
    });
  }
  return insights;
}

export function computeWeeklyDigest(state, isHabitDone) {
  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Array.from({ length: 7 }, (_, i) => {
    const dt = addD(base, i - 6);
    const dk = isoD(dt);
    const hits = (state.habits || []).filter((h) => isHabitDone(h, dk)).length;
    const pct = state.habits?.length ? Math.round((hits / state.habits.length) * 100) : 0;
    return { dk, name: dt.toLocaleDateString('en-US', { weekday: 'long' }), pct };
  });
  const avgPct = Math.round(days.reduce((s, d) => s + d.pct, 0) / 7);
  const worstDay = [...days].sort((a, b) => a.pct - b.pct)[0];
  const habitRates = (state.habits || []).map((h) => ({
    h,
    hits: days.filter((d) => isHabitDone(h, d.dk)).length
  })).sort((a, b) => a.hits - b.hits);
  const weakest = habitRates[0];
  const overdueCount = (state.todos || []).filter((t) => !t.completed && t.dueDate && t.dueDate < isoD(base)).length;

  const orders = [];
  if (weakest && weakest.hits < 5) {
    orders.push(`Protect ${weakest.h.name}: it hit only ${weakest.hits}/7 days. Switch to its minimum floor on low-energy nights rather than skipping.`);
  }
  if (worstDay && worstDay.pct < 60) {
    orders.push(`Plug your ${worstDay.name} leak (${worstDay.pct}% execution). Pre-schedule a single morning anchor block before noon.`);
  }
  if (overdueCount > 0) {
    orders.push(`Clear ${overdueCount} overdue task${overdueCount > 1 ? 's' : ''} using Triage — move to Tomorrow, Next Week, or drop them.`);
  }
  if (!orders.length) {
    orders.push('Execution is strong across the board. Raise one habit target slightly or lock a harder 2027 milestone.');
  }

  return {
    headline: avgPct >= 75 ? 'High-Discipline Week — Keep Pressing' : avgPct >= 50 ? 'Solid Base — Tighten the Weak Links' : 'Reset Week — Cut Friction & Protect the Chain',
    avgPct,
    focusHours: (Number(state.meta?.totalFocusMinutes || 0) / 60).toFixed(1),
    orders: orders.slice(0, 3)
  };
}

export async function fetchAiCoachDigest(state, isHabitDone, apiKey) {
  if (!apiKey) throw new Error('No Gemini API key configured.');
  const local = computeWeeklyDigest(state, isHabitDone);
  const summary = {
    avgHabitRate7d: `${local.avgPct}%`,
    focusHoursTotal: local.focusHours,
    openTasks: state.todos.filter((t) => !t.completed).length,
    completedTasks: state.todos.filter((t) => t.completed).length,
    goals: state.goals.map((g) => `${g.title}: ${g.current}/${g.target} ${g.unit}`),
    ordersFromData: local.orders
  };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [{
          text: `You are Alfred + Batman's tactical strategist. Give a ruthless, crisp, encouraging 3-bullet weekly debrief (max 80 words total) based on this planner snapshot:\n${JSON.stringify(summary)}`
        }]
      }]
    })
  });
  if (!res.ok) throw new Error(`Gemini API returned ${res.status}`);
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response received.';
}
