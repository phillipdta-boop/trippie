// Calls the Transport for NSW Open Data API with the user's key (Worker secret TFNSW_KEY).
const BASE = 'https://api.transport.nsw.gov.au';
const TP_PARAMS = { outputFormat: 'rapidJSON', coordOutputFormat: 'EPSG:4326', version: '10.2.1.42' };
export const TIMEOUT_MS = 8000;

export class UpstreamError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}
export class BadRequest extends Error {
  constructor(message) { super(message); this.status = 400; }
}

/** Sydney local date/time for Trip Planner params, regardless of the Worker's UTC clock. */
export function sydneyDateTime(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return { itdDate: parts.year + parts.month + parts.day, itdTime: parts.hour + parts.minute };
}

/**
 * GET a TfNSW endpoint. Trip Planner paths (/v1/tp/) get the rapidJSON params.
 * opts.ttl caches the raw response in the edge cache (seconds); opts.binary returns an ArrayBuffer.
 */
export async function tfnsw(env, path, params = {}, opts = {}) {
  const qs = new URLSearchParams(path.startsWith('/v1/tp/') ? { ...TP_PARAMS, ...params } : params);
  const url = BASE + path + (qs.toString() ? '?' + qs : '');
  const cache = typeof caches !== 'undefined' ? caches.default : null;

  if (cache && opts.ttl) {
    const hit = await cache.match(url);
    if (hit) return opts.binary ? hit.arrayBuffer() : hit.json();
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: 'apikey ' + env.TFNSW_KEY }, signal: ac.signal });
  } catch (e) {
    throw new UpstreamError(e.name === 'AbortError' ? 'upstream_timeout' : 'upstream_unreachable');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new UpstreamError('upstream_' + res.status);

  const body = opts.binary ? await res.arrayBuffer() : await res.text();
  if (cache && opts.ttl) {
    const copy = new Response(body, { headers: { 'Cache-Control': 'max-age=' + opts.ttl } });
    await cache.put(url, copy);
  }
  if (opts.binary) return body;
  try { return JSON.parse(body); } catch { throw new UpstreamError('upstream_bad_json'); }
}
