// Boot: app height, hash router, service worker + self-update, mic button.
import { screens, go } from './core.js';
import { toast } from './ui.js';
import './screens/home.js';
import './screens/edit.js';
import './screens/trip.js';
import './screens/track.js';
import './screens/fare.js';
import './screens/settings.js';
import { applyTheme, getTheme } from './prefs.js';

// light or dark: what Settings › Design says, or the phone's own setting when that's "System"
applyTheme();
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (getTheme() === 'system') applyTheme(); });

/* ---------- app frame height (same approach as the Weight Log app) ----------
   iPhone home-screen apps cover the whole physical screen, but iOS sometimes reports innerHeight
   short by the status-bar height, which lifts the tab bar. There we use the screen's own size. */
const IOS_STANDALONE = (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches)
  && /iPhone|iPad|iPod/.test(navigator.userAgent);
const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
function appHeight() {
  let h = innerHeight;
  if (IOS_STANDALONE && !typing()) {
    const upright = innerHeight >= innerWidth;
    h = Math.max(h, upright ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height));
  }
  return h;
}
// While typing, keep the frame its full height: the keyboard covers the tab bar instead of pushing it up.
const setAppHeight = () => { if (!typing()) document.documentElement.style.setProperty('--app-h', appHeight() + 'px'); };
document.addEventListener('focusin', () => document.body.classList.toggle('typing', typing()));
setAppHeight();
addEventListener('resize', setAppHeight);
addEventListener('orientationchange', () => [100, 300, 600].forEach((ms) => setTimeout(setAppHeight, ms)));
addEventListener('pageshow', setAppHeight);
setInterval(() => { if (document.body.offsetHeight !== appHeight()) setAppHeight(); }, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setAppHeight(); });
document.addEventListener('focusout', () => setTimeout(() => { document.body.classList.toggle('typing', typing()); if (scrollY) scrollTo(0, 0); setAppHeight(); }, 120));

/* ---------- router ----------
   #/                      home            #/trip/:from/:to      journeys between two stops
   #/journey/:id           journey detail  #/track/:id/:leg      live tracking of one leg
   #/departures/:stop      departures      #/edit[/:id]          add / edit a saved trip
   #/fare  #/settings */
const ROUTES = [
  [/^#?\/?$/, 'home'],
  [/^#\/trip\/([^/]+)\/([^/]+)(?:\/(rail|bus|lightrail))?$/, 'trip', ['from', 'to', 'kind']],
  [/^#\/journey\/(.+)$/, 'journey', ['id']],
  [/^#\/track\/([^/]+)(?:\/(\d+))?$/, 'track', ['id', 'leg']],
  [/^#\/departures\/([^/]+)$/, 'departures', ['stop']],
  [/^#\/edit(?:\/([^/]+))?$/, 'edit', ['id']],
  [/^#\/fare$/, 'fare'],
  [/^#\/settings$/, 'settings'],
];
const view = document.getElementById('view');
let current = null;

function route() {
  const hash = location.hash || '#/';
  let name = 'home';
  const params = {};
  for (const [re, n, keys = []] of ROUTES) {
    const m = hash.match(re);
    if (m) { name = n; keys.forEach((k, i) => { params[k] = m[i + 1] ? decodeURIComponent(m[i + 1]) : undefined; }); break; }
  }
  const def = screens.get(name);
  if (!def) { go('#/'); return; }
  try { current?.destroy?.(); } catch (e) { console.error(e); }
  current = def;
  view.replaceChildren();
  view.className = def.full ? 'full' : '';
  view.scrollTop = 0;
  document.getElementById('head').hidden = !!def.full;
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (def.tab || 'home')));
  def.render(view, params);
}
addEventListener('hashchange', route);
route();

/* ---------- voice ---------- */
document.getElementById('micBtn').addEventListener('click', async () => {
  const { openVoice } = await import('./voice-ui.js');
  openVoice();
});

/* ---------- service worker + self-update ----------
   The build script stamps TRIPPIE_BUILD and writes version.json; when they differ this copy is
   out of date, so refresh the service worker and reload. */
const BUILD = window.TRIPPIE_BUILD;
async function checkForUpdate(manual) {
  if (!BUILD || BUILD.startsWith('__')) return;
  let latest = null;
  try { latest = (await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json()).build; }
  catch { if (manual) toast(navigator.onLine ? 'Couldn’t check for updates' : 'You’re offline'); return; }
  if (!latest || latest === BUILD) { if (manual) toast('You’re on the latest version'); return; }
  if (typing() || document.querySelector('.overlay')) { setTimeout(() => checkForUpdate(manual), 5000); return; }
  const key = 'trippie-updating-' + latest;
  if (!manual && sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.update(); } catch { /* ignore */ }
  location.replace(location.pathname + '?v=' + latest + location.hash);
}
window.trippieCheckForUpdate = checkForUpdate;
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (location.search.includes('v=')) history.replaceState(null, '', location.pathname + location.hash);
setTimeout(() => checkForUpdate(false), 1500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(false); });
