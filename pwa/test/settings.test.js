// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';

describe('Settings screen: sections fold away so it is calm when opened', () => {
  let render;
  beforeEach(async () => {
    localStorage.clear();
    const core = await import('../js/core.js');
    await import('../js/screens/settings.js');
    render = () => { const el = document.createElement('div'); core.screens.get('settings').render(el); return el; };
  });
  it('Fares, Design and Live data are closed groups, each showing its current choice', () => {
    const el = render();
    const groups = [...el.querySelectorAll('details.sgroup')];
    expect(groups.map((g) => g.querySelector('.sgroup-title').textContent)).toEqual(['Fares', 'Design', 'Live data']);
    expect(groups.every((g) => !g.open)).toBe(true);
    expect(groups.map((g) => g.querySelector('.sgroup-hint').textContent)).toEqual(['Adult', 'System (dark), compact icons', 'Default']);
  });
  it('Design holds the theme and the button style; choosing Light changes the app at once', () => {
    const el = render();
    const design = el.querySelector('details[data-group="design"]');
    expect(design.querySelector('[data-theme-pick="light"]')).not.toBeNull();
    expect(design.querySelector('[data-bstyle="large"]')).not.toBeNull();
    design.querySelector('[data-theme-pick="light"]').click();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('trippie.theme')).toBe('light');
    expect(design.querySelector('[data-theme-pick="light"]').getAttribute('aria-checked')).toBe('true');
    expect(design.querySelector('.sgroup-hint').textContent).toBe('Light, compact icons');
  });
  it('the hint follows a change', () => {
    const el = render();
    el.querySelector('[data-bstyle="large"]').click();
    expect(el.querySelectorAll('.sgroup-hint')[1].textContent).toBe('System (dark), large buttons');
  });
  it('the fare and button controls are inside their groups', () => {
    const el = render();
    expect(el.querySelector('details.sgroup #rider')).not.toBeNull();
    expect(el.querySelector('details.sgroup [data-bstyle]')).not.toBeNull();
    expect(el.querySelector('details.sgroup #relay')).not.toBeNull();
  });
});
