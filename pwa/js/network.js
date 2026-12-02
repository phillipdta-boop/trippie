// Train + Metro network map: pick a station by tapping it.
const RAD = Math.PI / 180;

export function nearestStation(stations, [lat, lon]) {
  let best = null, bestD = Infinity;
  const k = Math.cos(lat * RAD);
  for (const s of stations) {
    const d = ((s.lon - lon) * k) ** 2 + (s.lat - lat) ** 2;
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

/** GTFS route names like "T1_1a" or "SMNW_M1" → "T1" / "M1"; anything else unchanged. */
export function lineLabel(route) {
  const m = String(route).match(/(?:^|[^A-Z0-9])([TM]\d)(?:$|[^0-9])/);
  return m ? m[1] : String(route);
}
