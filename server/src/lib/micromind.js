import 'dotenv/config';

const URL_ = process.env.MICROMIND_API_URL;
const KEY = process.env.MICROMIND_API_KEY;
const TIMEOUT_MS = Number(process.env.MICROMIND_TIMEOUT_MS ?? 120000);

export const isConfigured = () => Boolean(URL_);

function agentError(message, received) {
  const e = new Error(message);
  e.code = 'AGENT_ERROR';
  if (received !== undefined) e.received = received;
  return e;
}

/**
 * Send a question to the Maqbool Master Agent running on MicroMind Core.
 * sessionId keeps conversation memory alive (needed by the Coach Agent).
 */
export async function ask(question, { sessionId, vars = {} } = {}) {
  if (!URL_) {
    const e = new Error('MICROMIND_API_URL is not set in server/.env');
    e.code = 'NOT_CONFIGURED';
    throw e;
  }

  const headers = { 'Content-Type': 'application/json' };
  if (KEY) headers.Authorization = `Bearer ${KEY}`;

  const body = { question };
  if (sessionId) {
    body.overrideConfig = { sessionId, vars };
  } else if (Object.keys(vars).length) {
    body.overrideConfig = { vars };
  }

  let res;
  try {
    res = await fetch(URL_, {
      method: 'POST', headers, body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw agentError(timedOut
      ? `MicroMind did not answer within ${Math.round(TIMEOUT_MS / 1000)}s`
      : `Could not reach MicroMind: ${err.message}`);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw agentError(`MicroMind returned ${res.status}`, text.slice(0, 300));
  }

  const data = await res.json().catch(() => {
    throw agentError('MicroMind returned a non-JSON response');
  });
  // Flowise-style responses vary; normalise the common shapes.
  const answer = data.text ?? data.answer ?? data.output ?? data.result ?? '';
  return { answer, raw: data };
}

/**
 * Ask the agent for JSON and parse it defensively.
 * LLMs often wrap JSON in ```json fences even when told not to.
 */
export async function askJSON(question, opts = {}) {
  const { answer, raw } = await ask(question, opts);
  return { data: parseAgentJSON(answer), raw };
}

/** Parse JSON out of an LLM answer that may be wrapped in prose or ``` fences. */
export function parseAgentJSON(answer) {
  const text = String(answer ?? '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;

  try {
    return JSON.parse(candidate);
  } catch {
    // last resort: grab the outermost {...} or [...]
    const m = candidate.match(/[{[][\s\S]*[}\]]/);
    if (m) {
      try { return JSON.parse(m[0]); } catch { /* fall through */ }
    }
    throw agentError('Agent did not return valid JSON', String(answer).slice(0, 500));
  }
}
