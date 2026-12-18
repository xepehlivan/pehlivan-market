// Mahalle detayları: dükkân vitrinleri + tabelalar + tenteler, balkonlar, çatı korkulukları / kırma çatılar, güneş enerjili su ısıtıcıları,
// kesikli şerit çizgileri, yaya geçitleri, bordürler, ağaçlar / banklar / çöp kutuları / babalar / otobüs durakları.
// Hepsi birleştirilmiş geometri ya da InstancedMesh: birkaç çizim çağrısı (mobil dostu).
import * as THREE from 'three';
import { GEO, NIGHT } from './city';
import type { World } from './world';
import { STATION, inRect, inNoDecor } from './places';
import { drivableAt } from './drivable';
import { manholeTexture, manholeAlpha } from './streetmat';

type P2 = [number, number];
const DETAIL_R = 360, BALC_R = 270;
// deterministik rastgele
let seed = 987654;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

class Geo {
  p: number[] = []; c: number[] = []; uv: number[] = [];
  private col = new THREE.Color();
  tri(a: number[], b: number[], c: number[], col: string | THREE.Color, ua: P2 = [0, 0], ub: P2 = [0, 0], uc: P2 = [0, 0]) {
    this.p.push(...a, ...b, ...c); if (typeof col === 'string') this.col.set(col); else this.col.copy(col);
    for (let i = 0; i < 3; i++) this.c.push(this.col.r, this.col.g, this.col.b); this.uv.push(...ua, ...ub, ...uc);
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: string | THREE.Color, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this.tri(a, b, c, col, [u0, v0], [u1, v0], [u1, v1]); this.tri(a, c, d, col, [u0, v0], [u1, v1], [u0, v1]);
  }
  /** yönlendirilmiş kutu: merkez (x,y,z), genişlik w (ux,uz yönü), derinlik d (nx,nz yönü), yükseklik h */
  box(x: number, y: number, z: number, w: number, h: number, d: number, ux: number, uz: number, col: string | THREE.Color) {
    const nx = -uz, nz = ux, hw = w / 2, hd = d / 2;
    const P = (a: number, b: number, yy: number) => [x + ux * a + nx * b, yy, z + uz * a + nz * b];
    const y0 = y - h / 2, y1 = y + h / 2;
    const c = [P(-hw, -hd, y0), P(hw, -hd, y0), P(hw, hd, y0), P(-hw, hd, y0), P(-hw, -hd, y1), P(hw, -hd, y1), P(hw, hd, y1), P(-hw, hd, y1)];
    this.quad(c[4], c[5], c[6], c[7], col); this.quad(c[0], c[1], c[5], c[4], col); this.quad(c[1], c[2], c[6], c[5], col);
    this.quad(c[2], c[3], c[7], c[6], col); this.quad(c[3], c[0], c[4], c[7], col);
  }
  mesh(m: THREE.Material, shadow = false) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.computeVertexNormals();
    const me = new THREE.Mesh(g, m); me.receiveShadow = true; me.castShadow = shadow; return me;
  }
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---------- yol ağı analizi ----------
interface Seg { ax: number; az: number; bx: number; bz: number; hw: number; w: number }
const segs: Seg[] = []; const sgrid = new Map<number, number[]>(); const SC = 20;
const sk = (i: number, j: number) => (i + 1000) * 4000 + (j + 1000);
for (const r of GEO.roads) for (let i = 1; i < r.p.length; i++) {
  const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]; const id = segs.push({ ax, az, bx, bz, hw: r.w / 2, w: r.w }) - 1;
  for (let a = Math.floor((Math.min(ax, bx) - 12) / SC); a <= Math.floor((Math.max(ax, bx) + 12) / SC); a++) for (let b = Math.floor((Math.min(az, bz) - 12) / SC); b <= Math.floor((Math.max(az, bz) + 12) / SC); b++) { const k = sk(a, b); let l = sgrid.get(k); if (!l) sgrid.set(k, l = []); l.push(id); }
}
function nearestSeg(x: number, z: number) {
  let best: { s: Seg; d: number; dx: number; dz: number } | null = null;
  for (const id of sgrid.get(sk(Math.floor(x / SC), Math.floor(z / SC))) ?? []) {
    const s = segs[id], ex = s.bx - s.ax, ez = s.bz - s.az, l2 = ex * ex + ez * ez || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * ex + (z - s.az) * ez) / l2)); const d = Math.hypot(s.ax + ex * t - x, s.az + ez * t - z);
    if (!best || d - s.hw < best.d - best.s.hw) { const l = Math.sqrt(l2); best = { s, d, dx: ex / l, dz: ez / l }; }
  }
  return best;
}
/** kavşaklar: birden çok yolun paylaştığı düğümler; yarıçap = en geniş yolun yarısı */
const nodeRoads = new Map<string, Set<number>>();
GEO.roads.forEach((r, ri) => r.p.forEach(([x, z]) => { const k = x.toFixed(1) + ',' + z.toFixed(1); let s = nodeRoads.get(k); if (!s) nodeRoads.set(k, s = new Set()); s.add(ri); }));
interface Junction { x: number; z: number; r: number; roads: number[] }
const junctions: Junction[] = [];
for (const [k, s] of nodeRoads) if (s.size >= 2) { const [x, z] = k.split(',').map(Number); const roads = [...s]; junctions.push({ x, z, r: Math.max(...roads.map(i => GEO.roads[i].w / 2)), roads }); }
const jgrid = new Map<number, Junction[]>();
for (const j of junctions) for (let a = Math.floor((j.x - 15) / SC); a <= Math.floor((j.x + 15) / SC); a++) for (let b = Math.floor((j.z - 15) / SC); b <= Math.floor((j.z + 15) / SC); b++) { const k = sk(a, b); let l = jgrid.get(k); if (!l) jgrid.set(k, l = []); l.push(j); }
/** noktanın kavşak alanında olup olmadığı (ek pay ile) */
function nearJunction(x: number, z: number, pad: number) {
  for (const j of jgrid.get(sk(Math.floor(x / SC), Math.floor(z / SC))) ?? []) if (Math.hypot(j.x - x, j.z - z) < j.r + pad) return true;
  return false;
}
/** polyline boyunca, kavşak / süsleme-yasak bölgeler dışında kalan parçalar için geri çağırım */
function walkRoad(pts: P2[], step: number, pad: number, cb: (x: number, z: number, dx: number, dz: number, s: number) => void) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i]; const L = Math.hypot(bx - ax, bz - az); if (L < .01) continue; const dx = (bx - ax) / L, dz = (bz - az) / L;
    for (let t = (step - (s % step)) % step; t < L; t += step) { const x = ax + dx * t, z = az + dz * t; if (!nearJunction(x, z, pad) && !inNoDecor(x, z, 2)) cb(x, z, dx, dz, s + t); }
    s += L;
  }
}

export function buildCityDetails(w: World) {
  const scene = w.scene;
  const near = (x: number, z: number, r: number) => Math.hypot(x, z - 40) < r;

  // ===== yol çizgileri =====
  const lines = new Geo(), zebra = new Geo();
  const WHITE = '#f4f2ea';
  const flatQuad = (g: Geo, x: number, z: number, ux: number, uz: number, len: number, wid: number, y: number, col: string) => {
    const nx = -uz, nz = ux, a = len / 2, b = wid / 2;
    g.quad([x - ux * a - nx * b, y, z - uz * a - nz * b], [x - ux * a + nx * b, y, z - uz * a + nz * b], [x + ux * a + nx * b, y, z + uz * a + nz * b], [x + ux * a - nx * b, y, z + uz * a - nz * b], col);
  };
  for (const r of GEO.roads) {
    if (r.w < 10 || !r.p.some(([x, z]) => near(x, z, 560))) continue;
    const hw = r.w / 2;
    const offs: { o: number; dash: boolean }[] = r.w >= 16 ? [{ o: 0, dash: false }, { o: -r.w / 4, dash: true }, { o: r.w / 4, dash: true }] : [{ o: 0, dash: true }];
    if (r.w >= 11) offs.push({ o: -(hw - .45), dash: false }, { o: hw - .45, dash: false });
    const dashes = offs.filter(o => o.dash), solids = offs.filter(o => !o.dash);
    walkRoad(r.p, 7, 3, (x, z, dx, dz) => { const nx = -dz, nz = dx; for (const o of dashes) flatQuad(lines, x + nx * o.o + dx * 1.5, z + nz * o.o + dz * 1.5, dx, dz, 3, .14, .045, WHITE); });
    walkRoad(r.p, 3, 3, (x, z, dx, dz) => { const nx = -dz, nz = dx; for (const o of solids) flatQuad(lines, x + nx * o.o + dx * 1.5, z + nz * o.o + dz * 1.5, dx, dz, 3.05, o.o === 0 ? .2 : .14, .045, WHITE); });
  }
  // yaya geçitleri: ana yolların ve market civarı sokakların kavşaklarında, her kola
  let zebraN = 0;
  for (const j of junctions) {
    const big = j.roads.some(i => GEO.roads[i].w >= 11), close = near(j.x, j.z, 200);
    if (!(big && near(j.x, j.z, 480)) && !close) continue;
    if (inNoDecor(j.x, j.z, 4)) continue;
    for (const ri of j.roads) {
      const r = GEO.roads[ri]; if (r.w < 8) continue;
      const k = r.p.findIndex(([x, z]) => Math.abs(x - j.x) < .06 && Math.abs(z - j.z) < .06);
      for (const nb of [k - 1, k + 1]) {
        if (nb < 0 || nb >= r.p.length) continue;
        const [qx, qz] = r.p[nb]; const L = Math.hypot(qx - j.x, qz - j.z); const other = Math.max(...j.roads.filter(o => o !== ri).map(o => GEO.roads[o].w / 2));
        const d0 = other + 2.6; if (L < d0 + 3) continue;
        const ux = (qx - j.x) / L, uz = (qz - j.z) / L, nx = -uz, nz = ux, cx = j.x + ux * d0, cz = j.z + uz * d0, hw = r.w / 2 - .4;
        for (let v = -hw + .3; v <= hw - .2; v += 1) flatQuad(zebra, cx + nx * v, cz + nz * v, ux, uz, 3, .55, .05, WHITE);
        // dur çizgisi: geçidin kavşaktan uzak kenarının ~0.8 m gerisinde, yol boyunca (tek yönlü / dar sokaklarda yarım)
        const sd = d0 + 1.5 + .8 + .2;
        if (L > sd + 1) flatQuad(zebra, cx + ux * (sd - d0), cz + uz * (sd - d0), nx, nz, r.w - .9, .32, .05, WHITE);
        zebraN++;
      }
    }
  }
  // bordürler: kaldırımlı yollarda asfalt kenarında yükseltilmiş taş.
  // 19.12: ~1 m'lik dönüşümlü boya şeritleri dokuyla (geometri eskisi gibi 4 m parçalar → üçgen sayısı artmaz).
  // Ana caddelerde ve kavşak yakınlarında kırmızı-beyaz (Türkiye), diğer yerlerde yıpranmış gri-açık gri beton.
  const curbPaint = new Geo(), curbPlain = new Geo();
  const jDist = (x: number, z: number) => { let bd = 1e9; for (const j of jgrid.get(sk(Math.floor(x / SC), Math.floor(z / SC))) ?? []) bd = Math.min(bd, Math.hypot(j.x - x, j.z - z) - j.r); return bd; };
  for (const r of GEO.roads) {
    if (r.w < 8 || !r.p.some(([x, z]) => near(x, z, 420))) continue;
    const hw = r.w / 2, st = 4;
    walkRoad(r.p, st, 4.6, (x, z, dx, dz, s) => {
      // walkRoad atlar (kavşak): atlamadan sonra önceki parçayla bağlama
      const nx = -dz, nz = dx, curb = (r.w >= 10 || jDist(x, z) < 16) ? curbPaint : curbPlain;
      const a = st / 2 + .02, u0 = (s - a) / 2, u1 = (s + a) / 2; // doku 2 m'de bir tekrar = 1 m kırmızı + 1 m beyaz
      for (const sd of [-1, 1]) {
        const o = hw * sd, ox = x + nx * o, oz = z + nz * o, k = sd * .24;
        const p0 = [ox - dx * a, 0, oz - dz * a], p1 = [ox + dx * a, 0, oz + dz * a];
        const t0 = [p0[0], .15, p0[2]], t1 = [p1[0], .15, p1[2]], b0 = [p0[0] + nx * k, .15, p0[2] + nz * k], b1 = [p1[0] + nx * k, .15, p1[2] + nz * k];
        curb.quad(p0, p1, t1, t0, '#d8d8d8', u0, 0, u1, 1); curb.quad(t0, t1, b1, b0, '#ffffff', u0, 0, u1, 1);
      }
    });
  }
  const curbStripe = (c0: string, c1: string) => { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 4; const g = cv.getContext('2d')!; g.fillStyle = c0; g.fillRect(0, 0, 8, 4); g.fillStyle = c1; g.fillRect(8, 0, 8, 4); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; return t; };
  for (const [g, t] of [[curbPaint, curbStripe('#c23a30', '#eeeadf')], [curbPlain, curbStripe('#aaa79f', '#cfccc4')]] as [Geo, THREE.Texture][]) {
    const m = g.mesh(new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: .86, side: THREE.DoubleSide })); if (m) scene.add(m);
  }
  const lineM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
  for (const g of [lines, zebra]) { const m = g.mesh(lineM); if (m) scene.add(m); }

  // rögar kapakları: her ~30 m'de bir, şerit ortası / yol kenarı; tek InstancedMesh (1 çizim)
  {
    const spots: [number, number, number][] = [];
    for (const r of GEO.roads) {
      if (!r.p.some(([x, z]) => near(x, z, 460))) continue;
      let s = 0, next = 12 + rnd() * 14;
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]; const L = Math.hypot(bx - ax, bz - az); if (L < .01) continue; const dx = (bx - ax) / L, dz = (bz - az) / L, nx = -dz, nz = dx;
        while (next < s + L) {
          const t = next - s, lane = (spots.length % 3 === 2) ? 0 : (spots.length % 2 ? 1 : -1) * r.w * .25;
          const x = ax + dx * t + nx * lane, z = az + dz * t + nz * lane;
          if (!nearJunction(x, z, 5) && !spots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 9)) spots.push([x, z, Math.atan2(dx, dz)]);
          next += 26 + rnd() * 9;
        }
        s += L;
      }
    }
    // market önü (1. Orhan Sk., süslenmeyen bölge): karşı şeritte, vanların yanında görünsün
    for (const [x, z] of [[-6.5, 15.6], [9.5, 18.9], [-21, 15.2], [24, 16.4]] as P2[]) spots.push([x, z, Math.PI / 2]);
    const geo = new THREE.PlaneGeometry(.74, .74); geo.rotateX(-Math.PI / 2); // kare düzlem + alfa kesme: kapak başına 2 üçgen
    const mt = manholeTexture();
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: mt, alphaMap: manholeAlpha(), alphaTest: .5, color: '#b8b8b8', roughness: .62, metalness: .55, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), spots.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
    spots.forEach(([x, z, ry], i) => { Q.setFromAxisAngle(up, ry); P.set(x, .036, z); im.setMatrixAt(i, M.compose(P, Q, one)); });
    im.receiveShadow = true; im.name = 'manholes'; scene.add(im);
    console.info('[city] rögar kapağı', spots.length);
  }

  // ===== binalar: vitrinler, tabelalar, tenteler, balkonlar, çatılar =====
  const SHOPS: [string, string][] = [['YILDIZ FIRIN', '#c0392b'], ['ŞİFA ECZANESİ', '#d7263d'], ['ÖZ KASAP', '#8e1b1b'], ['GÜZEL KUAFÖR', '#8338ec'], ['ÇINAR KIRTASİYE', '#1d4ed8'],
    ['KÖŞE KAFE', '#6d4c41'], ['USTA TERZİ', '#2a9d8f'], ['TAZE MANAV', '#2f855a'], ['KÜKÜRTLÜ BERBER', '#0b4ea2'], ['ÇAY OCAĞI', '#b45309'], ['ANNE ELİ LOKANTA', '#e76f51'],
    ['GÜL ÇİÇEKÇİ', '#db2777'], ['BURSA KURUYEMİŞ', '#a16207'], ['SICAK SİMİT', '#d97706'], ['MAHALLE BAKKALI', '#15803d'], ['EV ZÜCCACİYE', '#0e7490'], ['NET OPTİK', '#334155'],
    ['ŞİRİN TUHAFİYE', '#9d174d'], ['ULUDAĞ DÖNER', '#b91c1c'], ['LEZZET PASTANESİ', '#be185d']];
  const COLS = 2, ROWS = 10;
  const signTex = canvasTex(1024, 640, g => {
    SHOPS.forEach(([n, c], i) => {
      const x = (i % COLS) * 512, y = Math.floor(i / COLS) * 64;
      g.fillStyle = c; g.fillRect(x, y, 512, 64); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, 512, 6); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + 58, 512, 6);
      g.fillStyle = '#fff'; g.font = '900 38px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x + 256, y + 33, 480);
    });
  });
  const drawFront = (g: CanvasRenderingContext2D, lit: boolean) => {
    for (let v = 0; v < 4; v++) {
      const x = (v % 2) * 512, y = Math.floor(v / 2) * 256;
      g.fillStyle = lit ? '#000' : '#3b4148'; g.fillRect(x, y, 512, 256);
      const doorL = v % 2 ? 360 : 40;
      // cam vitrin
      const glass = (gx: number, gw: number) => {
        g.fillStyle = lit ? '#ffd796' : '#5d7383'; g.fillRect(x + gx, y + 26, gw, 200);
        if (!lit) { g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.moveTo(x + gx + 10, y + 226); g.lineTo(x + gx + 60, y + 26); g.lineTo(x + gx + 90, y + 26); g.lineTo(x + gx + 40, y + 226); g.fill(); }
        const pal = ['#e76f51', '#f4a261', '#2a9d8f', '#e9c46a', '#8ab17d', '#d62828'];
        for (let s = 0; s < 3; s++) { g.fillStyle = lit ? 'rgba(120,70,20,.55)' : '#2c3238'; g.fillRect(x + gx + 6, y + 90 + s * 48, gw - 12, 5); for (let k = 0; k < gw / 18 - 1; k++) { g.fillStyle = lit ? 'rgba(150,80,30,.5)' : pal[(k + s + v) % pal.length]; g.fillRect(x + gx + 10 + k * 18, y + 70 + s * 48, 12, 20); } }
      };
      if (v % 2) { glass(16, 330); } else { glass(150, 346); }
      g.fillStyle = lit ? '#ffcf7a' : '#2a3036'; g.fillRect(x + doorL, y + 40, 100, 216); g.fillStyle = lit ? '#000' : '#9aa4ad'; g.fillRect(x + doorL + 80, y + 140, 8, 30);
      if (!lit) {
        g.strokeStyle = '#1f2327'; g.lineWidth = 8; g.strokeRect(x + 4, y + 22, 504, 234);
        // kepenk kutusu: üstte sarılı kepenk (yatay lameller)
        g.fillStyle = '#8b929a'; g.fillRect(x, y, 512, 24); g.fillStyle = '#6d747c'; for (let k = 3; k < 24; k += 5) g.fillRect(x, y + k, 512, 2); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, 512, 2);
        // kısmen indirilmiş kepenk (varyant 3): vitrinin üst yarısı kapalı
        if (v === 3) { g.fillStyle = '#a4abb2'; g.fillRect(x + 12, y + 24, 488, 70); g.fillStyle = '#7c848c'; for (let k = 28; k < 94; k += 6) g.fillRect(x + 12, y + k, 488, 2); g.fillStyle = '#5d646b'; g.fillRect(x + 12, y + 92, 488, 4); }
        // camda çapraz gökyüzü yansıması
        g.fillStyle = 'rgba(220,235,250,.16)'; g.beginPath(); g.moveTo(x + 150, y + 226); g.lineTo(x + 250, y + 26); g.lineTo(x + 300, y + 26); g.lineTo(x + 200, y + 226); g.fill();
        // zemin: koyu baza şeridi
        g.fillStyle = '#4a4f55'; g.fillRect(x, y + 244, 512, 12);
      }
    }
  };
  const frontTex = canvasTex(1024, 512, g => drawFront(g, false)), frontLit = canvasTex(1024, 512, g => drawFront(g, true));
  // 19.12 (2. adım): dükkân cephesi roughness: cam vitrin parlak (~0.15), kepenk / çerçeve / baza mat (~0.6–0.75)
  const frontRough = canvasTex(512, 256, g => {
    g.fillStyle = 'rgb(160,160,160)'; g.fillRect(0, 0, 512, 256);
    for (let v = 0; v < 4; v++) {
      const x = (v % 2) * 256, y = Math.floor(v / 2) * 128;
      g.fillStyle = 'rgb(40,40,40)';
      if (v % 2) g.fillRect(x + 8, y + 13, 165, 100); else g.fillRect(x + 75, y + 13, 173, 100);
      g.fillStyle = 'rgb(55,55,55)'; g.fillRect(x + (v % 2 ? 180 : 20), y + 20, 50, 108); // kapı camı
      g.fillStyle = 'rgb(120,120,120)'; g.fillRect(x, y, 256, 12); // kepenk kutusu
      if (v === 3) { g.fillStyle = 'rgb(135,135,135)'; g.fillRect(x + 6, y + 12, 244, 35); }
    }
  });
  frontRough.colorSpace = THREE.NoColorSpace;
  const stripeTex = canvasTex(64, 16, g => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#d9d9d9'; g.fillRect(i * 16, 0, 16, 16); } g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 13, 64, 3); }, true);
  const fronts = new Geo(), signs = new Geo(), awn = new Geo(), balc = new Geo(), roofs = new Geo();
  const tanks: { x: number; z: number; r: number; y: number }[] = [];
  const tmpC = new THREE.Color();
  let shopN = 0, balcN = 0;
  const bInside = (pts: P2[], x: number, z: number) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  for (const b of GEO.bld) {
    const pts = b.p; let cx = 0, cz = 0; for (const [x, z] of pts) { cx += x; cz += z; } cx /= pts.length; cz /= pts.length;
    if (inRect(STATION, cx, cz) || b.m) continue;
    const h = b.l * 3 + .6;
    let area = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]);
    const ordered = area > 0 ? pts : [...pts].reverse();
    const absA = Math.abs(area) / 2;
    const pitched = ordered.length === 4 && b.l <= 3 && absA < 240 && rnd() < .5;
    // çatı: kırma çatı ya da korkuluklu düz çatı
    if (pitched) {
      const tile = ['#b5533c', '#a84a33', '#c0603f', '#9b4430'][Math.floor(rnd() * 4)], ap = [cx, h + 1.7, cz];
      for (let i = 0; i < 4; i++) { const [ax, az] = ordered[i], [bx, bz] = ordered[(i + 1) % 4]; const e = 1.06; roofs.tri([cx + (ax - cx) * e, h, cz + (az - cz) * e], [cx + (bx - cx) * e, h, cz + (bz - cz) * e], ap, tmpC.set(tile).offsetHSL(0, 0, i % 2 ? -.04 : 0)); }
    } else {
      const pc = tmpC.set('#cfc8bc').offsetHSL(0, 0, (rnd() - .5) * .08).clone();
      for (let i = 0; i < ordered.length; i++) { const [ax, az] = ordered[i], [bx, bz] = ordered[(i + 1) % ordered.length]; roofs.quad([ax, h, az], [bx, h, bz], [bx, h + .75, bz], [ax, h + .75, az], pc); }
      if (near(cx, cz, BALC_R) && absA > 60 && rnd() < .7) tanks.push({ x: cx + (rnd() - .5) * 2, z: cz + (rnd() - .5) * 2, r: rnd() * 6.28, y: h });
    }
    if (!near(cx, cz, DETAIL_R) || b.l < 1) continue;
    let u = 0;
    for (let i = 0; i < ordered.length; i++) {
      const [ax, az] = ordered[i], [bx, bz] = ordered[(i + 1) % ordered.length]; const L = Math.hypot(bx - ax, bz - az); const u0 = u; u += L / 3.2;
      if (L < 4.2) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L; let nx = -uz, nz = ux; const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (bInside(pts, mx + nx * .3, mz + nz * .3)) { nx = -nx; nz = -nz; }
      const ns = nearestSeg(mx + nx * 3, mz + nz * 3); if (!ns) continue;
      const gap = ns.d - ns.s.hw, parallel = Math.abs(ns.dx * ux + ns.dz * uz) > .75;
      const facing = parallel && gap < 6;
      if (inNoDecor(mx, mz, 3)) continue;
      // dükkânlar (zemin kat)
      const shopOK = facing && b.l >= 2 && (ns.s.w >= 11 || (ns.s.w >= 9 && rnd() < .45));
      if (shopOK) {
        const n = Math.max(1, Math.floor(L / 5.6)), uw = L / n;
        for (let k = 0; k < n; k++) {
          const si = Math.floor(rnd() * SHOPS.length), v = Math.floor(rnd() * 4), t0 = k * uw + .25, t1 = (k + 1) * uw - .25;
          const P = (t: number, y: number, o: number) => [ax + ux * t + nx * o, y, az + uz * t + nz * o];
          const fu0 = (v % 2) * .5, fv0 = Math.floor(v / 2) * .5;
          fronts.quad(P(t0, .02, .07), P(t1, .02, .07), P(t1, 2.6, .07), P(t0, 2.6, .07), '#ffffff', fu0, 1 - fv0 - .5, fu0 + .5, 1 - fv0);
          const su0 = (si % COLS) / COLS, sv1 = 1 - Math.floor(si / COLS) / ROWS, sv0 = sv1 - 1 / ROWS;
          // sokaktan bakınca +u izleyicinin sağıdır; doku u'su ters bağlanmıştı → tabelalar yatay aynalı görünüyordu. u ters çevrilerek düzeltildi.
          signs.quad(P(t0 - .1, 2.66, .16), P(t1 + .1, 2.66, .16), P(t1 + .1, 3.28, .16), P(t0 - .1, 3.28, .16), '#ffffff', su0 + 1 / COLS, sv0, su0, sv1);
          const col = SHOPS[si][1], len = Math.max(1, (t1 - t0) * 1.2);
          awn.quad(P(t0 + .15, 2.58, .12), P(t1 - .15, 2.58, .12), P(t1 - .15, 2.12, 1.3), P(t0 + .15, 2.12, 1.3), col, 0, 1, len, 0);
          awn.quad(P(t0 + .15, 2.12, 1.3), P(t1 - .15, 2.12, 1.3), P(t1 - .15, 1.86, 1.3), P(t0 + .15, 1.86, 1.3), col, 0, 1, len, .2);
          shopN++;
        }
      }
      // balkonlar (üst katlar, pencere hizasında, iki pencerede bir)
      if (near(cx, cz, BALC_R) && b.l >= 2 && (facing || L > 9) && balcN < 3200) {
        const fr = u0 - Math.floor(u0); const bc = tmpC.set(['#ece6da', '#e4ddd0', '#f1ede4', '#d9d3c7'][Math.floor(rnd() * 4)]).clone();
        const every = rnd() < .5 ? 2 : 1;
        for (let k = 0; ; k++) {
          const t = (k + .5 - fr) * 3.2; if (t > L - 1.1) break; if (t < 1.1 || k % every) continue;
          for (let f = 1; f < b.l; f++) { const y0 = f * 3; balc.box(ax + ux * t + nx * .48, y0 + .5, az + uz * t + nz * .48, 2.5, .95, .96, ux, uz, bc); { const cx = ax + ux * t + nx * .97, cz = az + uz * t + nz * .97, yr = y0 + .99, R = (a: number, b: number) => [cx + ux * a + nx * b, yr, cz + uz * a + nz * b]; balc.quad(R(-1.28, -.05), R(1.28, -.05), R(1.28, .05), R(-1.28, .05), '#5a5f66'); } balcN++; }
        }
      }
    }
  }
  const frontM = new THREE.MeshStandardMaterial({ map: frontTex, roughnessMap: frontRough, roughness: .22, metalness: .18, emissive: '#ffffff', emissiveMap: frontLit, emissiveIntensity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  frontM.envMapIntensity = .9; w.useEnv(frontM);
  frontM.userData.base = .85; NIGHT.mats.push(frontM);
  const signM = new THREE.MeshStandardMaterial({ map: signTex, roughness: .4, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: .05, side: THREE.DoubleSide });
  signM.userData.day = .05; signM.userData.base = .75; NIGHT.mats.push(signM);
  const awnM = new THREE.MeshStandardMaterial({ map: stripeTex, vertexColors: true, roughness: .85, side: THREE.DoubleSide });
  for (const [g, m, sh] of [[fronts, frontM, false], [signs, signM, false], [awn, awnM, true]] as const) { const me = g.mesh(m, sh); if (me) scene.add(me); }
  const balcM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide });
  const bm = balc.mesh(balcM, false); if (bm) scene.add(bm);
  const rm = roofs.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide, flatShading: true }), true); if (rm) scene.add(rm);
  // güneş enerjili su ısıtıcıları (Türkiye çatılarının vazgeçilmezi)
  if (tanks.length) {
    const panelG = new THREE.BoxGeometry(2, .06, 1.1); panelG.rotateX(-.6); panelG.translate(0, .75, .2);
    const tankG = new THREE.CylinderGeometry(.3, .3, 1.9, 10); tankG.rotateZ(Math.PI / 2); tankG.translate(0, 1.25, -.4);
    const legG = new THREE.BoxGeometry(1.9, .5, .08); legG.translate(0, .3, -.3);
    const pm = new THREE.InstancedMesh(panelG, new THREE.MeshStandardMaterial({ color: '#23364a', roughness: .25, metalness: .5 }), tanks.length);
    const tm = new THREE.InstancedMesh(tankG, new THREE.MeshStandardMaterial({ color: '#d9dde1', roughness: .4, metalness: .5 }), tanks.length);
    const lm = new THREE.InstancedMesh(legG, new THREE.MeshStandardMaterial({ color: '#7b8087' }), tanks.length);
    const o = new THREE.Object3D();
    tanks.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.set(0, t.r, 0); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); tm.setMatrixAt(i, o.matrix); lm.setMatrixAt(i, o.matrix); });
    for (const m of [pm, tm, lm]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); scene.add(m); }
  }

  // 19.12 (2. adım): dar sokaklarda karşıdan karşıya bayrak/flama dizileri (tek birleştirilmiş mesh, 1 çizim)
  {
    const fg = new Geo();
    const strings: { x: number; z: number; dx: number; dz: number; half: number }[] = [];
    const cand: [number, number][] = [[-72, 19], [-60, 18], [-42, 30], [-42, 40], [-98, 38], [-99, 48], [24.3, 34], [25, 42], [46, 18], [58, 20], [25.3, 72], [-30, 94]];
    for (const [x, z] of cand) {
      const ns = nearestSeg(x, z); if (!ns) continue;
      const t = Math.max(0, Math.min(1, ((x - ns.s.ax) * (ns.s.bx - ns.s.ax) + (z - ns.s.az) * (ns.s.bz - ns.s.az)) / (((ns.s.bx - ns.s.ax) ** 2 + (ns.s.bz - ns.s.az) ** 2) || 1)));
      strings.push({ x: ns.s.ax + (ns.s.bx - ns.s.ax) * t, z: ns.s.az + (ns.s.bz - ns.s.az) * t, dx: ns.dx, dz: ns.dz, half: ns.s.hw + 2.4 });
    }
    const flagTex = canvasTex(256, 64, g => {
      // sol yarı: Türk bayrağı; sağ yarı: düz beyaz (flamalar köşe rengiyle boyanır)
      g.fillStyle = '#e30a17'; g.fillRect(0, 0, 128, 64);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(48, 32, 16, 0, 7); g.fill(); g.fillStyle = '#e30a17'; g.beginPath(); g.arc(53, 32, 12.8, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); const cx = 72, cy = 32, R1 = 6.5, R2 = 2.7; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? R2 : R1; const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); g.fill();
      g.fillStyle = '#ffffff'; g.fillRect(128, 0, 128, 64);
    });
    const PEN = ['#e30a17', '#ffffff', '#e30a17', '#f4f1e8'];
    for (const st of strings) {
      const nx = -st.dz, nz = st.dx; // yol yönü (dx,dz); karşıya geçiş (nx,nz)
      const H = 6.6, sag = .7, N = 16;
      const P = (u: number, y: number): number[] => [st.x + nx * u, y, st.z + nz * u];
      const yy = (u: number) => H - sag * (1 - (u / st.half) ** 2);
      // ip
      for (let k = 0; k < N; k++) {
        const u0 = -st.half + 2 * st.half * k / N, u1 = -st.half + 2 * st.half * (k + 1) / N;
        const a = P(u0, yy(u0)), b = P(u1, yy(u1));
        fg.quad([a[0], a[1] - .025, a[2]], [b[0], b[1] - .025, b[2]], [b[0], b[1] + .025, b[2]], [a[0], a[1] + .025, a[2]], '#3a3a3a', .75, .5, .75, .5);
      }
      // flamalar / bayraklar
      let i = 0;
      for (let u = -st.half + .6; u < st.half - .6; u += .85, i++) {
        const top = yy(u) - .03, isFlag = i % 4 === 1;
        const w = isFlag ? .78 : .5, h = isFlag ? .42 : .62;
        const a = P(u - w / 2, top), b = P(u + w / 2, top);
        if (isFlag) fg.quad([a[0], top, a[2]], [b[0], top, b[2]], [b[0], top - h, b[2]], [a[0], top - h, a[2]], '#ffffff', 0, 1, .5, 0);
        else {
          const m = P(u, top - h), col = PEN[i % PEN.length];
          fg.tri([a[0], top, a[2]], [b[0], top, b[2]], m, col, [.75, .5], [.75, .5], [.75, .5]);
        }
      }
    }
    const fm = fg.mesh(new THREE.MeshStandardMaterial({ map: flagTex, vertexColors: true, roughness: .7, side: THREE.DoubleSide }));
    if (fm) { fm.name = 'pennants'; scene.add(fm); }
    console.info('[city] flama dizisi', strings.length);
  }
  // ===== kaldırım donatıları =====
  const trees: number[][] = [], benches: number[][] = [], bins: number[][] = [], bolls: number[][] = [], shelters: number[][] = [];
  const freeSpot = (x: number, z: number) => !drivableAt(x, z) && !w.polys.solidAt(x, 1, z) && !w.polys.solidAt(x + .7, 1, z) && !w.polys.solidAt(x - .7, 1, z) && !w.polys.solidAt(x, 1, z + .7) && !w.polys.solidAt(x, 1, z - .7);
  for (const r of GEO.roads) {
    if (r.w < 9 || !r.p.some(([x, z]) => near(x, z, 400))) continue;
    const hw = r.w / 2; let n = 0, lastShelter = -1e9;
    walkRoad(r.p, 13, 6, (x, z, dx, dz, s) => {
      if (!near(x, z, 420)) return;
      const nx = -dz, nz = dx;
      for (const sd of [-1, 1]) {
        n++;
        const o = (hw + 1.25) * sd, px = x + nx * o, pz = z + nz * o, ry = Math.atan2(-nx * sd, -nz * sd);
        if (!freeSpot(px, pz)) continue;
        if (r.w >= 13 && s - lastShelter > 150 && sd === 1) { lastShelter = s; shelters.push([px, pz, ry]); continue; }
        const kind = n % 5;
        if (kind === 0 || kind === 2 || kind === 4) { if (n % 2 === 0 || r.w >= 11) trees.push([px, pz, .85 + ((n * 37) % 10) / 25]); }
        else if (kind === 1) benches.push([px + dx * 2.5, pz + dz * 2.5, ry]);
        else bins.push([px - dx * 2, pz - dz * 2, ry]);
      }
    });
  }
  // yaya geçidi başlarında babalar
  for (const j of junctions) {
    if (!(j.roads.some(i => GEO.roads[i].w >= 11) && near(j.x, j.z, 420)) || inNoDecor(j.x, j.z, 4)) continue;
    for (const [ox, oz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const d = j.r + 1.6, px = j.x + ox * d, pz = j.z + oz * d; if (freeSpot(px, pz)) for (const k of [0, .9]) bolls.push([px + ox * k * .7, pz - oz * k * .7]); }
  }
  const o = new THREE.Object3D();
  const inst = (geo: THREE.BufferGeometry, m: THREE.Material, list: number[][], fn: (r: number[]) => void, shadow = false) => {
    if (!list.length) return null; const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((r, i) => { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); fn(r); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = shadow; im.receiveShadow = true; scene.add(im); return im;
  };
  // ağaç: gövde + taç + ağaç çukuru
  const trunkG = new THREE.CylinderGeometry(.1, .15, 2.2, 5, 1, true); trunkG.translate(0, 1.1, 0);
  const crownG = new THREE.DodecahedronGeometry(1.3, 0); crownG.scale(1, 1.15, 1); crownG.translate(0, 3.1, 0);
  const pitG = new THREE.PlaneGeometry(1.1, 1.1); pitG.rotateX(-Math.PI / 2); pitG.translate(0, .07, 0);
  const placeT = (r: number[]) => { o.position.set(r[0], 0, r[1]); o.scale.setScalar(r[2]); };
  inst(trunkG, new THREE.MeshStandardMaterial({ color: '#6b4a2e', roughness: 1 }), trees, placeT);
  const crowns = inst(crownG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .9, flatShading: true }), trees, placeT, true);
  if (crowns) { const c = new THREE.Color(); trees.forEach((_, i) => crowns.setColorAt(i, c.set(['#3d7a34', '#4c8c3a', '#5a9a3f', '#3f7f3b'][i % 4]))); crowns.instanceColor!.needsUpdate = true; }
  inst(pitG, new THREE.MeshStandardMaterial({ color: '#6e5a44', roughness: 1 }), trees, r => { o.position.set(r[0], 0, r[1]); });
  // bank: oturak + sırtlık + ayaklar tek geometri
  const benchG = (() => { const g = new Geo(); g.box(0, .45, 0, 1.8, .06, .45, 1, 0, '#8a5a3a'); g.box(0, .75, -.2, 1.8, .3, .05, 1, 0, '#8a5a3a'); for (const x of [-.75, .75]) g.box(x, .22, 0, .07, .44, .42, 1, 0, '#30343a'); const m = g.mesh(new THREE.MeshBasicMaterial())!; return m.geometry; })();
  const vcM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 });
  inst(benchG, vcM, benches, r => { o.position.set(r[0], 0, r[1]); o.rotation.y = r[2]; });
  const binG = (() => { const g = new Geo(); g.box(0, .45, 0, .5, .9, .5, 1, 0, '#2f6f4f'); g.box(0, .92, 0, .56, .06, .56, 1, 0, '#24553c'); g.box(0, .25, -.3, .06, .5, .06, 1, 0, '#30343a'); return g.mesh(new THREE.MeshBasicMaterial())!.geometry; })();
  inst(binG, vcM, bins, r => { o.position.set(r[0], 0, r[1]); o.rotation.y = r[2]; });
  const bollG = new THREE.CylinderGeometry(.09, .11, .9, 6, 1, true); bollG.translate(0, .45, 0);
  const bollM = new THREE.MeshStandardMaterial({ color: '#2b2f34', roughness: .5, metalness: .3 });
  inst(bollG, bollM, bolls, r => { o.position.set(r[0], 0, r[1]); });
  // otobüs durakları
  if (shelters.length) {
    const g = new Geo(), sg = new Geo();
    for (const [x, z, ry] of shelters) {
      const ux = Math.cos(ry), uz = -Math.sin(ry), nx = -uz, nz = ux; // u: yol boyunca, n: yola doğru
      const at = (a: number, b: number) => [x + ux * a + nx * b, z + uz * a + nz * b];
      let q = at(0, 0); g.box(q[0], 2.5, q[1], 3.6, .1, 1.6, ux, uz, '#3b4148');
      q = at(0, -.75); g.box(q[0], 1.3, q[1], 3.4, 2.3, .06, ux, uz, '#9cc5d8');
      for (const a of [-1.75, 1.75]) { q = at(a, -.75); g.box(q[0], 1.25, q[1], .08, 2.5, .08, ux, uz, '#3b4148'); }
      q = at(0, -.45); g.box(q[0], .45, q[1], 2.6, .06, .4, ux, uz, '#8a5a3a');
      q = at(1.95, .4); g.box(q[0], 1.4, q[1], .08, 2.8, .08, ux, uz, '#3b4148');
      q = at(1.95, .4); const yb = 2.75, hs = .3, c0 = [q[0] - ux * hs - nx * .05, q[1] - uz * hs - nz * .05], c1 = [q[0] + ux * hs - nx * .05, q[1] + uz * hs - nz * .05];
      sg.quad([c0[0], yb - hs, c0[1]], [c1[0], yb - hs, c1[1]], [c1[0], yb + hs, c1[1]], [c0[0], yb + hs, c0[1]], '#ffffff');
    }
    const sm = g.mesh(vcM, true); if (sm) scene.add(sm);
    const dur = canvasTex(64, 64, c => { c.fillStyle = '#16a34a'; c.beginPath(); c.arc(32, 32, 31, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '900 34px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('D', 32, 34); });
    const dm = sg.mesh(new THREE.MeshStandardMaterial({ map: dur, side: THREE.DoubleSide, transparent: true, alphaTest: .3 })); if (dm) scene.add(dm);
  }
  // çarpışma: ağaç gövdesi, bank, çöp kutusu, baba, durak arka camı/direkleri (yayayken oyuncuyu durdurur)
  for (const [x, z, sc] of trees) w.addProp(x, z, .22 * sc);
  for (const [x, z, ry] of benches) { const c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry)); w.addProp(x, z, .9 * c + .25 * sn, .9 * sn + .25 * c); }
  for (const [x, z] of bins) w.addProp(x, z, .3);
  for (const [x, z] of bolls) w.addProp(x, z, .13);
  for (const [x, z, ry] of shelters) {
    const ux = Math.cos(ry), uz = -Math.sin(ry), nx = -uz, nz = ux, c = Math.abs(ux), sn = Math.abs(uz);
    const bx = x + nx * -.75, bz = z + nz * -.75; w.addProp(bx, bz, 1.7 * c + .06 * sn, 1.7 * sn + .06 * c);
    w.addProp(x + ux * 1.95 + nx * .4, z + uz * 1.95 + nz * .4, .1);
  }
  console.info('[city] detay: dükkân', shopN, 'balkon', balcN, 'yaya geçidi', zebraN, 'ağaç', trees.length, 'bank', benches.length, 'çöp', bins.length, 'baba', bolls.length, 'durak', shelters.length, 'çatı tankı', tanks.length);
}
