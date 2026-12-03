// Journeys between two stops, one journey's detail, and a stop's departures board.
import { api, registerScreen, startPolling, journeyCache, go } from '../core.js';
import { esc, h, toast } from '../ui.js';
import { listTrips, rememberTrip } from '../store.js';
import { clock, countdown, formatDelay, money, departAt, linePill } from '../format.js';
import { alertsForTrip, tripContext } from '../alerts.js';
import { modeNoun, tripModes, kindById, kindOfTrip } from '../modes.js';
import { pill, departureRow, banner, wireBanners, openLogTrip, fareFor, legCard, backLink, actionButtons } from '../components.js';
import { mergeJourneys, nextPageAt, earlierPageAt } from '../journeys.js';
import { ICON_MAP, ICON_LOG, ICON_SWAP } from '../icons.js';
import { getButtonStyle } from '../prefs.js';
import { cachedJourneys, storeJourneys, tripKey } from '../tripcache.js';
import { servicesFor, mergeServices, withChoices, stepPick, tightenAll } from '../connections.js';

let stop = () => {};
const back = (label = 'Back', href = '#/') => backLink(label, href);
const shortStation = (n) => String(n || '').replace(/ (Station|Light Rail)$/i, '');
const savedTripFor = (fromId, toId) => listTrips().find((t) => t.from.id === fromId && t.to.id === toId) || null;
const TRACKABLE = new Set(['train', 'metro', 'bus', 'lightrail']);
const isRide = (l) => l.mode !== 'walk';
const pairKey = (l) => `${l.mode}|${l.from.name}|${l.to.name}`;
/** Direct services between one ride's two stations, from the planner, leaving from about `atMs`. */
async function fetchServices(leg, atMs) {
  const r = await api.get('/api/trips', { from: leg.from.id, to: leg.to.id, modes: leg.mode, at: new Date(atMs).toISOString() });
  return servicesFor(r.data, leg);
}
const canTrack = (j) => !j.cancelled && j.legs.some((l) => TRACKABLE.has(l.mode) && l.realtimeTripId);

registerScreen('trip', {
  tab: 'home',
  render(el, { from, to, kind }) {
    const saved = savedTripFor(from, to);
    const rev = saved ? null : savedTripFor(to, from);   // the way there is saved, this way back isn't
    const kindId = saved ? kindOfTrip(saved) : kindById(kind)?.id || (rev ? kindOfTrip(rev) : null);
    const modes = tripModes(saved) || (kindById(kindId) ? kindById(kindId).modes.join(',') : undefined);
    const revName = rev ? `${shortStation(rev.to.name)} → ${shortStation(rev.from.name)}` : null;
    el.append(h(`<div>${back('Trips')}<div class="trip-head"><h1 class="title" id="ttl">${esc(saved?.name || revName || 'Journeys')}</h1><span id="sub"></span>
      <button type="button" class="icon-btn swap-btn" id="swap" aria-label="Switch direction" title="Switch direction">${ICON_SWAP}</button></div>
      ${rev ? '<button type="button" class="linkish save-rev" id="saveRev">+ Save trip to your list</button>' : ''}<div id="bn"></div><div class="jlist" id="list"><p class="muted">Loading live times…</p></div></div>`));
    // the same trip the other way: same kind of trip, so the same stops and services
    el.querySelector('#swap').onclick = () => go(`#/trip/${encodeURIComponent(to)}/${encodeURIComponent(from)}${kindId ? '/' + kindId : ''}`);
    const saveRev = el.querySelector('#saveRev');
    if (saveRev) saveRev.onclick = () => {
      const t = rememberTrip({ from: rev.to, to: rev.from, kind: kindOfTrip(rev), folder: rev.folder });
      toast(`Saved ${t.name} to your trips`);
      saveRev.remove();
    };
    let alerts = [];
    let list = [];
    let loadingMore = false;
    let exhausted = false;
    let gone = false;
    const listEl = el.querySelector('#list');
    const footer = h('<div class="jlist-foot muted" aria-live="polite"></div>');
    // Earlier services: each tap looks an hour further back; those that have left stay listed (greyed).
    let since; // undefined: only services still to leave
    const merge = (a, b) => mergeJourneys(a, b, Date.now(), since);
    const earlierBtn = h('<button type="button" class="earlier-btn">Show earlier services</button>');
    let loadingEarlier = false;
    earlierBtn.onclick = async () => {
      if (loadingEarlier) return;
      loadingEarlier = true;
      earlierBtn.textContent = 'Loading earlier services…';
      // the hour before the earliest shown, as two half hours (one answer holds about half an hour of trains)
      const at = earlierPageAt(list);
      const half = new Date(Date.parse(at) + 1800000).toISOString();
      const rs = await Promise.all([at, half].map((t) => api.get('/api/trips', { from, to, modes, at: t })));
      loadingEarlier = false;
      if (gone) return;
      const js = rs.flatMap((x) => x.data?.journeys || []);
      const r = { error: rs.every((x) => x.error) ? rs[0].error : null };
      const before = list.length;
      const view = document.getElementById('view');
      const h0 = view.scrollHeight;
      since = Math.min(since ?? Infinity, Date.parse(at));
      remember(js);
      list = merge(list, js);
      draw();
      view.scrollTop += view.scrollHeight - h0; // keep the rows you were looking at in place
      earlierBtn.textContent = r.error && !js.length ? 'Couldn’t load earlier services. Tap to try again.'
        : list.length === before ? 'No earlier services found. Tap to look further back.' : 'Show earlier services';
    };
    const draw = () => {
      if (!list.length) return;
      list = merge(list, []);
      listEl.replaceChildren(earlierBtn, ...list.map((j) => departureRow(j)), footer);
    };
    const remember = (js) => js.forEach((j) => journeyCache.set(j.id, { journey: j, trip: saved, from, to }));
    // one line: the trip's name (or its two stops), and a grey Offline when live times couldn't be fetched
    const subLine = (js, note) => {
      if (!saved && !rev) el.querySelector('#ttl').textContent = `${shortStation(js[0].depart.name)} → ${shortStation(js[0].arrive.name)}`;
      return note ? `<span class="${note.cls}">${note.text}</span>` : '';
    };

    // Last time's journeys show straight away; live times replace them in the background.
    const key = tripKey(from, to, modes);
    const cached = cachedJourneys(key);
    if (cached) {
      remember(cached);
      list = cached;
      el.querySelector('#sub').innerHTML = subLine(cached);
      draw();
    }

    // The planner keeps a minimum change time, so it skips quick cross-platform changes. For each change
    // station, look up the onward services and add the journey that makes the earliest one (marked).
    const pairs = new Map(); // pairKey → { services, at }
    let tightening = false;
    const tighten = async (refresh) => {
      if (tightening || gone) return;
      tightening = true;
      try {
        const need = new Map();
        for (const j of list) {
          if (j.tight) continue;
          for (const l of j.legs.filter(isRide).slice(1)) {
            const t = Date.parse(l.from.planned);
            const n = need.get(pairKey(l));
            need.set(pairKey(l), { leg: n?.leg || l, min: Math.min(n?.min ?? t, t), max: Math.max(n?.max ?? t, t) });
          }
        }
        await Promise.all([...need].map(async ([k, { leg, min, max }]) => {
          const have = pairs.get(k);
          const stale = !have || (refresh && Date.now() - have.at > 60000);
          let services = stale ? [] : have.services;
          for (let page = 0; page < 3; page++) {
            const first = services.length ? Date.parse(services[0].from.planned) : null;
            const last = services.length ? Date.parse(services[services.length - 1].from.planned) : null;
            if (services.length && first <= min - 20 * 60000 && last >= max) break;
            const got = await fetchServices(leg, services.length ? last + 60000 : min - 30 * 60000);
            if (!got.length) break;
            const before = services.length;
            services = mergeServices(services, got);
            if (services.length === before) break;
          }
          pairs.set(k, { services, at: stale ? Date.now() : have.at });
        }));
        if (gone) return;
        const base = list.filter((j) => !j.tight);
        const extra = tightenAll(base, (leg) => pairs.get(pairKey(leg))?.services || null);
        remember(extra);
        list = merge(base, extra);
        draw();
      } catch (e) { console.warn('quick changes', e); } finally { tightening = false; }
    };

    // first page: refreshed every 30 s (live delays); later pages are added as you scroll
    const load = async (alive) => {
      const [r, a] = await Promise.all([api.get('/api/trips', { from, to, modes }), alerts.length ? null : api.get('/api/alerts')]);
      if (!alive()) return;
      if (a) alerts = a.data?.alerts || [];
      const js = r.data?.journeys || [];
      if (!js.length && !list.length) { listEl.innerHTML = `<p class="muted">${r.error ? `Can’t load live times (${esc(r.error)}).` : 'No services found right now.'}</p>`; return; }
      if (!js.length && r.error) { // live times failed: keep showing last time's, and say so
        el.querySelector('#sub').innerHTML = subLine(list, { cls: 'stale', text: 'Offline' });
        return;
      }
      if (js.length) el.querySelector('#sub').innerHTML = subLine(js, r.stale ? { cls: 'stale', text: 'Offline' } : null);
      el.querySelector('#bn').innerHTML = banner(alertsForTrip(alerts, tripContext({ from: { id: from }, to: { id: to } }, js.length ? js : list)));
      wireBanners(el.querySelector('#bn'));
      remember(js);
      // live times replace last time's (a service that's gone from the live list goes from here too)
      list = merge(r.stale ? list : list.filter((j) => !j.cached), js);
      if (!r.stale) storeJourneys(key, list);
      draw();
      setTimeout(maybeMore, 50);
      tighten(true);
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
      list = merge(list, js);
      if (r.error && !js.length) { footer.textContent = 'Couldn’t load more. Scroll to try again.'; return; }
      if (list.length === before) { exhausted = true; footer.textContent = 'No more services found.'; return; }
      footer.textContent = '';
      draw();
      setTimeout(maybeMore, 50); // still near the bottom (short list, tall screen): keep going
      tighten(false);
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
    const open = new Set(); // rides whose in-between stops are shown
    const label = trip?.name || `${journey.depart.name} → ${journey.arrive.name}`;
    let gone = false;

    // Earlier / later on each ride: the other services between its two stations. Rides after the one you
    // move follow on to the first service you can make (a minute to change).
    const rideIdx = journey.legs.map((l, i) => (isRide(l) ? i : -1)).filter((i) => i >= 0);
    let alts = {};
    let picks = {};
    let altsState = 'idle'; // idle → loading → ready
    let view = withChoices(journey, {}, {});
    const loadAlts = async () => {
      if (altsState !== 'idle') return;
      altsState = 'loading';
      const got = {};
      await Promise.all(rideIdx.map(async (i) => {
        const l = journey.legs[i];
        const t = Date.parse(l.from.planned);
        const [a, b] = await Promise.all([fetchServices(l, t - 45 * 60000), fetchServices(l, t)]);
        got[i] = mergeServices(mergeServices(a, b), [l]);
      }));
      if (gone) return;
      alts = got;
      altsState = 'ready';
      draw();
    };
    const step = async (i, dir) => {
      if (altsState !== 'ready') { toast('Finding other services…'); await loadAlts(); if (altsState !== 'ready') return; }
      let next = stepPick(view, alts, picks, i, dir);
      if (!next) { // past the end of what we have: look further
        const list = alts[i];
        const edge = dir < 0 ? Date.parse(list[0].from.planned) - 60 * 60000 : Date.parse(list[list.length - 1].from.planned) + 60000;
        const more = await fetchServices(journey.legs[i], edge);
        if (gone) return;
        alts[i] = mergeServices(list, more);
        next = stepPick(view, alts, picks, i, dir);
      }
      if (!next) { toast(dir < 0 ? 'No earlier service found' : 'No later service found'); return; }
      picks = next;
      draw();
    };
    setTimeout(loadAlts, 800);

    const draw = () => {
      view = Object.keys(picks).length ? withChoices(journey, alts, picks) : withChoices(journey, {}, {});
      const j = view;
      const f = fareFor(j);
      const bannerOpen = !!el.querySelector('.banner-body:not([hidden])');
      const logLabel = `Log this trip${f != null ? ' · ' + money(f) : ''}`;
      const acts = actionButtons([
        ...(canTrack(j) ? [{ id: 'track', label: 'Track this journey', icon: ICON_MAP, accent: true }] : []),
        { id: 'log', label: logLabel, icon: ICON_LOG },
      ], getButtonStyle());
      el.innerHTML = `<div class="screen-top">${back('Journeys', `#/trip/${encodeURIComponent(from)}/${encodeURIComponent(to)}`)}${acts.top}</div>
        <h1 class="title">${esc(shortStation(j.depart.name))} to ${esc(shortStation(j.arrive.name))}</h1>
        <div style="margin-top:12px">${banner(alertsForTrip(alerts, tripContext({ from: { id: from }, to: { id: to } }, [j])))}</div>
        ${j.changed ? `<div class="alt-note"><span>Showing other services</span><button class="linkish" id="reset">Back to planned</button></div>` : ''}
        <div id="legs"></div>${acts.bottom}
`;
      wireBanners(el);
      if (bannerOpen) el.querySelector('[data-banner]')?.click();
      const legs = el.querySelector('#legs');
      let rideNo = 0;
      j.legs.forEach((leg, i) => {
        if (isRide(leg) && rideNo > 0) {
          const g = j.gaps[rideNo - 1];
          if (g) legs.append(h(`<div class="gap ${g.missed ? 'late' : g.tight ? 'warn' : ''}">${g.missed ? `Can’t make this change at ${esc(g.at)}`
            : `${g.min} min to change at ${esc(g.at)}${g.tight ? ' · quick change' : ''}`}</div>`));
        }
        if (isRide(leg)) rideNo++;
        if (leg.mode === 'walk') {
          const mins = Math.max(1, Math.round((Date.parse(leg.to.planned) - Date.parse(leg.from.planned)) / 60000));
          legs.append(h(`<div class="walk">Walk ${mins} min to ${esc(leg.to.name)}${leg.to.platform ? `, ${leg.mode === 'bus' ? 'Stand' : 'Platform'} ${esc(leg.to.platform)}` : ''}</div>`));
          return;
        }
        const moved = picks[i] != null || (j.changed && leg !== journey.legs[i]);
        legs.append(h(legCard(leg, i, { expanded: open.has(i), moved })));
      });
      legs.querySelectorAll('[data-stops-toggle]').forEach((b) => {
        b.onclick = () => { const i = Number(b.dataset.stopsToggle); if (open.has(i)) open.delete(i); else open.add(i); draw(); };
      });
      legs.querySelectorAll('[data-step]').forEach((b) => {
        b.onclick = async () => {
          if (b.closest('.leg-step').classList.contains('busy')) return;
          b.closest('.leg-step').classList.add('busy');
          try { await step(Number(b.dataset.step), Number(b.dataset.dir)); } finally { b.closest('.leg-step')?.classList.remove('busy'); }
        };
      });
      const reset = el.querySelector('#reset');
      if (reset) reset.onclick = () => { picks = {}; draw(); };
      const trackBtn = el.querySelector('#track');
      if (trackBtn) trackBtn.onclick = () => { journeyCache.set(j.id, { ...cached, journey: j }); go('#/track/' + encodeURIComponent(j.id)); };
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
    const stopPoll = stop;
    stop = () => { gone = true; stopPoll(); };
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
      if (r.stale) el.querySelector('#sub').innerHTML = '<span class="stale">Offline</span>';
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
