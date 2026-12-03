// Saved trips, kept on this phone only.
export const KEY = 'trippie.trips.v1';

export function listTrips() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

const write = (trips) => localStorage.setItem(KEY, JSON.stringify(trips));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function saveTrip(trip) {
  const trips = listTrips();
  const t = { ...trip, id: trip.id || newId() };
  const i = trips.findIndex((x) => x.id === t.id);
  if (i >= 0) trips[i] = t; else trips.push(t);
  write(trips);
  return t;
}

export function deleteTrip(id) { write(listTrips().filter((t) => t.id !== id)); }

/** Move a trip up (-1) or down (+1) among the trips in the same folder (or among those in none). */
export function moveTrip(id, delta) {
  const trips = listTrips();
  const me = trips.find((t) => t.id === id);
  if (!me) return;
  const folders = new Set(listFolders().map((f) => f.id));
  const groupOf = (t) => (folders.has(t.folder) ? t.folder : '');
  const slots = trips.map((t, k) => k).filter((k) => groupOf(trips[k]) === groupOf(me));   // where this group's trips sit
  const group = slots.map((k) => trips[k]);
  const i = group.indexOf(me);
  const j = Math.max(0, Math.min(group.length - 1, i + delta));
  group.splice(i, 1);
  group.splice(j, 0, me);
  slots.forEach((k, n) => { trips[k] = group[n]; });
  write(trips);
}

const shortStop = (s) => String(s?.name || '').replace(/ (Station|Light Rail)$/i, '').replace(/, [^,]+$/, '');
/** Save a from → to trip unless the list already has one between those stops. Returns the trip, with added: true if new. */
export function rememberTrip({ from, to, kind, folder }) {
  const have = listTrips().find((t) => t.from?.id === from.id && t.to?.id === to.id);
  if (have) return { ...have, added: false };
  return { ...saveTrip({ kind, name: `${shortStop(from)} → ${shortStop(to)}`, from, to, ...(folder ? { folder } : {}) }), added: true };
}

/* ---- folders: named, coloured groups of trips on the Trips list (a trip's `folder` is a folder id) ---- */
export const FOLDER_KEY = 'trippie.folders.v1';
export const FOLDER_COLORS = ['#4C8DFF', '#3DDC97', '#FFB547', '#FF7A6B', '#B78CFF', '#FF6FB5', '#2EC4D6', '#8DA0B8'];

export function listFolders() {
  try {
    const v = JSON.parse(localStorage.getItem(FOLDER_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
const writeFolders = (f) => localStorage.setItem(FOLDER_KEY, JSON.stringify(f));

/** The first emoji or character typed (an emoji joined from several, like 👩‍💻, counts as one). */
export function firstEmoji(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  if (typeof Intl !== 'undefined' && Intl.Segmenter) return new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)[Symbol.iterator]().next().value.segment;
  return Array.from(s).slice(0, 2).join('');
}

export function saveFolder(folder) {
  const all = listFolders();
  const f = {
    id: folder.id || newId(),
    name: String(folder.name || '').trim().slice(0, 30) || 'Folder',
    color: /^#[0-9a-f]{6}$/i.test(folder.color || '') ? folder.color : FOLDER_COLORS[0],
    icon: firstEmoji(folder.icon),
    collapsed: !!folder.collapsed,
  };
  const i = all.findIndex((x) => x.id === f.id);
  if (i >= 0) all[i] = f; else all.push(f);
  writeFolders(all);
  return f;
}

/** Remove a folder; its trips stay, back on the main list. */
export function deleteFolder(id) {
  const inside = listTrips().filter((t) => t.folder === id).map((t) => 't:' + t.id);
  writeTop(readTop().flatMap((k) => (k === 'f:' + id ? inside : [k])));   // its trips take its place
  writeFolders(listFolders().filter((f) => f.id !== id));
  write(listTrips().map((t) => { if (t.folder !== id) return t; const { folder, ...rest } = t; return rest; }));
}

/** Collapse or open a folder; returns whether it is now collapsed. */
export function toggleFolder(id) {
  const all = listFolders();
  const f = all.find((x) => x.id === id);
  if (!f) return false;
  f.collapsed = !f.collapsed;
  writeFolders(all);
  return f.collapsed;
}

/** Exactly these trips are in the folder afterwards (trips it no longer has go back to the main list). */
export function setTripsInFolder(id, tripIds) {
  const want = new Set(tripIds);
  write(listTrips().map((t) => {
    if (want.has(t.id)) return { ...t, folder: id };
    if (t.folder === id) { const { folder, ...rest } = t; return rest; }
    return t;
  }));
}

/** Move a folder up (-1) or down (+1). */
export function moveFolder(id, delta) {
  const all = listFolders();
  const i = all.findIndex((f) => f.id === id);
  if (i < 0) return;
  const j = Math.max(0, Math.min(all.length - 1, i + delta));
  const [f] = all.splice(i, 1);
  all.splice(j, 0, f);
  writeFolders(all);
}

/** Save the Trips list as dragged: loose trip ids in order, then folders in order with their trip ids. */
export function saveOrder({ top, loose = [], folders = [] }) {
  if (top) writeTop(top);
  const left = new Map(listTrips().map((t) => [t.id, t]));
  const out = [];
  const take = (id, folder) => {
    const t = left.get(id);
    if (!t) return;
    left.delete(id);
    const { folder: _old, ...rest } = t;
    out.push(folder ? { ...rest, folder } : rest);
  };
  loose.forEach((id) => take(id, null));
  folders.forEach((f) => f.trips.forEach((id) => take(id, f.id)));
  write([...out, ...left.values()]);
  const all = listFolders();
  const order = folders.map((f) => f.id);
  writeFolders([...order.map((id) => all.find((f) => f.id === id)).filter(Boolean), ...all.filter((f) => !order.includes(f.id))]);
}

/* ---- the Trips list's own order: trips outside folders and folders, mixed ('t:<id>' / 'f:<id>') ---- */
const TOP_KEY = 'trippie.top.v1';
function readTop() {
  try { const v = JSON.parse(localStorage.getItem(TOP_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeTop(keys) { localStorage.setItem(TOP_KEY, JSON.stringify(keys)); }

/** What the Trips list shows at the top level, in order: [{ type: 'trip', trip } | { type: 'folder', folder }].
 *  Anything not yet placed goes at the end: trips, then folders. */
export function topLevel() {
  const trips = listTrips();
  const folders = listFolders();
  const fids = new Set(folders.map((f) => f.id));
  const item = new Map([
    ...trips.filter((t) => !fids.has(t.folder)).map((t) => ['t:' + t.id, { type: 'trip', trip: t }]),
    ...folders.map((f) => ['f:' + f.id, { type: 'folder', folder: f }]),
  ]);
  const keys = [...new Set([...readTop().filter((k) => item.has(k)), ...item.keys()])];
  return keys.map((k) => item.get(k));
}
