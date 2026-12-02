// Live tracking of one leg: real map, the route line, the vehicle, and you — snapped to the line.
import { api, registerScreen, startPolling, journeyCache, go } from '../core.js';
import { esc, toast } from '../ui.js';
import { clock, countdown, formatDelay, linePill } from '../format.js';
import { snapToLine } from '../geo.js';
import { createMap, vehicleIcon, meIcon } from '../map.js';
import { pill } from '../components.js';
import { arrivalEstimate, sameStop } from '../eta.js';
import { modeNoun } from '../modes.js';

const SNAP_ME_M = 150;      // pin your dot to the line when you're this close (GPS drifts in tunnels)
const SNAP_VEHICLE_M = 300;
const AT_STOP_M = 150;
let cleanup = [];

registerScreen('track', {
  full: true,
  render(el, { id, leg: legIdx }) {
    const cached = journeyCache.get(id);
    const leg = cached?.journey.legs[Number(legIdx)];
    if (!leg) { go('#/'); return; }
    const L = window.L;
    const color = linePill(leg.line, leg.mode).color;
    const noun = modeNoun(leg.mode);
    el.innerHTML = `
      <div class="map" id="tmap" data-style-pos="topright"></div>
      <div class="map-top" style="top:calc(var(--safe-top) + 10px);justify-content:flex-start;gap:8px">
        <button class="chip-btn" id="back">‹ Journey</button>
        <button class="chip-btn" id="route" hidden>Show route</button>
        <button class="chip-btn" id="follow" aria-pressed="false">◎ Follow me</button>
      </div>
      <div class="sheet">
        <div class="sub" style="font-size:14px">Arrives ${esc(leg.to.name)}</div>
        <div class="eta" id="eta">–</div>
        <div id="status" style="font-size:15px;margin-top:6px">${pill(leg.line, leg.mode)} Looking for the ${noun}…</div>
        <div class="sub" id="upd" style="margin-top:8px"></div>
      </div>`;
    el.querySelector('#back').onclick = () => go('#/journey/' + encodeURIComponent(id));

    const path = leg.path.length ? leg.path : [leg.from, ...leg.stops, leg.to].filter((s) => s.lat != null).map((s) => [s.lat, s.lon]);
    const stops = (leg.stops.length ? leg.stops : [leg.from, leg.to]).filter((s) => s.lat != null);
    const map = createMap(el.querySelector('#tmap'), { center: path[0] || undefined, zoom: 14 });
    const showRoute = () => { if (path.length > 1) map.fitBounds(path, { padding: [30, 30], paddingTopLeft: [30, 70], paddingBottomRight: [30, 200] }); };
    if (path.length > 1) {
      L.polyline(path, { color: '#000', weight: 9, opacity: 0.18 }).addTo(map);
      L.polyline(path, { color, weight: 5, opacity: 0.95 }).addTo(map);
      showRoute();
    }
    for (const s of stops) {
      L.circleMarker([s.lat, s.lon], { radius: sameStop(s.id, leg.to.id) || sameStop(s.id, leg.from.id) ? 7 : 5, color, weight: 3, fillColor: '#fff', fillOpacity: 1 })
        .addTo(map).bindTooltip(esc(s.name));
    }
    const stopFrac = stops.map((s) => ({ s, snap: path.length > 1 ? snapToLine([s.lat, s.lon], path) : null }));

    // The map shows the whole route. It only follows you after you tap "Follow me"; dragging stops it.
    let follow = false;
    const followBtn = el.querySelector('#follow');
    const routeBtn = el.querySelector('#route');
    const setFollow = (on) => {
      follow = on;
      followBtn.setAttribute('aria-pressed', String(on));
      followBtn.classList.toggle('on', on);
      followBtn.textContent = on ? '◉ Following' : '◎ Follow me';
      routeBtn.hidden = !on && !moved;
    };
    let moved = false;
    map.on('dragstart', () => { moved = true; setFollow(false); });
    followBtn.onclick = () => {
      if (follow) { setFollow(false); return; }
      if (!mePos) toast(navigator.geolocation ? 'Finding you…' : 'Location isn’t available on this device');
      setFollow(true);
      recenter();
    };
    routeBtn.onclick = () => { moved = false; setFollow(false); routeBtn.hidden = true; showRoute(); };
    let mePos = null;
    const recenter = () => { if (follow && mePos) map.panTo(mePos, { animate: true }); };

    /* ---- vehicle ---- */
    let vehMarker = null;
    const describe = (frac) => {
      const near = stopFrac.find((x) => x.snap && Math.abs(x.snap.fraction - frac) * totalLen() < AT_STOP_M);
      if (near) return `At ${esc(near.s.name)}`;
      const prev = [...stopFrac].reverse().find((x) => x.snap && x.snap.fraction < frac);
      const next = stopFrac.find((x) => x.snap && x.snap.fraction > frac);
      if (prev && next) return `Between ${esc(prev.s.name)} and ${esc(next.s.name)}`;
      return next ? `Approaching ${esc(next.s.name)}` : '';
    };
    let lenCache = null;
    const totalLen = () => {
      if (lenCache != null) return lenCache;
      let m = 0;
      for (let i = 1; i < path.length; i++) m += map.distance(path[i - 1], path[i]);
      return (lenCache = m);
    };

    const poll = async (alive) => {
      const r = await api.get('/api/vehicle', { mode: leg.mode, tripId: leg.realtimeTripId });
      if (!alive()) return;
      const v = r.data?.vehicle;
      const { time: arrive, delayMin } = arrivalEstimate(r.data?.stopTimes, leg);
      const c = countdown(arrive);
      el.querySelector('#eta').innerHTML = `<span class="num">${clock(arrive)}</span><small>${c.value === 'Now' ? 'now' : c.value === 'Gone' ? 'arrived' : `in ${c.value} ${c.unit}`}</small>`;
      const d = formatDelay(delayMin);
      if (!v) {
        el.querySelector('#status').innerHTML = `${pill(leg.line, leg.mode)} Waiting for live position · <span class="${d.tone}">${d.text}</span>`;
        el.querySelector('#upd').textContent = r.error ? `Can’t reach live data (${r.error})` : `Scheduled to leave ${leg.from.name} at ${clock(leg.from.estimated || leg.from.planned)}`;
        return;
      }
      let pos = [v.lat, v.lon];
      const snap = path.length > 1 ? snapToLine(pos, path) : null;
      if (snap && snap.distanceM < SNAP_VEHICLE_M) pos = snap.point;
      if (!vehMarker) vehMarker = L.marker(pos, { icon: vehicleIcon(v.bearing), zIndexOffset: 500 }).addTo(map);
      else { vehMarker.setLatLng(pos); vehMarker.setIcon(vehicleIcon(v.bearing)); }
      // Off the drawn line: before your stop it's still on its way to you; otherwise just say it's running.
      const onLine = snap && snap.distanceM < SNAP_VEHICLE_M;
      const where = onLine ? describe(snap.fraction)
        : snap && snap.fraction === 0 ? `On the way to ${esc(leg.from.name)}` : '';
      el.querySelector('#status').innerHTML = `${pill(leg.line, leg.mode)} ${where}${where ? ' · ' : ''}<span class="${d.tone}">${d.text}</span>`;
      const age = Math.max(0, Math.round(Date.now() / 1000 - (v.timestamp || 0)));
      el.querySelector('#upd').textContent = `Updated ${age < 60 ? age + ' s' : Math.round(age / 60) + ' min'} ago${r.stale ? ' (offline)' : ''}`;
    };
    cleanup.push(startPolling(poll, 12000));

    /* ---- you ---- */
    if (navigator.geolocation) {
      let meMarker = null;
      let accCircle = null;
      const watch = navigator.geolocation.watchPosition((p) => {
        let pos = [p.coords.latitude, p.coords.longitude];
        const snap = path.length > 1 ? snapToLine(pos, path) : null;
        const onLine = snap && snap.distanceM < SNAP_ME_M;
        if (onLine) pos = snap.point;
        mePos = pos;
        if (!meMarker) meMarker = L.marker(pos, { icon: meIcon(), zIndexOffset: 1000, title: 'You' }).addTo(map);
        else meMarker.setLatLng(pos);
        if (!onLine) {
          if (!accCircle) accCircle = L.circle(pos, { radius: p.coords.accuracy, color: '#4C8DFF', weight: 1, fillOpacity: 0.12 }).addTo(map);
          else accCircle.setLatLng(pos).setRadius(p.coords.accuracy);
        } else if (accCircle) { accCircle.remove(); accCircle = null; }
        recenter();
      }, () => {
        el.querySelector('#upd').textContent += ' · Location is off, so your position isn’t shown';
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      cleanup.push(() => navigator.geolocation.clearWatch(watch));
    }
    cleanup.push(() => map.remove());
  },
  destroy() { cleanup.forEach((f) => { try { f(); } catch { /* already gone */ } }); cleanup = []; },
});
