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

export function moveTrip(id, delta) {
  const trips = listTrips();
  const i = trips.findIndex((t) => t.id === id);
  if (i < 0) return;
  const j = Math.max(0, Math.min(trips.length - 1, i + delta));
  const [t] = trips.splice(i, 1);
  trips.splice(j, 0, t);
  write(trips);
}

const shortStop = (s) => String(s?.name || '').replace(/ (Station|Light Rail)$/i, '').replace(/, [^,]+$/, '');
/** Save a from → to trip unless the list already has one between those stops. Returns the trip, with added: true if new. */
export function rememberTrip({ from, to, kind }) {
  const have = listTrips().find((t) => t.from?.id === from.id && t.to?.id === to.id);
  if (have) return { ...have, added: false };
  return { ...saveTrip({ kind, name: `${shortStop(from)} → ${shortStop(to)}`, from, to }), added: true };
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
