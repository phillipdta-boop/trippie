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

describe('folders', async () => {
  const { listFolders, saveFolder, deleteFolder, toggleFolder, setTripsInFolder, FOLDER_KEY, firstEmoji } = await import('../js/store.js');
  it('saves a folder with name, colour and icon under trippie.folders.v1', () => {
    const f = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '💼' });
    expect(FOLDER_KEY).toBe('trippie.folders.v1');
    expect(f.id).toBeTruthy();
    expect(f.collapsed).toBe(false);
    expect(listFolders()).toEqual([f]);
    saveFolder({ ...f, name: 'Office' });
    expect(listFolders().map((x) => x.name)).toEqual(['Office']);
  });
  it('a blank name becomes "Folder"; colour must be a hex colour', () => {
    const f = saveFolder({ name: '  ', color: 'red; background:url(x)', icon: '' });
    expect(f.name).toBe('Folder');
    expect(f.color).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it('toggleFolder flips collapsed and remembers it', () => {
    const f = saveFolder({ name: 'Gym', color: '#3DDC97', icon: '🏋️' });
    expect(toggleFolder(f.id)).toBe(true);
    expect(listFolders()[0].collapsed).toBe(true);
    expect(toggleFolder(f.id)).toBe(false);
  });
  it('setTripsInFolder puts exactly the chosen trips in it; others leave it', () => {
    const f = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '💼' });
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    const b = saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y'), folder: f.id });
    const c = saveTrip({ name: 'C', from: stop('1', 'X'), to: stop('2', 'Y') });
    setTripsInFolder(f.id, [a.id, c.id]);
    expect(listTrips().map((t) => t.folder || null)).toEqual([f.id, null, f.id]);
    expect(b.folder).toBe(f.id);
  });
  it('deleting a folder keeps its trips (they go back to the main list)', () => {
    const f = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '💼' });
    saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y'), folder: f.id });
    deleteFolder(f.id);
    expect(listFolders()).toEqual([]);
    expect(listTrips()).toHaveLength(1);
    expect(listTrips()[0].folder).toBeUndefined();
  });
  it('firstEmoji keeps one emoji or symbol, including joined ones', () => {
    expect(firstEmoji('🏠 home')).toBe('🏠');
    expect(firstEmoji('👩‍💻👍')).toBe('👩‍💻');
    expect(firstEmoji('  ')).toBe('');
    expect(firstEmoji('W')).toBe('W');
  });
});

describe('reordering within a group', async () => {
  const { saveFolder, moveFolder, listFolders } = await import('../js/store.js');
  it('moveTrip steps past the next trip in the same folder, skipping trips elsewhere', () => {
    const f = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '' });
    saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y'), folder: f.id });
    saveTrip({ name: 'loose', from: stop('1', 'X'), to: stop('2', 'Y') });
    const b = saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y'), folder: f.id });
    moveTrip(b.id, -1);
    expect(listTrips().filter((t) => t.folder === f.id).map((t) => t.name)).toEqual(['B', 'A']);
    expect(listTrips().find((t) => t.name === 'loose')).toBeTruthy();
  });
  it('moveFolder reorders folders and clamps', () => {
    const a = saveFolder({ name: 'A', color: '#4C8DFF', icon: '' });
    saveFolder({ name: 'B', color: '#4C8DFF', icon: '' });
    moveFolder(a.id, 1);
    expect(listFolders().map((f) => f.name)).toEqual(['B', 'A']);
    moveFolder(a.id, 3);
    expect(listFolders().map((f) => f.name)).toEqual(['B', 'A']);
  });
});

describe('saveOrder: what the Trips list looks like after dragging', async () => {
  const { saveFolder, saveOrder, listFolders } = await import('../js/store.js');
  it('sets trip order, which folder each trip is in, and folder order', () => {
    const w = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '' });
    const g = saveFolder({ name: 'Gym', color: '#4C8DFF', icon: '' });
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y'), folder: w.id });
    const b = saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y') });
    const c = saveTrip({ name: 'C', from: stop('1', 'X'), to: stop('2', 'Y'), folder: g.id });
    saveOrder({ loose: [a.id], folders: [{ id: g.id, trips: [c.id, b.id] }, { id: w.id, trips: [] }] });
    expect(listTrips().map((t) => [t.name, t.folder || null])).toEqual([['A', null], ['C', g.id], ['B', g.id]]);
    expect(listFolders().map((f) => f.name)).toEqual(['Gym', 'Work']);
  });
  it('trips or folders it does not mention are kept, at the end', () => {
    const w = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '' });
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveOrder({ loose: [a.id], folders: [] });
    expect(listTrips().map((t) => t.name)).toEqual(['A', 'B']);
    expect(listFolders().map((f) => f.id)).toEqual([w.id]);
  });
});

describe('topLevel: trips outside folders and folders, in one order', async () => {
  const { saveFolder, saveOrder, topLevel, deleteFolder } = await import('../js/store.js');
  const keys = () => topLevel().map((x) => (x.type === 'trip' ? 't:' + x.trip.name : 'f:' + x.folder.name));
  it('with nothing arranged yet: trips first, then folders (as before)', () => {
    saveFolder({ name: 'Work', color: '#4C8DFF', icon: '' });
    saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y') });
    expect(keys()).toEqual(['t:A', 'f:Work', 't:B'].sort((a, b) => (a[0] === b[0] ? 0 : a[0] === 't' ? -1 : 1)));
  });
  it('a folder can sit above or between trips; new things go at the end', () => {
    const w = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '' });
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    const b = saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveOrder({ top: ['t:' + a.id, 'f:' + w.id, 't:' + b.id], loose: [a.id, b.id], folders: [{ id: w.id, trips: [] }] });
    expect(keys()).toEqual(['t:A', 'f:Work', 't:B']);
    saveTrip({ name: 'C', from: stop('1', 'X'), to: stop('2', 'Y') });
    expect(keys()).toEqual(['t:A', 'f:Work', 't:B', 't:C']);
  });
  it('deleting a folder leaves its trips where the folder was', () => {
    const w = saveFolder({ name: 'Work', color: '#4C8DFF', icon: '' });
    const a = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y') });
    const b = saveTrip({ name: 'B', from: stop('1', 'X'), to: stop('2', 'Y'), folder: w.id });
    saveOrder({ top: ['f:' + w.id, 't:' + a.id], loose: [a.id], folders: [{ id: w.id, trips: [b.id] }] });
    deleteFolder(w.id);
    expect(keys()).toEqual(['t:B', 't:A']);
  });
});
