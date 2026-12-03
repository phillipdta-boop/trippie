// Voice sheet: listen, show what was heard, then act on it (and let the microphone go straight away).
import { go } from './core.js';
import { esc, h, openOverlay, toast } from './ui.js';
import { listTrips, rememberTrip } from './store.js';
import { parseQueryFor, startListening, isVoiceSupported, resetMic } from './voice.js';
import { KINDS, kindById } from './modes.js';
import { linePill } from './format.js';

const KIND_KEY = 'trippie.voiceKind';
const voiceKind = () => { try { return kindById(localStorage.getItem(KIND_KEY))?.id || 'rail'; } catch { return 'rail'; } };
const kindColor = (id) => linePill('', id === 'rail' ? 'train' : id).color;
import { resolveStop, PREFILL_KEY } from './screens/edit.js';

async function act(text, close, kind) {
  const trips = listTrips();
  const q = parseQueryFor(text, trips, kind);
  if (q.kind === 'search' && !q.text) return;
  close();
  if (q.kind === 'trip') {
    const t = trips.find((x) => x.id === q.tripId);
    go(`#/trip/${encodeURIComponent(t.from.id)}/${encodeURIComponent(t.to.id)}`);
  } else if (q.kind === 'add') {
    sessionStorage.setItem(PREFILL_KEY, JSON.stringify(q));
    if (location.hash.startsWith('#/edit')) location.reload(); else go('#/edit');
  } else if (q.kind === 'plan') {
    toast(`Finding ${q.from} to ${q.to}…`);
    const [a, b] = await Promise.all([resolveStop(q.from, q.tripKind), resolveStop(q.to, q.tripKind)]);
    if (!a || !b) { toast(`Couldn’t find ${!a ? q.from : q.to}`); return; }
    // keep it on the Trips list (once) so it's there next time
    const saved = rememberTrip({ from: a, to: b, kind: q.tripKind || kind || 'rail' });
    if (saved.added) toast(`Added ${saved.name} to your trips`);
    go(`#/trip/${encodeURIComponent(a.id)}/${encodeURIComponent(b.id)}${q.tripKind ? '/' + q.tripKind : ''}`);
  } else {
    const name = q.kind === 'departures' ? q.stop : q.text;
    const s = await resolveStop(name, q.tripKind);
    if (!s) { toast(`Couldn’t find ${name}`); return; }
    go('#/departures/' + encodeURIComponent(s.id));
  }
}

export function openVoice() {
  const supported = isVoiceSupported();
  const wave = '<div class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>';
  const { panel, close } = openOverlay(`
    <div class="seg voice-kind" role="radiogroup" aria-label="Search for">${KINDS.map((k) => `<button type="button" role="radio" data-vkind="${k.id}" style="--kc:${kindColor(k.id)}">${esc(k.label)}</button>`).join('')}</div>
    <h2>${supported ? 'Listening…' : 'Voice isn’t available'}</h2>
    ${supported ? wave : ''}
    <div class="transcript" id="said" aria-live="polite">${supported ? '' : '<span class="sub">This browser can’t listen. Search for a stop instead.</span>'}</div>
    ${supported ? '<button type="button" class="btn small mic-reset" id="micReset"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg><span>Reset microphone</span></button>' : ''}
    <p class="hint">Try “next train home”, “Central to Parramatta”, “trains from Strathfield” or “add trip Strathfield to Wynyard”.</p>`,
  { onClose: () => stop() });
  let kind = voiceKind();
  const markKind = () => panel.querySelectorAll('[data-vkind]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.vkind === kind)));
  markKind();
  panel.querySelectorAll('[data-vkind]').forEach((b) => { b.onclick = () => { kind = b.dataset.vkind; try { localStorage.setItem(KIND_KEY, kind); } catch { /* private mode */ } markKind(); }; });
  if (!supported) return;
  const said = panel.querySelector('#said');
  let stop = () => {};
  let acted = false;
  let heard = '';
  // use what was heard once: stop listening at that moment so the mic is free for the next time
  const use = (text) => {
    if (acted || !text.trim()) return;
    acted = true;
    stop(); // abort: we have the words, and it frees the mic at once for the next search
    act(text, close, kind);
  };
  const fallback = (why) => {
    if (acted) return;
    panel.querySelector('h2').textContent = 'Ask Trippie';
    panel.querySelector('.voice-wave')?.remove();
    said.innerHTML = `<span class="sub">${esc(why)}</span> <button class="btn small" id="again" type="button">Try again</button>`;
    said.querySelector('#again').onclick = listen;
  };
  function listen() {
    acted = false;
    heard = '';
    said.textContent = '';
    panel.querySelector('h2').textContent = 'Listening…';
    if (!panel.querySelector('.voice-wave')) panel.querySelector('h2').insertAdjacentHTML('afterend', wave);
    stop();
    stop = startListening({
      onResult: (text, final) => { heard = text; said.textContent = text; if (final) use(text); },
      onError: (code) => fallback(code === 'not-allowed' || code === 'service-not-allowed'
        ? 'Microphone access is off. Turn it on for Trippie in Settings, then try again.'
        : code === 'no-speech' ? 'Didn’t catch that.' : 'Voice isn’t available right now.'),
      // iOS sometimes ends without marking the words final: use what was heard
      onEnd: () => { if (heard.trim()) use(heard); else if (!said.querySelector('#again')) fallback('Didn’t catch that.'); },
    });
  }
  // if the phone is still holding on to the last search, this lets go of the mic and listens afresh
  panel.querySelector('#micReset').onclick = () => { stop(); resetMic(); listen(); };
  listen();
}
