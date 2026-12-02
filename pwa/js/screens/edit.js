// Add / edit a saved trip: pick stops by search, "Near me", the network map, or arrive prefilled from voice.
import { api, registerScreen, go } from '../core.js';
import { esc, h, debounce, toast } from '../ui.js';
import { listTrips, saveTrip, deleteTrip, moveTrip } from '../store.js';
import { openNetworkPicker } from '../network.js';

export const PREFILL_KEY = 'trippie.prefill';

/** Resolve a spoken/typed station name to a Trip Planner stop (first match, rail preferred). */
export async function resolveStop(name, preferRail = false) {
  const r = await api.get('/api/stops', { q: name });
  const list = r.data?.stops || [];
  return (preferRail && list.find((s) => s.modes.includes('train') || s.modes.includes('metro'))) || list[0] || null;
}

function stopField(label, key) {
  return `<label class="field"><span>${label}</span>
    <div class="stop-field"><input class="text" data-stop="${key}" placeholder="Station or stop" autocomplete="off" aria-label="${label}">
      <button type="button" class="icon-btn" data-near="${key}" aria-label="${label}: stops near me" title="Near me"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>
      <button type="button" class="icon-btn" data-map="${key}" aria-label="${label}: pick on train map" title="Pick on map"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg></button></div>
    <ul class="results" data-results="${key}"></ul></label>`;
}

registerScreen('edit', {
  tab: 'home',
  async render(el, { id }) {
    const existing = id ? listTrips().find((t) => t.id === id) : null;
    const picked = { from: existing?.from || null, to: existing?.to || null };
    let nameTouched = !!existing;
    el.append(h(`<div>
      <button class="back" onclick="history.back()">‹ Back</button>
      <h1 class="title">${existing ? 'Edit trip' : 'Add a trip'}</h1>
      <p class="sub">Search for a station or stop, use your location, or pick a station on the train map.</p>
      ${stopField('From', 'from')}
      ${stopField('To', 'to')}
      <label class="field"><span>Name</span><input class="text" id="name" placeholder="e.g. Home to work" maxlength="40"></label>
      <button class="btn primary block" id="save">${existing ? 'Save changes' : 'Save trip'}</button>
      ${existing ? `<div class="row-btns"><button class="btn small" id="up">Move up</button><button class="btn small" id="down">Move down</button><button class="btn small danger" id="del">Delete</button></div>` : ''}
    </div>`));
    const nameEl = el.querySelector('#name');
    nameEl.value = existing?.name || '';
    nameEl.oninput = () => { nameTouched = true; };
    const short = (s) => s.name.replace(/ Station$/, '');
    const autoName = () => { if (!nameTouched && picked.from && picked.to) nameEl.value = `${short(picked.from)} → ${short(picked.to)}`; };

    const setStop = (key, stop) => {
      picked[key] = stop;
      el.querySelector(`[data-stop="${key}"]`).value = stop ? stop.name : '';
      el.querySelector(`[data-results="${key}"]`).replaceChildren();
      autoName();
    };
    const showResults = (key, list, emptyText) => {
      const ul = el.querySelector(`[data-results="${key}"]`);
      ul.replaceChildren(...list.map((s) => {
        const li = h(`<li><button type="button"><span>${esc(s.name)}</span><span class="muted">${esc(s.modes.filter((m) => m !== 'other').join(', '))}</span></button></li>`);
        li.querySelector('button').onclick = () => setStop(key, s);
        return li;
      }));
      if (!list.length && emptyText) ul.append(h(`<li class="sub" style="padding:8px 2px">${esc(emptyText)}</li>`));
    };

    for (const key of ['from', 'to']) {
      const input = el.querySelector(`[data-stop="${key}"]`);
      if (picked[key]) input.value = picked[key].name;
      input.addEventListener('input', debounce(async () => {
        picked[key] = null;
        const q = input.value.trim();
        if (q.length < 2) { showResults(key, []); return; }
        const r = await api.get('/api/stops', { q });
        if (input.value.trim() === q) showResults(key, r.data?.stops || [], r.error && !r.data ? `Can’t search right now (${r.error}).` : 'No stops found.');
      }, 250));
      el.querySelector(`[data-near="${key}"]`).onclick = () => {
        if (!navigator.geolocation) { toast('Location isn’t available on this device'); return; }
        toast('Finding stops near you…');
        navigator.geolocation.getCurrentPosition(async (pos) => {
          const r = await api.get('/api/stops/near', { lat: pos.coords.latitude.toFixed(5), lon: pos.coords.longitude.toFixed(5) });
          showResults(key, r.data?.stops || [], 'No stops found nearby.');
        }, () => toast('Location is off for Trippie. You can turn it on in Settings › Safari › Location.'), { enableHighAccuracy: true, timeout: 10000 });
      };
      el.querySelector(`[data-map="${key}"]`).onclick = () => openNetworkPicker({
        roles: [key],
        onPick: async (station) => {
          const stop = await resolveStop(station.name, true);
          if (stop) setStop(key, stop); else toast(`Couldn’t find ${station.name}`);
        },
      });
    }

    // Prefilled by voice ("add trip Strathfield to Wynyard")
    const pre = JSON.parse(sessionStorage.getItem(PREFILL_KEY) || 'null');
    if (pre && !existing) {
      sessionStorage.removeItem(PREFILL_KEY);
      if (pre.name) { nameEl.value = pre.name.charAt(0).toUpperCase() + pre.name.slice(1); nameTouched = true; }
      const [a, b] = await Promise.all([resolveStop(pre.from), resolveStop(pre.to)]);
      if (a) setStop('from', a); else el.querySelector('[data-stop="from"]').value = pre.from;
      if (b) setStop('to', b); else el.querySelector('[data-stop="to"]').value = pre.to;
      toast(a && b ? 'Check the stops, then tap Save' : 'Pick the stops I couldn’t find');
    }

    el.querySelector('#save').onclick = () => {
      if (!picked.from || !picked.to) { toast('Choose both stops from the list'); return; }
      if (picked.from.id === picked.to.id) { toast('Start and end need to be different stops'); return; }
      autoName();
      saveTrip({ id: existing?.id, name: nameEl.value.trim() || `${short(picked.from)} → ${short(picked.to)}`, from: picked.from, to: picked.to });
      toast(existing ? 'Trip saved' : 'Trip added');
      go('#/');
    };
    if (existing) {
      el.querySelector('#del').onclick = () => { if (confirm(`Delete “${existing.name}”?`)) { deleteTrip(existing.id); toast('Trip deleted'); go('#/'); } };
      el.querySelector('#up').onclick = () => { moveTrip(existing.id, -1); toast('Moved up'); };
      el.querySelector('#down').onclick = () => { moveTrip(existing.id, 1); toast('Moved down'); };
    }
  },
});
