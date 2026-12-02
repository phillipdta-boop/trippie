import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { normaliseJourney, normaliseDeparture, trips, departures } from '../src/journeys.js';

const fx = (n) => JSON.parse(readFileSync(new URL('./fixtures/' + n, import.meta.url)));
const env = { TFNSW_KEY: 'k' };
const [direct, withChange, cancelled] = fx('trip.json').journeys.map(normaliseJourney);
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('normaliseJourney', () => {
  it('direct journey has 0 changes and first-leg platform', () => {
    expect(direct.changes).toBe(0);
    expect(direct.depart).toMatchObject({ id: '2000337', name: 'Strathfield Station', platform: '3', planned: '2026-12-02T21:00:00Z', estimated: '2026-12-02T21:03:00Z' });
    expect(direct.arrive).toMatchObject({ name: 'Central Station', platform: '16', estimated: '2026-12-02T21:18:00Z' });
    expect(direct.durationMin).toBe(15);
  });
  it('walk legs do not count as changes', () => {
    expect(withChange.changes).toBe(1);
    expect(withChange.legs.map((l) => l.mode)).toEqual(['bus', 'walk', 'train']);
  });
  it('bus stand parsed as platform', () => {
    expect(withChange.depart.platform).toBe('A');
  });
  it('delayMin from first non-walk leg', () => {
    expect(direct.delayMin).toBe(3);
  });
  it('journey without estimates has delayMin null', () => {
    expect(withChange.delayMin).toBeNull();
    expect(withChange.depart.estimated).toBeNull();
  });
  it('cancelled leg marks journey cancelled', () => {
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.legs[0].cancelled).toBe(true);
    expect(direct.cancelled).toBe(false);
  });
  it('leg fields: line, destination, path, realtimeTripId, stops', () => {
    const leg = direct.legs[0];
    expect(leg).toMatchObject({ mode: 'train', line: 'T9', lineName: 'T9 Northern Line', destination: 'Gordon via Central', realtimeTripId: '129C.1234.101.12.A.8.81234567' });
    expect(leg.path).toEqual([[-33.8717, 151.0942], [-33.877, 151.104], [-33.884, 151.206]]);
    expect(leg.stops.map((s) => s.name)).toEqual(['Strathfield Station', 'Burwood Station', 'Central Station']);
    expect(leg.stops[1]).toMatchObject({ planned: '2026-12-02T21:03:00Z', estimated: null });
  });
  it('points carry lat/lon when the planner gives coords, null otherwise', () => {
    expect(direct.depart).toMatchObject({ lat: -33.8717, lon: 151.0942 });
    expect(direct.legs[0].stops[1]).toMatchObject({ lat: null, lon: null });
  });
  it('journey id is stable for the same service', () => {
    expect(direct.id).toBe(normaliseJourney(fx('trip.json').journeys[0]).id);
    expect(direct.id).not.toBe(withChange.id);
  });
});

describe('stop names', () => {
  const legWith = (stop) => ({ legs: [{ transportation: { product: { class: 1 }, disassembledName: 'T8' },
    origin: { id: 'a', disassembledName: 'Wolli Creek Station', departureTimePlanned: '2026-12-03T00:00:00Z' },
    destination: { id: 'b', disassembledName: 'Mascot Station', arrivalTimePlanned: '2026-12-03T00:06:00Z' },
    stopSequence: [stop] }] });
  it('a stop with no name of its own takes its station name (airport stations came out blank)', () => {
    const j = normaliseJourney(legWith({ id: '2020101', name: '', parent: { id: '202010', name: 'Domestic Airport Station, Mascot', disassembledName: 'Domestic Airport Station' }, arrivalTimePlanned: '2026-12-03T00:03:00Z' }));
    expect(j.legs[0].stops[0].name).toBe('Domestic Airport Station');
  });
  it('a name that is only a platform keeps the platform and takes the station name', () => {
    const j = normaliseJourney(legWith({ id: '202091', disassembledName: 'Platform 2', parent: { name: 'International Airport Station, Mascot', disassembledName: 'International Airport Station' }, arrivalTimePlanned: '2026-12-03T00:04:00Z' }));
    expect(j.legs[0].stops[0]).toMatchObject({ name: 'International Airport Station', platform: '2' });
  });
});

describe('blank stop names from the planner (live: the airport stations come as ", Platform 1")', () => {
  it('trips looks the stop up by id and uses its station name', async () => {
    const raw = { journeys: [{ legs: [{ transportation: { product: { class: 1 }, disassembledName: 'T8' },
      origin: { id: '2205111', disassembledName: 'Wolli Creek Station', departureTimePlanned: '2026-12-03T00:00:00Z' },
      destination: { id: '2020111', disassembledName: 'Mascot Station', arrivalTimePlanned: '2026-12-03T00:06:00Z' },
      stopSequence: [{ id: '2020101', disassembledName: ', Platform 1', arrivalTimePlanned: '2026-12-03T00:03:00Z' }] }] }] };
    const found = { locations: [{ id: '202030', type: 'stop', coord: [-33.93, 151.16], isBest: true, modes: [1], disassembledName: 'International Airport Station', name: 'International Airport Station, Mascot' }] };
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => new Response(JSON.stringify(String(u).includes('stop_finder') ? found : raw)));
    const out = await trips(new URL('https://x/api/trips?from=a&to=b'), env);
    expect(out.journeys[0].legs[0].stops[0]).toMatchObject({ id: '2020101', name: 'International Airport Station', platform: '1' });
    expect(spy.mock.calls.some(([u]) => String(u).includes('stop_finder') && String(u).includes('name_sf=2020101'))).toBe(true);
  });
});

describe('journey ids', () => {
  it('two journeys that start on the same train but continue differently get different ids', () => {
    const raw = fx('trip.json').journeys[1];
    const stayOn = { ...raw, legs: raw.legs.slice(0, 1) };
    expect(normaliseJourney(raw).id).not.toBe(normaliseJourney(stayOn).id);
  });
});

describe('how many options', () => {
  it('asks the planner for 8 journeys and keeps all of them', async () => {
    const many = { journeys: Array.from({ length: 8 }, (_, i) => fx('trip.json').journeys[i % 2]) };
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(many)));
    const out = await trips(new URL('https://x/api/trips?from=a&to=b'), env);
    expect(spy.mock.calls[0][0]).toContain('calcNumberOfTrips=8');
    expect(out.journeys).toHaveLength(8);
  });
});

describe('fares', () => {
  it('journey fare parsed per rider type', () => {
    expect(direct.fare).toEqual({ adult: 4.2, child: 2.1, concession: 2.1, senior: 2.5 });
  });
  it('no tickets → fare null', () => {
    expect(withChange.fare).toBeNull();
  });
  it('scholar counts as child, unknown riders ignored', () => {
    const j = normaliseJourney({ ...fx('trip.json').journeys[1], fare: { tickets: [{ person: 'SCHOLAR', priceBrutto: 1.5 }, { person: 'DOG', priceBrutto: 9 }] } });
    expect(j.fare).toEqual({ adult: null, child: 1.5, concession: null, senior: null });
  });
});

describe('normaliseDeparture', () => {
  it('maps a stop event', () => {
    const d = normaliseDeparture(fx('departure_mon.json').stopEvents[1]);
    expect(d).toEqual({ line: 'T1', mode: 'train', destination: 'Hornsby', planned: '2026-12-02T21:02:00Z', estimated: '2026-12-02T21:06:00Z', delayMin: 4, platform: '17', realtimeTripId: 'B', cancelled: false });
  });
  it('live departure_mon shape: platform from properties.platformName', () => {
    // as returned by TfNSW on 2026-12-02
    const ev = (location, cls) => ({ ...fx('departure_mon.json').stopEvents[1], location, transportation: { ...fx('departure_mon.json').stopEvents[1].transportation, product: { class: cls } } });
    const train = ev({ id: '2135234', name: 'Strathfield Station, Platform 7, Strathfield', disassembledName: 'Strathfield Station, Platform 7, Strathfield', type: 'platform',
      properties: { platform: 'STR7', platformName: 'Platform 7', plannedPlatformName: 'Platform 7' } }, 1);
    const bus = ev({ id: '213519', disassembledName: 'Strathfield Station, Albert Rd, Stand L, Strathfield', type: 'platform',
      properties: { platform: 'L', platformName: 'Strathfield Station, Albert Rd, Stand L' } }, 5);
    expect(normaliseDeparture(train).platform).toBe('7');
    expect(normaliseDeparture(bus).platform).toBe('L');
  });
});

describe('handlers', () => {
  it('trips requires from and to → 400', async () => {
    const e = await trips(new URL('https://x/api/trips?from=1'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('trips uses Sydney time now', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T13:30:00Z'));
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx('trip.json'))));
    const out = await trips(new URL('https://x/api/trips?from=2000337&to=2000340'), env);
    const u = spy.mock.calls[0][0];
    expect(u).toContain('itdDate=20261203');
    expect(u).toContain('itdTime=0030');
    expect(u).toContain('name_origin=2000337');
    expect(out.journeys).toHaveLength(3);
  });
  it('?modes= keeps the planner to those modes (everything else excluded)', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx('trip.json'))));
    await trips(new URL('https://x/api/trips?from=1&to=2&modes=lightrail'), env);
    const u = new URL(spy.mock.calls[0][0]).searchParams;
    expect(u.get('excludedMeans')).toBe('checkbox');
    expect(['1', '2', '5', '7', '9', '11'].every((c) => u.get('exclMOT_' + c) === '1')).toBe(true);
    expect(u.get('exclMOT_4')).toBeNull();
  });
  it('rail kind allows train and Metro only; no ?modes= excludes nothing', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(fx('trip.json'))));
    await trips(new URL('https://x/api/trips?from=1&to=2&modes=train,metro'), env);
    await trips(new URL('https://x/api/trips?from=1&to=2'), env);
    const a = new URL(spy.mock.calls[0][0]).searchParams, b = new URL(spy.mock.calls[1][0]).searchParams;
    expect([a.get('exclMOT_1'), a.get('exclMOT_2'), a.get('exclMOT_4'), a.get('exclMOT_5')]).toEqual([null, null, '1', '1']);
    expect(b.get('excludedMeans')).toBeNull();
  });
  it('at param overrides now', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx('trip.json'))));
    await trips(new URL('https://x/api/trips?from=1&to=2&at=2026-12-24T22:15:00Z'), env);
    expect(spy.mock.calls[0][0]).toContain('itdDate=20261225');
    expect(spy.mock.calls[0][0]).toContain('itdTime=0915');
  });
  it('bad at → 400', async () => {
    const e = await trips(new URL('https://x/api/trips?from=1&to=2&at=nope'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('departures normalised, sorted by estimated ?? planned', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx('departure_mon.json'))));
    const out = await departures(new URL('https://x/api/departures?stop=10101100'), env);
    expect(out.departures.map((d) => d.line)).toEqual(['301', 'T1', 'T9']);
    expect(out.departures[0].cancelled).toBe(true);
  });
  it('departures requires stop → 400', async () => {
    const e = await departures(new URL('https://x/api/departures'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('empty upstream → empty lists', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    expect(await trips(new URL('https://x/api/trips?from=1&to=2'), env)).toEqual({ journeys: [] });
  });
});
