// The last journeys found for each search, kept on this phone so a trip opens instantly; the screen
// then refreshes them from live data in the background. Map lines are left out (they are most of the
// size); the next live refresh brings them back.
import { mergeJourneys } from './journeys.js';

const KEY = 'trippie.tripcache.v1';
const MAX_SEARCHES = 12;

export const tripKey = (from, to, modes) => `${from}|${to}|${modes || ''}`;

const read = () => {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};

/** Store a search's journeys (quick-change extras are worked out again, so not kept). */
export function storeJourneys(key, journeys, now = Date.now()) {
  const all = read();
  all[key] = {
    at: now,
    journeys: journeys.filter((j) => !j.tight).slice(0, 16).map((j) => ({ ...j, cached: undefined, legs: j.legs.map((l) => ({ ...l, path: [] })) })),
  };
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SEARCHES);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep))); } catch { /* full: the screen still works, just not instantly */ }
}

/** The stored journeys for a search that haven't left yet, earliest arrival first (marked cached), or null. */
export function cachedJourneys(key, now = Date.now()) {
  const hit = read()[key];
  if (!hit || !Array.isArray(hit.journeys)) return null;
  const left = mergeJourneys([], hit.journeys, now).map((j) => ({ ...j, cached: true }));
  return left.length ? left : null;
}
