// OSM yol grafiği üzerinde A* — minimapte GPS rotası ve polis aracı için
import { GEO } from './city';
const xs: number[] = [], zs: number[] = [], adj: number[][] = [], idx = new Map<string, number>();
function node(x: number, z: number) {
  const k = x.toFixed(1) + ',' + z.toFixed(1); let i = idx.get(k);
  if (i === undefined) { i = xs.length; idx.set(k, i); xs.push(x); zs.push(z); adj.push([]); } return i;
}
for (const r of GEO.roads) {
  if (r.k === 'footway' || r.k === 'steps' || r.k === 'pedestrian') continue;
  let prev = -1;
  for (const [x, z] of r.p) {
    const i = node(x, z);
    if (prev >= 0 && prev !== i) {
      // uzun segmentleri böl (ara düğüm) — en yakın düğüm araması daha iyi olsun
      const L = Math.hypot(xs[i] - xs[prev], zs[i] - zs[prev]), n = Math.floor(L / 25);
      let a = prev;
      for (let s = 1; s <= n; s++) { const b = node(xs[prev] + (xs[i] - xs[prev]) * s / (n + 1), zs[prev] + (zs[i] - zs[prev]) * s / (n + 1)); adj[a].push(b); adj[b].push(a); a = b; }
      adj[a].push(i); adj[i].push(a);
    }
    prev = i;
  }
}
export function nearestNode(x: number, z: number) {
  let b = 0, bd = 1e18;
  for (let i = 0; i < xs.length; i++) { const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2; if (d < bd && adj[i].length) { bd = d; b = i; } }
  return b;
}
export const nodePos = (i: number) => ({ x: xs[i], z: zs[i] });
/** A* rotası: başlangıç ve hedef arasındaki yol noktaları */
export function route(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] {
  if (Math.hypot(ax - bx, az - bz) < 30) return [{ x: ax, z: az }, { x: bx, z: bz }];
  const s = nearestNode(ax, az), t = nearestNode(bx, bz);
  const g = new Map<number, number>([[s, 0]]), from = new Map<number, number>(), open = new Set([s]), f = new Map<number, number>([[s, 0]]);
  const h = (i: number) => Math.hypot(xs[i] - xs[t], zs[i] - zs[t]);
  let it = 0;
  while (open.size && it++ < 20000) {
    let c = -1, cf = 1e18; for (const o of open) { const v = (f.get(o) ?? 1e18); if (v < cf) { cf = v; c = o; } }
    if (c === t) break;
    open.delete(c);
    for (const n of adj[c]) {
      const ng = (g.get(c) ?? 0) + Math.hypot(xs[n] - xs[c], zs[n] - zs[c]);
      if (ng < (g.get(n) ?? 1e18)) { g.set(n, ng); from.set(n, c); f.set(n, ng + h(n)); open.add(n); }
    }
  }
  const path: { x: number; z: number }[] = [{ x: bx, z: bz }];
  let c: number | undefined = t; if (!from.has(t) && s !== t) return [{ x: ax, z: az }, { x: bx, z: bz }];
  while (c !== undefined) { path.push({ x: xs[c], z: zs[c] }); if (c === s) break; c = from.get(c); }
  path.push({ x: ax, z: az });
  return path.reverse();
}
/** en yakın sokak adı (tutanak için) */
export function streetName(x: number, z: number) {
  let best = '', bd = 1e9;
  for (const r of GEO.roads) { if (!r.n) continue; for (let i = 1; i < r.p.length; i++) { const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]; const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)); const d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < bd) { bd = d; best = r.n; } } }
  return bd < 40 ? best : 'Kükürtlü Mah.';
}
/** trafik araçları için uzun ana yollar */
export function trafficRoads(n: number) {
  return GEO.roads.filter(r => r.w >= 11 && r.p.length >= 2 && r.p.every(([x, z]) => Math.hypot(x, z) < 430)).map(r => ({ r, L: r.p.reduce((s, p, i) => i ? s + Math.hypot(p[0] - r.p[i - 1][0], p[1] - r.p[i - 1][1]) : 0, 0) })).filter(o => o.L > 120).sort((a, b) => b.L - a.L).slice(0, n).map(o => o.r);
}
