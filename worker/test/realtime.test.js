import { describe, it, expect, vi, afterEach } from 'vitest';
import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
import { vehicles, vehicle, decodeFeed } from '../src/realtime.js';

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;
const env = { TFNSW_KEY: 'k' };
const header = { gtfsRealtimeVersion: '2.0', timestamp: 1796250000 };

const posFeed = FeedMessage.encode({
  header,
  entity: [
    { id: '1', vehicle: { trip: { tripId: 'T9TRIP', routeId: 'NTH_2a' }, position: { latitude: -33.87, longitude: 151.1, bearing: 90 }, timestamp: 1796249990 } },
    { id: '2', vehicle: { trip: { tripId: 'BUS1', routeId: '2504_526' }, position: { latitude: -33.88, longitude: 151.09 }, timestamp: 1796249980 } },
    { id: '3', vehicle: { trip: { tripId: 'BUS2', routeId: '2504_301' }, position: { latitude: -33.9, longitude: 151.2 }, timestamp: 1796249980 } },
    { id: '4', vehicle: { trip: { tripId: 'NOPOS', routeId: 'X' }, timestamp: 1796249980 } },
  ],
}).finish();

const tuFeed = FeedMessage.encode({
  header,
  entity: [{
    id: 'u1',
    tripUpdate: {
      trip: { tripId: 'T9TRIP' },
      stopTimeUpdate: [
        { stopId: '213110', arrival: { time: 1796250180, delay: 120 } },
        { stopId: '2000340', departure: { time: 1796250900 } },
      ],
    },
  }],
}).finish();

const bytes = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
function mockFeeds() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) =>
    new Response(bytes(String(u).includes('vehiclepos') ? posFeed : tuFeed)));
}
afterEach(() => vi.restoreAllMocks());

describe('decodeFeed', () => {
  it('decodes a FeedMessage from an ArrayBuffer', () => {
    expect(decodeFeed(bytes(posFeed)).entity).toHaveLength(4);
  });
});

describe('vehicles', () => {
  it('vehicles(train) returns those with lat/lon from the trains feed', async () => {
    const spy = mockFeeds();
    const out = await vehicles(new URL('https://x/api/vehicles?mode=train'), env);
    expect(spy.mock.calls[0][0]).toContain('/v2/gtfs/vehiclepos/sydneytrains');
    expect(out.vehicles).toHaveLength(3);
    expect(out.vehicles[0]).toEqual({ tripId: 'T9TRIP', route: 'NTH_2a', lat: expect.closeTo(-33.87, 4), lon: expect.closeTo(151.1, 4), bearing: 90, timestamp: 1796249990 });
  });
  it('entities without position skipped', async () => {
    mockFeeds();
    const out = await vehicles(new URL('https://x/api/vehicles?mode=metro'), env);
    expect(out.vehicles.find((v) => v.tripId === 'NOPOS')).toBeUndefined();
  });
  it('bus without route → 400', async () => {
    const e = await vehicles(new URL('https://x/api/vehicles?mode=bus'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('bus filtered by route (route number suffix)', async () => {
    const spy = mockFeeds();
    const out = await vehicles(new URL('https://x/api/vehicles?mode=bus&route=526'), env);
    expect(spy.mock.calls[0][0]).toContain('/v1/gtfs/vehiclepos/buses');
    expect(out.vehicles.map((v) => v.tripId)).toEqual(['BUS1']);
  });
  it('bad mode → 400', async () => {
    const e = await vehicles(new URL('https://x/api/vehicles?mode=ferry'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
});

describe('vehicle', () => {
  it('vehicle by tripId returns position and stopTimes', async () => {
    mockFeeds();
    const out = await vehicle(new URL('https://x/api/vehicle?mode=train&tripId=T9TRIP'), env);
    expect(out.vehicle.tripId).toBe('T9TRIP');
    expect(out.stopTimes).toEqual([
      { stopId: '213110', time: new Date(1796250180 * 1000).toISOString(), delaySec: 120 },
      { stopId: '2000340', time: new Date(1796250900 * 1000).toISOString(), delaySec: null },
    ]);
  });
  it('unknown tripId returns vehicle null', async () => {
    mockFeeds();
    expect(await vehicle(new URL('https://x/api/vehicle?mode=train&tripId=ZZZ'), env)).toEqual({ vehicle: null, stopTimes: [] });
  });
  it('missing tripId → 400', async () => {
    const e = await vehicle(new URL('https://x/api/vehicle?mode=train'), env).catch((x) => x);
    expect(e.status).toBe(400);
  });
  it('trip updates feed failure still returns the position', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) =>
      String(u).includes('vehiclepos') ? new Response(bytes(posFeed)) : new Response('x', { status: 503 }));
    const out = await vehicle(new URL('https://x/api/vehicle?mode=train&tripId=T9TRIP'), env);
    expect(out.vehicle.tripId).toBe('T9TRIP');
    expect(out.stopTimes).toEqual([]);
  });
});

describe('light rail', () => {
  it('vehicles(lightrail) reads every light rail line feed and merges them', async () => {
    const spy = mockFeeds();
    const out = await vehicles(new URL('https://x/api/vehicles?mode=lightrail'), env);
    const paths = spy.mock.calls.map((c) => String(c[0]));
    expect(paths.filter((p) => p.includes('/lightrail/')).length).toBeGreaterThan(1);
    expect(out.vehicles.length).toBeGreaterThan(0);
  });
  it('one light rail line feed failing still returns the others', async () => {
    let n = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => (n++ === 0 ? new Response('x', { status: 404 }) : new Response(bytes(posFeed))));
    const out = await vehicles(new URL('https://x/api/vehicles?mode=lightrail'), env);
    expect(out.vehicles.length).toBeGreaterThan(0);
  });
});
