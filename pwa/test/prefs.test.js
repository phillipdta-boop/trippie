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
