// Which current alerts matter for a saved trip (shown as a banner on its card and journey screens).
const RANK = { high: 0, normal: 1, low: 2 };

// TfNSW platform/stand ids extend their station id (2000337 → 20003371), so ids related by prefix
// are the same place. Require 6+ digits so short ids never match by accident.
function sameStop(a, b) {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 6 && l.startsWith(s);
}

export function alertsForTrip(alerts, { stopIds = [], lines = [] }) {
  if (!Array.isArray(alerts)) return [];
  const lineSet = new Set(lines);
  return alerts
    .filter((a) => a.lines.some((l) => lineSet.has(l)) || a.stops.some((s) => stopIds.some((id) => sameStop(String(s.id), String(id)))))
    .sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

/** Stop ids and lines a saved trip touches, from the trip itself and its latest journeys. */
export function tripContext(trip, journeys = []) {
  const stopIds = new Set([trip.from?.id, trip.to?.id].filter(Boolean));
  const lines = new Set();
  for (const j of journeys) {
    for (const leg of j.legs || []) {
      [leg.from?.id, leg.to?.id, ...(leg.stops || []).map((s) => s.id)].filter(Boolean).forEach((id) => stopIds.add(id));
      if (leg.mode !== 'walk' && leg.line) lines.add(leg.line);
    }
  }
  return { stopIds: [...stopIds], lines: [...lines] };
}
