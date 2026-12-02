// Shared app state: relay client, screen registry, polling. Screens import from here (not app.js)
// so module load order never matters.
import { createApi } from './api.js';

// Filled in at deploy time (Task 12). Settings can override the relay for testing.
export const DEFAULT_RELAY = 'https://trippie-relay.REPLACE.workers.dev';
export const APP_TOKEN = 'WQF4lNwV10Dk37x6DqNzphRV';
export const RELAY_KEY = 'trippie.relay';

export const relayUrl = () => {
  const q = new URLSearchParams(location.search).get('relay');
  if (q) localStorage.setItem(RELAY_KEY, q);
  return localStorage.getItem(RELAY_KEY) || DEFAULT_RELAY;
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
 */
export function startPolling(fn, ms) {
  let timer = null;
  let stopped = false;
  const tick = () => { if (!stopped && !document.hidden) fn(); };
  const arm = () => { clearInterval(timer); timer = setInterval(tick, ms); };
  const onVis = () => { if (document.hidden) clearInterval(timer); else { tick(); arm(); } };
  document.addEventListener('visibilitychange', onVis);
  tick();
  arm();
  return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
}

export const go = (hash) => { location.hash = hash; };
