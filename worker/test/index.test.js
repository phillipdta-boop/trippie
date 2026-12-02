import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../src/index.js';
import { sydneyDateTime } from '../src/tfnsw.js';

const ORIGIN = 'https://phillipdta-boop.github.io';
const env = { APP_TOKEN: 'tok', TFNSW_KEY: 'k' };
const ctx = { waitUntil() {} };

function req(path, { origin = ORIGIN, token = 'tok', method = 'GET' } = {}) {
  const headers = {};
  if (origin) headers.Origin = origin;
  if (token) headers['X-Trippie-Token'] = token;
  return new Request('https://relay.test' + path, { method, headers });
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('router', () => {
  it('health ok', async () => {
    const res = await worker.fetch(req('/api/health'), env, ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('allows localhost origins', async () => {
    const res = await worker.fetch(req('/api/health', { origin: 'http://localhost:5173' }), env, ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
  });

  it('missing token → 401', async () => {
    const res = await worker.fetch(req('/api/health', { token: null }), env, ctx);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('bad_token');
  });

  it('disallowed origin → 403', async () => {
    const res = await worker.fetch(req('/api/health', { origin: 'https://evil.example' }), env, ctx);
    expect(res.status).toBe(403);
  });

  it('OPTIONS preflight → 204', async () => {
    const res = await worker.fetch(req('/api/health', { method: 'OPTIONS', token: null }), env, ctx);
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Trippie-Token');
  });

  it('stops route is wired: empty q → 400 json', async () => {
    const res = await worker.fetch(req('/api/stops?q='), env, ctx);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'missing_q', status: 400 });
  });

  it('trips and departures routes are wired', async () => {
    expect((await worker.fetch(req('/api/trips'), env, ctx)).status).toBe(400);
    expect((await worker.fetch(req('/api/departures'), env, ctx)).status).toBe(400);
  });

  it('alerts route is wired', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    const res = await worker.fetch(req('/api/alerts'), env, ctx);
    expect(await res.json()).toEqual({ alerts: [] });
  });

  it('vehicle routes are wired', async () => {
    expect((await worker.fetch(req('/api/vehicles?mode=bus'), env, ctx)).status).toBe(400);
    expect((await worker.fetch(req('/api/vehicle?mode=train'), env, ctx)).status).toBe(400);
  });

  it('unknown route → 404 json', async () => {
    const res = await worker.fetch(req('/api/nope'), env, ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found', status: 404 });
  });
});

describe('tfnsw upstream', () => {
  it('upstream timeout → 502 json', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation((_u, init) => new Promise((_r, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    const { tfnsw } = await import('../src/tfnsw.js');
    const p = tfnsw(env, '/v1/tp/stop_finder', { name_sf: 'x' }).catch((e) => e);
    const { TIMEOUT_MS } = await import('../src/tfnsw.js');
    expect(TIMEOUT_MS).toBe(14000);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    const err = await p;
    expect(err.status).toBe(502);
    expect(err.message).toBe('upstream_timeout');
  });

  it('sends apikey header and rapidJSON params', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"a":1}'));
    const { tfnsw } = await import('../src/tfnsw.js');
    expect(await tfnsw(env, '/v1/tp/stop_finder', { name_sf: 'Central' })).toEqual({ a: 1 });
    const [url, init] = spy.mock.calls[0];
    expect(url).toContain('https://api.transport.nsw.gov.au/v1/tp/stop_finder?');
    expect(url).toContain('outputFormat=rapidJSON');
    expect(url).toContain('name_sf=Central');
    expect(init.headers.Authorization).toBe('apikey k');
  });

  it('a key pasted with spaces or an "apikey " prefix still sends one clean header', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"a":1}'));
    const { tfnsw } = await import('../src/tfnsw.js');
    await tfnsw({ ...env, TFNSW_KEY: '  apikey k \r\n' }, '/v1/tp/stop_finder', {});
    expect(spy.mock.calls[0][1].headers.Authorization).toBe('apikey k');
  });

  it('upstream 401 carries TfNSW\'s own message as detail (no key in it)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ErrorDetails":{"Message":"Invalid API key"}}', { status: 401 }));
    const { tfnsw } = await import('../src/tfnsw.js');
    const err = await tfnsw(env, '/v1/tp/trip', {}).catch((e) => e);
    expect(err.message).toBe('upstream_401');
    expect(err.detail).toContain('Invalid API key');
  });

  it('error detail reaches the client json', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Not subscribed', { status: 403 }));
    const res = await worker.fetch(req('/api/stops?q=x'), env, ctx);
    expect(await res.json()).toEqual({ error: 'upstream_403', status: 502, detail: 'Not subscribed' });
  });

  it('upstream 500 → UpstreamError 502', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('x', { status: 500 }));
    const { tfnsw } = await import('../src/tfnsw.js');
    const err = await tfnsw(env, '/v1/tp/trip', {}).catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.message).toBe('upstream_500');
  });

  it('sydneyDateTime handles DST and UTC day rollover', () => {
    expect(sydneyDateTime(new Date('2026-12-02T13:30:00Z'))).toEqual({ itdDate: '20261203', itdTime: '0030' });
    expect(sydneyDateTime(new Date('2026-04-04T15:30:00Z'))).toEqual({ itdDate: '20260405', itdTime: '0230' });
    expect(sydneyDateTime(new Date('2026-04-05T16:30:00Z'))).toEqual({ itdDate: '20260406', itdTime: '0230' });
  });
});
