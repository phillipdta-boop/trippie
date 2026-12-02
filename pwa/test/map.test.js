// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { MAP_STYLES, getMapStyle, setMapStyle } from '../js/map.js';

describe('map styles', () => {
  beforeEach(() => localStorage.clear());
  it('offers Dark, Classic, Streets, Light, Satellite and Transit, each with a tile URL', () => {
    expect(MAP_STYLES.map((s) => [s.id, s.label])).toEqual([['dark', 'Dark'], ['auto', 'Classic'], ['streets', 'Streets'], ['light', 'Light'], ['satellite', 'Satellite'], ['transit', 'Transit']]);
    for (const s of MAP_STYLES) {
      expect(s.url).toMatch(/^https:\/\//);
      for (const p of ['{z}', '{x}', '{y}']) expect(s.url).toContain(p);
    }
  });
  it('defaults to Dark and remembers the choice', () => {
    expect(getMapStyle().id).toBe('dark');
    setMapStyle('satellite');
    expect(getMapStyle().id).toBe('satellite');
  });
  it('falls back to Dark for an unknown saved style; a saved Classic choice is kept', () => {
    localStorage.setItem('trippie.mapStyle', 'nope');
    expect(getMapStyle().id).toBe('dark');
    setMapStyle('auto');
    expect(getMapStyle().id).toBe('auto');
  });
});

describe('map styles need no API key', () => {
  it('never CARTO (it now serves "API key required" tiles)', () => {
    for (const s of MAP_STYLES) expect(s.url + (s.vector || '')).not.toContain('cartocdn');
  });
});

describe('sharp maps on high-density phone screens', () => {
  it('Dark, Classic, Streets and Light are drawn from OpenFreeMap vector styles (crisp text at any zoom)', () => {
    const v = Object.fromEntries(MAP_STYLES.filter((s) => s.vector).map((s) => [s.id, s.vector]));
    expect(v).toEqual({
      dark: 'https://tiles.openfreemap.org/styles/dark',
      auto: 'https://tiles.openfreemap.org/styles/liberty',
      streets: 'https://tiles.openfreemap.org/styles/bright',
      light: 'https://tiles.openfreemap.org/styles/positron',
    });
  });
  it('each vector style keeps its old image tiles as a fallback, with OpenFreeMap credited', () => {
    for (const s of MAP_STYLES.filter((x) => x.vector)) {
      expect(s.url).toMatch(/^https:\/\//);
      expect(s.vectorAttribution).toContain('OpenFreeMap');
      expect(s.vectorAttribution).toContain('OpenStreetMap');
    }
  });
  it('satellite imagery asks for high-density tiles', () => {
    expect(MAP_STYLES.find((s) => s.id === 'satellite').detectRetina).toBe(true);
  });
});
