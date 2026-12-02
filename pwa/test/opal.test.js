// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { estimateFare } from '../js/opal.js';

// Sydney is UTC+11 in December. at('2026-11-30 08:00') → ISO for 8 am Sydney time (a Monday).
const at = (s) => new Date(s.replace(' ', 'T') + ':00+11:00').toISOString();
const KM = 1 / 111.32; // degrees of latitude per km
// a leg heading due north for `km`; rail legs carry a path, bus/light rail are measured tap-on to tap-off
let lat0 = -33.9;
function leg(mode, km, when, { withPath = true } = {}) {
  const a = lat0, b = lat0 + km * KM;
  lat0 = b;
  return {
    mode, line: mode,
    from: { lat: a, lon: 151.1, planned: at(when) },
    to: { lat: b, lon: 151.1, planned: at(when) },
    path: withPath ? [[a, 151.1], [(a + b) / 2, 151.1], [b, 151.1]] : [],
  };
}
const walk = (when) => ({ mode: 'walk', from: { planned: at(when) }, to: { planned: at(when) }, path: [] });
const fare = (...legs) => estimateFare({ legs });

describe('estimateFare (Opal, from transportnsw.info 2026-12-02)', () => {
  it('train bands, adult peak Monday 8 am', () => {
    expect(fare(leg('train', 5, '2026-11-30 08:00')).adult).toBe(4.33);
    expect(fare(leg('train', 15, '2026-11-30 08:00')).adult).toBe(5.38);
    expect(fare(leg('train', 30, '2026-11-30 08:00')).adult).toBe(6.2);
    expect(fare(leg('train', 50, '2026-11-30 08:00')).adult).toBe(8.28);
    expect(fare(leg('train', 80, '2026-11-30 08:00')).adult).toBe(10.66);
  });
  it('off-peak: midday Mon–Thu, any time Friday, weekends and public holidays (table values, not 70%)', () => {
    expect(fare(leg('train', 15, '2026-11-30 12:00')).adult).toBe(3.76);
    expect(fare(leg('train', 15, '2026-12-04 08:00')).adult).toBe(3.76);
    expect(fare(leg('train', 15, '2026-12-28 08:00')).adult).toBe(3.76);
    expect(fare(leg('train', 15, '2026-11-30 06:29')).adult).toBe(3.76);
    expect(fare(leg('train', 15, '2026-11-30 15:00')).adult).toBe(5.38);
    expect(fare(leg('train', 15, '2026-11-30 19:00')).adult).toBe(3.76);
  });
  it('bus and light rail bands (straight line tap-on to tap-off)', () => {
    expect(fare(leg('bus', 2, '2026-11-30 08:00', { withPath: false })).adult).toBe(3.3);
    expect(fare(leg('bus', 5, '2026-11-30 08:00', { withPath: false })).adult).toBe(4.49);
    expect(fare(leg('lightrail', 9, '2026-11-30 12:00', { withPath: false })).adult).toBe(4.03);
  });
  it('same mode within a journey is one fare on the total distance (Metro and train count together)', () => {
    expect(fare(leg('train', 6, '2026-11-30 08:00'), walk('2026-11-30 08:20'), leg('metro', 6, '2026-11-30 08:25')).adult).toBe(5.38);
  });
  it('changing mode: each mode charged, less $2 adult / $1 others per change', () => {
    const f = fare(leg('train', 5, '2026-11-30 08:00'), leg('bus', 2, '2026-11-30 08:30', { withPath: false }));
    expect(f.adult).toBe(5.63);      // 4.33 + 3.30 − 2
    expect(f.child).toBe(2.81);      // 2.16 + 1.65 − 1
    expect(f.concession).toBe(2.81);
  });
  it('senior fares top out at $2.50', () => {
    expect(fare(leg('train', 30, '2026-11-30 08:00')).senior).toBe(2.5);
    expect(fare(leg('train', 30, '2026-11-30 12:00')).senior).toBe(2.17);
    expect(fare(leg('train', 5, '2026-11-30 08:00')).senior).toBe(2.16);
  });
  it('no riding legs → null', () => {
    expect(estimateFare({ legs: [walk('2026-11-30 08:00')] })).toBeNull();
    expect(estimateFare({ legs: [] })).toBeNull();
  });
});
