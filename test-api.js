const assert = require('assert');
const { spawn } = require('child_process');

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;

async function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return await res.json();
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to start within timeout');
}

async function run() {
  const srv = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    const health = await waitForServer();
    assert.strictEqual(health.ok, true, 'health.ok should be true');
    assert.strictEqual(health.dbConnected, true, 'Atlas should be connected');
    console.log('✓ health + Atlas connected');

    // 1. Verify destructive seed guard blocks unconfirmed reset
    const seedBlock = await fetch(`${BASE}/api/seed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.strictEqual(seedBlock.status, 400, 'POST /api/seed without confirm must return 400');
    console.log('✓ seed reset guard blocked accidental wipe (400)');

    // 2. Verify strict input validation rejects invalid payloads
    const badTodo = await fetch(`${BASE}/api/todos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ junk: true }) });
    assert.strictEqual(badTodo.status, 400, 'Todo without title must return 400');
    const badId = await fetch(`${BASE}/api/todos/bad$id!`, { method: 'DELETE' });
    assert.strictEqual(badId.status, 400, 'Invalid ID format must return 400');
    console.log('✓ strict validation rejected invalid payloads & IDs');

    // 3. Full CRUD round-trip with cleanup
    const created = await (await fetch(`${BASE}/api/todos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'API test mission', category: 'App', priority: 'high', recurrence: 'weekdays', status: 'todo' })
    })).json();
    assert.ok(created.id, 'Created todo should have id');
    assert.strictEqual(created.recurrence, 'weekdays');

    const patched = await (await fetch(`${BASE}/api/todos/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'in_progress', focusMins: 25 })
    })).json();
    assert.strictEqual(patched.status, 'in_progress');
    assert.strictEqual(patched.focusMins, 25);

    const del = await (await fetch(`${BASE}/api/todos/${created.id}`, { method: 'DELETE' })).json();
    assert.strictEqual(del.ok, true);
    console.log('✓ CRUD round-trip (POST -> PATCH -> DELETE) passed & cleaned up');

    // 4. Verify export endpoint returns structured JSON
    const exp = await (await fetch(`${BASE}/api/export`)).json();
    assert.ok(Array.isArray(exp.todos) && Array.isArray(exp.habits) && Array.isArray(exp.goals));
    console.log(`✓ export OK (todos=${exp.todos.length}, habits=${exp.habits.length}, goals=${exp.goals.length})`);

    // 5. Verify security headers
    const home = await fetch(`${BASE}/`);
    assert.strictEqual(home.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(home.headers.get('x-frame-options'), 'SAMEORIGIN');
    console.log('✓ security headers & static serving OK');

    console.log('\nALL API TESTS PASSED');
  } finally {
    srv.kill('SIGINT');
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
