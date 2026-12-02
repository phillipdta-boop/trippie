// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applyCaps, fareStats, capsFor, loadSettings, saveSettings, listLogs, addLog, deleteLog, DEFAULT_CAPS, LOG_KEY } from '../js/fares.js';

const adult = { rider: 'adult', caps: null };
let n = 0;
// Sydney is UTC+11 in December. syd('2026-11-30 08:00') → ISO for 8 am Sydney time.
const syd = (s) => new Date(s.replace(' ', 'T') + ':00+11:00').toISOString();
const log = (when, fare = 4.2, extra = {}) => ({ id: 'l' + n++, at: syd(when), fare, tripId: 't1', label: 'Home → Work', mode: 'train', ...extra });
const charged = (logs, s = adult) => applyCaps(logs, s).map((l) => l.charged);
const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0) * 100) / 100;

beforeEach(() => localStorage.clear());

describe('caps', () => {
  it('defaults match current Opal caps', () => {
    expect(DEFAULT_CAPS.adult).toEqual({ daily: 19.3, weekend: 9.65, weekly: 50 });
    expect(capsFor({ rider: 'senior', caps: null })).toEqual({ daily: 2.5, weekend: 2.5, weekly: 17.5 });
    expect(capsFor({ rider: 'adult', caps: { daily: 20, weekend: 10, weekly: 55 } })).toEqual({ daily: 20, weekend: 10, weekly: 55 });
  });
  it('under caps charged = fare', () => {
    expect(charged([log('2026-11-30 08:00'), log('2026-11-30 17:30')])).toEqual([4.2, 4.2]);
  });
  it('daily cap limits same-day trips (Mon–Thu)', () => {
    const c = charged([1, 2, 3, 4, 5].map((h) => log(`2026-11-30 ${10 + h}:00`)));
    expect(sum(c)).toBe(19.3);
    expect(c[4]).toBeCloseTo(2.5, 2);
  });
  it('Friday to Sunday use the weekend cap', () => {
    expect(sum(charged([1, 2, 3].map((h) => log(`2026-12-04 ${10 + h}:00`))))).toBe(9.65);
    expect(sum(charged([1, 2, 3].map((h) => log(`2026-12-06 ${10 + h}:00`))))).toBe(9.65);
  });
  it('public holidays use the weekend cap', () => {
    expect(sum(charged([1, 2, 3].map((h) => log(`2026-12-28 ${10 + h}:00`))))).toBe(9.65);
  });
  it('weekly cap spans the Opal week and resets at 4 am Monday (Sydney time)', () => {
    const week = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].flatMap((d) => [1, 2, 3, 4, 5].map((h) => log(`${d} ${10 + h}:00`)));
    const lateSunday = log('2026-12-06 23:30');
    const earlyMonday = log('2026-12-07 03:59');
    const mondayMorning = log('2026-12-07 04:00');
    const c = charged([...week, lateSunday, earlyMonday, mondayMorning]);
    expect(sum(c.slice(0, -1))).toBe(50);
    expect(c[c.length - 3]).toBe(0);   // 11:30 pm Sunday is still the capped week
    expect(c[c.length - 2]).toBe(0);   // 3:59 am Monday is still Sunday's travel day
    expect(c[c.length - 1]).toBe(4.2); // 4:00 am Monday starts a new week
  });
  it('Opal travel day runs 4 am to 3:59 am', () => {
    // Thu 8 pm, Fri 2 am, Fri 3:59 am are all Thursday's travel day: daily cap 19.30, not Friday's 9.65
    expect(charged([log('2026-12-03 20:00', 8), log('2026-12-04 02:00', 8), log('2026-12-04 03:59', 8)])).toEqual([8, 8, 3.3]);
    // Fri 8 pm + Sat 2 am are both Friday: one weekend cap of 9.65, not two
    expect(charged([log('2026-12-04 20:00', 8), log('2026-12-05 02:00', 8)])).toEqual([8, 1.65]);
  });
  it('unsorted logs are processed chronologically, original order kept', () => {
    const a = log('2026-11-30 09:00'), b = log('2026-11-30 08:00');
    const out = applyCaps([a, b], adult);
    expect(out.map((l) => l.id)).toEqual([a.id, b.id]);
  });
});

describe('fareStats', () => {
  const now = Date.parse(syd('2026-12-03 12:00'));
  it('fareStats week and month totals use charged amounts', () => {
    const logs = [
      ...[1, 2, 3, 4, 5].map((h) => log(`2026-12-01 ${10 + h}:00`)), // capped at 19.30
      log('2026-12-02 08:00', 3.0, { tripId: 't2', label: 'Gym' }),
      log('2026-11-29 08:00', 4.2),                                 // previous week, previous month
    ];
    const s = fareStats(logs, adult, now);
    expect(s.week).toEqual({ spent: 22.3, trips: 6, cap: 50, remaining: 27.7 });
    expect(s.month).toEqual({ spent: 22.3, trips: 6 });
    expect(s.avgPerTrip).toBeCloseTo(22.3 / 6, 2);
    expect(s.byTrip).toEqual([
      { tripId: 't1', label: 'Home → Work', spent: 19.3, trips: 5 },
      { tripId: 't2', label: 'Gym', spent: 3, trips: 1 },
    ]);
  });
  it('avgPerTrip 0 when no trips', () => {
    expect(fareStats([], adult, now)).toMatchObject({ avgPerTrip: 0, week: { spent: 0, trips: 0, remaining: 50 }, month: { spent: 0, trips: 0 } });
  });
});

describe('storage', () => {
  it('logs round-trip, newest first, and delete', () => {
    const a = addLog({ at: syd('2026-12-01 08:00'), fare: 4.2, tripId: null, label: 'X', mode: 'train' });
    const b = addLog({ at: syd('2026-12-02 08:00'), fare: 3, tripId: null, label: 'Y', mode: 'bus' });
    expect(listLogs().map((l) => l.id)).toEqual([b.id, a.id]);
    deleteLog(a.id);
    expect(listLogs().map((l) => l.id)).toEqual([b.id]);
  });
  it('corrupt storage → [] and default settings', () => {
    localStorage.setItem(LOG_KEY, 'nope');
    localStorage.setItem('trippie.settings.v1', '{bad');
    expect(listLogs()).toEqual([]);
    expect(loadSettings()).toEqual({ rider: 'adult', caps: null });
  });
  it('settings round-trip', () => {
    saveSettings({ rider: 'concession', caps: null });
    expect(loadSettings()).toEqual({ rider: 'concession', caps: null });
  });
});
