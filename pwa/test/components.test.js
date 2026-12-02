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
