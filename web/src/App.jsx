import { useEffect, useState, useRef } from 'react';

// Dev: the API runs on :4000. Built for the container: same origin, so relative paths.
const API = import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

async function api(path, opts) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

function StatCard({ label, value, sub }) {
  return (
    <div className="stat-card">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

function Pipeline() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/applications').then(setRows).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="empty">Couldn't load the pipeline: {error}</div>;
  if (!rows) return <div className="empty">Loading…</div>;
  if (rows.length === 0) return <div className="empty">No applications yet. Save one from the chat to see it here.</div>;

  return (
    <table>
      <thead>
        <tr>
          <th>Company</th><th>Role</th><th>Status</th><th>Fit</th><th>Applied</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="company">{r.company}</td>
            <td className="role">{r.role}</td>
            <td><span className={`badge ${r.status}`}>{r.status}</span></td>
            <td>{r.match_score != null ? `${r.match_score}%` : '—'}</td>
            <td>{r.applied_at ? new Date(r.applied_at).toLocaleDateString() : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stats() {
  const [s, setS] = useState(null);

  useEffect(() => {
    api('/api/stats').then(setS).catch(() => {});
  }, []);

  const f = s?.funnel ?? {};
  return (
    <div className="stats-row">
      <StatCard label="Applications" value={f.total ?? '—'} />
      <StatCard label="Interviews" value={f.interviews ?? '—'} sub={f.interviewRate ? `${f.interviewRate}% rate` : null} />
      <StatCard label="Offers" value={f.offers ?? '—'} />
      <StatCard label="Avg. Fit Score" value={s?.avgScore != null ? `${s.avgScore}%` : '—'} />
    </div>
  );
}

function Chat() {
  const [messages, setMessages] = useState([
    { role: 'system', text: 'Ask Maqbool to find jobs, score a fit, write a cover letter, or check your pipeline.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text }]);
    setBusy(true);
    try {
      const { answer } = await api('/api/chat', { method: 'POST', body: JSON.stringify({ message: text }) });
      setMessages((m) => [...m, { role: 'assistant', text: answer }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', text: `Couldn't reach the agent: ${e.message}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="chat-panel">
      <div className="chat-log" ref={logRef}>
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>{m.text}</div>
        ))}
        {busy && <div className="msg assistant">…</div>}
      </div>
      <div className="chat-input">
        <input
          value={input}
          placeholder="e.g. find me AI internships in Egypt"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button onClick={send} disabled={busy || !input.trim()}>Send</button>
      </div>
    </div>
  );
}


function Interview() {
  const [apps, setApps] = useState(null);
  const [appId, setAppId] = useState('');
  const [round, setRound] = useState('technical');
  const [lang, setLang] = useState('en');
  const [session, setSession] = useState(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/applications').then((rows) => {
      setApps(rows);
      if (rows[0]) setAppId(String(rows[0].id));
    }).catch((e) => setError(e.message));
  }, []);

  const run = async (fn) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const start = () => run(async () => {
    setSession(await api('/api/interviews', {
      method: 'POST',
      body: JSON.stringify({ application_id: Number(appId), round_type: round, language: lang }),
    }));
  });

  const send = () => run(async () => {
    const text = answer.trim();
    if (!text) return;
    setSession(await api(`/api/interviews/${session.id}/answer`, {
      method: 'POST', body: JSON.stringify({ answer: text }),
    }));
    setAnswer('');
  });

  if (apps && apps.length === 0) {
    return <div className="empty">Save an application first, then practise for it here.</div>;
  }

  if (!session) {
    return (
      <div className="interview-setup">
        <label>Application
          <select value={appId} onChange={(e) => setAppId(e.target.value)} disabled={!apps}>
            {(apps ?? []).map((a) => <option key={a.id} value={a.id}>{a.company} · {a.role}</option>)}
          </select>
        </label>
        <label>Round
          <select value={round} onChange={(e) => setRound(e.target.value)}>
            <option value="technical">Technical</option>
            <option value="behavioral">Behavioral</option>
            <option value="hr">HR</option>
          </select>
        </label>
        <label>Language
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="en">English</option>
            <option value="ar">Arabic</option>
          </select>
        </label>
        <button onClick={start} disabled={busy || !appId}>{busy ? 'Preparing questions…' : 'Start mock interview'}</button>
        {error && <div className="notice">{error}</div>}
      </div>
    );
  }

  if (session.status === 'done') {
    return (
      <div className="interview-report">
        <div className="stats-row">
          <StatCard label="Overall" value={`${session.overall_score}/100`} sub={session.verdict || null} />
        </div>
        {session.strengths && <p><strong>Strengths:</strong> {session.strengths}</p>}
        {session.improvements && <p><strong>To improve:</strong> {session.improvements}</p>}
        <ol>
          {session.transcript.map((t, i) => (
            <li key={i}>
              <div className="role">{t.q}</div>
              <div>{t.a}</div>
              <div className="tl-detail">{t.score != null ? `${t.score}/10 · ` : ''}{t.feedback}</div>
            </li>
          ))}
        </ol>
        <button onClick={() => setSession(null)}>New interview</button>
      </div>
    );
  }

  return (
    <div className="interview-step" dir={session.language === 'ar' ? 'rtl' : 'ltr'}>
      <div className="tl-time">Question {session.next.index + 1} of {session.next.total}</div>
      <h3>{session.next.text}</h3>
      <textarea
        rows={6}
        value={answer}
        placeholder="Answer as you would in the real interview"
        onChange={(e) => setAnswer(e.target.value)}
      />
      <button onClick={send} disabled={busy || !answer.trim()}>
        {busy ? (session.next.index + 1 === session.next.total ? 'Scoring…' : 'Saving…') : 'Submit answer'}
      </button>
      {error && <div className="notice">{error}</div>}
    </div>
  );
}


function Activity() {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    api('/api/stats').then((s) => setRows(s.recent ?? [])).catch(() => setRows([]));
  }, []);

  if (!rows) return <div className="empty">Loading…</div>;
  if (rows.length === 0) return <div className="empty">No agent activity recorded yet.</div>;

  return (
    <div className="timeline">
      {rows.map((r, i) => (
        <div className="tl-row" key={i}>
          <span className={`agent-chip ${r.agent}`}>{r.agent}</span>
          <span className="tl-action">{r.action.replace(/_/g, ' ')}</span>
          <span className="tl-detail">{r.company ? `${r.company} — ` : ''}{r.detail}</span>
          <span className="tl-time">{new Date(r.created_at).toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('overview');
  const [health, setHealth] = useState(null);

  useEffect(() => {
    api('/api/health').then(setHealth).catch(() => setHealth({ ok: false }));
  }, []);

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark">M</div>
          <div>
            <h1>Maqbool</h1>
            <span>Career operations, run by agents</span>
          </div>
        </div>
        <div className="tabs">
          <button className={`tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>Overview</button>
          <button className={`tab ${tab === 'activity' ? 'active' : ''}`} onClick={() => setTab('activity')}>Activity</button>
          <button className={`tab ${tab === 'interview' ? 'active' : ''}`} onClick={() => setTab('interview')}>Interview</button>
          <button className={`tab ${tab === 'chat' ? 'active' : ''}`} onClick={() => setTab('chat')}>Chat</button>
        </div>
      </div>

      {health && !health.agentConnected && (
        <div className="notice">The Master Agent isn't connected yet — set MICROMIND_API_URL in server/.env to enable chat.</div>
      )}

      {tab === 'overview' && (
        <>
          <Stats />
          <div className="panel">
            <h2>Pipeline</h2>
            <Pipeline />
          </div>
        </>
      )}

      {tab === 'activity' && (
        <div className="panel">
          <h2>Agent activity</h2>
          <Activity />
        </div>
      )}

      {tab === 'interview' && (
        <div className="panel">
          <h2>Mock interview</h2>
          <Interview />
        </div>
      )}

      {tab === 'chat' && (
        <div className="panel">
          <h2>Ask Maqbool</h2>
          <Chat />
        </div>
      )}
    </div>
  );
}
