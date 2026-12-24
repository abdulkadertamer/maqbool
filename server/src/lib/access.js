import { timingSafeEqual } from 'node:crypto';

// Who may use the app once it is on the internet:
// - the agents (Flowise custom tools) send MAQBOOL_API_KEY as x-api-key or a Bearer token;
// - a person in the browser signs in with MAQBOOL_BASIC_AUTH ("user:password"), which the
//   browser remembers and sends with every same-origin request, so the dashboard needs no code.
// With neither variable set the app stays open, as before (fine on localhost).

const same = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function accessRule(env = process.env) {
  const apiKey = env.MAQBOOL_API_KEY || '';
  const basic = env.MAQBOOL_BASIC_AUTH || '';
  if (!apiKey && !basic) return null;
  if (basic && !basic.includes(':')) throw new Error('MAQBOOL_BASIC_AUTH must look like user:password');

  return function allowed(req) {
    const auth = req.get('authorization') ?? '';
    if (apiKey) {
      const given = req.get('x-api-key') ?? (/^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '') : null);
      if (given != null && same(given, apiKey)) return true;
    }
    if (basic && /^Basic\s+/i.test(auth)) {
      const decoded = Buffer.from(auth.replace(/^Basic\s+/i, ''), 'base64').toString('utf8');
      if (same(decoded, basic)) return true;
    }
    return false;
  };
}
