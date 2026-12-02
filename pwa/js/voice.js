// Turns what the user said (or typed) into an action. Pure: no speech APIs here.
const FILLER = new Set(['next', 'the', 'a', 'train', 'trains', 'bus', 'buses', 'metro', 'to', 'please', 'get', 'me', 'my', 'trip', 'go', 'going', 'service', 'services']);
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter((w) => w && !FILLER.has(w)).join(' ');
const nameParts = (name) => String(name).split(/→|->|\bto\b/i).map(norm);

function matchTrip(text, trips) {
  const fromMatch = norm(text).match(/^(?:.*\s)?from (.+)$/);
  if (fromMatch && !/\sto\s/.test(norm(text))) {
    const x = words(fromMatch[1]);
    if (!x) return null;
    return trips.find((t) => norm(t.from?.name).includes(x) || nameParts(t.name)[0]?.includes(x)) || null;
  }
  const x = words(text);
  if (!x) return null;
  return trips.find((t) => norm(t.name) === x)
    || trips.find((t) => norm(t.to?.name).includes(x))
    || trips.find((t) => { const p = nameParts(t.name); return p.length > 1 && p[p.length - 1].includes(x); })
    || trips.find((t) => norm(t.name).includes(x))
    || null;
}

export function parseQuery(text, trips = []) {
  const clean = String(text || '').trim().replace(/[.!?]+$/, '').trim();
  if (!clean) return { kind: 'search', text: '' };

  // "add trip Strathfield to Wynyard", "save trip work, A to B", "add a trip called gym from A to B"
  const add = clean.match(/^(?:add|save|new|create)\s+(?:a\s+)?trip\b\s*(.*)$/i);
  if (add) {
    let rest = add[1];
    let name = null;
    const called = rest.match(/^(?:called|named)\s+(.+?)\s+from\s+(.+)$/i);
    if (called) { name = called[1]; rest = called[2]; }
    else if (rest.includes(',')) { name = rest.slice(0, rest.indexOf(',')).trim(); rest = rest.slice(rest.indexOf(',') + 1).trim(); }
    rest = rest.replace(/^from\s+/i, '');
    const ft = rest.match(/^(.+?)\s+to\s+(.+)$/i);
    if (ft) return { kind: 'add', from: ft[1].trim(), to: ft[2].trim(), name: name || null };
  }

  // "trains from Strathfield", "departures Strathfield", "next buses from Burwood"
  const dep = clean.match(/^(?:next\s+)?(?:(?:trains?|buses?|metros?|services?)\s+(?:from|at)|departures?(?:\s+(?:from|at))?)\s+(.+)$/i);
  if (dep) return { kind: 'departures', stop: dep[1].trim() };

  const trip = matchTrip(clean, trips);
  if (trip) return { kind: 'trip', tripId: trip.id };

  // "Central to Parramatta", "from central to parramatta"
  const plan = clean.replace(/^(?:next\s+(?:train|bus|metro)\s+)?(?:from\s+)?/i, '').match(/^(.+?)\s+to\s+(.+)$/i);
  if (plan) return { kind: 'plan', from: plan[1].trim(), to: plan[2].trim() };

  return { kind: 'search', text: clean };
}

/* ---------- speech ---------- */
const Recognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const isVoiceSupported = () => !!Recognition();

// iOS keeps a finished session's microphone until it is aborted; starting a new one on top of it
// hears nothing. So only one session is ever open, and closing it aborts rather than stops.
let current = null;

/** Starts listening; calls onResult(text, isFinal) and onError(code). Returns stop(). */
export function startListening({ onResult, onError, onEnd }) {
  const R = Recognition();
  if (!R) { onError?.('unsupported'); return () => {}; }
  if (current) { try { current.abort(); } catch { /* already gone */ } current = null; }
  const rec = new R();
  current = rec;
  rec.lang = 'en-AU';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1];
    onResult?.(r[0].transcript, r.isFinal);
  };
  rec.onerror = (e) => { if (e.error !== 'aborted') onError?.(e.error || 'error'); };
  rec.onend = () => { if (current === rec) current = null; onEnd?.(); };
  try { rec.start(); } catch { current = null; onError?.('start_failed'); }
  return () => {
    if (current === rec) current = null;
    rec.onresult = rec.onerror = rec.onend = null;
    try { rec.abort(); } catch { /* already stopped */ }
  };
}
