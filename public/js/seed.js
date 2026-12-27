import { isoDate, addDays, getMonday, getWeekKey } from './utils.js';

export function buildSeedData() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = getMonday(today);
  const prevMonday = addDays(monday, -7);
  const d = (off) => isoDate(addDays(today, off));

  const habitLogs = { gym: {}, reading: {}, water: {}, sleep: {} };
  [-10, -8, -7, -5, -4, -3, -2, -1, 0].forEach((off) => { habitLogs.gym[d(off)] = 1; });
  [[-11, 25], [-10, 32], [-9, 28], [-8, 30], [-7, 45], [-6, 35], [-5, 30], [-4, 22], [-3, 40], [-2, 34], [-1, 38], [0, 30]]
    .forEach(([off, v]) => { habitLogs.reading[d(off)] = v; });
  [[-9, 3.0], [-8, 2.7], [-7, 3.1], [-6, 3.2], [-5, 3.0], [-4, 3.4], [-3, 3.0], [-2, 3.1], [-1, 3.2], [0, 2.4]]
    .forEach(([off, v]) => { habitLogs.water[d(off)] = v; });
  [[-10, 7.6], [-9, 7.2], [-8, 7.8], [-7, 8.0], [-6, 7.5], [-5, 6.8], [-4, 7.6], [-3, 7.7], [-2, 7.9], [-1, 7.6], [0, 7.5]]
    .forEach(([off, v]) => { habitLogs.sleep[d(off)] = v; });

  return {
    meta: {
      key: 'planner_meta',
      title: 'Batcomputer — 2027 Life Planner',
      totalFocusMinutes: 150,
      focusSessions: 6,
      updatedAt: new Date().toISOString()
    },
    todos: [
      { id: 'todo-1', title: 'Morning 6 km tempo run', category: 'Health', priority: 'high', recurrence: 'none', dueDate: d(0), dueTime: '06:30', completed: true, status: 'done', focusMins: 35, notes: 'Keep heart rate steady for the first 4 km.', createdAt: d(-1) },
      { id: 'todo-2', title: 'Finish MongoDB Atlas sync layer', category: 'App', priority: 'critical', recurrence: 'none', dueDate: d(0), dueTime: '10:00', completed: false, status: 'in_progress', focusMins: 50, notes: 'Verify validation rules and offline replay queue.', createdAt: d(0) },
      { id: 'todo-3', title: 'Read 30 pages before bed', category: 'Reading', priority: 'standard', recurrence: 'daily', dueDate: d(0), dueTime: '21:00', completed: false, status: 'todo', focusMins: 0, notes: 'Chapter 5 of Designing Data-Intensive Applications.', createdAt: d(0) },
      { id: 'todo-4', title: 'Weekly grocery run', category: 'Life', priority: 'standard', recurrence: 'weekly', dueDate: d(0), dueTime: '18:00', completed: false, status: 'todo', focusMins: 0, notes: 'Check Groceries tab before leaving.', createdAt: d(0) },
      { id: 'todo-5', title: 'Set Q1 half marathon training schedule', category: 'Health', priority: 'high', recurrence: 'none', dueDate: d(-1), dueTime: '14:00', completed: true, status: 'done', focusMins: 25, notes: '4 runs + 2 strength sessions per week.', createdAt: d(-2) },
      { id: 'todo-6', title: 'Review onboarding flow for beta launch', category: 'App', priority: 'high', recurrence: 'weekdays', dueDate: d(1), dueTime: '16:30', completed: false, status: 'todo', focusMins: 0, notes: 'Keep first-run setup under 60 seconds.', createdAt: d(0) }
    ],
    habits: [
      { id: 'habit-gym', name: 'Gym', subtitle: 'Strength & conditioning', icon: 'dumbbell', target: 1, unit: 'session', step: 1, color: '#e5b93b', logs: habitLogs.gym },
      { id: 'habit-reading', name: 'Reading', subtitle: 'Daily focus reading', icon: 'book', target: 30, unit: 'pages', step: 10, color: '#58a6ff', logs: habitLogs.reading },
      { id: 'habit-water', name: 'Water', subtitle: 'Hydration target', icon: 'droplet', target: 3.0, unit: 'L', step: 0.5, color: '#3fb984', logs: habitLogs.water },
      { id: 'habit-sleep', name: 'Sleep', subtitle: 'Overnight recovery', icon: 'moon', target: 7.5, unit: 'hrs', step: 0.5, color: '#a3a8b8', logs: habitLogs.sleep }
    ],
    goals: [
      {
        id: 'goal-half-marathon',
        title: 'Run a Half Marathon',
        kind: 'running',
        category: 'Fitness',
        current: 138,
        target: 320,
        unit: 'km',
        deadline: '2027-05-16',
        status: 'on_track',
        notes: 'Progressive 16-week build toward sub-1:55 finish.',
        milestones: [
          { id: 'ms-hm-1', title: '5 km baseline time trial', done: true },
          { id: 'ms-hm-2', title: 'Consistent 10 km long run', done: true },
          { id: 'ms-hm-3', title: 'Register for Spring 2027 race', done: true },
          { id: 'ms-hm-4', title: '15 km peak aerobic run', done: false },
          { id: 'ms-hm-5', title: 'Race day: 21.1 km', done: false }
        ],
        runLogs: [
          { id: 'run-1', date: d(-14), distance: 8.5, durationMin: 48, note: 'Easy base run' },
          { id: 'run-2', date: d(-10), distance: 10.2, durationMin: 56, note: 'Steady progression' },
          { id: 'run-3', date: d(-6), distance: 6.0, durationMin: 31, note: 'Tempo intervals' },
          { id: 'run-4', date: d(-3), distance: 12.0, durationMin: 67, note: 'Sunday long run' },
          { id: 'run-5', date: d(0), distance: 6.0, durationMin: 32, note: 'Morning aerobic run' }
        ]
      },
      {
        id: 'goal-read-12-books',
        title: 'Read 12 Books',
        kind: 'books',
        category: 'Mind',
        current: 5,
        target: 12,
        unit: 'books',
        deadline: '2027-12-31',
        status: 'on_track',
        notes: 'One book per month across systems, craft, biography, and fiction.',
        milestones: [
          { id: 'ms-bk-1', title: 'Atomic Habits', done: true },
          { id: 'ms-bk-2', title: 'Deep Work', done: true },
          { id: 'ms-bk-3', title: 'The Martian', done: true },
          { id: 'ms-bk-4', title: 'Can’t Hurt Me', done: true },
          { id: 'ms-bk-5', title: 'Shoe Dog', done: true },
          { id: 'ms-bk-6', title: 'Designing Data-Intensive Applications', done: false }
        ],
        books: [
          { id: 'bk-1', title: 'Atomic Habits', author: 'James Clear', status: 'finished', rating: 5, finishedAt: '2026-09-12' },
          { id: 'bk-2', title: 'Deep Work', author: 'Cal Newport', status: 'finished', rating: 5, finishedAt: '2026-10-03' },
          { id: 'bk-3', title: 'The Martian', author: 'Andy Weir', status: 'finished', rating: 5, finishedAt: '2026-10-28' },
          { id: 'bk-4', title: 'Can’t Hurt Me', author: 'David Goggins', status: 'finished', rating: 4, finishedAt: '2026-11-22' },
          { id: 'bk-5', title: 'Shoe Dog', author: 'Phil Knight', status: 'finished', rating: 5, finishedAt: '2026-12-14' },
          { id: 'bk-6', title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann', status: 'reading', rating: 0, finishedAt: '' },
          { id: 'bk-7', title: 'Project Hail Mary', author: 'Andy Weir', status: 'queued', rating: 0, finishedAt: '' }
        ]
      },
      {
        id: 'goal-launch-app',
        title: 'Launch One App',
        kind: 'standard',
        category: 'Build',
        current: 4,
        target: 7,
        unit: 'phases',
        deadline: '2027-09-30',
        status: 'on_track',
        notes: 'Ship a focused, real-world app with live database persistence and active users.',
        milestones: [
          { id: 'ms-app-1', title: 'Problem definition & MVP spec', done: true },
          { id: 'ms-app-2', title: 'Design system & core UI', done: true },
          { id: 'ms-app-3', title: 'MongoDB Atlas backend & validation', done: true },
          { id: 'ms-app-4', title: 'Full CRUD, undo & offline queue', done: true },
          { id: 'ms-app-5', title: 'Private beta with 10 testers', done: false },
          { id: 'ms-app-6', title: 'Polish edge cases & performance', done: false },
          { id: 'ms-app-7', title: 'Public launch', done: false }
        ]
      }
    ],
    reviews: [
      {
        id: `rev-${getWeekKey(monday)}`,
        weekKey: getWeekKey(monday),
        label: 'Current week',
        score: 8,
        wentWell: [
          { id: 'ww-1', text: 'Kept reading streak alive every night before bed.' },
          { id: 'ww-2', text: 'Hit both planned tempo runs without skipping warm-ups.' }
        ],
        didntGoWell: [
          { id: 'dg-1', text: 'Missed water target on Tuesday afternoon.' },
          { id: 'dg-2', text: 'Stayed up past midnight once tweaking UI code.' }
        ],
        topThree: [
          { id: 't3-1', text: 'Log 34 km running volume + 15 km long run', done: false },
          { id: 't3-2', text: 'Finish API validation and test offline queue', done: false },
          { id: 't3-3', text: 'Sleep 7.5+ hrs on at least 6 nights', done: false }
        ],
        notes: 'Good momentum entering 2027. Keep screens off after 23:00.'
      },
      {
        id: `rev-${getWeekKey(prevMonday)}`,
        weekKey: getWeekKey(prevMonday),
        label: 'Last week',
        score: 7,
        wentWell: [
          { id: 'ww-p1', text: 'Completed 4/4 planned strength sessions.' },
          { id: 'ww-p2', text: 'Finished book #5 ahead of schedule.' }
        ],
        didntGoWell: [
          { id: 'dg-p1', text: 'Ran low on groceries mid-week.' }
        ],
        topThree: [
          { id: 't3-p1', text: 'Plan grocery list every Sunday', done: true },
          { id: 't3-p2', text: 'Start Chapter 5 of DDIA', done: true },
          { id: 't3-p3', text: 'Keep water bottle filled at desk', done: true }
        ],
        notes: 'Solid baseline consistency.'
      }
    ],
    groceries: [
      { id: 'groc-1', name: 'Greek yogurt (unsweetened)', qty: '2 tubs', category: 'Dairy', checked: false },
      { id: 'groc-2', name: 'Free-range eggs', qty: '18 pcs', category: 'Protein', checked: false },
      { id: 'groc-3', name: 'Chicken breast fillets', qty: '1.2 kg', category: 'Protein', checked: true },
      { id: 'groc-4', name: 'Rolled oats', qty: '1 kg', category: 'Pantry', checked: false },
      { id: 'groc-5', name: 'Baby spinach', qty: '2 bags', category: 'Produce', checked: false },
      { id: 'groc-6', name: 'Bananas', qty: '1 bunch', category: 'Produce', checked: true },
      { id: 'groc-7', name: 'Sweet potatoes', qty: '1.5 kg', category: 'Produce', checked: false },
      { id: 'groc-8', name: 'Electrolyte packets', qty: '1 box', category: 'Drinks', checked: false },
      { id: 'groc-9', name: 'Coffee beans', qty: '500 g', category: 'Drinks', checked: false },
      { id: 'groc-10', name: 'Olive oil', qty: '1 bottle', category: 'Pantry', checked: true }
    ]
  };
}
