// Live tracking of a whole journey: real map with every leg, the vehicle you're on (or waiting for), and you —
// snapped to the line. It moves on to the next ride by itself once the current one has arrived.
import { api, registerScreen, startPolling, journeyCache, go } from '../core.js';
import { esc, toast } from '../ui.js';
import { clock, countdown, formatDelay, linePill } from '../format.js';
import { snapToLine } from '../geo.js';
import { createMap, vehicleIcon, meIcon } from '../map.js';
import { pill, backLink, actionButtons } from '../components.js';
import { ICON_LOCATE, ICON_ROUTE } from '../icons.js';
import { getButtonStyle } from '../prefs.js';
import { arrivalEstimate, sameStop } from '../eta.js';
import { modeNoun } from '../modes.js';
import { activeLeg, rideAfter } from '../tracking.js';

const SNAP_ME_M = 150;      // pin your dot to the line when you're this close (GPS drifts in tunnels)
const SNAP_VEHICLE_M = 300;
const AT_STOP_M = 150;
const TRACKABLE = new Set(['train', 'metro', 'bus', 'lightrail']);
let cleanup = [];

const legPath = (leg) => (leg.path.length > 1 ? leg.path
  : [leg.from, ...leg.stops, leg.to].filter((s) => s.lat != null).map((s) => [s.lat, s.lon]));

registerScreen('track', {
  full: true,
  render(el, { id }) {
    const cached = journeyCache.get(id);
    const journey = cached?.journey;
    if (!journey || activeLeg(journey) < 0) { go('#/'); return; }
    const L = window.L;
    const rides = journey.legs.map((l, i) => (l.mode !== 'walk' ? i : -1)).filter((i) => i >= 0);
    const finalStop = journey.arrive;
    const style = getButtonStyle();
    const acts = actionButtons([
      { id: 'route', label: 'Show whole route', icon: ICON_ROUTE, hidden: true },
      { id: 'follow', label: 'Follow me', icon: ICON_LOCATE },
    ], style);
    el.innerHTML = `
      <div class="map" id="tmap" data-style-pos="topright"></div>
      <div class="map-top screen-top" style="top:calc(var(--safe-top) + 10px)">${backLink('Journey', '#/journey/' + encodeURIComponent(id))}${acts.top}</div>
      <div class="sheet">
        <div class="sub" style="font-size:14px">Arrives ${esc(finalStop.name)}</div>
        <div class="eta" id="eta">–</div>
        <div id="status" style="font-size:15px;margin-top:6px"></div>
        <div id="next" class="track-next" hidden></div>
        <div class="sub" id="upd" style="margin-top:8px"></div>
        ${acts.bottom}
      </div>`;

    /* ---- the map: every leg; the ride you're on stands out ---- */
    const map = createMap(el.querySelector('#tmap'), { center: legPath(journey.legs[rides[0]])[0] || undefined, zoom: 13 });
    const geo = new Map(); // ride index → { path, stops, stopFrac, lines, len }
    const all = [];
    journey.legs.forEach((leg, i) => {
      const path = legPath(leg);
      all.push(...path);
      if (path.length < 2) return;
      if (leg.mode === 'walk') {
        L.polyline(path, { color: '#9AA7B8', weight: 4, opacity: 0.8, dashArray: '2 8', lineCap: 'round' }).addTo(map);
        return;
      }
      const color = linePill(leg.line, leg.mode).color;
      const shadow = L.polyline(path, { color: '#000', weight: 9, opacity: 0.18 }).addTo(map);
      const line = L.polyline(path, { color, weight: 5, opacity: 0.95 }).addTo(map);
      const stops = (leg.stops.length ? leg.stops : [leg.from, leg.to]).filter((s) => s.lat != null);
      for (const s of stops) {
        const end = sameStop(s.id, leg.to.id) || sameStop(s.id, leg.from.id);
        L.circleMarker([s.lat, s.lon], { radius: end ? 7 : 4, color, weight: 3, fillColor: '#fff', fillOpacity: 1 }).addTo(map).bindTooltip(esc(s.name));
      }
      let len = 0;
      for (let k = 1; k < path.length; k++) len += map.distance(path[k - 1], path[k]);
      geo.set(i, { path, stopFrac: stops.map((s) => ({ s, snap: snapToLine([s.lat, s.lon], path) })), lines: [shadow, line], len });
    });
    const showRoute = () => { if (all.length > 1) map.fitBounds(all, { padding: [30, 30], paddingTopLeft: [30, 70], paddingBottomRight: [30, 230] }); };
    showRoute();

    // The map shows the whole journey. It only follows you after you tap "Follow me"; dragging stops it.
    let follow = false;
    let moved = false;
    let mePos = null;
    const followBtn = el.querySelector('#follow');
    const routeBtn = el.querySelector('#route');
    const setFollow = (on) => {
      follow = on;
      followBtn.setAttribute('aria-pressed', String(on));
      followBtn.classList.toggle('on', on);
      const words = on ? 'Following you' : 'Follow me';
      if (style === 'large') followBtn.querySelector('span').textContent = words;
      else { followBtn.setAttribute('aria-label', words); followBtn.title = words; }
      routeBtn.hidden = !on && !moved;
    };
    setFollow(false);
    const recenter = () => { if (follow && mePos) map.panTo(mePos, { animate: true }); };
    map.on('dragstart', () => { moved = true; setFollow(false); });
    followBtn.onclick = () => {
      if (follow) { setFollow(false); return; }
      if (!mePos) toast(navigator.geolocation ? 'Finding you…' : 'Location isn’t available on this device');
      setFollow(true);
      recenter();
    };
    routeBtn.onclick = () => { moved = false; setFollow(false); routeBtn.hidden = true; showRoute(); };

    /* ---- which ride you're on ---- */
    let cur = -1;
    let vehMarker = null;
    const setActive = (i) => {
      if (i === cur) return;
      cur = i;
      vehMarker?.remove();
      vehMarker = null;
      for (const [k, g] of geo) {
        const on = k === cur;
        g.lines[0].setStyle({ opacity: on ? 0.18 : 0.08 });
        g.lines[1].setStyle({ weight: on ? 6 : 4, opacity: on ? 0.95 : 0.45 });
        if (on) g.lines[1].bringToFront();
      }
    };
    const describe = (g, frac) => {
      const near = g.stopFrac.find((x) => Math.abs(x.snap.fraction - frac) * g.len < AT_STOP_M);
      if (near) return `At ${esc(near.s.name)}`;
      const prev = [...g.stopFrac].reverse().find((x) => x.snap.fraction < frac);
      const next = g.stopFrac.find((x) => x.snap.fraction > frac);
      if (prev && next) return `Between ${esc(prev.s.name)} and ${esc(next.s.name)}`;
      return next ? `Approaching ${esc(next.s.name)}` : '';
    };
    const nextStep = (i) => {
      const k = rideAfter(journey, i);
      if (k == null) return '';
      const n = journey.legs[k];
      const where = n.from.platform ? `, ${n.mode === 'bus' ? 'Stand' : 'Platform'} ${esc(n.from.platform)}` : '';
      return `Change at <b>${esc(journey.legs[i].to.name)}</b> for ${pill(n.line, n.mode)} at <span><span class="num">${clock(n.from.estimated || n.from.planned)}</span>${where}</span>`;
    };

    const poll = async (alive) => {
      setActive(activeLeg(journey));
      const leg = journey.legs[cur];
      const g = geo.get(cur);
      const isLast = cur === rides[rides.length - 1];
      const part = rides.length > 1 ? `<span class="sub">${rides.indexOf(cur) + 1} of ${rides.length}</span> ` : '';
      const nextEl = el.querySelector('#next');
      nextEl.innerHTML = nextStep(cur);
      nextEl.hidden = !nextEl.innerHTML;

      const live = TRACKABLE.has(leg.mode) && leg.realtimeTripId;
      const r = live ? await api.get('/api/vehicle', { mode: leg.mode, tripId: leg.realtimeTripId }) : { data: null };
      if (!alive()) return;
      const v = r.data?.vehicle;
      const legEta = arrivalEstimate(r.data?.stopTimes, leg);
      // the big time is when you reach your final stop: live for the last ride, the planner's estimate otherwise
      const arrive = isLast ? legEta.time : (finalStop.estimated || finalStop.planned);
      const c = countdown(arrive);
      el.querySelector('#eta').innerHTML = `<span class="num">${clock(arrive)}</span><small>${c.value === 'Now' ? 'now' : c.value === 'Gone' ? 'arrived' : `in ${c.value} ${c.unit}`}</small>`;
      const d = formatDelay(legEta.delayMin);
      const status = el.querySelector('#status');
      const upd = el.querySelector('#upd');
      if (!v) {
        status.innerHTML = `${part}${pill(leg.line, leg.mode)} ${live ? 'Waiting for live position' : 'No live position for this service'} · <span class="${d.tone}">${d.text}</span>`;
        upd.textContent = r.error ? `Can’t reach live data (${r.error})` : `Leaves ${leg.from.name} at ${clock(leg.from.estimated || leg.from.planned)}`;
        return;
      }
      let pos = [v.lat, v.lon];
      const snap = g ? snapToLine(pos, g.path) : null;
      const onLine = snap && snap.distanceM < SNAP_VEHICLE_M;
      if (onLine) pos = snap.point;
      if (!vehMarker) vehMarker = L.marker(pos, { icon: vehicleIcon(v.bearing), zIndexOffset: 500, title: `Your ${modeNoun(leg.mode)}` }).addTo(map);
      else { vehMarker.setLatLng(pos); vehMarker.setIcon(vehicleIcon(v.bearing)); }
      // off the drawn line before your stop: it's still on its way to you
      const where = onLine ? describe(g, snap.fraction) : snap && snap.fraction === 0 ? `On the way to ${esc(leg.from.name)}` : '';
      status.innerHTML = `${part}${pill(leg.line, leg.mode)} ${where}${where ? ' · ' : ''}<span class="${d.tone}">${d.text}</span>`;
      const age = Math.max(0, Math.round(Date.now() / 1000 - (v.timestamp || 0)));
      upd.textContent = `Updated ${age < 60 ? age + ' s' : Math.round(age / 60) + ' min'} ago${r.stale ? ' (offline)' : ''}`;
    };
    cleanup.push(startPolling(poll, 12000));

    /* ---- you: snapped to the ride you're on ---- */
    if (navigator.geolocation) {
      let meMarker = null;
      let accCircle = null;
      const watch = navigator.geolocation.watchPosition((p) => {
        let pos = [p.coords.latitude, p.coords.longitude];
        const g = geo.get(cur);
        const snap = g ? snapToLine(pos, g.path) : null;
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
