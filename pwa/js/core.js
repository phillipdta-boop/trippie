// Shared app state: relay client, screen registry, polling. Screens import from here (not app.js)
// so module load order never matters.
import { createApi } from './api.js';

// Filled in at deploy time (Task 12). Settings can override the relay for testing.
export const DEFAULT_RELAY = 'https://trippie-relay.phillip-d-ta.workers.dev';
export const APP_TOKEN = 'WQF4lNwV10Dk37x6DqNzphRV';
export const RELAY_KEY = 'trippie.relay';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Which relay to talk to. A ?relay= link is only honoured when testing on this computer:
 * on the published site a link could otherwise send all traffic (and your location) elsewhere.
 * A relay typed into Settings (stored) is always honoured. store = value to remember, or null.
 */
export function pickRelay({ search, hostname, stored, fallback }) {
  const q = LOCAL_HOST.test(hostname) ? new URLSearchParams(search).get('relay') : null;
  if (q) return { url: q, store: q };
  return { url: stored || fallback, store: null };
}

export const relayUrl = () => {
  const { url, store } = pickRelay({ search: location.search, hostname: location.hostname, stored: localStorage.getItem(RELAY_KEY), fallback: DEFAULT_RELAY });
  if (store) localStorage.setItem(RELAY_KEY, store);
  return url;
};

export let api = createApi({ baseUrl: relayUrl(), token: APP_TOKEN });
export function resetApi() { api = createApi({ baseUrl: relayUrl(), token: APP_TOKEN }); }

/** Screens: { tab?: 'home'|'fare'|'settings', full?: boolean, render(el, params), destroy?() } */
export const screens = new Map();
export const registerScreen = (name, def) => screens.set(name, def);

/** In-memory hand-off of journeys between screens (keyed by journey.id). */
export const journeyCache = new Map();

/**
 * Calls fn now and every ms while the page is visible. Returns stop().
 * Pauses when the app is hidden and catches up immediately when it's shown again.
 * fn receives alive(): check it after every await, because a request can still land after
 * the screen was left, and drawing then would overwrite the screen that replaced it.
 */
export function startPolling(fn, ms) {
  let timer = null;
  let stopped = false;
  const alive = () => !stopped;
  const tick = () => { if (!stopped && !document.hidden) fn(alive); };
  const arm = () => { clearInterval(timer); timer = setInterval(tick, ms); };
  const onVis = () => { if (document.hidden) clearInterval(timer); else { tick(); arm(); } };
  document.addEventListener('visibilitychange', onVis);
  tick();
  arm();
  return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
}

export const go = (hash) => { location.hash = hash; };
