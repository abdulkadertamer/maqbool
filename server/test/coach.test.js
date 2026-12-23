import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeQuestions, nextQuestion, buildReport, questionPrompt, QUESTION_COUNT,
} from '../src/lib/coach.js';

test('keeps exactly five questions from several shapes', () => {
  const qs = ['a', 'b', { question: 'c' }, { q: 'd' }, ' e ', 'f'];
  assert.deepEqual(normalizeQuestions({ questions: qs }), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(normalizeQuestions(['1', '2', '3', '4', '5']).length, QUESTION_COUNT);
});

test('too few or missing questions is an agent error', () => {
  for (const bad of [{ questions: ['a', '', 'b'] }, { nope: true }, null]) {
    assert.throws(() => normalizeQuestions(bad), (e) => e.code === 'AGENT_ERROR');
  }
});

test('nextQuestion walks the list and stops at the end', () => {
  const s = { questions: ['q1', 'q2'], transcript: [] };
  assert.deepEqual(nextQuestion(s), { index: 0, total: 2, text: 'q1' });
  s.transcript.push({ q: 'q1', a: 'x' });
  assert.equal(nextQuestion(s).text, 'q2');
  s.transcript.push({ q: 'q2', a: 'y' });
  assert.equal(nextQuestion(s), null);
});

test('report clamps scores and computes the overall score itself', () => {
  const t = [{ q: 'q1', a: 'a1' }, { q: 'q2', a: 'a2' }, { q: 'q3', a: 'a3' }];
  const r = buildReport(t, {
    answers: [{ score: 8, feedback: ' good ' }, { score: 14 }, { score: 'x' }],
    overall_score: 99, strengths: 'clear', improvements: 'numbers', verdict: 'ready',
  });
  assert.deepEqual(r.transcript.map((x) => x.score), [8, 10, null]);
  assert.equal(r.transcript[0].feedback, 'good');
  assert.equal(r.overall_score, 90); // mean of 8 and 10, out of 100; the agent's 99 is ignored
  assert.equal(r.verdict, 'ready');
});

test('a report with no scores at all is refused', () => {
  assert.throws(() => buildReport([{ q: 'q', a: 'a' }], { answers: [] }), (e) => e.code === 'AGENT_ERROR');
});

test('question prompt names the role and asks for projects by name', () => {
  const p = questionPrompt({
    roundType: 'technical', language: 'ar',
    profile: { projects: [{ name: 'Mediscienta' }] }, app: { company: 'X', role: 'ML intern' }, jd: 'PyTorch',
  });
  assert.match(p, /ML intern/);
  assert.match(p, /Mediscienta/);
  assert.match(p, /"ar"/);
});
