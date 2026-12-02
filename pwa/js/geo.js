// Geometry for the Track map: snap a GPS fix onto the route line.
const R = 6371000;
const RAD = Math.PI / 180;

/**
 * Nearest point on a polyline of [lat, lon] pairs, using a local equirectangular projection
 * (accurate to well under a metre over a city). Returns null for an empty path.
 * fraction = distance along the line to the snapped point / total line length.
 */
export function snapToLine([lat, lon], path) {
  if (!Array.isArray(path) || path.length === 0) return null;
  const k = Math.cos(lat * RAD);
  const xy = ([a, b]) => [b * RAD * R * k, a * RAD * R];
  const p = xy([lat, lon]);
  if (path.length === 1) return { point: path[0], distanceM: Math.hypot(p[0] - xy(path[0])[0], p[1] - xy(path[0])[1]), index: 0, fraction: 0 };

  const pts = path.map(xy);
  const segLen = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  const total = segLen.reduce((s, x) => s + x, 0);

  let best = null;
  let along = 0;
  for (let i = 0; i < segLen.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay;
    const L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)) : 0;
    const d = Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy));
    if (!best || d < best.distanceM) {
      const [la, lo] = path[i];
      const [lb, lob] = path[i + 1];
      best = {
        point: t === 0 ? path[i] : t === 1 ? path[i + 1] : [la + (lb - la) * t, lo + (lob - lo) * t],
        distanceM: d,
        index: i,
        fraction: total ? (along + t * segLen[i]) / total : 0,
      };
    }
    along += segLen[i];
  }
  return best;
}
