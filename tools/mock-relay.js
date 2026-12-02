// Local mock of the TfNSW API behind the REAL relay code (worker/src), for testing the app without an
// API key. Simulates one train line (Strathfield ↔ Wynyard) with services every 7 minutes, live delays,
// a cancellation, vehicle positions moving along the track, fares and alerts.
// Usage: node tools/mock-relay.js [port]   → then open the app with ?relay=http://localhost:8787
import { createServer } from 'node:http';
import GtfsRealtimeBindings from '../worker/node_modules/gtfs-realtime-bindings/gtfs-realtime.js';
import worker from '../worker/src/index.js';

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;
const PORT = Number(process.env.PORT || process.argv[2] || 8787);
const MIN = 60000;

// Real station positions along the T1/T2 inner west corridor
const LINE = [
  ['2135223', 'Strathfield Station', -33.8717, 151.0942], ['2134201', 'Burwood Station', -33.8772, 151.1035],
  ['2132151', 'Croydon Station', -33.8823, 151.1157], ['2131224', 'Ashfield Station', -33.8877, 151.1258],
  ['2130222', 'Summer Hill Station', -33.8913, 151.1381], ['2049221', 'Lewisham Station', -33.8936, 151.1475],
  ['2049222', 'Petersham Station', -33.8945, 151.1551], ['2048223', 'Stanmore Station', -33.8945, 151.1640],
  ['2042224', 'Newtown Station', -33.8978, 151.1793], ['2016221', 'Redfern Station', -33.8916, 151.1985],
  ['10101100', 'Central Station', -33.8832, 151.2070], ['2000335', 'Town Hall Station', -33.8734, 151.2068],
  ['2000336', 'Wynyard Station', -33.8659, 151.2053],
].map(([id, name, lat, lon]) => ({ id, name, lat, lon }));
const STAND = { id: '213511', name: 'Strathfield Station, Stand A', lat: -33.8721, lon: 151.0951 };

const iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
const findStation = (id) => LINE.findIndex((s) => s.id === id);
const services = (from = Date.now()) => {
  // a service leaves Strathfield every 7 minutes; minute offsets from "from" (now unless the app asked for later)
  const base = Math.floor(from / (7 * MIN)) * 7 * MIN;
  return Array.from({ length: 8 }, (_, k) => {
    const start = base + (k - 1) * 7 * MIN;
    return { start, delay: k % 3 === 1 ? 2 : 0, cancelled: k === 3, tripId: `MOCK.${start / MIN}.T1` };
  });
};
const runMinutes = 2.2; // between stations

function leg(svc, a, b) {
  const dir = a <= b ? 1 : -1;
  const idx = [];
  for (let i = a; i !== b + dir; i += dir) idx.push(i);
  const t = (i) => svc.start + Math.abs(i - (dir === 1 ? 0 : LINE.length - 1)) * runMinutes * MIN;
  const est = (i) => (svc.delay ? iso(t(i) + svc.delay * MIN) : undefined);
  const stop = (i, platform) => ({ id: LINE[i].id, disassembledName: LINE[i].name + (platform ? `, Platform ${platform}` : ''), coord: [LINE[i].lat, LINE[i].lon] });
  return {
    duration: Math.round(Math.abs(b - a) * runMinutes * 60),
    isCancelled: svc.cancelled, realtimeStatus: svc.cancelled ? ['CANCELLED'] : ['MONITORED'],
    origin: { ...stop(a, dir === 1 ? 4 : 1), departureTimePlanned: iso(t(a)), departureTimeEstimated: est(a) },
    destination: { ...stop(b, dir === 1 ? 3 : 2), arrivalTimePlanned: iso(t(b)), arrivalTimeEstimated: est(b) },
    transportation: { number: 'T1 North Shore & Western Line', disassembledName: 'T1', destination: { name: dir === 1 ? 'Hornsby via Wynyard' : 'Emu Plains' }, product: { class: 1 }, properties: { RealtimeTripId: svc.tripId } },
    stopSequence: idx.map((i) => ({ id: LINE[i].id, disassembledName: LINE[i].name, coord: [LINE[i].lat, LINE[i].lon], arrivalTimePlanned: iso(t(i)), arrivalTimeEstimated: est(i), departureTimePlanned: iso(t(i) + 30000) })),
    coords: pathBetween(a, b),
  };
}
function pathBetween(a, b) {
  const out = [];
  const dir = a <= b ? 1 : -1;
  for (let i = a; i !== b; i += dir) {
    const p = LINE[i], q = LINE[i + dir];
    for (let s = 0; s < 4; s++) { const f = s / 4; out.push([p.lat + (q.lat - p.lat) * f + Math.sin(f * Math.PI) * 0.0006, p.lon + (q.lon - p.lon) * f]); }
  }
  out.push([LINE[b].lat, LINE[b].lon]);
  return out;
}
const fare = { tickets: [
  { person: 'ADULT', priceBrutto: 4.2 }, { person: 'CHILD', priceBrutto: 2.1 },
  { properties: { riderCategoryName: 'Concession' }, priceBrutto: 2.1 }, { person: 'SENIOR', priceBrutto: 2.5 },
] };

function tripResponse(params) {
  let a = findStation(params.get('name_origin'));
  let b = findStation(params.get('name_destination'));
  if (a < 0) a = 0;
  if (b < 0) b = LINE.length - 1;
  if (a === b) return { journeys: [] };
  const now = askedTime(params) ?? Date.now();
  return { journeys: services(now).map((svc) => ({ legs: [leg(svc, a, b)], fare }))
    .filter((j) => Date.parse(j.legs[0].origin.departureTimePlanned) > now - 2 * MIN).slice(0, 6) };
}

// itdDate=YYYYMMDD itdTime=HHMM are Sydney wall-clock time; find the instant that shows that time in Sydney
function askedTime(params) {
  const d = params.get('itdDate'), t = params.get('itdTime');
  if (!d || !t) return null;
  const wall = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4));
  const fmt = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
  for (const h of [10, 11]) {
    const guess = wall - h * 3600000;
    if (fmt.format(guess).replace(':', '') === t) return Math.abs(guess - Date.now()) < 120000 ? null : guess;
  }
  return null;
}

function stopFinder(q) {
  const ql = q.toLowerCase();
  const all = [...LINE, STAND];
  const hits = all.filter((s) => s.name.toLowerCase().includes(ql) || ql.includes(s.name.toLowerCase().replace(' station', '')));
  return { locations: hits.map((s, i) => ({ id: s.id, name: s.name + ', Sydney', disassembledName: s.name, type: 'stop', coord: [s.lat, s.lon], isBest: i === 0, matchQuality: 1000 - i, modes: s === STAND ? [5] : [1] })) };
}

function departureMon(params) {
  const i = Math.max(0, findStation(params.get('name_dm')));
  return { stopEvents: services().map((svc) => {
    const l = leg(svc, 0, LINE.length - 1);
    const s = l.stopSequence[i];
    return { location: { id: LINE[i].id, disassembledName: LINE[i].name + ', Platform 4' }, departureTimePlanned: s.departureTimePlanned, departureTimeEstimated: s.arrivalTimeEstimated, isCancelled: svc.cancelled, transportation: l.transportation, properties: { RealtimeTripId: svc.tripId } };
  }) };
}

const addInfo = { infos: { current: [
  { id: 'mock-1', priority: 'high', subtitle: 'T1 delays near Redfern', content: '<p>A signal fault near Redfern is causing delays of up to 10 minutes. Allow extra travel time.</p>', url: 'https://transportnsw.info/alerts',
    affected: { lines: [{ number: 'T1', product: { class: 1 } }], stops: [{ id: '2016221', name: 'Redfern Station', coord: [-33.8916, 151.1985] }] } },
  { id: 'mock-2', priority: 'low', subtitle: 'Lift out of service at Burwood', content: 'The lift to Platform 1 and 2 is out of service.', affected: { stops: [{ id: '2134201', name: 'Burwood Station', coord: [-33.8772, 151.1035] }] } },
  { id: 'mock-3', priority: 'normal', subtitle: 'M1 trackwork this weekend', content: 'Buses replace Metro between Chatswood and Tallawong.', affected: { lines: [{ number: 'M1', product: { class: 2 } }] } },
] } };

function vehicleFeeds() {
  const now = Date.now();
  const pos = [], tu = [];
  for (const svc of services()) {
    if (svc.cancelled) continue;
    const l = leg(svc, 0, LINE.length - 1);
    const total = Date.parse(l.destination.arrivalTimePlanned) - svc.start;
    const f = (now - svc.start - svc.delay * MIN) / total;
    if (f < 0 || f > 1) continue;
    const pts = l.coords;
    const x = f * (pts.length - 1), k = Math.floor(x), r = x - k;
    const p = pts[k], q = pts[Math.min(k + 1, pts.length - 1)];
    pos.push({ id: svc.tripId, vehicle: { trip: { tripId: svc.tripId, routeId: 'T1' }, position: { latitude: p[0] + (q[0] - p[0]) * r, longitude: p[1] + (q[1] - p[1]) * r, bearing: 70 }, timestamp: Math.floor(now / 1000) } });
    tu.push({ id: 'u' + svc.tripId, tripUpdate: { trip: { tripId: svc.tripId }, stopTimeUpdate: l.stopSequence.map((s) => ({ stopId: s.id, arrival: { time: Math.floor(Date.parse(s.arrivalTimeEstimated || s.arrivalTimePlanned) / 1000), delay: svc.delay * 60 } })) } });
  }
  const enc = (entity) => FeedMessage.encode({ header: { gtfsRealtimeVersion: '2.0', timestamp: Math.floor(now / 1000) }, entity }).finish();
  return { pos: enc(pos), tu: enc(tu) };
}

// Upstream TfNSW, faked
globalThis.fetch = async (input) => {
  const u = new URL(String(input));
  const p = u.searchParams;
  const json = (b) => new Response(JSON.stringify(b), { headers: { 'Content-Type': 'application/json' } });
  if (u.pathname.endsWith('/stop_finder')) return json(stopFinder(p.get('name_sf') || ''));
  if (u.pathname.endsWith('/coord')) return json({ locations: stopFinder('strathfield').locations.map((l, i) => ({ ...l, properties: { distance: String(120 + i * 200) } })) });
  if (u.pathname.endsWith('/trip')) return json(tripResponse(p));
  if (u.pathname.endsWith('/departure_mon')) return json(departureMon(p));
  if (u.pathname.endsWith('/add_info')) return json(addInfo);
  if (u.pathname.includes('/gtfs/vehiclepos/')) { const b = vehicleFeeds().pos; return new Response(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
  if (u.pathname.includes('/gtfs/realtime/')) { const b = vehicleFeeds().tu; return new Response(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
  return new Response('not mocked', { status: 404 });
};

const env = { APP_TOKEN: 'WQF4lNwV10Dk37x6DqNzphRV', TFNSW_KEY: 'mock' };
createServer(async (req, res) => {
  const r = await worker.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers }), env, { waitUntil() {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log('mock relay on http://localhost:' + PORT));
