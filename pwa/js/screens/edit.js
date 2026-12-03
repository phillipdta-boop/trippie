// Add / edit a saved trip. New trips start by choosing what you're catching (Train & Metro, Bus,
// Light rail); the stop search, "Near me" and voice then only offer stops of that kind.
import { backLink } from '../components.js';
import { api, registerScreen, go } from '../core.js';
import { esc, h, debounce, toast } from '../ui.js';
import { listTrips, saveTrip, deleteTrip, moveTrip, listFolders } from '../store.js';
import { openNetworkPicker } from '../network.js';
import { KINDS, kindById, kindOfTrip, modeLabel } from '../modes.js';
import { linePill } from '../format.js';
import { ICON_SWAP } from '../icons.js';

export const PREFILL_KEY = 'trippie.prefill';

/** Resolve a spoken/typed stop name to a Trip Planner stop (first match), of the given kind if any, or null. */
export async function resolveStop(name, kind) {
  const r = await api.get('/api/stops', { q: name, modes: kind ? kindById(kind)?.modes.join(',') : undefined });
  return r.data?.stops?.[0] || null;
}

const KIND_ICONS = {
  rail: '<path d="M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2Z"/><path d="M5 10h14M9 14h.01M15 14h.01M8 21l2-4M16 21l-2-4"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 15h.01M16 15h.01M7 18v2M17 18v2"/>',
  lightrail: '<path d="M8 6h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z"/><path d="M12 6V3M9 3h6M5 12h14M8 21l2-3M16 21l-2-3"/>',
};
const kindColor = (id) => linePill('', id === 'rail' ? 'train' : id).color;
const kindIcon = (id, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${KIND_ICONS[id]}</svg>`;

function stopField(label, key) {
  return `<label class="field"><span>${label}</span>
    <div class="stop-field"><input class="text" data-stop="${key}" autocomplete="off" aria-label="${label}">
      <button type="button" class="icon-btn" data-near="${key}" aria-label="${label}: stops near me" title="Near me"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>
      <button type="button" class="icon-btn" data-map="${key}" aria-label="${label}: pick on train map" title="Pick on map"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg></button></div>
    <ul class="results" data-results="${key}"></ul></label>`;
}

const PLACEHOLDER = { rail: 'Station', bus: 'Bus stop or street', lightrail: 'Light rail stop' };
const HINT = {
  rail: 'Search for a station, use your location, or pick it on the train map.',
  bus: 'Search for a bus stop or street, or use your location.',
  lightrail: 'Search for a light rail stop, or use your location.',
};

registerScreen('edit', {
  tab: 'home',
  async render(el, { id }) {
    const existing = id ? listTrips().find((t) => t.id === id) : null;
    const pre = existing ? null : JSON.parse(sessionStorage.getItem(PREFILL_KEY) || 'null');
    if (pre) sessionStorage.removeItem(PREFILL_KEY);

    // Step 1 (new trips only): what are you catching?
    if (!existing && !pre) { chooseKind(); return; }
    form(existing ? kindOfTrip(existing) : 'rail');

    function chooseKind() {
      el.append(h(`<div>
        ${backLink('Back')}
        <h1 class="title">Add a trip</h1>
        <p class="sub">What are you catching?</p>
        <div class="kind-pick">${KINDS.map((k) => `<button type="button" class="kind-card" data-kind="${k.id}" style="--kc:${kindColor(k.id)}">
          <span class="kind-ico">${kindIcon(k.id, 26)}</span><span>${esc(k.label)}</span></button>`).join('')}</div>
      </div>`));
      el.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { el.replaceChildren(); form(b.dataset.kind); }; });
    }

    // Step 2: the stops
    async function form(startKind) {
      let kind = startKind;
      const picked = { from: existing?.from || null, to: existing?.to || null };
      let nameTouched = !!existing;
      el.append(h(`<div>
        ${existing || pre ? backLink('Back') : backLink('Back').replace('onclick="history.back()"', 'id="toKinds"')}
        <h1 class="title">${existing ? 'Edit trip' : 'Add a trip'}</h1>
        <div class="seg" role="radiogroup" aria-label="Trip type">${KINDS.map((k) => `<button type="button" role="radio" data-seg="${k.id}" style="--kc:${kindColor(k.id)}">${kindIcon(k.id, 16)}<span>${esc(k.label)}</span></button>`).join('')}</div>
        <p class="sub" id="hint"></p>
        ${stopField('From', 'from')}
        <div class="swap-row"><button type="button" class="icon-btn" id="swapStops" aria-label="Swap From and To" title="Swap From and To">${ICON_SWAP}</button></div>
        ${stopField('To', 'to')}
        <label class="field"><span>Name</span><input class="text" id="name" placeholder="e.g. Home to work" maxlength="40"></label>
        ${listFolders().length ? `<label class="field"><span>Folder</span><select class="text" id="folder"><option value="">No folder</option>${listFolders().map((f) => `<option value="${esc(f.id)}">${esc((f.icon ? f.icon + ' ' : '') + f.name)}</option>`).join('')}</select></label>` : ''}
        <button class="btn primary block" id="save">${existing ? 'Save changes' : 'Save trip'}</button>
        ${existing ? `<div class="row-btns"><button class="btn small" id="up">Move up</button><button class="btn small" id="down">Move down</button><button class="btn small danger" id="del">Delete</button></div>` : ''}
      </div>`));
      const toKinds = el.querySelector('#toKinds');
      if (toKinds) toKinds.onclick = () => { el.replaceChildren(); chooseKind(); };   // back to "What are you catching?"

      const nameEl = el.querySelector('#name');
      const folderEl = el.querySelector('#folder');
      if (folderEl) folderEl.value = listFolders().some((f) => f.id === existing?.folder) ? existing.folder : '';
      nameEl.value = existing?.name || '';
      nameEl.oninput = () => { nameTouched = true; };
      const short = (s) => s.name.replace(/ (Station|Light Rail)$/, '').replace(/, [^,]+$/, '');
      const autoName = () => { if (!nameTouched && picked.from && picked.to) nameEl.value = `${short(picked.from)} → ${short(picked.to)}`; };
      // Swap From and To. A name made from the stops (e.g. "Strathfield → Wynyard") follows; one you typed stays.
      el.querySelector('#swapStops').onclick = () => {
        const wasAuto = picked.from && picked.to && nameEl.value.trim() === `${short(picked.from)} → ${short(picked.to)}`;
        const inputs = ['from', 'to'].map((k) => el.querySelector(`[data-stop="${k}"]`));
        const typed = inputs.map((i) => i.value);
        [picked.from, picked.to] = [picked.to, picked.from];
        inputs[0].value = typed[1]; inputs[1].value = typed[0];
        ['from', 'to'].forEach((k) => el.querySelector(`[data-results="${k}"]`).replaceChildren());
        if (wasAuto) nameTouched = false;
        autoName();
      };
      const fits = (stop) => !!stop && (stop.modes || []).some((m) => kindById(kind).modes.includes(m));

      const setStop = (key, stop) => {
        picked[key] = stop;
        el.querySelector(`[data-stop="${key}"]`).value = stop ? stop.name : '';
        el.querySelector(`[data-results="${key}"]`).replaceChildren();
        autoName();
      };
      const showResults = (key, list, emptyText) => {
        const ul = el.querySelector(`[data-results="${key}"]`);
        ul.replaceChildren(...list.map((s) => {
          const li = h(`<li><button type="button"><span>${esc(s.name)}</span><span class="muted">${esc(modeLabel(s.modes))}</span></button></li>`);
          li.querySelector('button').onclick = () => setStop(key, s);
          return li;
        }));
        if (!list.length && emptyText) ul.append(h(`<li class="sub" style="padding:8px 2px">${esc(emptyText)}</li>`));
      };
      const kindWord = () => kindById(kind).label.toLowerCase();

      const setKind = (k) => {
        kind = k;
        el.querySelectorAll('[data-seg]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.seg === k)));
        el.querySelector('#hint').textContent = HINT[k];
        for (const key of ['from', 'to']) {
          el.querySelector(`[data-stop="${key}"]`).placeholder = PLACEHOLDER[k];
          el.querySelector(`[data-map="${key}"]`).hidden = k !== 'rail';   // the network map only has trains and Metro
          if (picked[key] && !fits(picked[key])) setStop(key, null);        // a stop of the old kind no longer fits
          el.querySelector(`[data-results="${key}"]`).replaceChildren();
        }
      };
      el.querySelectorAll('[data-seg]').forEach((b) => { b.onclick = () => setKind(b.dataset.seg); });
      setKind(kind);

      for (const key of ['from', 'to']) {
        const input = el.querySelector(`[data-stop="${key}"]`);
        if (picked[key]) input.value = picked[key].name;
        input.addEventListener('input', debounce(async () => {
          picked[key] = null;
          const q = input.value.trim();
          if (q.length < 2) { showResults(key, []); return; }
          const r = await api.get('/api/stops', { q, modes: kindById(kind).modes.join(',') });
          if (input.value.trim() === q) showResults(key, r.data?.stops || [], r.error && !r.data ? `Can’t search right now (${r.error}).` : `No ${kindWord()} stops match “${q}”.`);
        }, 250));
        el.querySelector(`[data-near="${key}"]`).onclick = () => {
          if (!navigator.geolocation) { toast('Location isn’t available on this device'); return; }
          toast('Finding stops near you…');
          navigator.geolocation.getCurrentPosition(async (pos) => {
            const r = await api.get('/api/stops/near', { lat: pos.coords.latitude.toFixed(5), lon: pos.coords.longitude.toFixed(5), modes: kindById(kind).modes.join(',') });
            showResults(key, r.data?.stops || [], `No ${kindWord()} stops within 800 m.`);
          }, () => toast('Location is off for Trippie. You can turn it on in Settings › Safari › Location.'), { enableHighAccuracy: true, timeout: 10000 });
        };
        el.querySelector(`[data-map="${key}"]`).onclick = () => openNetworkPicker({
          roles: [key],
          onPick: async (station) => {
            const stop = await resolveStop(station.name, 'rail');
            if (stop) setStop(key, stop); else toast(`Couldn’t find ${station.name}`);
          },
        });
      }

      // Prefilled by voice ("add trip Strathfield to Wynyard"): try each kind in turn, rail first
      if (pre) {
        if (pre.name) { nameEl.value = pre.name.charAt(0).toUpperCase() + pre.name.slice(1); nameTouched = true; }
        let a = null, b = null;
        // the kind picked on the voice sheet first; then the others, rail first
        const order = kindById(pre.tripKind) ? [kindById(pre.tripKind), ...KINDS.filter((k) => k.id !== pre.tripKind)] : KINDS;
        if (kindById(pre.tripKind)) setKind(pre.tripKind);
        for (const k of order) {
          [a, b] = await Promise.all([resolveStop(pre.from, k.id), resolveStop(pre.to, k.id)]);
          if (a && b) { setKind(k.id); break; }
        }
        if (a) setStop('from', a); else el.querySelector('[data-stop="from"]').value = pre.from;
        if (b) setStop('to', b); else el.querySelector('[data-stop="to"]').value = pre.to;
        toast(a && b ? 'Check the stops, then tap Save' : 'Pick the stops I couldn’t find');
      }

      el.querySelector('#save').onclick = () => {
        if (!picked.from || !picked.to) { toast('Choose both stops from the list'); return; }
        if (picked.from.id === picked.to.id) { toast('Start and end need to be different stops'); return; }
        autoName();
        saveTrip({ ...(existing || {}), folder: folderEl?.value || undefined, id: existing?.id, kind, name: nameEl.value.trim() || `${short(picked.from)} → ${short(picked.to)}`, from: picked.from, to: picked.to });
        toast(existing ? 'Trip saved' : 'Trip added');
        go('#/');
      };
      if (existing) {
        el.querySelector('#del').onclick = () => { if (confirm(`Delete “${existing.name}”?`)) { deleteTrip(existing.id); toast('Trip deleted'); go('#/'); } };
        el.querySelector('#up').onclick = () => { moveTrip(existing.id, -1); toast('Moved up'); };
        el.querySelector('#down').onclick = () => { moveTrip(existing.id, 1); toast('Moved down'); };
      }
    }
  },
});
