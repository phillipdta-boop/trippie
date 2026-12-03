// Drag to reorder with a finger or a mouse: press a handle, move, let go. Rows can move between lists
// (loose trips and each folder). Works on iPhone because the handle turns off scrolling under it
// (touch-action: none) and the list scrolls by itself near the top and bottom edges.

/** Index to insert before, given the middles (y) of the other rows in order. */
export function slotFor(mids, y) {
  let i = 0;
  while (i < mids.length && y > mids[i]) i++;
  return i;
}
/** The list under the finger, or the nearest one. zones: [{ top, bottom }] in page order. */
export function pickList(zones, y) {
  let best = 0;
  let dist = Infinity;
  zones.forEach((z, i) => {
    const d = y < z.top ? z.top - y : y > z.bottom ? y - z.bottom : 0;
    if (d < dist) { dist = d; best = i; }
  });
  return best;
}

/**
 * Start dragging `item` from a pointerdown event.
 * lists(): the containers it may go into; zone(list): the element whose box counts as that list's area;
 * rows(list): the other draggable rows in it; scroller: what scrolls; onEnd(): after letting go.
 */
export function startDrag(e, { item, lists, zone = (l) => l, rows, scroller, onEnd }) {
  e.preventDefault();
  // listen on the window, not the handle: moving the row in the page drops a pointer capture
  const id = e.pointerId;
  const box = item.getBoundingClientRect();
  const grab = Math.max(0, Math.min(box.height - 1, e.clientY - box.top));   // where the finger holds it
  let lastY = e.clientY;
  item.classList.add('dragging');
  document.body.classList.add('drag-active');

  const place = (y) => {
    item.style.transform = '';
    const ls = lists();
    const list = ls[pickList(ls.map((l) => { const r = zone(l).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }), y)];
    const others = rows(list).filter((r) => r !== item);
    const ref = others[slotFor(others.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }), y)] || null;
    if (item.parentElement !== list || item.nextElementSibling !== ref) {
      if (ref) list.insertBefore(item, ref);
      else if (others.length) others[others.length - 1].after(item);
      else list.append(item);
    }
    item.style.transform = `translateY(${y - grab - item.getBoundingClientRect().top}px)`;
  };
  // keep scrolling while the finger rests near an edge
  const edge = setInterval(() => {
    const r = scroller.getBoundingClientRect();
    const step = lastY < r.top + 60 ? -10 : lastY > r.bottom - 60 ? 10 : 0;
    if (step) { scroller.scrollTop += step; place(lastY); }
  }, 16);
  const move = (ev) => { if (ev.pointerId !== id) return; ev.preventDefault(); lastY = ev.clientY; place(lastY); };
  const end = (ev) => {
    if (ev.pointerId !== id) return;
    if (ev.type === 'pointerup') place(ev.clientY);     // where you let go
    clearInterval(edge);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    item.style.transform = '';
    item.classList.remove('dragging');
    document.body.classList.remove('drag-active');
    onEnd?.();
  };
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}
