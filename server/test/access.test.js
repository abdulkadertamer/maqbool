import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { accessRule } from '../src/lib/access.js';

const req = (headers) => ({ get: (h) => headers[h.toLowerCase()] });
const basic = (s) => `Basic ${Buffer.from(s).toString('base64')}`;

test('no settings: open, as on localhost', () => {
  assert.equal(accessRule({}), null);
});

test('api key and basic auth each let a request in', () => {
  const allowed = accessRule({ MAQBOOL_API_KEY: 'k-123', MAQBOOL_BASIC_AUTH: 'me:pw' });
  assert.equal(allowed(req({ 'x-api-key': 'k-123' })), true);
  assert.equal(allowed(req({ authorization: 'Bearer k-123' })), true);
  assert.equal(allowed(req({ authorization: basic('me:pw') })), true);
  assert.equal(allowed(req({ authorization: basic('me:wrong') })), false);
  assert.equal(allowed(req({ 'x-api-key': 'k-12' })), false);
  assert.equal(allowed(req({})), false);
});

test('a basic auth value without a colon is refused at start-up', () => {
  assert.throws(() => accessRule({ MAQBOOL_BASIC_AUTH: 'nocolon' }));
});

// The built dashboard is served on the same origin, behind the same sign-in.
const dist = mkdtempSync(path.join(tmpdir(), 'maqbool-web-'));
writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Maqbool</title>');
process.env.WEB_DIST = dist;
process.env.MAQBOOL_BASIC_AUTH = 'me:pw';
process.env.MAQBOOL_API_KEY = 'k-123';
process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:1/none';
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/lib/db.js');
const server = createApp().listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(async () => { server.close(); await pool.end().catch(() => {}); });

test('dashboard asks the browser to sign in, then serves the app', async () => {
  const anon = await fetch(`${base}/`);
  assert.equal(anon.status, 401);
  assert.match(anon.headers.get('www-authenticate'), /^Basic/);
  const ok = await fetch(`${base}/interview`, { headers: { authorization: basic('me:pw') } });
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /<title>Maqbool/);
});

test('health stays open for the platform health probe', async () => {
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});
