import { createApp } from './app.js';
import { isConfigured } from './lib/micromind.js';

const PORT = process.env.PORT ?? 4000;
createApp().listen(PORT, () => {
  console.log(`\n  Maqbool API  →  http://localhost:${PORT}`);
  console.log(`  Master Agent →  ${isConfigured() ? 'connected' : 'NOT SET (see server/.env)'}\n`);
});
