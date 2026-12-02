// Opal fare estimate for a journey. TfNSW's Trip Planner returns no fares (checked 2026-12-02),
// so the app works them out from the published tables (transportnsw.info, checked 2026-12-02).
import { isHoliday } from './fares.js';

// [upper km, adult peak, adult off-peak, concession/child peak, concession/child off-peak]
const RAIL = [[10, 4.33, 3.03, 2.16, 1.51], [20, 5.38, 3.76, 2.69, 1.88], [35, 6.2, 4.34, 3.1, 2.17], [65, 8.28, 5.79, 4.14, 2.89], [Infinity, 10.66, 7.46, 5.33, 3.73]];
const ROAD = [[3, 3.3, 2.31, 1.65, 1.15], [8, 4.49, 3.14, 2.24, 1.56], [Infinity, 5.77, 4.03, 2.88, 2.01]]; // bus and light rail
const SENIOR_MAX = 2.5;
const TRANSFER = { adult: 2, child: 1, concession: 1, senior: 1 };

// Fare groups: Metro and train share one fare; bus and light rail each have their own.
const GROUP = { train: 'rail', metro: 'rail', bus: 'bus', lightrail: 'lightrail' };
const TABLE = { rail: RAIL, bus: ROAD, lightrail: ROAD };

const RAD = Math.PI / 180;
const distKm = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos(a[0] * RAD), b[0] - a[0]) * 111.32;
const pathKm = (p) => p.slice(1).reduce((s, q, i) => s + distKm(p[i], q), 0);
const point = (s) => (s?.lat != null ? [s.lat, s.lon] : null);

/** Rail is charged on track distance (the leg's route line); bus and light rail tap-on to tap-off. */
function legKm(leg) {
  if (GROUP[leg.mode] === 'rail' && leg.path?.length > 1) return pathKm(leg.path);
  const a = point(leg.from), b = point(leg.to);
  return a && b ? distKm(a, b) : 0;
}

const SYD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Peak: Monday–Thursday (not public holidays), 6:30–10 am and 3–7 pm, by tap-on time. */
export function isPeak(iso) {
  const p = Object.fromEntries(SYD.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  if (!['Mon', 'Tue', 'Wed', 'Thu'].includes(p.weekday) || isHoliday(`${p.year}-${p.month}-${p.day}`)) return false;
  const m = Number(p.hour) * 60 + Number(p.minute);
  return (m >= 390 && m < 600) || (m >= 900 && m < 1140);
}

const cents = (x) => Math.round(x * 100);

/** { adult, child, concession, senior } in dollars, or null when the journey has no fare-paying legs. */
export function estimateFare(journey) {
  // consecutive legs in the same fare group (walks between don't break it) are one fare on their total distance
  const parts = [];
  for (const leg of journey?.legs || []) {
    const g = GROUP[leg.mode];
    if (!g) continue;
    const last = parts[parts.length - 1];
    if (last && last.group === g) last.km += legKm(leg);
    else parts.push({ group: g, km: legKm(leg), peak: isPeak(leg.from.estimated || leg.from.planned) });
  }
  if (!parts.length) return null;
  const out = {};
  for (const rider of ['adult', 'child', 'concession', 'senior']) {
    let total = 0;
    for (const { group, km, peak } of parts) {
      const band = TABLE[group].find(([max]) => km <= max);
      const price = rider === 'adult' ? band[peak ? 1 : 2] : band[peak ? 3 : 4];
      total += cents(rider === 'senior' ? Math.min(price, SENIOR_MAX) : price);
    }
    total -= cents(TRANSFER[rider]) * (parts.length - 1);
    out[rider] = Math.max(0, total) / 100;
  }
  return out;
}
