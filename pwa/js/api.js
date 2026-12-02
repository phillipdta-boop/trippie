// Client for the Trippie relay. Never throws: returns { data, stale, error } and keeps the last good
// response per URL, so screens can keep showing it (marked stale) when the network or TfNSW fails.
const SS_PREFIX = 'trippie.last.';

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

  async function get(path, params = {}) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''));
    const url = baseUrl + path + (qs.toString() ? '?' + qs : '');
    let error;
    try {
      const res = await fetch(url, { headers: { 'X-Trippie-Token': token } });
      const body = await res.json().catch(() => null);
      if (res.ok && body) { remember(url, body); return { data: body, stale: false, error: null }; }
      error = body?.error || 'http_' + res.status;
    } catch {
      error = 'offline';
    }
    const last = recall(url);
    return { data: last, stale: !!last, error };
  }

  return { get };
}
