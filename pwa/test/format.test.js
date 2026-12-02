import { describe, it, expect } from 'vitest';
import { countdown, clock, formatDelay, linePill, nextJourney, money } from '../js/format.js';

const NOW = Date.parse('2026-12-02T21:00:00Z');
const at = (min) => new Date(NOW + min * 60000).toISOString();

describe('countdown', () => {
  it('countdown under 1 min is Now', () => {
    expect(countdown(at(0.5), NOW)).toEqual({ value: 'Now', unit: '' });
    expect(countdown(at(-0.4), NOW)).toEqual({ value: 'Now', unit: '' });
  });
  it('minutes and hours', () => {
    expect(countdown(at(3), NOW)).toEqual({ value: '3', unit: 'min' });
    expect(countdown(at(3.6), NOW)).toEqual({ value: '3', unit: 'min' });
    expect(countdown(at(65), NOW)).toEqual({ value: '1:05', unit: 'h' });
  });
  it('departed', () => {
    expect(countdown(at(-3), NOW)).toEqual({ value: 'Gone', unit: '' });
  });
});

describe('clock', () => {
  it('formats in Sydney time, 12-hour without am/pm', () => {
    expect(clock('2026-12-02T20:42:00Z')).toBe('7:42');
    expect(clock('2026-12-03T02:05:00Z')).toBe('1:05');
    expect(clock(null)).toBe('');
  });
});

describe('formatDelay', () => {
  it('formatDelay(null) → Scheduled/muted', () => expect(formatDelay(null)).toEqual({ text: 'Scheduled', tone: 'muted' }));
  it('formatDelay(0|1) → On time', () => {
    expect(formatDelay(0)).toEqual({ text: 'On time', tone: 'ok' });
    expect(formatDelay(1)).toEqual({ text: 'On time', tone: 'ok' });
  });
  it('formatDelay(3) → late', () => expect(formatDelay(3)).toEqual({ text: '3 min late', tone: 'late' }));
  it('early', () => expect(formatDelay(-2)).toEqual({ text: '2 min early', tone: 'early' }));
});

describe('linePill', () => {
  it('known lines', () => {
    expect(linePill('T1', 'train')).toEqual({ label: 'T1', color: '#F99D1C' });
    expect(linePill('M1', 'metro')).toEqual({ label: 'M1', color: '#168388' });
  });
  it('linePill unknown line falls back to mode colour', () => {
    expect(linePill('526', 'bus')).toEqual({ label: '526', color: '#00B5EF' });
    expect(linePill('CCN', 'train')).toEqual({ label: 'CCN', color: '#F6891F' });
    expect(linePill(null, 'other')).toEqual({ label: '', color: '#6F818E' });
  });
});

describe('nextJourney', () => {
  const j = (min, extra = {}) => ({ id: String(min), cancelled: false, depart: { planned: at(min), estimated: null }, ...extra });
  it('nextJourney skips cancelled and departed', () => {
    const list = [j(-5), j(2, { cancelled: true }), j(6), j(12)];
    expect(nextJourney(list, NOW).id).toBe('6');
  });
  it('uses estimated time when late', () => {
    const late = j(-1, { depart: { planned: at(-1), estimated: at(2) } });
    expect(nextJourney([late, j(6)], NOW)).toBe(late);
  });
  it('none → null', () => expect(nextJourney([], NOW)).toBeNull());
});

describe('money', () => {
  it('formats AUD', () => {
    expect(money(4.2)).toBe('$4.20');
    expect(money(0)).toBe('$0.00');
    expect(money(null)).toBe('—');
  });
});
