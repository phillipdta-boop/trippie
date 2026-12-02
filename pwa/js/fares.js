// Fare log + Opal cap maths. Everything stays on this phone.
export const LOG_KEY = 'trippie.fares.v1';
export const SETTINGS_KEY = 'trippie.settings.v1';

// Opal caps from transportnsw.info/tickets-fares/fares, checked 2 Dec 2026. Update each July.
// daily = Mon–Thu, weekend = Fri–Sun and public holidays, weekly = Monday to Sunday.
export const DEFAULT_CAPS = {
  adult: { daily: 19.3, weekend: 9.65, weekly: 50 },
  child: { daily: 9.65, weekend: 4.8, weekly: 25 },
  concession: { daily: 9.65, weekend: 4.8, weekly: 25 },
  senior: { daily: 2.5, weekend: 2.5, weekly: 17.5 },
};
export const RIDERS = { adult: 'Adult', child: 'Child/Youth', concession: 'Concession', senior: 'Senior/Pensioner' };

// NSW public holidays (Opal charges the weekend cap). Add next year's dates when they're announced.
export const isHoliday = (ymd) => HOLIDAYS.has(ymd);
const HOLIDAYS = new Set([
  '2026-01-01', '2026-01-26', '2026-04-03', '2026-04-04', '2026-04-05', '2026-04-06', '2026-04-25',
  '2026-06-08', '2026-10-05', '2026-12-25', '2026-12-26', '2026-12-28',
  '2027-01-01', '2027-01-26', '2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29', '2027-04-25',
  '2027-06-14', '2027-10-04', '2027-12-25', '2027-12-26', '2027-12-27', '2027-12-28',
]);

/* ---------- storage ---------- */
const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };

export function loadSettings() {
  const s = read(SETTINGS_KEY, {});
  return { rider: RIDERS[s?.rider] ? s.rider : 'adult', caps: s?.caps && typeof s.caps === 'object' ? s.caps : null };
}
export const saveSettings = (s) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
export const capsFor = (s) => s.caps || DEFAULT_CAPS[s.rider] || DEFAULT_CAPS.adult;

export function listLogs() {
  const v = read(LOG_KEY, []);
  return (Array.isArray(v) ? v : []).slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
export function addLog(entry) {
  const e = { ...entry, id: entry.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
  localStorage.setItem(LOG_KEY, JSON.stringify([...listLogs(), e]));
  return e;
}
export const deleteLog = (id) => localStorage.setItem(LOG_KEY, JSON.stringify(listLogs().filter((l) => l.id !== id)));

/* ---------- Sydney calendar ---------- */
const PARTS = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
// Opal's travel day runs 4:00 am to 3:59 am Sydney time (weeks roll over at 4 am Monday),
// so shift the instant back 4 hours before reading the calendar date.
const TRAVEL_DAY_SHIFT_MS = 4 * 3600 * 1000;
function sydDay(t) {
  const p = Object.fromEntries(PARTS.formatToParts(new Date(new Date(t).getTime() - TRAVEL_DAY_SHIFT_MS)).map((x) => [x.type, x.value]));
  const key = `${p.year}-${p.month}-${p.day}`;
  const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday); // 0 = Monday
  // Monday of this week, computed on the calendar date (no time zone involved)
  const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day - dow));
  return { key, dow, month: `${p.year}-${p.month}`, week: d.toISOString().slice(0, 10) };
}

/* ---------- caps ---------- */
const cents = (x) => Math.round(x * 100);

/** Each log with `charged`: what Opal would actually take after daily/weekend and weekly caps. */
export function applyCaps(logs, settings) {
  const caps = capsFor(settings);
  const order = logs.map((l, i) => i).sort((a, b) => Date.parse(logs[a].at) - Date.parse(logs[b].at));
  const dayTot = new Map();
  const weekTot = new Map();
  const out = new Array(logs.length);
  for (const i of order) {
    const l = logs[i];
    const d = sydDay(l.at);
    const dayCap = d.dow >= 4 || HOLIDAYS.has(d.key) ? caps.weekend : caps.daily;
    const dt = dayTot.get(d.key) || 0;
    const wt = weekTot.get(d.week) || 0;
    const c = Math.max(0, Math.min(cents(l.fare || 0), cents(dayCap) - dt, cents(caps.weekly) - wt));
    dayTot.set(d.key, dt + c);
    weekTot.set(d.week, wt + c);
    out[i] = { ...l, charged: c / 100 };
  }
  return out;
}

export function fareStats(logs, settings, now = Date.now()) {
  const caps = capsFor(settings);
  const today = sydDay(now);
  const charged = applyCaps(logs, settings).map((l) => ({ ...l, d: sydDay(l.at) }));
  const total = (list) => list.reduce((s, l) => s + cents(l.charged), 0) / 100;
  const week = charged.filter((l) => l.d.week === today.week);
  const month = charged.filter((l) => l.d.month === today.month);

  const groups = new Map();
  for (const l of month) {
    const k = l.tripId || l.label;
    const g = groups.get(k) || { tripId: l.tripId, label: l.label, spent: 0, trips: 0 };
    g.spent = (cents(g.spent) + cents(l.charged)) / 100;
    g.trips += 1;
    groups.set(k, g);
  }
  const weekSpent = total(week);
  return {
    week: { spent: weekSpent, trips: week.length, cap: caps.weekly, remaining: Math.max(0, (cents(caps.weekly) - cents(weekSpent)) / 100) },
    month: { spent: total(month), trips: month.length },
    avgPerTrip: month.length ? total(month) / month.length : 0,
    byTrip: [...groups.values()].sort((a, b) => b.spent - a.spent),
  };
}
