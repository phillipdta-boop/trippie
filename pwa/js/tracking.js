// Tracking a whole journey: which ride you're on, and what comes next.
const isRide = (l) => l && l.mode !== 'walk';
const arrives = (l) => Date.parse(l.to.estimated || l.to.planned);

/** Index (into journey.legs) of the ride you're on or waiting for: the first that hasn't arrived; the last once all have; -1 with no rides. */
export function activeLeg(journey, now = Date.now()) {
  const rides = journey.legs.map((l, i) => (isRide(l) ? i : -1)).filter((i) => i >= 0);
  if (!rides.length) return -1;
  return rides.find((i) => arrives(journey.legs[i]) > now) ?? rides[rides.length - 1];
}

/** Index of the next ride after leg i, or null. */
export function rideAfter(journey, i) {
  for (let k = i + 1; k < journey.legs.length; k++) if (isRide(journey.legs[k])) return k;
  return null;
}
