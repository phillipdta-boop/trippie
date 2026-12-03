// Turns what the user said (or typed) into an action. Pure: no speech APIs here.
import { kindOfTrip } from './modes.js';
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

/**
 * parseQuery with the kind picked on the voice sheet (rail / bus / lightrail): saved trips of that kind are
 * matched first (then any saved trip), and everything else carries tripKind so stop searches stay to that kind.
 */
export function parseQueryFor(text, trips = [], kind = null) {
  if (kind) {
    const own = parseQuery(text, trips.filter((t) => kindOfTrip(t) === kind));
    if (own.kind === 'trip') return own;
  }
  const q = parseQuery(text, trips);
  return q.kind === 'trip' || !kind ? q : { ...q, tripKind: kind };
}

/* ---------- speech ---------- */
const Recognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const isVoiceSupported = () => !!Recognition();

// iOS holds the microphone for a moment after a session is stopped or aborted, and a session started
// before that hears nothing. So only one session is ever open, and a new one waits until the last has
// reported its end (or 1.5 s, in case it never does).
const RELEASE_WAIT_MS = 1500;
// iOS often ends a session at once, hearing nothing, when the mic was in use a moment before.
// A session that dies that fast is restarted quietly (twice at most) instead of failing.
const QUICK_FAIL_MS = 1500;
const QUICK_RETRIES = 2;
const RETRY_DELAY_MS = 300;
const PERMISSION = new Set(['not-allowed', 'service-not-allowed']);
let current = null;   // the session that is listening
let busy = null;      // promise that settles when the last session has let go of the mic

/**
 * Starts listening; calls onResult(text, isFinal), onError(code) and onEnd().
 * Returns stop(how): 'abort' (default) drops everything, 'stop' finishes gracefully. No callbacks after it.
 */
export function startListening({ onResult, onError, onEnd }) {
  const R = Recognition();
  if (!R) { onError?.('unsupported'); return () => {}; }
  let cancelled = false;
  let rec = null;
  let retries = 0;
  if (current) { const old = current; current = null; old.cancel(); }

  const begin = () => {
    if (cancelled) return;
    rec = new R();
    rec.lang = 'en-AU';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    const startedAt = Date.now();
    let heardAny = false;
    let held = null; // an error from a session we may retry: reported only if we don't
    let released;
    const done = new Promise((r) => { released = r; setTimeout(r, RELEASE_WAIT_MS); });
    busy = done;
    done.then(() => { if (busy === done) busy = null; });
    rec.onresult = (e) => {
      if (cancelled) return;
      heardAny = true;
      const r = e.results[e.results.length - 1];
      onResult?.(r[0].transcript, r.isFinal);
    };
    const quick = () => !heardAny && Date.now() - startedAt < QUICK_FAIL_MS && retries < QUICK_RETRIES;
    rec.onerror = (e) => {
      if (cancelled || e.error === 'aborted') return;
      const code = e.error || 'error';
      if (!PERMISSION.has(code) && quick()) held = code; else onError?.(code);
    };
    rec.onend = () => {
      released();
      if (current?.rec === rec) current = null;
      if (cancelled) return;
      if (quick() && (held || !heardAny)) { retries++; setTimeout(begin, RETRY_DELAY_MS); return; }
      if (held) onError?.(held);
      onEnd?.();
    };
    current = { rec, cancel: () => stop('abort') };
    try { rec.start(); } catch { released(); current = null; if (!cancelled) onError?.('start_failed'); }
  };

  function stop(how = 'abort') {
    if (cancelled) return;
    cancelled = true;
    if (current?.rec === rec) current = null;
    if (rec) { try { rec[how === 'stop' ? 'stop' : 'abort'](); } catch { /* already stopped */ } }
  }

  if (busy) busy.then(begin); else begin();
  return stop;
}

/** Reset button on the voice sheet: let go of the mic now, whatever state the last session is in. */
export function resetMic() {
  const old = current;
  current = null;
  busy = null;
  if (old) old.cancel();
}
