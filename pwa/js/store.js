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
