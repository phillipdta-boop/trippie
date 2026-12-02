// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { listTrips, saveTrip, deleteTrip, moveTrip, KEY } from '../js/store.js';

const stop = (id, name) => ({ id, name, modes: ['train'], lat: -33.8, lon: 151.2 });
beforeEach(() => localStorage.clear());

describe('store', () => {
  it('store round-trips trips under trippie.trips.v1', () => {
    expect(KEY).toBe('trippie.trips.v1');
    const t = saveTrip({ name: 'Home → Work', from: stop('1', 'Strathfield'), to: stop('2', 'Wynyard') });
    expect(t.id).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(KEY))).toHaveLength(1);
    expect(listTrips()).toEqual([t]);
  });
  it('saveTrip with existing id updates in place', () => {
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveTrip({ name: 'B', from: stop('3', 'Z'), to: stop('2', 'Y') });
    saveTrip({ ...a, name: 'A2' });
    expect(listTrips().map((t) => t.name)).toEqual(['A2', 'B']);
  });
  it('deleteTrip removes', () => {
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    deleteTrip(a.id);
    expect(listTrips()).toEqual([]);
  });
  it('moveTrip reorders and clamps', () => {
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveTrip({ name: 'C', from: stop('1', 'X'), to: stop('2', 'Y') });
    moveTrip(a.id, 1);
    expect(listTrips().map((t) => t.name)).toEqual(['B', 'A', 'C']);
    moveTrip(a.id, 5);
    expect(listTrips().map((t) => t.name)).toEqual(['B', 'C', 'A']);
  });
  it('corrupt localStorage → []', () => {
    localStorage.setItem(KEY, '{nope');
    expect(listTrips()).toEqual([]);
    localStorage.setItem(KEY, '{"a":1}');
    expect(listTrips()).toEqual([]);
  });
});

describe('rememberTrip (a trip found by voice joins the Trips list)', async () => {
  const { rememberTrip, listTrips } = await import('../js/store.js');
  const A = { id: '213510', name: 'Strathfield Station', modes: ['train'] };
  const B = { id: '206710', name: 'Chatswood Station', modes: ['train', 'metro'] };
  it('saves it once, named from the two stops, with its kind', () => {
    localStorage.clear();
    const t = rememberTrip({ from: A, to: B, kind: 'rail' });
    expect(t.added).toBe(true);
    expect(listTrips()).toEqual([expect.objectContaining({ id: t.id, name: 'Strathfield → Chatswood', kind: 'rail', from: A, to: B })]);
    const again = rememberTrip({ from: A, to: B, kind: 'rail' });
    expect(again.added).toBe(false);
    expect(again.id).toBe(t.id);
    expect(listTrips()).toHaveLength(1);
  });
});
