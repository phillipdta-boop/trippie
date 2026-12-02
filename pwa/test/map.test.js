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
  it('Light and Dark use Esri canvas tiles with a labels layer (CARTO now serves "API key required" tiles)', () => {
    for (const s of MAP_STYLES) expect(s.url).not.toContain('cartocdn');
    for (const id of ['light', 'dark']) {
      const s = MAP_STYLES.find((x) => x.id === id);
      expect(s.url).toContain('arcgisonline.com');
      expect(s.labels).toContain('Reference');
      expect(s.maxNativeZoom).toBe(16);
    }
  });
});
