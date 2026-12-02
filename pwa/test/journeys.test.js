import { describe, it, expect } from 'vitest';
import { mergeJourneys, nextPageAt } from '../js/journeys.js';

const NOW = Date.parse('2026-12-03T09:40:00+11:00');
const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
const J = (id, dep, est) => ({ id, depart: { planned: at(dep), estimated: est ? at(est) : null }, arrive: { planned: at(dep) } });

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
  it('sorts by expected departure, not timetable', () => {
    const list = mergeJourneys([J('late', '09:42', '09:50'), J('b', '09:45')], [], NOW);
    expect(list.map((j) => j.id)).toEqual(['b', 'late']);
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
