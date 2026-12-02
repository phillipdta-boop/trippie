// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApi } from '../js/api.js';

const ok = (body) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
beforeEach(() => sessionStorage.clear());

describe('api', () => {
  it('api sends X-Trippie-Token and builds the query', async () => {
    const fetch = vi.fn(() => ok({ stops: [] }));
    const api = createApi({ baseUrl: 'https://relay.test', token: 'tok', fetch });
    const r = await api.get('/api/stops', { q: 'Central Station' });
    expect(r).toEqual({ data: { stops: [] }, stale: false, error: null });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://relay.test/api/stops?q=Central+Station');
    expect(init.headers['X-Trippie-Token']).toBe('tok');
  });
  it('api keeps last good data on error', async () => {
    const fetch = vi.fn().mockReturnValueOnce(ok({ n: 1 })).mockRejectedValueOnce(new TypeError('offline'));
    const api = createApi({ baseUrl: 'https://relay.test', token: 't', fetch });
    await api.get('/api/alerts');
    expect(await api.get('/api/alerts')).toEqual({ data: { n: 1 }, stale: true, error: 'offline' });
  });
  it('relay error json is reported, last good kept', async () => {
    const fetch = vi.fn().mockReturnValueOnce(ok({ n: 1 }))
      .mockReturnValueOnce(Promise.resolve(new Response('{"error":"upstream_timeout","status":502}', { status: 502 })));
    const api = createApi({ baseUrl: 'https://relay.test', token: 't', fetch });
    await api.get('/api/x');
    expect(await api.get('/api/x')).toEqual({ data: { n: 1 }, stale: true, error: 'upstream_timeout' });
  });
  it('no previous data → data null with error', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const api = createApi({ baseUrl: 'https://relay.test', token: 't', fetch });
    expect(await api.get('/api/x')).toEqual({ data: null, stale: false, error: 'offline' });
  });
  it('last good survives a new api instance via sessionStorage', async () => {
    await createApi({ baseUrl: 'https://r', token: 't', fetch: () => ok({ n: 2 }) }).get('/api/y');
    const api2 = createApi({ baseUrl: 'https://r', token: 't', fetch: () => Promise.reject(new TypeError('x')) });
    expect((await api2.get('/api/y')).data).toEqual({ n: 2 });
  });
  it('a request that hangs gives up after 16 s (the TfNSW planner can take 7 s+) and keeps last good data', async () => {
    vi.useFakeTimers();
    try {
      const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
      const fetch = vi.fn().mockReturnValueOnce(ok({ n: 1 })).mockImplementation(hang);
      const api = createApi({ baseUrl: 'https://relay.test', token: 't', fetch });
      await api.get('/api/z');
      const p = api.get('/api/z');
      let settled = false;
      p.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(15000);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await p).toEqual({ data: { n: 1 }, stale: true, error: 'timeout' });
    } finally { vi.useRealTimers(); }
  });
  it('a second call for the same URL while one is pending shares it (no pile-up)', async () => {
    let release;
    const fetch = vi.fn(() => new Promise((r) => { release = () => r(new Response('{"n":3}', { status: 200 })); }));
    const api = createApi({ baseUrl: 'https://relay.test', token: 't', fetch });
    const a = api.get('/api/q'), b = api.get('/api/q');
    release();
    expect(await a).toEqual(await b);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
