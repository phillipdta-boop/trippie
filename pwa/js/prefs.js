// How the app looks, chosen in Settings and kept on this phone.
const BUTTONS_KEY = 'trippie.buttons';
export const BUTTON_STYLES = [
  { id: 'compact', label: 'Compact icons' },
  { id: 'large', label: 'Large buttons' },
];
/** 'compact': small icon buttons at the top of a screen; 'large': labelled buttons below, easier to read. */
export function getButtonStyle() {
  let v = null;
  try { v = localStorage.getItem(BUTTONS_KEY); } catch { /* private mode */ }
  return BUTTON_STYLES.some((s) => s.id === v) ? v : 'compact';
}
export function setButtonStyle(id) { try { localStorage.setItem(BUTTONS_KEY, id); } catch { /* private mode */ } }

/* ---- theme: 'system' follows the phone's light/dark setting ---- */
const THEME_KEY = 'trippie.theme';
export const THEMES = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];
const BAR = { light: '#F3F6FA', dark: '#0E1A2B' };
export function getTheme() {
  let v = null;
  try { v = localStorage.getItem(THEME_KEY); } catch { /* private mode */ }
  return THEMES.some((t) => t.id === v) ? v : 'system';
}
export function setTheme(id) { try { if (THEMES.some((t) => t.id === id)) localStorage.setItem(THEME_KEY, id); else localStorage.removeItem(THEME_KEY); } catch { /* private mode */ } }
const phoneIsLight = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches;
/** The light or dark actually shown for a choice. */
export const shownTheme = (id = getTheme(), light = phoneIsLight()) => (id === 'system' ? (light ? 'light' : 'dark') : id);
/** Mark <html data-theme> (the styles key off it) and match the status bar colour. */
export function applyTheme(id = getTheme(), light = phoneIsLight()) {
  const t = shownTheme(id, light);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', BAR[t]);
  return t;
}
export const themeLabel = (id = getTheme(), light = phoneIsLight()) => (id === 'system' ? `System (${shownTheme(id, light)})` : THEMES.find((t) => t.id === id).label);
