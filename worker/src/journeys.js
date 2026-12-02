import { tfnsw, sydneyDateTime, BadRequest } from './tfnsw.js';
import { modeOf } from './stops.js';

const LIVE_TTL = 20;
const PLATFORM_RE = /,\s*(?:Platform|Stand|Wharf|Bay)\s+([\w-]+)\s*$/i;

/** "Central Station, Platform 16" → { name: "Central Station", platform: "16" } */
export function splitPlatform(label = '') {
  const m = label.match(PLATFORM_RE);
  return m ? { name: label.slice(0, m.index), platform: m[1] } : { name: label, platform: null };
}

function point(loc, which) {
  const { name, platform } = splitPlatform(loc.disassembledName || loc.name || '');
  const useArr = which === 'arr' || (which === 'stop' && loc.arrivalTimePlanned);
  const planned = useArr ? loc.arrivalTimePlanned : loc.departureTimePlanned;
  const estimated = useArr ? loc.arrivalTimeEstimated : loc.departureTimeEstimated;
  const [lat, lon] = Array.isArray(loc.coord) ? loc.coord : [null, null];
  return { id: String(loc.id ?? ''), name, platform, planned: planned ?? null, estimated: estimated ?? null, lat: lat ?? null, lon: lon ?? null };
}

const minutesBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);
const isCancelled = (x) => x.isCancelled === true || (x.realtimeStatus || []).includes('CANCELLED');

function normaliseLeg(leg) {
  const t = leg.transportation || {};
  const mode = modeOf(t.product?.class);
  return {
    mode,
    line: mode === 'walk' ? null : (t.disassembledName || null),
    lineName: mode === 'walk' ? null : (t.number || t.disassembledName || null),
    destination: t.destination?.name || null,
    from: point(leg.origin || {}, 'dep'),
    to: point(leg.destination || {}, 'arr'),
    stops: (leg.stopSequence || []).map((s) => point(s, 'stop')),
    realtimeTripId: t.properties?.RealtimeTripId || null,
    cancelled: isCancelled(leg),
    path: (leg.coords || []).filter((c) => Array.isArray(c) && c.length >= 2).map(([lat, lon]) => [lat, lon]),
  };
}

const RIDER = { ADULT: 'adult', CHILD: 'child', SCHOLAR: 'child', SENIOR: 'senior', CONCESSION: 'concession' };
const RIDER_NAME = { adult: 'adult', 'child/youth': 'child', child: 'child', concession: 'concession', 'senior/pensioner': 'senior', senior: 'senior' };

/** Opal fare per rider type from the planner's ticket list (AUD), or null when none is given. */
export function normaliseFare(raw) {
  const tickets = raw.fare?.tickets;
  if (!Array.isArray(tickets) || tickets.length === 0) return null;
  const out = { adult: null, child: null, concession: null, senior: null };
  for (const t of tickets) {
    const rider = RIDER[String(t.person || '').toUpperCase()]
      || RIDER_NAME[String(t.properties?.riderCategoryName || t.name || '').toLowerCase()];
    const price = Number(t.priceBrutto);
    if (rider && Number.isFinite(price) && out[rider] == null) out[rider] = price;
  }
  return out;
}

export function normaliseJourney(raw) {
  const legs = (raw.legs || []).map(normaliseLeg);
  const ride = legs.filter((l) => l.mode !== 'walk');
  const first = ride[0] || legs[0];
  const depart = legs[0].from;
  const arrive = legs[legs.length - 1].to;
  const delayMin = first && first.from.estimated && first.from.planned ? minutesBetween(first.from.planned, first.from.estimated) : null;
  return {
    // every service in it, so two journeys that start on the same train but change differently stay apart
    id: `${(ride.length ? ride : [first]).map((l) => l?.realtimeTripId || l?.line || 'j').join('+')}@${first?.from.planned || depart.planned}`,
    depart: first && legs[0].mode === 'walk' ? { ...depart, platform: first.from.platform } : depart,
    arrive,
    durationMin: minutesBetween(depart.planned, arrive.planned),
    changes: Math.max(0, ride.length - 1),
    delayMin,
    cancelled: legs.some((l) => l.cancelled),
    legs,
    fare: normaliseFare(raw),
  };
}

export function normaliseDeparture(ev) {
  const t = ev.transportation || {};
  // departure_mon names the platform in properties.platformName ("Platform 7", "…, Stand L");
  // its full name has the suburb after it, so the trailing-platform pattern misses it
  const pn = (ev.location?.properties?.platformName || '').match(/(?:^|,\s*)(?:Platform|Stand|Wharf|Bay)\s+([\w-]+)\s*$/i);
  const platform = pn ? pn[1] : splitPlatform(ev.location?.disassembledName || ev.location?.name || '').platform;
  const planned = ev.departureTimePlanned;
  const estimated = ev.departureTimeEstimated || null;
  return {
    line: t.disassembledName || null,
    mode: modeOf(t.product?.class),
    destination: t.destination?.name || '',
    planned,
    estimated,
    delayMin: estimated ? minutesBetween(planned, estimated) : null,
    platform,
    realtimeTripId: ev.properties?.RealtimeTripId || t.properties?.RealtimeTripId || null,
    cancelled: isCancelled(ev),
  };
}

function when(url) {
  const at = url.searchParams.get('at');
  if (!at) return sydneyDateTime(new Date());
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) throw new BadRequest('bad_at');
  return sydneyDateTime(d);
}

// TfNSW product classes per app mode; a trip of one kind excludes every other class.
const MODE_CLASSES = { train: [1], metro: [2], lightrail: [4], bus: [5, 11], coach: [7], ferry: [9] };
const ALL_CLASSES = [1, 2, 4, 5, 7, 9, 11];
function exclusions(url) {
  const modes = (url.searchParams.get('modes') || '').split(',').map((m) => m.trim()).filter((m) => MODE_CLASSES[m]);
  if (!modes.length) return {};
  const keep = new Set(modes.flatMap((m) => MODE_CLASSES[m]));
  if (keep.has(1) || keep.has(5)) keep.add(7); // coaches run as trackwork replacements; keep them with trains and buses
  return { excludedMeans: 'checkbox', ...Object.fromEntries(ALL_CLASSES.filter((c) => !keep.has(c)).map((c) => ['exclMOT_' + c, '1'])) };
}

export async function trips(url, env) {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!from || !to) throw new BadRequest('missing_from_to');
  const raw = await tfnsw(env, '/v1/tp/trip', {
    depArrMacro: 'dep', ...when(url),
    type_origin: 'any', name_origin: from, type_destination: 'any', name_destination: to,
    calcNumberOfTrips: '8', TfNSWTR: 'true', ...exclusions(url),
  }, { ttl: LIVE_TTL });
  return { journeys: (raw.journeys || []).filter((j) => j.legs?.length).slice(0, 8).map(normaliseJourney) };
}

export async function departures(url, env) {
  const stop = url.searchParams.get('stop');
  if (!stop) throw new BadRequest('missing_stop');
  const raw = await tfnsw(env, '/v1/tp/departure_mon', {
    mode: 'direct', type_dm: 'stop', name_dm: stop, departureMonitorMacro: 'true', TfNSWDM: 'true', ...when(url),
  }, { ttl: LIVE_TTL });
  const key = (d) => Date.parse(d.estimated || d.planned);
  return { departures: (raw.stopEvents || []).map(normaliseDeparture).sort((a, b) => key(a) - key(b)).slice(0, 20) };
}
