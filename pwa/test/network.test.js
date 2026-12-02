import { describe, it, expect } from 'vitest';
import { nearestStation, lineLabel, openingStations } from '../js/network.js';

const stations = [
  { id: 'a', name: 'Strathfield', lat: -33.8717, lon: 151.0942, lines: ['T1'] },
  { id: 'b', name: 'Burwood', lat: -33.8772, lon: 151.1035, lines: ['T1'] },
  { id: 'c', name: 'Central', lat: -33.8832, lon: 151.207, lines: ['T1', 'M1'] },
];

describe('network', () => {
  it('nearestStation picks closest', () => {
    expect(nearestStation(stations, [-33.876, 151.1]).id).toBe('b');
    expect(nearestStation(stations, [-33.88, 151.2]).id).toBe('c');
  });
  it('nearestStation empty → null', () => expect(nearestStation([], [0, 0])).toBeNull());
  it('lineLabel maps T1/M1 and unknown → raw', () => {
    expect(lineLabel('T1')).toBe('T1');
    expect(lineLabel('APS_1a')).toBe('APS_1a');
    expect(lineLabel('BMT_1')).toBe('BMT_1');
    expect(lineLabel('T1_1a')).toBe('T1');
    expect(lineLabel('M1')).toBe('M1');
    expect(lineLabel('SMNW_M1')).toBe('M1');
  });
});

describe('openingStations: the map opens on Sydney, not the intercity ends', () => {
  const st = (name, lines) => ({ name, lines, lat: 0, lon: 0 });
  it('keeps stations on a T or M line', () => {
    const list = [st('Central', ['BMT', 'T1']), st('Bathurst', ['BMT']), st('Tallawong', ['M1']), st('Newcastle', ['CCN'])];
    expect(openingStations(list).map((s) => s.name)).toEqual(['Central', 'Tallawong']);
  });
  it('falls back to every station when none are on a T or M line', () => {
    const list = [st('Bathurst', ['BMT'])];
    expect(openingStations(list)).toEqual(list);
  });
});
