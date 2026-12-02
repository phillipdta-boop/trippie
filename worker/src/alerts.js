import { tfnsw } from './tfnsw.js';
import { modeOf } from './stops.js';

const KEEP = new Set(['train', 'metro', 'bus', 'lightrail']);
const RANK = { high: 0, normal: 1, low: 2 };
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

export function stripHtml(html = '') {
  return html
    .replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m])
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function severity(p) {
  if (p === 'veryHigh' || p === 'high') return 'high';
  if (p === 'low' || p === 'veryLow') return 'low';
  return 'normal';
}

export function normaliseAlert(a) {
  const lines = a.affected?.lines || [];
  const validity = a.timestamps?.validity?.[0] || {};
  return {
    id: String(a.id),
    title: a.subtitle || a.title || 'Service alert',
    text: stripHtml(a.content),
    modes: [...new Set(lines.map((l) => modeOf(l.product?.class)))],
    lines: [...new Set(lines.map((l) => l.number || l.disassembledName).filter(Boolean))],
    stops: (a.affected?.stops || []).filter((s) => Array.isArray(s.coord))
      .map((s) => ({ id: String(s.id), name: s.name, lat: s.coord[0], lon: s.coord[1] })),
    start: validity.from || null,
    end: validity.to || null,
    severity: severity(a.priority),
    url: a.url || null,
  };
}

export async function alerts(url, env) {
  const raw = await tfnsw(env, '/v1/tp/add_info', { filterPublicationStatus: 'current' }, { ttl: 60 });
  const list = (raw.infos?.current || []).map(normaliseAlert)
    // keep stop-only alerts (lifts, stations); drop alerts that only affect ferries and other modes
    .filter((a) => a.modes.length === 0 || a.modes.some((m) => KEEP.has(m)));
  return { alerts: list.sort((a, b) => RANK[a.severity] - RANK[b.severity]) };
}
