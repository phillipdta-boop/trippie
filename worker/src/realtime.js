import GtfsRealtimeBindings from 'gtfs-realtime-bindings';
import { tfnsw, BadRequest } from './tfnsw.js';

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;
const FEED_TTL = 15;
const LR_LINES = ['innerwest', 'cbdandsoutheast', 'parramatta', 'newcastle'];
const FEEDS = {
  train: { pos: '/v2/gtfs/vehiclepos/sydneytrains', tu: '/v2/gtfs/realtime/sydneytrains' },
  metro: { pos: '/v2/gtfs/vehiclepos/metro', tu: '/v2/gtfs/realtime/metro' },
  bus: { pos: '/v1/gtfs/vehiclepos/buses', tu: '/v1/gtfs/realtime/buses' },
  // light rail is published one feed per line
  lightrail: {
    pos: LR_LINES.map((l) => '/v1/gtfs/vehiclepos/lightrail/' + l),
    tu: LR_LINES.map((l) => '/v1/gtfs/realtime/lightrail/' + l),
  },
};

export const decodeFeed = (buf) => FeedMessage.decode(new Uint8Array(buf));
const num = (v) => (v == null ? null : Number(v)); // int64 fields may decode as Long

export function toVehicle(entity) {
  const v = entity.vehicle;
  if (!v?.position || v.position.latitude == null || v.position.longitude == null) return null;
  return {
    tripId: v.trip?.tripId || '',
    route: v.trip?.routeId || '',
    lat: v.position.latitude,
    lon: v.position.longitude,
    bearing: v.position.bearing ?? null,
    timestamp: num(v.timestamp),
  };
}

function modeOf(url) {
  const mode = url.searchParams.get('mode');
  if (!FEEDS[mode]) throw new BadRequest('bad_mode');
  return mode;
}

const feedOne = async (env, path) => decodeFeed(await tfnsw(env, path, {}, { ttl: FEED_TTL, binary: true }));
/** One path, or several merged (light rail); a missing line feed doesn't sink the rest. */
async function feed(env, paths) {
  if (!Array.isArray(paths)) return feedOne(env, paths);
  const got = await Promise.allSettled(paths.map((p) => feedOne(env, p)));
  const ok = got.filter((g) => g.status === 'fulfilled').map((g) => g.value);
  if (!ok.length) throw got[0].reason;
  return { entity: ok.flatMap((m) => m.entity) };
}
const routeMatches = (routeId, route) => routeId === route || routeId.endsWith('_' + route);

export async function vehicles(url, env) {
  const mode = modeOf(url);
  const route = url.searchParams.get('route');
  if (mode === 'bus' && !route) throw new BadRequest('bus_needs_route');
  const msg = await feed(env, FEEDS[mode].pos);
  const out = [];
  for (const e of msg.entity) {
    if (route && !routeMatches(e.vehicle?.trip?.routeId || '', route)) continue;
    const v = toVehicle(e);
    if (v) out.push(v);
  }
  return { vehicles: out };
}

export async function vehicle(url, env) {
  const mode = modeOf(url);
  const tripId = url.searchParams.get('tripId');
  if (!tripId) throw new BadRequest('missing_tripId');

  const [pos, tu] = await Promise.allSettled([feed(env, FEEDS[mode].pos), feed(env, FEEDS[mode].tu)]);
  if (pos.status === 'rejected') throw pos.reason;

  const ent = pos.value.entity.find((e) => e.vehicle?.trip?.tripId === tripId);
  const upd = tu.status === 'fulfilled' ? tu.value.entity.find((e) => e.tripUpdate?.trip?.tripId === tripId) : null;
  const stopTimes = (upd?.tripUpdate.stopTimeUpdate || []).map((s) => {
    const ev = s.arrival?.time != null ? s.arrival : s.departure;
    const t = num(ev?.time);
    // protobufjs exposes unset fields as prototype defaults (0), so check presence explicitly
    const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
    const delay = has(s.arrival, 'delay') ? s.arrival.delay : has(s.departure, 'delay') ? s.departure.delay : null;
    return { stopId: s.stopId || '', time: t ? new Date(t * 1000).toISOString() : null, delaySec: delay == null ? null : Number(delay) };
  });
  return { vehicle: ent ? toVehicle(ent) : null, stopTimes };
}
