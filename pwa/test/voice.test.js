import { describe, it, expect } from 'vitest';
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
  it('aborts a session that is still open before starting the next (iOS: the second go heard nothing)', async () => {
    const { startListening } = await import('../js/voice.js');
    globalThis.webkitSpeechRecognition = FakeRec;
    made.length = 0;
    startListening({});
    startListening({});
    expect(made[0].log).toEqual(['start', 'abort']);
    expect(made[1].log).toEqual(['start']);
    delete globalThis.webkitSpeechRecognition;
  });
  it('stop() aborts the session so the microphone is let go straight away', async () => {
    const { startListening } = await import('../js/voice.js');
    globalThis.webkitSpeechRecognition = FakeRec;
    made.length = 0;
    const stop = startListening({});
    made[0].onend();
    stop();
    expect(made[0].log).toEqual(['start', 'abort']);
    const stop2 = startListening({});
    expect(made[1].log).toEqual(['start']);
    stop2();
    delete globalThis.webkitSpeechRecognition;
  });
  it('an "aborted" error from our own abort is not reported', async () => {
    const { startListening } = await import('../js/voice.js');
    globalThis.webkitSpeechRecognition = FakeRec;
    made.length = 0;
    const errs = [];
    startListening({ onError: (c) => errs.push(c) });
    made[0].onerror({ error: 'aborted' });
    expect(errs).toEqual([]);
    delete globalThis.webkitSpeechRecognition;
  });
});
