const BASE = "https://gsm-direct-foster-municipal.trycloudflare.com";

const keyword = $keyword || "AI";
const limit = $limit || 10;

const url = `${BASE}/api/jobs/search?keyword=${encodeURIComponent(keyword)}&limit=${limit}`;
// Must match MAQBOOL_API_KEY in server/.env when that is set.
const API_KEY = "";
const res = await fetch(url, API_KEY ? { headers: { "x-api-key": API_KEY } } : undefined);
const data = await res.json();

const light = (data.jobs || []).map(j => ({
  title: j.title,
  company: j.company,
  location: j.location,
  type: j.employment_type,
  url: j.url,
  posted_at: j.posted_at,
}));

return JSON.stringify({ query_used: data.query_used, count: light.length, jobs: light });
