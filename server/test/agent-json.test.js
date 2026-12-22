import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAgentJSON } from '../src/lib/micromind.js';

test('parses plain JSON', () => {
  assert.deepEqual(parseAgentJSON('{"a":1}'), { a: 1 });
});

test('parses JSON inside a ```json fence with prose around it', () => {
  const answer = 'Here you go:\n```json\n{"match_score": 80}\n```\nGood luck!';
  assert.deepEqual(parseAgentJSON(answer), { match_score: 80 });
});

test('falls back to the outermost object in prose', () => {
  assert.deepEqual(parseAgentJSON('Result: {"ok": true} done'), { ok: true });
});

test('throws an AGENT_ERROR with the raw answer when nothing parses', () => {
  assert.throws(() => parseAgentJSON('no json here'), (e) => {
    assert.equal(e.code, 'AGENT_ERROR');
    assert.equal(e.received, 'no json here');
    return true;
  });
});
