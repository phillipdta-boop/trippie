// Arrival time at the end of a leg, from the live feed's stop updates.

/** Stop ids from the planner and the live feed can be a station and one of its platforms (shared prefix). */
export function sameStop(a, b) {
  a = String(a); b = String(b);
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 6 && l.startsWith(s);
}

const delayOf = (planned, time) => Math.round((Date.parse(time) - Date.parse(planned)) / 60000);

/**
 * stopTimes: [{stopId, time|null, delaySec|null}] in trip order. The live feed often lists only the
 * stops where the delay changes; by the GTFS-realtime rule a delay carries forward to later stops,
 * so when the destination isn't listed the last update applies.
 * Returns { time: ISO string, delayMin: number|null }.
 */
export function arrivalEstimate(stopTimes, leg) {
  const planned = leg.to.planned;
  const list = stopTimes || [];
  const st = list.find((x) => sameStop(x.stopId, leg.to.id)) || list[list.length - 1];
  if (st?.time) return { time: st.time, delayMin: delayOf(planned, st.time) };
  if (st?.delaySec != null && planned) {
    const time = new Date(Date.parse(planned) + st.delaySec * 1000).toISOString().replace('.000Z', 'Z');
    return { time, delayMin: Math.round(st.delaySec / 60) };
  }
  if (leg.to.estimated) return { time: leg.to.estimated, delayMin: delayOf(planned, leg.to.estimated) };
  return { time: planned, delayMin: null };
}
