// Train + Metro network map: pick a station by tapping it.
const RAD = Math.PI / 180;

export function nearestStation(stations, [lat, lon]) {
  let best = null, bestD = Infinity;
  const k = Math.cos(lat * RAD);
  for (const s of stations) {
    const d = ((s.lon - lon) * k) ** 2 + (s.lat - lat) ** 2;
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

/**
 * Full-height sheet with the train + Metro network. Tap a station, then "Start here" / "End here".
 * onPick(station, role) gets { id, name, lat, lon, lines } from data/network.json.
 */
export async function openNetworkPicker({ onPick, roles = ['from', 'to'] }) {
  const { openOverlay, esc, toast } = await import('./ui.js');
  const { createMap, divIcon } = await import('./map.js');
  const { linePill } = await import('./format.js');
  let data;
  try { data = await (await fetch('data/network.json')).json(); } catch { toast('Couldn’t load the network map'); return; }

  const { panel, close } = openOverlay(`
    <div style="padding:14px 18px 10px;display:flex;align-items:center;gap:10px">
      <h2 style="flex:1;margin:0">Pick a station</h2><button class="btn small" data-close>Done</button></div>
    <div style="position:relative;flex:1"><div class="map" id="netmap"></div></div>`, { tall: true });
  panel.querySelector('[data-close]').onclick = close;
  const map = createMap(panel.querySelector('#netmap'), { zoom: 11 });
  const L = window.L;
  for (const line of data.lines) {
    L.polyline(line.coords, { color: line.color || linePill(line.label, 'train').color, weight: 4, opacity: 0.9 }).addTo(map).bindTooltip(line.label);
  }
  const dot = divIcon('<div style="width:12px;height:12px;border-radius:50%;background:#fff;border:3px solid #0E1A2B;margin:9px"></div>', 30);
  for (const s of data.stations) {
    const m = L.marker([s.lat, s.lon], { icon: dot, title: s.name, keyboard: true }).addTo(map);
    const label = { from: 'Start here', to: 'End here' };
    m.bindPopup(() => {
      const div = document.createElement('div');
      div.innerHTML = `<b>${esc(s.name)}</b><div style="margin:4px 0 8px">${s.lines.map((l) => `<span class="pill" style="background:${linePill(l, 'train').color}">${esc(l)}</span>`).join(' ')}</div>
        <div style="display:flex;gap:6px">${roles.map((r) => `<button class="btn small primary" data-role="${r}">${label[r]}</button>`).join('')}</div>`;
      div.querySelectorAll('[data-role]').forEach((b) => { b.onclick = () => { onPick(s, b.dataset.role); map.closePopup(); if (roles.length === 1) close(); else toast(`${label[b.dataset.role]}: ${s.name}`); }; });
      return div;
    });
  }
  const start = openingStations(data.stations);
  if (start.length) map.fitBounds(start.map((s) => [s.lat, s.lon]), { padding: [20, 20] });
}

/** Stations the map first zooms to: those on Sydney Trains (T) or Metro (M) lines, or all if there are none. */
export function openingStations(stations) {
  const metro = stations.filter((s) => s.lines.some((l) => /^[TM]\d/.test(l)));
  return metro.length ? metro : stations;
}

/** GTFS route names like "T1_1a" or "SMNW_M1" → "T1" / "M1"; anything else unchanged. */
export function lineLabel(route) {
  const m = String(route).match(/(?:^|[^A-Z0-9])([TM]\d)(?:$|[^0-9])/);
  return m ? m[1] : String(route);
}
