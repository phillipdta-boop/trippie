// Formatting helpers: countdowns, Sydney clock times, delays, line pills, money.
const LINE_COLORS = {
  T1: '#F99D1C', T2: '#0098CD', T3: '#F37021', T4: '#005AA3', T5: '#C4258F',
  T6: '#7C3E21', T7: '#6F818E', T8: '#00954C', T9: '#D11F2F', M1: '#168388',
};
const MODE_COLORS = { train: '#F6891F', metro: '#168388', bus: '#00B5EF', lightrail: '#E4022D', walk: '#6F818E', other: '#6F818E' };

/** { value, unit } for the big countdown numeral. */
export function countdown(iso, now = Date.now()) {
  const min = (Date.parse(iso) - now) / 60000;
  if (min < -1) return { value: 'Gone', unit: '' };
  if (min < 1) return { value: 'Now', unit: '' };
  const m = Math.floor(min);
  if (m >= 60) return { value: `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, unit: 'h' };
  return { value: String(m), unit: 'min' };
}

const CLOCK = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', hour12: true });
/** "7:42" in Sydney time (no am/pm; the countdown makes it unambiguous). */
export function clock(iso) {
  if (!iso) return '';
  const parts = CLOCK.formatToParts(new Date(iso));
  return parts.find((p) => p.type === 'hour').value + ':' + parts.find((p) => p.type === 'minute').value;
}

export function formatDelay(min) {
  if (min == null) return { text: 'Scheduled', tone: 'muted' };
  if (min >= 2) return { text: `${min} min late`, tone: 'late' };
  if (min <= -2) return { text: `${-min} min early`, tone: 'early' };
  return { text: 'On time', tone: 'ok' };
}

export function linePill(line, mode) {
  const label = line || '';
  return { label, color: LINE_COLORS[label] || MODE_COLORS[mode] || MODE_COLORS.other };
}

export const departAt = (j) => j.depart.estimated || j.depart.planned;

/** First journey that hasn't left and isn't cancelled. */
export function nextJourney(journeys, now = Date.now()) {
  return journeys.find((j) => !j.cancelled && Date.parse(departAt(j)) >= now - 30000) || null;
}

export const money = (n) => (n == null ? '—' : '$' + Number(n).toFixed(2));
