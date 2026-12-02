// Stamps a new build id into pwa/index.html, pwa/sw.js and pwa/version.json, and copies Leaflet into
// pwa/vendor. Run before committing a release: npm run build
import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';

const pwa = new URL('../pwa/', import.meta.url);
const build = String(Date.now());

const indexUrl = new URL('index.html', pwa);
const index = readFileSync(indexUrl, 'utf8');
if (!/window\.TRIPPIE_BUILD = '[^']*'/.test(index)) throw new Error('index.html is missing the TRIPPIE_BUILD marker');
writeFileSync(indexUrl, index.replace(/window\.TRIPPIE_BUILD = '[^']*'/, `window.TRIPPIE_BUILD = '${build}'`));

const swUrl = new URL('sw.js', pwa);
writeFileSync(swUrl, readFileSync(swUrl, 'utf8').replace(/const VERSION = '[^']*'/, `const VERSION = '${build}'`));

writeFileSync(new URL('version.json', pwa), JSON.stringify({ build }) + '\n');

const leaflet = new URL('../node_modules/leaflet/dist/', import.meta.url);
const vendor = new URL('vendor/leaflet/', pwa);
mkdirSync(vendor, { recursive: true });
for (const f of ['leaflet.js', 'leaflet.css']) cpSync(new URL(f, leaflet), new URL(f, vendor));
cpSync(new URL('images/', leaflet), new URL('images/', vendor), { recursive: true });

console.log('Built Trippie ' + build);
