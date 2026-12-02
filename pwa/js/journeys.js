// The trip screen's list of departures, which grows as you scroll.
const departs = (j) => Date.parse(j.depart.estimated || j.depart.planned);

/** existing + incoming (incoming wins on the same id), departure order, minus services gone over a minute ago. */
export function mergeJourneys(existing, incoming, now = Date.now()) {
  const byId = new Map(existing.map((j) => [j.id, j]));
  for (const j of incoming) byId.set(j.id, j);
  return [...byId.values()].filter((j) => departs(j) >= now - 60000).sort((a, b) => departs(a) - departs(b));
}

/** ISO time to ask for the next page from: a minute after the last timetabled departure, or null. */
export function nextPageAt(journeys) {
  if (!journeys.length) return null;
  const last = Math.max(...journeys.map((j) => Date.parse(j.depart.planned)));
  return new Date(last + 60000).toISOString();
}
