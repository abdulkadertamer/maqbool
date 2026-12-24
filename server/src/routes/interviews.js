import { Router } from 'express';
import { one, q, logActivity } from '../lib/db.js';
import { askJSON } from '../lib/micromind.js';
import { requireId, LANGUAGES } from '../lib/validate.js';
import {
  ROUND_TYPES, questionPrompt, normalizeQuestions, nextQuestion, scorePrompt, buildReport,
} from '../lib/coach.js';

const r = Router();
const MAX_ANSWER = 4000;

const view = (s) => ({ ...s, next: s.status === 'done' ? null : nextQuestion(s) });

// GET /api/interviews?application_id=  -> past sessions for one application
r.get('/', async (req, res, next) => {
  try {
    const appId = req.query.application_id;
    if (appId === undefined) return res.status(400).json({ error: 'application_id is required' });
    req.params.application_id = appId;
    const id = requireId(req, res, 'application_id'); if (id == null) return;
    res.json(await q(
      `SELECT id, round_type, status, overall_score, created_at FROM interview_sessions
       WHERE application_id=$1 ORDER BY created_at DESC`, [id]));
  } catch (e) { next(e); }
});

// POST /api/interviews  { application_id, round_type, language }  -> plan 5 questions, return the first
r.post('/', async (req, res, next) => {
  try {
    req.params.application_id = req.body?.application_id;
    const appId = requireId(req, res, 'application_id'); if (appId == null) return;
    const { round_type = 'technical', language = 'en' } = req.body;
    if (!ROUND_TYPES.includes(round_type)) {
      return res.status(400).json({ error: `round_type must be one of: ${ROUND_TYPES.join(', ')}` });
    }
    if (!LANGUAGES.includes(language)) {
      return res.status(400).json({ error: `language must be one of: ${LANGUAGES.join(', ')}` });
    }
    const app = await one(`SELECT * FROM applications WHERE id=$1`, [appId]);
    if (!app) return res.status(404).json({ error: 'Not found' });
    const profile = await one(`SELECT * FROM profiles ORDER BY id DESC LIMIT 1`);
    if (!profile) return res.status(400).json({ error: 'No profile yet — parse a CV first' });
    const jd = app.job_id ? (await one(`SELECT jd_text FROM jobs WHERE id=$1`, [app.job_id]))?.jd_text : null;

    const { data } = await askJSON(questionPrompt({ roundType: round_type, language, profile, app, jd }));
    const questions = normalizeQuestions(data);
    const row = await one(
      `INSERT INTO interview_sessions (application_id, round_type, language, questions, transcript, status)
       VALUES ($1,$2,$3,$4,'[]'::jsonb,'in_progress') RETURNING *`,
      [appId, round_type, language, JSON.stringify(questions)]);
    await logActivity(appId, 'coach', 'interview_started', round_type);
    res.json(view(row));
  } catch (e) { next(e); }
});

// GET /api/interviews/:id
r.get('/:id', async (req, res, next) => {
  try {
    const id = requireId(req, res); if (id == null) return;
    const row = await one(`SELECT * FROM interview_sessions WHERE id=$1`, [id]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(view(row));
  } catch (e) { next(e); }
});

// POST /api/interviews/:id/answer  { answer }  -> next question, or the scored report after the last one
r.post('/:id/answer', async (req, res, next) => {
  try {
    const id = requireId(req, res); if (id == null) return;
    const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
    if (!answer) return res.status(400).json({ error: 'answer is required' });
    if (answer.length > MAX_ANSWER) {
      return res.status(400).json({ error: `answer is longer than ${MAX_ANSWER} characters` });
    }
    const s = await one(`SELECT * FROM interview_sessions WHERE id=$1`, [id]);
    if (!s) return res.status(404).json({ error: 'Not found' });
    const current = s.status === 'done' ? null : nextQuestion(s);
    if (!current) return res.status(409).json({ error: 'This interview is already finished' });

    const transcript = [...(s.transcript ?? []), { q: current.text, a: answer }];
    if (transcript.length < s.questions.length) {
      // Guard against two answers racing for the same question.
      const row = await one(
        `UPDATE interview_sessions SET transcript=$2
         WHERE id=$1 AND jsonb_array_length(transcript)=$3 RETURNING *`,
        [id, JSON.stringify(transcript), current.index]);
      if (!row) return res.status(409).json({ error: 'That question was already answered' });
      return res.json(view(row));
    }

    const app = await one(`SELECT * FROM applications WHERE id=$1`, [s.application_id]);
    const { data } = await askJSON(scorePrompt({
      roundType: s.round_type, language: s.language ?? 'en', app: app ?? { company: '', role: '' }, transcript,
    }));
    const report = buildReport(transcript, data);
    const row = await one(
      `UPDATE interview_sessions SET transcript=$2, overall_score=$3, strengths=$4,
         improvements=$5, verdict=$6, status='done'
       WHERE id=$1 AND jsonb_array_length(transcript)=$7 RETURNING *`,
      [id, JSON.stringify(report.transcript), report.overall_score, report.strengths,
       report.improvements, report.verdict, current.index]);
    if (!row) return res.status(409).json({ error: 'That question was already answered' });
    await logActivity(s.application_id, 'coach', 'interview_scored', `score ${report.overall_score}`);
    res.json(view(row));
  } catch (e) { next(e); }
});

export default r;
