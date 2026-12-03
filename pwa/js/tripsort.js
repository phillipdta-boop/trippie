// How the Trips list is ordered: the order you set, by next departure, or by name. The choice is kept on this phone.
const KEY = 'trippie.sort';
export const TRIP_SORTS = [
  { id: 'order', label: 'Your order' },
  { id: 'soonest', label: 'Leaving soonest' },
  { id: 'name', label: 'Name A–Z' },
];
export function getTripSort() {
  let v = null;
  try { v = localStorage.getItem(KEY); } catch { /* private mode */ }
  return TRIP_SORTS.some((s) => s.id === v) ? v : 'order';
}
export function setTripSort(id) { try { localStorage.setItem(KEY, id); } catch { /* private mode */ } }

/** A sorted copy. nextAt(trip) gives the next departure time (ms) or null, for 'soonest'. */
export function sortTrips(trips, sort, nextAt = () => null) {
  const list = trips.map((t, i) => ({ t, i }));
  if (sort === 'name') list.sort((a, b) => a.t.name.localeCompare(b.t.name, 'en', { sensitivity: 'base' }) || a.i - b.i);
  else if (sort === 'soonest') {
    const at = new Map(list.map(({ t }) => [t.id, nextAt(t)]));
    const key = (x) => (at.get(x.t.id) == null ? Infinity : at.get(x.t.id));
    list.sort((a, b) => key(a) - key(b) || a.i - b.i);
  }
  return list.map((x) => x.t);
}
