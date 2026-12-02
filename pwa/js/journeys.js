// The trip screen's list of departures, which grows as you scroll.
const departs = (j) => Date.parse(j.depart.estimated || j.depart.planned);
const arrives = (j) => Date.parse(j.arrive.estimated || j.arrive.planned);
/** Earliest arrival first; for the same arrival, the one that leaves later (less waiting). */
const byArrival = (a, b) => arrives(a) - arrives(b) || departs(b) - departs(a);

/** existing + incoming (incoming wins on the same id), earliest arrival first, minus services gone over a minute ago. */
export function mergeJourneys(existing, incoming, now = Date.now()) {
  const byId = new Map(existing.map((j) => [j.id, j]));
  for (const j of incoming) byId.set(j.id, j);
  return [...byId.values()].filter((j) => departs(j) >= now - 60000).sort(byArrival);
}

/** ISO time to ask for the next page from: a minute after the last timetabled departure, or null. */
export function nextPageAt(journeys) {
  if (!journeys.length) return null;
  const last = Math.max(...journeys.map((j) => Date.parse(j.depart.planned)));
  return new Date(last + 60000).toISOString();
}
