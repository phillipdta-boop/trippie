import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseQuery } from '../js/voice.js';

const S = (name) => ({ id: name, name, modes: ['train'], lat: 0, lon: 0 });
const trips = [
  { id: 'hw', name: 'Home → Work', from: S('Home St Station'), to: S('Wynyard Station') },
  { id: 'wh', name: 'Work → Home', from: S('Wynyard Station'), to: S('Home St Station') },
  { id: 'gym', name: 'Gym', from: S('Strathfield Station'), to: S('Burwood Station') },
];

describe('parseQuery', () => {
  it('"next train home" opens the trip that ends at home (destination match)', () => {
    expect(parseQuery('next train home', trips)).toEqual({ kind: 'trip', tripId: 'wh' });
    expect(parseQuery('Next train to work.', trips)).toEqual({ kind: 'trip', tripId: 'hw' });
  });
  it('"from home" opens the trip whose origin matches', () => {
    expect(parseQuery('from home', trips)).toEqual({ kind: 'trip', tripId: 'hw' });
  });
  it('trip names match by name, case and punctuation ignored', () => {
    expect(parseQuery('GYM!', trips)).toEqual({ kind: 'trip', tripId: 'gym' });
    expect(parseQuery('next bus to burwood', trips)).toEqual({ kind: 'trip', tripId: 'gym' });
  });
  it('"X to Y" plans a trip', () => {
    expect(parseQuery('Central to Parramatta', trips)).toEqual({ kind: 'plan', from: 'Central', to: 'Parramatta' });
    expect(parseQuery('from central to parramatta', trips)).toEqual({ kind: 'plan', from: 'central', to: 'parramatta' });
    expect(parseQuery('Bondi Junction to Town Hall', trips)).toEqual({ kind: 'plan', from: 'Bondi Junction', to: 'Town Hall' });
  });
  it('departures at a stop', () => {
    expect(parseQuery('trains from Strathfield', trips)).toEqual({ kind: 'departures', stop: 'Strathfield' });
    expect(parseQuery('departures Strathfield', trips)).toEqual({ kind: 'departures', stop: 'Strathfield' });
    expect(parseQuery('next buses from Burwood', trips)).toEqual({ kind: 'departures', stop: 'Burwood' });
  });
  it('add trip by voice', () => {
    expect(parseQuery('add trip Strathfield to Wynyard', trips)).toEqual({ kind: 'add', from: 'Strathfield', to: 'Wynyard', name: null });
    expect(parseQuery('save trip work, Strathfield to Wynyard', trips)).toEqual({ kind: 'add', from: 'Strathfield', to: 'Wynyard', name: 'work' });
    expect(parseQuery('new trip from Central to Bondi Junction', trips)).toEqual({ kind: 'add', from: 'Central', to: 'Bondi Junction', name: null });
    expect(parseQuery('add a trip called gym from Strathfield to Burwood', trips)).toEqual({ kind: 'add', from: 'Strathfield', to: 'Burwood', name: 'gym' });
  });
  it('anything else is a stop search', () => {
    expect(parseQuery('town hall', trips)).toEqual({ kind: 'search', text: 'town hall' });
    expect(parseQuery('   ', trips)).toEqual({ kind: 'search', text: '' });
    expect(parseQuery('', [])).toEqual({ kind: 'search', text: '' });
  });
});

describe('startListening', () => {
  const made = [];
  class FakeRec {
    constructor() { this.log = []; made.push(this); }
    start() { this.log.push('start'); }
    stop() { this.log.push('stop'); }
    abort() { this.log.push('abort'); }
  }
  let startListening;
  beforeEach(async () => {
    vi.resetModules();
    ({ startListening } = await import('../js/voice.js'));
    globalThis.webkitSpeechRecognition = FakeRec;
    made.length = 0;
  });
  afterEach(() => { delete globalThis.webkitSpeechRecognition; vi.useRealTimers(); });
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('starts straight away when no session is open', () => {
    startListening({});
    expect(made[0].log).toEqual(['start']);
  });
  it('a new session waits until the last one has really ended (iOS: second go heard nothing)', async () => {
    const stop = startListening({});
    stop();
    startListening({});
    await flush();
    expect(made[0].log).toEqual(['start', 'abort']);
    expect(made).toHaveLength(1);           // not started while the mic is still held
    made[0].onend();
    await flush();
    expect(made[1].log).toEqual(['start']);
  });
  it('opening again while one is still listening aborts it first, then waits for its end', async () => {
    startListening({});
    startListening({});
    await flush();
    expect(made[0].log).toEqual(['start', 'abort']);
    made[0].onend();
    await flush();
    expect(made[1].log).toEqual(['start']);
  });
  it('if the old session never reports its end, the new one starts after 1.5 s anyway', async () => {
    vi.useFakeTimers();
    const stop = startListening({});
    stop();
    startListening({});
    await vi.advanceTimersByTimeAsync(1400);
    expect(made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(made[1].log).toEqual(['start']);
  });
  it('stop("stop") finishes gracefully; plain stop() aborts', () => {
    startListening({})('stop');
    expect(made[0].log).toEqual(['start', 'stop']);
  });
  it('a session that dies straight away with nothing heard (mic still busy) is quietly retried', async () => {
    vi.useFakeTimers();
    const got = [];
    startListening({ onError: (c) => got.push('error:' + c), onResult: (t) => got.push(t), onEnd: () => got.push('end') });
    await vi.advanceTimersByTimeAsync(200);
    made[0].onerror({ error: 'audio-capture' });
    made[0].onend();
    await vi.advanceTimersByTimeAsync(400);
    expect(made).toHaveLength(2);
    expect(made[1].log).toEqual(['start']);
    made[1].onresult({ results: [Object.assign([{ transcript: 'central to parramatta' }], { isFinal: true })] });
    expect(got).toEqual(['central to parramatta']);
  });
  it('gives up after two quick retries and reports it', async () => {
    vi.useFakeTimers();
    const got = [];
    startListening({ onError: (c) => got.push('error:' + c), onEnd: () => got.push('end') });
    for (let k = 0; k < 3; k++) {
      await vi.advanceTimersByTimeAsync(100);
      made[k].onend();
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(made).toHaveLength(3);
    expect(got).toEqual(['end']);
  });
  it('a session that listened for a while and heard nothing is not retried', async () => {
    vi.useFakeTimers();
    const got = [];
    startListening({ onEnd: () => got.push('end') });
    await vi.advanceTimersByTimeAsync(5000);
    made[0].onend();
    await vi.advanceTimersByTimeAsync(1000);
    expect(made).toHaveLength(1);
    expect(got).toEqual(['end']);
  });
  it('resetMic: aborts whatever holds the mic and the next session starts at once (no waiting)', async () => {
    const { resetMic } = await import('../js/voice.js');
    const got = [];
    startListening({ onResult: (t) => got.push(t) });   // a stuck session that never ends
    resetMic();
    expect(made[0].log).toEqual(['start', 'abort']);
    startListening({ onResult: (t) => got.push(t) });
    expect(made).toHaveLength(2);
    expect(made[1].log).toEqual(['start']);
    made[0].onresult?.({ results: [Object.assign([{ transcript: 'old' }], { isFinal: true })] });
    expect(got).toEqual([]);                           // the old session is silenced
  });
  it('no callbacks after stop, and our own "aborted" error is never reported', () => {
    const got = [];
    const stop = startListening({ onError: (c) => got.push(c), onResult: (t) => got.push(t), onEnd: () => got.push('end') });
    made[0].onerror({ error: 'aborted' });
    stop();
    made[0].onresult({ results: [Object.assign([{ transcript: 'late' }], { isFinal: true })] });
    made[0].onend();
    expect(got).toEqual([]);
  });
});

describe('parseQueryFor: the Train / Bus / Light rail choice on the voice sheet', async () => {
  const { parseQueryFor } = await import('../js/voice.js');
  const st = (id, name, modes) => ({ id, name, modes, lat: 0, lon: 0 });
  const railHome = { id: 'r', name: 'Work → Home', kind: 'rail', from: st('W', 'Wynyard Station', ['train']), to: st('C', 'Central Station', ['train']) };
  const lrHome = { id: 'l', name: 'Dulwich → Central', kind: 'lightrail', from: st('D', 'Dulwich Grove Light Rail', ['lightrail']), to: st('CL', 'Central Light Rail', ['lightrail']) };
  it('a saved trip of the chosen kind wins', () => {
    expect(parseQueryFor('central', [railHome, lrHome], 'lightrail')).toMatchObject({ kind: 'trip', tripId: 'l' });
    expect(parseQueryFor('central', [railHome, lrHome], 'rail')).toMatchObject({ kind: 'trip', tripId: 'r' });
  });
  it('if no trip of that kind matches, any saved trip still can', () => {
    expect(parseQueryFor('central', [railHome], 'bus')).toMatchObject({ kind: 'trip', tripId: 'r' });
  });
  it('searches, plans and new trips carry the chosen kind', () => {
    expect(parseQueryFor('Burwood to Strathfield', [], 'bus')).toEqual({ kind: 'plan', from: 'Burwood', to: 'Strathfield', tripKind: 'bus' });
    expect(parseQueryFor('trains from Strathfield', [], 'rail')).toEqual({ kind: 'departures', stop: 'Strathfield', tripKind: 'rail' });
    expect(parseQueryFor('add trip Central to Dulwich Grove', [], 'lightrail')).toMatchObject({ kind: 'add', tripKind: 'lightrail' });
  });
});
