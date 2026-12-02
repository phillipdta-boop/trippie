// Trippie relay: a small JSON API in front of the TfNSW Open Data API.
const ALLOWED = [/^https:\/\/phillipdta-boop\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];

import { stops, stopsNear } from './stops.js';
import { trips, departures } from './journeys.js';
import { alerts } from './alerts.js';
import { vehicles, vehicle } from './realtime.js';

/** Handlers: (url, env, ctx) => Promise<object>. */
const routes = new Map([
  ['/api/health', async () => ({ ok: true })],
  ['/api/stops', stops],
  ['/api/stops/near', stopsNear],
  ['/api/trips', trips],
  ['/api/departures', departures],
  ['/api/alerts', alerts],
  ['/api/vehicles', vehicles],
  ['/api/vehicle', vehicle],
]);

export function json(body, status = 200, origin = null) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (origin) Object.assign(headers, cors(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'X-Trippie-Token',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const allowed = (origin) => !!origin && ALLOWED.some((re) => re.test(origin));

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    if (!allowed(origin)) return json({ error: 'forbidden_origin', status: 403 }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'GET') return json({ error: 'method_not_allowed', status: 405 }, 405, origin);
    if (request.headers.get('X-Trippie-Token') !== env.APP_TOKEN) return json({ error: 'bad_token', status: 401 }, 401, origin);

    const url = new URL(request.url);
    const handler = routes.get(url.pathname);
    if (!handler) return json({ error: 'not_found', status: 404 }, 404, origin);
    try {
      return json(await handler(url, env, ctx), 200, origin);
    } catch (e) {
      const status = e.status && e.status >= 400 ? e.status : 500;
      return json({ error: status === 500 ? 'internal' : e.message, status, ...(e.detail ? { detail: e.detail } : {}) }, status, origin);
    }
  },
};
