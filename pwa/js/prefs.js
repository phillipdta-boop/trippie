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
