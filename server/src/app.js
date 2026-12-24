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
import { accessRule } from './lib/access.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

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

  // Set MAQBOOL_API_KEY (agents) and/or MAQBOOL_BASIC_AUTH (people) whenever the app is
  // reachable from the internet: through a tunnel for Flowise, or deployed (DEPLOY.md).
  const allowed = accessRule();
  if (allowed) {
    app.use((req, res, next) => {
      if (req.path === '/api/health' || allowed(req)) return next();
      if (req.path.startsWith('/api/')) {
        return res.status(401).json({ error: 'Missing or wrong API key' });
      }
      res.set('WWW-Authenticate', 'Basic realm="Maqbool", charset="UTF-8"');
      return res.status(401).send('Sign in to use Maqbool.');
    });
  }

  app.use('/api/profile', profile);
  app.use('/api/jobs', jobs);
  app.use('/api/applications', applications);
  app.use('/api/chat', chat);
  app.use('/api/stats', stats);
  app.use('/api/interviews', interviews);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // In the container the built dashboard is served from here, on the same origin as the API.
  const webDist = process.env.WEB_DIST ?? path.resolve(HERE, '../../web/dist');
  if (existsSync(path.join(webDist, 'index.html'))) {
    app.use(express.static(webDist, { index: 'index.html', maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
  }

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
