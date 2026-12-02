// Voice sheet: listen, show what was heard, then act on it. Typing works too (and iOS keyboard
// dictation is the fallback when speech recognition isn't available in the home-screen app).
import { go } from './core.js';
import { esc, h, openOverlay, toast } from './ui.js';
import { listTrips } from './store.js';
import { parseQuery, startListening, isVoiceSupported } from './voice.js';
import { resolveStop, PREFILL_KEY } from './screens/edit.js';

async function act(text, close) {
  const trips = listTrips();
  const q = parseQuery(text, trips);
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
    const [a, b] = await Promise.all([resolveStop(q.from), resolveStop(q.to)]);
    if (!a || !b) { toast(`Couldn’t find ${!a ? q.from : q.to}`); return; }
    go(`#/trip/${encodeURIComponent(a.id)}/${encodeURIComponent(b.id)}`);
  } else {
    const name = q.kind === 'departures' ? q.stop : q.text;
    const s = await resolveStop(name);
    if (!s) { toast(`Couldn’t find ${name}`); return; }
    go('#/departures/' + encodeURIComponent(s.id));
  }
}

export function openVoice() {
  const supported = isVoiceSupported();
  const { panel, close } = openOverlay(`
    <h2>${supported ? 'Listening…' : 'Ask Trippie'}</h2>
    ${supported ? '<div class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' : ''}
    <div class="transcript" id="said" aria-live="polite"></div>
    <p class="hint">Try “next train home”, “Central to Parramatta”, “trains from Strathfield” or “add trip Strathfield to Wynyard”.</p>
    <form id="vf" style="display:flex;gap:8px"><input class="text" id="vt" placeholder="Or type it here" autocomplete="off" enterkeyhint="go"><button class="btn primary">Go</button></form>`,
  { onClose: () => stop() });
  const said = panel.querySelector('#said');
  const input = panel.querySelector('#vt');
  panel.querySelector('#vf').onsubmit = (e) => { e.preventDefault(); act(input.value, close); };
  let stop = () => {};
  const fallback = (why) => {
    panel.querySelector('h2').textContent = 'Ask Trippie';
    panel.querySelector('.voice-wave')?.remove();
    said.innerHTML = `<span class="sub">${esc(why)}</span>`;
    input.focus();
  };
  if (!supported) { input.focus(); return; }
  stop = startListening({
    onResult: (text, final) => { said.textContent = text; if (final) setTimeout(() => act(text, close), 350); },
    onError: (code) => fallback(code === 'not-allowed' || code === 'service-not-allowed'
      ? 'Microphone access is off. Type instead, or use the keyboard’s mic button.'
      : code === 'no-speech' ? 'Didn’t catch that. Try again or type it.' : 'Voice isn’t available right now. Type instead, or use the keyboard’s mic button.'),
    onEnd: () => { if (!said.textContent) fallback('Didn’t catch that. Try again or type it.'); },
  });
}
