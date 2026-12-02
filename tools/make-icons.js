// Renders the Trippie icon PNGs from pwa/icons/icon-source.svg (square, full-bleed: iOS and
// Android round the corners themselves). Usage: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const dir = new URL('../pwa/icons/', import.meta.url);
const svg = readFileSync(new URL('icon-source.svg', dir), 'utf8');
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(name, dir), png);
  console.log(name, png.length, 'bytes');
}
