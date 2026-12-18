import * as THREE from 'three';
import geo from './geo.json';
import type { World } from './world';
import { STATION, inRect } from './places';
import { asphaltPBR, sidewalkPBR, ASPHALT_TILE, SIDEWALK_TILE } from './streetmat';

type P2 = [number, number];
interface GeoRoad { w: number; k: string; n?: string; p: P2[] }
interface GeoBld { l: number; p: P2[]; m?: number; n?: string }
interface GeoArea { c: string; p: P2[] }
export const GEO = geo as unknown as { attr: string; roads: GeoRoad[]; bld: GeoBld[]; areas: GeoArea[]; pois: { n: string; x: number; z: number }[]; lamps?: [number, number, number][]; tl?: [number, number][] };

export interface Poly { xs: number[]; zs: number[]; minX: number; maxX: number; minZ: number; maxZ: number; h: number }
const CELL = 24;
export class PolyGrid {
  polys: Poly[] = []; private grid = new Map<number, number[]>();
  private key(i: number, j: number) { return (i + 500) * 1000 + (j + 500); }
  add(p: Poly) {
    const id = this.polys.push(p) - 1;
    for (let i = Math.floor(p.minX / CELL); i <= Math.floor(p.maxX / CELL); i++) for (let j = Math.floor(p.minZ / CELL); j <= Math.floor(p.maxZ / CELL); j++) {
      const k = this.key(i, j); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(id);
    }
  }
  near(x: number, z: number, r: number, out: Set<number>) {
    out.clear();
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const a = this.grid.get(this.key(i, j)); if (a) for (const id of a) out.add(id); }
    return out;
  }
  inside(p: Poly, x: number, z: number) {
    let c = false; const { xs, zs } = p;
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) if ((zs[i] > z) !== (zs[j] > z) && x < (xs[j] - xs[i]) * (z - zs[i]) / (zs[j] - zs[i]) + xs[i]) c = !c;
    return c;
  }
  private tmp = new Set<number>();
  /** dairesel cismi binalardan dışarı it; itme vektörünü döndürür */
  push(pos: { x: number; z: number }, r: number) {
    let tx = 0, tz = 0;
    for (const id of this.near(pos.x, pos.z, r + 1, this.tmp)) {
      const p = this.polys[id];
      if (pos.x + r < p.minX || pos.x - r > p.maxX || pos.z + r < p.minZ || pos.z - r > p.maxZ) continue;
      const { xs, zs } = p; let bd = 1e9, bx = 0, bz = 0;
      for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
        const ax = xs[j], az = zs[j], ex = xs[i] - ax, ez = zs[i] - az, l2 = ex * ex + ez * ez || 1e-6;
        const t = Math.max(0, Math.min(1, ((pos.x - ax) * ex + (pos.z - az) * ez) / l2)); const qx = ax + ex * t, qz = az + ez * t;
        const d = (pos.x - qx) ** 2 + (pos.z - qz) ** 2; if (d < bd) { bd = d; bx = qx; bz = qz; }
      }
      const d = Math.sqrt(bd), ins = this.inside(p, pos.x, pos.z);
      if (!ins && d >= r) continue;
      let nx = pos.x - bx, nz = pos.z - bz; const nl = Math.hypot(nx, nz) || 1e-6; nx /= nl; nz /= nl;
      if (ins) { nx = -nx; nz = -nz; }
      const depth = ins ? d + r : r - d;
      pos.x += nx * depth; pos.z += nz * depth; tx += nx * depth; tz += nz * depth;
    }
    return { x: tx, z: tz };
  }
  /** bu noktada kameranın yüksekliğini aşan bina var mı */
  solidAt(x: number, y: number, z: number) {
    for (const id of this.near(x, z, 0, this.tmp)) { const p = this.polys[id]; if (y < p.h && x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && this.inside(p, x, z)) return true; }
    return false;
  }
}

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const FACADES = ['#efe6d6', '#f3efe8', '#e9c9bd', '#d7b59a', '#c9cdd1', '#e8dcc0', '#d9d2c6', '#b8664b', '#f0d9c7', '#cfd6d9'];
const ROOFS = ['#b5533c', '#9c4a36', '#c8664a', '#8d8f93', '#a9a39a', '#7d4a3a', '#b9b3a8'];

export const NIGHT = { mats: [] as THREE.MeshStandardMaterial[], glow: null as THREE.MeshBasicMaterial | null, tl: [] as { r: THREE.MeshStandardMaterial; y: THREE.MeshStandardMaterial; g: THREE.MeshStandardMaterial; ph: number }[] };
export function updateTrafficLights(time: number) {
  for (const t of NIGHT.tl) { const c = (time / 1000 + t.ph) % 24; t.g.emissiveIntensity = c < 10 ? 2 : 0; t.y.emissiveIntensity = c >= 10 && c < 13 ? 2 : 0; t.r.emissiveIntensity = c >= 13 ? 2 : 0; }
}
export function streetFurniture(w: World) {
  const scene = w.scene;
  // sokak lambaları (instanced)
  const L = (GEO.lamps ?? []).filter(([x, z]) => !inRect(STATION, x, z, 2));
  if (L.length) {
    const poleG = new THREE.CylinderGeometry(.07, .1, 5.2, 6); poleG.translate(0, 2.6, 0);
    const armG = new THREE.BoxGeometry(1.3, .08, .08); armG.translate(-.6, 5.1, 0);
    const headG = new THREE.BoxGeometry(.5, .12, .28); headG.translate(-1.15, 5.02, 0);
    const poleM = new THREE.MeshStandardMaterial({ color: '#59616b', roughness: .6, metalness: .4 });
    const headM = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#ffd27a', emissiveIntensity: 0 }); headM.userData.base = 2.2; NIGHT.mats.push(headM);
    const glowM = new THREE.MeshBasicMaterial({ color: '#ffcf70', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const glowG = new THREE.CircleGeometry(2.6, 14); glowG.rotateX(-Math.PI / 2); glowG.translate(-1.15, .07, 0);
    const meshes = [new THREE.InstancedMesh(poleG, poleM, L.length), new THREE.InstancedMesh(armG, poleM, L.length), new THREE.InstancedMesh(headG, headM, L.length), new THREE.InstancedMesh(glowG, glowM, L.length)];
    const o = new THREE.Object3D();
    L.forEach(([x, z, r], i) => { o.position.set(x, 0, z); o.rotation.set(0, r, 0); o.updateMatrix(); for (const m of meshes) m.setMatrixAt(i, o.matrix); });
    for (const m of meshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); scene.add(m); }
    for (const [x, z] of L) w.addProp(x, z, .13);
    NIGHT.glow = glowM;
  }
  // trafik ışıkları (ana kavşaklar)
  const poleM = new THREE.MeshStandardMaterial({ color: '#2d3136' });
  for (const [cx, cz] of GEO.tl ?? []) {
    let px = cx + 6, pz = cz + 6;
    for (const [ox, oz] of [[6, 6], [-6, -6], [6, -6], [-6, 6], [8, 0], [0, 8]]) { if (!w.polys.solidAt(cx + ox, 1, cz + oz)) { px = cx + ox; pz = cz + oz; break; } }
    const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = Math.atan2(cx - px, cz - pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 3.4, 6), poleM); pole.position.y = 1.7; g.add(pole);
    const hous = new THREE.Mesh(new THREE.BoxGeometry(.4, 1.1, .3), poleM); hous.position.y = 3.6; g.add(hous);
    const mk = (c: string, y: number) => { const m = new THREE.MeshStandardMaterial({ color: '#222', emissive: c, emissiveIntensity: 0 }); const s = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), m); s.position.set(0, y, .16); g.add(s); return m; };
    NIGHT.tl.push({ r: mk('#ff2020', 3.95), y: mk('#ffb000', 3.6), g: mk('#20ff60', 3.25), ph: (cx * 7 + cz * 13) % 24 + 24 });
    scene.add(g);
    w.addProp(px, pz, .12);
  }
}
export function buildCity(w: World, rand: () => number) {
  const scene = w.scene;
  // zemin
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: '#cbc6bc', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // alanlar (çim / otopark)
  const areaGeo: Record<string, THREE.BufferGeometry[]> = { g: [], p: [] };
  for (const a of GEO.areas) {
    const sh = new THREE.Shape(a.p.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); (areaGeo[a.c] ?? areaGeo.g).push(g);
  }
  const grassM = new THREE.MeshStandardMaterial({ color: '#6fa64a', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const parkM = new THREE.MeshStandardMaterial({ color: '#9a978f', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  for (const [k, list] of Object.entries(areaGeo)) if (list.length) { const m = new THREE.Mesh(mergeGeos(list), k === 'g' ? grassM : parkM); m.position.y = .01; m.receiveShadow = true; scene.add(m); }
  // yollar: şerit geometrisi (+ geniş yollarda kaldırım)
  const asphalt: number[] = [], walk: number[] = [], line: number[] = [];
  const ribbon = (arr: number[], pts: P2[], hw: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const nx = -dz * hw, nz = dx * hw;
      arr.push(ax + nx, 0, az + nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz, ax + nx, 0, az + nz, bx - nx, 0, bz - nz, ax - nx, 0, az - nz);
    }
    for (const [x, z] of pts) for (let k = 0; k < 10; k++) { const a0 = k / 10 * Math.PI * 2, a1 = (k + 1) / 10 * Math.PI * 2; arr.push(x, 0, z, x + Math.cos(a1) * hw, 0, z + Math.sin(a1) * hw, x + Math.cos(a0) * hw, 0, z + Math.sin(a0) * hw); }
  };
  const ROAD_HW: number[] = [];
  for (const r of GEO.roads) {
    ribbon(asphalt, r.p, r.w / 2); ROAD_HW.push(r.w / 2);
    if (r.w >= 8) ribbon(walk, r.p, r.w / 2 + 2.2);
  }
  const mk = (arr: number[], color: string, y: number, off: number, pbr?: { map: THREE.Texture; roughnessMap: THREE.Texture; bumpMap: THREE.Texture }, tile = 1, bump = 0) => {
    const g = new THREE.BufferGeometry(); const pos = fixWinding(arr); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    // dünya koordinatından UV: doku hiçbir yerde esnemez, yol parçaları arasında kesintisiz
    if (pbr) { const uv: number[] = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / tile, pos[i + 2] / tile); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
    const mat = pbr
      ? new THREE.MeshStandardMaterial({ color, map: pbr.map, roughnessMap: pbr.roughnessMap, roughness: 1, bumpMap: pbr.bumpMap, bumpScale: bump, polygonOffset: true, polygonOffsetFactor: off, polygonOffsetUnits: off * 2 })
      : new THREE.MeshStandardMaterial({ color, roughness: .9, polygonOffset: true, polygonOffsetFactor: off, polygonOffsetUnits: off * 2 });
    const m = new THREE.Mesh(g, mat); m.position.y = y; m.receiveShadow = true; scene.add(m); return m;
  };
  // 19.12: asfalt + kaldırım PBR (renk / roughness / bump), bkz. streetmat.ts
  mk(walk, '#d6d3cc', .02, -2, sidewalkPBR(), SIDEWALK_TILE, .35); mk(asphalt, '#d0d0d0', .03, -3, asphaltPBR(), ASPHALT_TILE, .25); if (line.length) mk(line, '#f2efe4', .04, -4);
  // binalar: parça başına birleştirilmiş duvar + çatı
  const winTex = tex(64, 96, g => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 96);
    g.fillStyle = '#56707f'; g.fillRect(14, 22, 36, 46); g.fillStyle = '#e8e8e8'; g.fillRect(10, 68, 44, 5); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(16, 24, 12, 42);
  });
  const litTex = tex(64, 96, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 96); g.fillStyle = '#ffd890'; g.fillRect(14, 22, 36, 46); });
  const wallM = new THREE.MeshStandardMaterial({ map: winTex, vertexColors: true, roughness: .9, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: litTex, emissiveIntensity: 0 });
  wallM.userData.base = .5; NIGHT.mats.push(wallM);
  const roofM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide });
  const CH = 180; const chunks = new Map<string, { wp: number[]; wu: number[]; wc: number[]; rp: number[]; rc: number[] }>();
  const col = new THREE.Color();
  for (const b of GEO.bld) {
    const pts = b.p; let cx = 0, cz = 0; for (const [x, z] of pts) { cx += x; cz += z; } cx /= pts.length; cz /= pts.length;
    if (inRect(STATION, cx, cz)) continue; // Kükürtlü Petrol istasyonu buraya kuruluyor
    const key = Math.floor(cx / CH) + ',' + Math.floor(cz / CH);
    let c = chunks.get(key); if (!c) chunks.set(key, c = { wp: [], wu: [], wc: [], rp: [], rc: [] });
    const h = b.m ? 9 : b.l * 3 + .6;
    col.set(FACADES[(rand() * FACADES.length) | 0]); const fr = col.r, fg = col.g, fb = col.b;
    // saat yönü kontrolü (dışa bakan normaller için)
    let area = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]);
    const ordered = area > 0 ? pts : [...pts].reverse();
    let u = 0;
    for (let i = 0; i < ordered.length; i++) {
      const [ax, az] = ordered[i], [bx, bz] = ordered[(i + 1) % ordered.length]; const L = Math.hypot(bx - ax, bz - az), u1 = u + L / 3.2, v = h / 3;
      c.wp.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az);
      c.wu.push(u, 0, u1, 0, u1, v, u, 0, u1, v, u, v); u = u1;
      for (let k = 0; k < 6; k++) c.wc.push(fr, fg, fb);
    }
    const tri = THREE.ShapeUtils.triangulateShape(ordered.map(([x, z]) => new THREE.Vector2(x, z)), []);
    col.set(b.m ? '#d9dde0' : ROOFS[(rand() * ROOFS.length) | 0]);
    for (const t of tri) for (const k of [t[0], t[2], t[1]]) { c.rp.push(ordered[k][0], h, ordered[k][1]); c.rc.push(col.r, col.g, col.b); }
    w.polys.add({ xs: pts.map(p => p[0]), zs: pts.map(p => p[1]), minX: Math.min(...pts.map(p => p[0])), maxX: Math.max(...pts.map(p => p[0])), minZ: Math.min(...pts.map(p => p[1])), maxZ: Math.max(...pts.map(p => p[1])), h });
    if (b.m) mosque(w, cx, cz, h);
    if (b.n) w.landmark(cx, cz, h + 4, b.m ? '🕌 ' + b.n : '🏢 ' + b.n, b.m ? '#0f766e' : '#334155');
  }
  for (const c of chunks.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.wp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.wu, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.wc, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, wallM); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(c.rp, 3)); r.setAttribute('color', new THREE.Float32BufferAttribute(c.rc, 3)); r.computeVertexNormals();
    const rm = new THREE.Mesh(r, roofM); rm.receiveShadow = true; scene.add(rm);
  }
  // çim alanlara örnek ağaçlar
  for (const a of GEO.areas) if (a.c === 'g') {
    const xs = a.p.map(p => p[0]), zs = a.p.map(p => p[1]); const poly: Poly = { xs, zs, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), h: 0 };
    const n = Math.min(14, Math.floor((poly.maxX - poly.minX) * (poly.maxZ - poly.minZ) / 260));
    for (let i = 0; i < n; i++) { const x = poly.minX + rand() * (poly.maxX - poly.minX), z = poly.minZ + rand() * (poly.maxZ - poly.minZ); if (w.polys.inside(poly, x, z)) w.tree(x, z, .9 + rand() * .7); }
  }
  for (const p of GEO.pois) if (!inRect(STATION, p.x, p.z, 4)) w.landmark(p.x, p.z, 5, p.n, '#475569');
}
function mosque(w: World, x: number, z: number, h: number) {
  const m = new THREE.MeshStandardMaterial({ color: '#e7ebee', roughness: .6 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8fa3ad', roughness: .4, metalness: .3 }));
  dome.position.set(x, h, z); dome.castShadow = true; w.scene.add(dome);
  const min = new THREE.Mesh(new THREE.CylinderGeometry(.6, .7, 26, 10), m); min.position.set(x + 6, 13, z + 3); min.castShadow = true; w.scene.add(min);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(.75, 4, 10), new THREE.MeshStandardMaterial({ color: '#7b8f99' })); cap.position.set(x + 6, 28, z + 3); w.scene.add(cap);
}
function fixWinding(a: number[]) {
  // yukarı bakan yüzler: üçgenleri gerekirse ters çevir
  for (let i = 0; i < a.length; i += 9) {
    const ux = a[i + 3] - a[i], uz = a[i + 5] - a[i + 2], vx = a[i + 6] - a[i], vz = a[i + 8] - a[i + 2];
    if (uz * vx - ux * vz < 0) { for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; } }
  }
  return a;
}
function mergeGeos(list: THREE.BufferGeometry[]) {
  const pos: number[] = [];
  for (const g of list) { const ng = g.index ? g.toNonIndexed() : g; const p = ng.getAttribute('position'); for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fixWinding(pos), 3)); g.computeVertexNormals(); return g;
}

/** Mini harita için önceden çizilmiş şehir görüntüsü (1 px = 1 m, merkez 550,550) */
export function cityMapCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 1100; const g = c.getContext('2d')!; const O = 550;
  g.fillStyle = '#d8d3c9'; g.fillRect(0, 0, 1100, 1100);
  for (const a of GEO.areas) { g.fillStyle = a.c === 'g' ? '#86b862' : '#b3afa6'; g.beginPath(); a.p.forEach(([x, z], i) => i ? g.lineTo(x + O, z + O) : g.moveTo(x + O, z + O)); g.fill(); }
  g.lineCap = g.lineJoin = 'round';
  for (const r of GEO.roads) { g.strokeStyle = r.w >= 10 ? '#f7d36b' : '#ffffff'; g.lineWidth = r.w + 1; g.beginPath(); r.p.forEach(([x, z], i) => i ? g.lineTo(x + O, z + O) : g.moveTo(x + O, z + O)); g.stroke(); }
  g.fillStyle = '#a49d92';
  for (const b of GEO.bld) { if (inRect(STATION, b.p[0][0], b.p[0][1])) continue; g.beginPath(); b.p.forEach(([x, z], i) => i ? g.lineTo(x + O, z + O) : g.moveTo(x + O, z + O)); g.closePath(); g.fill(); }
  return c;
}
