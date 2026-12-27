// Shared example seed data for the Batcomputer 2027 Life Planner.
// Uses ISO week/date keys anchored around late Dec 2026 / entering 2027.

function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonday(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function addDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

function getWeekKey(date) {
  return isoDate(getMonday(date));
}

function buildSeedData(baseDate = new Date()) {
  const today = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const monday = getMonday(today);
  const prevMonday = addDays(monday, -7);
  const d = (offset) => isoDate(addDays(today, offset));

  const habitLogs = {
    gym: {},
    reading: {},
    water: {},
    sleep: {}
  };

  // Realistic streaks ending today/yesterday
  const gymPattern = [-10, -8, -7, -5, -4, -3, -2, -1, 0];
  gymPattern.forEach((off) => { habitLogs.gym[d(off)] = 1; });

  const readingPages = [
    [-11, 25], [-10, 32], [-9, 28], [-8, 30], [-7, 45],
    [-6, 35], [-5, 30], [-4, 22], [-3, 40], [-2, 34], [-1, 38], [0, 30]
  ];
  readingPages.forEach(([off, val]) => { habitLogs.reading[d(off)] = val; });

  const waterLiters = [
    [-9, 3.0], [-8, 2.7], [-7, 3.1], [-6, 3.2],
    [-5, 3.0], [-4, 3.4], [-3, 3.0], [-2, 3.1], [-1, 3.2], [0, 2.4]
  ];
  waterLiters.forEach(([off, val]) => { habitLogs.water[d(off)] = val; });

  const sleepHours = [
    [-10, 7.6], [-9, 7.2], [-8, 7.8], [-7, 8.0], [-6, 7.5],
    [-5, 6.8], [-4, 7.6], [-3, 7.7], [-2, 7.9], [-1, 7.6], [0, 7.5]
  ];
  sleepHours.forEach(([off, val]) => { habitLogs.sleep[d(off)] = val; });

  return {
    meta: {
      key: 'planner_meta',
      title: 'BATCOMPUTER // 2027 LIFE PLANNER',
      codename: 'PROTOCOL-2027',
      totalFocusMinutes: 150,
      focusSessions: 6,
      soundEnabled: false,
      seededAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    todos: [
      {
        id: 'todo-1',
        title: 'Morning 6 km tempo run — aerobic base block',
        category: 'Health',
        priority: 'high',
        dueTime: '06:30',
        completed: true,
        notes: 'Keep heart rate under 158 bpm for first 4 km.',
        createdAt: d(-1)
      },
      {
        id: 'todo-2',
        title: 'Ship MongoDB Atlas sync layer for 2027 app',
        category: 'App',
        priority: 'critical',
        dueTime: '10:00',
        completed: false,
        status: 'in_progress',
        focusMins: 50,
        notes: 'Verify CRUD routes and error states before tagging v0.2.',
        createdAt: d(0)
      },
      {
        id: 'todo-3',
        title: 'Read 30 pages of Designing Data-Intensive Applications',
        category: 'Reading',
        priority: 'standard',
        dueTime: '20:30',
        completed: false,
        notes: 'Finish Chapter 5 replication notes.',
        createdAt: d(0)
      },
      {
        id: 'todo-4',
        title: 'Restock protein, oats & electrolytes from supply list',
        category: 'Life',
        priority: 'standard',
        dueTime: '18:00',
        completed: false,
        notes: 'Check Groceries tab before heading out.',
        createdAt: d(0)
      },
      {
        id: 'todo-5',
        title: 'Lock in half marathon training calendar for Q1 2027',
        category: 'Health',
        priority: 'high',
        dueTime: '14:00',
        completed: true,
        notes: 'Target 4 runs/week + 2 strength sessions.',
        createdAt: d(-2)
      },
      {
        id: 'todo-6',
        title: 'Sketch onboarding flow & empty-state copy for beta launch',
        category: 'App',
        priority: 'high',
        dueTime: '16:30',
        completed: false,
        notes: 'Keep first-run setup under 60 seconds.',
        createdAt: d(0)
      }
    ],
    habits: [
      {
        id: 'habit-gym',
        name: 'Gym',
        subtitle: 'Strength & conditioning',
        icon: 'dumbbell',
        target: 1,
        unit: 'session',
        step: 1,
        color: '#f5c518',
        logs: habitLogs.gym
      },
      {
        id: 'habit-reading',
        name: 'Reading',
        subtitle: 'Deep-focus non-fiction & fiction',
        icon: 'book',
        target: 30,
        unit: 'pages',
        step: 10,
        color: '#38bdf8',
        logs: habitLogs.reading
      },
      {
        id: 'habit-water',
        name: 'Water',
        subtitle: 'Hydration protocol',
        icon: 'droplet',
        target: 3.0,
        unit: 'L',
        step: 0.5,
        color: '#22d3ee',
        logs: habitLogs.water
      },
      {
        id: 'habit-sleep',
        name: 'Sleep',
        subtitle: 'Recovery window',
        icon: 'moon',
        target: 7.5,
        unit: 'hrs',
        step: 0.5,
        color: '#a78bfa',
        logs: habitLogs.sleep
      }
    ],
    goals: [
      {
        id: 'goal-half-marathon',
        title: 'Run a Half Marathon',
        category: 'Fitness',
        current: 138,
        target: 320,
        unit: 'km logged',
        deadline: '2027-05-16',
        status: 'on_track',
        notes: 'Progressive 16-week build toward sub-1:55 finish time.',
        milestones: [
          { id: 'ms-hm-1', title: 'Complete 5 km baseline time trial', done: true },
          { id: 'ms-hm-2', title: 'Build consistent 10 km long run', done: true },
          { id: 'ms-hm-3', title: 'Register for Spring 2027 race', done: true },
          { id: 'ms-hm-4', title: 'Hit 15 km peak aerobic run', done: false },
          { id: 'ms-hm-5', title: 'Taper week & finish 21.1 km race', done: false }
        ]
      },
      {
        id: 'goal-read-12-books',
        title: 'Read 12 Books',
        category: 'Mind',
        current: 5,
        target: 12,
        unit: 'books',
        deadline: '2027-12-31',
        status: 'on_track',
        notes: 'One book per month across systems, craft, biography, and sci-fi.',
        milestones: [
          { id: 'ms-bk-1', title: 'Atomic Habits — James Clear', done: true },
          { id: 'ms-bk-2', title: 'Deep Work — Cal Newport', done: true },
          { id: 'ms-bk-3', title: 'The Martian — Andy Weir', done: true },
          { id: 'ms-bk-4', title: 'Can’t Hurt Me — David Goggins', done: true },
          { id: 'ms-bk-5', title: 'Shoe Dog — Phil Knight', done: true },
          { id: 'ms-bk-6', title: 'Designing Data-Intensive Applications', done: false },
          { id: 'ms-bk-7', title: 'Books 7–12 (Q3 & Q4 queue)', done: false }
        ]
      },
      {
        id: 'goal-launch-app',
        title: 'Launch One App',
        category: 'Build',
        current: 4,
        target: 7,
        unit: 'phases',
        deadline: '2027-09-30',
        status: 'on_track',
        notes: 'Ship a focused, real-world app with live database persistence and active users.',
        milestones: [
          { id: 'ms-app-1', title: 'Define core problem & MVP spec', done: true },
          { id: 'ms-app-2', title: 'Design interactive Batcomputer UI', done: true },
          { id: 'ms-app-3', title: 'Provision MongoDB Atlas backend', done: true },
          { id: 'ms-app-4', title: 'Complete full CRUD workflows', done: true },
          { id: 'ms-app-5', title: 'Run private beta with 10 testers', done: false },
          { id: 'ms-app-6', title: 'Polish performance & edge cases', done: false },
          { id: 'ms-app-7', title: 'Public launch & post-mortem', done: false }
        ]
      }
    ],
    reviews: [
      {
        id: `rev-${getWeekKey(monday)}`,
        weekKey: getWeekKey(monday),
        label: 'Current Week Debrief',
        score: 8,
        wentWell: [
          { id: 'ww-1', text: 'Kept Reading streak alive every single night before bed.' },
          { id: 'ww-2', text: 'Completed two hard tempo runs without skipping mobility warm-ups.' },
          { id: 'ww-3', text: 'Locked in the MongoDB Atlas architecture for the 2027 planner.' }
        ],
        didntGoWell: [
          { id: 'dg-1', text: 'Missed hydration target on Tuesday afternoon during back-to-back calls.' },
          { id: 'dg-2', text: 'Stayed up past midnight once debugging UI layout tweaks.' }
        ],
        topThree: [
          { id: 't3-1', text: 'Complete 34 km total running volume + 15 km long run', done: false },
          { id: 't3-2', text: 'Finish Atlas CRUD integration and test offline fallback', done: false },
          { id: 't3-3', text: 'Average 7.5+ hrs sleep across at least 6 nights', done: false }
        ],
        notes: 'High momentum heading into 2027. Protect the 23:00 screens-off cutoff.'
      },
      {
        id: `rev-${getWeekKey(prevMonday)}`,
        weekKey: getWeekKey(prevMonday),
        label: 'Prior Week Debrief',
        score: 7,
        wentWell: [
          { id: 'ww-p1', text: 'Hit 4/4 planned gym strength sessions with progressive overload.' },
          { id: 'ww-p2', text: 'Finished book #5 ahead of schedule.' }
        ],
        didntGoWell: [
          { id: 'dg-p1', text: 'Groceries ran low mid-week leading to two takeout meals.' },
          { id: 'dg-p2', text: 'Procrastinated writing the MVP database schema.' }
        ],
        topThree: [
          { id: 't3-p1', text: 'Finalize weekly supply list and Sunday meal prep', done: true },
          { id: 't3-p2', text: 'Kick off Chapter 5 of DDIA', done: true },
          { id: 't3-p3', text: 'Keep water bottle filled at desk every morning', done: true }
        ],
        notes: 'Good consistency baseline. Planning groceries on Sunday removes mid-week friction.'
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
      { id: 'groc-8', name: 'Electrolyte powder packets', qty: '1 box', category: 'Drinks', checked: false },
      { id: 'groc-9', name: 'Whole bean dark roast coffee', qty: '500 g', category: 'Drinks', checked: false },
      { id: 'groc-10', name: 'Extra-virgin olive oil', qty: '1 bottle', category: 'Pantry', checked: true },
      { id: 'groc-11', name: 'Dark chocolate (85% cacao)', qty: '2 bars', category: 'Pantry', checked: false }
    ]
  };
}

module.exports = { buildSeedData };
