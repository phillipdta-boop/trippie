// Connections: the other services on each ride of a journey, and which onward ride you can actually catch.
// The trip planner adds its own minimum change time, so it misses quick cross-platform changes
// (arrive Glenfield 10:13, the 10:14 to Central leaves across the platform). Here a change needs one minute.

export const MIN_CHANGE_MS = 60000;
const TIGHT_MIN = 3;
const dep = (leg) => Date.parse(leg.from.estimated || leg.from.planned);
const arr = (leg) => Date.parse(leg.to.estimated || leg.to.planned);
const isRide = (l) => l.mode !== 'walk';
const station = (p) => String(p.name || '').trim().toLowerCase();
const sameStation = (a, b) => a.id === b.id || (station(a) && station(a) === station(b));
const key = (l) => l.realtimeTripId || `${l.line}@${l.from.planned}`;

/** Direct services between this leg's two stations in a /api/trips result: one ride each, by departure, no repeats. */
export function servicesFor(result, leg) {
  const out = new Map();
  for (const j of result?.journeys || []) {
    const rides = j.legs.filter(isRide);
    if (rides.length !== 1) continue;
    const r = rides[0];
    if (r.mode === leg.mode && sameStation(r.from, leg.from) && sameStation(r.to, leg.to)) out.set(key(r), r);
  }
  return [...out.values()].sort((a, b) => dep(a) - dep(b));
}

/** Position of this ride in a list of services, or -1. */
export function serviceIndex(list, leg) {
  return list.findIndex((s) => (leg.realtimeTripId && s.realtimeTripId ? s.realtimeTripId === leg.realtimeTripId
    : s.line === leg.line && s.from.planned === leg.from.planned));
}

const shiftWalk = (walk, start) => {
  const len = Date.parse(walk.to.planned) - Date.parse(walk.from.planned);
  return { ...walk, from: { ...walk.from, planned: new Date(start).toISOString(), estimated: null },
    to: { ...walk.to, planned: new Date(start + len).toISOString(), estimated: null } };
};

/**
 * The journey with the services you picked (picks: leg index → index into alts[leg]).
 * A later ride you didn't pick becomes the first service you can make after the one before it arrives.
 * Adds gaps (each change: minutes, tight, missed) and changed (differs from the planner's).
 */
export function withChoices(base, alts, picks) {
  const legs = [];
  let ready = null;
  let prevRide = null;
  const gaps = [];
  base.legs.forEach((leg, i) => {
    if (!isRide(leg)) {
      legs.push(ready != null ? shiftWalk(leg, ready) : leg);
      if (ready != null) ready = Date.parse(legs[legs.length - 1].to.planned);
      return;
    }
    const list = alts[i];
    let chosen = leg;
    if (list?.length && picks[i] != null && list[picks[i]]) chosen = list[picks[i]];
    else if (list?.length && ready != null) chosen = list.find((s) => !s.cancelled && dep(s) >= ready + MIN_CHANGE_MS) || leg;
    if (prevRide) {
      const min = Math.round((dep(chosen) - arr(prevRide)) / 60000);
      const missed = dep(chosen) < ready + MIN_CHANGE_MS;
      gaps.push({ at: prevRide.to.name, min, tight: !missed && min <= TIGHT_MIN, missed });
    }
    legs.push(chosen);
    prevRide = chosen;
    ready = arr(chosen);
  });
  // a walk before the first ride ends when that ride leaves
  const firstRide = legs.findIndex(isRide);
  if (firstRide > 0 && legs[firstRide] !== base.legs[firstRide]) {
    const w = base.legs[0];
    const len = Date.parse(w.to.planned) - Date.parse(w.from.planned);
    legs[0] = shiftWalk(w, Date.parse(legs[firstRide].from.planned) - len);
  }
  const rides = legs.filter(isRide);
  const first = rides[0] || legs[0];
  const depart = legs[0].mode === 'walk' && rides[0] ? { ...legs[0].from, platform: rides[0].from.platform } : legs[0].from;
  const arrive = legs[legs.length - 1].to;
  const changed = legs.some((l, i) => l !== base.legs[i] && (isRide(l) ? key(l) !== key(base.legs[i]) : false));
  return {
    ...base,
    id: changed ? `${rides.map((l) => l.realtimeTripId || l.line || 'j').join('+')}@${first.from.planned}` : base.id,
    legs, depart, arrive,
    durationMin: Math.round((Date.parse(arrive.planned) - Date.parse(depart.planned)) / 60000),
    delayMin: first.from.estimated ? Math.round((Date.parse(first.from.estimated) - Date.parse(first.from.planned)) / 60000) : (changed ? null : base.delayMin),
    cancelled: legs.some((l) => l.cancelled),
    changed, gaps,
  };
}

/** New picks after stepping ride i one service earlier (-1) or later (+1); picks on later rides are dropped. null at either end. */
export function stepPick(current, alts, picks, i, dir) {
  const list = alts[i];
  if (!list?.length) return null;
  let at = serviceIndex(list, current.legs[i]);
  let next;
  if (at >= 0) next = at + dir;
  else {
    at = list.findIndex((s) => dep(s) > dep(current.legs[i]));
    if (at < 0) at = list.length;
    next = dir < 0 ? at - 1 : at;
  }
  if (next < 0 || next >= list.length) return null;
  const out = {};
  for (const [k, v] of Object.entries(picks)) if (Number(k) < i) out[k] = v;
  out[i] = next;
  return out;
}

/**
 * For journeys with a change: the version that takes the earliest onward ride you can make, when it
 * arrives sooner than the planner's. altsFor(leg) gives the services for a ride (or null if not loaded).
 */
export function tightenAll(journeys, altsFor) {
  const out = [];
  for (const j of journeys) {
    const rideIdx = j.legs.map((l, i) => (isRide(l) ? i : -1)).filter((i) => i >= 0);
    if (rideIdx.length < 2) continue;
    const alts = {};
    for (const i of rideIdx.slice(1)) { const a = altsFor(j.legs[i]); if (a) alts[i] = a; }
    if (!Object.keys(alts).length) continue;
    const t = withChoices(j, alts, {});
    if (t.changed && arr(t.legs[t.legs.length - 1]) < arr(j.legs[j.legs.length - 1])) out.push({ ...t, tight: t.gaps.some((g) => g.tight) });
  }
  return out;
}

/** Two lists of services as one, by departure, without repeats. */
export function mergeServices(a, b) {
  const out = new Map([...a, ...b].map((s) => [key(s), s]));
  return [...out.values()].sort((x, y) => dep(x) - dep(y));
}
