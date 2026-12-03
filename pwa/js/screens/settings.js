// Settings: rider type and Opal caps, design (theme, button style), relay address, version.
import { registerScreen, relayUrl, RELAY_KEY, DEFAULT_RELAY, resetApi } from '../core.js';
import { esc, toast } from '../ui.js';
import { loadSettings, saveSettings, capsFor, DEFAULT_CAPS, RIDERS } from '../fares.js';
import { BUTTON_STYLES, getButtonStyle, setButtonStyle, THEMES, getTheme, setTheme, applyTheme, themeLabel } from '../prefs.js';
import { ICON_MAP, ICON_LOG } from '../icons.js';

// A folding section: closed at first, its current choice shown beside the title.
const CHEVRON = '<svg class="sgroup-chev" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
const group = (id, title, hint, body) => `<details class="sgroup" data-group="${id}"><summary><span class="sgroup-title">${esc(title)}</span><span class="sgroup-hint" id="hint-${id}">${esc(hint)}</span>${CHEVRON}</summary><div class="sgroup-body">${body}</div></details>`;
const designHint = () => `${themeLabel()}, ${BUTTON_STYLES.find((b) => b.id === getButtonStyle()).label.toLowerCase()}`;
const relayHint = () => (relayUrl() === DEFAULT_RELAY ? 'Default' : 'Custom');

registerScreen('settings', {
  tab: 'settings',
  render(el) {
    const s = loadSettings();
    const caps = capsFor(s);
    const build = window.TRIPPIE_BUILD;
    const when = /^\d+$/.test(build) ? new Date(+build).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'development';
    el.innerHTML = `
      <h1 class="title">Settings</h1>
      ${group('fares', 'Fares', RIDERS[s.rider], `
      <label class="field"><span>Fare type</span><select class="text" id="rider">${Object.entries(RIDERS).map(([k, v]) => `<option value="${k}" ${k === s.rider ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label class="field"><span>Daily cap, Monday to Thursday</span><input class="text num" id="cDaily" type="number" step="0.01" min="0" inputmode="decimal"></label>
      <label class="field"><span>Daily cap, Friday to Sunday and public holidays</span><input class="text num" id="cWeekend" type="number" step="0.01" min="0" inputmode="decimal"></label>
      <label class="field"><span>Weekly cap, Monday to Sunday</span><input class="text num" id="cWeekly" type="number" step="0.01" min="0" inputmode="decimal"></label>
      <div class="row-btns"><button class="btn" id="resetCaps">Use current Opal caps</button><button class="btn primary" id="saveCaps">Save</button></div>
      <p class="sub">Fares are estimates from Transport for NSW’s trip planner. Caps change each July.</p>`)}
      ${group('design', 'Design', designHint(), `
      <span class="flabel">Theme</span>
      <div class="seg" role="radiogroup" aria-label="Theme">${THEMES.map((t) => `<button type="button" role="radio" data-theme-pick="${t.id}">${esc(t.label)}</button>`).join('')}</div>
      <p class="sub">System follows your phone’s light or dark setting.</p>
      <span class="flabel" style="margin-top:16px">Buttons</span>
      <div class="seg" role="radiogroup" aria-label="Button style">${BUTTON_STYLES.map((b) => `<button type="button" role="radio" data-bstyle="${b.id}">${esc(b.label)}</button>`).join('')}</div>
      <div class="bstyle-preview" id="bprev" aria-hidden="true"></div>
      <p class="sub">For actions like Track and Log trip: small icons at the top of the screen, or larger buttons with words below.</p>`)}
      ${group('live', 'Live data', relayHint(), `
      <label class="field"><span>Relay address</span><input class="text" id="relay" inputmode="url" autocapitalize="off" spellcheck="false"></label>
      <div class="row-btns"><button class="btn small" id="relayReset">Reset</button><button class="btn small primary" id="relaySave">Save</button></div>`)}

      <h3 class="section">About</h3>
      <p class="sub">Trippie · version ${esc(when)} · <button class="linkish" style="padding:0;font-size:13px" id="upd">Check for updates</button></p>
      <p class="sub">Live data from Transport for NSW Open Data. Maps © OpenStreetMap contributors. Trippie isn’t affiliated with Transport for NSW.</p>`;
    const fill = (c) => { el.querySelector('#cDaily').value = c.daily.toFixed(2); el.querySelector('#cWeekend').value = c.weekend.toFixed(2); el.querySelector('#cWeekly').value = c.weekly.toFixed(2); };
    fill(caps);
    el.querySelector('#rider').onchange = (e) => {
      const next = { rider: e.target.value, caps: null };   // switching rider type uses that type's Opal caps
      saveSettings(next); fill(capsFor(next)); el.querySelector('#hint-fares').textContent = RIDERS[next.rider]; toast(`Fare type: ${RIDERS[next.rider]}`);
    };
    el.querySelector('#resetCaps').onclick = () => { const cur = loadSettings(); saveSettings({ ...cur, caps: null }); fill(DEFAULT_CAPS[cur.rider]); toast('Using current Opal caps'); };
    el.querySelector('#saveCaps').onclick = () => {
      const v = ['#cDaily', '#cWeekend', '#cWeekly'].map((q) => Number(el.querySelector(q).value));
      if (v.some((x) => !Number.isFinite(x) || x < 0)) { toast('Caps need to be amounts like 19.30'); return; }
      saveSettings({ ...loadSettings(), caps: { daily: v[0], weekend: v[1], weekly: v[2] } });
      toast('Caps saved');
    };
    const relay = el.querySelector('#relay');
    relay.value = relayUrl();
    el.querySelector('#relaySave').onclick = () => { localStorage.setItem(RELAY_KEY, relay.value.trim().replace(/\/$/, '')); resetApi(); el.querySelector('#hint-live').textContent = relayHint(); toast('Relay saved'); };
    el.querySelector('#relayReset').onclick = () => { localStorage.removeItem(RELAY_KEY); relay.value = DEFAULT_RELAY; resetApi(); el.querySelector('#hint-live').textContent = relayHint(); toast('Relay reset'); };
    const markStyle = () => {
      const cur = getButtonStyle();
      el.querySelector('#hint-design').textContent = designHint();
      el.querySelectorAll('[data-bstyle]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.bstyle === cur)));
      el.querySelector('#bprev').innerHTML = cur === 'large'
        ? `<span class="btn block primary">${ICON_MAP}<span>Track this journey</span></span><span class="btn block">${ICON_LOG}<span>Log this trip</span></span>`
        : `<span class="icon-btn accent">${ICON_MAP}</span><span class="icon-btn">${ICON_LOG}</span>`;
    };
    markStyle();
    const markTheme = () => {
      const cur = getTheme();
      el.querySelectorAll('[data-theme-pick]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themePick === cur)));
      el.querySelector('#hint-design').textContent = designHint();
    };
    markTheme();
    el.querySelectorAll('[data-theme-pick]').forEach((b) => { b.onclick = () => { setTheme(b.dataset.themePick); applyTheme(); markTheme(); }; });
    el.querySelectorAll('[data-bstyle]').forEach((b) => { b.onclick = () => { setButtonStyle(b.dataset.bstyle); markStyle(); }; });
    el.querySelector('#upd').onclick = () => window.trippieCheckForUpdate?.(true);
  },
});
