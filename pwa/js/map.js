// Leaflet helpers (Leaflet is loaded as a classic script: window.L).
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const SYDNEY = [-33.8688, 151.2093];

export function createMap(el, { center = SYDNEY, zoom = 12 } = {}) {
  const L = window.L;
  const map = L.map(el, { zoomControl: false, attributionControl: false }).setView(center, zoom);
  L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
  L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  // the map's container is often laid out after creation (sheets, full-screen views)
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}

export const divIcon = (html, size = 30) => window.L.divIcon({ html, className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

export const vehicleIcon = (bearing) => divIcon(`<div class="veh"><svg width="14" height="14" viewBox="0 0 14 14" style="transform:rotate(${bearing ?? 0}deg)"><path d="M7 1 L12 12 L7 9.5 L2 12 Z" fill="#1A1204"/></svg></div>`, 30);
export const meIcon = () => divIcon('<div class="me-dot"></div>', 18);
