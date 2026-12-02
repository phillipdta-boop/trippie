import { describe, it, expect } from 'vitest';
import { activeLeg, rideAfter } from '../js/tracking.js';

const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
const ride = (line, dep, arr, extra = {}) => ({ mode: 'train', line, from: { name: 'A', planned: at(dep) }, to: { name: 'B', planned: at(arr) }, stops: [], path: [], ...extra });
const walk = (dep, arr) => ({ mode: 'walk', from: { planned: at(dep) }, to: { planned: at(arr) }, stops: [], path: [] });
// T9 08:34–08:52, walk, M1 08:56–09:06
const journey = { legs: [ride('T9', '08:34', '08:52'), walk('08:52', '08:55'), ride('M1', '08:56', '09:06')] };
const now = (hhmm) => Date.parse(at(hhmm));

describe('activeLeg: which part of the journey you are on', () => {
  it('the first ride before you leave and while you are on it', () => {
    expect(activeLeg(journey, now('08:20'))).toBe(0);
    expect(activeLeg(journey, now('08:45'))).toBe(0);
  });
  it('once the first ride has arrived, the next ride (walks are skipped)', () => {
    expect(activeLeg(journey, now('08:54'))).toBe(2);
    expect(activeLeg(journey, now('09:00'))).toBe(2);
  });
  it('uses live times: a late first train keeps it active', () => {
    const late = { legs: [ride('T9', '08:34', '08:52', { to: { name: 'B', planned: at('08:52'), estimated: at('08:58') } }), walk('08:58', '09:00'), ride('M1', '09:01', '09:11')] };
    expect(activeLeg(late, now('08:55'))).toBe(0);
  });
  it('after the last ride arrives it stays on the last ride', () => {
    expect(activeLeg(journey, now('09:30'))).toBe(2);
  });
  it('-1 when the journey has no ride at all', () => {
    expect(activeLeg({ legs: [walk('08:00', '08:10')] }, now('08:00'))).toBe(-1);
  });
});

describe('rideAfter', () => {
  it('the next ride after a leg, or null', () => {
    expect(rideAfter(journey, 0)).toBe(2);
    expect(rideAfter(journey, 2)).toBeNull();
  });
});
