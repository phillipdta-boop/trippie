import { describe, it, expect } from 'vitest';
import { alertsForTrip, tripContext } from '../js/alerts.js';

const A = (id, o = {}) => ({ id, title: id, text: '', modes: [], lines: [], stops: [], severity: 'normal', start: null, end: null, url: null, ...o });
const ctx = { stopIds: ['2000337', '2000340'], lines: ['T1', '526'] };

describe('alertsForTrip', () => {
  it('matches by line', () => {
    expect(alertsForTrip([A('a', { lines: ['T1'] })], ctx).map((a) => a.id)).toEqual(['a']);
  });
  it('matches by stop id', () => {
    expect(alertsForTrip([A('a', { stops: [{ id: '2000340', name: 'C', lat: 0, lon: 0 }] })], ctx)).toHaveLength(1);
  });
  it('matches platform stop by parent prefix', () => {
    expect(alertsForTrip([A('a', { stops: [{ id: '20003371', name: 'P', lat: 0, lon: 0 }] })], ctx)).toHaveLength(1);
    expect(alertsForTrip([A('b', { stops: [{ id: '200033', name: 'P', lat: 0, lon: 0 }] })], ctx)).toHaveLength(1);
  });
  it('unrelated alert excluded', () => {
    expect(alertsForTrip([A('a', { lines: ['T4'], stops: [{ id: '9999', name: 'x', lat: 0, lon: 0 }] })], ctx)).toEqual([]);
  });
  it('short ids do not prefix-match by accident', () => {
    expect(alertsForTrip([A('a', { stops: [{ id: '20', name: 'x', lat: 0, lon: 0 }] })], ctx)).toEqual([]);
  });
  it('low-severity stop-only alerts (lifts) included but sorted last', () => {
    const out = alertsForTrip([
      A('lift', { severity: 'low', stops: [{ id: '2000337', name: 's', lat: 0, lon: 0 }] }),
      A('n', { lines: ['T1'] }),
      A('h', { severity: 'high', lines: ['526'] }),
    ], ctx);
    expect(out.map((a) => a.id)).toEqual(['h', 'n', 'lift']);
  });
  it('empty alerts → []', () => expect(alertsForTrip([], ctx)).toEqual([]));
  it('missing alerts → []', () => expect(alertsForTrip(null, ctx)).toEqual([]));
});

describe('tripContext', () => {
  it('collects stop ids and lines from journeys and the saved trip', () => {
    const journeys = [{ legs: [
      { mode: 'bus', line: '526', from: { id: 'a' }, to: { id: 'b' }, stops: [{ id: 'm' }] },
      { mode: 'walk', line: null, from: { id: 'b' }, to: { id: 'c' }, stops: [] },
    ] }];
    const c = tripContext({ from: { id: 'o' }, to: { id: 'd' } }, journeys);
    expect(new Set(c.stopIds)).toEqual(new Set(['o', 'd', 'a', 'b', 'm', 'c']));
    expect(c.lines).toEqual(['526']);
  });
});
