// Small line icons for action buttons (they take the button's text colour).
const svg = (paths) => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
/** folded map: track the journey */
export const ICON_MAP = svg('<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z"/><path d="M9 4v13.5M15 6.5V20"/>');
/** receipt with a dollar sign: log the trip and its fare */
export const ICON_LOG = svg('<path d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.3V3Z" transform="translate(0 -.5)"/><path d="M14.3 8.2c-.4-.8-1.3-1.3-2.3-1.3-1.3 0-2.3.7-2.3 1.7 0 2.2 4.6 1.1 4.6 3.3 0 1-1 1.7-2.3 1.7-1.1 0-2-.5-2.4-1.3M12 5.6v1.3M12 13.6v1.3"/>');
/** crosshair: follow my location */
export const ICON_LOCATE = svg('<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/>');
/** route between two points: show the whole journey */
export const ICON_ROUTE = svg('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>');
export const ICON_SWAP = svg('<path d="M7 4v16M3.5 7.5 7 4l3.5 3.5M17 20V4M13.5 16.5 17 20l3.5-3.5"/>');
