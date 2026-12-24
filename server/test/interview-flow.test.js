// End-to-end Coach Agent flow against a real (in-memory) Postgres and a fake agent.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const db = new PGlite();
await db.exec(readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../../db/migrations/002_coach.sql', import.meta.url), 'utf8'));
const pgServer = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1' });
await pgServer.start();
const pgPort = Number(String(pgServer.getServerConn()).split(':').pop());

// Fake MicroMind: plans questions, then scores whatever it is sent.
const agentCalls = [];
const agent = (await import('node:http')).createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const { question } = JSON.parse(body);
    agentCalls.push(question);
    const text = question.includes('Plan a')
      ? JSON.stringify({ questions: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'] })
      : '```json\n' + JSON.stringify({
        answers: [7, 8, 6, 9, 10].map((score) => ({ score, feedback: `fb ${score}` })),
        strengths: 'specific', improvements: 'more numbers', verdict: 'ready',
      }) + '\n```';
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ text }));
  });
});
await new Promise((r) => agent.listen(0, '127.0.0.1', r));

process.env.DATABASE_URL = `postgresql://postgres@127.0.0.1:${pgPort}/postgres`;
process.env.DB_SSL = '0';
process.env.DB_POOL_MAX = '1'; // the in-memory Postgres takes one connection at a time
process.env.MICROMIND_API_URL = `http://127.0.0.1:${agent.address().port}/predict`;
delete process.env.MAQBOOL_API_KEY;
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/lib/db.js');

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close(); agent.close();
  await pool.end().catch(() => {});
  await pgServer.stop(); await db.close();
});

const post = (path, body) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json() }));

test('a full mock interview is planned, answered and scored', async () => {
  await db.query(`INSERT INTO profiles (full_name, projects) VALUES ('Abdulkader', '[{"name":"Maqbool"}]')`);
  const app = await post('/api/applications', { company: 'Acme', role: 'AI intern' });
  assert.equal(app.status, 200);

  const start = await post('/api/interviews', { application_id: app.body.id, round_type: 'technical' });
  assert.equal(start.status, 200, JSON.stringify(start.body));
  assert.deepEqual(start.body.next, { index: 0, total: 5, text: 'Q1' });
  assert.match(agentCalls[0], /Maqbool/);

  let step = start;
  for (let i = 0; i < 5; i++) {
    step = await post(`/api/interviews/${start.body.id}/answer`, { answer: `answer ${i + 1}` });
    assert.equal(step.status, 200, JSON.stringify(step.body));
  }
  assert.equal(step.body.status, 'done');
  assert.equal(step.body.next, null);
  assert.equal(step.body.overall_score, 80);
  assert.equal(step.body.transcript[4].a, 'answer 5');
  assert.equal(step.body.transcript[4].feedback, 'fb 10');

  const again = await post(`/api/interviews/${start.body.id}/answer`, { answer: 'late' });
  assert.equal(again.status, 409);

  const list = await fetch(`${base}/api/interviews?application_id=${app.body.id}`).then((r) => r.json());
  assert.equal(list.length, 1);
  const stats = await fetch(`${base}/api/stats`).then((r) => r.json());
  assert.ok(stats.recent.some((x) => x.action === 'interview_scored'));
});

test('unknown application is 404', async () => {
  const r = await post('/api/interviews', { application_id: 9999 });
  assert.equal(r.status, 404);
});
