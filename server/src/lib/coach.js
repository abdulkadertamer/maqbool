// Coach Agent logic that doesn't need the database: prompts, parsing and scoring.
// The server keeps the interview state, so the agent only has to plan questions
// and score a finished transcript (no chat memory needed on the Flowise side).

export const ROUND_TYPES = ['hr', 'technical', 'behavioral'];
export const QUESTION_COUNT = 5;

const ROUND_BRIEF = {
  hr: 'motivation, availability, salary expectations and culture fit',
  technical: "questions drawn strictly from the job description's stated stack",
  behavioral: 'STAR-format situational questions',
};

export function questionPrompt({ roundType, language, profile, app, jd }) {
  return [
    `You are the Coach Agent. Plan a ${roundType} mock interview (${ROUND_BRIEF[roundType]}).`,
    `Write exactly ${QUESTION_COUNT} questions in language "${language}".`,
    'At least 2 must ask about a project the candidate actually listed, by its name.',
    'Return ONLY JSON: {"questions": [string, ...]}',
    '',
    `COMPANY: ${app.company}\nROLE: ${app.role}`,
    `CANDIDATE PROFILE JSON:\n${JSON.stringify({
      full_name: profile?.full_name, skills: profile?.skills,
      projects: profile?.projects, experience: profile?.experience,
    })}`,
    `JOB DESCRIPTION:\n${jd || '(none saved)'}`,
  ].join('\n');
}

/** Pull a clean list of exactly QUESTION_COUNT questions out of the agent's JSON. */
export function normalizeQuestions(data) {
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list)) throw coachError('Coach Agent did not return a question list');
  const qs = list
    .map((q) => (typeof q === 'string' ? q : q?.question ?? q?.q ?? ''))
    .map((q) => String(q).trim())
    .filter(Boolean);
  if (qs.length < QUESTION_COUNT) {
    throw coachError(`Coach Agent returned ${qs.length} questions, expected ${QUESTION_COUNT}`);
  }
  return qs.slice(0, QUESTION_COUNT);
}

/** Where the interview stands: the next question to ask, or null when all are answered. */
export function nextQuestion(session) {
  const answered = (session.transcript ?? []).length;
  const qs = session.questions ?? [];
  return answered < qs.length ? { index: answered, total: qs.length, text: qs[answered] } : null;
}

export function scorePrompt({ roundType, language, app, transcript }) {
  return [
    `You are the Coach Agent. Score this finished ${roundType} mock interview for ${app.role} at ${app.company}.`,
    'Score each answer 0-10 on relevance, specificity, evidence and structure (one combined number).',
    'Feedback must be specific and usable, never cruel, never flattering. Score only what was said.',
    `Write feedback in language "${language}".`,
    'Return ONLY JSON: {"answers": [{"score": number, "feedback": string}], "strengths": string, "improvements": string, "verdict": string}',
    '',
    `TRANSCRIPT:\n${JSON.stringify(transcript.map(({ q, a }) => ({ q, a })))}`,
  ].join('\n');
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/**
 * Merge the agent's scores into the transcript. The overall score is computed here
 * (mean of the answer scores, out of 100) so it always matches the per-answer scores.
 */
export function buildReport(transcript, data) {
  const scored = Array.isArray(data?.answers) ? data.answers : [];
  const rows = transcript.map((t, i) => {
    const raw = Number(scored[i]?.score);
    return {
      q: t.q,
      a: t.a,
      score: Number.isFinite(raw) ? clamp(Math.round(raw * 10) / 10, 0, 10) : null,
      feedback: String(scored[i]?.feedback ?? '').trim(),
    };
  });
  const scores = rows.map((r) => r.score).filter((s) => s != null);
  if (scores.length === 0) throw coachError('Coach Agent did not score any answer');
  const overall = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10);
  return {
    transcript: rows,
    overall_score: overall,
    strengths: String(data?.strengths ?? '').trim(),
    improvements: String(data?.improvements ?? '').trim(),
    verdict: String(data?.verdict ?? '').trim(),
  };
}

function coachError(message) {
  const e = new Error(message);
  e.code = 'AGENT_ERROR';
  return e;
}
