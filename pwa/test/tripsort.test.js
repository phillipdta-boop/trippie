import { describe, it, expect } from 'vitest';
import { sortTrips, TRIP_SORTS } from '../js/tripsort.js';

const t = (id, name) => ({ id, name });
const trips = [t('a', 'Gym'), t('b', 'airport'), t('c', 'Work'), t('d', 'Beach')];

describe('sortTrips', () => {
  it('offers your order, leaving soonest, and name', () => {
    expect(TRIP_SORTS.map((s) => s.label)).toEqual(['Your order', 'Leaving soonest', 'Name A–Z']);
  });
  it('your order keeps the saved order', () => {
    expect(sortTrips(trips, 'order').map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('name sorts A–Z ignoring case', () => {
    expect(sortTrips(trips, 'name').map((x) => x.name)).toEqual(['airport', 'Beach', 'Gym', 'Work']);
  });
  it('leaving soonest by next departure; trips with nothing coming keep their order, last', () => {
    const next = { a: 300, c: 100, d: null };
    expect(sortTrips(trips, 'soonest', (x) => next[x.id]).map((x) => x.id)).toEqual(['c', 'a', 'b', 'd']);
  });
  it('an unknown choice falls back to your order', () => {
    expect(sortTrips(trips, 'zzz').map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
