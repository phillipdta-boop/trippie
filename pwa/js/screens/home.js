// Home: one slim row per saved trip (next departure + countdown). Tap it for departures, disruptions and Log.
import { api, registerScreen, startPolling, journeyCache, go } from '../core.js';
import { esc, h, debounce } from '../ui.js';
import { modeLabel, tripModes } from '../modes.js';
import { listTrips } from '../store.js';
import { alertsForTrip, tripContext } from '../alerts.js';
import { tripRow } from '../components.js';
import { cachedJourneys, storeJourneys, tripKey } from '../tripcache.js';

let stops = [];

registerScreen('home', {
  tab: 'home',
  render(el) {
    const trips = listTrips();
    el.append(h(`<div>
      <div class="search-box"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="muted"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="q" type="search" placeholder="Departures from a station or stop" aria-label="Search stops" autocomplete="off"></div>
      <ul class="results" id="qres"></ul>
      <div id="cards"></div>
      <a class="btn block" href="#/edit" style="text-align:center;margin-top:8px">+ Add a trip</a>
    </div>`));

    // stop search → departures board
    const q = el.querySelector('#q');
    const res = el.querySelector('#qres');
    q.addEventListener('input', debounce(async () => {
      const text = q.value.trim();
      if (text.length < 2) { res.replaceChildren(); return; }
      const r = await api.get('/api/stops', { q: text });
      if (q.value.trim() !== text) return;
      res.replaceChildren(...(r.data?.stops || []).map((s) => {
        const li = h(`<li><button><span>${esc(s.name)}</span><span class="muted">${esc(modeLabel(s.modes))}</span></button></li>`);
        li.querySelector('button').onclick = () => go('#/departures/' + encodeURIComponent(s.id));
        return li;
      }));
      if (r.error && !r.data) res.replaceChildren(h(`<li class="sub" style="padding:8px 2px">Can’t search right now (${esc(r.error)}).</li>`));
    }, 250));

    const cards = el.querySelector('#cards');
    if (!trips.length) {
      cards.append(h(`<div class="empty">
        <img src="icons/logo.svg" width="64" height="64" alt="" style="border-radius:16px">
        <h2>Save your first trip</h2>
        <p>Add the trips you take most, like home to work. Their next departures will show here.</p>
        <p class="sub">Or tap the mic and say “add trip Strathfield to Wynyard”.</p></div>`));
      return;
    }

    // last time's departures show straight away; live times replace them in the background
    const keyOf = (t) => tripKey(t.from.id, t.to.id, tripModes(t));
    const state = new Map(trips.map((t) => [t.id, { trip: t, journeys: cachedJourneys(keyOf(t)), stale: false, error: null }]));
    let alerts = [];
    cards.classList.add('trows');
    for (const t of trips) cards.append(h(`<a class="trow" data-trip="${esc(t.id)}"></a>`));

    const draw = (id) => {
      const s = state.get(id);
      const row = cards.querySelector(`[data-trip="${CSS.escape(id)}"]`);
      if (!row) return;
      const js = s.journeys || [];
      row.outerHTML = tripRow({ trip: s.trip, journeys: s.journeys, alerts: alertsForTrip(alerts, tripContext(s.trip, js)), stale: s.stale, error: s.error });
      for (const j of js) journeyCache.set(j.id, { journey: j, trip: s.trip });
    };

    const load = async (t, alive) => {
      const r = await api.get('/api/trips', { from: t.from.id, to: t.to.id, modes: tripModes(t) });
      if (!alive()) return;
      const live = r.data?.journeys;
      if (!live && state.get(t.id).journeys) { state.get(t.id).stale = true; draw(t.id); return; } // keep last time's
      Object.assign(state.get(t.id), { journeys: live || [], stale: r.stale, error: r.error });
      if (live && !r.stale) storeJourneys(keyOf(t), live);
      draw(t.id);
    };
    trips.forEach((t) => draw(t.id));
    const stopTrips = startPolling((alive) => trips.forEach((t) => load(t, alive)), 30000);
    const stopAlerts = startPolling(async (alive) => {
      const r = await api.get('/api/alerts');
      if (!alive()) return;
      alerts = r.data?.alerts || [];
      trips.forEach((t) => draw(t.id));
    }, 60000);
    const tick = setInterval(() => { if (!document.hidden) trips.forEach((t) => draw(t.id)); }, 15000);
    stops = [stopTrips, stopAlerts, () => clearInterval(tick)];
  },
  destroy() { stops.forEach((f) => f()); stops = []; },
});
