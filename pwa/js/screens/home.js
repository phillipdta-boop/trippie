// Home: one card per saved trip with the next departures, disruption banner and Log trip.
import { api, registerScreen, startPolling, journeyCache, go } from '../core.js';
import { esc, h, debounce } from '../ui.js';
import { modeLabel, tripModes } from '../modes.js';
import { listTrips } from '../store.js';
import { clock, nextJourney, money, departAt } from '../format.js';
import { alertsForTrip, tripContext } from '../alerts.js';
import { pill, ridingLegs, delayHtml, countdownHtml, banner, wireBanners, openLogTrip, fareFor, where } from '../components.js';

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

    const state = new Map(trips.map((t) => [t.id, { trip: t, journeys: null, stale: false, error: null }]));
    let alerts = [];
    for (const t of trips) cards.append(h(`<section class="trip" data-trip="${esc(t.id)}"></section>`));

    const draw = (id) => {
      const s = state.get(id);
      const sec = cards.querySelector(`[data-trip="${CSS.escape(id)}"]`);
      if (!sec) return;
      const t = s.trip;
      const js = s.journeys || [];
      const next = nextJourney(js);
      const later = next ? js.slice(js.indexOf(next) + 1).slice(0, 2) : [];
      const lines = [...new Set(js.flatMap(ridingLegs).map((l) => `${l.mode}|${l.line}`))].slice(0, 3);
      const tripAlerts = alertsForTrip(alerts, tripContext(t, js));
      const bannerOpen = !!sec.querySelector('.banner-body:not([hidden])');
      sec.innerHTML = `
        <div class="trip-head"><h2>${esc(t.name)}</h2>${lines.map((x) => { const [m, l] = x.split('|'); return pill(l === 'null' ? '' : l, m); }).join(' ')}
          <a href="#/edit/${encodeURIComponent(t.id)}" class="sub" aria-label="Edit ${esc(t.name)}">Edit</a></div>
        <div class="sub" style="margin:2px 0 10px">${esc(t.from.name)} → ${esc(t.to.name)}${s.stale ? ' <span class="stale">· not updated</span>' : ''}</div>
        ${banner(tripAlerts)}
        ${next ? `
          <div class="next" data-j="${esc(next.id)}" role="link" tabindex="0">
            ${countdownHtml(next)}
            <div class="when"><span class="live" aria-hidden="true"></span><span class="num">${clock(departAt(next))}</span>${where(next) ? ` · ${esc(where(next))}` : ''}${next.changes ? ` <span class="badge">${next.changes} change${next.changes > 1 ? 's' : ''}</span>` : ''}</div>
            <button class="btn small log" data-log aria-label="Log this trip">Log</button>
            <div class="meta">${delayHtml(next)} · arrives <span class="num">${clock(next.arrive.estimated || next.arrive.planned)}</span>${fareFor(next) != null ? ` · ${money(fareFor(next))}` : ''}</div>
          </div>
          <div class="later">${later.map((j) => `<a href="#/journey/${encodeURIComponent(j.id)}"><b class="num ${j.cancelled ? 'cancel' : ''}">${clock(departAt(j))}</b><span class="${j.cancelled ? 'cancel' : ''}">${esc(where(j))}${j.changes ? ` <span class="badge">${j.changes} change${j.changes > 1 ? 's' : ''}</span>` : ''}</span>${delayHtml(j)}</a>`).join('')}
            </div><a href="#/trip/${encodeURIComponent(t.from.id)}/${encodeURIComponent(t.to.id)}" class="more-link">More departures ›</a>`
        : `<div class="next"><div class="meta" style="grid-column:1/-1">${s.journeys === null ? 'Loading live times…' : s.error && !js.length ? `Can’t load live times (${esc(s.error)}).` : 'No more services found right now.'}</div></div>`}`;
      wireBanners(sec);
      if (bannerOpen) sec.querySelector('[data-banner]')?.click();
      for (const j of js) journeyCache.set(j.id, { journey: j, trip: t });
      const nextEl = sec.querySelector('.next[data-j]');
      if (nextEl) {
        nextEl.onclick = (e) => { if (!e.target.closest('[data-log],[data-banner]')) go('#/journey/' + encodeURIComponent(next.id)); };
        nextEl.onkeydown = (e) => { if (e.key === 'Enter') go('#/journey/' + encodeURIComponent(next.id)); };
        sec.querySelector('[data-log]').onclick = (e) => { e.stopPropagation(); openLogTrip({ journey: next, tripId: t.id, label: t.name }); };
      }
    };

    const load = async (t, alive) => {
      const r = await api.get('/api/trips', { from: t.from.id, to: t.to.id, modes: tripModes(t) });
      if (!alive()) return;
      Object.assign(state.get(t.id), { journeys: r.data?.journeys || [], stale: r.stale, error: r.error });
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
