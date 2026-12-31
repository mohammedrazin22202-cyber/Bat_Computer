import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTimeToMin,
  parseDurationMins,
  parseRecurrence,
  parsePriority,
  parseBrainDump,
  layoutOverlapLanes
} from '../public/js/parser.js';
import { computeCorrelations, computeWeeklyDigest } from '../public/js/insights-engine.js';
import { computeFinanceStats } from '../public/js/finance.js';
import { parseIcsEvents, exportBlocksToIcs, autoPlanDay } from '../public/js/calendar-ics.js';
import { computeWorkoutStats, computeMuscleLevels } from '../public/js/workout.js';
import { computeMementoMori, computeSeasonRank } from '../public/js/rpg-vault.js';
import { computeQiblaBearing, computePrayerStreak, getNextPrayer } from '../public/js/deen.js';
import { DEFAULT_PROTOCOLS, previewProtocol, applyProtocolToState } from '../public/js/protocols.js';
import {
  countWords, computeJournalStats, filterJournalEntries,
  parseTagsInput, formatJournalMarkdown
} from '../public/js/journal.js';
import {
  normalizeNutrition, computeDayNutrition, computeWeeklyCalories
} from '../public/js/nutrition.js';

test('parseTimeToMin parses 12h and 24h formats', () => {
  assert.equal(parseTimeToMin('gym 6pm'), 18 * 60);
  assert.equal(parseTimeToMin('call at 9:30am'), 9 * 60 + 30);
  assert.equal(parseTimeToMin('standup 14:15'), 14 * 60 + 15);
  assert.equal(parseTimeToMin('no time here'), null);
});

test('parseDurationMins parses hours and minutes', () => {
  assert.equal(parseDurationMins('deep work 90m'), 90);
  assert.equal(parseDurationMins('sprint 1.5h'), 90);
  assert.equal(parseDurationMins('read 45 mins'), 45);
  assert.equal(parseDurationMins('tiny 5m'), null); // below 2-digit guard
});

test('parseRecurrence and parsePriority detect modifiers', () => {
  assert.equal(parseRecurrence('stretching every weekday'), 'weekdays');
  assert.equal(parseRecurrence('weekly review every week'), 'weekly');
  assert.equal(parseRecurrence('vitamins daily'), 'daily');
  assert.equal(parsePriority('ship fix !urgent'), 'critical');
  assert.equal(parsePriority('polish UI !high'), 'high');
  assert.equal(parsePriority('normal task'), 'standard');
});

test('parseBrainDump routes multi-item input cleanly', () => {
  const goals = [{ id: 'g-app', title: 'Launch One App', category: 'Build', kind: 'standard' }];
  const now = new Date(2026, 11, 28); // Mon Dec 28 2026
  const out = parseBrainDump('gym 6pm 90m, buy eggs, idea: clean radar UI, ship auth every weekday !high #app', { now, goals });
  assert.equal(out.length, 4);
  assert.equal(out[0].kind, 'block');
  assert.equal(out[0].startMin, 18 * 60);
  assert.equal(out[0].durationMins, 90);
  assert.equal(out[1].kind, 'grocery');
  assert.equal(out[1].category, 'Protein');
  assert.equal(out[2].kind, 'note');
  assert.equal(out[2].tag, 'Idea');
  assert.equal(out[3].kind, 'task');
  assert.equal(out[3].priority, 'high');
  assert.equal(out[3].recurrence, 'weekdays');
  assert.equal(out[3].goalId, 'g-app');
});

test('layoutOverlapLanes assigns side-by-side columns and flags conflicts', () => {
  const placed = layoutOverlapLanes([
    { id: 'a', startMin: 540, durationMins: 90 },
    { id: 'b', startMin: 570, durationMins: 60 },
    { id: 'c', startMin: 720, durationMins: 60 }
  ]);
  const a = placed.find((x) => x.block.id === 'a');
  const b = placed.find((x) => x.block.id === 'b');
  const c = placed.find((x) => x.block.id === 'c');
  assert.equal(a.cols, 2);
  assert.equal(b.cols, 2);
  assert.notEqual(a.col, b.col);
  assert.equal(a.conflict, true);
  assert.equal(c.cols, 1);
  assert.equal(c.conflict, false);
});

test('computeFinanceStats calculates no-spend streak and monthly spend', () => {
  const res = computeFinanceStats({
    currency: '$',
    monthlySavingsTarget: 2000,
    savingsCurrent: 1500,
    noSpendDays: ['2026-12-26', '2026-12-27', '2026-12-28'],
    expenses: [
      { id: '1', date: '2026-12-10', label: 'Shoes', amount: 120, category: 'Gear', impulse: true },
      { id: '2', date: '2026-11-15', label: 'Old', amount: 50, category: 'Food', impulse: false }
    ]
  }, '2026-12-28');
  assert.equal(res.pct, 75);
  assert.equal(res.noSpendStreak, 3);
  assert.equal(res.monthSpent, 120);
  assert.equal(res.impulseCount, 1);
});

test('computeCorrelations and computeWeeklyDigest handle sparse state honestly', () => {
  const state = {
    habits: [{ id: 'h1', name: 'Sleep', target: 7.5, unit: 'hrs', logs: {} }],
    todos: [{ id: 't1', title: 'Overdue task', completed: false, dueDate: '2026-12-01' }],
    meta: { totalFocusMinutes: 120, moodLog: {} }
  };
  const corrs = computeCorrelations(state, () => false);
  const digest = computeWeeklyDigest(state, () => false);
  assert.ok(corrs.length >= 1);
  assert.equal(digest.focusHours, '2.0');
  assert.ok(digest.orders.length >= 1);
});

test('calendar-ics round-trips timed events cleanly', () => {
  const ics = exportBlocksToIcs({
    '2027-01-10': [{ id: 'b1', title: 'Deep Work Sprint', startMin: 540, durationMins: 90, category: 'Deep Work' }]
  });
  const parsed = parseIcsEvents(ics);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].date, '2027-01-10');
  assert.equal(parsed[0].title, 'Deep Work Sprint');
  assert.equal(parsed[0].startMin, 540);
  assert.equal(parsed[0].durationMins, 90);
});

test('autoPlanDay avoids busy slots and honors energy windows', () => {
  const added = autoPlanDay({
    dateKey: '2027-01-10',
    existingBlocks: [{ id: 'busy', startMin: 540, durationMins: 60, todoId: '' }],
    tasks: [
      { id: 't1', title: 'Deep Task', priority: 'critical', energy: 'deep', estMins: 60, completed: false, dueDate: '2027-01-10' },
      { id: 't2', title: 'Gym Session', priority: 'standard', energy: 'physical', estMins: 60, completed: false, dueDate: '2027-01-10' }
    ]
  });
  assert.equal(added.length, 2);
  assert.equal(added[0].startMin, 600); // placed right after busy 09:00-10:00
  assert.equal(added[1].startMin, 1020); // placed in physical 17:00 window
});

test('computeWorkoutStats detects PRs and volume', () => {
  const today = new Date().toISOString().slice(0, 10);
  const st = computeWorkoutStats([
    { date: today, split: 'push', exercise: 'Bench Press', sets: 3, reps: 8, weightKg: 70 },
    { date: today, split: 'push', exercise: 'Bench Press', sets: 3, reps: 5, weightKg: 80 }
  ]);
  assert.equal(st.prs[0].weightKg, 80);
  assert.equal(st.count14d, 2);
  assert.ok(st.totalVolume > 2000);
});

test('computeMementoMori and computeSeasonRank produce honest stats', () => {
  const mm = computeMementoMori(new Date(2027, 0, 1), { title: 'Run Half Marathon', deadline: '2027-06-01' });
  assert.ok(mm.saturdays >= 50 && mm.saturdays <= 53);
  assert.equal(mm.pctLeft, 100);
  const sr = computeSeasonRank({ todos: [{ completed: true }], goals: [], meta: { totalFocusMinutes: 180, archivedTodos: [], workouts: [{}] } }, { saved30: 10 });
  assert.ok(sr.xp > 0);
  assert.ok(sr.rank.length > 0);
});

test('deen helpers compute Qibla bearing, prayer streak, and next prayer', () => {
  // Mumbai (19.0760, 72.8777) -> Kaaba is roughly WNW (~280 deg)
  const bearing = computeQiblaBearing(19.0760, 72.8777);
  assert.ok(bearing > 270 && bearing < 290, `Expected ~280 deg, got ${bearing}`);
  assert.equal(computeQiblaBearing(null, null), null);
  const streak = computePrayerStreak({
    '2026-12-27': { fajr: 'prayed', dhuhr: 'jamaah', asr: 'prayed', maghrib: 'prayed', isha: 'prayed' },
    '2026-12-28': { fajr: 'prayed', dhuhr: 'prayed', asr: 'prayed', maghrib: 'prayed', isha: 'jamaah' },
    '2026-12-29': { fajr: 'prayed', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none' }
  }, '2026-12-29');
  assert.equal(streak, 2);
  const np = getNextPrayer({ Fajr: '05:30', Dhuhr: '12:30', Asr: '15:45', Maghrib: '18:05', Isha: '19:20' }, new Date(2026, 11, 29, 13, 0));
  assert.equal(np.name, 'Asr');
  assert.equal(np.time, '15:45');
});

test('headache protocol moves only moderate/low tasks and saves revert snapshot', () => {
  const headache = DEFAULT_PROTOCOLS.find((p) => p.id === 'proto-headache');
  const state = {
    todos: [
      { id: 't-crit', title: 'Urgent production fix', priority: 'critical', completed: false, dueDate: '2026-12-29' },
      { id: 't-std', title: 'Clean inbox', priority: 'standard', completed: false, dueDate: '2026-12-29' },
      { id: 't-high', title: 'Client deck', priority: 'high', completed: false, dueDate: '2026-12-29' }
    ],
    meta: { floorModeDate: '', freezeDates: [], moodLog: {}, timeBlocks: {} }
  };
  const prev = previewProtocol(headache, state, '2026-12-29');
  assert.equal(prev.todosToMove.length, 1);
  assert.equal(prev.todosToMove[0].id, 't-std');
  const res = applyProtocolToState(headache, state, '2026-12-29', 690);
  assert.equal(state.todos.find((t) => t.id === 't-std').dueDate, '2026-12-30');
  assert.equal(state.todos.find((t) => t.id === 't-crit').dueDate, '2026-12-29');
  assert.equal(state.todos.find((t) => t.id === 't-high').dueDate, '2026-12-29');
  assert.equal(state.meta.floorModeDate, '2026-12-29');
  assert.equal(res.addedBlock.durationMins, 60);
  assert.equal(res.movedTodos[0].oldDueDate, '2026-12-29');
});

test('computeMuscleLevels makes trained muscle stronger than untrained ones', () => {
  const res = computeMuscleLevels([
    { date: '2026-12-30', split: 'push', exercise: 'Bench Press' },
    { date: '2026-12-30', split: 'push', exercise: 'Chest Fly' }
  ], '2026-12-30');
  assert.equal(res.countsToday.chest, 2);
  assert.equal(res.levels.chest, 75);
  assert.equal(res.levels.legs, 0);
  assert.ok(res.levels.chest > res.levels.legs);
});

test('journal helpers compute streaks, filter, parse tags, and export Markdown', () => {
  const entries = [
    { id: 'j1', date: '2026-12-30', time: '08:15', title: 'Morning clarity', body: 'Slept well and prayed Fajr.', category: 'daily', mood: 'sharp', tags: ['fajr', 'morning'], pinned: true },
    { id: 'j2', date: '2026-12-29', time: '22:00', title: 'Late reflection', body: 'Cut distractions tomorrow.', category: 'reflection', mood: 'tired', tags: ['reset'], pinned: false },
    { id: 'j3', date: '2026-12-27', time: '14:00', title: 'App idea', body: 'Keep UI calm.', category: 'idea', mood: 'locked', tags: ['app'], pinned: false }
  ];
  assert.equal(countWords('Slept well and prayed Fajr.'), 5);
  const stats = computeJournalStats(entries, '2026-12-30');
  assert.equal(stats.totalEntries, 3);
  assert.equal(stats.streak, 2);
  assert.equal(stats.pinnedCount, 1);
  assert.equal(stats.todayWritten, true);

  assert.equal(filterJournalEntries(entries, { query: 'fajr' }).length, 1);
  assert.equal(filterJournalEntries(entries, { category: 'idea' })[0].id, 'j3');
  assert.equal(filterJournalEntries(entries, { pinnedOnly: true })[0].id, 'j1');

  assert.deepEqual(parseTagsInput(' #Work, lesson, Work, bad tag! '), ['work', 'lesson', 'badtag']);

  const md = formatJournalMarkdown(entries);
  assert.ok(md.includes('## Morning clarity'));
  assert.ok(md.includes('#fajr'));
  assert.ok(md.includes('Mood: Sharp'));
});

test('nutrition helpers sum calories, macros, remaining kcal, and 7-day average', () => {
  const nut = normalizeNutrition({
    targets: { calories: 2000, protein: 140, carbs: 200, fat: 65 },
    logs: [
      { id: 'f1', date: '2026-12-30', meal: 'breakfast', name: 'Eggs', calories: 300, protein: 24, carbs: 2, fat: 20 },
      { id: 'f2', date: '2026-12-30', meal: 'lunch', name: 'Chicken Bowl', calories: 650, protein: 50, carbs: 65, fat: 15 },
      { id: 'f3', date: '2026-12-29', meal: 'dinner', name: 'Salmon Rice', calories: 750, protein: 45, carbs: 60, fat: 25 }
    ]
  });
  const d = computeDayNutrition(nut, '2026-12-30');
  assert.equal(d.calories, 950);
  assert.equal(d.protein, 74);
  assert.equal(d.carbs, 67);
  assert.equal(d.fat, 35);
  assert.equal(d.remaining, 1050);
  assert.equal(d.over, false);
  assert.equal(d.mealTotals.breakfast, 300);
  assert.equal(d.mealTotals.lunch, 650);

  const wk = computeWeeklyCalories(nut, '2026-12-30');
  assert.equal(wk.days.length, 7);
  assert.equal(wk.avg, 850);
});
