import { describe, it, expect } from 'vitest';
import { arrivalEstimate } from '../js/eta.js';

const leg = { to: { id: '2000404', planned: '2026-12-02T12:13:00Z', estimated: null } };

describe('arrivalEstimate', () => {
  it('uses an exact stop match with a time', () => {
    expect(arrivalEstimate([{ stopId: '2000404', time: '2026-12-02T12:15:00Z', delaySec: 120 }], leg))
      .toEqual({ time: '2026-12-02T12:15:00Z', delayMin: 2 });
  });
  it('live feed gives delay only: planned + delay', () => {
    expect(arrivalEstimate([{ stopId: '2000404', time: null, delaySec: 180 }], leg))
      .toEqual({ time: '2026-12-02T12:16:00Z', delayMin: 3 });
  });
  it('destination not listed: the last update\'s delay carries forward (GTFS-realtime rule)', () => {
    const st = [{ stopId: '2015133', time: null, delaySec: 183 }, { stopId: '2000336', time: null, delaySec: 153 }];
    expect(arrivalEstimate(st, leg)).toEqual({ time: '2026-12-02T12:15:33Z', delayMin: 3 });
  });
  it('no live data: planner estimate, else scheduled with no delay', () => {
    expect(arrivalEstimate([], { to: { ...leg.to, estimated: '2026-12-02T12:14:00Z' } })).toEqual({ time: '2026-12-02T12:14:00Z', delayMin: 1 });
    expect(arrivalEstimate(undefined, leg)).toEqual({ time: '2026-12-02T12:13:00Z', delayMin: null });
  });
});
