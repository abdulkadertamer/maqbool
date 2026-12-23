import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import profile from './routes/profile.js';
import jobs from './routes/jobs.js';
import applications from './routes/applications.js';
import chat from './routes/chat.js';
import stats from './routes/stats.js';
import interviews from './routes/interviews.js';
import { isConfigured } from './lib/micromind.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Default to the local Vite dev server rather than every origin.
  const origins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origins.includes('*') ? '*' : origins }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, service: 'maqbool', agentConnected: isConfigured() }));

  // Optional shared secret. Set MAQBOOL_API_KEY whenever the API is reachable
  // from the internet (for example through a Cloudflare tunnel for Flowise).
  const apiKey = process.env.MAQBOOL_API_KEY;
  if (apiKey) {
    app.use('/api', (req, res, next) => {
      if (req.path === '/health') return next();
      const given = req.get('x-api-key') ?? req.get('authorization')?.replace(/^Bearer\s+/i, '');
      if (given !== apiKey) return res.status(401).json({ error: 'Missing or wrong API key' });
      next();
    });
  }

  app.use('/api/profile', profile);
  app.use('/api/jobs', jobs);
  app.use('/api/applications', applications);
  app.use('/api/chat', chat);
  app.use('/api/stats', stats);
  app.use('/api/interviews', interviews);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Central error handler: never leak stack traces or raw database errors.
  app.use((err, _req, res, _next) => {
    console.error('[error]', err.message);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body is not valid JSON' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large' });
    }
    if (err.code === 'NOT_CONFIGURED') {
      return res.status(503).json({ error: err.message });
    }
    if (err.code === 'AGENT_ERROR') {
      return res.status(502).json({ error: err.message, received: err.received });
    }
    res.status(500).json({ error: 'Something went wrong on the server' });
  });

  return app;
}
