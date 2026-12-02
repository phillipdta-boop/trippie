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
