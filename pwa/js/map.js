// Leaflet helpers (Leaflet is loaded as a classic script: window.L).
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const SYDNEY = [-33.8688, 151.2093];

const OSM = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const CARTO = OSM + ' © <a href="https://carto.com/attributions">CARTO</a>';
/** Map looks. "auto" is the standard map, darkened when the phone is in dark mode. */
export const MAP_STYLES = [
  { id: 'auto', label: 'Default', url: OSM_TILES, attribution: OSM, maxZoom: 19, themed: true },
  { id: 'streets', label: 'Streets', url: OSM_TILES, attribution: OSM, maxZoom: 19 },
  { id: 'light', label: 'Light', url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', attribution: CARTO, maxZoom: 20 },
  { id: 'dark', label: 'Dark', url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', attribution: CARTO, maxZoom: 20 },
  { id: 'satellite', label: 'Satellite', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', maxZoom: 19 },
  { id: 'transit', label: 'Transit', url: 'https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png', attribution: OSM + ' · map <a href="https://memomaps.de/">memomaps.de</a>', maxZoom: 18 },
];
const STYLE_KEY = 'trippie.mapStyle';
export function getMapStyle() {
  let id = null;
  try { id = localStorage.getItem(STYLE_KEY); } catch { /* private mode */ }
  return MAP_STYLES.find((s) => s.id === id) || MAP_STYLES[0];
}
export function setMapStyle(id) { try { localStorage.setItem(STYLE_KEY, id); } catch { /* private mode */ } }

export function createMap(el, { center = SYDNEY, zoom = 12 } = {}) {
  const L = window.L;
  const map = L.map(el, { zoomControl: false, attributionControl: false }).setView(center, zoom);
  L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
  let layer = null;
  map.setStyle = (style) => {
    layer?.remove();
    layer = L.tileLayer(style.url, { maxZoom: style.maxZoom, attribution: style.attribution }).addTo(map);
    el.classList.toggle('map-themed', !!style.themed);
  };
  map.setStyle(getMapStyle());
  addStyleButton(map, el);
  // the map's container is often laid out after creation (sheets, full-screen views)
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}

/** A "Map style" button in the bottom-right corner: pick how the map looks; remembered for every map. */
function addStyleButton(map, el) {
  const L = window.L;
  const Ctl = L.Control.extend({
    onAdd() {
      const wrap = L.DomUtil.create('div', 'map-style');
      wrap.innerHTML = `<button class="chip-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Map style">◩ Map</button>
        <div class="map-style-menu" role="menu" hidden>${MAP_STYLES.map((s) => `<button type="button" role="menuitemradio" data-style="${s.id}">${s.label}</button>`).join('')}</div>`;
      L.DomEvent.disableClickPropagation(wrap);
      L.DomEvent.disableScrollPropagation(wrap);
      const btn = wrap.querySelector('.chip-btn');
      const menu = wrap.querySelector('.map-style-menu');
      const mark = () => menu.querySelectorAll('[data-style]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.style === getMapStyle().id)));
      btn.onclick = () => { menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); mark(); };
      menu.onclick = (e) => {
        const id = e.target.closest('[data-style]')?.dataset.style;
        if (!id) return;
        setMapStyle(id);
        map.setStyle(getMapStyle());
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      };
      return wrap;
    },
  });
  new Ctl({ position: el.dataset.stylePos || 'bottomright' }).addTo(map);
}

export const divIcon = (html, size = 30) => window.L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

export const vehicleIcon = (bearing) => divIcon(`<div class="veh"><svg width="14" height="14" viewBox="0 0 14 14" style="transform:rotate(${bearing ?? 0}deg)"><path d="M7 1 L12 12 L7 9.5 L2 12 Z" fill="#1A1204"/></svg></div>`, 30);
export const meIcon = () => divIcon('<div class="me-dot"></div>', 18);
