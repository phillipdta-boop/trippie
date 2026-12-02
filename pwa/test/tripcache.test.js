// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { cachedJourneys, storeJourneys, tripKey } from '../js/tripcache.js';

const NOW = Date.parse('2026-12-03T10:00:00+11:00');
const at = (min) => new Date(NOW + min * 60000).toISOString();
const j = (id, dep, arr = dep + 30) => ({
  id, depart: { planned: at(dep), estimated: null }, arrive: { planned: at(arr), estimated: null },
  legs: [{ mode: 'train', line: 'T1', from: { planned: at(dep) }, to: { planned: at(arr) }, stops: [], path: [[-33.8, 151.2], [-33.9, 151.1]] }],
});

describe('tripcache: the last journeys found for a search, kept on this phone', () => {
  beforeEach(() => localStorage.clear());
  it('tripKey: from, to and modes', () => {
    expect(tripKey('A', 'B', 'train,metro')).toBe('A|B|train,metro');
    expect(tripKey('A', 'B')).toBe('A|B|');
  });
  it('gives back what was stored, minus the map lines (too big to keep), earliest arrival first', () => {
    storeJourneys('A|B|', [j('late', 20), j('soon', 5)], NOW);
    const got = cachedJourneys('A|B|', NOW);
    expect(got.map((x) => x.id)).toEqual(['soon', 'late']);
    expect(got[0].legs[0].path).toEqual([]);
    expect(got[0].cached).toBe(true);
  });
  it('drops services that have already left; null when nothing is left or nothing stored', () => {
    storeJourneys('A|B|', [j('gone', -10), j('soon', 5)], NOW);
    expect(cachedJourneys('A|B|', NOW).map((x) => x.id)).toEqual(['soon']);
    expect(cachedJourneys('A|B|', NOW + 3600000)).toBeNull();
    expect(cachedJourneys('X|Y|', NOW)).toBeNull();
  });
  it('quick-change extras are not kept (they are worked out again)', () => {
    storeJourneys('A|B|', [{ ...j('t', 5), tight: true }, j('p', 6)], NOW);
    expect(cachedJourneys('A|B|', NOW).map((x) => x.id)).toEqual(['p']);
  });
  it('keeps the 12 most recent searches', () => {
    for (let i = 0; i < 14; i++) storeJourneys(`S${i}|B|`, [j('x', 5)], NOW + i);
    expect(cachedJourneys('S0|B|', NOW)).toBeNull();
    expect(cachedJourneys('S1|B|', NOW)).toBeNull();
    expect(cachedJourneys('S2|B|', NOW)).not.toBeNull();
    expect(cachedJourneys('S13|B|', NOW)).not.toBeNull();
  });
  it('a full or broken store never breaks the app', () => {
    localStorage.setItem('trippie.tripcache.v1', '{nope');
    expect(cachedJourneys('A|B|', NOW)).toBeNull();
    expect(() => storeJourneys('A|B|', [j('a', 5)], NOW)).not.toThrow();
  });
});
