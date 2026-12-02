import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { normaliseStops, stops, stopsNear, modeOf } from '../src/stops.js';

const fx = (n) => JSON.parse(readFileSync(new URL('./fixtures/' + n, import.meta.url)));
const env = { TFNSW_KEY: 'k' };
afterEach(() => vi.restoreAllMocks());

describe('normaliseStops', () => {
  it('keeps only type stop, best first', () => {
    const out = normaliseStops(fx('stop_finder.json'));
    expect(out.map((s) => s.id)).toEqual(['10101100', '200070']);
    expect(out[0]).toEqual({ id: '10101100', name: 'Central Station', modes: ['train', 'metro', 'lightrail', 'bus'], lat: -33.884, lon: 151.2062 });
  });
  it('modes mapped 1→train 2→metro 4→lightrail 5→bus, deduplicated', () => {
    expect(normaliseStops(fx('stop_finder.json'))[0].modes).toEqual(['train', 'metro', 'lightrail', 'bus']);
  });
  it('max 10 results', () => {
    const many = { locations: Array.from({ length: 15 }, (_, i) => ({ id: 's' + i, name: 'S' + i, type: 'stop', coord: [-33, 151], modes: [1] })) };
    expect(normaliseStops(many)).toHaveLength(10);
  });
  it('live coord shape: name from STOP_NAME_WITH_PLACE, modes from productClasses', () => {
    // as returned by TfNSW on 2026-12-02: top-level name is literally "undefined, undefined"
    const raw = { locations: [
      { id: 'G213548', isGlobalId: true, name: 'undefined, undefined', type: 'stop', coord: [-33.8705, 151.0957], productClasses: [5, 11],
        properties: { distance: 191, STOP_NAME_WITH_PLACE: 'Cooper St at Roberts St, Strathfield' } },
      { id: '213510', isGlobalId: true, name: 'undefined, undefined', type: 'stop', coord: [-33.8717, 151.0943], productClasses: [1, 5, 7, 11],
        properties: { distance: 9, STOP_NAME_WITH_PLACE: 'Strathfield Station, Strathfield' } },
    ] };
    expect(normaliseStops(raw, { byDistance: true })).toEqual([
      { id: '213510', name: 'Strathfield Station, Strathfield', modes: ['train', 'bus', 'other'], lat: -33.8717, lon: 151.0943 },
      { id: 'G213548', name: 'Cooper St at Roberts St, Strathfield', modes: ['bus'], lat: -33.8705, lon: 151.0957 },
    ]);
  });
  it('near results sorted by distance and coordless dropped', () => {
    expect(normaliseStops(fx('coord.json'), { byDistance: true }).map((s) => s.id)).toEqual(['213511', '2000337']);
  });
  it('missing locations → []', () => {
    expect(normaliseStops({})).toEqual([]);
  });
});

describe('handlers', () => {
  it('empty q → 400', async () => {
    const e = await stops(new URL('https://x/api/stops?q=%20'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('q is passed to stop_finder', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx('stop_finder.json'))));
    const out = await stops(new URL('https://x/api/stops?q=Central'), env);
    expect(spy.mock.calls[0][0]).toContain('name_sf=Central');
    expect(out.stops).toHaveLength(2);
  });
  it('near requires numeric lat/lon → 400', async () => {
    const e = await stopsNear(new URL('https://x/api/stops/near?lat=abc&lon=151'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('near sends lon:lat coord', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx('coord.json'))));
    await stopsNear(new URL('https://x/api/stops/near?lat=-33.87&lon=151.09'), env);
    expect(decodeURIComponent(spy.mock.calls[0][0])).toContain('coord=151.09:-33.87:EPSG:4326');
  });
});

describe('modes filter (add trip by kind)', () => {
  const loc = (id, classes) => ({ id, name: id, type: 'stop', coord: [-33, 151], modes: classes });
  it('product class 4 is light rail', () => {
    expect(modeOf(4)).toBe('lightrail');
  });
  it('filters by modes before the 10-result cut', () => {
    const raw = { locations: [...Array.from({ length: 12 }, (_, i) => loc('t' + i, [1])), loc('lr1', [4]), loc('b1', [5])] };
    expect(normaliseStops(raw, { modes: ['lightrail'] }).map((s) => s.id)).toEqual(['lr1']);
    expect(normaliseStops(raw, { modes: ['train', 'metro'] })).toHaveLength(10);
  });
  it('stops and near pass ?modes= through', async () => {
    const raw = { locations: [loc('t', [1]), loc('b', [5])] };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(raw)));
    expect((await stops(new URL('https://x/api/stops?q=a&modes=bus'), env)).stops.map((s) => s.id)).toEqual(['b']);
    expect((await stopsNear(new URL('https://x/api/stops/near?lat=-33&lon=151&modes=train,metro'), env)).stops.map((s) => s.id)).toEqual(['t']);
  });
});
