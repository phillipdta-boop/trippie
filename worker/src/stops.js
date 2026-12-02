import { tfnsw, BadRequest } from './tfnsw.js';

const DAY = 86400;

/** TfNSW product class → app mode. */
export function modeOf(cls) {
  const c = Number(cls);
  if (c === 1) return 'train';
  if (c === 2) return 'metro';
  if (c === 5 || c === 11) return 'bus';
  if (c === 99 || c === 100) return 'walk';
  return 'other';
}

export function normaliseStops(raw, { byDistance = false } = {}) {
  let locs = (raw?.locations || []).filter((l) => l.type === 'stop' && Array.isArray(l.coord));
  if (byDistance) locs = locs.sort((a, b) => Number(a.properties?.distance ?? 1e9) - Number(b.properties?.distance ?? 1e9));
  else locs = locs.sort((a, b) => (b.isBest === true) - (a.isBest === true) || (b.matchQuality || 0) - (a.matchQuality || 0));
  return locs.slice(0, 10).map((l) => ({
    id: String(l.id),
    // coord results carry the real name in properties (their top-level name is "undefined, undefined")
    name: l.properties?.STOP_NAME_WITH_PLACE || l.disassembledName || l.name,
    modes: [...new Set((l.modes || l.productClasses || []).map(modeOf))],
    lat: l.coord[0],
    lon: l.coord[1],
  }));
}

export async function stops(url, env) {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) throw new BadRequest('missing_q');
  const raw = await tfnsw(env, '/v1/tp/stop_finder', { type_sf: 'any', name_sf: q, TfNSWSF: 'true' }, { ttl: DAY });
  return { stops: normaliseStops(raw) };
}

export async function stopsNear(url, env) {
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!url.searchParams.get('lat') || !url.searchParams.get('lon') || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new BadRequest('bad_coords');
  }
  const raw = await tfnsw(env, '/v1/tp/coord', {
    coord: `${+lon.toFixed(5)}:${+lat.toFixed(5)}:EPSG:4326`,
    inclFilter: '1', type_1: 'STOP', radius_1: '800', PoisOnMapMacro: 'true',
  }, { ttl: 300 });
  return { stops: normaliseStops(raw, { byDistance: true }) };
}
