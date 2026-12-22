import { test, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.MAQBOOL_API_KEY = 'secret-123';
process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:1/none';
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/lib/db.js');

const server = createApp().listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(async () => { server.close(); await pool.end().catch(() => {}); });

test('health stays open', async () => {
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});

test('other routes need the key', async () => {
  assert.equal((await fetch(`${base}/api/applications/abc`)).status, 401);
  const ok = await fetch(`${base}/api/applications/abc`, { headers: { 'x-api-key': 'secret-123' } });
  assert.equal(ok.status, 400);
  const bearer = await fetch(`${base}/api/applications/abc`, { headers: { Authorization: 'Bearer secret-123' } });
  assert.equal(bearer.status, 400);
});
