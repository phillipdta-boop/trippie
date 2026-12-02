// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { banner } from '../js/components.js';

const alert = (over) => ({ id: 'a', title: 'Track work', text: 'Buses replace trains', severity: 'high', url: 'https://transportnsw.info/x', ...over });
const render = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };

describe('banner', () => {
  it('keeps https links to the alert details', () => {
    expect(render(banner([alert()])).querySelector('a').getAttribute('href')).toBe('https://transportnsw.info/x');
  });
  it('drops a link that is not http(s), so a javascript: URL cannot run', () => {
    expect(render(banner([alert({ url: 'javascript:alert(1)' })])).querySelector('a')).toBeNull();
  });
  it('escapes severity so it cannot break out of the attribute', () => {
    const d = render(banner([alert({ severity: '"><img src=x onerror=alert(1)>' })]));
    expect(d.querySelector('img')).toBeNull();
  });
});

describe('tripRow (compact saved-trip banner on home)', async () => {
  const { tripRow } = await import('../js/components.js');
  const soon = new Date(Date.now() + 4.4 * 60000).toISOString();
  const S = (id, name) => ({ id, name, modes: ['train'] });
  const trip = { id: 't1', name: 'Home <b>to</b> work', from: S('A', 'Strathfield'), to: S('B', 'Wynyard') };
  const journey = {
    id: 'j1', changes: 0, delayMin: 0, cancelled: false,
    depart: { id: 'A', name: 'Strathfield', planned: soon, platform: '4' },
    arrive: { id: 'B', name: 'Wynyard', planned: soon },
    legs: [{ mode: 'train', line: 'T9', from: { planned: soon }, to: { planned: soon }, path: [] }],
  };
  it('one tappable row: name, line, countdown, time, platform; links to the trip', () => {
    const d = render(tripRow({ trip, journeys: [journey], alerts: [] }));
    const a = d.querySelector('a.trow');
    expect(a.getAttribute('href')).toBe('#/trip/A/B');
    expect(a.textContent).toContain('Home <b>to</b> work');
    expect(d.querySelector('b')).toBeNull();
    expect(a.querySelector('.pill').textContent).toBe('T9');
    expect(a.querySelector('.trow-count').textContent).toMatch(/^4\s*min$/);
    expect(a.textContent).toContain('Platform 4');
  });
  it('a disruption shows as a small marker, not the full banner', () => {
    const d = render(tripRow({ trip, journeys: [journey], alerts: [{ id: 'x', title: 'Trackwork', text: 'long text', severity: 'high' }] }));
    expect(d.querySelector('[data-alert]')).not.toBeNull();
    expect(d.textContent).not.toContain('long text');
  });
  it('loading and empty states', () => {
    expect(render(tripRow({ trip, journeys: null, alerts: [] })).textContent).toContain('Loading');
    expect(render(tripRow({ trip, journeys: [], alerts: [] })).textContent).toContain('No services');
  });
});
