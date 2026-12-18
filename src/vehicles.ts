import * as THREE from 'three';
import { mat } from './world';
import { NIGHT } from './city';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { World } from './world';
import { curbPush } from './drivable';

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glass = () => mat('#1b2833', { roughness: .05, metalness: .72, envMapIntensity: 1.45 });
function box(g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material | string, x: number, y: number, z: number) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; g.add(me); return me;
}
const wheelGeo = new THREE.CylinderGeometry(.36, .36, .26, 16);
function wheel(g: THREE.Object3D, x: number, z: number, r = 1) {
  const p = new THREE.Group(); p.position.set(x, .36 * r, z); g.add(p);
  const w = new THREE.Mesh(wheelGeo, mat('#151515')); w.rotation.z = Math.PI / 2; w.scale.setScalar(r); w.castShadow = true; p.add(w);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .28, 10), mat('#b9bec3', { metalness: .7, roughness: .3 })); hub.rotation.z = Math.PI / 2; hub.scale.setScalar(r); p.add(hub);
  return p;
}
function livery(text: string, w: number, h: number, bg: string, fg: string) {
  const t = tex(512, 96, g => { g.fillStyle = bg; g.fillRect(0, 0, 512, 96); g.fillStyle = fg; g.font = '900 52px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 52); });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: bg === 'rgba(0,0,0,0)' }));
}
const vehBeamMats: THREE.MeshBasicMaterial[] = [];
const sharedBeamGeo = new THREE.ConeGeometry(0.95, 6.2, 10, 1, true);
sharedBeamGeo.rotateX(-Math.PI / 2);
// 19.12 (3. adım): far konisi yumuşak: far tarafı parlak, uçta ve kenarlarda sönümlenen alfa dokusu
const beamTex = (() => {
  const c = document.createElement('canvas'); c.width = 32; c.height = 64; const g = c.getContext('2d')!;
  const img = g.createImageData(32, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
    const v = y / 63; // koni UV: v ekseni boyunca
    const edge = 1 - Math.abs(x / 31 - .5) * 2;
    const a = Math.pow(v, 1.4) * (.45 + .55 * edge);
    const i = (y * 32 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(255 * a);
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); return t;
})();
// yol üstünde far ışık havuzu: iki farın önünde tek düzlem (araç başına +1 çizim, yalnızca gece görünür)
const poolTex = (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!;
  const img = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const t = y / 127; // 0 = uzak uç, 1 = araca yakın
    const halfW = .18 + .32 * t;
    const dx = Math.abs(x / 63 - .5) / halfW;
    const a = dx >= 1 ? 0 : Math.pow(1 - dx, 1.3) * Math.pow(t, .8) * (1 - Math.pow(1 - t, 6) * .3);
    const i = (y * 64 + x) * 4; img.data[i] = 255; img.data[i + 1] = 236; img.data[i + 2] = 190; img.data[i + 3] = Math.round(255 * a * .9);
  }
  g.putImageData(img, 0, 0); return new THREE.CanvasTexture(c);
})();
const sharedPoolGeo = new THREE.PlaneGeometry(4.6, 9.5); sharedPoolGeo.rotateX(-Math.PI / 2);
const vehPoolMats: THREE.MeshBasicMaterial[] = [];

function lights(g: THREE.Object3D, hw: number, y: number, zf: number, zr: number, withBeams = true) {
  const headMat = new THREE.MeshStandardMaterial({ color: '#fffdf2', emissive: '#ffe9b0', emissiveIntensity: .45, roughness: .15, toneMapped: false });
  headMat.userData.day = .35; headMat.userData.base = 2.8; NIGHT.mats.push(headMat);
  const tailMat = new THREE.MeshStandardMaterial({ color: '#d91625', emissive: '#ff1b2d', emissiveIntensity: .4, roughness: .2, toneMapped: false });
  tailMat.userData.day = .3; tailMat.userData.base = 2.4; NIGHT.mats.push(tailMat);
  const beamMat = withBeams ? new THREE.MeshBasicMaterial({ map: beamTex, color: '#ffe5aa', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }) : null;
  if (beamMat) vehBeamMats.push(beamMat);
  for (const s of [-1, 1]) {
    box(g, .38, .16, .06, headMat, s * (hw - .3), y, zf);
    box(g, .16, .38, .06, tailMat, s * (hw - .12), y + .16, zr);
    if (beamMat) {
      const beam = new THREE.Mesh(sharedBeamGeo, beamMat);
      beam.position.set(s * (hw - .3), Math.max(.42, y - .24), zf + 3.15);
      beam.rotation.x = 0.08;
      g.add(beam);
    }
  }
  if (beamMat) {
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    vehPoolMats.push(poolMat);
    const pool = new THREE.Mesh(sharedPoolGeo, poolMat); pool.position.set(0, .06, zf + 4.75); pool.renderOrder = 2; pool.name = 'headlightPool';
    g.add(pool);
  }
}

/** Gece/gündüz geçişinde tüm araç far konilerinin görünürlüğünü günceller. */
export function updateVehicleBeams(night: number) {
  const op = 0.14 * Math.max(0, Math.min(1, (night - 0.15) / 0.55));
  for (const m of vehBeamMats) m.opacity = op * 1.9;
  const po = 0.55 * Math.max(0, Math.min(1, (night - 0.12) / 0.5));
  for (const m of vehPoolMats) { m.opacity = po; m.visible = po > 0.001; }
}

export type VehKind = 'vw' | 'ford' | 'tucson' | 'c3' | 'taxi' | 'police' | 'car' | 'bus' | 'garbage' | 'icecream' | 'moto' | 'wcar';
export const VEH_NAMES: Record<VehKind, string> = { vw: 'Siyah VW Transporter', ford: 'Ford Transit Panelvan', tucson: 'Hyundai Tucson', c3: 'Citroën C3', taxi: 'Taksi', police: 'Polis aracı', car: 'Otomobil', bus: 'Otobüs', garbage: 'Çöp kamyonu', icecream: 'Dondurma arabası', moto: 'Kurye motoru', wcar: 'Düğün arabası' };

function buildVW(g: THREE.Group, front: THREE.Group[]) {
  const black = mat('#0d0f12', { roughness: .25, metalness: .55 }), chrome = mat('#cfd3d6', { metalness: .9, roughness: .2 });
  box(g, 1.92, 1.05, 4.9, black, 0, .95, 0);                 // gövde alt
  box(g, 1.88, .75, 3.85, black, 0, 1.82, -.45);             // kabin üst
  box(g, 1.9, .5, 3.6, glass(), 0, 1.84, -.5);               // yan camlar bandı
  const ws = box(g, 1.78, .78, .08, glass(), 0, 1.78, 1.55); ws.rotation.x = -.42; // ön cam
  box(g, 1.9, .5, .9, black, 0, 1.25, 2.05);                 // kaput
  box(g, 1.2, .26, .06, chrome, 0, 1.08, 2.47); box(g, 1.2, .05, .07, chrome, 0, 1.22, 2.47);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(.14, 24), new THREE.MeshStandardMaterial({ map: tex(64, 64, c => { c.fillStyle = '#d7dbde'; c.beginPath(); c.arc(32, 32, 31, 0, 7); c.fill(); c.strokeStyle = '#1b3b6f'; c.lineWidth = 5; c.beginPath(); c.arc(32, 32, 26, 0, 7); c.stroke(); c.fillStyle = '#1b3b6f'; c.font = '900 26px Arial'; c.textAlign = 'center'; c.fillText('VW', 32, 42); }), metalness: .6, roughness: .3 }));
  logo.position.set(0, 1.12, 2.505); g.add(logo);
  box(g, 1.96, .28, .25, '#1a1a1a', 0, .5, 2.42); box(g, 1.96, .28, .2, '#1a1a1a', 0, .5, -2.42);
  for (const s of [-1, 1]) { const l = livery('PEHLİVAN MARKET', 2.4, .32, 'rgba(0,0,0,0)', '#ffffff'); l.position.set(s * .965, 1.05, -.6); l.rotation.y = s * Math.PI / 2; g.add(l); }
  lights(g, .96, 1.05, 2.48, -2.46);
  front.push(wheel(g, .86, 1.55), wheel(g, -.86, 1.55)); wheel(g, .86, -1.55); wheel(g, -.86, -1.55);
}
function buildFord(g: THREE.Group, front: THREE.Group[]) {
  const white = mat('#f4f5f3', { roughness: .35, metalness: .2 });
  box(g, 2.05, 2.25, 4.6, white, 0, 1.62, -.75);           // yüksek tavan kapalı kasa
  box(g, 2.0, 1.25, 1.4, white, 0, 1.12, 2.15);            // kabin altı
  const ws = box(g, 1.9, .95, .08, glass(), 0, 2.05, 1.62); ws.rotation.x = -.5;
  box(g, 1.98, .7, 1.1, white, 0, 2.15, 1.2);              // kabin üstü
  for (const s of [-1, 1]) box(g, .05, .55, .8, glass(), s * 1.0, 2.05, 1.55);
  box(g, 1.9, .55, .7, white, 0, 1.25, 2.95);              // kısa kaput
  box(g, 1.5, .4, .06, '#151618', 0, .95, 3.31); box(g, 2.05, .3, .22, '#202225', 0, .5, 3.28); box(g, 2.05, .3, .2, '#202225', 0, .5, -3.05);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(.13, 20), mat('#1c3f94')); logo.scale.x = 1.8; logo.position.set(0, 1.18, 3.31); g.add(logo);
  for (const s of [-1, 1]) {
    const l = livery('PEHLİVAN MARKET', 3.8, .7, '#f4f5f3', '#c8202f'); l.position.set(s * 1.03, 1.9, -.9); l.rotation.y = s * Math.PI / 2; g.add(l);
    const l2 = livery('Osmangazi · Bursa', 3.0, .3, '#f4f5f3', '#334155'); l2.position.set(s * 1.03, 1.38, -.9); l2.rotation.y = s * Math.PI / 2; g.add(l2);
  }
  const back = livery('PEHLİVAN', 1.6, .4, '#f4f5f3', '#c8202f'); back.position.set(0, 2.0, -3.06); back.rotation.y = Math.PI; g.add(back);
  lights(g, 1.0, 1.15, 3.32, -3.06);
  front.push(wheel(g, .9, 2.25, 1.05), wheel(g, -.9, 2.25, 1.05)); wheel(g, .9, -1.85, 1.05); wheel(g, -.9, -1.85, 1.05); wheel(g, .6, -1.85, 1.05); wheel(g, -.6, -1.85, 1.05);
}
function buildCar(g: THREE.Group, color: string, len: number, h: number) {
  const m = mat(color, { roughness: .3, metalness: .4 });
  box(g, 1.8, .7, len, m, 0, .72, 0); box(g, 1.65, h - 1.05, len * .55, m, 0, h - .35, -.15);
  box(g, 1.67, (h - 1.05) * .7, len * .5, glass(), 0, h - .38, -.15);
  lights(g, .9, .85, len / 2 + .01, -len / 2 - .01);
  wheel(g, .8, len * .32); wheel(g, -.8, len * .32); wheel(g, .8, -len * .32); wheel(g, -.8, -len * .32);
}

function buildBus(g: THREE.Group) {
  box(g, 2.5, 2.3, 9, '#f1f5f9', 0, 1.65, 0); box(g, 2.52, .45, 9.02, '#c8202f', 0, .95, 0); box(g, 2.54, .85, 8.2, glass(), 0, 2.15, 0); box(g, 2.3, 1.0, .06, glass(), 0, 2.0, 4.52);
  const d = livery('KÜKÜRTLÜ', 1.9, .3, '#111', '#ffcc33'); d.position.set(0, 2.88, 4.53); g.add(d);
  lights(g, 1.15, .9, 4.51, -4.51); for (const z of [3, -3]) { wheel(g, 1.1, z, 1.2); wheel(g, -1.1, z, 1.2); }
}
function buildGarbage(g: THREE.Group) {
  box(g, 2.3, 1.9, 2.2, '#15803d', 0, 1.55, 3.0); box(g, 2.0, .8, .06, glass(), 0, 1.95, 4.12); box(g, 2.4, 2.4, 5.2, '#16a34a', 0, 1.9, -.6); box(g, 2.42, .3, 5.22, '#facc15', 0, 1.3, -.6);
  lights(g, 1.0, .85, 4.1, -3.2); for (const z of [3, -1.8, -3]) { wheel(g, 1.05, z, 1.1); wheel(g, -1.05, z, 1.1); }
}
function buildIce(g: THREE.Group) {
  box(g, 2.0, 1.9, 4.4, '#fdf2f8', 0, 1.5, -.2); box(g, 1.9, 1.1, 1.4, '#fdf2f8', 0, .95, 2.4); box(g, 1.7, .6, .06, glass(), 0, 1.5, 3.12); box(g, 2.02, .35, 4.42, '#f472b6', 0, 1.0, -.2);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(.35, .8, 10), mat('#d9a066')); cone.rotation.x = Math.PI; cone.position.set(0, 3.0, -.2); g.add(cone);
  const sc = new THREE.Mesh(new THREE.SphereGeometry(.42, 10, 8), mat('#fbcfe8')); sc.position.set(0, 3.55, -.2); g.add(sc);
  lights(g, .95, .9, 3.12, -2.4); for (const z of [2.3, -1.4]) { wheel(g, .9, z); wheel(g, -.9, z); }
}
function buildMoto(g: THREE.Group) {
  box(g, .5, .5, 1.7, '#dc2626', 0, .6, 0); box(g, .4, .85, .3, '#1d4ed8', 0, 1.3, -.1); const hd = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), mat('#e9b48f')); hd.position.set(0, 1.95, -.05); g.add(hd);
  box(g, .26, .12, .26, '#dc2626', 0, 2.1, -.05); box(g, .62, .55, .6, '#f59e0b', 0, 1.15, -.95); wheel(g, 0, .65, .9); wheel(g, 0, -.65, .9);
}

// ---------- Meshy.ai van modelleri (public/assets/van-*.glb). Yüklenene kadar / hata olursa prosedürel gövde kalır. ----------
// Modellerin burnu -X yönünde; oyun ileri yönü +Z => Y ekseninde +90°. Tabanı y=0'a, boyu mevcut araç boyuna ölçeklenir.
interface VanModelSpec { file: string; len: number; wid?: number; hgt?: number; overlays: (g: THREE.Object3D) => void }
const VAN_MODELS: Partial<Record<VehKind, VanModelSpec>> = {
  vw: { file: 'van-transporter.glb', len: 4.9, wid: 1.96, hgt: 1.95, overlays: g => {
    // modelde yazı yok: mevcut beyaz "PEHLİVAN MARKET" yan yazıları + gece parlayan far/stoplar korunur
    for (const s of [-1, 1]) { const l = livery('PEHLİVAN MARKET', 2.1, .28, 'rgba(0,0,0,0)', '#ffffff'); l.position.set(s * .93, .8, -.5); l.rotation.y = s * Math.PI / 2; g.add(l); }
    lights(g, .94, .88, 2.42, -2.42);
  } },
  ford: { file: 'van-transit.glb', len: 6.4, overlays: g => {
    // modelde yazı yok: mevcut "PEHLİVAN MARKET" giydirmesi + gece parlayan far/stoplar eklenir
    for (const s of [-1, 1]) {
      const l = livery('PEHLİVAN MARKET', 3.4, .62, 'rgba(0,0,0,0)', '#c8202f'); l.position.set(s * .945, 1.72, -.85); l.rotation.y = s * Math.PI / 2; g.add(l);
      const l2 = livery('Osmangazi · Bursa', 2.7, .27, 'rgba(0,0,0,0)', '#334155'); l2.position.set(s * .945, 1.26, -.85); l2.rotation.y = s * Math.PI / 2; g.add(l2);
    }
    const back = livery('PEHLİVAN', 1.4, .36, 'rgba(0,0,0,0)', '#c8202f'); back.position.set(0, 1.85, -3.21); back.rotation.y = Math.PI; g.add(back);
    lights(g, .98, 1.02, 3.18, -3.18);
  } },
};
const vanCache = new Map<string, Promise<THREE.Group>>();
function fetchVan(file: string) {
  let p = vanCache.get(file);
  if (!p) {
    const url = new URL('assets/' + file, document.baseURI).href;
    p = new Promise<THREE.Group>((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(url, g => res(g.scene), undefined, rej));
    vanCache.set(file, p);
  }
  return p.then(s => s.clone(true));
}

export class Vehicle {
  group = new THREE.Group(); body = new THREE.Group(); front: THREE.Group[] = [];
  x = 0; z = 0; h = 0; v = 0; steer = 0;
  driver: string | null = null; driverName = ''; remoteAt = 0; lastBy = '';
  circles: number[]; r: number; maxV: number; wheelBase: number; len: number;
  private scene: THREE.Scene;
  plate: THREE.Sprite | null = null; modelLoaded = false; siren: THREE.Mesh[] = []; ai = false;
  constructor(public id: VehKind, public drivable: boolean, scene: THREE.Scene) {
    this.scene = scene;
    if (id === 'vw') { buildVW(this.body, this.front); this.circles = [-1.6, 0, 1.6]; this.r = .98; this.maxV = 19; this.wheelBase = 3.0; this.len = 4.9; }
    else if (id === 'ford') { buildFord(this.body, this.front); this.circles = [-2.3, -.8, .8, 2.4]; this.r = 1.04; this.maxV = 17; this.wheelBase = 3.75; this.len = 6.4; }
    else if (id === 'tucson') { buildCar(this.body, '#8d9296', 4.5, 1.65); this.circles = [-1.4, 0, 1.4]; this.r = .93; this.maxV = 0; this.wheelBase = 2.7; this.len = 4.5; }
    else if (id === 'taxi') { buildCar(this.body, '#f6c400', 4.4, 1.5); box(this.body, .5, .2, .3, '#222', 0, 1.6, -.2); this.circles = [-1.3, 0, 1.3]; this.r = .9; this.maxV = 0; this.wheelBase = 2.6; this.len = 4.4; }
    else if (id === 'police') {
      buildCar(this.body, '#f4f6f8', 4.6, 1.55); box(this.body, 1.82, .22, 4.62, '#1d4ed8', 0, .78, 0);
      this.siren = [box(this.body, .5, .16, .3, new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1515', emissiveIntensity: 1.5, roughness: .2, toneMapped: false }), -.3, 1.64, -.2), box(this.body, .5, .16, .3, new THREE.MeshStandardMaterial({ color: '#2a6bff', emissive: '#1e6bff', emissiveIntensity: 1.5, roughness: .2, toneMapped: false }), .3, 1.64, -.2)];
      this.circles = [-1.4, 0, 1.4]; this.r = .92; this.maxV = 0; this.wheelBase = 2.7; this.len = 4.6;
    }
    else if (id === 'car') { buildCar(this.body, ['#b91c1c', '#1e3a8a', '#e5e7eb', '#374151', '#15803d'][Math.floor(Math.random() * 5)], 4.3, 1.5); this.circles = [-1.3, 0, 1.3]; this.r = .9; this.maxV = 0; this.wheelBase = 2.6; this.len = 4.3; }
    else if (id === 'bus') { buildBus(this.body); this.circles = [-3.2, 0, 3.2]; this.r = 1.3; this.maxV = 0; this.wheelBase = 5; this.len = 9; }
    else if (id === 'garbage') { buildGarbage(this.body); this.circles = [-2.5, -.5, 1.5, 3.3]; this.r = 1.2; this.maxV = 0; this.wheelBase = 4.5; this.len = 7.5; }
    else if (id === 'icecream') { buildIce(this.body); this.circles = [-1.4, 0, 1.4]; this.r = 1.05; this.maxV = 0; this.wheelBase = 3; this.len = 5; }
    else if (id === 'moto') { buildMoto(this.body); this.circles = [0]; this.r = .6; this.maxV = 0; this.wheelBase = 1.3; this.len = 1.8; }
    else if (id === 'wcar') { buildCar(this.body, '#f8fafc', 4.4, 1.5); box(this.body, .3, .05, 4.3, '#ec4899', 0, 1.08, 0); const b = new THREE.Mesh(new THREE.SphereGeometry(.25, 8, 6), mat('#f43f5e')); b.position.set(0, 1.15, 1.5); this.body.add(b);
      for (const [x, c] of [[-.5, '#ef4444'], [0, '#3b82f6'], [.5, '#facc15']] as [number, string][]) { box(this.body, .02, .9, .02, '#555', x, 1.8, -1.6); const bl = new THREE.Mesh(new THREE.SphereGeometry(.2, 8, 6), mat(c)); bl.position.set(x, 2.4, -1.6); this.body.add(bl); }
      this.circles = [-1.3, 0, 1.3]; this.r = .9; this.maxV = 0; this.wheelBase = 2.6; this.len = 4.4; }
    else { buildCar(this.body, '#d8c7a4', 4.0, 1.5); this.circles = [-1.2, 0, 1.2]; this.r = .88; this.maxV = 0; this.wheelBase = 2.5; this.len = 4; }
    this.group.add(this.body); scene.add(this.group);
    if (VAN_MODELS[id]) this.loadVanModel(VAN_MODELS[id]!);
  }
  private loadVanModel(spec: VanModelSpec) {
    const procedural = [...this.body.children];
    fetchVan(spec.file).then(model => {
      const bb = new THREE.Box3().setFromObject(model);
      const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
      const s = spec.len / size.x;
      const inner = new THREE.Group(); inner.add(model);
      inner.rotation.y = Math.PI / 2;            // burun -X -> +Z
      // Meshy Transporter modeli basık/dar: boy çarpışma boyunda kalır, genişlik ve yükseklik eski gövdeye getirilir
      const sw = spec.wid ? spec.wid / size.z : s, sh = spec.hgt ? spec.hgt / size.y : s;
      inner.scale.set(s, sh, sw);
      inner.position.set(c.z * sw, -bb.min.y * sh, -c.x * s);
      const wrap = new THREE.Object3D(); wrap.name = 'vanModel'; wrap.add(inner);
      model.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        const src = m.material as THREE.MeshStandardMaterial;
        const mm = new THREE.MeshStandardMaterial({
          map: src.map,
          color: new THREE.Color(1.08, 1.08, 1.08),
          roughness: .34,
          metalness: .28,
          envMapIntensity: 1.35,
        });
        if (src.map) {
          src.map.anisotropy = 8;
          src.map.colorSpace = THREE.SRGBColorSpace;
          mm.emissive.set('#fff8ec');
          mm.emissiveMap = src.map;
          mm.emissiveIntensity = .08;
          mm.userData.day = .08;
          mm.userData.base = .22;
          NIGHT.mats.push(mm);
        }
        const env = this.scene.userData.envMap as THREE.Texture | undefined; if (env) mm.envMap = env;
        m.material = mm;
      });
      for (const o of procedural) o.visible = false;
      this.body.add(wrap);
      spec.overlays(wrap);
      this.modelLoaded = true;
    }).catch(err => console.warn('[vehicles] van modeli yüklenemedi, prosedürel gövde kullanılıyor', spec.file, err));
  }
  place(x: number, z: number, h: number) { this.x = x; this.z = z; this.h = h; this.sync(); }
  sync() { this.group.position.set(this.x, 0, this.z); this.group.rotation.y = this.h; for (const f of this.front) f.rotation.y = this.steer * .6; }
  circlePos(i: number) { const o = this.circles[i]; return { x: this.x + Math.sin(this.h) * o, z: this.z + Math.cos(this.h) * o }; }
  /** Arcade fizik. Dönüş: çarpma şiddeti (m/s) ve yaya çarpması */
  drive(dt: number, inp: { gas: number; steer: number; hand: boolean }, world: World, others: Vehicle[], peds: { x: number; z: number; hit?: () => void }[]) {
    // hız
    const g = inp.gas;
    if (g > 0) this.v += (this.v < -.3 ? 11 : 5.2 * (1 - Math.max(0, this.v) / this.maxV)) * g * dt;
    else if (g < 0) this.v += (this.v > .3 ? -11 : -4 * (1 + Math.min(0, this.v) / 6)) * -g * dt;
    else { const d = 2.2 * dt; this.v = Math.abs(this.v) < d ? 0 : this.v - Math.sign(this.v) * d; }
    if (inp.hand) { const d = 14 * dt; this.v = Math.abs(this.v) < d ? 0 : this.v - Math.sign(this.v) * d; }
    // direksiyon: yumuşak, hızla azalan açı (kolay sürüş)
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * (inp.steer ? 5 : 7));
    const maxA = .62 / (1 + Math.abs(this.v) / 10);
    this.h += this.v / this.wheelBase * Math.tan(this.steer * maxA) * dt * (inp.hand && Math.abs(this.v) > 4 ? 1.6 : 1);
    this.x += Math.sin(this.h) * this.v * dt; this.z += Math.cos(this.h) * this.v * dt;
    // çarpışma
    let impact = 0, ped = false, hitVeh: Vehicle | null = null;
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    for (let i = 0; i < this.circles.length; i++) {
      const p = this.circlePos(i), q = { x: p.x, z: p.z };
      let push = world.push(q, this.r);
      for (const o of others) if (o !== this) for (let k = 0; k < o.circles.length; k++) {
        const c = o.circlePos(k), dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz), m = this.r + o.r;
        if (d < m && d > 1e-4) { hitVeh = o; const pu = (m - d) / d; q.x += dx * pu; q.z += dz * pu; push = { x: push.x + dx * pu, z: push.z + dz * pu }; }
      }
      const pl = Math.hypot(push.x, push.z);
      if (pl > 1e-4) {
        this.x += push.x; this.z += push.z;
        const nx = push.x / pl, nz = push.z / pl; const vn = -(fx * nx + fz * nz) * this.v; // normal yönündeki hız
        if (vn > impact) impact = vn;
      }
    }
    if (impact > 2.4) this.v *= -.25; else if (impact > .2) this.v *= .9;
    // bordür / sürülebilir alan sınırı: kaldırıma, bina arasına ya da çapraz araziye çıkılmaz; yol kenarı boyunca kayar
    let curb = 0, cnx = 0, cnz = 0;
    for (let it = 0; it < 2; it++) for (let i = 0; i < this.circles.length; i++) {
      const p = this.circlePos(i), pu = curbPush(p.x, p.z); if (!pu) continue;
      const pl = Math.hypot(pu.x, pu.z); if (pl < 1e-5) continue;
      this.x += pu.x; this.z += pu.z;
      const nx = pu.x / pl, nz = pu.z / pl, vn = -(fx * nx + fz * nz) * this.v;
      if (vn > curb) { curb = vn; cnx = nx; cnz = nz; }
    }
    if (curb > .1) {
      this.v *= Math.max(.4, 1 - curb * .08);
      const dot = fx * cnx + fz * cnz;
      if (Math.abs(dot) < .9) { const tx = fx - cnx * dot, tz = fz - cnz * dot; let d = Math.atan2(tx, tz) - this.h; d = Math.atan2(Math.sin(d), Math.cos(d)); this.h += d * Math.min(1, dt * 7); }
    }
    for (const p of peds) {
      if (Math.abs(this.v) < 1.2) continue;
      for (let i = 0; i < this.circles.length; i++) { const c = this.circlePos(i); if (Math.hypot(p.x - c.x, p.z - c.z) < this.r + .35) { ped = true; p.hit?.(); break; } }
    }
    this.sync();
    for (const w of this.body.children) if (w instanceof THREE.Group) w.children[0].rotation.x += this.v * dt / .36;
    return { impact, ped, hitVeh, curb };
  }
}
