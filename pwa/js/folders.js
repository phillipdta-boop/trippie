// Folders on the Trips list: a header you tap to open or collapse, and the sheet to make or change one
// (name, colour, any emoji as its icon, and which trips are in it).
import { esc, openOverlay, toast } from './ui.js';
import { listTrips, saveFolder, deleteFolder, setTripsInFolder, firstEmoji, FOLDER_COLORS } from './store.js';

const SUGGESTED = ['🏠', '💼', '🎓', '🏋️', '☕', '🛒', '❤️', '⭐', '🌙', '✈️', '⚽', '🎵'];
const FOLDER_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>';
const PENCIL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13 7 4 4"/></svg>';
const CHEVRON = '<svg class="folder-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

const icon = (f) => (f.icon ? esc(f.icon) : FOLDER_SVG);

/** A folder's header: tap to open or collapse; the pencil edits it. */
export function folderHead(f, count) {
  return `<div class="folder-head" style="--fc:${esc(f.color)}">
    <button type="button" class="folder-toggle" data-folder-toggle="${esc(f.id)}" aria-expanded="${!f.collapsed}">
      <span class="folder-ico">${icon(f)}</span>
      <span class="folder-name">${esc(f.name)}</span>
      <span class="folder-count">${count} trip${count === 1 ? '' : 's'}</span>
      ${CHEVRON}
    </button>
    <button type="button" class="folder-edit" data-folder-edit="${esc(f.id)}" aria-label="Edit folder ${esc(f.name)}" title="Edit folder">${PENCIL}</button>
  </div>`;
}

/** Make a folder (folder = null) or change one. onDone runs after a save or delete. */
export function openFolderEditor(folder, onDone) {
  let color = folder?.color || FOLDER_COLORS[0];
  let emoji = folder?.icon || '';
  const trips = listTrips();
  const swatch = (c) => `<button type="button" role="radio" class="fswatch" data-fcolor="${c}" style="--sw:${c}" aria-label="Colour ${c}"></button>`;
  const { panel, close } = openOverlay(`
    <h2>${folder ? 'Edit folder' : 'New folder'}</h2>
    <div class="fpreview" id="fprev"><span class="folder-ico"></span><span class="folder-name"></span></div>
    <label class="field"><span>Name</span><input class="text" id="fname" maxlength="30" placeholder="e.g. Work" autocomplete="off"></label>
    <div class="field"><span class="flabel">Colour</span>
      <div class="fswatches" role="radiogroup" aria-label="Colour">${FOLDER_COLORS.map(swatch).join('')}
        <label class="fswatch fcustom" title="Any colour"><input type="color" id="fcustom" aria-label="Any colour"><span aria-hidden="true">+</span></label></div></div>
    <div class="field"><span class="flabel">Icon</span>
      <div class="femoji-row"><input class="text femoji-input" id="ficon" placeholder="Type any emoji" aria-label="Icon: type any emoji" autocomplete="off">
        <button type="button" class="btn small" id="fnoicon">None</button></div>
      <div class="femojis">${SUGGESTED.map((e) => `<button type="button" data-femoji="${e}" aria-label="Use ${e}">${e}</button>`).join('')}</div></div>
    ${trips.length ? `<div class="field"><span class="flabel">Trips in this folder</span>
      <ul class="ftrips">${trips.map((t) => `<li><label><input type="checkbox" data-ftrip="${esc(t.id)}"${folder && t.folder === folder.id ? ' checked' : ''}><span>${esc(t.name)}</span></label></li>`).join('')}</ul></div>` : ''}
    <button type="button" class="btn primary block" id="fsave">${folder ? 'Save folder' : 'Create folder'}</button>
    ${folder ? '<button type="button" class="btn block danger" id="fdel" style="margin-top:8px">Delete folder</button>' : ''}`);

  const $ = (s) => panel.querySelector(s);
  const name = $('#fname');
  name.value = folder?.name || '';
  $('#ficon').value = emoji;
  $('#fcustom').value = color;
  const paint = () => {
    const prev = $('#fprev');
    prev.style.setProperty('--fc', color);
    prev.querySelector('.folder-ico').innerHTML = icon({ icon: emoji });
    prev.querySelector('.folder-name').textContent = name.value.trim() || 'Folder';
    panel.querySelectorAll('[data-fcolor]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.fcolor.toLowerCase() === color.toLowerCase())));
    $('.fcustom').classList.toggle('on', !FOLDER_COLORS.some((c) => c.toLowerCase() === color.toLowerCase()));
    $('.fcustom').style.setProperty('--sw', color);
    panel.querySelectorAll('[data-femoji]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.femoji === emoji)));
  };
  name.oninput = paint;
  panel.querySelectorAll('[data-fcolor]').forEach((b) => { b.onclick = () => { color = b.dataset.fcolor; paint(); }; });
  $('#fcustom').addEventListener('input', (e) => { color = e.target.value; paint(); });
  $('#ficon').addEventListener('input', (e) => { emoji = firstEmoji(e.target.value); paint(); });
  $('#ficon').addEventListener('change', (e) => { e.target.value = emoji; });
  panel.querySelectorAll('[data-femoji]').forEach((b) => { b.onclick = () => { emoji = b.dataset.femoji; $('#ficon').value = emoji; paint(); }; });
  $('#fnoicon').onclick = () => { emoji = ''; $('#ficon').value = ''; paint(); };
  paint();

  $('#fsave').onclick = () => {
    const f = saveFolder({ id: folder?.id, name: name.value, color, icon: emoji, collapsed: folder?.collapsed });
    setTripsInFolder(f.id, [...panel.querySelectorAll('[data-ftrip]:checked')].map((c) => c.dataset.ftrip));
    close();
    toast(folder ? 'Folder saved' : `Made folder ${f.name}`);
    onDone();
  };
  if (folder) {
    $('#fdel').onclick = () => {
      if (!confirm(`Delete the folder “${folder.name}”? Its trips stay on your list.`)) return;
      deleteFolder(folder.id);
      close();
      toast('Folder deleted');
      onDone();
    };
  }
}
