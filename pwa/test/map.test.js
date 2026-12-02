// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { MAP_STYLES, getMapStyle, setMapStyle } from '../js/map.js';

describe('map styles', () => {
  beforeEach(() => localStorage.clear());
  it('offers Default, Streets, Light, Dark, Satellite and Transit, each with a tile URL', () => {
    expect(MAP_STYLES.map((s) => s.id)).toEqual(['auto', 'streets', 'light', 'dark', 'satellite', 'transit']);
    for (const s of MAP_STYLES) {
      expect(s.url).toMatch(/^https:\/\//);
      for (const p of ['{z}', '{x}', '{y}']) expect(s.url).toContain(p);
    }
  });
  it('defaults to auto and remembers the choice', () => {
    expect(getMapStyle().id).toBe('auto');
    setMapStyle('satellite');
    expect(getMapStyle().id).toBe('satellite');
  });
  it('falls back to auto for an unknown saved style', () => {
    localStorage.setItem('trippie.mapStyle', 'nope');
    expect(getMapStyle().id).toBe('auto');
  });
});
