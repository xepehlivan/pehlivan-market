import * as THREE from 'three';
import { TASKS, HELPS } from './data';

export interface AABB { minX: number; maxX: number; minZ: number; maxZ: number }
export interface MapRect { x: number; z: number; w: number; d: number; c: string }
interface Door { panels: { mesh: THREE.Object3D; closed: THREE.Vector3; open: THREE.Vector3 }[]; cx: number; cz: number; range: number; t: number; wasOpen: boolean }

export const MARKET = { minX: -14, maxX: 14, minZ: -10, maxZ: 10 };
export const BOUNDS = { minX: -135, maxX: 135, minZ: -58, maxZ: 86 };
export const isInsideMarket = (x: number, z: number) => x > MARKET.minX && x < MARKET.maxX && z > MARKET.minZ && z < MARKET.maxZ;

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, o: THREE.MeshStandardMaterialParameters = {}) {
  const k = color + JSON.stringify(o);
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...o }); matCache.set(k, m); }
  return m;
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, rx = 0, ry = 0) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  return t;
}
export function textSprite(text: string, bg: string, fg: string, size: number, sub?: string) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  g.font = '800 46px system-ui,sans-serif';
  const w = Math.ceil(Math.max(g.measureText(text).width, sub ? g.measureText(sub).width * .6 : 0)) + 50, h = sub ? 112 : 72;
  c.width = w; c.height = h;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 46px system-ui,sans-serif';
  g.fillText(text, w / 2, sub ? 40 : h / 2 + 2);
  if (sub) { g.font = '700 28px system-ui,sans-serif'; g.globalAlpha = .85; g.fillText(sub, w / 2, 86); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(size * w / h, size, 1); s.renderOrder = 10; return s;
}
function signPlane(text: string, w: number, h: number, bg: string, fg: string, stroke?: string) {
  const tex = canvasTex(Math.round(w * 64), Math.round(h * 64), (g, cw, ch) => {
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    g.font = '900 ' + Math.round(ch * .62) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (stroke) { g.lineWidth = ch * .09; g.strokeStyle = stroke; g.strokeText(text, cw / 2, ch / 2 + 2); }
    g.fillStyle = fg; g.fillText(text, cw / 2, ch / 2 + 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: .5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: .25 }));
}

export class World {
  scene = new THREE.Scene();
  colliders: AABB[] = [];
  blockers: THREE.Object3D[] = [];
  mapRects: MapRect[] = [];
  marketUpper = new THREE.Group();
  sun!: THREE.DirectionalLight;
  doors: Door[] = [];
  onDoor?: () => void;
  private water: THREE.Mesh | null = null;
  private rng = 12345;

  constructor() {
    const s = this.scene;
    s.fog = new THREE.Fog('#dfe9f2', 70, 330);
    s.background = new THREE.Color('#bcd6ee');
    this.sky(); this.lights(); this.ground();
    this.market(); this.exterior(); this.neighborhood(); this.missionsOutside(); this.decor();
    s.add(this.marketUpper);
    this.validate();
  }
  private rand() { this.rng = (this.rng * 16807) % 2147483647; return this.rng / 2147483647; }

  box(w: number, h: number, d: number, m: THREE.Material | string, x: number, y: number, z: number, opt: { solid?: boolean; block?: boolean; parent?: THREE.Object3D; map?: string; cast?: boolean } = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m);
    mesh.position.set(x, y, z); mesh.castShadow = opt.cast !== false; mesh.receiveShadow = true;
    (opt.parent ?? this.scene).add(mesh);
    if (opt.solid) this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    if (opt.block) this.blockers.push(mesh);
    if (opt.map) this.mapRects.push({ x, z, w, d, c: opt.map });
    return mesh;
  }
  private plane(w: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.receiveShadow = true; this.scene.add(p); return p;
  }

  private sky() {
    const geo = new THREE.SphereGeometry(900, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#3f8fe6') }, mid: { value: new THREE.Color('#9fcaf0') }, bot: { value: new THREE.Color('#ffe6c4') } },
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vp; void main(){ float h = vp.y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.12, h)); gl_FragColor = vec4(c,1.0); }',
    });
    const sky = new THREE.Mesh(geo, m); sky.renderOrder = -1; sky.frustumCulled = false; this.scene.add(sky);
    // Uludağ silueti (Bursa'nın simgesi) — marketin arkasında
    const mnt = new THREE.Mesh(new THREE.ConeGeometry(330, 170, 7, 1), new THREE.MeshBasicMaterial({ color: '#7f95ad', fog: false }));
    mnt.position.set(-60, 60, -620); this.scene.add(mnt);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(110, 58, 7, 1), new THREE.MeshBasicMaterial({ color: '#eef4fa', fog: false }));
    cap.position.set(-60, 116, -620); this.scene.add(cap);
    const m2 = new THREE.Mesh(new THREE.ConeGeometry(240, 110, 6, 1), new THREE.MeshBasicMaterial({ color: '#90a6bc', fog: false }));
    m2.position.set(260, 30, -600); this.scene.add(m2);
    // bulutlar
    const cm = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .85, fog: false });
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group(); const x = (this.rand() - .5) * 900, z = -200 - this.rand() * 400, y = 120 + this.rand() * 80;
      for (let j = 0; j < 4; j++) { const b = new THREE.Mesh(new THREE.SphereGeometry(18 + this.rand() * 14, 10, 8), cm); b.position.set(j * 22 - 33, this.rand() * 8, this.rand() * 10); b.scale.y = .45; g.add(b); }
      g.position.set(x, y, z); this.scene.add(g);
    }
  }
  private lights() {
    this.scene.add(new THREE.HemisphereLight('#dff0ff', '#b9a98f', 1.15));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    sun.position.set(30, 45, 25); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera; c.left = -38; c.right = 38; c.top = 38; c.bottom = -38; c.near = 1; c.far = 140;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target); this.sun = sun;
  }
  followSun(x: number, z: number) {
    this.sun.position.set(x + 30, 45, z + 25); this.sun.target.position.set(x, 0, z); this.sun.target.updateMatrixWorld();
  }

  private ground() {
    const pave = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#c9c5bd'; g.fillRect(0, 0, w, w); g.strokeStyle = '#aaa59b'; g.lineWidth = 2;
      for (let y = 0; y < w; y += 32) for (let x = 0; x < w; x += 64) g.strokeRect(x + (y % 64 ? 32 : 0), y, 64, 32);
    }, 120, 70);
    this.plane(320, 180, new THREE.MeshStandardMaterial({ map: pave, roughness: .9 }), 0, -0.02, 14);
    const asphalt = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#3a3f45'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 1500; i++) { g.fillStyle = i % 2 ? '#454b52' : '#30353a'; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
    }, 1, 1);
    const roadX = (z: number, x0: number, x1: number) => {
      const t = asphalt.clone(); t.needsUpdate = true; t.repeat.set((x1 - x0) / 8, 1);
      this.plane(x1 - x0, 8, new THREE.MeshStandardMaterial({ map: t, roughness: .85 }), (x0 + x1) / 2, 0.005, z);
      for (let x = x0 + 2; x < x1; x += 6) this.plane(3, .22, mat('#f4f1e6', { roughness: .6 }), x, 0.012, z);
      this.mapRects.push({ x: (x0 + x1) / 2, z, w: x1 - x0, d: 8, c: '#4a5058' });
    };
    const roadZ = (x: number, z0: number, z1: number) => {
      const t = asphalt.clone(); t.needsUpdate = true; t.repeat.set(1, (z1 - z0) / 8);
      this.plane(8, z1 - z0, new THREE.MeshStandardMaterial({ map: t, roughness: .85 }), x, 0.004, (z0 + z1) / 2);
      for (let z = z0 + 2; z < z1; z += 6) if (Math.abs(z - 18) > 6) this.plane(.22, 3, mat('#f4f1e6', { roughness: .6 }), x, 0.012, z);
      this.mapRects.push({ x, z: (z0 + z1) / 2, w: 8, d: z1 - z0, c: '#4a5058' });
    };
    roadX(18, -150, 150); roadZ(-50, -70, 100); roadZ(45, -70, 100);
    // yaya geçitleri
    for (const cx of [-22, 0, 24, 60]) for (let i = -3; i <= 3; i++) this.plane(.6, 6.6, mat('#f6f6f2'), cx + i * 1.1, 0.014, 18);
    // kaldırım bordürleri
    for (const z of [14, 22]) this.box(300, .12, .25, '#e8e4dc', 0, .06, z, { cast: false });
  }

  private market() {
    const H = 4.2, T = 0.3;
    const floorTex = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#e7e9ec'; g.fillRect(0, 0, w, w); g.fillStyle = '#eff1f4'; g.fillRect(3, 3, w / 2 - 6, w / 2 - 6); g.fillRect(w / 2 + 3, w / 2 + 3, w / 2 - 6, w / 2 - 6);
      g.strokeStyle = '#b9bfc5'; g.lineWidth = 3; g.strokeRect(0, 0, w / 2, w / 2); g.strokeRect(w / 2, w / 2, w / 2, w / 2);
    }, 14, 10);
    this.plane(28, 20, new THREE.MeshStandardMaterial({ map: floorTex, roughness: .25, metalness: .05 }), 0, 0.02, 0);
    this.mapRects.push({ x: 0, z: 0, w: 28, d: 20, c: '#e9e4da' });
    const wall = mat('#f4f2ec', { roughness: .85 }), dark = mat('#40464c');
    const W = (w: number, d: number, x: number, z: number, m: THREE.Material = wall, h = H) => this.box(w, h, d, m, x, h / 2, z, { solid: true, block: true });
    // dış duvarlar
    W(24, T, -2, -10); W(1, T, 13.5, -10); W(T, 20, -14, 0); W(T, 20, 14, 0);
    // yükleme rampası kepengi (x 10..13)
    const dock = this.box(3, 3.2, .12, mat('#9aa3ab', { metalness: .4, roughness: .45 }), 11.5, 1.6, -10);
    this.box(3, 1, T, wall, 11.5, 3.7, -10, { block: true });
    this.doors.push({ panels: [{ mesh: dock, closed: dock.position.clone(), open: new THREE.Vector3(11.5, 4.6, -10) }], cx: 11.5, cz: -10, range: 4.5, t: 0, wasOpen: false });
    // ön cephe: alçak duvar + vitrin camı + üst bant
    const glass = new THREE.MeshPhysicalMaterial({ color: '#bfe3f5', roughness: .05, metalness: .1, transparent: true, opacity: .28, depthWrite: false });
    for (const [x0, x1] of [[-14, -2], [2, 14]]) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      this.box(w, .6, T, dark, cx, .3, 10, { block: true });
      const g = this.box(w, 2.6, .08, glass, cx, 1.9, 10, { cast: false, block: true }); g.renderOrder = 2;
      this.box(w, 1, T, dark, cx, 3.7, 10, { block: true });
      this.colliders.push({ minX: x0, maxX: x1, minZ: 9.85, maxZ: 10.15 });
      for (let x = x0 + 3; x < x1; x += 3) this.box(.12, 2.6, .14, dark, x, 1.9, 10);
    }
    this.box(4, 1, T, dark, 0, 3.7, 10, { block: true });
    // otomatik sürgülü kapı
    const pL = this.box(2, 3.2, .08, glass, -1, 1.6, 10.05, { cast: false }), pR = this.box(2, 3.2, .08, glass, 1, 1.6, 10.05, { cast: false });
    this.doors.push({ panels: [
      { mesh: pL, closed: new THREE.Vector3(-1, 1.6, 10.05), open: new THREE.Vector3(-2.9, 1.6, 10.2) },
      { mesh: pR, closed: new THREE.Vector3(1, 1.6, 10.05), open: new THREE.Vector3(2.9, 1.6, 10.2) }], cx: 0, cz: 10, range: 4.2, t: 0, wasOpen: false });
    this.box(2.8, .1, 1.2, mat('#1e2226', { roughness: .2 }), 0, .05, 10.8, { cast: false });
    // iç duvarlar: depo (x 6..14, z -10..-3) ve ofis (x 9..14, z -3..2)
    const iw = mat('#e9e6df'); const ih = 3;
    W(T, 7, 6, -6.5, iw, ih); W(1, T, 6.5, -3, iw, ih); W(5, T, 11.5, -3, iw, ih);
    W(T, 1.5, 9, -2.25, iw, ih); W(T, 2, 9, 1, iw, ih); W(5, T, 11.5, 2, iw, ih);
    const depoSign = signPlane('DEPO', 1.6, .45, '#3a3f44', '#ffcf1f'); depoSign.position.set(8, 2.6, -2.83); this.scene.add(depoSign);
    const ofSign = signPlane('OFİS', 1.4, .42, '#3a3f44', '#ffffff'); ofSign.position.set(8.83, 2.5, -.75); ofSign.rotation.y = -Math.PI / 2; this.scene.add(ofSign);
    // tavan + üst katlar (içeri girince gizlenir)
    const up = this.marketUpper;
    this.box(28.6, .4, 20.6, mat('#e8ecef'), 0, H + .2, 0, { parent: up });
    const fac = canvasTex(1024, 384, (g, w, h) => {
      g.fillStyle = '#f1ebe3'; g.fillRect(0, 0, w, h); g.fillStyle = '#7e3c42'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 14, w, 14);
      for (let f = 0; f < 3; f++) for (let i = 0; i < 8; i++) {
        const x = 30 + i * 124, y = 30 + f * 115;
        if (i < 2 || i > 5) { g.fillStyle = '#7e3c42'; g.fillRect(x - 10, y - 6, 112, 100); }
        g.fillStyle = '#2f4553'; g.fillRect(x + 12, y + 8, 68, 74); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 14, y + 10, 30, 70);
        g.fillStyle = '#e8edf2'; g.fillRect(x + 6, y + 80, 80, 6);
      }
    });
    const facM = new THREE.MeshStandardMaterial({ map: fac, roughness: .85 });
    const upper = new THREE.Mesh(new THREE.BoxGeometry(28.4, 9, 20.4), [mat('#efe7dc'), mat('#efe7dc'), mat('#d8d2c8'), mat('#efe7dc'), facM, mat('#efe7dc')]);
    upper.position.set(0, H + 4.9, 0); upper.castShadow = true; up.add(upper);
    this.box(28.8, .4, 20.8, mat('#c95a4b'), 0, H + 9.6, 0, { parent: up });
    const sign = signPlane('PEHLİVAN', 15, 1.4, '#5f666d', '#d42433', '#ffffff'); sign.position.set(0, H - .1 + 1.15, 10.38);
    this.box(28.6, 1.6, .4, mat('#5f666d'), 0, H + .9, 10.2, { parent: up });
    up.add(sign);
    // Türk bayrağı
    const flag = canvasTex(192, 128, (g, w, h) => { g.fillStyle = '#e30a17'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.arc(70, 64, 32, 0, 7); g.fill(); g.fillStyle = '#e30a17'; g.beginPath(); g.arc(79, 64, 26, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(112, 64, 11, 0, 7); g.fill(); });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial({ map: flag, side: THREE.DoubleSide })); fl.position.set(11, H + 11.6, 10.3); up.add(fl);
    this.box(.08, 4, .08, '#ccc', 9.45, H + 11, 10.3, { parent: up });
    // tavan LED panelleri (içeriden görünür)
    const led = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let x = -10; x <= 10; x += 5) for (let z = -7; z <= 7; z += 4.5) { const l = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .6), led); l.rotation.x = Math.PI / 2; l.position.set(x, H - .02, z); this.scene.add(l); }
    this.interior();
  }

  private interior() {
    const white = mat('#f7f7f5'), red = mat('#c8202f'), yel = mat('#ffcf1f');
    const pal = ['#e63946', '#f4a261', '#2a9d8f', '#264653', '#e9c46a', '#8338ec', '#ff006e', '#3a86ff', '#fb8500', '#06d6a0', '#ffffff', '#6d4c41'];
    const o = new THREE.Object3D(), col = new THREE.Color();
    const prods = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat('#ffffff', { roughness: .5 }), 2400); prods.castShadow = true; let k = 0;
    const tiers = [.3, .75, 1.2, 1.65];
    for (const gx of [-6, -2, 2]) {
      this.box(.2, 1.95, 8, white, gx, .98, -2, { map: '#cfd6dc' });
      this.colliders.push({ minX: gx - .5, maxX: gx + .5, minZ: -6.05, maxZ: 2.05 });
      this.box(1, .14, 8.04, red, gx, .07, -2);
      for (const z of [-6, 2]) this.box(.98, 1.95, .06, white, gx, .98, z);
      for (let bz = -5.3; bz <= 1.3; bz += 1.3) this.box(.7, .4, .8, '#c89d66', gx, 2.15, bz);
      const signM = signPlane(gx === -6 ? 'ATIŞTIRMALIK' : gx === -2 ? 'GIDA · MAKARNA' : 'DETERJAN · KİŞİSEL', 3, .45, '#c8202f', '#ffffff');
      signM.position.set(gx, 2.9, 2.1); this.scene.add(signM);
      for (const y of tiers) for (const sd of [-1, 1]) {
        this.box(.95, .04, 8, white, gx, y, -2, { cast: false });
        this.box(.03, .07, 8, (y * 10 | 0) % 2 ? yel : red, gx + sd * .48, y + .01, -2, { cast: false });
        for (let i = 0; i < 28; i++) {
          if (this.rand() < .06 || k >= 2400) continue;
          const h = .18 + this.rand() * .2; o.position.set(gx + sd * .28, y + .02 + h / 2, -5.85 + i * .28); o.scale.set(.32, h, .22); o.updateMatrix();
          prods.setMatrixAt(k, o.matrix); prods.setColorAt(k, col.set(pal[(this.rand() * pal.length) | 0])); k++;
        }
      }
    }
    prods.count = k; this.scene.add(prods);
    // soğuk dolaplar (arka duvar)
    for (let i = 0; i < 7; i++) {
      const x = -11.8 + i * 2.4, cl = i % 2 ? '#c8202f' : '#189c4b';
      this.box(2.3, 2.3, .9, cl, x, 1.15, -9.35);
      this.box(2, 1.8, .04, mat('#ffffff', { emissive: '#e8f6ff', emissiveIntensity: .7, roughness: .1 }), x, 1.2, -8.88, { cast: false });
      for (let r = 0; r < 4; r++) for (let q = 0; q < 7; q++) { o.position.set(x - .8 + q * .27, .5 + r * .43, -8.95); o.scale.set(.14, .28, .14); o.updateMatrix(); }
      const cans = new THREE.InstancedMesh(new THREE.CylinderGeometry(.07, .07, .28, 8), mat('#ffffff'), 28); let c = 0;
      for (let r = 0; r < 4; r++) for (let q = 0; q < 7; q++) { o.position.set(x - .8 + q * .27, .5 + r * .43, -8.98); o.scale.set(1, 1, 1); o.updateMatrix(); cans.setMatrixAt(c, o.matrix); cans.setColorAt(c, col.set(pal[(i + r + q) % pal.length])); c++; }
      this.scene.add(cans);
    }
    this.colliders.push({ minX: -13, maxX: 4, minZ: -10, maxZ: -8.85 });
    this.mapRects.push({ x: -4.5, z: -9.4, w: 17, d: 1, c: '#2a9d8f' });
    const cs = signPlane('SOĞUK İÇECEKLER', 5, .5, '#189c4b', '#ffffff'); cs.position.set(-5, 2.75, -8.88); this.scene.add(cs);
    // su yığını
    const bott = new THREE.InstancedMesh(new THREE.CylinderGeometry(.13, .13, .5, 10), mat('#a9d6ee', { transparent: true, opacity: .75, roughness: .1 }), 200); let b = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 14; j++) for (let y = 0; y < 3; y++) { o.position.set(-13.6 + i * .3, .27 + y * .52, -4.9 + j * .28); o.updateMatrix(); bott.setMatrixAt(b++, o.matrix); }
    bott.count = b; this.scene.add(bott); this.colliders.push({ minX: -14, maxX: -12.9, minZ: -5.1, maxZ: -.9 });
    // manav
    this.box(5, .7, 3, '#5b6066', -10.5, .35, 6, { solid: true, map: '#f08a24' });
    const fruits = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 10, 8), mat('#ffffff', { roughness: .45 }), 400); let f = 0;
    const fr = ['#ffcf1f', '#f27d16', '#9bc23b', '#e8442f', '#c0392b', '#7cb342'];
    for (let cx = 0; cx < 4; cx++) for (let cz = 0; cz < 2; cz++) {
      const X = -12.3 + cx * 1.2, Z = 5.3 + cz * 1.35; this.box(1.1, .25, 1.2, '#b07a3c', X, .83, Z);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { o.position.set(X - .36 + i * .24, 1.02 + this.rand() * .06, Z - .36 + j * .24); o.updateMatrix(); fruits.setMatrixAt(f, o.matrix); fruits.setColorAt(f, col.set(fr[(cx * 2 + cz) % fr.length]).offsetHSL(0, 0, (this.rand() - .5) * .1)); f++; }
    }
    fruits.count = f; fruits.castShadow = true; this.scene.add(fruits);
    const ms = signPlane('MANAV', 2.4, .5, '#22a861', '#ffffff'); ms.position.set(-10.5, 2.8, 7.6); ms.rotation.y = Math.PI; this.scene.add(ms);
    // dondurma dolabı
    this.box(2, .85, 1, '#f4f6f8', -3, .43, 6.5, { solid: true, map: '#9fd3f5' });
    this.box(1.9, .04, .9, mat('#bfe4f7', { transparent: true, opacity: .8, roughness: .1 }), -3, .87, 6.5);
    // ekmek tezgâhı
    this.box(3, 1.1, 1, '#a87a4a', 2, .55, 6, { solid: true, map: '#d9a35b' });
    const bread = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.08, .3, 4, 8), mat('#d9a35b'), 30); let bi = 0;
    for (let y = 0; y < 2; y++) for (let i = 0; i < 10; i++) { o.position.set(.7 + i * .27, 1.18 + y * .13, 6); o.rotation.set(0, 0, Math.PI / 2); o.updateMatrix(); bread.setMatrixAt(bi++, o.matrix); }
    o.rotation.set(0, 0, 0); this.scene.add(bread);
    const es = signPlane('TAZE EKMEK', 2.6, .45, '#a8642c', '#fff6dc'); es.position.set(2, 2.4, 6.55); es.rotation.y = Math.PI; this.scene.add(es);
    // kasa
    this.box(3, .95, 1, '#c8202f', 8, .48, 5.5, { solid: true, map: '#c8202f' });
    this.box(3.1, .06, 1.1, mat('#d7dadc', { metalness: .4, roughness: .3 }), 8, .97, 5.5);
    this.box(.55, .35, .45, '#2b2f33', 9, 1.17, 5.3);
    this.box(.5, .3, .05, mat('#7fd1ff', { emissive: '#3aa0ff', emissiveIntensity: .6 }), 9, 1.42, 5.1);
    const ks = signPlane('KASA', 1.4, .45, '#c8202f', '#ffffff'); ks.position.set(8, 2.6, 5.5); ks.rotation.y = Math.PI; this.scene.add(ks);
    // sigara dolabı
    this.box(.6, 2.2, 3, '#2b2f33', 13.5, 1.1, 6, { solid: true });
    for (let y = 0; y < 6; y++) for (let i = 0; i < 9; i++) this.box(.04, .2, .24, pal[(y * 3 + i) % pal.length], 13.18, .5 + y * .28, 4.85 + i * .29, { cast: false });
    // ofis
    this.box(2, .75, 1, '#8a6a4a', 12.5, .38, 0, { solid: true });
    this.box(.6, .02, .4, '#ffffff', 12.3, .76, -.1); this.box(.5, .35, .04, mat('#1d2a33', { emissive: '#2b6cb0', emissiveIntensity: .5 }), 12.6, .95, .3);
    this.box(.5, 1.6, .6, '#7d8790', 13.6, .8, -2.4, { solid: true });
    // depo koli yığınları ve palet
    for (const [x, z, n] of [[7, -9, 3], [13.2, -5, 2], [13.2, -7.8, 3]] as const) for (let i = 0; i < n; i++) this.box(1.1, .6, 1.1, '#c79a5b', x, .3 + i * .6, z, { solid: i === 0 });
    this.box(1.2, .15, 1, '#b07a3c', 9.6, .08, -8.6);
    // müşteri sepetleri
    for (let i = 0; i < 3; i++) this.box(.5, .3, .35, '#c8202f', 4 + i * .55, .15, 8.9);
  }

  private exterior() {
    // yükleme rampası ve kamyon
    this.box(4.6, .12, 4.4, '#8c939a', 11.5, .06, -12.2, { cast: false, map: '#8c939a' });
    this.truck(11.5, -19.6);
    this.van(6, 16.3);
    // dış klima ve konteyner
    this.box(1.4, .95, .6, '#d8dce0', -10.5, .5, 10.5, { solid: true });
    this.box(1.6, 1.2, 1.1, '#2d6a3e', -19.5, .6, 12.2, { solid: true, map: '#2d6a3e' });
    // sokak levhası
    this.box(.08, 3, .08, '#666', 14.8, 1.5, 11.2, { solid: true });
    const st = signPlane('Alemdar Mah. 1. Işıklı Sk. No:51', 4.2, .5, '#1d4ed8', '#ffffff'); st.position.set(14.8, 3.1, 11.25); this.scene.add(st);
    // komşu dükkanlar
    const shops: [number, number, string, string, number][] = [[-20.5, 8.6, 'FIRIN', '#a8642c', 9], [-29.5, 8.6, 'ECZANE', '#1f9d55', 11], [-38.6, 8.6, 'KASAP', '#9b2226', 8], [20, 7.6, 'BERBER', '#2b6cb0', 10], [28.5, 7.6, 'ÇAY OCAĞI', '#b45309', 8], [37, 7.6, 'KIRTASİYE', '#7c3aed', 12]];
    for (const [x, w, name, c, h] of shops) this.shop(x, -1, w, 15, h, name, c, 1);
    for (const [x, w, name, c, h] of [[-36, 18, 'LOKANTA', '#c2410c', 10], [32, 14, 'TEKSTİL', '#0e7490', 12]] as [number, number, string, string, number][]) this.shop(x, 36, w, 12, h, name, c, -1);
    // park
    this.park();
    // sokak lambaları ve ağaçlar
    for (let x = -126; x <= 126; x += 16) {
      if (Math.abs(x + 50) < 7 || Math.abs(x - 45) < 7) continue;
      this.lamp(x, 13.4); this.lamp(x + 8, 22.6);
      if (Math.abs(x) > 18) this.tree(x + 5, 12.9, .9);
      this.tree(x + 2, 25, 1);
    }
    for (let z = -50; z <= 80; z += 18) { if (Math.abs(z - 18) < 10) continue; this.lamp(-44.6, z); this.lamp(50.4, z + 9); this.tree(-55.5, z + 4, 1); this.tree(39.5, z + 6, .9); }
    // otobüs durağı
    this.box(4, .12, 1.4, '#3a3f44', -28, 2.5, 23.4); this.box(4, 2.4, .06, mat('#9ecbe0', { transparent: true, opacity: .45 }), -28, 1.2, 24.05, { solid: true });
    const bs = textSprite('🚌 Alemdar Durağı', '#1d4ed8', '#fff', .45); bs.position.set(-28, 3.2, 23.4); this.scene.add(bs);
  }
  private shop(x: number, z: number, w: number, d: number, h: number, name: string, c: string, face: 1 | -1) {
    const colors = ['#e6dfd7', '#d5dfe5', '#eadccb', '#d8d2e1', '#cfd9d6'];
    const base = colors[Math.abs(Math.round(x)) % colors.length];
    const fz = z + face * d / 2;
    this.box(w - .2, h, d, mat(base), x, h / 2, z, { solid: true, block: true, map: '#b9b3a8' });
    this.box(w - .6, 2.6, .1, mat('#9ecbe0', { roughness: .1, metalness: .2, emissive: '#3b5566', emissiveIntensity: .2 }), x, 1.5, fz + face * .06, { cast: false });
    const awn = this.box(w - .4, .12, 1.4, mat(c), x, 3.2, fz + face * .7); awn.rotation.x = face * .18;
    const sg = signPlane(name, Math.min(w - 1, name.length * .7 + 1.5), .8, '#ffffff', c); sg.position.set(x, 3.9, fz + face * .07); if (face < 0) sg.rotation.y = Math.PI; this.scene.add(sg);
    for (let f = 1; f * 3 + 1.5 < h; f++) for (let i = -1; i <= 1; i++) if (w > 6 || i === 0) this.box(1.4, 1.4, .06, mat('#557384', { roughness: .2 }), x + i * (w / 3.2), 3.4 + f * 3 - 1.2, fz + face * .04, { cast: false });
  }
  private park() {
    const grass = canvasTex(128, 128, (g, w) => { g.fillStyle = '#5c9a3e'; g.fillRect(0, 0, w, w); for (let i = 0; i < 600; i++) { g.fillStyle = i % 2 ? '#68a847' : '#548f37'; g.fillRect(Math.random() * w, Math.random() * w, 2, 3); } }, 16, 12);
    this.plane(40, 32, new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }), 0, 0.01, 46);
    this.mapRects.push({ x: 0, z: 46, w: 40, d: 32, c: '#4f8a34' });
    this.plane(3, 32, mat('#d8cdb8'), 0, 0.02, 46); this.plane(40, 3, mat('#d8cdb8'), 0, 0.02, 46);
    // fıskiye
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, .7, 32), mat('#cfc8bb')); basin.position.set(0, .35, 46); basin.castShadow = basin.receiveShadow = true; this.scene.add(basin);
    this.colliders.push({ minX: -3.2, maxX: 3.2, minZ: 42.8, maxZ: 49.2 });
    const water = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, .1, 32), mat('#4aa3d8', { roughness: .05, metalness: .3, transparent: true, opacity: .85 })); water.position.set(0, .66, 46); this.scene.add(water); this.water = water;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.35, .5, 2.4, 12), mat('#cfc8bb')); col.position.set(0, 1.2, 46); col.castShadow = true; this.scene.add(col);
    const ps = textSprite('🌳 Alemdar Parkı', '#22a861', '#fff', .6); ps.position.set(0, 4, 31); this.scene.add(ps);
    for (const [x, z, r] of [[-6, 46, 0], [6, 52, 0], [-1.6, 38, 1], [1.6, 55, 1]] as const) { const b = this.box(2, .45, .6, '#8a5a3a', x, .45, z, { solid: true }); if (r) b.rotation.y = Math.PI / 2; this.box(.2, .45, .5, '#333', x, .22, z); }
    for (let i = 0; i < 18; i++) { const x = -17 + this.rand() * 34, z = 32 + this.rand() * 28; if (Math.abs(x) < 3 || Math.abs(z - 46) < 3 || Math.hypot(x - 8, z - 45) < 4) continue; this.tree(x, z, .9 + this.rand() * .6); }
  }
  private lamp(x: number, z: number) {
    this.box(.14, 5.4, .14, '#2b3035', x, 2.7, z, { solid: true });
    this.box(1, .1, .26, '#2b3035', x, 5.4, z);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(.7, .05, .2), new THREE.MeshBasicMaterial({ color: '#fff6d6' })); bulb.position.set(x, 5.33, z); this.scene.add(bulb);
  }
  private trunkGeo = new THREE.CylinderGeometry(.14, .2, 1.8, 7);
  private leafGeo = new THREE.IcosahedronGeometry(1.2, 1);
  tree(x: number, z: number, s: number) {
    const t = new THREE.Mesh(this.trunkGeo, mat('#6b4a2e')); t.position.set(x, .9 * s, z); t.scale.setScalar(s); t.castShadow = true; this.scene.add(t);
    const l = new THREE.Mesh(this.leafGeo, mat(this.rand() > .5 ? '#3d7a34' : '#4c8c3a', { flatShading: true })); l.position.set(x, 2.5 * s, z); l.scale.set(s, s * 1.1, s); l.castShadow = true; this.scene.add(l);
    this.colliders.push({ minX: x - .25, maxX: x + .25, minZ: z - .25, maxZ: z + .25 });
    this.mapRects.push({ x, z, w: 1.6, d: 1.6, c: '#3d7a34' });
  }
  private van(x: number, z: number) {
    const g = new THREE.Group(); const b = (w: number, h: number, d: number, c: string | THREE.Material, px: number, py: number, pz: number) => this.box(w, h, d, c, px, py, pz, { parent: g });
    b(3.4, 1.7, 2, '#f4f4f2', -.6, 1.25, 0); b(1.4, 1.25, 2, '#c8202f', 1.7, 1.02, 0); b(.05, .55, 1.8, mat('#7fa6bb', { roughness: .1 }), 2.42, 1.35, 0);
    for (const [wx, wz] of [[-1.5, 1], [-1.5, -1], [1.6, 1], [1.6, -1]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .26, 16), mat('#1f1f1f')); w.rotation.x = Math.PI / 2; w.position.set(wx, .36, wz); g.add(w); }
    const sg = signPlane('PEHLİVAN MARKET', 3, .5, '#f4f4f2', '#c8202f'); sg.position.set(-.6, 1.4, 1.01); g.add(sg);
    const sg2 = sg.clone(); sg2.position.z = -1.01; sg2.rotation.y = Math.PI; g.add(sg2);
    g.position.set(x, 0, z); this.scene.add(g);
    this.colliders.push({ minX: x - 2.3, maxX: x + 2.5, minZ: z - 1.05, maxZ: z + 1.05 }); this.mapRects.push({ x, z, w: 4.8, d: 2.1, c: '#c8202f' });
  }
  private truck(x: number, z: number) {
    const g = new THREE.Group(); const b = (w: number, h: number, d: number, c: string, px: number, py: number, pz: number) => this.box(w, h, d, c, px, py, pz, { parent: g });
    b(2.6, 2.8, 5.2, '#f1f3f5', 0, 1.9, .8); b(2.5, 1.9, 1.8, '#1d4ed8', 0, 1.4, -2.7); b(2.3, .7, .05, '#9ecbe0', 0, 1.9, -3.61);
    for (const [wx, wz] of [[1.2, -2.6], [-1.2, -2.6], [1.2, 2], [-1.2, 2]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, .3, 16), mat('#1f1f1f')); w.rotation.z = Math.PI / 2; w.position.set(wx, .45, wz); g.add(w); }
    g.position.set(x, 0, z); this.scene.add(g);
    this.colliders.push({ minX: x - 1.35, maxX: x + 1.35, minZ: z - 3.7, maxZ: z + 3.4 }); this.mapRects.push({ x, z, w: 2.6, d: 7, c: '#1d4ed8' });
  }

  private missionsOutside() {
    // Bursa Sebze-Meyve Hali (açık kanopi)
    const hx = -95, hz = 41;
    for (const px of [-15, -5, 5, 15]) for (const pz of [-10, 10]) this.box(.6, 7, .6, '#8c939a', hx + px, 3.5, hz + pz, { solid: true });
    const roof = this.box(34, .5, 24, '#2f855a', hx, 7.2, hz, { map: '#2f855a' }); roof.rotation.z = .02;
    const hsf = signPlane('BURSA SEBZE-MEYVE HALİ', 14, 1.4, '#2f855a', '#ffffff'); hsf.position.set(hx, 6.2, hz - 12.05); hsf.rotation.y = Math.PI; this.scene.add(hsf);
    const fr = ['#f27d16', '#e8442f', '#9bc23b', '#ffcf1f', '#7cb342', '#c0392b'];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const cx = hx - 12 + i * 7, cz = hz - 3 + j * 8;
      this.box(4, .8, 2, '#8b5a2b', cx, .4, cz, { solid: true });
      for (let k = 0; k < 6; k++) this.box(.6, .3, .6, fr[(i + j + k) % fr.length], cx - 1.6 + (k % 3) * 1.6 / 1.5 + .2, .95, cz - .5 + Math.floor(k / 3) * 1);
    }
    this.label(hx, 29, '🥬 Hal', '#2f855a');
    // Toptancı deposu
    const tx = 95, tz = -32;
    this.box(26, 9, 16, mat('#d9d4cc'), tx, 4.5, tz, { solid: true, block: true, map: '#8a8378' });
    this.box(26.4, .4, 16.4, '#9aa3ab', tx, 9.2, tz);
    this.box(7, 5, .1, mat('#8f99a3', { metalness: .4 }), tx, 2.5, tz + 8.06, { cast: false });
    const ts = signPlane('TOPTANCI DEPOSU', 12, 1.3, '#f08a00', '#ffffff'); ts.position.set(tx, 7, tz + 8.07); this.scene.add(ts);
    for (const px of [-8, 8]) for (let i = 0; i < 2; i++) this.box(1.2, .9, 1, '#c79a5b', tx + px, .45 + i * .9, tz + 12, { solid: i === 0 });
    this.label(tx, -19, '📦 Toptancı', '#f08a00');
    // Banka / Kargo / Fatura noktası
    const bk: [number, string, string][] = [[58, 'BANKA', '#0b4ea2'], [68, 'KARGO', '#e0303f'], [78, 'FATURA · PTT', '#f2b705']];
    for (const [x, n, c] of bk) {
      this.box(8.6, 7, 8, mat('#e9e4dc'), x, 3.5, 36, { solid: true, block: true, map: '#b9b3a8' });
      this.box(8, .4, 1.6, mat(c), x, 3.4, 31.4);
      this.box(5, 2.6, .1, mat('#9ecbe0', { roughness: .1, emissive: '#3b5566', emissiveIntensity: .2 }), x, 1.4, 31.96, { cast: false });
      const sg = signPlane(n, 6.5, .9, c, n.startsWith('FATURA') ? '#1d2124' : '#ffffff'); sg.position.set(x, 4.6, 31.97); this.scene.add(sg);
    }
    this.label(68, 26.6, '🏦 Banka · Kargo · Fatura', '#0b4ea2');
  }
  private label(x: number, z: number, t: string, c: string) {
    this.box(.1, 2, .1, '#666', x + 2.2, 1, z, { solid: true });
    const l = textSprite(t, c, '#ffffff', .55); l.position.set(x + 2.2, 2.5, z); this.scene.add(l);
  }

  private neighborhood() {
    const reserved: AABB[] = [
      { minX: -150, maxX: 150, minZ: 11, maxZ: 28 }, { minX: -56, maxX: -44, minZ: -70, maxZ: 100 }, { minX: 39, maxX: 51, minZ: -70, maxZ: 100 },
      { minX: -44, maxX: 44, minZ: -30, maxZ: 64 }, { minX: -116, maxX: -72, minZ: 22, maxZ: 60 }, { minX: 74, maxX: 116, minZ: -46, maxZ: -10 },
      { minX: 51, maxX: 88, minZ: 24, maxZ: 46 }, { minX: 104, maxX: 120, minZ: 4, maxZ: 18 }, { minX: -82, maxX: -68, minZ: -16, maxZ: 0 }, { minX: -70, maxX: -56, minZ: 6, maxZ: 18 },
    ];
    const pal = ['#e6dfd7', '#d5dfe5', '#eadccb', '#d8d2e1', '#cfd9d6', '#efd9c3'];
    for (let x = -128; x <= 128; x += 17) for (let z = -50; z <= 80; z += 17) {
      const w = 8 + this.rand() * 6, d = 8 + this.rand() * 5, h = 7 + this.rand() * 12, cx = x + (this.rand() - .5) * 4, cz = z + (this.rand() - .5) * 4;
      const r = { minX: cx - w / 2 - 2, maxX: cx + w / 2 + 2, minZ: cz - d / 2 - 2, maxZ: cz + d / 2 + 2 };
      if (reserved.some(q => r.minX < q.maxX && r.maxX > q.minX && r.minZ < q.maxZ && r.maxZ > q.minZ)) continue;
      const c = pal[(this.rand() * pal.length) | 0];
      this.box(w, h, d, mat(c), cx, h / 2, cz, { solid: true, block: true, map: '#b9b3a8' });
      this.box(w + .3, .35, d + .3, '#b5533c', cx, h + .17, cz);
      this.box(w + .05, 1.4, d + .05, '#4a5158', cx, .7, cz, { cast: false });
      for (let fl = 1; fl < Math.floor(h / 2.8); fl++) for (const sd of [-1, 1]) this.box(w * .72, .9, .06, mat('#5c7e91', { roughness: .2 }), cx, 1.2 + fl * 2.8, cz + sd * (d / 2 + .02), { cast: false });
    }
    // sınır duvarı (görünmez)
    const B = BOUNDS;
    this.colliders.push({ minX: B.minX - 5, maxX: B.minX, minZ: B.minZ - 5, maxZ: B.maxZ + 5 }, { minX: B.maxX, maxX: B.maxX + 5, minZ: B.minZ - 5, maxZ: B.maxZ + 5 },
      { minX: B.minX, maxX: B.maxX, minZ: B.minZ - 5, maxZ: B.minZ }, { minX: B.minX, maxX: B.maxX, minZ: B.maxZ, maxZ: B.maxZ + 5 });
  }
  private decor() {
    // kaldırımda yaya bariyerleri ve saksılar
    for (const x of [-8, 8]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.45, .35, .6, 12), mat('#7b6a58')); p.position.set(x, .3, 11.6); p.castShadow = true; this.scene.add(p); this.colliders.push({ minX: x - .45, maxX: x + .45, minZ: 11.15, maxZ: 12.05 }); const l = new THREE.Mesh(this.leafGeo, mat('#4c8c3a', { flatShading: true })); l.scale.setScalar(.45); l.position.set(x, .85, 11.6); this.scene.add(l); }
  }

  blocked(x: number, z: number, r = 0.35) {
    return this.colliders.some(c => x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
  }
  private validate() {
    const bad: string[] = [];
    for (const t of TASKS) t.steps.forEach((s, i) => { if (this.blocked(s.x, s.z, .3)) bad.push(t.id + '#' + i); });
    for (const h of HELPS) if (this.blocked(h.x, h.z, .3)) bad.push(h.id);
    if (bad.length) console.warn('[world] engelli görev noktaları:', bad.join(', '));
  }
  // dairesel oyuncu - AABB çözümlemesi
  collide(p: THREE.Vector3, r = 0.35) {
    for (let it = 0; it < 2; it++) for (const c of this.colliders) {
      const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = (r - d) / d; p.x += dx * push; p.z += dz * push; }
        else { const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, t = c.maxZ - p.z, m = Math.min(l, rr, b, t);
          if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r; else if (m === b) p.z = c.minZ - r; else p.z = c.maxZ + r; }
      }
    }
  }
  update(dt: number, time: number, actors: { x: number; z: number }[]) {
    for (const d of this.doors) {
      const near = actors.some(a => Math.hypot(a.x - d.cx, a.z - d.cz) < d.range);
      if (near && !d.wasOpen) this.onDoor?.();
      d.wasOpen = near;
      d.t += ((near ? 1 : 0) - d.t) * Math.min(1, dt * 5);
      for (const p of d.panels) p.mesh.position.lerpVectors(p.closed, p.open, d.t);
    }
    if (this.water) this.water.position.y = .66 + Math.sin(time * 2) * .02;
  }
}
