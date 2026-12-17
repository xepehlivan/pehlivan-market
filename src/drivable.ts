// Sürülebilir yüzey: OSM yolları (gerçek genişlik) + otopark/benzinlik/hal gibi cepler.
// Oyuncu aracı bunun dışına (kaldırım, bina arası, çapraz arazi) çıkamaz; bordüre çarpınca yol kenarı boyunca kayar.
import geo from './geo.json';
import { STATION, MARKET_LOT, ORHAN_EXT, MARKET_WALK, HAL_YARD, BANK_BAY, type Rect } from './places';

type P2 = [number, number];
const G = geo as unknown as { roads: { w: number; k: string; p: P2[] }[]; areas: { c: string; p: P2[] }[] };
interface Seg { ax: number; az: number; dx: number; dz: number; L2: number; lim: number }
interface Poly { xs: number[]; zs: number[]; minX: number; maxX: number; minZ: number; maxZ: number }
const CELL = 16, REACH = 8;
/** araç merkez çemberleri yol kenarından bu kadar içeride kalır (gövde asfaltın biraz dışına taşabilir) */
const INSET = .5;
const segs: Seg[] = [], grid = new Map<number, number[]>(), pads: Poly[] = [], excl: Rect[] = [MARKET_WALK];
const key = (i: number, j: number) => (i + 1000) * 4000 + (j + 1000);
function addSeg(ax: number, az: number, bx: number, bz: number, lim: number) {
  const id = segs.push({ ax, az, dx: bx - ax, dz: bz - az, L2: (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, lim }) - 1, e = lim + REACH;
  for (let i = Math.floor((Math.min(ax, bx) - e) / CELL); i <= Math.floor((Math.max(ax, bx) + e) / CELL); i++)
    for (let j = Math.floor((Math.min(az, bz) - e) / CELL); j <= Math.floor((Math.max(az, bz) + e) / CELL); j++) { const k = key(i, j); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(id); }
}
function addPoly(pts: P2[]) { const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]); pads.push({ xs, zs, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }); }
const rectPts = (r: Rect): P2[] => [[r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]];
for (const r of G.roads) for (let i = 1; i < r.p.length; i++) addSeg(r.p[i - 1][0], r.p[i - 1][1], r.p[i][0], r.p[i][1], r.w / 2 - INSET);
for (const a of G.areas) if (a.c === 'p') addPoly(a.p);
for (const r of [MARKET_LOT, ORHAN_EXT, STATION, HAL_YARD, BANK_BAY]) addPoly(rectPts(r));
/** ceplerin en yakın yola bağlantısı (bordür rampası) */
export function addDriveway(ax: number, az: number, bx: number, bz: number, hw: number) { addSeg(ax, az, bx, bz, hw); }
addDriveway(HAL_YARD.minX + 3, -74, 176.3, -76.5, 3.6);

function inPoly(p: Poly, x: number, z: number) {
  if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) return false;
  let c = false; const { xs, zs } = p;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) if ((zs[i] > z) !== (zs[j] > z) && x < (xs[j] - xs[i]) * (z - zs[i]) / (zs[j] - zs[i]) + xs[i]) c = !c;
  return c;
}
const inR = (r: Rect, x: number, z: number) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
export function drivableAt(x: number, z: number) {
  for (const p of pads) if (inPoly(p, x, z)) return true;
  if (excl.some(r => inR(r, x, z))) return false;
  const a = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!a) return false;
  for (const id of a) { const s = segs[id]; const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.L2)); if ((s.ax + s.dx * t - x) ** 2 + (s.az + s.dz * t - z) ** 2 <= s.lim * s.lim) return true; }
  return false;
}
/** Sürülebilir alanın dışındaysa en yakın kenara itme vektörü; içerideyse ya da çok uzaktaysa (eski kayıt vb.) null */
export function curbPush(x: number, z: number): { x: number; z: number } | null {
  for (const p of pads) if (inPoly(p, x, z)) return null;
  for (const r of excl) if (inR(r, x, z)) { const c = [[r.minX - .05, z], [r.maxX + .05, z], [x, r.minZ - .05], [x, r.maxZ + .05]] as P2[]; let b = c[0], bd = 1e9; for (const q of c) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return { x: b[0] - x, z: b[1] - z }; }
  let best = REACH, tx = 0, tz = 0, found = false;
  const a = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (a) for (const id of a) {
    const s = segs[id]; const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.L2)); const px = s.ax + s.dx * t, pz = s.az + s.dz * t;
    const d = Math.hypot(px - x, pz - z); if (d <= s.lim) return null;
    const e = d - s.lim; if (e < best) { best = e; const k = (e + .03) / d; tx = (px - x) * k; tz = (pz - z) * k; found = true; }
  }
  for (const p of pads) {
    if (x < p.minX - REACH || x > p.maxX + REACH || z < p.minZ - REACH || z > p.maxZ + REACH) continue;
    const { xs, zs } = p;
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
      const ax = xs[j], az = zs[j], ex = xs[i] - ax, ez = zs[i] - az, l2 = ex * ex + ez * ez || 1e-6;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)); const qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(qx - x, qz - z);
      if (d < best) { best = d; const k = (d + .06) / (d || 1e-6); tx = (qx - x) * k; tz = (qz - z) * k; found = true; }
    }
  }
  return found ? { x: tx, z: tz } : null;
}
