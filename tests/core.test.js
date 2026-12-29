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
