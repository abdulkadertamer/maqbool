import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseId, parseLimit, stripHtml, DOC_TYPES } from '../src/lib/validate.js';

test('parseId accepts positive integers only', () => {
  assert.equal(parseId('42'), 42);
  assert.equal(parseId(' 7 '), 7);
  for (const bad of ['0', '-1', '1.5', 'abc', '', undefined, '1; DROP TABLE jobs', '9'.repeat(20)]) {
    assert.equal(parseId(bad), null, `expected null for ${bad}`);
  }
});

test('parseLimit falls back on junk and clamps to max', () => {
  assert.equal(parseLimit(undefined), 10);
  assert.equal(parseLimit('abc'), 10);
  assert.equal(parseLimit('0'), 10);
  assert.equal(parseLimit('5'), 5);
  assert.equal(parseLimit('500'), 20);
});

test('stripHtml removes tags, entities and extra spaces', () => {
  assert.equal(stripHtml('<p>Hello&nbsp;<b>AI</b>&#39;s   world</p>'), 'Hello AI s world');
  assert.equal(stripHtml(), '');
});

test('doc types match the schema comment', () => {
  assert.deepEqual(DOC_TYPES, ['cover_letter', 'cv_bullets', 'outreach_dm', 'followup_email']);
});
