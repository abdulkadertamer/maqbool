// Small input helpers shared by the routes. Pure functions, easy to test.

/** Parse a positive integer id from a route param. Returns null when invalid. */
export function parseId(value) {
  const s = String(value ?? '').trim();
  if (!/^\d{1,15}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/** Clamp a ?limit= query value into [1, max], falling back to `fallback`. */
export function parseLimit(value, { fallback = 10, max = 20 } = {}) {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, max);
}

export const DOC_TYPES = ['cover_letter', 'cv_bullets', 'outreach_dm', 'followup_email'];
export const LANGUAGES = ['en', 'ar'];

/** Strip tags and entities from job HTML and collapse whitespace. */
export const stripHtml = (s = '') =>
  String(s).replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

/** Express helper: 400 when :id is not a valid id, else the parsed id. */
export function requireId(req, res, param = 'id') {
  const id = parseId(req.params[param]);
  if (id == null) {
    res.status(400).json({ error: `${param} must be a positive integer` });
    return null;
  }
  return id;
}
