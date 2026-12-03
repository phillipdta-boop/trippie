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
  it('Fares, Buttons and Live data are closed groups, each showing its current choice', () => {
    const el = render();
    const groups = [...el.querySelectorAll('details.sgroup')];
    expect(groups.map((g) => g.querySelector('.sgroup-title').textContent)).toEqual(['Fares', 'Buttons', 'Live data']);
    expect(groups.every((g) => !g.open)).toBe(true);
    expect(groups.map((g) => g.querySelector('.sgroup-hint').textContent)).toEqual(['Adult', 'Compact icons', 'Default']);
  });
  it('the hint follows a change', () => {
    const el = render();
    el.querySelector('[data-bstyle="large"]').click();
    expect(el.querySelectorAll('.sgroup-hint')[1].textContent).toBe('Large buttons');
  });
  it('the fare and button controls are inside their groups', () => {
    const el = render();
    expect(el.querySelector('details.sgroup #rider')).not.toBeNull();
    expect(el.querySelector('details.sgroup [data-bstyle]')).not.toBeNull();
    expect(el.querySelector('details.sgroup #relay')).not.toBeNull();
  });
});
