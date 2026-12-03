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
});
