// Route tests that stop before the database, so they run without Postgres.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.MICROMIND_API_URL;
process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:1/none';
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/lib/db.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await pool.end().catch(() => {}); });

const call = (path, opts = {}) => fetch(base + path, {
  ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers ?? {}) },
});

test('health works', async () => {
  const res = await call('/api/health');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).agentConnected, false);
});

test('bad ids get 400, not a database error', async () => {
  for (const [method, path] of [
    ['GET', '/api/applications/abc'],
    ['PATCH', '/api/applications/1.5'],
    ['POST', '/api/applications/x/fit'],
    ['PATCH', '/api/applications/documents/nope/approve'],
    ['PUT', '/api/profile/0'],
  ]) {
    const res = await call(path, method === 'GET' ? { method } : { method, body: '{}' });
    assert.equal(res.status, 400, `${method} ${path}`);
  }
});

test('invalid status, priority and doc type are rejected', async () => {
  let res = await call('/api/applications/1', { method: 'PATCH', body: JSON.stringify({ status: 'Hired' }) });
  assert.equal(res.status, 400);
  res = await call('/api/applications/1', { method: 'PATCH', body: JSON.stringify({ priority: 'Urgent' }) });
  assert.equal(res.status, 400);
  res = await call('/api/applications/1/document', { method: 'POST', body: JSON.stringify({ doc_type: 'essay' }) });
  assert.equal(res.status, 400);
});

test('interview routes validate before touching the database', async () => {
  let res = await call('/api/interviews', { method: 'POST', body: JSON.stringify({ application_id: 'x' }) });
  assert.equal(res.status, 400);
  res = await call('/api/interviews', { method: 'POST', body: JSON.stringify({ application_id: 1, round_type: 'quiz' }) });
  assert.equal(res.status, 400);
  res = await call('/api/interviews/abc');
  assert.equal(res.status, 400);
  res = await call('/api/interviews/1/answer', { method: 'POST', body: JSON.stringify({ answer: '  ' }) });
  assert.equal(res.status, 400);
  res = await call('/api/interviews/1/answer', { method: 'POST', body: JSON.stringify({ answer: 'x'.repeat(5000) }) });
  assert.equal(res.status, 400);
  res = await call('/api/interviews');
  assert.equal(res.status, 400);
});

test('chat without an agent says 503', async () => {
  const res = await call('/api/chat', { method: 'POST', body: JSON.stringify({ message: 'hi' }) });
  assert.equal(res.status, 503);
});

test('broken JSON body gets a clean 400', async () => {
  const res = await call('/api/applications', { method: 'POST', body: '{oops' });
  assert.equal(res.status, 400);
});

test('database failures do not leak details', async () => {
  const res = await call('/api/stats');
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'Something went wrong on the server' });
});

test('unknown api route is 404', async () => {
  assert.equal((await call('/api/nothing')).status, 404);
});
