// Home: one slim row per saved trip (next departure + countdown), loose trips first, then folders you
// can collapse. The search box only searches your saved trips (name, stations, folder).
import { api, registerScreen, startPolling, journeyCache } from '../core.js';
import { esc, h, openOverlay } from '../ui.js';
import { departAt, nextJourney } from '../format.js';
import { TRIP_SORTS, getTripSort, setTripSort, sortTrips } from '../tripsort.js';
import { tripModes } from '../modes.js';
import { listTrips, listFolders, toggleFolder, moveTrip, moveFolder } from '../store.js';
import { alertsForTrip, tripContext } from '../alerts.js';
import { tripRow } from '../components.js';
import { folderHead, openFolderEditor } from '../folders.js';
import { cachedJourneys, storeJourneys, tripKey } from '../tripcache.js';

let stops = [];

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

registerScreen('home', {
  tab: 'home',
  render(el) {
    el.append(h(`<div>
      <div class="search-box"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="muted"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="q" type="search" placeholder="Search your trips" aria-label="Search your trips" autocomplete="off">
        <button type="button" class="sort-btn" id="sortBtn"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/></svg></button></div>
      <div id="cards"></div>
      <p class="sub nomatch" id="nomatch" hidden></p>
      <div class="home-btns"><a class="btn" href="#/edit">+ Add a trip</a><button type="button" class="btn" id="newFolder">+ New folder</button></div>
    </div>`));

    const cards = el.querySelector('#cards');
    const q = el.querySelector('#q');
    const nomatch = el.querySelector('#nomatch');
    const state = new Map();   // trip id → { trip, journeys, stale, error }
    let trips = [];
    let folders = [];
    let alerts = [];
    let alive = () => true;
    let sort = getTripSort();
    const sortBtn = el.querySelector('#sortBtn');
    const markSort = () => sortBtn.setAttribute('aria-label', `Sort trips: ${TRIP_SORTS.find((x) => x.id === sort).label}`);
    markSort();
    const keyOf = (t) => tripKey(t.from.id, t.to.id, tripModes(t));

    const draw = (id) => {
      const s = state.get(id);
      const row = cards.querySelector(`.trow[data-trip="${CSS.escape(id)}"]`);
      if (!s || !row) return;
      const js = s.journeys || [];
      const hidden = row.hidden;   // a search may be hiding it
      row.outerHTML = tripRow({ trip: s.trip, journeys: s.journeys, alerts: alertsForTrip(alerts, tripContext(s.trip, js)), stale: s.stale, error: s.error });
      if (hidden) cards.querySelector(`.trow[data-trip="${CSS.escape(id)}"]`).hidden = true;
      for (const j of js) journeyCache.set(j.id, { journey: j, trip: s.trip });
    };
    const nextAt = (t) => { const j = nextJourney(state.get(t.id)?.journeys || []); return j ? Date.parse(departAt(j)) : null; };
    // put the rows of each group (loose trips, each folder) in the chosen order
    const applyOrder = () => {
      const groups = [cards.querySelector('.home-list > .trows'), ...cards.querySelectorAll('.folder-body')].filter(Boolean);
      for (const box of groups) {
        const ids = [...box.querySelectorAll(':scope > .trow')].map((r) => r.dataset.trip);
        const mine = trips.filter((t) => ids.includes(t.id));
        for (const t of sortTrips(mine, sort, nextAt)) box.append(box.querySelector(`:scope > .trow[data-trip="${CSS.escape(t.id)}"]`));
      }
    };
    // a trip is on screen unless its folder is collapsed (a search opens folders with matches)
    const shown = (t) => {
      const row = cards.querySelector(`.trow[data-trip="${CSS.escape(t.id)}"]`);
      return !!row && !row.closest('[hidden]');
    };
    const load = async (t) => {
      const s = state.get(t.id);
      if (!s || s.loading) return;
      s.loading = true;
      const r = await api.get('/api/trips', { from: t.from.id, to: t.to.id, modes: tripModes(t) });
      s.loading = false;
      if (!alive() || state.get(t.id) !== s) return;
      const live = r.data?.journeys;
      if (!live && s.journeys) { s.stale = true; draw(t.id); return; } // keep last time's
      Object.assign(s, { journeys: live || [], stale: r.stale, error: r.error });
      if (live && !r.stale) storeJourneys(keyOf(t), live);
      draw(t.id);
      if (sort === 'soonest') applyOrder();
    };
    const loadShown = () => trips.filter(shown).filter((t) => !state.get(t.id).fresh).forEach((t) => { state.get(t.id).fresh = true; load(t); });

    const filter = () => {
      const words = norm(q.value).split(' ').filter(Boolean);
      const byId = new Map(folders.map((f) => [f.id, f]));
      const hits = (t) => {
        const hay = norm([t.name, t.from?.name, t.to?.name, byId.get(t.folder)?.name].join(' '));
        return words.every((w) => hay.includes(w));
      };
      let any = false;
      for (const t of trips) {
        const row = cards.querySelector(`.trow[data-trip="${CSS.escape(t.id)}"]`);
        const ok = !words.length || hits(t);
        if (row) row.hidden = !ok;
        any ||= ok;
      }
      for (const f of folders) {
        const sec = cards.querySelector(`[data-folder="${CSS.escape(f.id)}"]`);
        const mine = trips.filter((t) => t.folder === f.id);
        const open = words.length ? true : !f.collapsed;
        sec.hidden = words.length > 0 && !mine.some(hits);
        sec.querySelector('.folder-body').hidden = !open;
        sec.querySelector('[data-folder-toggle]').setAttribute('aria-expanded', String(open));
      }
      applyOrder();
      nomatch.hidden = !words.length || any;
      nomatch.textContent = words.length && !any ? `None of your trips match “${q.value.trim()}”.` : '';
      loadShown();
    };

    const layout = () => {
      trips = listTrips();
      folders = listFolders();
      const ids = new Set(folders.map((f) => f.id));
      for (const t of trips) {
        const s = state.get(t.id);
        if (!s || JSON.stringify(s.trip) !== JSON.stringify(t)) state.set(t.id, { trip: t, journeys: cachedJourneys(keyOf(t)), stale: false, error: null });
      }
      q.parentElement.hidden = !trips.length;
      if (!trips.length && !folders.length) {
        cards.className = '';
        cards.innerHTML = `<div class="empty">
          <img src="icons/logo.svg" width="64" height="64" alt="" style="border-radius:16px">
          <h2>Save your first trip</h2>
          <p>Add the trips you take most, like home to work. Their next departures will show here.</p>
          <p class="sub">Or tap the mic and say “add trip Strathfield to Wynyard”.</p></div>`;
        return;
      }
      const row = (t) => `<a class="trow" data-trip="${esc(t.id)}"></a>`;
      const loose = trips.filter((t) => !ids.has(t.folder));
      cards.className = 'home-list';
      cards.innerHTML = (loose.length ? `<div class="trows">${loose.map(row).join('')}</div>` : '')
        + folders.map((f) => {
          const mine = trips.filter((t) => t.folder === f.id);
          return `<section class="folder" data-folder="${esc(f.id)}" style="--fc:${esc(f.color)}">${folderHead(f, mine.length)}
            <div class="folder-body trows">${mine.length ? mine.map(row).join('') : '<p class="sub folder-empty">No trips here yet. Tap the pencil to add some.</p>'}</div></section>`;
        }).join('');
      trips.forEach((t) => draw(t.id));
      cards.querySelectorAll('[data-folder-toggle]').forEach((b) => {
        b.onclick = () => {
          if (norm(q.value)) return;          // while searching, folders with matches stay open
          toggleFolder(b.dataset.folderToggle);
          folders = listFolders();
          filter();
        };
      });
      cards.querySelectorAll('[data-folder-edit]').forEach((b) => {
        b.onclick = () => openFolderEditor(folders.find((f) => f.id === b.dataset.folderEdit), refresh);
      });
      filter();
    };
    const refresh = () => { layout(); };

    q.addEventListener('input', filter);

    // sort: your order / leaving soonest / name, and a sheet to set your own order
    sortBtn.onclick = () => {
      const { panel, close } = openOverlay(`<h2>Sort trips</h2>
        <div class="sort-list" role="radiogroup" aria-label="Sort trips">${TRIP_SORTS.map((o) => `<button type="button" role="radio" data-sort="${o.id}" aria-checked="${o.id === sort}"><span>${esc(o.label)}</span><svg class="sort-tick" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg></button>`).join('')}</div>
        <p class="sub">Sorting applies inside each folder too.</p>
        <button type="button" class="btn block" id="reorder">Reorder trips and folders</button>`);
      panel.querySelectorAll('[data-sort]').forEach((b) => { b.onclick = () => { sort = b.dataset.sort; setTripSort(sort); markSort(); close(); applyOrder(); }; });
      panel.querySelector('#reorder').onclick = () => { close(); openReorder(); };
    };
    function openReorder() {
      sort = 'order'; setTripSort(sort); markSort();
      const arrows = (attr, id, name) => `<span class="leg-step"><button type="button" ${attr}="${esc(id)}" data-dir="-1" aria-label="Move ${esc(name)} up">▲</button><button type="button" ${attr}="${esc(id)}" data-dir="1" aria-label="Move ${esc(name)} down">▼</button></span>`;
      const tripLine = (t) => `<li class="rrow"><span class="rname">${esc(t.name)}</span>${arrows('data-rtrip', t.id, t.name)}</li>`;
      const { panel, close } = openOverlay('<h2>Reorder</h2><div id="rbody"></div><button type="button" class="btn primary block" id="rdone">Done</button>', { onClose: layout });
      const body = panel.querySelector('#rbody');
      const paint = () => {
        const all = listTrips();
        const fs = listFolders();
        const ids = new Set(fs.map((f) => f.id));
        const loose = all.filter((t) => !ids.has(t.folder));
        body.innerHTML = (loose.length ? `<ul class="rlist">${loose.map(tripLine).join('')}</ul>` : '')
          + fs.map((f) => `<div class="rfolder" style="--fc:${esc(f.color)}"><div class="rrow rhead"><span class="folder-ico">${f.icon ? esc(f.icon) : '📁'}</span><span class="rname">${esc(f.name)}</span>${arrows('data-rfolder', f.id, f.name)}</div>
            <ul class="rlist">${all.filter((t) => t.folder === f.id).map(tripLine).join('')}</ul></div>`).join('');
        body.querySelectorAll('[data-rtrip]').forEach((b) => { b.onclick = () => { moveTrip(b.dataset.rtrip, Number(b.dataset.dir)); paint(); }; });
        body.querySelectorAll('[data-rfolder]').forEach((b) => { b.onclick = () => { moveFolder(b.dataset.rfolder, Number(b.dataset.dir)); paint(); }; });
      };
      paint();
      panel.querySelector('#rdone').onclick = close;
    }
    el.querySelector('#newFolder').onclick = () => openFolderEditor(null, refresh);
    layout();

    const stopTrips = startPolling((a) => { alive = a; trips.forEach((t) => { if (state.get(t.id)) state.get(t.id).fresh = false; }); loadShown(); }, 30000);
    const stopAlerts = startPolling(async (a) => {
      const r = await api.get('/api/alerts');
      if (!a()) return;
      alerts = r.data?.alerts || [];
      trips.forEach((t) => draw(t.id));
      filter();
    }, 60000);
    const tick = setInterval(() => { if (!document.hidden) { trips.forEach((t) => draw(t.id)); filter(); } }, 15000);
    stops = [stopTrips, stopAlerts, () => clearInterval(tick)];
  },
  destroy() { stops.forEach((f) => f()); stops = []; },
});
