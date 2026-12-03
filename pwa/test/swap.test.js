// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const stop = (id, name) => ({ id, name, modes: ['train'], lat: 0, lon: 0 });
const A = stop('1', 'Strathfield Station');
const B = stop('2', 'Wynyard Station');

describe('Switching a journey’s direction', () => {
  let el, core, store, screen;
  beforeEach(async () => {
    localStorage.clear();
    location.hash = '';
    document.body.innerHTML = '<main id="view"></main>';
    globalThis.fetch = () => new Promise(() => {});   // live times never arrive
    core = await import('../js/core.js');
    core.resetApi();
    store = await import('../js/store.js');
    await import('../js/screens/trip.js');
    await import('../js/screens/edit.js');
  });
  afterEach(() => screen?.destroy?.());
  const open = (name, params) => {
    screen = core.screens.get(name);
    el = document.createElement('div');
    document.getElementById('view').append(el);
    screen.render(el, params);
    return el;
  };

  it('the Journeys screen has a Switch direction button that opens the way back, same kind of trip', () => {
    store.saveTrip({ name: 'To work', kind: 'rail', from: A, to: B });
    open('trip', { from: '1', to: '2' });
    const btn = el.querySelector('#swap');
    expect(btn.getAttribute('aria-label')).toBe('Switch direction');
    btn.click();
    expect(location.hash).toBe('#/trip/2/1/rail');
  });
  it('the way back, not saved yet, is named from the stops straight away and can be saved in one tap (same folder)', () => {
    const f = store.saveFolder({ name: 'Work', color: '#4C8DFF' });
    store.saveTrip({ name: 'To work', kind: 'rail', from: A, to: B, folder: f.id });
    open('trip', { from: '2', to: '1', kind: 'rail' });
    expect(el.querySelector('#ttl').textContent).toBe('Wynyard → Strathfield');
    const save = el.querySelector('#saveRev');
    expect(save.textContent).toContain('Save trip');
    save.click();
    const back = store.listTrips().find((t) => t.from.id === '2' && t.to.id === '1');
    expect(back).toMatchObject({ name: 'Wynyard → Strathfield', kind: 'rail', folder: f.id });
    expect(el.querySelector('#saveRev')).toBeNull();
    expect(el.querySelector('#ttl').textContent).toBe('Wynyard → Strathfield');
  });
  it('a way back that is already saved shows its own name and no Save button', () => {
    store.saveTrip({ name: 'To work', kind: 'rail', from: A, to: B });
    store.saveTrip({ name: 'Home time', kind: 'rail', from: B, to: A });
    open('trip', { from: '2', to: '1', kind: 'rail' });
    expect(el.querySelector('#ttl').textContent).toBe('Home time');
    expect(el.querySelector('#saveRev')).toBeNull();
  });
  it('editing a trip: the swap button turns From and To around, and a name made from the stops follows', async () => {
    const t = store.saveTrip({ name: 'Strathfield → Wynyard', kind: 'rail', from: A, to: B });
    open('edit', { id: t.id });
    await Promise.resolve();
    el.querySelector('#swapStops').click();
    expect(el.querySelector('[data-stop="from"]').value).toBe('Wynyard Station');
    expect(el.querySelector('[data-stop="to"]').value).toBe('Strathfield Station');
    expect(el.querySelector('#name').value).toBe('Wynyard → Strathfield');
    el.querySelector('#save').click();
    expect(store.listTrips()[0]).toMatchObject({ id: t.id, from: { id: '2' }, to: { id: '1' }, name: 'Wynyard → Strathfield' });
  });
  it('a name you chose yourself stays when you swap', async () => {
    const t = store.saveTrip({ name: 'Work run', kind: 'rail', from: A, to: B });
    open('edit', { id: t.id });
    await Promise.resolve();
    el.querySelector('#swapStops').click();
    expect(el.querySelector('#name').value).toBe('Work run');
  });
});
