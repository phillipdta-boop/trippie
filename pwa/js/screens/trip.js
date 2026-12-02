// Journeys between two stops, one journey's detail, and a stop's departures board.
import { api, registerScreen, startPolling, journeyCache, go } from '../core.js';
import { esc, h } from '../ui.js';
import { listTrips } from '../store.js';
import { clock, countdown, formatDelay, money, departAt, linePill } from '../format.js';
import { alertsForTrip, tripContext } from '../alerts.js';
import { modeNoun, tripModes, kindById } from '../modes.js';
import { pill, departureRow, banner, wireBanners, openLogTrip, fareFor } from '../components.js';
import { mergeJourneys, nextPageAt } from '../journeys.js';

let stop = () => {};
const back = (label = 'Back', href = '#/') => `<a class="back" href="${href}">‹ ${esc(label)}</a>`;
const savedTripFor = (fromId, toId) => listTrips().find((t) => t.from.id === fromId && t.to.id === toId) || null;
const TRACKABLE = new Set(['train', 'metro', 'bus', 'lightrail']);

registerScreen('trip', {
  tab: 'home',
  render(el, { from, to, kind }) {
    const saved = savedTripFor(from, to);
    const modes = tripModes(saved) || (kindById(kind) ? kindById(kind).modes.join(',') : undefined);
    el.append(h(`<div>${back('Trips')}<div style="display:flex;align-items:baseline;gap:10px"><h1 class="title" id="ttl" style="flex:1">${esc(saved?.name || 'Journeys')}</h1>${saved ? `<a class="sub" href="#/edit/${encodeURIComponent(saved.id)}">Edit</a>` : ''}</div><div class="sub" id="sub"></div><div id="bn"></div><div class="jlist" id="list"><p class="muted">Loading live times…</p></div></div>`));
    let alerts = [];
    let list = [];
    let loadingMore = false;
    let exhausted = false;
    let gone = false;
    const listEl = el.querySelector('#list');
    const footer = h('<div class="jlist-foot muted" aria-live="polite"></div>');
    const draw = () => {
      if (!list.length) return;
      list = mergeJourneys(list, []);
      listEl.replaceChildren(...list.map((j) => departureRow(j)), footer);
    };
    const remember = (js) => js.forEach((j) => journeyCache.set(j.id, { journey: j, trip: saved, from, to }));

    // first page: refreshed every 30 s (live delays); later pages are added as you scroll
    const load = async (alive) => {
      const [r, a] = await Promise.all([api.get('/api/trips', { from, to, modes }), alerts.length ? null : api.get('/api/alerts')]);
      if (!alive()) return;
      if (a) alerts = a.data?.alerts || [];
      const js = r.data?.journeys || [];
      if (!js.length && !list.length) { listEl.innerHTML = `<p class="muted">${r.error ? `Can’t load live times (${esc(r.error)}).` : 'No services found right now.'}</p>`; return; }
      if (js.length) el.querySelector('#sub').innerHTML = `${esc(js[0].depart.name)} → ${esc(js[0].arrive.name)}${r.stale ? ' <span class="stale">· not updated</span>' : ''}`;
      el.querySelector('#bn').innerHTML = banner(alertsForTrip(alerts, tripContext({ from: { id: from }, to: { id: to } }, js.length ? js : list)));
      wireBanners(el.querySelector('#bn'));
      remember(js);
      list = mergeJourneys(list, js);
      draw();
      setTimeout(maybeMore, 50);
    };
    const loadMore = async () => {
      const at = nextPageAt(list);
      if (loadingMore || exhausted || !at) return;
      loadingMore = true;
      footer.textContent = 'Loading more…';
      const r = await api.get('/api/trips', { from, to, modes, at });
      loadingMore = false;
      if (gone) return;
      const js = r.data?.journeys || [];
      const before = list.length;
      remember(js);
      list = mergeJourneys(list, js);
      if (r.error && !js.length) { footer.textContent = 'Couldn’t load more. Scroll to try again.'; return; }
      if (list.length === before) { exhausted = true; footer.textContent = 'No more services found.'; return; }
      footer.textContent = '';
      draw();
      setTimeout(maybeMore, 50); // still near the bottom (short list, tall screen): keep going
    };
    // load the next page when you scroll within ~2 screens' worth of rows of the bottom
    const view = document.getElementById('view');
    const maybeMore = () => { if (!gone && list.length && view.scrollHeight - view.scrollTop - view.clientHeight < 500) loadMore(); };
    view.addEventListener('scroll', maybeMore, { passive: true });
    const stopPoll = startPolling(load, 30000);
    const tick = setInterval(() => { if (!document.hidden) draw(); }, 15000);
    stop = () => { gone = true; stopPoll(); clearInterval(tick); view.removeEventListener('scroll', maybeMore); };
  },
  destroy() { stop(); },
});

registerScreen('journey', {
  tab: 'home',
  render(el, { id }) {
    const cached = journeyCache.get(id);
    if (!cached) { go('#/'); return; }
    const { trip } = cached;
    const from = cached.from || cached.journey.depart.id;
    const to = cached.to || cached.journey.arrive.id;
    let journey = cached.journey;
    let alerts = [];
    const label = trip?.name || `${journey.depart.name} → ${journey.arrive.name}`;

    const draw = () => {
      const j = journey;
      const d = formatDelay(j.delayMin);
      const f = fareFor(j);
      const bannerOpen = !!el.querySelector('.banner-body:not([hidden])');
      el.innerHTML = `${back(trip?.name || 'Journeys', trip ? '#/' : `#/trip/${encodeURIComponent(from)}/${encodeURIComponent(to)}`)}
        <div class="hero"><h1 class="num">${clock(departAt(j))} → ${clock(j.arrive.estimated || j.arrive.planned)}</h1>
          <div class="sub" style="font-size:14px;margin-top:4px">${j.durationMin} min · ${j.cancelled ? '<span class="late">Cancelled</span>' : `<span class="${d.tone}">${d.text}</span>`}${j.changes ? ` · ${j.changes} change${j.changes > 1 ? 's' : ''}` : ''}${f != null ? ` · ${money(f)}` : ''}</div></div>
        <div style="margin-top:12px">${banner(alertsForTrip(alerts, tripContext({ from: { id: from }, to: { id: to } }, [j])))}</div>
        <div id="legs"></div>
        <button class="btn block" id="log" style="margin-top:18px">Log this trip${f != null ? ` · ${money(f)}` : ''}</button>`;
      wireBanners(el);
      if (bannerOpen) el.querySelector('[data-banner]')?.click();
      const legs = el.querySelector('#legs');
      j.legs.forEach((leg, i) => {
        if (leg.mode === 'walk') {
          const mins = Math.max(1, Math.round((Date.parse(leg.to.planned) - Date.parse(leg.from.planned)) / 60000));
          legs.append(h(`<div class="walk">Walk ${mins} min to ${esc(leg.to.name)}${leg.to.platform ? `, ${leg.mode === 'bus' ? 'Stand' : 'Platform'} ${esc(leg.to.platform)}` : ''}</div>`));
          return;
        }
        const color = linePill(leg.line, leg.mode).color;
        const stops = leg.stops.length ? leg.stops : [leg.from, leg.to];
        const word = leg.mode === 'bus' ? 'Stand' : 'Platform';
        const sec = h(`<section class="leg">
          <div class="leg-head">${pill(leg.line, leg.mode)}<span>${leg.destination ? 'towards ' + esc(leg.destination) : esc(leg.lineName || '')}</span>${leg.cancelled ? '<span class="late">Cancelled</span>' : ''}</div>
          <div class="stops" style="--lc:${color}"><ul>${stops.map((s, k) => {
            const end = k === 0 || k === stops.length - 1;
            const p = k === 0 ? leg.from.platform : k === stops.length - 1 ? leg.to.platform : null;
            const t = s.estimated || s.planned;
            const late = s.estimated && s.planned && Date.parse(s.estimated) - Date.parse(s.planned) >= 120000;
            return `<li class="${end ? 'end' : ''}"><span>${esc(s.name)}${p ? ` · ${word} ${esc(p)}` : ''}</span><span class="num ${late ? 'late' : ''}">${clock(t)}</span></li>`;
          }).join('')}</ul></div>
          ${TRACKABLE.has(leg.mode) && leg.realtimeTripId && !leg.cancelled ? `<button class="btn primary block" data-track="${i}" style="margin-top:8px">Track this ${modeNoun(leg.mode)}</button>` : ''}
        </section>`);
        legs.append(sec);
      });
      legs.querySelectorAll('[data-track]').forEach((b) => { b.onclick = () => go(`#/track/${encodeURIComponent(j.id)}/${b.dataset.track}`); });
      el.querySelector('#log').onclick = () => openLogTrip({ journey: j, tripId: trip?.id || null, label });
    };
    draw();
    stop = startPolling(async (alive) => {
      const [r, a] = await Promise.all([api.get('/api/trips', { from, to, at: journey.depart.planned, modes: tripModes(trip) }), api.get('/api/alerts')]);
      if (!alive()) return;
      alerts = a.data?.alerts || alerts;
      const fresh = (r.data?.journeys || []).find((x) => x.id === journey.id);
      if (fresh) { journey = fresh; journeyCache.set(fresh.id, { ...cached, journey: fresh }); }
      draw();
    }, 30000);
  },
  destroy() { stop(); },
});

registerScreen('departures', {
  tab: 'home',
  render(el, { stop: stopId }) {
    el.append(h(`<div>${back('Trips')}<h1 class="title" id="ttl">Departures</h1><div class="sub" id="sub"></div><div class="jlist" id="list"><p class="muted">Loading…</p></div></div>`));
    const load = async (alive) => {
      const r = await api.get('/api/departures', { stop: stopId });
      if (!alive()) return;
      const ds = r.data?.departures || [];
      const list = el.querySelector('#list');
      if (r.stale) el.querySelector('#sub').innerHTML = '<span class="stale">Not updated</span>';
      if (!ds.length) { list.innerHTML = `<p class="muted">${r.error ? `Can’t load departures (${esc(r.error)}).` : 'No departures found.'}</p>`; return; }
      list.innerHTML = ds.map((d) => {
        const c = countdown(d.estimated || d.planned);
        const dl = d.cancelled ? { text: 'Cancelled', tone: 'late' } : formatDelay(d.delayMin);
        return `<a><span class="t num ${d.cancelled ? 'cancel' : ''}">${pill(d.line, d.mode)} ${esc(d.destination)}</span><span class="num">${esc(c.value)}${c.unit ? ' ' + c.unit : ''}</span>
          <span class="legs-sum">${clock(d.estimated || d.planned)}${d.platform ? ` · ${d.mode === 'bus' ? 'Stand' : 'Platform'} ${esc(d.platform)}` : ''}</span><span class="legs-sum ${dl.tone}">${dl.text}</span></a>`;
      }).join('');
    };
    stop = startPolling(load, 30000);
  },
  destroy() { stop(); },
});
