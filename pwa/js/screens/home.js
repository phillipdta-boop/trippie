// Home: one slim row per saved trip (next departure + countdown), with folders you can collapse, in
// one order you set (a folder can sit above, below or between trips). The search box only searches your saved trips (name, stations, folder). Reorder mode
// (from the sort menu) lets you drag trips and folders straight on this list; Done saves it.
import { api, registerScreen, startPolling, journeyCache } from '../core.js';
import { esc, h, openOverlay } from '../ui.js';
import { departAt, nextJourney } from '../format.js';
import { TRIP_SORTS, getTripSort, setTripSort, sortTrips } from '../tripsort.js';
import { tripModes } from '../modes.js';
import { listTrips, listFolders, toggleFolder, saveOrder, topLevel } from '../store.js';
import { startDrag } from '../dragsort.js';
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
    let reordering = false;
    const sortBtn = el.querySelector('#sortBtn');
    const markSort = () => sortBtn.setAttribute('aria-label', `Sort trips: ${TRIP_SORTS.find((x) => x.id === sort).label}`);
    markSort();
    const keyOf = (t) => tripKey(t.from.id, t.to.id, tripModes(t));

    const draw = (id) => {
      if (reordering) return;            // rows hold still while you drag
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
    // (trips outside folders swap among the places trips hold; folders stay where you put them)
    const applyOrder = () => {
      const by = reordering ? 'order' : sort;
      if (by === 'order') return;          // already drawn in your order
      for (const box of [cards, ...cards.querySelectorAll('.folder-body')]) {
        const rows = [...box.querySelectorAll(':scope > .trow')];
        const byId = new Map(rows.map((r) => [r.dataset.trip, r]));
        const sorted = sortTrips(trips.filter((t) => byId.has(t.id)), by, nextAt).map((t) => byId.get(t.id));
        const marks = rows.map((r) => { const m = document.createComment(''); r.before(m); return m; });
        marks.forEach((m, i) => { m.replaceWith(sorted[i]); });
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
      if (sort === 'soonest' && !reordering) applyOrder();
    };
    const loadShown = () => trips.filter(shown).filter((t) => !state.get(t.id).fresh).forEach((t) => { state.get(t.id).fresh = true; load(t); });

    const filter = () => {
      if (reordering) return;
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
      const folder = (f) => {
        const mine = trips.filter((t) => t.folder === f.id);
        return `<section class="folder" data-folder="${esc(f.id)}" style="--fc:${esc(f.color)}">${folderHead(f, mine.length)}
          <div class="folder-body trows">${mine.map(row).join('')}<p class="sub folder-empty">No trips here yet. Tap the pencil to add some.</p></div></section>`;
      };
      cards.className = 'home-list';
      cards.innerHTML = topLevel().map((x) => (x.type === 'trip' ? row(x.trip) : folder(x.folder))).join('');
      trips.forEach((t) => draw(t.id));
      cards.querySelectorAll('[data-folder-toggle]').forEach((b) => {
        b.onclick = () => {
          if (reordering || norm(q.value)) return;          // while searching, folders with matches stay open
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
    // while reordering, a tap on a trip doesn't open it
    cards.addEventListener('click', (e) => { if (reordering) e.preventDefault(); }, true);

    // sort: your order / leaving soonest / name, and a sheet to set your own order
    sortBtn.onclick = () => {
      const { panel, close } = openOverlay(`<h2>Sort trips</h2>
        <div class="sort-list" role="radiogroup" aria-label="Sort trips">${TRIP_SORTS.map((o) => `<button type="button" role="radio" data-sort="${o.id}" aria-checked="${o.id === sort}"><span>${esc(o.label)}</span><svg class="sort-tick" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg></button>`).join('')}</div>
        <p class="sub">Sorting applies inside each folder too.</p>
        <button type="button" class="btn block" id="reorder">Reorder by dragging</button>`);
      panel.querySelectorAll('[data-sort]').forEach((b) => { b.onclick = () => { sort = b.dataset.sort; setTripSort(sort); markSort(); close(); applyOrder(); }; });
      panel.querySelector('#reorder').onclick = () => { close(); openReorder(); };
    };
    /* ---- reorder: drag trips and folders right here, then Done ---- */
    const GRIP = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14"/></svg>';
    const handle = (what) => `<span class="drag-handle" role="img" aria-label="Drag to move ${esc(what)}">${GRIP}</span>`;
    const searchBox = q.parentElement;
    const homeBtns = el.querySelector('.home-btns');
    const scroller = () => el.closest('#view') || document.scrollingElement || document.body;
    const topItems = () => [...cards.querySelectorAll(':scope > .trow, :scope > .folder')];
    const recount = () => cards.querySelectorAll(':scope > .folder').forEach((sec) => {
      const n = sec.querySelectorAll('.folder-body > .trow').length;
      sec.querySelector('.folder-count').textContent = `${n} trip${n === 1 ? '' : 's'}`;
    });
    function openReorder() {
      q.value = '';
      layout();                    // everything drawn in the order you set, search cleared
      reordering = true;
      el.classList.add('reordering');
      searchBox.hidden = true;
      homeBtns.hidden = true;
      nomatch.hidden = true;
      cards.before(h(`<div class="reorder-bar"><p>Drag ${GRIP} to reorder</p>
        <button type="button" class="btn small" id="rcancel">Cancel</button><button type="button" class="btn small primary" id="rdone">Done</button></div>`));
      cards.querySelectorAll('.folder-empty').forEach((p) => { p.textContent = 'Drag trips here'; });
      cards.querySelectorAll(':scope > .folder').forEach((sec) => {
        sec.hidden = false;
        sec.querySelector('.folder-body').hidden = false;
        sec.querySelector('[data-folder-toggle]').setAttribute('aria-expanded', 'true');
        const head = sec.querySelector('.folder-head');
        head.insertAdjacentHTML('beforeend', handle(sec.querySelector('.folder-name').textContent));
        head.querySelector('.drag-handle').addEventListener('pointerdown', (e) => {
          cards.classList.add('folders-only');     // folders fold up while one moves, so they're easy to drop
          startDrag(e, { item: sec, lists: () => [cards], rows: topItems, scroller: scroller(), onEnd: () => cards.classList.remove('folders-only') });
        });
      });
      cards.querySelectorAll('.trow').forEach((row) => {
        row.hidden = false;
        row.insertAdjacentHTML('beforeend', handle(row.querySelector('.trow-name span')?.textContent || 'trip'));
        row.querySelector('.drag-handle').addEventListener('pointerdown', (e) => startDrag(e, {
          item: row,
          // inside a folder when over its trips; otherwise among the trips and folders on the list
          lists: () => [...cards.querySelectorAll('.folder-body'), cards],
          rows: (l) => (l === cards ? topItems() : [...l.querySelectorAll(':scope > .trow')]),
          scroller: scroller(),
          onEnd: recount,
        }));
      });
      el.querySelector('#rdone').onclick = () => {
        saveOrder({
          top: topItems().map((x) => (x.matches('.folder') ? 'f:' + x.dataset.folder : 't:' + x.dataset.trip)),
          loose: [...cards.querySelectorAll(':scope > .trow')].map((r) => r.dataset.trip),
          folders: [...cards.querySelectorAll(':scope > .folder')].map((sec) => ({ id: sec.dataset.folder, trips: [...sec.querySelectorAll('.folder-body > .trow')].map((r) => r.dataset.trip) })),
        });
        sort = 'order'; setTripSort(sort); markSort();
        stopReorder();
      };
      el.querySelector('#rcancel').onclick = stopReorder;
    }
    function stopReorder() {
      reordering = false;
      el.classList.remove('reordering');
      el.querySelector('.reorder-bar')?.remove();
      homeBtns.hidden = false;
      layout();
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
