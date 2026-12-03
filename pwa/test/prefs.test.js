// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { getButtonStyle, setButtonStyle } from '../js/prefs.js';

describe('button style setting', () => {
  beforeEach(() => localStorage.clear());
  it('compact icons by default; remembers large buttons; ignores junk', () => {
    expect(getButtonStyle()).toBe('compact');
    setButtonStyle('large');
    expect(getButtonStyle()).toBe('large');
    localStorage.setItem('trippie.buttons', 'huge');
    expect(getButtonStyle()).toBe('compact');
  });
});

describe('theme: light, dark, or follow the phone', async () => {
  const { THEMES, getTheme, setTheme, applyTheme, themeLabel } = await import('../js/prefs.js');
  it('offers System, Light and Dark; System is the default', () => {
    localStorage.clear();
    expect(THEMES.map((t) => t.label)).toEqual(['System', 'Light', 'Dark']);
    expect(getTheme()).toBe('system');
    setTheme('light');
    expect(getTheme()).toBe('light');
    setTheme('nonsense');
    expect(getTheme()).toBe('system');
  });
  it('applyTheme marks the page and colours the status bar to match', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#0E1A2B">';
    applyTheme('light', false);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.querySelector('meta[name=theme-color]').content).toBe('#F3F6FA');
    applyTheme('dark', false);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.querySelector('meta[name=theme-color]').content).toBe('#0E1A2B');
    applyTheme('system', true);                       // phone is in light mode
    expect(document.documentElement.dataset.theme).toBe('light');
  });
  it('themeLabel names what System is showing right now', () => {
    expect(themeLabel('system', true)).toBe('System (light)');
    expect(themeLabel('dark', true)).toBe('Dark');
  });
});
