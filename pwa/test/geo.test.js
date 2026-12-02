import { describe, it, expect } from 'vitest';
import { snapToLine } from '../js/geo.js';

// A straight east-west line ~1.1 km long at Sydney's latitude
const path = [[-33.87, 151.10], [-33.87, 151.11], [-33.87, 151.12]];
const M_PER_DEG_LAT = 111320;

describe('snapToLine', () => {
  it('point on the line snaps to itself', () => {
    const r = snapToLine([-33.87, 151.105], path);
    expect(r.point[0]).toBeCloseTo(-33.87, 6);
    expect(r.point[1]).toBeCloseTo(151.105, 6);
    expect(r.distanceM).toBeLessThan(0.5);
    expect(r.index).toBe(0);
    expect(r.fraction).toBeCloseTo(0.25, 3);
  });
  it('point 50 m off a straight segment snaps perpendicular', () => {
    const r = snapToLine([-33.87 + 50 / M_PER_DEG_LAT, 151.115], path);
    expect(r.point[0]).toBeCloseTo(-33.87, 6);
    expect(r.point[1]).toBeCloseTo(151.115, 6);
    expect(Math.abs(r.distanceM - 50)).toBeLessThan(2);
    expect(r.index).toBe(1);
  });
  it('before the start clamps to first vertex, fraction 0', () => {
    const r = snapToLine([-33.87, 151.09], path);
    expect(r.point).toEqual([-33.87, 151.10]);
    expect(r.fraction).toBe(0);
  });
  it('empty path → null', () => {
    expect(snapToLine([-33.87, 151.1], [])).toBeNull();
    expect(snapToLine([-33.87, 151.1], null)).toBeNull();
  });
  it('single-point path snaps to that point', () => {
    const r = snapToLine([-33.87, 151.1001], [[-33.87, 151.1]]);
    expect(r.point).toEqual([-33.87, 151.1]);
    expect(r.fraction).toBe(0);
  });
});
