require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { MongoClient } = require('mongodb');
const { buildSeedData } = require('./seedData');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const DB_NAME = process.env.MONGODB_DB_NAME || 'batcomputer_2027';

// Security headers (no extra dependency needed)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Lightweight in-memory rate limiter per IP (180 req/min on /api/*)
const rateMap = new Map();
app.use('/api/', (req, res, next) => {
  const key = req.ip || 'local';
  const now = Date.now();
  const entry = rateMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateMap.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  entry.count += 1;
  if (entry.count > 240) {
    return res.status(429).json({ error: 'Too many requests. Please slow down.' });
  }
  next();
});

app.use(express.json({ limit: '256kb' }));
const APP_PASSCODE = (process.env.APP_PASSCODE || '').trim();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(APP_PASSCODE || 'local-only').digest('hex');

function makeAuthToken() {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(String(exp)).digest('hex');
  return `${exp}.${sig}`;
}
function isValidAuthToken(token) {
  if (!token || !token.includes('.')) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(String(exp)).digest('hex');
  try { return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)); } catch { return false; }
}
function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}

app.get('/api/auth/status', (req, res) => {
  res.json({ required: Boolean(APP_PASSCODE), authenticated: !APP_PASSCODE || isValidAuthToken(getCookie(req, 'bc_session')) });
});
app.post('/api/auth/login', (req, res) => {
  if (!APP_PASSCODE) return res.json({ ok: true });
  const supplied = String(req.body?.passcode || '');
  const ok = supplied.length === APP_PASSCODE.length && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(APP_PASSCODE));
  if (!ok) return res.status(401).json({ error: 'Invalid passcode.' });
  res.setHeader('Set-Cookie', `bc_session=${encodeURIComponent(makeAuthToken())}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`);
  res.json({ ok: true });
});
app.post('/api/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'bc_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.use('/api/', (req, res, next) => {
  if (!APP_PASSCODE || req.path.startsWith('/auth/')) return next();
  if (!isValidAuthToken(getCookie(req, 'bc_session'))) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

let mongoClient = null;
let db = null;
let dbConnected = false;
let dbErrorMessage = null;

function uid(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function stripMongoId(doc) {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return rest;
}

function getCollection(name) {
  return db.collection(name);
}

// ---------- Strict Per-Collection Field Validation ----------
const PRIORITIES = new Set(['standard', 'high', 'critical']);
const TODO_STATUSES = new Set(['todo', 'in_progress', 'done']);
const GOAL_STATUSES = new Set(['on_track', 'locked_in', 'at_risk', 'completed']);
const RECURRENCE = new Set(['none', 'daily', 'weekdays', 'weekly']);
const GROCERY_CATS = new Set(['Produce', 'Protein', 'Dairy', 'Pantry', 'Drinks', 'Other']);

function str(v, max = 300) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function num(v, min = 0, max = 1e6, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
function bool(v, fallback = false) {
  return typeof v === 'boolean' ? v : fallback;
}
function safeDate(v) {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '';
}
function pickDefined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function validateLogs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) {
      const val = num(v, 0, 10000, 0);
      if (val > 0) out[k] = Number(val.toFixed(2));
    }
  }
  return out;
}

function validateMilestones(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((m) => ({
    id: str(m?.id, 60) || uid('ms'),
    title: str(m?.title, 200),
    done: bool(m?.done, false)
  })).filter((m) => m.title.length > 0);
}

function validateRunLogs(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).map((r) => ({
    id: str(r?.id, 60) || uid('run'),
    date: safeDate(r?.date) || new Date().toISOString().slice(0, 10),
    distance: Number(num(r?.distance, 0.1, 200, 0).toFixed(2)),
    durationMin: num(r?.durationMin, 0, 1000, 0),
    note: str(r?.note, 180)
  }));
}

function validateBooks(raw) {
  if (!Array.isArray(raw)) return [];
  const validStatus = new Set(['queued', 'reading', 'finished']);
  return raw.slice(0, 100).map((b) => ({
    id: str(b?.id, 60) || uid('bk'),
    title: str(b?.title, 180),
    author: str(b?.author, 120),
    status: validStatus.has(b?.status) ? b.status : 'queued',
    rating: num(b?.rating, 0, 5, 0),
    currentPage: num(b?.currentPage, 0, 5000, 0),
    totalPages: num(b?.totalPages, 0, 5000, 0),
    finishedAt: safeDate(b?.finishedAt)
  })).filter((b) => b.title.length > 0);
}

function validateReviewList(raw, withDone = false) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 30).map((it) => {
    const doc = { id: str(it?.id, 60) || uid('ri'), text: str(it?.text, 300) };
    if (withDone) doc.done = bool(it?.done, false);
    return doc;
  }).filter((it) => it.text.length > 0);
}

function validateSubtasks(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 30).map((s) => ({
    id: str(s?.id, 60) || uid('st'),
    text: str(s?.text, 200),
    done: bool(s?.done, false)
  })).filter((s) => s.text.length > 0);
}

const VALIDATORS = {
  todos(body, isCreate) {
    const out = pickDefined({
      title: body.title !== undefined ? str(body.title, 220) : undefined,
      category: body.category !== undefined ? (str(body.category, 40) || 'Life') : undefined,
      priority: body.priority !== undefined ? (PRIORITIES.has(body.priority) ? body.priority : 'standard') : undefined,
      status: body.status !== undefined ? (TODO_STATUSES.has(body.status) ? body.status : 'todo') : undefined,
      recurrence: body.recurrence !== undefined ? (RECURRENCE.has(body.recurrence) ? body.recurrence : 'none') : undefined,
      dueDate: body.dueDate !== undefined ? safeDate(body.dueDate) : undefined,
      dueTime: body.dueTime !== undefined ? str(body.dueTime, 10) : undefined,
      completed: body.completed !== undefined ? bool(body.completed) : undefined,
      focusMins: body.focusMins !== undefined ? num(body.focusMins, 0, 100000, 0) : undefined,
      estMins: body.estMins !== undefined ? num(body.estMins, 0, 1440, 0) : undefined,
      goalId: body.goalId !== undefined ? str(body.goalId, 64) : undefined,
      subtasks: body.subtasks !== undefined ? validateSubtasks(body.subtasks) : undefined,
      notes: body.notes !== undefined ? str(body.notes, 1000) : undefined,
      createdAt: body.createdAt !== undefined ? (safeDate(body.createdAt) || new Date().toISOString().slice(0, 10)) : undefined
    });
    if (isCreate) {
      if (!out.title) return { error: 'Todo title is required.' };
      out.category = out.category || 'Life';
      out.priority = out.priority || 'standard';
      out.completed = out.completed ?? false;
      out.status = out.status || (out.completed ? 'done' : 'todo');
      out.recurrence = out.recurrence || 'none';
      out.focusMins = out.focusMins ?? 0;
      out.estMins = out.estMins ?? 0;
      out.subtasks = out.subtasks || [];
      out.dueTime = out.dueTime || '';
      out.dueDate = out.dueDate || '';
      out.notes = out.notes || '';
      out.createdAt = out.createdAt || new Date().toISOString().slice(0, 10);
    }
    return { data: out };
  },
  habits(body, isCreate) {
    const out = pickDefined({
      name: body.name !== undefined ? str(body.name, 80) : undefined,
      subtitle: body.subtitle !== undefined ? str(body.subtitle, 160) : undefined,
      icon: body.icon !== undefined ? (str(body.icon, 30) || 'target') : undefined,
      target: body.target !== undefined ? num(body.target, 0.1, 10000, 1) : undefined,
      unit: body.unit !== undefined ? (str(body.unit, 30) || 'unit') : undefined,
      step: body.step !== undefined ? num(body.step, 0.1, 1000, 1) : undefined,
      color: body.color !== undefined ? (/^#[0-9a-fA-F]{6}$/.test(body.color) ? body.color : '#e5b93b') : undefined,
      paused: body.paused !== undefined ? bool(body.paused, false) : undefined,
      order: body.order !== undefined ? num(body.order, 0, 999, 0) : undefined,
      logs: body.logs !== undefined ? validateLogs(body.logs) : undefined
    });
    if (isCreate) {
      if (!out.name) return { error: 'Habit name is required.' };
      out.subtitle = out.subtitle || '';
      out.icon = out.icon || 'target';
      out.target = out.target ?? 1;
      out.unit = out.unit || 'session';
      out.step = out.step ?? (out.target >= 10 ? 5 : 0.5);
      out.color = out.color || '#e5b93b';
      out.logs = out.logs || {};
    }
    return { data: out };
  },
  goals(body, isCreate) {
    const out = pickDefined({
      title: body.title !== undefined ? str(body.title, 160) : undefined,
      category: body.category !== undefined ? (str(body.category, 40) || 'Personal') : undefined,
      kind: body.kind !== undefined ? (str(body.kind, 30) || 'standard') : undefined,
      current: body.current !== undefined ? num(body.current, 0, 1e6, 0) : undefined,
      target: body.target !== undefined ? num(body.target, 0.1, 1e6, 1) : undefined,
      unit: body.unit !== undefined ? str(body.unit, 40) : undefined,
      deadline: body.deadline !== undefined ? safeDate(body.deadline) : undefined,
      status: body.status !== undefined ? (GOAL_STATUSES.has(body.status) ? body.status : 'on_track') : undefined,
      order: body.order !== undefined ? num(body.order, 0, 999, 0) : undefined,
      notes: body.notes !== undefined ? str(body.notes, 1000) : undefined,
      milestones: body.milestones !== undefined ? validateMilestones(body.milestones) : undefined,
      runLogs: body.runLogs !== undefined ? validateRunLogs(body.runLogs) : undefined,
      books: body.books !== undefined ? validateBooks(body.books) : undefined
    });
    if (isCreate) {
      if (!out.title) return { error: 'Goal title is required.' };
      out.category = out.category || 'Personal';
      out.current = out.current ?? 0;
      out.target = out.target ?? 10;
      out.unit = out.unit || 'steps';
      out.status = out.status || 'on_track';
      out.notes = out.notes || '';
      out.milestones = out.milestones || [];
    }
    return { data: out };
  },
  reviews(body, isCreate) {
    const out = pickDefined({
      weekKey: body.weekKey !== undefined ? safeDate(body.weekKey) : undefined,
      label: body.label !== undefined ? str(body.label, 120) : undefined,
      score: body.score !== undefined ? num(body.score, 1, 10, 7) : undefined,
      wentWell: body.wentWell !== undefined ? validateReviewList(body.wentWell, false) : undefined,
      didntGoWell: body.didntGoWell !== undefined ? validateReviewList(body.didntGoWell, false) : undefined,
      topThree: body.topThree !== undefined ? validateReviewList(body.topThree, true) : undefined,
      notes: body.notes !== undefined ? str(body.notes, 3000) : undefined
    });
    if (isCreate) {
      if (!out.weekKey) return { error: 'Valid weekKey (YYYY-MM-DD) is required.' };
      out.label = out.label || 'Weekly Review';
      out.score = out.score ?? 7;
      out.wentWell = out.wentWell || [];
      out.didntGoWell = out.didntGoWell || [];
      out.topThree = out.topThree || [];
      out.notes = out.notes || '';
    }
    return { data: out };
  },
  groceries(body, isCreate) {
    const out = pickDefined({
      name: body.name !== undefined ? str(body.name, 120) : undefined,
      qty: body.qty !== undefined ? str(body.qty, 40) : undefined,
      category: body.category !== undefined ? (GROCERY_CATS.has(body.category) ? body.category : 'Other') : undefined,
      checked: body.checked !== undefined ? bool(body.checked) : undefined
    });
    if (isCreate) {
      if (!out.name) return { error: 'Grocery name is required.' };
      out.qty = out.qty || '';
      out.category = out.category || 'Other';
      out.checked = out.checked ?? false;
    }
    return { data: out };
  }
};

function sanitizeId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(cleaned) ? cleaned : '';
}

async function seedIfEmpty() {
  const metaCol = getCollection('meta');
  const existing = await metaCol.findOne({ key: 'planner_meta' });
  if (existing) return false;
  const counts = await Promise.all([
    getCollection('todos').countDocuments(),
    getCollection('habits').countDocuments(),
    getCollection('goals').countDocuments(),
    getCollection('reviews').countDocuments(),
    getCollection('groceries').countDocuments()
  ]);
  if (counts.some((c) => c > 0)) {
    await metaCol.updateOne(
      { key: 'planner_meta' },
      { $setOnInsert: { key: 'planner_meta', title: 'BATCOMPUTER // 2027 LIFE PLANNER', updatedAt: new Date().toISOString() } },
      { upsert: true }
    );
    return false;
  }
  const seed = buildSeedData();
  await Promise.all([
    getCollection('todos').insertMany(seed.todos),
    getCollection('habits').insertMany(seed.habits),
    getCollection('goals').insertMany(seed.goals),
    getCollection('reviews').insertMany(seed.reviews),
    getCollection('groceries').insertMany(seed.groceries),
    metaCol.insertOne(seed.meta)
  ]);
  return true;
}

async function touchMeta() {
  if (!dbConnected) return;
  await getCollection('meta').updateOne(
    { key: 'planner_meta' },
    { $set: { updatedAt: new Date().toISOString() } },
    { upsert: true }
  );
}

function requireDb(res) {
  if (!dbConnected || !db) {
    res.status(503).json({
      error: 'MongoDB Atlas is not connected.',
      detail: dbErrorMessage || 'Check MONGODB_URI and Atlas Network Access IP allowlist.'
    });
    return false;
  }
  return true;
}

function buildConnectionUri() {
  const rawUri = (process.env.MONGODB_URI || '').trim().replace(/^["']|["']$/g, '');
  if (!rawUri) return '';
  if (rawUri.includes('<db_password>') && process.env.MONGODB_PASSWORD) {
    return rawUri.replace('<db_password>', encodeURIComponent(process.env.MONGODB_PASSWORD.trim().replace(/^["']|["']$/g, '')));
  }
  return rawUri;
}

async function connectMongo() {
  const uri = buildConnectionUri();
  if (!uri) {
    dbConnected = false;
    dbErrorMessage = 'MONGODB_URI is missing in .env';
    return;
  }
  try {
    mongoClient = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8000,
      appName: 'batcomputer-2027-planner'
    });
    await mongoClient.connect();
    await mongoClient.db(DB_NAME).command({ ping: 1 });
    db = mongoClient.db(DB_NAME);
    dbConnected = true;
    dbErrorMessage = null;
    const seeded = await seedIfEmpty();
    console.log(`[BATCOMPUTER] MongoDB Atlas connected (db: ${DB_NAME}${seeded ? ', seeded example data' : ''}).`);
  } catch (err) {
    dbConnected = false;
    dbErrorMessage = err?.message ? err.message.replace(/mongodb(\+srv)?:\/\/[^@\s]+@/gi, 'mongodb://***@') : 'Connection failed';
    console.error(`[BATCOMPUTER] MongoDB Atlas connection failed: ${dbErrorMessage}`);
  }
}

// ---------- Routes ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dbConnected,
    dbName: DB_NAME,
    mode: dbConnected ? 'atlas' : 'disconnected',
    error: dbConnected ? null : dbErrorMessage
  });
});

app.get('/api/state', async (_req, res) => {
  if (!requireDb(res)) return;
  try {
    const [todos, habits, goals, reviews, groceries, meta] = await Promise.all([
      getCollection('todos').find({}).toArray(),
      getCollection('habits').find({}).toArray(),
      getCollection('goals').find({}).toArray(),
      getCollection('reviews').find({}).sort({ weekKey: -1 }).toArray(),
      getCollection('groceries').find({}).toArray(),
      getCollection('meta').findOne({ key: 'planner_meta' })
    ]);
    res.json({
      todos: todos.map(stripMongoId),
      habits: habits.map(stripMongoId),
      goals: goals.map(stripMongoId),
      reviews: reviews.map(stripMongoId),
      groceries: groceries.map(stripMongoId),
      meta: stripMongoId(meta) || { updatedAt: new Date().toISOString() }
    });
  } catch (err) {
    console.error('[BATCOMPUTER] GET /api/state failed:', err.message);
    res.status(500).json({ error: 'Failed to load state from MongoDB Atlas.' });
  }
});

app.patch('/api/meta', async (req, res) => {
  if (!requireDb(res)) return;
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Invalid JSON payload.' });
  }
  const payload = pickDefined({
    totalFocusMinutes: req.body.totalFocusMinutes !== undefined ? num(req.body.totalFocusMinutes, 0, 1e7, 0) : undefined,
    focusSessions: req.body.focusSessions !== undefined ? num(req.body.focusSessions, 0, 1e6, 0) : undefined,
    soundEnabled: req.body.soundEnabled !== undefined ? bool(req.body.soundEnabled) : undefined,
    nonNegotiableId: req.body.nonNegotiableId !== undefined ? str(req.body.nonNegotiableId, 64) : undefined,
    codeRules: Array.isArray(req.body.codeRules)
      ? req.body.codeRules.slice(0, 12).map((r) => ({
          id: sanitizeId(r?.id) || uid('rule'),
          text: str(r?.text, 140),
          logs: validateLogs(r?.logs)
        })).filter((r) => r.text.length > 0)
      : undefined,
    contingencies: Array.isArray(req.body.contingencies)
      ? req.body.contingencies.slice(0, 20).map((c) => ({
          id: sanitizeId(c?.id) || uid('if'),
          trigger: str(c?.trigger, 180),
          response: str(c?.response, 220)
        })).filter((c) => c.trigger.length > 0 && c.response.length > 0)
      : undefined,
    floorModeDate: req.body.floorModeDate !== undefined ? str(req.body.floorModeDate, 16) : undefined,
    dailyPacts: req.body.dailyPacts && typeof req.body.dailyPacts === 'object' && !Array.isArray(req.body.dailyPacts)
      ? Object.fromEntries(
          Object.entries(req.body.dailyPacts)
            .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object')
            .slice(-120)
            .map(([k, v]) => [k, {
              taskId: str(v.taskId, 64),
              taskTitle: str(v.taskTitle, 200),
              deadline: str(v.deadline, 20),
              fallback: str(v.fallback, 240),
              committedAt: str(v.committedAt, 40)
            }])
        )
      : undefined,
    disciplineLog: req.body.disciplineLog && typeof req.body.disciplineLog === 'object' && !Array.isArray(req.body.disciplineLog)
      ? Object.fromEntries(
          Object.entries(req.body.disciplineLog)
            .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object')
            .slice(-180)
            .map(([k, v]) => [k, {
              verdict: ['kept', 'floor', 'broken'].includes(v.verdict) ? v.verdict : 'kept',
              reason: str(v.reason, 240),
              savedAt: str(v.savedAt, 40)
            }])
        )
      : undefined,
    loginLog: req.body.loginLog && typeof req.body.loginLog === 'object' && !Array.isArray(req.body.loginLog)
      ? Object.fromEntries(
          Object.entries(req.body.loginLog)
            .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object')
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-365)
            .map(([k, v]) => [k, {
              firstAt: str(v.firstAt, 40),
              lastAt: str(v.lastAt, 40),
              count: Math.max(1, Math.min(999, Math.round(num(v.count, 1, 999, 1))))
            }])
        )
      : undefined,
    remindersEnabled: req.body.remindersEnabled !== undefined ? bool(req.body.remindersEnabled) : undefined,
    timeBlocks: req.body.timeBlocks && typeof req.body.timeBlocks === 'object' && !Array.isArray(req.body.timeBlocks)
      ? Object.fromEntries(
          Object.entries(req.body.timeBlocks)
            .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v))
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-120)
            .map(([k, arr]) => [k, arr.slice(0, 40).map((b) => ({
              id: sanitizeId(b?.id) || uid('blk'),
              title: str(b?.title, 180),
              startMin: Math.max(0, Math.min(1410, Math.round(num(b?.startMin, 0, 1410, 540)))),
              durationMins: Math.max(15, Math.min(480, Math.round(num(b?.durationMins, 15, 480, 60)))),
              category: str(b?.category, 40) || 'Deep Work',
              todoId: str(b?.todoId, 64),
              habitId: str(b?.habitId, 64),
              done: bool(b?.done, false)
            })).filter((b) => b.title.length > 0)])
        )
      : undefined,
    quickNotes: Array.isArray(req.body.quickNotes)
      ? req.body.quickNotes.slice(0, 120).map((n) => ({
          id: sanitizeId(n?.id) || uid('note'),
          title: str(n?.title, 140),
          body: str(n?.body, 4000),
          tag: str(n?.tag, 30) || 'Idea',
          pinned: bool(n?.pinned, false),
          updatedAt: str(n?.updatedAt, 40) || new Date().toISOString()
        })).filter((n) => n.title.length > 0 || n.body.length > 0)
      : undefined,
    dailyJournal: req.body.dailyJournal && typeof req.body.dailyJournal === 'object' && !Array.isArray(req.body.dailyJournal)
      ? Object.fromEntries(
          Object.entries(req.body.dailyJournal)
            .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string')
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-400)
            .map(([k, v]) => [k, str(v, 400)])
            .filter(([, v]) => v.length > 0)
        )
      : undefined,
    moodLog: req.body.moodLog && typeof req.body.moodLog === 'object' && !Array.isArray(req.body.moodLog)
      ? Object.fromEntries(
          Object.entries(req.body.moodLog)
            .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && ['locked', 'sharp', 'steady', 'tired', 'low'].includes(v))
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-400)
        )
      : undefined,
    accentPreset: req.body.accentPreset !== undefined && ['gold', 'cyan', 'crimson', 'silver'].includes(req.body.accentPreset)
      ? req.body.accentPreset
      : undefined,
    freezeDates: Array.isArray(req.body.freezeDates)
      ? [...new Set(req.body.freezeDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(-120)
      : undefined,
    archivedTodos: Array.isArray(req.body.archivedTodos)
      ? req.body.archivedTodos.slice(0, 500).map((t) => ({
          id: sanitizeId(t?.id) || uid('arc'),
          title: str(t?.title, 220),
          category: str(t?.category, 40) || 'Life',
          priority: PRIORITIES.has(t?.priority) ? t.priority : 'standard',
          completedAt: safeDate(t?.completedAt) || new Date().toISOString().slice(0, 10),
          focusMins: num(t?.focusMins, 0, 100000, 0),
          goalId: str(t?.goalId, 64)
        })).filter((t) => t.title.length > 0)
      : undefined,
    scheduleTemplates: Array.isArray(req.body.scheduleTemplates)
      ? req.body.scheduleTemplates.slice(0, 20).map((tpl) => ({
          id: sanitizeId(tpl?.id) || uid('tpl'),
          name: str(tpl?.name, 80),
          blocks: Array.isArray(tpl?.blocks) ? tpl.blocks.slice(0, 24).map((b) => ({
            title: str(b?.title, 160),
            startMin: Math.max(360, Math.min(1380, Math.round(num(b?.startMin, 360, 1380, 540)))),
            durationMins: Math.max(15, Math.min(480, Math.round(num(b?.durationMins, 15, 480, 60)))),
            category: str(b?.category, 40) || 'Deep Work'
          })).filter((b) => b.title.length > 0) : []
        })).filter((tpl) => tpl.name.length > 0)
      : undefined,
    finance: req.body.finance && typeof req.body.finance === 'object' && !Array.isArray(req.body.finance)
      ? {
          currency: str(req.body.finance.currency, 8) || '$',
          monthlySavingsTarget: num(req.body.finance.monthlySavingsTarget, 0, 1e9, 1000),
          savingsCurrent: num(req.body.finance.savingsCurrent, 0, 1e9, 0),
          noSpendDays: Array.isArray(req.body.finance.noSpendDays)
            ? [...new Set(req.body.finance.noSpendDays.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(-365)
            : [],
          expenses: Array.isArray(req.body.finance.expenses)
            ? req.body.finance.expenses.slice(0, 300).map((ex) => ({
                id: sanitizeId(ex?.id) || uid('exp'),
                date: safeDate(ex?.date) || new Date().toISOString().slice(0, 10),
                label: str(ex?.label, 120),
                amount: num(ex?.amount, 0, 1e8, 0),
                category: str(ex?.category, 40) || 'General',
                impulse: bool(ex?.impulse, false)
              })).filter((ex) => ex.label.length > 0 && ex.amount > 0)
            : []
        }
      : undefined,
    updatedAt: new Date().toISOString()
  });
  try {
    const result = await getCollection('meta').findOneAndUpdate(
      { key: 'planner_meta' },
      { $set: payload, $setOnInsert: { key: 'planner_meta', title: 'BATCOMPUTER // 2027 LIFE PLANNER' } },
      { upsert: true, returnDocument: 'after' }
    );
    res.json(stripMongoId(result));
  } catch (err) {
    console.error('[BATCOMPUTER] PATCH /api/meta failed:', err.message);
    res.status(500).json({ error: 'Failed to update meta.' });
  }
});

// Protected seed reset — refuses accidental wipes!
app.post('/api/seed', async (req, res) => {
  if (!requireDb(res)) return;
  if (req.body?.confirm !== 'RESET_ALL_DATA') {
    return res.status(400).json({
      error: 'Destructive reset blocked. Send { "confirm": "RESET_ALL_DATA" } to re-seed.'
    });
  }
  try {
    const seed = buildSeedData();
    await Promise.all([
      getCollection('todos').deleteMany({}),
      getCollection('habits').deleteMany({}),
      getCollection('goals').deleteMany({}),
      getCollection('reviews').deleteMany({}),
      getCollection('groceries').deleteMany({}),
      getCollection('meta').deleteMany({})
    ]);
    await Promise.all([
      getCollection('todos').insertMany(seed.todos),
      getCollection('habits').insertMany(seed.habits),
      getCollection('goals').insertMany(seed.goals),
      getCollection('reviews').insertMany(seed.reviews),
      getCollection('groceries').insertMany(seed.groceries),
      getCollection('meta').insertOne(seed.meta)
    ]);
    res.json(seed);
  } catch (err) {
    console.error('[BATCOMPUTER] POST /api/seed failed:', err.message);
    res.status(500).json({ error: 'Failed to re-seed database.' });
  }
});

app.get('/api/export', async (_req, res) => {
  if (!requireDb(res)) return;
  try {
    const [todos, habits, goals, reviews, groceries, meta] = await Promise.all([
      getCollection('todos').find({}).toArray(),
      getCollection('habits').find({}).toArray(),
      getCollection('goals').find({}).toArray(),
      getCollection('reviews').find({}).sort({ weekKey: -1 }).toArray(),
      getCollection('groceries').find({}).toArray(),
      getCollection('meta').findOne({ key: 'planner_meta' })
    ]);
    res.setHeader('Content-Disposition', 'attachment; filename="batcomputer-2027-backup.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      todos: todos.map(stripMongoId),
      habits: habits.map(stripMongoId),
      goals: goals.map(stripMongoId),
      reviews: reviews.map(stripMongoId),
      groceries: groceries.map(stripMongoId),
      meta: stripMongoId(meta) || {}
    });
  } catch (err) {
    console.error('[BATCOMPUTER] GET /api/export failed:', err.message);
    res.status(500).json({ error: 'Failed to export backup.' });
  }
});

app.post('/api/import', express.json({ limit: '2mb' }), async (req, res) => {
  if (!requireDb(res)) return;
  const p = req.body;
  if (!p || !Array.isArray(p.todos) || !Array.isArray(p.habits) || !Array.isArray(p.goals)) {
    return res.status(400).json({ error: 'Invalid backup format.' });
  }
  const validateArr = (col, arr, prefix) => (Array.isArray(arr) ? arr : []).slice(0, 500).map((doc) => {
    const { data } = VALIDATORS[col](doc || {}, true);
    if (!data) return null;
    return { ...data, id: sanitizeId(doc?.id) || uid(prefix) };
  }).filter(Boolean);

  try {
    const todos = validateArr('todos', p.todos, 'todo');
    const habits = validateArr('habits', p.habits, 'habit');
    const goals = validateArr('goals', p.goals, 'goal');
    const reviews = validateArr('reviews', p.reviews, 'rev');
    const groceries = validateArr('groceries', p.groceries, 'groc');
    const meta = {
      key: 'planner_meta',
      title: 'BATCOMPUTER // 2027 LIFE PLANNER',
      totalFocusMinutes: num(p.meta?.totalFocusMinutes, 0, 1e7, 0),
      focusSessions: num(p.meta?.focusSessions, 0, 1e6, 0),
      soundEnabled: bool(p.meta?.soundEnabled, false),
      remindersEnabled: bool(p.meta?.remindersEnabled, false),
      loginLog: p.meta?.loginLog && typeof p.meta.loginLog === 'object' ? p.meta.loginLog : {},
      timeBlocks: p.meta?.timeBlocks && typeof p.meta.timeBlocks === 'object' ? p.meta.timeBlocks : {},
      quickNotes: Array.isArray(p.meta?.quickNotes) ? p.meta.quickNotes.slice(0, 120) : [],
      dailyJournal: p.meta?.dailyJournal && typeof p.meta.dailyJournal === 'object' ? p.meta.dailyJournal : {},
      moodLog: p.meta?.moodLog && typeof p.meta.moodLog === 'object' ? p.meta.moodLog : {},
      updatedAt: new Date().toISOString()
    };
    await Promise.all([
      getCollection('todos').deleteMany({}),
      getCollection('habits').deleteMany({}),
      getCollection('goals').deleteMany({}),
      getCollection('reviews').deleteMany({}),
      getCollection('groceries').deleteMany({}),
      getCollection('meta').deleteMany({})
    ]);
    await Promise.all([
      todos.length ? getCollection('todos').insertMany(todos) : Promise.resolve(),
      habits.length ? getCollection('habits').insertMany(habits) : Promise.resolve(),
      goals.length ? getCollection('goals').insertMany(goals) : Promise.resolve(),
      reviews.length ? getCollection('reviews').insertMany(reviews) : Promise.resolve(),
      groceries.length ? getCollection('groceries').insertMany(groceries) : Promise.resolve(),
      getCollection('meta').insertOne(meta)
    ]);
    res.json({ ok: true, counts: { todos: todos.length, habits: habits.length, goals: goals.length, reviews: reviews.length, groceries: groceries.length } });
  } catch (err) {
    console.error('[BATCOMPUTER] POST /api/import failed:', err.message);
    res.status(500).json({ error: 'Failed to import backup.' });
  }
});

app.post('/api/groceries/clear-checked', async (_req, res) => {
  if (!requireDb(res)) return;
  try {
    const result = await getCollection('groceries').deleteMany({ checked: true });
    await touchMeta();
    res.json({ deletedCount: result.deletedCount });
  } catch (err) {
    console.error('[BATCOMPUTER] clear-checked failed:', err.message);
    res.status(500).json({ error: 'Failed to clear checked groceries.' });
  }
});

const ID_PREFIX = { todos: 'todo', habits: 'habit', goals: 'goal', reviews: 'rev', groceries: 'groc' };

for (const name of Object.keys(VALIDATORS)) {
  app.post(`/api/${name}`, async (req, res) => {
    if (!requireDb(res)) return;
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }
    const { data, error } = VALIDATORS[name](req.body, true);
    if (error) return res.status(400).json({ error });
    const id = sanitizeId(req.body.id) || uid(ID_PREFIX[name]);
    const doc = { ...data, id };
    try {
      await getCollection(name).replaceOne({ id }, doc, { upsert: true });
      await touchMeta();
      res.status(201).json(doc);
    } catch (err) {
      console.error(`[BATCOMPUTER] POST /api/${name} failed:`, err.message);
      res.status(500).json({ error: `Failed to save item in ${name}.` });
    }
  });

  app.patch(`/api/${name}/:id`, async (req, res) => {
    if (!requireDb(res)) return;
    const id = sanitizeId(req.params.id);
    if (!id || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Invalid id or payload.' });
    }
    const { data, error } = VALIDATORS[name](req.body, false);
    if (error) return res.status(400).json({ error });
    if (Object.keys(data).length === 0) return res.status(400).json({ error: 'No valid fields to update.' });
    try {
      const result = await getCollection(name).findOneAndUpdate(
        { id },
        { $set: data },
        { returnDocument: 'after' }
      );
      if (!result) return res.status(404).json({ error: `Item not found in ${name}.` });
      await touchMeta();
      res.json(stripMongoId(result));
    } catch (err) {
      console.error(`[BATCOMPUTER] PATCH /api/${name}/${id} failed:`, err.message);
      res.status(500).json({ error: `Failed to update item in ${name}.` });
    }
  });

  app.delete(`/api/${name}/:id`, async (req, res) => {
    if (!requireDb(res)) return;
    const id = sanitizeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id.' });
    try {
      const result = await getCollection(name).deleteOne({ id });
      if (result.deletedCount === 0) return res.status(404).json({ error: `Item not found in ${name}.` });
      await touchMeta();
      res.json({ ok: true, id });
    } catch (err) {
      console.error(`[BATCOMPUTER] DELETE /api/${name}/${id} failed:`, err.message);
      res.status(500).json({ error: `Failed to delete item in ${name}.` });
    }
  });
}

// Graceful JSON parse errors
app.use((err, _req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }
  next(err);
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

async function start() {
  await connectMongo();
  app.listen(PORT, HOST, () => {
    console.log(`[BATCOMPUTER] 2027 Life Planner listening at http://${HOST}:${PORT}`);
  });
}

process.on('SIGINT', async () => {
  if (mongoClient) await mongoClient.close();
  process.exit(0);
});

start();
