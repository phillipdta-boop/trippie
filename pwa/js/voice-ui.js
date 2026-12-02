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
  panel.querySelector('#vf').onsubmit = (e) => { e.preventDefault(); go1(input.value); };
  let stop = () => {};
  let acted = false;
  let heard = '';
  const go1 = (text) => { if (acted || !text.trim()) return; acted = true; act(text, close); };
  const listen = () => {
    acted = false;
    heard = '';
    said.textContent = '';
    panel.querySelector('h2').textContent = 'Listening…';
    if (!panel.querySelector('.voice-wave')) panel.querySelector('h2').insertAdjacentHTML('afterend', '<div class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>');
    stop();
    stop = startListening({
      onResult: (text, final) => { heard = text; said.textContent = text; if (final) setTimeout(() => go1(text), 350); },
      onError: (code) => fallback(code === 'not-allowed' || code === 'service-not-allowed'
        ? 'Microphone access is off. Type instead, or use the keyboard’s mic button.'
        : code === 'no-speech' ? 'Didn’t catch that.' : 'Voice isn’t available right now. Type instead, or use the keyboard’s mic button.'),
      // iOS sometimes ends without marking the words final: act on what was heard
      onEnd: () => { if (heard.trim()) go1(heard); else if (!said.querySelector('#again')) fallback('Didn’t catch that.'); },
    });
  };
  const fallback = (why) => {
    if (acted) return;
    panel.querySelector('h2').textContent = 'Ask Trippie';
    panel.querySelector('.voice-wave')?.remove();
    said.innerHTML = `<span class="sub">${esc(why)}</span> ${supported ? '<button class="btn small" id="again" type="button">Try again</button>' : ''}`;
    const again = said.querySelector('#again');
    if (again) again.onclick = listen;
  };
  if (!supported) { input.focus(); return; }
  listen();
}
