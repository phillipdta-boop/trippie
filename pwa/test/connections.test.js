import { describe, it, expect } from 'vitest';
import { servicesFor, withChoices, stepPick, serviceIndex, tightenAll } from '../js/connections.js';

const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
const pt = (name, t, platform = null, id = name) => ({ id, name, platform, planned: at(t), estimated: null });
const ride = (line, from, dep, to, arr, rt, fp = '1', tp = '1') => ({
  mode: 'train', line, from: pt(from, dep, fp), to: pt(to, arr, tp), stops: [], path: [], realtimeTripId: rt, cancelled: false,
});
const journey = (legs) => ({
  id: legs.filter((l) => l.mode !== 'walk').map((l) => l.realtimeTripId).join('+') + '@' + legs[0].from.planned,
  depart: legs[0].from, arrive: legs[legs.length - 1].to, legs, changes: legs.length - 1, delayMin: 0, cancelled: false, fare: { adult: 5 },
});

// Leppington → Glenfield → Central (the user's example)
const lepGlen = [
  ride('T2', 'Leppington', '09:48', 'Glenfield', '09:58', 'a1'),
  ride('T2', 'Leppington', '10:03', 'Glenfield', '10:13', 'a2', '1', '2'),
  ride('T2', 'Leppington', '10:18', 'Glenfield', '10:28', 'a3'),
];
const glenCen = [
  ride('T8', 'Glenfield', '10:00', 'Central', '10:40', 'b1'),
  ride('T8', 'Glenfield', '10:14', 'Central', '10:54', 'b2'),
  ride('T8', 'Glenfield', '10:29', 'Central', '11:09', 'b3'),
  ride('T8', 'Glenfield', '10:44', 'Central', '11:24', 'b4'),
];
// what the planner offered: the 10:03, then the 10:29 (it applies a minimum change time)
const planned = journey([lepGlen[1], glenCen[2]]);
const alts = { 0: lepGlen, 1: glenCen };

describe('servicesFor: direct services between a leg’s two stations, from a planner result', () => {
  it('keeps one-ride journeys between the same stations, any platform, in departure order, no repeats', () => {
    const leg = lepGlen[1];
    const result = { journeys: [
      journey([lepGlen[2]]), journey([lepGlen[0]]), journey([lepGlen[0]]),
      journey([ride('T5', 'Leppington', '09:50', 'Liverpool', '10:00', 'x'), ride('T2', 'Liverpool', '10:02', 'Glenfield', '10:10', 'y')]),
      journey([ride('T2', 'Leppington', '09:55', 'Edmondson Park', '09:58', 'z')]),
    ] };
    expect(servicesFor(result, leg).map((s) => s.realtimeTripId)).toEqual(['a1', 'a3']);
  });
});

describe('withChoices: the journey with the services you picked; later rides follow on', () => {
  it('no picks and no alternatives: the journey as planned', () => {
    const j = withChoices(planned, {}, {});
    expect(j.legs.map((l) => l.realtimeTripId)).toEqual(['a2', 'b3']);
    expect(j.changed).toBe(false);
  });
  it('with alternatives, the next ride is the earliest you can make: the 10:14 across the platform after a 10:13 arrival', () => {
    const j = withChoices(planned, alts, {});
    expect(j.legs.map((l) => l.realtimeTripId)).toEqual(['a2', 'b2']);
    expect(j.arrive.planned).toBe(at('10:54'));
    expect(j.durationMin).toBe(51);
    expect(j.changed).toBe(true);
    expect(j.id).toBe('a2+b2@' + at('10:03'));
    expect(j.gaps).toEqual([{ at: 'Glenfield', min: 1, tight: true, missed: false }]);
  });
  it('a later first train: you end up on the next one you can catch', () => {
    const j = withChoices(planned, alts, { 0: 2 });
    expect(j.legs.map((l) => l.realtimeTripId)).toEqual(['a3', 'b3']);
    expect(j.depart.planned).toBe(at('10:18'));
  });
  it('uses live times: a late arrival misses the 10:14 and takes the 10:29', () => {
    const live = journey([{ ...lepGlen[1], to: { ...lepGlen[1].to, estimated: at('10:15') } }, glenCen[2]]);
    expect(withChoices(live, alts, {}).legs[1].realtimeTripId).toBe('b3');
  });
  it('a later ride picked by hand that you cannot make is marked missed', () => {
    const j = withChoices(planned, alts, { 1: 0 });
    expect(j.legs[1].realtimeTripId).toBe('b1');
    expect(j.gaps[0]).toMatchObject({ missed: true });
  });
  it('a walk between rides moves with them', () => {
    const walk = { mode: 'walk', line: null, from: pt('Glenfield', '10:13'), to: pt('Glenfield', '10:16'), stops: [], path: [] };
    const j = withChoices(journey([lepGlen[1], walk, glenCen[2]]), { 0: lepGlen, 2: glenCen }, { 0: 0 });
    expect(j.legs[1].from.planned).toBe(at('09:58'));
    expect(j.legs[1].to.planned).toBe(at('10:01'));
    expect(j.legs[2].realtimeTripId).toBe('b2'); // the 10:00 leaves before the walk ends
  });
});

describe('stepPick: earlier / later on one ride', () => {
  it('steps one service at a time and drops picks on later rides', () => {
    const now = withChoices(planned, alts, {});
    expect(stepPick(now, alts, { 1: 3 }, 0, -1)).toEqual({ 0: 0 });
    expect(stepPick(now, alts, {}, 1, +1)).toEqual({ 1: 2 });
  });
  it('null past either end of the list', () => {
    const first = withChoices(planned, alts, { 0: 0 });
    expect(stepPick(first, alts, { 0: 0 }, 0, -1)).toBeNull();
    expect(stepPick(withChoices(planned, alts, { 1: 3 }), alts, { 1: 3 }, 1, +1)).toBeNull();
  });
  it('serviceIndex finds the ride by its trip id, else by line and time', () => {
    expect(serviceIndex(glenCen, glenCen[2])).toBe(2);
    expect(serviceIndex(glenCen, { ...glenCen[1], realtimeTripId: null })).toBe(1);
  });
});

describe('tightenAll: journeys with a quicker change than the planner allows', () => {
  it('adds the earlier-arriving version, marked tight, and keeps the planner’s', () => {
    const out = tightenAll([planned], (leg) => (leg.from.name === 'Glenfield' ? glenCen : null));
    expect(out.map((j) => j.legs.map((l) => l.realtimeTripId).join('+'))).toEqual(['a2+b2']);
    expect(out[0].tight).toBe(true);
  });
  it('nothing when the planner’s change is already the earliest, or for one-ride journeys', () => {
    expect(tightenAll([journey([lepGlen[1], glenCen[1]])], () => glenCen)).toEqual([]);
    expect(tightenAll([journey([lepGlen[1]])], () => glenCen)).toEqual([]);
  });
});

describe('mergeServices', async () => {
  const { mergeServices } = await import('../js/connections.js');
  it('joins two pages of services in departure order without repeats', () => {
    expect(mergeServices([glenCen[2], glenCen[0]], [glenCen[0], glenCen[1]]).map((s) => s.realtimeTripId)).toEqual(['b1', 'b2', 'b3']);
  });
});
