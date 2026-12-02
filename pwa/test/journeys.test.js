import { describe, it, expect } from 'vitest';
import { mergeJourneys, nextPageAt } from '../js/journeys.js';

const NOW = Date.parse('2026-12-03T09:40:00+11:00');
const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
const J = (id, dep, est, arr) => ({ id, depart: { planned: at(dep), estimated: est ? at(est) : null }, arrive: { planned: at(arr || dep) } });

describe('mergeJourneys (trip screen list that grows as you scroll)', () => {
  it('adds later pages after the first, in departure order, without duplicates', () => {
    const list = mergeJourneys([J('a', '09:42'), J('b', '09:44')], [J('b', '09:44'), J('c', '09:47')], NOW);
    expect(list.map((j) => j.id)).toEqual(['a', 'b', 'c']);
  });
  it('a refreshed copy of a journey replaces the old one (new delays win)', () => {
    const list = mergeJourneys([J('a', '09:42')], [J('a', '09:42', '09:45')], NOW);
    expect(list).toHaveLength(1);
    expect(list[0].depart.estimated).toBe(at('09:45'));
  });
  it('drops services that left more than a minute ago', () => {
    const list = mergeJourneys([J('old', '09:30'), J('a', '09:42')], [], NOW);
    expect(list.map((j) => j.id)).toEqual(['a']);
  });
  it('earliest arrival first, even when it leaves later (a quicker change beats a slow direct train)', () => {
    const direct = J('direct', '08:34', null, '09:12');
    const change = J('change', '08:40', null, '09:10');
    expect(mergeJourneys([direct, change], [], Date.parse(at('08:30'))).map((j) => j.id)).toEqual(['change', 'direct']);
  });
  it('same arrival: the one that leaves later comes first (less waiting)', () => {
    const early = J('early', '08:31', null, '09:00');
    const later = J('later', '08:36', null, '09:00');
    expect(mergeJourneys([early, later], [], Date.parse(at('08:30'))).map((j) => j.id)).toEqual(['later', 'early']);
  });
  it('uses live times: a delayed arrival moves down', () => {
    const a = { ...J('a', '08:31', null, '09:00'), arrive: { planned: at('09:00'), estimated: at('09:09') } };
    const b = J('b', '08:33', null, '09:05');
    expect(mergeJourneys([a, b], [], Date.parse(at('08:30'))).map((j) => j.id)).toEqual(['b', 'a']);
  });
});

describe('nextPageAt', () => {
  it('asks for services from one minute after the last timetabled departure', () => {
    expect(nextPageAt([J('a', '09:42'), J('b', '09:50', '09:58')])).toBe(at('09:51'));
  });
  it('null when there is nothing to continue from', () => {
    expect(nextPageAt([])).toBeNull();
  });
});

describe('earlier services (searching ones that have already left)', async () => {
  const { earlierPageAt } = await import('../js/journeys.js');
  it('mergeJourneys keeps services that left after `since`', () => {
    const list = mergeJourneys([J('old', '09:30'), J('older', '08:30'), J('a', '09:42')], [], NOW, Date.parse(at('09:00')));
    expect(list.map((j) => j.id)).toEqual(['old', 'a']);
  });
  it('earlierPageAt: an hour before the earliest departure shown, or before now when the list is empty', () => {
    expect(earlierPageAt([J('a', '09:42'), J('b', '09:30')], NOW)).toBe(at('08:30'));
    expect(earlierPageAt([], NOW)).toBe(at('08:40'));
  });
});
