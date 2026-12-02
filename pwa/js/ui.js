// Small DOM helpers shared by screens.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Parse an HTML string into a single element (or fragment when there are several roots). */
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.childElementCount === 1 ? t.content.firstElementChild : t.content;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

/** Bottom sheet overlay. Returns { panel, close }. Closes on backdrop tap and Escape. */
export function openOverlay(content, { tall = false, onClose } = {}) {
  const ov = h(`<div class="overlay" role="dialog" aria-modal="true"><div class="panel${tall ? ' tall' : ''}"></div></div>`);
  const panel = ov.querySelector('.panel');
  if (typeof content === 'string') panel.innerHTML = content; else panel.append(content);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    ov.remove();
    removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  addEventListener('keydown', onKey);
  document.body.append(ov);
  return { panel, close };
}

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
