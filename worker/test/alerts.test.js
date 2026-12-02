import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { normaliseAlert, alerts } from '../src/alerts.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/add_info.json', import.meta.url)));
const raw = (id) => fx.infos.current.find((a) => a.id === id);
const env = { TFNSW_KEY: 'k' };
afterEach(() => vi.restoreAllMocks());

describe('normaliseAlert', () => {
  it('maps fields', () => {
    expect(normaliseAlert(raw('a1'))).toEqual({
      id: 'a1', title: 'T1 delays', text: 'Allow extra travel time & listen for announcements.',
      modes: ['train'], lines: ['T1'],
      stops: [{ id: '10101100', name: 'Central Station', lat: -33.884, lon: 151.2062 }],
      start: '2026-12-02T19:00:00Z', end: '2026-12-03T02:00:00Z', severity: 'high', url: 'https://transportnsw.info/alerts/a1',
    });
  });
  it('html stripped from text', () => {
    expect(normaliseAlert(raw('a1')).text).not.toMatch(/[<>]/);
  });
  it('affected stops without coords dropped, alert kept', () => {
    expect(normaliseAlert(raw('a1')).stops).toHaveLength(1);
  });
  it('severity mapped: veryHigh/high→high, low/veryLow→low, else normal', () => {
    expect(normaliseAlert(raw('a4')).severity).toBe('high');
    expect(normaliseAlert(raw('a2')).severity).toBe('low');
    expect(normaliseAlert(raw('a5')).severity).toBe('normal');
  });
  it('missing timestamps → nulls', () => {
    expect(normaliseAlert(raw('a2'))).toMatchObject({ start: null, end: null, url: null, stops: [] });
  });
});

describe('alerts handler', () => {
  it('keeps train, metro, bus and stop-only alerts; drops other-mode-only; high severity first', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(fx)));
    const out = await alerts(new URL('https://x/api/alerts'), env);
    expect(out.alerts.map((a) => a.id)).toEqual(['a1', 'a4', 'a5', 'a2']);
    expect(spy.mock.calls[0][0]).toContain('filterPublicationStatus=current');
  });
  it('light rail alerts are kept now that light rail trips exist', async () => {
    const lr = { ...fx.infos.current[0], id: 'lr', affected: { lines: [{ number: 'L2', product: { class: 4 } }] } };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ infos: { current: [lr] } })));
    expect((await alerts(new URL('https://x/api/alerts'), env)).alerts.map((a) => a.id)).toEqual(['lr']);
  });
  it('empty upstream → []', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    expect(await alerts(new URL('https://x/api/alerts'), env)).toEqual({ alerts: [] });
  });
});
