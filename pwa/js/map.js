// Leaflet helpers (Leaflet is loaded as a classic script: window.L).
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const SYDNEY = [-33.8688, 151.2093];

const OSM = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
// Esri's grey canvas maps need no key (CARTO's do now). Their detail stops at zoom 16, so Leaflet enlarges past it.
const CANVAS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
const ESRI_CANVAS = 'Tiles © Esri, HERE, Garmin, © OpenStreetMap contributors';
// Vector maps (OpenFreeMap: free, no key) are drawn by the phone, so text stays sharp on high-density screens
// and at every zoom. Each keeps its old image tiles as a fallback (no WebGL, or the library can't load).
const OFM = 'https://tiles.openfreemap.org/styles/';
const OFM_CREDIT = '© <a href="https://openfreemap.org">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
/** Map looks; the first (Dark) is the default. "auto" (Classic) is the standard map, darkened when the phone is in dark mode. */
export const MAP_STYLES = [
  { id: 'dark', label: 'Dark', vector: OFM + 'dark', vectorAttribution: OFM_CREDIT, url: CANVAS + 'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', labels: CANVAS + 'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', attribution: ESRI_CANVAS, maxZoom: 19, maxNativeZoom: 16 },
  { id: 'auto', label: 'Classic', vector: OFM + 'liberty', vectorAttribution: OFM_CREDIT, url: OSM_TILES, attribution: OSM, maxZoom: 19, themed: true },
  { id: 'streets', label: 'Streets', vector: OFM + 'bright', vectorAttribution: OFM_CREDIT, url: OSM_TILES, attribution: OSM, maxZoom: 19 },
  { id: 'light', label: 'Light', vector: OFM + 'positron', vectorAttribution: OFM_CREDIT, url: CANVAS + 'World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', labels: CANVAS + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', attribution: ESRI_CANVAS, maxZoom: 19, maxNativeZoom: 16 },
  { id: 'satellite', label: 'Satellite', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: 'Imagery © Esri, Maxar, Earthstar Geographics', maxZoom: 19, detectRetina: true },
  { id: 'transit', label: 'Transit', url: 'https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png', attribution: OSM + ' · map <a href="https://memomaps.de/">memomaps.de</a>', maxZoom: 18 },
];

let vectorLib = null;
const loadScript = (src) => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.append(s); });
/** MapLibre and its Leaflet bridge, loaded the first time a vector map is shown (about 1 MB; cached after). */
function loadVector() {
  if (!vectorLib) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'vendor/maplibre/maplibre-gl.css';
    document.head.append(css);
    vectorLib = (window.maplibregl ? Promise.resolve() : loadScript('vendor/maplibre/maplibre-gl.js'))
      .then(() => (window.L.maplibreGL ? null : loadScript('vendor/maplibre/leaflet-maplibre-gl.js')))
      .then(() => { if (!window.L.maplibreGL) throw new Error('no maplibre'); });
    vectorLib.catch(() => { vectorLib = null; }); // try again next time (e.g. was offline)
  }
  return vectorLib;
}
let glOk = null;
const hasWebGL = () => {
  if (glOk == null) { try { const c = document.createElement('canvas'); glOk = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { glOk = false; } }
  return glOk;
};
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
  let layers = [];
  let token = 0;
  // Image tiles show straight away; a vector map replaces them once it has drawn.
  map.setStyle = (style) => {
    const mine = ++token;
    layers.forEach((l) => l.remove());
    const opts = { maxZoom: style.maxZoom, maxNativeZoom: style.maxNativeZoom || style.maxZoom, detectRetina: !!style.detectRetina };
    layers = [L.tileLayer(style.url, { ...opts, attribution: style.attribution }).addTo(map)];
    if (style.labels) layers.push(L.tileLayer(style.labels, opts).addTo(map));
    el.classList.toggle('map-themed', !!style.themed);
    if (!style.vector || !hasWebGL()) return;
    loadVector().then(() => {
      if (mine !== token || !map.getContainer().isConnected) return;
      const gl = L.maplibreGL({ style: style.vector, attribution: style.vectorAttribution }).addTo(map);
      const raster = layers;
      layers = [gl, ...raster];
      gl.getMaplibreMap().once('load', () => {
        if (mine !== token) return;
        raster.forEach((l) => l.remove());
        layers = [gl];
      });
    }).catch(() => { /* keep the image tiles */ });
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
