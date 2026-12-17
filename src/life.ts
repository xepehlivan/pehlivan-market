// Canlı mahalle: kalabalık (instanced yayalar), hayvanlar, kuşlar, olaylar, konuşma balonları
import * as THREE from 'three';
import { GEO } from './city';
import { Vehicle, type VehKind } from './vehicles';
import type { World } from './world';
import { loadPedModel, F, WALK_N, RUN_N, type PedModel } from './pedmodel';

const R = (a: number, b: number) => a + Math.random() * (b - a), pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const SHIRTS = ['#3a86ff', '#ff006e', '#8338ec', '#06d6a0', '#fb8500', '#118ab2', '#e9c46a', '#6d4c41', '#ef476f', '#f8f9fa', '#2a9d8f', '#e76f51', '#9b5de5', '#fee440'];
const PANTS = ['#2b2f36', '#3d405b', '#1d3557', '#6b705c', '#5f4b3a', '#4a4e69', '#264653'];
const SKINS = ['#c98f6c', '#f1c9a5', '#e9b48f', '#a8714f', '#8d5a3b'];
const HAIRS = ['#2b1d14', '#4a3222', '#111111', '#7a5230', '#3a2a1e', '#b08040', '#5a3a28', '#1e1a18'];
// Meshy karakteri için doğal kıyafet paletleri: [üst, alt, deri/ayakkabı]
const OUTFITS: [string, string, string][] = [
  ['#2f4f7f', '#3b4a63', '#5a3b26'], ['#9b2c2c', '#2f3237', '#2a211c'], ['#4f7a3a', '#8a7a5a', '#6b4a2e'], ['#c9a227', '#283a5a', '#7a5534'],
  ['#e8e4da', '#44608a', '#6a4528'], ['#6b2e48', '#1f2328', '#3a2a22'], ['#2a8a86', '#c2ad86', '#5b3d27'], ['#6f747c', '#262a30', '#1f1f22'],
  ['#8e7cc3', '#4a5f86', '#4a3426'], ['#d9772b', '#5a5f3a', '#5a3b22'], ['#1f2a44', '#7d6e5a', '#3d2b1f'], ['#b5651d', '#3a3f47', '#2d2620']];
const CHAT = ['Günaydın!', 'Ekmek kaldı mı?', 'Merhaba!', 'Hayırlı işler!', 'Bugün hava çok güzel', 'Nasılsın?', 'Afiyet olsun!', 'Çok yoruldum!', 'Pehlivan Market\'e uğrayalım', 'Hoş geldin!', 'Aaa, çok güzel!', 'Çay içelim mi?', 'Selim nerede?', 'Pazara gidiyorum'];
const GREET = ['Merhaba!', 'Selam!', 'Hayırlı işler!', 'Günaydın!', 'Kolay gelsin!'];
const SCARE = ['Aman!', 'Hoppala!', 'Yavaş!', 'Korna mı o?', 'Ay!'];
interface HS { x: number; z: number; w: number }
const HOT: HS[] = [{ x: 0, z: 16, w: 7 }, { x: 60, z: 18, w: 3 }, { x: -60, z: 19, w: 4 }, { x: 272, z: 73, w: 2 }, { x: 233, z: 187, w: 2 }, { x: 198, z: 343, w: 3 }, { x: 189, z: 246, w: 2 }, { x: 249, z: -389, w: 2 },
  { x: 197, z: -55, w: 3 }, { x: -92, z: -47, w: 3 }, { x: -307, z: -92, w: 1.5 }, { x: 167, z: 27, w: 3 }, { x: 155, z: 238, w: 2 }, { x: 368, z: -372, w: 1 }];
type Mode = 'road' | 'wp' | 'stand' | 'sit';
interface Ped {
  x: number; z: number; yaw: number; s: number; speed: number; kind: string; mode: Mode;
  shirt: THREE.Color; pants: THREE.Color; skin: THREE.Color; hair: THREE.Color; bagC: THREE.Color;
  ri: number; seg: number; t: number; dir: number; side: number; off: number;
  wp: [number, number][]; wi: number; die: boolean; set: string; expire: number;
  phase: number; fall: number; hop: number; hx: number; hz: number; wave: number; wait: number; dodge: number; sayCd: number; greetCd: number;
  distracted: boolean; face: number; gest: number; lean: number; acc: string; px: number; pz: number; fast: boolean;
  lth: THREE.Color; bw: number; hatOn: boolean;
}
interface Rd { w: number; n?: string; p: [number, number][]; len: number[]; off: number }
const roads: Rd[] = GEO.roads.filter(r => r.p.length >= 2 && r.w >= 2).map(r => ({ w: r.w, n: r.n, p: r.p as [number, number][], len: r.p.slice(1).map((q, i) => Math.hypot(q[0] - r.p[i][0], q[1] - r.p[i][1])), off: r.w >= 8 ? r.w / 2 + 1.1 : r.w >= 6 ? r.w / 2 + .8 : .4 }));
const CELL = 50, ck = (i: number, j: number) => (i + 100) * 1000 + (j + 100);
const grid = new Map<number, number[]>();
roads.forEach((r, ri) => r.p.forEach((_, s) => { if (s >= r.p.length - 1) return; const a = r.p[s], b = r.p[s + 1], n = Math.max(1, Math.ceil(r.len[s] / 20)); for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n, key = ck(Math.floor(x / CELL), Math.floor(z / CELL)); let l = grid.get(key); if (!l) grid.set(key, l = []); const code = ri * 256 + s; if (l[l.length - 1] !== code) l.push(code); } }));
const nodes = new Map<string, [number, number][]>();
roads.forEach((r, ri) => r.p.forEach((q, vi) => { const k = q[0].toFixed(1) + ',' + q[1].toFixed(1); let l = nodes.get(k); if (!l) nodes.set(k, l = []); l.push([ri, vi]); }));
/** (x,z)'ye en yakın yol parçası: {ri, seg, t, dist} */
function nearSeg(x: number, z: number, maxD = 60) {
  let best: { ri: number; seg: number; t: number; d: number } | null = null; const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), rr = Math.ceil(maxD / CELL);
  for (let i = ci - rr; i <= ci + rr; i++) for (let j = cj - rr; j <= cj + rr; j++) for (const code of grid.get(ck(i, j)) ?? []) {
    const ri = code >> 8, seg = code & 255, r = roads[ri], a = r.p[seg], b = r.p[seg + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (d < maxD && (!best || d < best.d)) best = { ri, seg, t, d };
  }
  return best;
}
/** kaldırım noktası: yola yakın, yol kenarında */
export function sidewalkSpot(x: number, z: number, side = 1, extra = 0) {
  const n = nearSeg(x, z, 80); if (!n) return null; const r = roads[n.ri], a = r.p[n.seg], b = r.p[n.seg + 1]; const fx = (b[0] - a[0]) / r.len[n.seg], fz = (b[1] - a[1]) / r.len[n.seg];
  const px = a[0] + (b[0] - a[0]) * n.t, pz = a[1] + (b[1] - a[1]) * n.t, o = (r.off + extra) * side;
  return { x: px - fz * o, z: pz + fx * o, fx, fz, rx: -fz, rz: fx, ri: n.ri, seg: n.seg, t: n.t, w: r.w, road: r };
}

const MAXP = 170;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _t = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
function im(g: THREE.BufferGeometry, n: number, color = '#ffffff', flat = false) {
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color, roughness: .9 }), n); m.frustumCulled = false; m.count = 0; m.castShadow = false; m.receiveShadow = false;
  if (!flat) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); return m;
}
const bubTex = new Map<string, { t: THREE.CanvasTexture; a: number }>();
function bubbleTex(text: string) {
  let o = bubTex.get(text); if (o) return o;
  const c = document.createElement('canvas'), g = c.getContext('2d')!; g.font = '800 38px system-ui,sans-serif'; const w = Math.ceil(g.measureText(text).width) + 36; c.width = w; c.height = 80;
  g.fillStyle = 'rgba(255,255,255,.96)'; g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.roundRect(2, 2, w - 4, 56, 22); g.fill(); g.stroke(); g.beginPath(); g.moveTo(w / 2 - 10, 57); g.lineTo(w / 2, 76); g.lineTo(w / 2 + 10, 57); g.fill();
  g.fillStyle = '#1d2124'; g.font = '800 38px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 31);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; o = { t, a: w / 80 }; bubTex.set(text, o); return o;
}
interface Bub { s: THREE.Sprite; who: { x: number; z: number; s?: number } | null; t: number }
interface Mover { v: Vehicle; pts: [number, number][]; i: number; sp: number; stops: number[]; stopT: number; honk: number; lane: number; kind: string; delay: number; done: boolean; seg0: number; dist: number; busStop?: number; sp0?: number; sd?: Set<number> }
interface Pigeon { hx: number; hz: number; x: number; y: number; z: number; vx: number; vz: number; st: number; t: number; ph: number }
export interface Cat { g: THREE.Group; hurt: boolean; brave: boolean; carry: boolean; limp: number; fx: THREE.Group | null; x: number; z: number; hx: number; hz: number; tx: number; tz: number; wait: number; flee: number; tail: THREE.Object3D }
export interface LifeCtx { px: number; pz: number; driving: Vehicle | null; outside: boolean; foot: number }

export class Life {
  peds: Ped[] = []; movers: Mover[] = []; target = 100; stats = { upd: 0, n: 0, max: 0 };
  group = new THREE.Group(); private parts: Record<string, THREE.InstancedMesh> = {};
  private bubs: Bub[] = []; private sets = new Set<string>(); private pigeons: Pigeon[] = []; cats: Cat[] = []; private evT = 25; private busT = 12; private fillBoost = 3;
  private ball: THREE.Mesh; private ballT = 0; private ballP = { x: 0, z: 0, tx: 0, tz: 0, sx: 0, sz: 0 }; private pigM!: THREE.InstancedMesh; private wingM!: THREE.InstancedMesh;
  private benches: { x: number; z: number; yaw: number }[] = []; private stops: { x: number; z: number; ri: number }[] = []; private vpool = new Map<string, Vehicle[]>();
  private sweepers = 0; private px = 0; private pz = 0; private tm = 0;
  constructor(private world: World, private scene: THREE.Scene, private vehicles: Vehicle[], private news: (s: string) => void, private sfx: (k: string) => void, mobile: boolean) {
    this.target = mobile ? 80 : 120;
    const g = (geo: THREE.BufferGeometry, y = 0) => { geo.translate(0, y, 0); return geo; };
    const P = this.parts, N = MAXP;
    P.body = im(new THREE.CapsuleGeometry(.26, .5, 2, 8), N); P.head = im(new THREE.SphereGeometry(.21, 8, 6), N); P.legL = im(g(new THREE.CapsuleGeometry(.085, .42, 2, 6), -.3), N); P.legR = im(g(new THREE.CapsuleGeometry(.085, .42, 2, 6), -.3), N);
    P.armL = im(g(new THREE.CapsuleGeometry(.065, .4, 2, 6), -.26), N); P.armR = im(g(new THREE.CapsuleGeometry(.065, .4, 2, 6), -.26), N); P.hat = im(new THREE.CylinderGeometry(.215, .22, .12, 10), N);
    P.shadow = im(new THREE.CircleGeometry(.4, 10).rotateX(-Math.PI / 2), N, '#000', true); (P.shadow.material as THREE.MeshStandardMaterial).transparent = true; (P.shadow.material as THREE.MeshStandardMaterial).opacity = .25; (P.shadow.material as THREE.MeshStandardMaterial).depthWrite = false;
    P.cane = im(new THREE.BoxGeometry(.035, .85, .035), N, '#6b4a2b', true); P.bag = im(new THREE.BoxGeometry(.2, .26, .1), N * 2); P.tray = im(new THREE.CylinderGeometry(.34, .34, .04, 10), N, '#9ca3af', true); P.pile = im(new THREE.CylinderGeometry(.26, .28, .14, 10), N, '#c9893a', true);
    P.broomH = im(new THREE.BoxGeometry(.04, 1.3, .04), N, '#8b5a2b', true); P.broomB = im(new THREE.BoxGeometry(.3, .08, .14), N, '#d6b25e', true); P.dogB = im(new THREE.BoxGeometry(.26, .26, .55), N, '#a8714f', true); P.dogH = im(new THREE.BoxGeometry(.2, .2, .22), N, '#8d5a3b', true);
    for (const m of Object.values(P)) this.group.add(m);
    scene.add(this.group);
    // konuşma balonu havuzu
    for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true })); s.visible = false; s.renderOrder = 22; scene.add(s); this.bubs.push({ s, who: null, t: 0 }); }
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), new THREE.MeshStandardMaterial({ color: '#f8fafc' })); this.ball.visible = false; scene.add(this.ball);
    this.buildStatic(); this.buildPigeons(); this.buildCats();
    loadPedModel(MAXP).then(m => { this.model = m; for (const l of m.lods) this.group.add(l.mesh); console.info('[life] yaya modeli hazır:', m.lods.map(l => l.tris).join('/'), 'üçgen'); })
      .catch(e => console.warn('[life] yaya modeli yüklenemedi, basit yayalar kalıyor', e));
  }
  /** Meshy yaya modeli (yüklenene kadar null => kapsül yayalar) */
  model: PedModel | null = null; cam: THREE.Camera | null = null; private frus = new THREE.Frustum(); private sph = new THREE.Sphere(); private pm = new THREE.Matrix4();
  // ---------- statik dekor: bank, durak, pazar tezgâhları ----------
  private buildStatic() {
    const sc = this.scene, bm = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: .8 }), bm2 = new THREE.MeshStandardMaterial({ color: '#3f6b4a', roughness: .8 });
    const spots: [number, number, number][] = [[28, 14.5, 1], [-24, 14.5, -1], [105, 22, 1], [-85, -44, 1], [167, 20, -1], [200, -48, 1], [60, 17, -1], [-70, 21, 1], [180, 245, 1]];
    const seat = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, .08, .5), bm, spots.length), back = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, .5, .06), bm2, spots.length); let n = 0;
    const o = new THREE.Object3D();
    for (const [x, z, sd] of spots) {
      const s = sidewalkSpot(x, z, sd, .1); if (!s || this.world.blocked(s.x, s.z, .6)) continue; const yaw = Math.atan2(-s.rx * sd, -s.rz * sd); // yola bakar
      o.position.set(s.x, .45, s.z); o.rotation.set(0, yaw, 0); o.updateMatrix(); seat.setMatrixAt(n, o.matrix); o.position.set(s.x - Math.sin(yaw) * .22, .72, s.z - Math.cos(yaw) * .22); o.updateMatrix(); back.setMatrixAt(n, o.matrix); this.benches.push({ x: s.x, z: s.z, yaw }); n++;
    }
    seat.count = back.count = n; seat.frustumCulled = back.frustumCulled = false; sc.add(seat, back);
    // pazar tezgâhları (Orhan Sk. doğusu)
    const sp = sidewalkSpot(62, 17, 1, .6);
    if (sp && !this.world.blocked(sp.x, sp.z, 1)) {
      const tab = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, .9, 1.1), new THREE.MeshStandardMaterial({ color: '#d6c7a8' }), 4), aw = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, .08, 1.5), new THREE.MeshStandardMaterial({ color: '#fff' }), 4);
      const cols = ['#ef4444', '#22c55e', '#f59e0b', '#3b82f6']; const yaw = Math.atan2(sp.fx, sp.fz);
      for (let i = 0; i < 4; i++) { const k = i * 3.2 - 4.8; o.position.set(sp.x + sp.fx * k, .45, sp.z + sp.fz * k); o.rotation.set(0, yaw, 0); o.updateMatrix(); tab.setMatrixAt(i, o.matrix); o.position.y = 2.1; o.rotation.x = .12; o.updateMatrix(); aw.setMatrixAt(i, o.matrix); aw.setColorAt(i, new THREE.Color(cols[i])); o.rotation.x = 0;
        for (const dx of [-1, 1]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 2.1, 5), new THREE.MeshStandardMaterial({ color: '#555' })); pole.position.set(sp.x + sp.fx * k + sp.fx * dx * 1.1 + sp.rx * .5, 1.05, sp.z + sp.fz * k + sp.fz * dx * 1.1 + sp.rz * .5); sc.add(pole); }
        for (let j = 0; j < 3; j++) { const f = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), new THREE.MeshStandardMaterial({ color: ['#ef4444', '#f59e0b', '#84cc16'][(i + j) % 3] })); f.position.set(sp.x + sp.fx * (k + j * .5 - .5), 1.05, sp.z + sp.fz * (k + j * .5 - .5)); sc.add(f); } }
      tab.frustumCulled = aw.frustumCulled = false; sc.add(tab, aw); this.stalls = { x: sp.x, z: sp.z, fx: sp.fx, fz: sp.fz, rx: sp.rx, rz: sp.rz };
    }
    // otobüs durağı (Orhan Sk. batı, güney kaldırım)
    const bs = sidewalkSpot(-48, 14.5, 1, .2);
    if (bs) { const yaw = Math.atan2(bs.fx, bs.fz); const gr = new THREE.Group(); gr.position.set(bs.x + bs.rx * .6, 0, bs.z + bs.rz * .6); gr.rotation.y = yaw; sc.add(gr);
      const mk = (w: number, h: number, d: number, c: string, x: number, y: number, z: number, op = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, transparent: op < 1, opacity: op })); m.position.set(x, y, z); gr.add(m); return m; };
      mk(3.2, .1, 1.3, '#c8202f', 0, 2.5, 0); mk(.08, 2.5, .08, '#444', -1.5, 1.25, .5); mk(.08, 2.5, .08, '#444', 1.5, 1.25, .5); mk(3.0, 1.8, .05, '#9fd3e6', 0, 1.4, .55, .45); mk(.5, .5, .06, '#1d4ed8', 1.8, 2.6, 0); mk(2.0, .08, .4, '#6b4a2b', 0, .5, .3);
      this.stops.push({ x: bs.x, z: bs.z, ri: bs.ri }); this.busStop = { x: bs.x - bs.rx * 0, z: bs.z, fx: bs.fx, fz: bs.fz, rx: bs.rx, rz: bs.rz, ri: bs.ri }; }
  }
  private stalls: { x: number; z: number; fx: number; fz: number; rx: number; rz: number } | null = null;
  private busStop: { x: number; z: number; fx: number; fz: number; rx: number; rz: number; ri: number } | null = null;
  // ---------- kuşlar ve kediler ----------
  private buildPigeons() {
    const fl: [number, number, number][] = [[-10, 12, 1], [15, 22, 1], [150, 28, 1], [-95, -42, 1], [195, -50, 1], [60, 20, 1]]; let n = 0;
    this.pigM = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 6, 5).scale(1, 1, 1.5), new THREE.MeshStandardMaterial({ color: '#8a9099' }), 40); this.wingM = new THREE.InstancedMesh(new THREE.BoxGeometry(.55, .02, .18), new THREE.MeshStandardMaterial({ color: '#b6bcc6' }), 40);
    for (const [x, z, sd] of fl) { const s = sidewalkSpot(x, z, sd, 1.5) ?? sidewalkSpot(x, z, -sd, 1.5); if (!s) continue; for (let i = 0; i < 4; i++) this.pigeons.push({ hx: s.x + R(-1.5, 1.5), hz: s.z + R(-1.5, 1.5), x: 0, y: 0, z: 0, vx: 0, vz: 0, st: 0, t: 0, ph: R(0, 6) }), n++; }
    for (const p of this.pigeons) { p.x = p.hx; p.z = p.hz; }
    this.pigM.frustumCulled = this.wingM.frustumCulled = false; this.pigM.count = this.wingM.count = this.pigeons.length; this.scene.add(this.pigM, this.wingM);
  }
  private buildCats() {
    for (const [x, z] of [[-18, 20], [120, 24], [160, 40], [22, 19], [-45, 19], [40, 24], [-80, 23]] as [number, number][]) {
      const s = sidewalkSpot(x, z, 1, 1.2); if (!s) continue; const g = new THREE.Group(); const c = pick(['#d0883a', '#555', '#e5e7eb']); const mm = new THREE.MeshStandardMaterial({ color: c });
      const add = (w: number, h: number, d: number, px: number, py: number, pz: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mm); m.position.set(px, py, pz); g.add(m); return m; };
      add(.2, .2, .45, 0, .22, 0); add(.17, .16, .16, 0, .34, .26); add(.04, .07, .04, -.06, .45, .26); add(.04, .07, .04, .06, .45, .26); const tail = add(.05, .05, .35, 0, .3, -.35); tail.rotation.x = .5;
      g.position.set(s.x, 0, s.z); this.scene.add(g); this.cats.push({ hurt: false, brave: Math.random() < .35, carry: false, limp: 0, fx: null, g, x: s.x, z: s.z, hx: s.x, hz: s.z, tx: s.x, tz: s.z, wait: R(1, 4), flee: 0, tail });
    }
  }
  // ---------- yaya oluşturma ----------
  private mk(kind: string): Ped {
    const kid = kind === 'kid', old = kind === 'elder';
    const o = pick(OUTFITS);
    const p: Ped = { lth: new THREE.Color(o[2]), bw: kid ? R(.95, 1.05) : old ? R(.95, 1.12) : R(.9, 1.12), hatOn: old ? Math.random() < .6 : kind === 'sweeper' || Math.random() < .12, x: 0, z: 0, yaw: R(0, 6.28), s: kid ? R(.6, .7) : old ? R(.88, .95) : R(.9, 1.08), speed: kid ? R(1.5, 2.1) : old ? R(.7, .95) : kind === 'jogger' ? R(3, 3.6) : R(1.2, 1.7), kind, mode: 'road', shirt: new THREE.Color(Math.random() < .8 ? o[0] : pick(SHIRTS)), pants: new THREE.Color(Math.random() < .85 ? o[1] : pick(PANTS)), skin: new THREE.Color(pick(SKINS)), hair: new THREE.Color(old ? '#dcdcdc' : pick(HAIRS)), bagC: new THREE.Color(pick(SHIRTS)),
      ri: 0, seg: 0, t: 0, dir: 1, side: Math.random() < .5 ? 1 : -1, off: 0, wp: [], wi: 0, die: false, set: '', expire: 0, phase: R(0, 6), fall: 0, hop: 0, hx: 0, hz: 0, wave: 0, wait: 0, dodge: 0, sayCd: R(3, 12), greetCd: 0,
      distracted: kind === 'phone' || kid, face: 0, gest: R(0, 6), lean: old ? .14 : 0, acc: kind === 'elder' ? 'cane' : kind === 'shopper' ? 'bags' : kind === 'dogwalker' ? 'dog' : kind === 'simit' ? 'tray' : kind === 'sweeper' ? 'broom' : kind === 'phone' ? 'phone' : 'none', px: 0, pz: 0, fast: false };
    if (kind === 'sweeper') { p.shirt.set('#f97316'); p.pants.set('#1f3a5f'); p.hair.set('#f97316'); p.speed = .5; } if (kind === 'simit') { p.shirt.set('#fafafa'); p.speed = .6; } if (kind === 'jogger') p.shirt.set(pick(['#22d3ee', '#a3e635', '#fb7185']));
    return p;
  }
  private randKind() {
    const r = Math.random(); if (r < .36) return 'adult'; if (r < .5) return 'kid'; if (r < .6) return 'elder'; if (r < .74) return 'shopper'; if (r < .83) return 'phone'; if (r < .88) return 'dogwalker'; if (r < .92) return 'jogger';
    if (r < .95 && this.sweepers < 2) return 'sweeper'; if (r < .98) return 'simit'; return 'adult';
  }
  private placeOnRoad(p: Ped, x: number, z: number) {
    const n = nearSeg(x, z, 45); if (!n) return false; const r = roads[n.ri]; p.ri = n.ri; p.seg = n.seg; p.t = n.t; p.dir = Math.random() < .5 ? 1 : -1; p.off = r.off * p.side;
    const q = this.roadPos(p); if (this.world.blocked(q.x, q.z, .3)) return false; p.x = q.x; p.z = q.z; return true;
  }
  private roadPos(p: Ped) { const r = roads[p.ri], a = r.p[p.seg], b = r.p[p.seg + 1], L = r.len[p.seg] || 1, fx = (b[0] - a[0]) / L, fz = (b[1] - a[1]) / L, o = r.off * p.side; return { x: a[0] + (b[0] - a[0]) * p.t - fz * o, z: a[1] + (b[1] - a[1]) * p.t + fx * o }; }
  add(p: Ped) { if (this.peds.length >= MAXP) return null; if (p.kind === 'sweeper') this.sweepers++; this.peds.push(p); return p; }
  private spawnRandom(minD: number) {
    for (let tries = 0; tries < 6; tries++) {
      let x: number, z: number;
      const hs = HOT.filter(h => Math.hypot(h.x - this.px, h.z - this.pz) < 170);
      if (Math.random() < .3) { const a = R(0, 6.28), d = R(minD, 75); x = this.px + Math.cos(a) * d; z = this.pz + Math.sin(a) * d; }
      else if (hs.length && Math.random() < .7) { let tw = 0; for (const h of hs) tw += h.w; let r = Math.random() * tw, h = hs[0]; for (const q of hs) { r -= q.w; if (r <= 0) { h = q; break; } } const a = R(0, 6.28), d = R(0, 45); x = h.x + Math.cos(a) * d; z = h.z + Math.sin(a) * d; }
      else { const a = R(0, 6.28), d = R(minD, 150); x = this.px + Math.cos(a) * d; z = this.pz + Math.sin(a) * d; }
      const dd = Math.hypot(x - this.px, z - this.pz); if (dd < minD || dd > 175) continue;
      const p = this.mk(this.randKind()); if (!this.placeOnRoad(p, x, z)) continue; return this.add(p);
    }
    return null;
  }
  // ---------- sahne setleri (oyuncu yaklaşınca oluşur) ----------
  private SETS = [
    { id: 'foot', x: 167, z: 30, r: 150 }, { id: 'stall', x: 62, z: 17, r: 140 }, { id: 'chat1', x: -30, z: 20, r: 120 }, { id: 'chat2', x: 14, z: 22, r: 120 }, { id: 'bench', x: 30, z: 14, r: 150 },
    { id: 'busstop', x: -48, z: 19, r: 150 }, { id: 'mosque', x: -92, z: -47, r: 130 }, { id: 'hal', x: 197, z: -55, r: 120 },
  ];
  private spawnSet(id: string) {
    const A = (kind: string, x: number, z: number, mode: Mode, extra: Partial<Ped> = {}) => { const p = this.mk(kind); p.x = x; p.z = z; p.mode = mode; p.set = id; Object.assign(p, extra); return this.add(p); };
    if (id === 'foot') { const f = sidewalkSpot(167, 30, 1, 6); const cx = f ? f.x : 167, cz = f ? f.z : 30; this.ballP = { x: cx, z: cz, tx: cx, tz: cz, sx: cx, sz: cz }; this.ballT = 0;
      for (let i = 0; i < 5; i++) A('kid', cx + R(-4, 4), cz + R(-4, 4), 'wp', { wp: [[cx, cz]], face: i, speed: R(2.2, 3), distracted: true, shirt: new THREE.Color(i < 3 ? '#ef4444' : '#3b82f6') }); }
    else if (id === 'stall' && this.stalls) { const s = this.stalls; for (let i = 0; i < 4; i++) A('adult', s.x + s.fx * (i * 3.2 - 4.8) + s.rx * 1.3, s.z + s.fz * (i * 3.2 - 4.8) + s.rz * 1.3, 'stand', { yaw: Math.atan2(-s.rx, -s.rz), shirt: new THREE.Color('#fafafa'), acc: 'none' });
      for (let i = 0; i < 6; i++) { const x = s.x + s.fx * R(-6, 6) + s.rx * R(2, 4), z = s.z + s.fz * R(-6, 6) + s.rz * R(2, 4); A(Math.random() < .5 ? 'shopper' : 'elder', x, z, 'wp', { wp: [[s.x + s.fx * R(-6, 6) + s.rx * R(2, 4), s.z + s.fz * R(-6, 6) + s.rz * R(2, 4)], [s.x + s.fx * R(-6, 6) + s.rx * R(2, 4), s.z + s.fz * R(-6, 6) + s.rz * R(2, 4)]], wait: R(0, 3) }); } }
    else if (id === 'chat1' || id === 'chat2' || id === 'mosque' || id === 'hal') { const g = HOT.find(h => Math.hypot(h.x - (this.SETS.find(s => s.id === id)!.x), h.z - this.SETS.find(s => s.id === id)!.z) < 5); const base = this.SETS.find(s => s.id === id)!; const sp = sidewalkSpot(base.x, base.z, id === 'chat2' ? -1 : 1, 1.2); if (!sp) return;
      const n = id === 'mosque' ? 5 : id === 'hal' ? 4 : 3; for (let i = 0; i < n; i++) { const a = i / n * 6.28; const x = sp.x + Math.cos(a) * 1.0, z = sp.z + Math.sin(a) * 1.0; A(id === 'hal' ? 'adult' : pick(['adult', 'elder', 'shopper']), x, z, 'stand', { yaw: Math.atan2(sp.x - x, sp.z - z), face: Math.atan2(sp.x - x, sp.z - z) }); } void g; }
    else if (id === 'bench') for (const b of this.benches) { if (Math.hypot(b.x - this.px, b.z - this.pz) > 150) continue; for (const k of [-.4, .4]) if (Math.random() < .75) A(pick(['elder', 'adult', 'phone']), b.x + Math.cos(b.yaw) * k, b.z - Math.sin(b.yaw) * k, 'sit', { yaw: b.yaw, speed: 0 }); }
    else if (id === 'busstop' && this.busStop) { const b = this.busStop; for (let i = 0; i < 4; i++) A(pick(['adult', 'phone', 'shopper', 'kid']), b.x + b.fx * (i - 1.5) * .9 + b.rx * .5, b.z + b.fz * (i - 1.5) * .9 + b.rz * .5, 'stand', { yaw: Math.atan2(-b.rx, -b.rz) + R(-.3, .3), set: 'busstop' }); }
  }
  // ---------- olaylar ----------
  private veh(kind: VehKind) { const l = this.vpool.get(kind) ?? []; this.vpool.set(kind, l); let v = l.find(x => !this.vehicles.includes(x)); if (!v) { v = new Vehicle(kind, false, this.scene); v.ai = true; l.push(v); } v.group.visible = true; return v; }
  private roadPath(kind: 'main' | 'any', minLen = 260, reverse = Math.random() < .5) {
    const cand: number[] = []; roads.forEach((r, i) => { if (kind === 'main' ? r.w >= 11 : r.w >= 8) { if (r.p.some(q => Math.hypot(q[0] - this.px, q[1] - this.pz) < 120)) cand.push(i); } });
    if (!cand.length) return null; const ri = pick(cand), r = roads[ri]; let near = 0, bd = 1e9; r.p.forEach((q, i) => { const d = Math.hypot(q[0] - this.px, q[1] - this.pz); if (d < bd) { bd = d; near = i; } });
    let pts: [number, number][] = []; for (let i = 0; i < r.p.length; i++) if (Math.hypot(r.p[i][0] - this.px, r.p[i][1] - this.pz) < 360) pts.push(r.p[i]); if (pts.length < 2) return null; void near; if (reverse) pts = pts.reverse();
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return len < minLen * .6 ? null : { pts, r };
  }
  private launch(kind: VehKind, pts: [number, number][], sp: number, w: number, delay = 0, extra: Partial<Mover> = {}) {
    const v = this.veh(kind); const m: Mover = { v, pts, i: 0, sp, stops: [], stopT: 0, honk: 0, lane: w / 4, kind, delay, done: false, seg0: 0, dist: 0, ...extra };
    const f = this.dirAt(m, 0); v.place(pts[0][0] - f.fz * -m.lane * -1, pts[0][1], Math.atan2(f.fx, f.fz)); v.v = 0; v.group.visible = delay <= 0; if (delay <= 0) this.vehicles.push(v); this.movers.push(m); return m;
  }
  private dirAt(m: Mover, i: number) { const a = m.pts[Math.min(i, m.pts.length - 2)], b = m.pts[Math.min(i + 1, m.pts.length - 1)]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { fx: (b[0] - a[0]) / L, fz: (b[1] - a[1]) / L, L }; }
  trigger(name: string) {
    const cx = this.px, cz = this.pz;
    if (name === 'wedding') { const rp = this.roadPath('main'); if (!rp) return false; for (let i = 0; i < 4; i++) this.launch('wcar', rp.pts, 9, rp.r.w, i * 1.1, { honk: 1 }); this.news('💍 Mahallede: Kükürtlü\'de düğün konvoyu korna çalarak geçiyor!'); return true; }
    if (name === 'garbage') { const rp = this.roadPath('any'); if (!rp) return false; this.launch('garbage', rp.pts, 4.5, rp.r.w, 0, { stops: [.25, .5, .75] }); this.news('🚛 Mahallede: çöp kamyonu sokakları temizliyor.'); return true; }
    if (name === 'moto') { const rp = this.roadPath('main'); if (!rp) return false; this.launch('moto', rp.pts, 14, rp.r.w); this.news('🛵 Mahallede: kurye motoru hızla geçti, yayalar kenara çekildi!'); return true; }
    if (name === 'icecream') { const rp = this.roadPath('any'); if (!rp) return false; this.launch('icecream', rp.pts, 5, rp.r.w, 0, { stops: [.45] }); this.news('🍦 Mahallede: dondurma arabası geldi, çocuklar toplanıyor!'); return true; }
    if (name === 'ezan') { let best: { x: number; z: number; n: string } | null = null, bd = 1e9; for (const b of GEO.bld) if (b.m) { const xs = b.p.map(p => p[0]), zs = b.p.map(p => p[1]); const x = xs.reduce((a, c) => a + c, 0) / xs.length, z = zs.reduce((a, c) => a + c, 0) / zs.length, d = Math.hypot(x - cx, z - cz); if (d < bd) { bd = d; best = { x, z, n: b.n ?? 'Cami' }; } }
      if (!best || bd > 420) return false; const sp = sidewalkSpot(best.x, best.z, 1, 1); if (!sp) return false; let k = 0; for (let i = 0; i < 12; i++) { const p = this.mk(pick(['adult', 'adult', 'elder', 'kid', 'elder'])); p.shirt.set(pick(['#f5f5f4', '#e7e5e4', '#cbd5e1', '#78716c'])); p.ri = sp.ri; p.seg = sp.seg; p.t = sp.t; p.dir = Math.random() < .5 ? 1 : -1; p.side = Math.random() < .5 ? 1 : -1; p.off = roads[p.ri].off * p.side; p.x = sp.x + R(-2, 2); p.z = sp.z + R(-2, 2); p.expire = 60; if (this.add(p)) k++; }
      this.news('🕌 Mahallede: ' + best.n + ' çıkışı, cemaat sokağa döküldü.'); return k > 0; }
    if (name === 'bus') { const b = this.busStop; if (!b) return false; const r = roads[b.ri]; const west = roads.filter(q => q.n === r.n); const pts: [number, number][] = []; for (const q of west.sort((a, c) => a.p[0][0] - c.p[0][0])) for (const pt of q.p) pts.push(pt); pts.sort((a, c) => a[0] - c[0]);
      if (pts.length < 2) return false; let stopI = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.abs(p[0] - b.x); if (d < bd) { bd = d; stopI = i; } }); void stopI; const east = Math.random() < .8; const path = east ? pts : [...pts].reverse(); let tot = 0, at = 0; for (let i = 1; i < path.length; i++) { const L = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); if (east && path[i - 1][0] <= b.x) at = tot + L * Math.max(0, Math.min(1, (b.x - path[i - 1][0]) / (path[i][0] - path[i - 1][0] || 1))); tot += L; }
      this.launch('bus', path, 8, 8.5, 0, { stops: east ? [at / tot] : [], busStop: 1 }); this.news('🚌 Mahallede: Kükürtlü otobüsü durakta, yolcular bekliyor.'); return true; }
    return false;
  }
  private updateMovers(dt: number, ctx: LifeCtx) {
    for (let k = this.movers.length - 1; k >= 0; k--) {
      const m = this.movers[k], v = m.v;
      if (m.delay > 0) { m.delay -= dt; if (m.delay <= 0) { v.group.visible = true; this.vehicles.push(v); } else continue; }
      let L = 0; for (let i = 1; i < m.pts.length; i++) L += Math.hypot(m.pts[i][0] - m.pts[i - 1][0], m.pts[i][1] - m.pts[i - 1][1]);
      const f = this.dirAt(m, m.i); let wantSp = m.sp;
      if (m.stopT > 0) { m.stopT -= dt; wantSp = 0; if (m.stopT <= 0 && m.kind === 'bus') this.leaveBus(); }
      else for (const s of m.stops) { const sd = s * L - m.dist; if (sd > -1 && sd < 18 && !(m.sd ??= new Set()).has(s)) { wantSp = Math.max(1.2, m.sp * sd / 18); if (sd < 1.5) { m.sd!.add(s); m.stopT = m.kind === 'bus' ? 11 : m.kind === 'icecream' ? 14 : 3; wantSp = 0; if (m.kind === 'bus') this.boardBus(m); if (m.kind === 'icecream') this.kidsAround(v.x, v.z); } } }
      const ax = v.x + f.fx * (4 + v.len / 2), az = v.z + f.fz * (4 + v.len / 2); let blk = false;
      for (const o of this.vehicles) if (o !== v && Math.hypot(o.x - ax, o.z - az) < 3.6) { blk = true; break; }
      if (!blk && Math.hypot(ctx.px - ax, ctx.pz - az) < 3.2) blk = true; if (!blk) for (const p of this.peds) if (p.fall <= 0 && Math.hypot(p.x - ax, p.z - az) < 1.6) { blk = true; break; }
      m.sp0 = m.sp0 ?? 0; m.sp0 += ((blk ? 0 : wantSp) - m.sp0) * Math.min(1, dt * (blk ? 5 : 1.6));
      const adv = m.sp0 * dt; m.dist += adv; let rem = adv; while (rem > 0 && m.i < m.pts.length - 1) { const d = this.dirAt(m, m.i); const sl = Math.hypot(m.pts[m.i + 1][0] - m.pts[m.i][0], m.pts[m.i + 1][1] - m.pts[m.i][1]); const left = sl * (1 - m.seg0); if (rem < left) { m.seg0 += rem / sl; rem = 0; } else { rem -= left; m.i++; m.seg0 = 0; } void d; }
      if (m.i >= m.pts.length - 1) { m.done = true; }
      else { const a = m.pts[m.i], b = m.pts[m.i + 1], d = this.dirAt(m, m.i); const x = a[0] + (b[0] - a[0]) * m.seg0, z = a[1] + (b[1] - a[1]) * m.seg0; v.x = x - d.fz * m.lane; v.z = z + d.fx * m.lane; let dh = Math.atan2(d.fx, d.fz) - v.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); v.h += dh * Math.min(1, dt * 5); v.v = m.sp0; v.sync();
        for (const w of v.body.children) if (w instanceof THREE.Group) w.children[0].rotation.x += m.sp0 * dt / .36; }
      const dp = Math.hypot(v.x - ctx.px, v.z - ctx.pz);
      if (m.honk && dp < 55) { m.honk -= dt; if (m.honk <= 0) { m.honk = 1; if (m.sp0 > 3 && Math.random() < .35) this.sfx('horn'); } }
      if (m.kind === 'moto' || m.kind === 'wcar') for (const p of this.peds) if (p.fall <= 0 && p.hop <= 0 && Math.hypot(p.x - v.x, p.z - v.z) < 6 && !p.distracted) this.hopAway(p, v.x, v.z, null);
      if (m.done || dp > 520) { v.group.visible = false; const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); this.movers.splice(k, 1); }
    }
  }
  private boardBus(m: Mover) { void m; const b = this.busStop; if (!b) return; for (const p of this.peds) if (p.set === 'busstop') { p.mode = 'wp'; p.wp = [[b.x + b.rx * -1.5 + b.fx * 3, b.z + b.rz * -1.5 + b.fz * 3]]; p.die = true; p.speed = 1.6; p.wait = R(0, 1.5); p.distracted = true; } }
  private leaveBus() { /* yolcular bindi */ }
  private kidsAround(x: number, z: number) { for (let i = 0; i < 5; i++) { const p = this.mk('kid'); const a = R(0, 6.28); p.x = x + Math.cos(a) * 14; p.z = z + Math.sin(a) * 14; p.mode = 'wp'; p.wp = [[x + R(-2.5, 2.5) + 2.5, z + R(-2.5, 2.5)]]; p.die = false; p.speed = R(2, 2.6); p.expire = 40; p.distracted = true; if (this.add(p)) p.set = ''; } }
  // ---------- tepkiler ----------
  hopAway(p: Ped, fx: number, fz: number, say: string[] | null = SCARE) { if (p.fall > 0 || p.hop > 0) return; let dx = p.x - fx, dz = p.z - fz; const l = Math.hypot(dx, dz) || 1; p.hx = dx / l; p.hz = dz / l; p.hop = .55; p.dodge = 4; if (say && Math.random() < .5) this.say(p, pick(say), 1.5); }
  scare(x: number, z: number, r: number) { for (const p of this.peds) if (Math.hypot(p.x - x, p.z - z) < r) this.hopAway(p, x, z); for (const c of this.cats) if (Math.hypot(c.x - x, c.z - z) < r) c.flee = 3; for (const g of this.pigeons) if (Math.hypot(g.x - x, g.z - z) < r) this.flush(g, x, z); }
  say(who: { x: number; z: number; s?: number }, text: string, dur = 2.8) {
    let b = this.bubs.find(q => q.t <= 0); if (!b) return; if (this.bubs.some(q => q.t > 0 && q.who === who)) return; const o = bubbleTex(text); const m = b.s.material as THREE.SpriteMaterial; m.map = o.t; m.needsUpdate = true; b.s.scale.set(.5 * o.a * 1.6, .5 * 1.6, 1); b.who = who; b.t = dur; b.s.visible = true;
  }
  /** araç kedilere çarptı mı? (yaralı olmayan, taşınmayan) */
  catsNear(x: number, z: number, r: number) { return this.cats.filter(c => !c.hurt && !c.carry && Math.abs(c.x - x) < r && Math.abs(c.z - z) < r); }
  hurtCat(c: Cat) {
    c.hurt = true; c.flee = 0; this.say(c, 'Miyav!', 2.5);
    const fx = new THREE.Group();
    const band = new THREE.Mesh(new THREE.BoxGeometry(.26, .07, .2), new THREE.MeshStandardMaterial({ color: '#fff7e6' })); band.position.set(0, .47, .26); band.rotation.z = .3; fx.add(band);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(.12, .075, .04), new THREE.MeshStandardMaterial({ color: '#f9a8d4' })); cross.position.set(0, .475, .36); cross.rotation.z = .3; fx.add(cross);
    for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.OctahedronGeometry(.07), new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: .6 })); const a = i / 3 * 6.28; st.position.set(Math.cos(a) * .3, .72, .1 + Math.sin(a) * .3); fx.add(st); }
    c.g.add(fx); c.fx = fx; c.g.rotation.z = 0;
  }
  healCat(c: Cat) { c.hurt = false; if (c.fx) { c.g.remove(c.fx); c.fx = null; } c.g.rotation.z = 0; this.say(c, 'Miyav! 💖', 3); }
  placeCat(c: Cat, x: number, z: number) { c.x = x; c.z = z; c.g.position.set(x, 0, z); c.g.visible = true; }
  /** test: kediyi oyuncunun önüne koy */
  catAhead(x: number, z: number, h: number, d = 9) { const c = this.cats[0]; this.placeCat(c, x + Math.sin(h) * d, z + Math.cos(h) * d); c.brave = true; c.flee = 0; c.wait = 30; return c; }
  hit(p: Ped) { if (p.fall > 0) return; p.fall = 2.6; p.hop = 0; this.say(p, 'Ayy!', 1.4); }
  /** araç çevresindeki yayalar (çarpma testi için) */
  near(x: number, z: number, r: number) { const out: { x: number; z: number; hit: () => void }[] = []; for (const p of this.peds) if (p.fall <= 0 && Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) out.push({ x: p.x, z: p.z, hit: () => this.hit(p) }); return out; }
  anyNear(x: number, z: number, r: number) { for (const p of this.peds) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) return true; return false; }
  /** test yardımcısı: oyuncunun önüne yaya koy */
  spawnAhead(x: number, z: number, h: number, n = 3) { for (let i = 0; i < n; i++) { const p = this.mk('adult'); p.mode = 'stand'; p.x = x + Math.sin(h) * (12 + i * 5) + Math.cos(h) * R(-.5, .5); p.z = z + Math.cos(h) * (12 + i * 5); p.distracted = true; p.set = 'test'; this.add(p); } }
  private flush(g: Pigeon, fx: number, fz: number) { if (g.st !== 0) return; let dx = g.x - fx, dz = g.z - fz; const l = Math.hypot(dx, dz) || 1; g.vx = dx / l * R(3, 6) + R(-1, 1); g.vz = dz / l * R(3, 6) + R(-1, 1); g.st = 1; g.t = 0; g.y = .1; }
  // ---------- ana güncelleme ----------
  private lastCtx: LifeCtx = { px: 0, pz: 0, driving: null, outside: true, foot: 0 };
  /** test: araç olaylarını hızlı ilerlet */
  skip(sec: number) { for (let i = 0; i < sec * 10; i++) this.updateMovers(.1, this.lastCtx); }
  update(dt: number, time: number, ctx: LifeCtx) {
    this.lastCtx = ctx;
    const t0 = performance.now(); this.px = ctx.px; this.pz = ctx.pz; this.tm = time;
    this.group.visible = ctx.outside; if (!ctx.outside) { for (const b of this.bubs) { b.s.visible = false; } this.pigM.visible = this.wingM.visible = false; return; } this.pigM.visible = this.wingM.visible = true;
    // dolum / yok etme
    let spawned = 0; const want = Math.min(this.target, MAXP - 12);
    while (this.peds.filter(p => !p.set).length < want && spawned < (this.fillBoost > 0 ? 8 : 1)) { if (!this.spawnRandom(this.fillBoost > 0 ? 8 : 32)) break; spawned++; }
    if (this.fillBoost > 0) this.fillBoost -= dt;
    for (const s of this.SETS) { const d = Math.hypot(s.x - ctx.px, s.z - ctx.pz), on = this.sets.has(s.id); if (!on && d < s.r) { this.sets.add(s.id); this.spawnSet(s.id); } else if (on && d > s.r + 60) { this.sets.delete(s.id); this.removeWhere(p => p.set === s.id || (s.id === 'busstop' && p.set === 'busstop')); } }
    let removed = 0; for (let i = this.peds.length - 1; i >= 0 && removed < 3; i--) { const p = this.peds[i]; if (p.set === 'test') continue; const d = Math.hypot(p.x - ctx.px, p.z - ctx.pz); if (!p.set && d > 190) { this.drop(i); removed++; } }
    // olay zamanlayıcıları
    this.evT -= dt; if (this.evT <= 0) { this.evT = R(40, 75); const e = pick(['wedding', 'garbage', 'moto', 'icecream', 'ezan', 'garbage', 'moto', 'wedding']); this.trigger(e); }
    this.busT -= dt; if (this.busT <= 0) { this.busT = R(75, 110); if (Math.hypot(this.busStop?.x ?? 1e9 - ctx.px, (this.busStop?.z ?? 1e9) - ctx.pz) < 260) this.trigger('bus'); }
    this.updateMovers(dt, ctx);
    // yayaları güncelle
    const v = ctx.driving, vsp = v ? Math.abs(v.v) : ctx.foot; const vfx = v ? Math.sin(v.h) : 0, vfz = v ? Math.cos(v.h) : 0;
    for (let i = this.peds.length - 1; i >= 0; i--) { const p = this.peds[i]; if (this.step(p, dt, ctx, v, vsp, vfx, vfz)) this.drop(i); }
    this.updateAnimals(dt, ctx, v, vsp); this.updateBubbles(dt); this.writeMatrices(dt, time);
    const ms = performance.now() - t0; this.stats.n = this.peds.length; this.stats.upd += (ms - this.stats.upd) * .05; this.stats.max = Math.max(this.stats.max * .995, ms);
  }
  private drop(i: number) { const p = this.peds[i]; if (p.kind === 'sweeper') this.sweepers--; this.peds.splice(i, 1); }
  private removeWhere(f: (p: Ped) => boolean) { for (let i = this.peds.length - 1; i >= 0; i--) if (f(this.peds[i])) this.drop(i); }
  /** true => sil */
  private step(p: Ped, dt: number, ctx: LifeCtx, v: Vehicle | null, vsp: number, vfx: number, vfz: number): boolean {
    p.sayCd -= dt; p.dodge -= dt; p.greetCd -= dt; if (p.expire > 0) { p.expire -= dt; if (p.expire <= 0) return true; }
    const dx = p.x - ctx.px, dz = p.z - ctx.pz, d2 = dx * dx + dz * dz, d = Math.sqrt(d2);
    if (p.fall > 0) { p.fall -= dt; if (p.fall <= 0) this.say(p, pick(['İyiyim, iyiyim!', 'Yaa, dikkat!', 'Neyse ki bir şeyim yok']), 2.2); p.wave = 0; return false; }
    if (p.hop > 0) { p.hop -= dt; p.x += p.hx * 6 * dt; p.z += p.hz * 6 * dt; p.px = Math.max(0, p.hop / .55); p.phase += dt * 14; return false; }
    // yaklaşan araç / korna tepkisi
    if (v && vsp > 5 && p.dodge <= 0 && d < 10 && p.fall <= 0) { const rx = (p.x - v.x), rz = (p.z - v.z), L = Math.hypot(rx, rz) || 1; if ((rx * vfx + rz * vfz) / L > .35) { p.dodge = 3.5; if (!p.distracted && Math.random() < .65) { const side = (rx * vfz - rz * vfx) > 0 ? 1 : -1; this.hopAway(p, p.x - vfz * side * 3, p.z + vfx * side * 3); return false; } } }
    // selam
    if (d < 5 && p.greetCd <= 0 && p.wave <= 0 && p.mode !== 'sit' && ((!v && ctx.foot < 2) || (v && vsp < 4)) && Math.random() < dt * .8) { p.wave = 2.2; p.greetCd = 25; p.face = Math.atan2(-dx, -dz); const nearMarket = Math.hypot(p.x, p.z - 14) < 30; this.say(p, nearMarket && Math.random() < .5 ? 'Hayırlı işler Pehlivan!' : pick(GREET), 2.4); }
    if (p.wave > 0) { p.wave -= dt; if (p.mode === 'road' || p.mode === 'wp') { /* yürürken el sallar */ } }
    if (p.sayCd <= 0) { p.sayCd = R(9, 22); if (d < 24 && p.mode !== 'road' || (d < 14 && Math.random() < .4)) this.say(p, p.kind === 'simit' ? 'Sıcak simit!' : p.kind === 'kid' ? pick(['Hadi koş!', 'Anne bak!', 'Dondurma!']) : pick(CHAT), 3); }
    const mv = (tx: number, tz: number, sp: number, snap = false) => { const ddx = tx - p.x, ddz = tz - p.z, dd = Math.hypot(ddx, ddz); if (dd < .05) return dd; const st = Math.min(dd, sp * dt); p.x += ddx / dd * st; p.z += ddz / dd * st; if (snap || dd > .2) { let r = Math.atan2(ddx, ddz) - p.yaw; r = Math.atan2(Math.sin(r), Math.cos(r)); p.yaw += r * Math.min(1, dt * 8); } p.phase += dt * (3 + sp * 2.2); return dd; };
    if (p.mode === 'sit' || p.mode === 'stand') { if (p.wave > 0) { let r = p.face - p.yaw; r = Math.atan2(Math.sin(r), Math.cos(r)); p.yaw += r * Math.min(1, dt * 6); } else if (p.mode === 'stand' && p.set.startsWith('chat') ) { /* gruptakiler birbirine bakar */ } p.gest += dt; return false; }
    if (p.mode === 'wp') {
      if (p.set === 'foot' || p.face > 0 && p.set === 'foot') { const b = this.ballP; const dd = Math.hypot(b.x - p.x, b.z - p.z); if (dd > .9) mv(b.x, b.z, p.speed); else p.phase += dt * 2; return false; }
      if (p.wait > 0) { p.wait -= dt; return false; }
      const w = p.wp[p.wi % p.wp.length]; if (!w) return true; const dd = mv(w[0], w[1], p.speed); if (dd < .3) { if (p.die) return true; if (p.wp.length > 1) { p.wi++; p.wait = R(1, 4); } else p.wait = R(2, 6); if (p.set !== 'foot' && p.wp.length === 1 && !p.die) { p.wp = [[w[0] + R(-3, 3), w[1] + R(-3, 3)]]; } } return false;
    }
    // yol boyunca yürü
    const r = roads[p.ri]; if (p.wait > 0) { p.wait -= dt; return false; }
    const tgt = this.roadPos(p); const gap = Math.hypot(tgt.x - p.x, tgt.z - p.z);
    const f = gap > 1.2 ? Math.max(0, 1 - (gap - 1.2) / 2.5) : 1;
    mv(tgt.x, tgt.z, p.speed * (gap > 1.2 ? 1.5 : 1.0) * (gap > 1.2 ? 1 : 1));
    const seglen = r.len[p.seg] || 1; p.t += p.dir * p.speed * dt * f / seglen; const lastSeg = r.p.length - 2;
    if (p.t > 1 || p.t < 0) { const vi = p.t > 1 ? p.seg + 1 : p.seg; const q = r.p[vi]; const cands = (nodes.get(q[0].toFixed(1) + ',' + q[1].toFixed(1)) ?? []).filter(c => c[0] !== p.ri);
      if (cands.length && (Math.random() < .55 || vi === 0 || vi === lastSeg + 1)) { const c = cands[Math.floor(Math.random() * cands.length)]; const nr = roads[c[0]]; p.ri = c[0]; if (c[1] === 0) { p.seg = 0; p.t = 0; p.dir = 1; } else if (c[1] === nr.p.length - 1) { p.seg = nr.p.length - 2; p.t = 1; p.dir = -1; } else if (Math.random() < .5) { p.seg = c[1]; p.t = 0; p.dir = 1; } else { p.seg = c[1] - 1; p.t = 1; p.dir = -1; } if (Math.random() < .35) p.side = -p.side; }
      else if (p.t > 1) { if (p.seg < lastSeg) { p.seg++; p.t = 0; } else { p.dir = -1; p.t = 1; p.side = -p.side; } }
      else { if (p.seg > 0) { p.seg--; p.t = 1; } else { p.dir = 1; p.t = 0; p.side = -p.side; } }
      p.off = roads[p.ri].off * p.side; }
    return false;
  }
  private updateAnimals(dt: number, ctx: LifeCtx, v: Vehicle | null, vsp: number) {
    const fast = (v && vsp > 3) || (!v && ctx.foot > 4);
    for (const g of this.pigeons) {
      const d = Math.hypot(g.x - ctx.px, g.z - ctx.pz);
      if (g.st === 0) { g.ph += dt * 4; if (d < 4.5 && fast) this.flush(g, ctx.px, ctx.pz); for (const o of this.peds) if (o.hop > 0 && Math.hypot(o.x - g.x, o.z - g.z) < 2) { this.flush(g, o.x, o.z); break; } }
      else if (g.st === 1) { g.t += dt; g.x += g.vx * dt; g.z += g.vz * dt; g.y = Math.min(7, g.y + dt * 5); g.ph += dt * 30; if (g.t > 4) { g.st = 2; g.t = 0; } }
      else { const dx = g.hx - g.x, dz = g.hz - g.z, dd = Math.hypot(dx, dz); g.ph += dt * 22; if (dd < .6) { g.st = 0; g.x = g.hx; g.z = g.hz; g.y = 0; } else { const sp = Math.min(dd, 6 * dt); g.x += dx / dd * sp; g.z += dz / dd * sp; g.y = Math.max(0, Math.min(g.y, dd * .45)); } }
    }
    for (let i = 0; i < this.pigeons.length; i++) { const g = this.pigeons[i]; const fl = g.st !== 0; _p.set(g.x, g.y + .13 + (fl ? 0 : Math.max(0, Math.sin(g.ph)) * .03), g.z); _q.setFromAxisAngle(Y, g.st === 2 ? Math.atan2(g.hx - g.x, g.hz - g.z) : Math.atan2(g.vx || .001, g.vz || .001)); _s.set(1, 1, 1); _m.compose(_p, _q, _s); this.pigM.setMatrixAt(i, _m); _s.set(1, fl ? .2 + Math.abs(Math.sin(g.ph)) * 1.5 : 1, 1); _p.y += .05; _m.compose(_p, _q, _s); this.wingM.setMatrixAt(i, fl ? _m : _zero); }
    this.pigM.instanceMatrix.needsUpdate = this.wingM.instanceMatrix.needsUpdate = true;
    for (const c of this.cats) {
      if (c.carry) { c.g.visible = false; continue; }
      if (c.hurt) { c.g.visible = true; c.limp += dt; c.g.rotation.z = Math.sin(c.limp * 3) * .06; if (c.fx) c.fx.rotation.y += dt * 2.5; continue; }
      const d = Math.hypot(c.x - ctx.px, c.z - ctx.pz); if (d > 260) { c.g.visible = false; continue; } c.g.visible = true;
      if (((v && vsp > 3 && d < 7) || (!v && ctx.foot > 4 && d < 4)) && c.flee <= 0 && (c.brave ? Math.random() < .3 : true)) c.flee = 2.5;
      let sp = 0;
      if (c.flee > 0) { c.flee -= dt; const dx = c.x - ctx.px, dz = c.z - ctx.pz, l = Math.hypot(dx, dz) || 1; c.tx = c.x + dx / l * 4; c.tz = c.z + dz / l * 4; sp = 4.5; }
      else if (c.wait > 0) { c.wait -= dt; if (c.wait <= 0) { c.tx = c.hx + R(-5, 5); c.tz = c.hz + R(-5, 5); } if (d < 3.5 && Math.random() < dt * .3) this.say(c, 'Miyav!', 2); }
      else { const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz); if (l < .3) c.wait = R(3, 9); else sp = 1.1; }
      if (sp) { const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz) || 1, st = Math.min(l, sp * dt); c.x += dx / l * st; c.z += dz / l * st; let r = Math.atan2(dx, dz) - c.g.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); c.g.rotation.y += r * Math.min(1, dt * 8); }
      c.g.position.set(c.x, 0, c.z); c.tail.rotation.z = Math.sin(this.tm * (sp ? 8 : 2)) * .5;
    }
    // top
    if (this.sets.has('foot')) { this.ball.visible = true; const b = this.ballP; this.ballT -= dt;
      if (this.ballT <= 0) { this.ballT = R(1.2, 2.4); b.sx = b.x; b.sz = b.z; const c = this.SETS[0]; const f = sidewalkSpot(c.x, c.z, 1, 6); const cx = f ? f.x : c.x, cz = f ? f.z : c.z; b.tx = cx + R(-6, 6); b.tz = cz + R(-6, 6); }
      const k = 1 - Math.max(0, this.ballT) / 1.8; b.x += (b.tx - b.x) * Math.min(1, dt * 2.2); b.z += (b.tz - b.z) * Math.min(1, dt * 2.2); void k; this.ball.position.set(b.x, .22 + Math.abs(Math.sin(this.tm * 5)) * .25 * Math.min(1, Math.hypot(b.tx - b.x, b.tz - b.z) / 2), b.z); } else this.ball.visible = false;
  }
  private updateBubbles(dt: number) {
    for (const b of this.bubs) { if (b.t <= 0) { b.s.visible = false; continue; } b.t -= dt; if (!b.who) { b.t = 0; continue; } const p = b.who as Ped; b.s.position.set(p.x, (p.kind === 'kid' ? 1.9 : 2.5) * (p.s ?? 1) + .3, p.z); b.s.visible = b.t > 0 && Math.hypot(p.x - this.px, p.z - this.pz) < 40; }
  }
  // ---------- çizim: instanced matrisleri ----------
  private put(m: THREE.InstancedMesh, i: number, root: THREE.Matrix4, lx: number, ly: number, lz: number, rx = 0, sx = 1, sy = 1, sz = 1) {
    _q2.setFromAxisAngle(X, rx); _l.compose(_p.set(lx, ly, lz), _q2, _s.set(sx, sy, sz)); _t.multiplyMatrices(root, _l); m.setMatrixAt(i, _t);
  }
  private writeMatrices(_dt: number, time: number) {
    const P = this.parts, n = this.peds.length, root = _m; let bi = 0; const col = new THREE.Color();
    const M = this.model; const cnt = [0, 0];
    if (M && this.cam) { this.cam.updateMatrixWorld(); this.pm.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse); this.frus.setFromProjectionMatrix(this.pm); }
    const cx = this.cam ? this.cam.position.x : this.px, cz = this.cam ? this.cam.position.z : this.pz, LOD_D = 26;
    // model ölçüleri (yoksa kapsül yaya ölçüleri)
    const hr = M ? M.handR : null, hl = M ? M.handL : null;
    for (let i = 0; i < n; i++) {
      const p = this.peds[i]; let lay = 0, y = 0, sitY = 0, ax = 0, bx = 0, la = 0, lb = 0, lean = p.lean;
      const moving = p.mode === 'road' || p.mode === 'wp'; const sp = moving && p.wait <= 0 ? p.speed : 0;
      if (p.fall > 0) { const t = p.fall; lay = t > 2.2 ? -1.5 * (2.6 - t) / .4 : t > .5 ? -1.5 : -1.5 * t / .5; y = .2 * Math.min(1, lay / -1.5); }
      else if (p.hop > 0) { y = Math.sin(p.hop / .55 * Math.PI) * .7; la = Math.sin(p.phase) * .8; lb = -la; ax = -1.2; bx = -1.2; }
      else if (p.mode === 'sit') { sitY = M ? 0 : -.18; la = lb = -1.45; }
      else if (sp > .2) { const a = Math.min(1, sp / 2.2) * .75; const s = Math.sin(p.phase); la = s * a; lb = -s * a; ax = -s * a * .9; bx = s * a * .9; y = Math.abs(Math.cos(p.phase)) * .04 * Math.min(1, sp / 2); if (p.kind === 'jogger') lean = .2; }
      else { ax = Math.sin(p.gest * 1.5) * .05; }
      if (p.mode === 'stand' && p.set.startsWith('chat') ) { ax = -.9 + Math.sin(p.gest * 3) * .4; bx = Math.sin(p.gest * 2.1) * .2; }
      if (p.acc === 'phone' && p.fall <= 0) bx = -2.1; if (p.acc === 'cane' && p.fall <= 0) bx = -.3; if (p.acc === 'tray' || p.acc === 'broom') { ax = Math.min(ax, -.5); }
      if (p.wave > 0 && p.fall <= 0) { bx = -2.9 + Math.sin(time * 12) * .35; }
      if (p.kind === 'kid' && p.mode === 'stand' && p.set === 'chat') ax = -1;
      if (M && sp > .2) y *= .3; // modelin kendi yürüyüşünde kalça zaten iner-kalkar
      // kök matrisi
      _e.set(lay + lean, p.yaw, 0); _q.setFromEuler(_e); _p.set(p.x, y + sitY * p.s, p.z); _s.set(p.s * (M ? p.bw : 1), p.s, p.s * (M ? p.bw : 1)); root.compose(_p, _q, _s); const r = root;
      if (M) {
        // görünürlük + LOD
        let vis = true; if (this.cam) { this.sph.center.set(p.x, .9 * p.s, p.z); this.sph.radius = 1.4; vis = this.frus.intersectsSphere(this.sph); }
        if (vis) {
          const L = Math.hypot(p.x - cx, p.z - cz) < LOD_D ? 0 : 1, lod = M.lods[L], k = cnt[L]++;
          let fa: number = F.idle, fb: number = F.idle, bl = 0;
          if (p.fall > 0) { /* ayakta poz + devrilme */ }
          else if (p.hop > 0) { const t = (((p.phase / 6.2832) % 1) + 1) % 1 * RUN_N, i0 = Math.floor(t); fa = F.run + i0; fb = F.run + (i0 + 1) % RUN_N; bl = t - i0; }
          else if (p.mode === 'sit') fa = fb = F.sit;
          else if (sp > .2) { const run = p.kind === 'jogger' || sp > 2.4 || (p.kind === 'kid' && sp > 1.9), N = run ? RUN_N : WALK_N, base = run ? F.run : F.walk; const t = (((p.phase / 6.2832) % 1) + 1) % 1 * N, i0 = Math.floor(t); fa = base + i0; fb = base + (i0 + 1) % N; bl = t - i0; }
          else if (p.wave > 0) { fa = F.waveA; fb = F.waveB; bl = .5 + .5 * Math.sin(time * 12); }
          else if (p.acc === 'phone') fa = fb = F.phone;
          else if (p.mode === 'stand' && p.set.startsWith('chat')) { fa = F.idle; fb = F.talk; bl = .5 + .5 * Math.sin(p.gest * 2.2 + i); }
          else { fa = F.idle; fb = F.talk; bl = Math.max(0, Math.sin(p.gest * .7 + i)) * .15; }
          lod.mesh.setMatrixAt(k, r); lod.anim.setXYZ(k, fa, fb, bl);
          lod.shirt.setXYZ(k, p.shirt.r, p.shirt.g, p.shirt.b); lod.pants.setXYZ(k, p.pants.r, p.pants.g, p.pants.b); lod.leather.setXYZ(k, p.lth.r, p.lth.g, p.lth.b); lod.hair.setXYZ(k, p.hair.r, p.hair.g, p.hair.b);
        }
        P.hat.setMatrixAt(i, p.hatOn ? this.hatMat(r, p) : _zero);
      } else {
        this.put(P.body, i, r, 0, 1.0, 0); this.put(P.head, i, r, 0, 1.58, 0); this.put(P.legL, i, r, -.11, .62, 0, la); this.put(P.legR, i, r, .11, .62, 0, lb); this.put(P.armL, i, r, -.34, 1.28, 0, ax); this.put(P.armR, i, r, .34, 1.28, 0, bx); this.put(P.hat, i, r, 0, 1.73, 0, 0, 1, p.kind === 'elder' ? .5 : 1, 1);
      }
      // gölge (dönmez)
      _q.identity(); _p.set(p.x, .05, p.z); _s.set(p.s, 1, p.s); _t.compose(_p, _q, _s); P.shadow.setMatrixAt(i, _t);
      // aksesuarlar (modelde ellerin gerçek yerine göre)
      const sitting = p.mode === 'sit';
      const cxR = hr ? hr.x : .36, czR = hr ? hr.z + .1 : .16, hy = hr ? hr.y : .97;
      P.cane.setMatrixAt(i, p.acc === 'cane' ? this.mat(r, cxR * 1.05, hy - .45, czR + .08) : _zero);
      P.tray.setMatrixAt(i, p.acc === 'tray' ? this.mat(r, 0, M ? 1.8 : 2.0, 0) : _zero); P.pile.setMatrixAt(i, p.acc === 'tray' ? this.mat(r, 0, M ? 1.9 : 2.1, 0) : _zero);
      if (p.acc === 'bags' && !sitting) { this.put(P.bag, bi, r, hr ? hr.x * 1.08 : .42, hr ? hr.y - .2 : .55, hr ? hr.z + .03 : .05); col.copy(p.bagC); P.bag.setColorAt(bi, col); bi++; this.put(P.bag, bi, r, hl ? hl.x * 1.08 : -.42, hl ? hl.y - .2 : .55, hl ? hl.z + .03 : .05); P.bag.setColorAt(bi, col.offsetHSL(.3, 0, 0)); bi++; }
      if (p.acc === 'broom') { this.put(P.broomH, i, r, cxR, .7, .35, -.45); this.put(P.broomB, i, r, cxR, .06, .62); } else { P.broomH.setMatrixAt(i, _zero); P.broomB.setMatrixAt(i, _zero); }
      if (p.acc === 'dog') { const bob = Math.sin(p.phase * 2) * .03, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); _q.setFromAxisAngle(_p.set(0, 1, 0), p.yaw); _p.set(p.x + fx * 1.3 + fz * .45, .3 + bob, p.z + fz * 1.3 - fx * .45); _s.set(1, 1, 1); _t.compose(_p, _q, _s); P.dogB.setMatrixAt(i, _t); _p.set(p.x + fx * 1.62 + fz * .45, .42 + bob, p.z + fz * 1.62 - fx * .45); _t.compose(_p, _q, _s); P.dogH.setMatrixAt(i, _t); } else { P.dogB.setMatrixAt(i, _zero); P.dogH.setMatrixAt(i, _zero); }
      if (!M) { P.body.setColorAt(i, p.shirt); P.armL.setColorAt(i, p.shirt); P.armR.setColorAt(i, p.shirt); P.head.setColorAt(i, p.skin); P.legL.setColorAt(i, p.pants); P.legR.setColorAt(i, p.pants); }
      P.hat.setColorAt(i, M && p.kind !== 'sweeper' && p.kind !== 'elder' ? col.copy(p.shirt).offsetHSL(0, -.1, -.1) : p.kind === 'elder' && M ? col.set(p.hatOn && (i & 1) ? '#7a5a8a' : '#4a4038') : p.hair);
    }
    const BODY = ['body', 'head', 'legL', 'legR', 'armL', 'armR'];
    for (const k in P) { const m = P[k]; m.count = k === 'bag' ? bi : M && BODY.includes(k) ? 0 : n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (M) M.lods.forEach((l, j) => { l.mesh.count = cnt[j]; l.mesh.visible = cnt[j] > 0; l.mesh.instanceMatrix.needsUpdate = true; for (const a of [l.anim, l.shirt, l.pants, l.leather, l.hair]) a.needsUpdate = true; });
    this.lastCounts = cnt;
  }
  lastCounts = [0, 0];
  /** şapka/başörtüsü: modelin başına oturur */
  private hatMat(r: THREE.Matrix4, p: Ped) {
    const M = this.model!; const elder = p.kind === 'elder';
    _q2.identity(); _l.compose(_p.set(0, M.headY + (elder ? .25 : .27), .01), _q2, _s.set(elder ? 1.3 : 1.22, elder ? .95 : .7, elder ? 1.3 : 1.22)); return _t.multiplyMatrices(r, _l);
  }
  private mat(r: THREE.Matrix4, x: number, y: number, z: number) { _l.makeTranslation(x, y, z); return _t.multiplyMatrices(r, _l); }
}
