import { describe, it, expect } from 'vitest';
import { KINDS, kindById, kindOfTrip, modeNoun, modeLabel, tripModes } from '../js/modes.js';
import { linePill } from '../js/format.js';

describe('trip kinds', () => {
  it('three kinds in order, each with the relay modes it searches', () => {
    expect(KINDS.map((k) => [k.id, k.label, k.modes])).toEqual([
      ['rail', 'Train & Metro', ['train', 'metro']],
      ['bus', 'Bus', ['bus']],
      ['lightrail', 'Light rail', ['lightrail']],
    ]);
    expect(kindById('bus').label).toBe('Bus');
    expect(kindById('nope')).toBeNull();
  });
  it('a saved trip keeps its kind; older trips are inferred from their stops', () => {
    expect(kindOfTrip({ kind: 'lightrail', from: { modes: ['train'] }, to: { modes: ['train'] } })).toBe('lightrail');
    expect(kindOfTrip({ from: { modes: ['bus'] }, to: { modes: ['bus'] } })).toBe('bus');
    expect(kindOfTrip({ from: { modes: ['lightrail', 'bus'] }, to: { modes: ['lightrail'] } })).toBe('lightrail');
    expect(kindOfTrip({ from: { modes: ['train', 'bus'] }, to: { modes: ['train'] } })).toBe('rail');
    expect(kindOfTrip({ from: {}, to: {} })).toBe('rail');
  });
  it('tripModes: the ?modes= value for a saved trip, or undefined for an unsaved one', () => {
    expect(tripModes({ kind: 'bus' })).toBe('bus');
    expect(tripModes({ from: { modes: ['train'] }, to: { modes: ['train'] } })).toBe('train,metro');
    expect(tripModes(null)).toBeUndefined();
  });
  it('mode words for buttons and stop lists', () => {
    expect(modeNoun('lightrail')).toBe('light rail');
    expect(modeNoun('metro')).toBe('Metro');
    expect(modeNoun('bus')).toBe('bus');
    expect(modeNoun('train')).toBe('train');
    expect(modeLabel(['train', 'lightrail', 'other'])).toBe('train, light rail');
  });
  it('light rail lines get the light rail red', () => {
    expect(linePill('L2', 'lightrail').color).toBe('#E4022D');
    expect(linePill('', 'lightrail').color).toBe('#E4022D');
  });
});
