// Client for the Trippie relay. Never throws: returns { data, stale, error } and keeps the last good
// response per URL, so screens can keep showing it (marked stale) when the network or TfNSW fails.
const SS_PREFIX = 'trippie.last.';
const TIMEOUT_MS = 16000; // the relay gives up on TfNSW after 14 s, so anything longer is the network

export function createApi({ baseUrl, token, fetch = globalThis.fetch.bind(globalThis) }) {
  const mem = new Map();

  const remember = (url, data) => {
    mem.set(url, data);
    try { sessionStorage.setItem(SS_PREFIX + url, JSON.stringify(data)); } catch { /* quota: memory copy is enough */ }
  };
  const recall = (url) => {
    if (mem.has(url)) return mem.get(url);
    try { const v = sessionStorage.getItem(SS_PREFIX + url); return v ? JSON.parse(v) : null; } catch { return null; }
  };

  // One request per URL at a time: a poll that fires while the last one is still waiting
  // (tunnels, captive Wi-Fi) shares it instead of piling another on top.
  const pending = new Map();

  async function load(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    let error;
    try {
      const res = await fetch(url, { headers: { 'X-Trippie-Token': token }, signal: ctl.signal });
      const body = await res.json().catch(() => null);
      if (res.ok && body) { remember(url, body); return { data: body, stale: false, error: null }; }
      error = body?.error || 'http_' + res.status;
    } catch {
      error = ctl.signal.aborted ? 'timeout' : 'offline';
    } finally {
      clearTimeout(timer);
    }
    const last = recall(url);
    return { data: last, stale: !!last, error };
  }

  function get(path, params = {}) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
    const url = baseUrl + path + (qs.toString() ? '?' + qs : '');
    if (!pending.has(url)) pending.set(url, load(url).finally(() => pending.delete(url)));
    return pending.get(url);
  }

  return { get };
}
