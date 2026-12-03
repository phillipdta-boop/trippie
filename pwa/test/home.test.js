// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const stop = (id, name) => ({ id, name, modes: ['train'], lat: 0, lon: 0 });
const loaded = [];

describe('Trips screen: folders and searching your saved trips', () => {
  let el, core, store;
  beforeEach(async () => {
    localStorage.clear();
    loaded.length = 0;
    globalThis.CSS ??= {};
    CSS.escape ??= (s) => String(s).replace(/[^\w-]/g, (c) => '\\' + c);
    globalThis.fetch = (url) => { loaded.push(String(url)); return new Promise(() => {}); };   // live times never arrive
    core = await import('../js/core.js');
    core.resetApi();
    store = await import('../js/store.js');
    await import('../js/screens/home.js');
  });
  afterEach(() => core.screens.get('home').destroy());
  const render = () => { el = document.createElement('div'); document.body.append(el); core.screens.get('home').render(el); return el; };
  const visibleNames = () => [...el.querySelectorAll('.trow')].filter((r) => !r.closest('[hidden]')).map((r) => r.querySelector('.trow-name span').textContent);
  const type = (text) => { const q = el.querySelector('#q'); q.value = text; q.dispatchEvent(new Event('input')); };

  function setup() {
    const work = store.saveFolder({ name: 'Work', color: '#4C8DFF', icon: '💼', collapsed: true });
    const gym = store.saveFolder({ name: 'Gym', color: '#3DDC97', icon: '🏋️' });
    store.saveTrip({ name: 'Home → Wynyard', from: stop('1', 'Strathfield Station'), to: stop('2', 'Wynyard Station'), folder: work.id });
    store.saveTrip({ name: 'Wynyard → Home', from: stop('2', 'Wynyard Station'), to: stop('1', 'Strathfield Station'), folder: work.id });
    store.saveTrip({ name: 'To the gym', from: stop('1', 'Strathfield Station'), to: stop('3', 'Burwood Station'), folder: gym.id });
    store.saveTrip({ name: 'Mum', from: stop('1', 'Strathfield Station'), to: stop('4', 'Leppington Station') });
    return { work, gym };
  }

  it('trips outside folders come first, then each folder with its header', () => {
    setup();
    render();
    expect([...el.querySelectorAll('.folder-name')].map((n) => n.textContent)).toEqual(['Work', 'Gym']);
    expect(visibleNames()).toEqual(['Mum', 'To the gym']);        // Work is collapsed
  });
  it('a collapsed folder fetches no live times until opened; opening is remembered', () => {
    const { work } = setup();
    render();
    expect(loaded.filter((u) => u.includes('to=2')).length).toBe(0);
    el.querySelector(`[data-folder-toggle="${work.id}"]`).click();
    expect(visibleNames()).toEqual(['Mum', 'Home → Wynyard', 'Wynyard → Home', 'To the gym']);
    expect(loaded.some((u) => u.includes('to=2'))).toBe(true);
    expect(store.listFolders()[0].collapsed).toBe(false);
  });
  it('the search box searches saved trips only: by name, station or folder, opening folders with matches', () => {
    setup();
    render();
    expect(el.querySelector('#q').placeholder).toBe('Search your trips');
    type('wynyard');
    expect(visibleNames()).toEqual(['Home → Wynyard', 'Wynyard → Home']);
    type('burwood');
    expect(visibleNames()).toEqual(['To the gym']);
    type('work');
    expect(visibleNames()).toEqual(['Home → Wynyard', 'Wynyard → Home']);
    expect(loaded.some((u) => u.includes('/api/stops'))).toBe(false);
    type('');
    expect(visibleNames()).toEqual(['Mum', 'To the gym']);
  });
  it('no match says so', () => {
    setup();
    render();
    type('parramatta');
    expect(visibleNames()).toEqual([]);
    expect(el.querySelector('#nomatch').hidden).toBe(false);
    expect(el.querySelector('#nomatch').textContent).toContain('parramatta');
  });
  it('a New folder button sits beside Add a trip', () => {
    setup();
    render();
    expect(el.querySelector('#newFolder').textContent).toContain('New folder');
  });
  it('the sort button offers your order, leaving soonest and name; the choice sticks and applies inside folders', () => {
    setup();
    render();
    const btn = el.querySelector('#sortBtn');
    expect(btn.getAttribute('aria-label')).toBe('Sort trips: Your order');
    btn.click();
    const sheet = document.querySelector('.overlay .panel');
    expect([...sheet.querySelectorAll('[data-sort]')].map((b) => b.textContent.trim())).toEqual(['Your order', 'Leaving soonest', 'Name A–Z']);
    sheet.querySelector('[data-sort="name"]').click();
    expect(document.querySelector('.overlay')).toBeNull();
    expect(localStorage.getItem('trippie.sort')).toBe('name');
    el.querySelector('[data-folder-toggle]').click();          // open Work
    expect(visibleNames()).toEqual(['Mum', 'Home → Wynyard', 'Wynyard → Home', 'To the gym']);
    const work = [...el.querySelectorAll('[data-folder]')][0];
    const names = () => [...work.querySelectorAll('.trow-name span')].map((n) => n.textContent);
    expect(names()).toEqual(['Home → Wynyard', 'Wynyard → Home']);
    store.saveTrip({ ...store.listTrips()[0], name: 'Zoo' });   // rename the first Work trip
    core.screens.get('home').destroy(); el.remove(); render();
    expect([...[...el.querySelectorAll('[data-folder]')][0].querySelectorAll('.trow-name span')].map((n) => n.textContent)).toEqual(['Wynyard → Home', 'Zoo']);
    expect(el.querySelector('#sortBtn').getAttribute('aria-label')).toBe('Sort trips: Name A–Z');
  });
  it('Reorder: drag handles appear on every trip and folder, all folders open; Done saves what was dragged', () => {
    const { work, gym } = setup();
    localStorage.setItem('trippie.sort', 'name');
    render();
    el.querySelector('#sortBtn').click();
    document.querySelector('.overlay #reorder').click();
    expect(document.querySelector('.overlay')).toBeNull();
    expect(el.querySelector('.reorder-bar')).not.toBeNull();
    expect(el.querySelector('.search-box').hidden).toBe(true);
    expect(el.querySelectorAll('.trow .drag-handle')).toHaveLength(4);
    expect(el.querySelectorAll('.folder-head .drag-handle')).toHaveLength(2);
    expect(visibleNames()).toEqual(['Mum', 'Home → Wynyard', 'Wynyard → Home', 'To the gym']);   // your order, Work opened
    // what a drag does to the page: Mum into Gym, Gym above Work
    const gymSec = el.querySelector(`[data-folder="${gym.id}"]`);
    gymSec.querySelector('.folder-body').append(el.querySelector('.trow'));
    gymSec.parentElement.insertBefore(gymSec, el.querySelector(`[data-folder="${work.id}"]`));
    el.querySelector('#rdone').click();
    expect(el.querySelector('.reorder-bar')).toBeNull();
    expect(store.listFolders().map((f) => f.name)).toEqual(['Gym', 'Work']);
    expect(store.listTrips().filter((t) => t.folder === gym.id).map((t) => t.name)).toEqual(['To the gym', 'Mum']);
    expect(localStorage.getItem('trippie.sort')).toBe('order');
    expect(store.listFolders()[1].collapsed).toBe(true);     // Work goes back to how it was
  });
  it('Cancel leaves everything as it was; tapping a trip while reordering does not open it', () => {
    setup();
    render();
    el.querySelector('#sortBtn').click();
    document.querySelector('.overlay #reorder').click();
    const before = JSON.stringify(store.listTrips());
    const row = el.querySelector('.trow');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    row.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    el.querySelector('.folder-body').append(row);
    el.querySelector('#rcancel').click();
    expect(JSON.stringify(store.listTrips())).toBe(before);
    expect(el.querySelector('.drag-handle')).toBeNull();
  });
  it('a folder can be dragged above the trips, or between them, and stays there', () => {
    const { gym } = setup();
    store.saveTrip({ name: 'Nan', from: stop('1', 'Strathfield Station'), to: stop('5', 'Central Station') });
    render();
    el.querySelector('#sortBtn').click();
    document.querySelector('.overlay #reorder').click();
    const top = () => [...el.querySelector('#cards').children].map((c) => (c.matches('.folder') ? 'f:' + c.querySelector('.folder-name').textContent : 't:' + c.querySelector('.trow-name span').textContent));
    expect(top()).toEqual(['t:Mum', 't:Nan', 'f:Work', 'f:Gym']);
    const cardsEl = el.querySelector('#cards');
    const gymSec = el.querySelector(`[data-folder="${gym.id}"]`);
    cardsEl.insertBefore(gymSec, cardsEl.children[1]);           // Gym between Mum and Nan
    el.querySelector('#rdone').click();
    expect(top()).toEqual(['t:Mum', 'f:Gym', 't:Nan', 'f:Work']);
    core.screens.get('home').destroy(); el.remove(); render();
    expect(top()).toEqual(['t:Mum', 'f:Gym', 't:Nan', 'f:Work']);
  });
});
