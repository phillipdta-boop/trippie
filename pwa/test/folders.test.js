// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { folderHead, openFolderEditor } from '../js/folders.js';
import { listFolders, listTrips, saveTrip, saveFolder } from '../js/store.js';

const render = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
const stop = (id, name) => ({ id, name, modes: ['train'], lat: 0, lon: 0 });
beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });

describe('folderHead: the tappable header of a folder on the Trips list', () => {
  const f = { id: 'f1', name: 'Work <b>', color: '#FF7A6B', icon: '💼', collapsed: true };
  it('shows icon, name (escaped) and how many trips, in the folder colour', () => {
    const d = render(folderHead(f, 3));
    const head = d.querySelector('.folder-head');
    expect(head.style.getPropertyValue('--fc')).toBe('#FF7A6B');
    expect(d.querySelector('.folder-ico').textContent).toBe('💼');
    expect(d.querySelector('.folder-name').textContent).toBe('Work <b>');
    expect(d.querySelector('.folder-count').textContent).toBe('3 trips');
  });
  it('is a button that says whether it is open, with a separate edit button', () => {
    const d = render(folderHead(f, 1));
    const t = d.querySelector('[data-folder-toggle="f1"]');
    expect(t.tagName).toBe('BUTTON');
    expect(t.getAttribute('aria-expanded')).toBe('false');
    expect(d.querySelector('.folder-count').textContent).toBe('1 trip');
    expect(d.querySelector('[data-folder-edit="f1"]').getAttribute('aria-label')).toBe('Edit folder Work <b>');
  });
  it('with no icon chosen, shows a folder symbol', () => {
    expect(render(folderHead({ ...f, icon: '' }, 0)).querySelector('.folder-ico svg')).not.toBeNull();
  });
});

describe('openFolderEditor: name, colour, icon and which trips', () => {
  const panel = () => document.querySelector('.overlay .panel');
  const click = (sel) => panel().querySelector(sel).click();
  it('creates a folder from what was chosen and puts the ticked trips in it', () => {
    const a = saveTrip({ name: 'Home → Work', from: stop('1', 'X'), to: stop('2', 'Y') });
    saveTrip({ name: 'Gym', from: stop('3', 'X'), to: stop('4', 'Y') });
    let done = 0;
    openFolderEditor(null, () => done++);
    panel().querySelector('#fname').value = 'Commute';
    click('[data-fcolor="#3DDC97"]');
    click('[data-femoji="🏠"]');
    panel().querySelector(`[data-ftrip="${a.id}"]`).checked = true;
    click('#fsave');
    const [f] = listFolders();
    expect(f).toMatchObject({ name: 'Commute', color: '#3DDC97', icon: '🏠' });
    expect(listTrips().map((t) => t.folder || null)).toEqual([f.id, null]);
    expect(done).toBe(1);
    expect(document.querySelector('.overlay')).toBeNull();
  });
  it('any emoji can be typed, and a custom colour picked', () => {
    openFolderEditor(null, () => {});
    panel().querySelector('#fname').value = 'Uni';
    const icon = panel().querySelector('#ficon');
    icon.value = '🎓 uni';
    icon.dispatchEvent(new Event('input'));
    const custom = panel().querySelector('#fcustom');
    custom.value = '#123456';
    custom.dispatchEvent(new Event('input'));
    click('#fsave');
    expect(listFolders()[0]).toMatchObject({ icon: '🎓', color: '#123456' });
  });
  it('editing shows what the folder has and can delete it (its trips stay)', () => {
    const f = saveFolder({ name: 'Work', color: '#FFB547', icon: '💼' });
    const t = saveTrip({ name: 'A', from: stop('1', 'X'), to: stop('2', 'Y'), folder: f.id });
    globalThis.confirm = () => true;
    openFolderEditor(f, () => {});
    expect(panel().querySelector('#fname').value).toBe('Work');
    expect(panel().querySelector(`[data-ftrip="${t.id}"]`).checked).toBe(true);
    expect(panel().querySelector('[data-fcolor="#FFB547"]').getAttribute('aria-checked')).toBe('true');
    click('#fdel');
    expect(listFolders()).toEqual([]);
    expect(listTrips()).toHaveLength(1);
  });
});
