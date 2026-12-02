// What kind of trip you're adding decides which stops the search offers.

export const KINDS = [
  { id: 'rail', label: 'Train & Metro', modes: ['train', 'metro'] },
  { id: 'bus', label: 'Bus', modes: ['bus'] },
  { id: 'lightrail', label: 'Light rail', modes: ['lightrail'] },
];

export const kindById = (id) => KINDS.find((k) => k.id === id) || null;

/** A trip's kind: saved with it, or (for trips saved before kinds existed) inferred from its stops. */
export function kindOfTrip(trip) {
  if (kindById(trip?.kind)) return trip.kind;
  const shared = (m) => (trip?.from?.modes || []).includes(m) && (trip?.to?.modes || []).includes(m);
  if (shared('train') || shared('metro')) return 'rail';
  if (shared('lightrail')) return 'lightrail';
  if (shared('bus')) return 'bus';
  return 'rail';
}

const NOUNS = { train: 'train', metro: 'Metro', bus: 'bus', lightrail: 'light rail' };
export const modeNoun = (mode) => NOUNS[mode] || mode;

/** "train, light rail" for a stop's modes (walking/other dropped). */
export const modeLabel = (modes) => (modes || []).filter((m) => NOUNS[m]).map(modeNoun).join(', ');

/** The relay's ?modes= value that keeps a saved trip's journeys to its kind; undefined when not saved. */
export const tripModes = (trip) => (trip ? kindById(kindOfTrip(trip)).modes.join(',') : undefined);
