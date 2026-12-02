// Builds pwa/data/network.json (train + Metro lines and stations) from TfNSW GTFS timetable data.
// Run once (and again when a new line opens) with your key in the environment:
//   $env:TFNSW_KEY = '...'; node tools/build-network.js        (PowerShell)
// The key is only sent to api.transport.nsw.gov.au and is never written to disk.
import { writeFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';

const KEY = process.env.TFNSW_KEY;
if (!KEY) { console.error('Set TFNSW_KEY first.'); process.exit(1); }
const FEEDS = [
  { name: 'Sydney Trains', paths: ['/v1/gtfs/schedule/sydneytrains'] },
  { name: 'Metro', paths: ['/v2/gtfs/schedule/metro', '/v1/gtfs/schedule/metro'] },
];
const NEEDED = ['routes.txt', 'trips.txt', 'shapes.txt', 'stops.txt'];
const LINE_COLORS = { T1: '#F99D1C', T2: '#0098CD', T3: '#F37021', T4: '#005AA3', T5: '#C4258F', T6: '#7C3E21', T7: '#6F818E', T8: '#00954C', T9: '#D11F2F', M1: '#168388' };
// NSW TrainLink regional routes (to Brisbane, Melbourne, Perth…) and non-passenger RTTA shapes would zoom the map out to all of Australia
const SKIP_LINES = new Set(['NRC', 'NRW', 'STH', 'WST', 'RTTA_DEF', 'RTTA_REV']);
const STATION_NEAR_LINE_M = 150;
const SIMPLIFY_M = 15;
const SHAPES_PER_LINE = 4;

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  const keys = head.map((k) => k.replace(/^﻿/, '').trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])));
}

const RAD = Math.PI / 180;
const distM = ([a, b], [c, d]) => Math.hypot((d - b) * Math.cos(a * RAD), c - a) * 111320;
function segDistM(p, a, b) {
  const k = Math.cos(p[0] * RAD) * 111320, m = 111320;
  const [px, py, ax, ay, bx, by] = [p[1] * k, p[0] * m, a[1] * k, a[0] * m, b[1] * k, b[0] * m];
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function simplify(pts, tol) {   // Douglas–Peucker
  if (pts.length < 3) return pts;
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDistM(pts[i], pts[0], pts[pts.length - 1]); if (d > max) { max = d; idx = i; } }
  if (max <= tol) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)];
}
const lengthM = (pts) => pts.slice(1).reduce((s, p, i) => s + distM(pts[i], p), 0);
const lineLabel = (s) => (String(s).match(/(?:^|[^A-Z0-9])([TM]\d)(?:$|[^0-9])/) || [])[1] || String(s);

async function download(paths) {
  for (const p of paths) {
    const res = await fetch('https://api.transport.nsw.gov.au' + p, { headers: { Authorization: 'apikey ' + KEY } });
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    console.warn(`  ${p} → HTTP ${res.status}`);
  }
  return null;
}

const lines = [];
const stations = new Map();
for (const feed of FEEDS) {
  console.log('Downloading', feed.name, '…');
  const zip = await download(feed.paths);
  if (!zip) { console.warn(`  Skipping ${feed.name}: no feed available.`); continue; }
  const files = unzipSync(zip,{ filter: (f) => NEEDED.includes(f.name.split('/').pop()) });
  const get = (n) => parseCsv(strFromU8(files[Object.keys(files).find((k) => k.endsWith(n))]));
  const routes = new Map(get('routes.txt').map((r) => [r.route_id, r]));
  const shapeRoute = new Map();
  for (const t of get('trips.txt')) if (t.shape_id && !shapeRoute.has(t.shape_id)) shapeRoute.set(t.shape_id, routes.get(t.route_id));
  const shapes = new Map();
  for (const s of get('shapes.txt')) {
    if (!shapes.has(s.shape_id)) shapes.set(s.shape_id, []);
    shapes.get(s.shape_id).push([+s.shape_pt_sequence, +s.shape_pt_lat, +s.shape_pt_lon]);
  }
  const byLabel = new Map();
  for (const [id, pts] of shapes) {
    const route = shapeRoute.get(id);
    if (!route) continue;
    const label = lineLabel(route.route_short_name || route.route_id);
    if (SKIP_LINES.has(label)) continue;
    const coords = pts.sort((a, b) => a[0] - b[0]).map(([, la, lo]) => [la, lo]);
    if (!byLabel.has(label)) byLabel.set(label, { color: route.route_color ? '#' + route.route_color : null, shapes: [] });
    byLabel.get(label).shapes.push(coords);
  }
  for (const [label, { color, shapes: list }] of byLabel) {
    const kept = [];
    for (const s of list.sort((a, b) => lengthM(b) - lengthM(a))) {
      // skip shapes that mostly run on top of one already kept (the reverse direction, short workings)
      const covered = kept.some((k) => s.filter((_, i) => i % 10 === 0).every((p) => k.some((q, j) => j < k.length - 1 && segDistM(p, q, k[j + 1]) < 60)));
      if (!covered) kept.push(s);
      if (kept.length >= SHAPES_PER_LINE) break;
    }
    kept.forEach((s, i) => lines.push({ id: `${label}-${i}`, label, color: LINE_COLORS[label] || color || '#6F818E', coords: simplify(s, SIMPLIFY_M).map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]) }));
  }
  for (const s of get('stops.txt')) {
    if (s.location_type !== '1') continue;
    const p = [+s.stop_lat, +s.stop_lon];
    const near = [...new Set(lines.filter((l) => l.coords.some((q, j) => j < l.coords.length - 1 && segDistM(p, q, l.coords[j + 1]) < STATION_NEAR_LINE_M)).map((l) => l.label))];
    if (!near.length) continue;
    const prev = stations.get(s.stop_name);
    stations.set(s.stop_name, { id: s.stop_id, name: s.stop_name, lat: +p[0].toFixed(5), lon: +p[1].toFixed(5), lines: [...new Set([...(prev?.lines || []), ...near])].sort() });
  }
}

if (!lines.length) { console.error('No line shapes found, so network.json was left unchanged.'); process.exit(1); }
const out = { built: new Date().toISOString(), lines, stations: [...stations.values()].sort((a, b) => a.name.localeCompare(b.name)) };
const json = JSON.stringify(out);
writeFileSync(new URL('../pwa/data/network.json', import.meta.url), json);
console.log(`Wrote ${lines.length} line shapes (${[...new Set(lines.map((l) => l.label))].sort().join(', ')}), ${out.stations.length} stations, ${(json.length / 1024).toFixed(0)} KB`);
