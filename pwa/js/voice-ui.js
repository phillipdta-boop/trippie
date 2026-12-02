// Voice sheet: listen, show what was heard, then act on it (and let the microphone go straight away).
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
  const wave = '<div class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>';
  const { panel, close } = openOverlay(`
    <h2>${supported ? 'Listening…' : 'Voice isn’t available'}</h2>
    ${supported ? wave : ''}
    <div class="transcript" id="said" aria-live="polite">${supported ? '' : '<span class="sub">This browser can’t listen. Search for a stop instead.</span>'}</div>
    <p class="hint">Try “next train home”, “Central to Parramatta”, “trains from Strathfield” or “add trip Strathfield to Wynyard”.</p>`,
  { onClose: () => stop() });
  if (!supported) return;
  const said = panel.querySelector('#said');
  let stop = () => {};
  let acted = false;
  let heard = '';
  // use what was heard once: stop listening at that moment so the mic is free for the next time
  const use = (text) => {
    if (acted || !text.trim()) return;
    acted = true;
    stop('stop');
    act(text, close);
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
  listen();
}
