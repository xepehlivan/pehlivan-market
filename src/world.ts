import * as THREE from 'three';
import { TASKS, HELPS } from './data';
import { buildCity, PolyGrid, NIGHT, streetFurniture } from './city';
import { buildCityDetails } from './citydetail';
import { STATION } from './places';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { asphaltPBR, sidewalkPBR, redWhiteCurbMat, ASPHALT_TILE, SIDEWALK_TILE } from './streetmat';

export interface AABB { minX: number; maxX: number; minZ: number; maxZ: number }
export interface MapRect { x: number; z: number; w: number; d: number; c: string }
interface Door { panels: { mesh: THREE.Object3D; closed: THREE.Vector3; open: THREE.Vector3 }[]; cx: number; cz: number; range: number; t: number; wasOpen: boolean }

export const MARKET = { minX: -14, maxX: 14, minZ: -10, maxZ: 10 };

/** Market binası 3D model ayarları (ölçek, yön ve konum tek yerden değiştirilebilir) */
export const MARKET_MODEL_CONFIG = {
  path: 'assets/market-facade.glb', // models/market_bina.glb kullanmak için public/models/ altına koyup burayı değiştir
  scale: { x: 28 / 1.643, y: 28 / 1.643, z: 20 / 1.097 },
  rotation: { x: 0, y: 0, z: 0 },
  position: { x: (28 / 1.643) * 0.05, y: (28 / 1.643) * 0.951, z: 10.2 - (20 / 1.097) * 0.545 },
};
/** Ön cephe kenar kapıları (dünya x): sol köşeye yakın sol kapı, GLB'deki kapı/basamak hizasındaki sağ kapı. Ortadan giriş yok. */
export const FRONT_DOORS = { left: -12.8, right: 8.8 };
/** Sağ yan duvara gömülü şifreli apartman giriş kapısı (şifre: 493), 4 katlı apartman ve çatı katı teras mangal noktaları */
export const APT_DOOR = { x: 10.06, z: -7.2, outX: 11.2, outZ: -7.2 };
export const APT_FLOOR_H = 3.6;
export const APT_TOP_Y = APT_FLOOR_H * 4;
export const APT_EXIT = { x: 1.7, z: 5.0 };
export const ROOF_BBQ = { x: -6.4, z: -1.8 };
export const DEPO_Y = -3.6;
/** Bodrum merdiveni: alt uç zBot (y=DEPO_Y), üst uç zTop (y=0, üst sahanlık zTop..zTop+1.3) */
export const DEPO_STAIR = { x0: 7.0, x1: 9.8, zBot: -7.9, zTop: -1.9 };
/** Market içindeki alt kat depo merdiveni girişi (market deposu köşesi) ve dönüş noktası */
export const DEPO_ENTRY = { x: 7.45, z: -8.6, backX: 7.45, backZ: -6.6 };
export const BOUNDS = { minX: -540, maxX: 540, minZ: -540, maxZ: 540 };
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
  const sm = new THREE.MeshStandardMaterial({ map: tex, roughness: .38, metalness: .05, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: .32, toneMapped: false });
  sm.userData.day = .28; sm.userData.base = 1.05; NIGHT.mats.push(sm);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), sm);
}

export class World {
  scene = new THREE.Scene();
  colliders: AABB[] = [];
  /** küçük dış mekân donatıları (ağaç, bank, çöp kutusu, baba, lamba direği): 8 m'lik ızgarada; yalnızca yayayken oyuncuyu durdurur (araç çarpışması değişmez) */
  props: AABB[] = [];
  private propGrid = new Map<number, AABB[]>();
  addProp(x: number, z: number, hx: number, hz = hx) {
    const c = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz }; this.props.push(c);
    const key = (Math.floor(x / 8) + 512) * 1024 + Math.floor(z / 8) + 512; let l = this.propGrid.get(key); if (!l) this.propGrid.set(key, l = []); l.push(c);
  }
  polys = new PolyGrid();
  blockers: THREE.Object3D[] = [];
  mapRects: MapRect[] = [];
  marketUpper = new THREE.Group();
  aptGroup = new THREE.Group();
  private aptStairF = 0;
  private rightWallCol: AABB = { minX: 13.85, maxX: 14.15, minZ: -10, maxZ: 10 };
  private outBuildingCol: AABB = { minX: -14.15, maxX: 10.18, minZ: -10.15, maxZ: 10.15 };
  private bbqEmberMat: THREE.MeshStandardMaterial | null = null;
  private bbqMeatGroup = new THREE.Group();
  private bbqSmoke: { m: THREE.Mesh; phase: number; ox: number; oz: number }[] = [];
  private bbqState: 'off' | 'lit' | 'cooking' | 'ready' = 'off';
  sun!: THREE.DirectionalLight;
  doors: Door[] = [];
  onDoor?: () => void;
  private water: THREE.Mesh | null = null;
  private clouds: THREE.Group[] = [];
  private cloudMat!: THREE.MeshBasicMaterial;
  private mountainMats: { mat: THREE.MeshBasicMaterial; day: THREE.Color; dusk: THREE.Color; night: THREE.Color }[] = [];
  private flagMesh: THREE.Mesh | null = null;
  private lampHalos: THREE.MeshBasicMaterial[] = [];
  private sunDir = new THREE.Vector3(0.48, 0.72, 0.42).normalize();
  private envReady = false;
  envMap: THREE.Texture | null = null;
  private envUsers: THREE.MeshStandardMaterial[] = [];
  useEnv(m: THREE.MeshStandardMaterial) { if (this.envMap) m.envMap = this.envMap; else this.envUsers.push(m); }
  private rng = 12345;

  constructor() {
    const s = this.scene;
    s.fog = new THREE.FogExp2('#d8e5f2', 0.0024);
    s.background = new THREE.Color('#a9cbee');
    this.sky(); this.lights(); buildCity(this, () => this.rand()); streetFurniture(this); buildCityDetails(this); this.street();
    this.market(); this.apartmentAndRoof(); this.basement(); this.exterior(); this.missionsOutside(); this.decor(); this.boundary();
    s.add(this.marketUpper);
    this.validate();
    this.loadMarketModel();
  }
  /** Meshy.ai ile üretilmiş market dış cephesi (public/assets/market-facade.glb). Yüklenene / hata olursa prosedürel bina kalır. */
  facadeLoaded = false;
  private loadMarketModel() {
    const { path, scale, rotation, position } = MARKET_MODEL_CONFIG;
    const url = new URL(path, document.baseURI).href;
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(url, g => {
      const model = g.scene;
      // Model ölçüleri: ön cephe (+Z) kapısı x≈-0.05, z≈0.545; zemin kat x -0.931..0.712, z -0.552..0.545; taban y≈-0.951
      model.scale.set(scale.x, scale.y, scale.z);
      model.rotation.set(rotation.x, rotation.y, rotation.z);
      model.position.set(position.x, position.y, position.z);
      model.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        const src = m.material as THREE.MeshStandardMaterial;
        const mm = new THREE.MeshStandardMaterial({
          map: src.map,
          color: new THREE.Color(1.14, 1.12, 1.10),
          roughness: .66,
          metalness: .08,
          envMapIntensity: .95,
          side: THREE.FrontSide
        });
        if (src.map) {
          src.map.anisotropy = 8;
          src.map.colorSpace = THREE.SRGBColorSpace;
          mm.emissive.set('#fff3dc');
          mm.emissiveMap = src.map;
          mm.emissiveIntensity = .1;
          mm.userData.day = .08;
          mm.userData.base = .32;
          NIGHT.mats.push(mm);
        }
        m.material = mm;
      });
      model.name = 'marketFacade';
      // prosedürel dış cephe (üst katlar, tabela bandı, bayrak) gizlenir; yükleme başarısızsa görünür kalır
      for (const c of this.marketUpper.children) c.visible = false;
      this.marketUpper.add(model);
      for (const o of this.facadeHide) o.visible = false;
      this.facadeLoaded = true;
      this.interiorGroup.visible = this.facadeInside;
      // Apartman giriş kapısını GLB binanın gerçek zemin kat sağ duvar yüzüne (x≈10.06) gömülü şekilde monte et
      this.aptDoorGroup.position.set(APT_DOOR.x + 0.02, 0, APT_DOOR.z);
      this.syncRightWallCollider();
    }, undefined, err => { console.warn('[world] market modeli yüklenemedi, prosedürel bina kullanılıyor', err); });
  }
  facadeHide: THREE.Object3D[] = [];
  /** market içi oda (zemin, tavan, duvarlar, raflar…): dışarıdayken gizlenir — GLB cephesinin sağından/solundan taşan iç mekân görünmez, çizim çağrısı azalır */
  interiorGroup = new THREE.Group();
  private interiorStart = -1;
  private facadeInside = false;
  private syncRightWallCollider() {
    if (!this.facadeInside && this.facadeLoaded) {
      this.rightWallCol.minX = 9.8; this.rightWallCol.maxX = 10.12;
      this.outBuildingCol.minX = -14.15; this.outBuildingCol.maxX = 10.18; this.outBuildingCol.minZ = -10.15; this.outBuildingCol.maxZ = 10.15;
    } else {
      this.rightWallCol.minX = 13.85; this.rightWallCol.maxX = 14.15;
      this.outBuildingCol.minX = 9999; this.outBuildingCol.maxX = 9999; this.outBuildingCol.minZ = 9999; this.outBuildingCol.maxZ = 9999;
    }
  }
  /** içerideyken prosedürel ön cephe duvarları görünür kalır (içeriden dışarısı görünmesin) */
  setInside(inside: boolean) {
    if (inside === this.facadeInside) return;
    this.facadeInside = inside;
    if (this.facadeLoaded) for (const o of this.facadeHide) o.visible = inside;
    this.interiorGroup.visible = (inside || !this.facadeLoaded) && !this.aptGroup.visible && !this.depoGroup.visible;
    this.syncRightWallCollider();
  }
  private aptDoorGroup = new THREE.Group();
  setBbqState(state: 'off' | 'lit' | 'cooking' | 'ready') {
    this.bbqState = state;
    if (this.bbqEmberMat) {
      this.bbqEmberMat.emissiveIntensity = state === 'off' ? 0.05 : state === 'lit' ? 1.8 : state === 'cooking' ? 2.6 : 1.5;
      this.bbqEmberMat.color.set(state === 'off' ? '#2c2826' : '#ff5511');
    }
    this.bbqMeatGroup.visible = state === 'cooking' || state === 'ready';
    this.bbqMeatGroup.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.isMeat) {
        (m.material as THREE.MeshStandardMaterial).color.set(state === 'ready' ? '#6e3418' : '#b8422b');
      }
    });
  }
  resetAptFloor() { this.aptStairF = 0; }
  /** 4 katlı apartman (Zemin + 1-3. kat 2'şer daire + 4. kat yarı ev / yarı açık mangal terası) yürüyüş & merdiven yüksekliği */
  aptCollide(p: { x: number; y: number; z: number }, r = 0.35) {
    const H = APT_FLOOR_H;
    // Dış bina sınırları
    p.x = Math.max(-9.85 + r, Math.min(9.85 - r, p.x));
    p.z = Math.max(-7.85 + r, Math.min(7.45 - r, p.z));

    const inStairWell = p.x > -2.15 && p.x < 2.15 && p.z < 2.05;
    let curF = Math.max(0, Math.min(4, Math.round(p.y / H)));

    // Merdiven yüksekliği (yumuşak eğim)
    if (inStairWell) {
      if (p.z <= -5.0) {
        // Ara sahanlık
        p.y = this.aptStairF * H + H * 0.5;
      } else if (p.x >= 0) {
        // 1. kol (sağ şerit): z=2.0 (kat y0) -> z=-5.0 (ara sahanlık y0 + H/2)
        if (p.z > 1.75 && p.y % H < 0.6) this.aptStairF = Math.min(3, Math.max(0, Math.round(p.y / H)));
        const t = Math.max(0, Math.min(1, (2.0 - p.z) / 7.0));
        p.y = this.aptStairF * H + t * (H * 0.5);
      } else {
        // 2. kol (sol şerit): z=-5.0 (ara sahanlık y0 + H/2) -> z=2.0 (üst kat y0 + H)
        if (p.z > 1.75 && Math.abs(p.y - Math.round(p.y / H) * H) < 0.6) {
          this.aptStairF = Math.max(0, Math.min(3, Math.round(p.y / H) - 1));
        }
        const t = Math.max(0, Math.min(1, (p.z + 5.0) / 7.0));
        p.y = this.aptStairF * H + (H * 0.5) + t * (H * 0.5);
      }
      curF = Math.max(0, Math.min(4, Math.round(p.y / H)));
    } else {
      // Sahanlık, daire içi veya çatı terası: tam kat kotu
      p.y = curF * H;
    }

    const boxes: AABB[] = [];
    // Merdiven boşluğu orta korkuluk / ayırıcı duvar (z: -4.9..2.0, x=0)
    if (inStairWell) {
      boxes.push({ minX: -0.14, maxX: 0.14, minZ: -4.9, maxZ: 2.0 });
      // Merdiven yan duvarları (merdivendeyken dışarı taşma olmasın)
      boxes.push({ minX: -2.35, maxX: -2.08, minZ: -8.0, maxZ: 2.0 });
      boxes.push({ minX: 2.08, maxX: 2.35, minZ: -8.0, maxZ: 2.0 });
    }
    if (!inStairWell && curF === 0) {
      // Zemin kat giriş holü sınırları + sol merdiven girişini kapat (bodrum yok)
      boxes.push({ minX: -10, maxX: -2.1, minZ: -8, maxZ: 7.6 });
      boxes.push({ minX: 2.1, maxX: 10, minZ: -8, maxZ: 7.6 });
      boxes.push({ minX: -2.2, maxX: 0.05, minZ: 1.85, maxZ: 2.15 });
    } else if (!inStairWell && curF >= 1 && curF <= 3) {
      // 1-3. katlar: sol & sağ daire duvarları (kapı boşlukları z: 3.8..5.4 açık)
      for (const sx of [-2.2, 2.2]) {
        boxes.push({ minX: sx - 0.12, maxX: sx + 0.12, minZ: -8.0, maxZ: 3.8 });
        boxes.push({ minX: sx - 0.12, maxX: sx + 0.12, minZ: 5.4, maxZ: 7.6 });
      }
      // Daire içi mobilya çarpışmaları (koltuk & yemek masası)
      boxes.push({ minX: -8.8, maxX: -6.2, minZ: 1.2, maxZ: 2.3 });
      boxes.push({ minX: 6.2, maxX: 8.8, minZ: 1.2, maxZ: 2.3 });
    } else if (!inStairWell && curF === 4) {
      // 4. kat (Çatı katı): sağ taraf Daire 7 (kapı z: 3.8..5.4 açık), sol taraf açık mangal terası (z: 2.4..7.6 açık geçit)
      boxes.push({ minX: 2.08, maxX: 2.32, minZ: -8.0, maxZ: 3.8 });
      boxes.push({ minX: 2.08, maxX: 2.32, minZ: 5.4, maxZ: 7.6 });
      boxes.push({ minX: -2.32, maxX: -2.08, minZ: -8.0, maxZ: 2.4 });
      // 4. katta sağ merdiven girişini kapat (5. kat yok; iniş sol koldan)
      boxes.push({ minX: -0.05, maxX: 2.2, minZ: 1.85, maxZ: 2.15 });
      // Çatı terası mangal ve masa çarpışmaları
      boxes.push({ minX: ROOF_BBQ.x - 0.9, maxX: ROOF_BBQ.x + 0.9, minZ: ROOF_BBQ.z - 0.55, maxZ: ROOF_BBQ.z + 0.55 });
      boxes.push({ minX: -7.6, maxX: -4.4, minZ: 2.2, maxZ: 4.2 });
    }

    for (let it = 0; it < 2; it++) for (const c of boxes) {
      const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else {
        const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, t = c.maxZ - p.z, m = Math.min(l, rr, b, t);
        if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r; else if (m === b) p.z = c.minZ - r; else p.z = c.maxZ + r;
      }
    }
  }

  /** Sağ yan duvara gömülü şifreli apartman giriş kapısı (493) + 4 katlı yürünür apartman (kat başına 2 daire, 4. kat yarı ev / yarı mangal terası) */
  private apartmentAndRoof() {
    // --- 1. Dışarıdaki apartman giriş kapısı (GLB sağ duvarına gömülü) ---
    const ag = this.aptDoorGroup;
    ag.position.set(APT_DOOR.x + 0.02, 0, APT_DOOR.z);
    const frameM = mat('#232931', { roughness: .42, metalness: .5 });
    const doorBgM = mat('#36414d', { roughness: .35, metalness: .35 });
    const glassM = new THREE.MeshStandardMaterial({ color: '#8ab4cc', roughness: .15, metalness: .35, emissive: '#ffdf9e', emissiveIntensity: .12 });
    glassM.userData.day = .08; glassM.userData.base = .65; NIGHT.mats.push(glassM);

    const putA = (w: number, h: number, d: number, m: THREE.Material | string, lx: number, y: number, lz: number) =>
      this.box(w, h, d, m, lx, y, lz, { parent: ag, cast: false });
    // Duvara gömülü çerçeve (arka yüz lx=-0.09 -> duvar içine 7 cm gömülür)
    putA(.18, 2.75, 1.55, frameM, 0, 1.38, 0);
    putA(.14, 2.6, 1.32, doorBgM, .03, 1.3, 0);
    putA(.12, 1.5, .86, glassM, .05, 1.55, 0);
    for (let k = -2; k <= 2; k++) putA(.14, 1.5, .04, frameM, .06, 1.55, k * .18);
    // Kapı kolu
    putA(.07, .28, .05, '#d4af37', .13, 1.12, .48);
    // Duvara sıfır ince sundurma + apartman ışığı
    putA(.34, .10, 1.72, frameM, .10, 2.82, 0);
    const lampM = new THREE.MeshStandardMaterial({ color: '#fff8de', emissive: '#ffd580', emissiveIntensity: .3, toneMapped: false });
    lampM.userData.day = .2; lampM.userData.base = 2.0; NIGHT.mats.push(lampM);
    putA(.12, .05, .52, lampM, .14, 2.75, 0);
    // Duvara monte şifreli diyafon tuş takımı (yeşil LED)
    putA(.07, .38, .22, '#1f2937', .07, 1.32, -.92);
    const ledM = new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.4, toneMapped: false });
    putA(.04, .05, .10, ledM, .10, 1.44, -.92);
    putA(.03, .16, .14, '#cbd5e1', .10, 1.28, -.92);
    // Duvara düz monte apartman tabelası
    const aptSign = signPlane('APARTMAN GİRİŞİ', 1.85, .38, '#1e3a5f', '#ffffff');
    aptSign.position.set(.12, 3.08, 0); aptSign.rotation.y = Math.PI / 2;
    ag.add(aptSign);
    this.scene.add(ag);
    this.mergeAptDoor();

    // --- 2. 4 Katlı Apartman İçi + Çatı Katı (Yarı Ev · Yarı Açık Mangal Terası) ---
    const root = this.aptGroup;
    root.visible = false; // yalnız apartmandayken (zone === 'apt') görünür — dışarıda 0 çizim çağrısı!
    const H = APT_FLOOR_H;
    const marbleTex = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#e7e2d8'; g.fillRect(0, 0, w, w);
      g.strokeStyle = '#cfc8bc'; g.lineWidth = 3;
      for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, w); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    }, 3, 4);
    const parquetTex = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#c49a6c'; g.fillRect(0, 0, w, w);
      for (let r = 0; r < 8; r++) {
        g.fillStyle = r % 2 ? '#b88c5e' : '#cca477';
        g.fillRect(0, r * 32, w, 30);
        g.fillStyle = 'rgba(70,42,18,.18)';
        g.fillRect((r % 2) * 128, r * 32, 3, 30);
      }
    }, 4, 6);
    const tileTex = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#a89f92'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const s = w / 4, k = (i * 3 + j * 5) % 4;
        g.fillStyle = ['#b88367', '#c28c6e', '#ae795d', '#be876b'][k];
        g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
      }
    }, 6, 8);
    const marbleM = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: .42 });
    const parquetM = new THREE.MeshStandardMaterial({ map: parquetTex, roughness: .62 });
    const tileM = new THREE.MeshStandardMaterial({ map: tileTex, roughness: .88 });
    const winGlassM = new THREE.MeshPhysicalMaterial({ color: '#c8e6f8', roughness: .06, metalness: .08, transparent: true, opacity: .28, depthWrite: false });
    const wallC = '#f3eee4', wallD = '#ddd6c8', railC = '#2c3238', woodC = '#7a4f2b', woodL = '#a67449';

    // --- 2A. Merdiven Çekirdeği (Zemin -> 4. Kat) ---
    const sg = new THREE.Group();
    const SB = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) =>
      this.box(w, h, d, c, x, y, z, { parent: sg, cast: false });
    const coreH = H * 4 + 3.2;
    // Arka duvar (z=-8, pencereli şerit) ve yan duvarlar
    SB(4.5, coreH, .22, wallC, 0, coreH / 2, -8.0);
    // Merdiven katları (4 uçuş: f = 0..3)
    for (let f = 0; f < 4; f++) {
      const y0 = f * H, yM = y0 + H * 0.5;
      // 1. kol (sağ şerit: x=1.1, z: 2.0 -> -5.0, 12 basamak)
      for (let i = 0; i < 12; i++) {
        const sy = y0 + (i + 0.5) * (H * 0.5 / 12);
        const sz = 2.0 - (i + 0.5) * (7.0 / 12);
        SB(1.92, H * 0.5 / 12 + .06, 7.0 / 12 + .05, '#ded8cc', 1.1, sy, sz);
      }
      // Ara sahanlık (z: -7.9..-5.0)
      SB(4.2, .16, 2.95, '#e4dfd4', 0, yM - .08, -6.45);
      // 2. kol (sol şerit: x=-1.1, z: -5.0 -> 2.0, 12 basamak)
      for (let i = 0; i < 12; i++) {
        const sy = yM + (i + 0.5) * (H * 0.5 / 12);
        const sz = -5.0 + (i + 0.5) * (7.0 / 12);
        SB(1.92, H * 0.5 / 12 + .06, 7.0 / 12 + .05, '#ded8cc', -1.1, sy, sz);
      }
      // Orta ayırıcı korkuluk duvarı + trabzan
      SB(.16, H, 7.0, wallD, 0, y0 + H / 2, -1.5);
      // Sıcak duvar aplik ışığı
      SB(.12, .24, .18, '#fff2c2', 0, yM + 1.45, -7.82);
    }
    // 4. kat merdiven kulesi çatısı (kiremit)
    SB(4.8, .22, 10.8, '#9b4733', 0, H * 4 + 3.25, -2.8);
    // Merdiven yan koridor duvarları (z: -8..2)
    SB(.18, H * 4, 9.8, wallC, -2.2, H * 2, -3.0); // sol merdiven duvarı 4. katta teras kapısına açılır
    SB(.18, coreH, 9.8, wallC, 2.2, coreH / 2, -3.0);
    // Zemin sol şerit korkuluğu (bodrum yok) & 4. kat sağ şerit korkuluğu (5. kat yok)
    SB(2.0, 1.05, .08, railC, -1.1, .52, 2.0);
    SB(2.0, 1.05, .08, railC, 1.1, H * 4 + .52, 2.0);
    this.mergeStaticInto(sg);
    root.add(sg);

    // --- 2B. Zemin Kat Giriş Holü (y = 0) ---
    const fg0 = new THREE.Group();
    const B0 = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) =>
      this.box(w, h, d, c, x, y, z, { parent: fg0, cast: false });
    const lobFl = new THREE.Mesh(new THREE.BoxGeometry(4.4, .14, 5.6), marbleM);
    lobFl.position.set(0, -.07, 4.8); lobFl.receiveShadow = true; fg0.add(lobFl);
    // MO-26: üst kat zemini tavan işlevi görür (çakışan plak yok)
    B0(.18, H, 5.6, wallC, -2.2, H / 2, 4.8); // sol duvar
    B0(.18, H, 5.6, wallC, 2.2, H / 2, 4.8); // sağ duvar (çıkış kapısı burada)
    B0(4.4, .9, .18, wallC, 0, .45, 7.6); B0(4.4, .7, .18, wallC, 0, H - .35, 7.6); // ön pencere bandı
    // Posta kutuları (7 daire)
    B0(.14, 1.1, 1.5, '#3b4a5a', -2.02, 1.45, 4.8);
    // Sokağa çıkış kapısı görseli (x=2.1, z=5.0)
    B0(.1, 2.4, 1.35, '#232931', 2.08, 1.2, 5.0);
    B0(.12, 2.25, 1.15, '#36414d', 2.06, 1.12, 5.0);
    B0(.06, .24, .05, '#d4af37', 1.98, 1.05, 4.65);
    // Tavan lambası
    B0(.6, .08, .6, '#fff8dc', 0, H - .18, 4.8);
    this.mergeStaticInto(fg0);
    const lobWin = new THREE.Mesh(new THREE.PlaneGeometry(4.0, H - 1.6), winGlassM);
    lobWin.position.set(0, .9 + (H - 1.6) / 2, 7.58); lobWin.rotation.y = Math.PI; fg0.add(lobWin);
    const dirSign = signPlane('PEHLİVAN APARTMANI · 4 KAT', 2.1, .36, '#1e3a5f', '#ffffff');
    dirSign.position.set(-2.08, 2.35, 4.8); dirSign.rotation.y = Math.PI / 2; fg0.add(dirSign);
    const outSign = signPlane('🚪 SOKAĞA ÇIKIŞ', 1.6, .34, '#c8202f', '#ffffff');
    outSign.position.set(2.05, 2.65, 5.0); outSign.rotation.y = -Math.PI / 2; fg0.add(outSign);
    const f0Sign = signPlane('ZEMİN · GİRİŞ', 1.3, .28, '#334155', '#ffcf1f');
    f0Sign.position.set(0, 2.65, 2.15); fg0.add(f0Sign);
    root.add(fg0);

    // --- 2C. Yardımcı: Cozy Türk Dairesi (Daire 1..7) ---
    const palettes = [
      { wall: '#f6efe4', sofa: '#3b6e8c', rug: '#c84b31', cab: '#e9e4d8' },
      { wall: '#f2f0e6', sofa: '#4a7c59', rug: '#d49a3a', cab: '#dfe6e9' },
      { wall: '#f7eee8', sofa: '#8c4a5e', rug: '#2f6690', cab: '#efe7dc' },
      { wall: '#eef3f0', sofa: '#5b6d8a', rug: '#c96a3b', cab: '#e6e2d8' },
      { wall: '#f5f1e6', sofa: '#7a5c43', rug: '#3d7a6e', cab: '#ece8df' },
      { wall: '#f3eef5', sofa: '#3f5f7a', rug: '#b84a4a', cab: '#e8e4dc' },
      { wall: '#f8f2e6', sofa: '#2f6f6d', rug: '#d97736', cab: '#f0ebe1' }, // Daire 7 Çatı Katı
    ];
    const buildAptRoom = (parent: THREE.Group, y0: number, side: -1 | 1, daireNo: number, isPenthouse = false) => {
      const pal = palettes[(daireNo - 1) % palettes.length];
      const cx = side * 6.1; // x: -10..-2.2 veya 2.2..10
      const BR = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) =>
        this.box(w, h, d, c, x, y0 + y, z, { parent, cast: false });
      // Parke zemin + tavan
      const fl = new THREE.Mesh(new THREE.BoxGeometry(7.8, .14, 15.6), parquetM);
      fl.position.set(cx, y0 - .07, -.2); fl.receiveShadow = true; parent.add(fl);
      BR(7.9, .16, 15.8, '#f0ece4', cx, H - .08, -.2);
      if (isPenthouse) {
        // Çatı katı ev yarısının üstüne eğimli kiremit çatı
        BR(8.2, .28, 16.2, '#9b4733', cx, H + .14, -.2);
      }
      // Dış duvarlar (pencereli)
      const ox = side * 10.0;
      BR(.2, .95, 15.6, pal.wall, ox, .475, -.2); // yan duvar alt
      BR(.2, .75, 15.6, pal.wall, ox, H - .375, -.2); // yan duvar üst
      for (const pz of [-6.2, 0.2, 6.2]) BR(.2, H - 1.7, 2.2, pal.wall, ox, .95 + (H - 1.7) / 2, pz); // yan pencere sütunları
      BR(7.8, H, .2, pal.wall, cx, H / 2, -8.0); // arka duvar
      BR(7.8, .95, .2, pal.wall, cx, .475, 7.6); BR(7.8, .75, .2, pal.wall, cx, H - .375, 7.6); // ön pencere altı/üstü
      for (const px of [side * 2.7, side * 9.5]) BR(1.1, H - 1.7, .2, pal.wall, px, .95 + (H - 1.7) / 2, 7.6);
      // Koridor ayırıcı duvarı (kapı boşluğu z: 3.8..5.4 açık!)
      const ix = side * 2.2;
      BR(.18, H, 11.8, pal.wall, ix, H / 2, -2.1); // z: -8..3.8
      BR(.18, H, 2.2, pal.wall, ix, H / 2, 6.5); // z: 5.4..7.6
      BR(.18, H - 2.35, 1.6, pal.wall, ix, 2.35 + (H - 2.35) / 2, 4.6); // kapı üstü lento
      // Ahşap kapı kasası + aralık kapı kanadı
      BR(.22, 2.35, .1, woodC, ix, 1.175, 3.82); BR(.22, 2.35, .1, woodC, ix, 1.175, 5.38); BR(.22, .1, 1.66, woodC, ix, 2.35, 4.6);
      BR(.95, 2.25, .06, woodL, ix + side * .52, 1.125, 3.86); // içeri doğru açık kapı kanadı
      // Salon halısı (kilim)
      BR(3.2, .025, 2.4, pal.rug, cx, .015, 2.2);
      BR(2.7, .03, 1.9, '#f4e7d3', cx, .018, 2.2);
      // Koltuk + sehpa + TV ünitesi
      BR(2.5, .44, .92, pal.sofa, cx + side * 1.4, .22, 1.75);
      BR(2.5, .52, .22, pal.sofa, cx + side * 1.4, .68, 1.38);
      BR(1.1, .38, .65, woodL, cx + side * .6, .19, 3.0);
      BR(1.8, .55, .45, woodC, cx - side * 1.6, .275, 2.2);
      BR(1.3, .75, .07, '#1b1f24', cx - side * 1.6, .98, 2.2);
      // Yemek masası + 4 sandalye
      BR(1.8, .08, 1.0, woodL, cx, .76, -2.0);
      for (const dx of [-.75, .75]) for (const dz of [-.38, .38]) BR(.08, .74, .08, woodC, cx + dx, .37, -2.0 + dz);
      for (const sx2 of [-.45, .45]) for (const sz2 of [-.75, .75]) BR(.42, .45, .42, pal.sofa, cx + sx2, .225, -2.0 + sz2);
      // Mutfak tezgâhı + üst dolaplar (arka duvarda)
      BR(4.6, .88, .72, pal.cab, cx, .44, -7.45);
      BR(4.6, .06, .76, '#64748b', cx, .90, -7.45);
      BR(4.6, .78, .42, pal.cab, cx, 2.15, -7.62);
      // Tavan lambaları
      BR(.55, .08, .55, '#fff6d6', cx, H - .18, 2.2);
      BR(.55, .08, .55, '#fff6d6', cx, H - .18, -3.5);
      // Pencere camları + Daire plakası (mergeStaticInto dışında kalır: transparent / map)
      const fw = new THREE.Mesh(new THREE.PlaneGeometry(5.6, H - 1.7), winGlassM);
      fw.position.set(cx, y0 + .95 + (H - 1.7) / 2, 7.58); fw.rotation.y = Math.PI; parent.add(fw);
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(4.2, H - 1.7), winGlassM);
      sw.position.set(ox - side * .02, y0 + .95 + (H - 1.7) / 2, 3.2); sw.rotation.y = -side * Math.PI / 2; parent.add(sw);
      const label = isPenthouse ? 'DAİRE 7 · ÇATI KATI' : 'DAİRE ' + daireNo;
      const dp = signPlane(label, isPenthouse ? 1.85 : 1.15, .28, '#1e3a5f', '#ffcf1f');
      dp.position.set(ix - side * .12, y0 + 2.6, 4.6); dp.rotation.y = -side * Math.PI / 2; parent.add(dp);
    };

    // --- 2D. Katlar 1, 2, 3 (Her katta 2 daire: 1-2, 3-4, 5-6) ---
    for (let f = 1; f <= 3; f++) {
      const y0 = f * H;
      const fg = new THREE.Group();
      const fl = new THREE.Mesh(new THREE.BoxGeometry(4.4, .14, 5.6), marbleM);
      fl.position.set(0, y0 - .07, 4.8); fl.receiveShadow = true; fg.add(fl);
      // MO-26: çakışan tavan plağı kaldırıldı (üst kat zemini kullanır)
      this.box(4.4, .95, .18, wallC, 0, y0 + .475, 7.6, { parent: fg, cast: false });
      this.box(4.4, .75, .18, wallC, 0, y0 + H - .375, 7.6, { parent: fg, cast: false });
      this.box(.5, .08, .5, '#fff8dc', 0, y0 + H - .18, 4.8, { parent: fg, cast: false });
      buildAptRoom(fg, y0, -1, (f - 1) * 2 + 1, false);
      buildAptRoom(fg, y0, 1, (f - 1) * 2 + 2, false);
      this.mergeStaticInto(fg);
      const hw = new THREE.Mesh(new THREE.PlaneGeometry(4.0, H - 1.7), winGlassM);
      hw.position.set(0, y0 + .95 + (H - 1.7) / 2, 7.58); hw.rotation.y = Math.PI; fg.add(hw);
      const fn = signPlane(f + '. KAT', 1.0, .28, '#334155', '#ffcf1f');
      fn.position.set(0, y0 + 2.65, 2.15); fg.add(fn);
      root.add(fg);
    }

    // --- 2E. 4. Kat (Çatı Katı, y = 14.4): Sağ Yarı Tek Daire (Daire 7) + Sol Yarı Açık Mangal Terası ---
    const y4 = APT_TOP_Y;
    const f4 = new THREE.Group();
    // Sağ yarı: Daire 7 · Çatı Katı
    buildAptRoom(f4, y4, 1, 7, true);
    // Sol yarı (açık teras) + ön sahanlık: merdiven boşluğu (x=-2.2..2.2, z=-8..2) tamamen açık!
    const terFlL = new THREE.Mesh(new THREE.BoxGeometry(7.8, .16, 15.6), tileM);
    terFlL.position.set(-6.1, y4 - .08, -.2); terFlL.receiveShadow = true; f4.add(terFlL);
    const terFlF = new THREE.Mesh(new THREE.BoxGeometry(4.4, .16, 5.6), marbleM);
    terFlF.position.set(0, y4 - .08, 4.8); terFlF.receiveShadow = true; f4.add(terFlF);
    // 4. kat merdiven sahanlığından açık terasa net çıkış kapısı (x=-2.2, z=3.4..6.2)
    this.box(.22, 2.55, .18, '#1e293b', -2.2, y4 + 1.275, 3.35, { parent: f4, cast: false });
    this.box(.22, 2.55, .18, '#1e293b', -2.2, y4 + 1.275, 6.25, { parent: f4, cast: false });
    this.box(.26, .24, 3.1, '#1e293b', -2.2, y4 + 2.62, 4.8, { parent: f4, cast: false });
    this.box(.85, .025, 2.6, '#facc15', -2.2, y4 + .015, 4.8, { parent: f4, cast: false });
    const openDoorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.35, .06), winGlassM);
    openDoorGlass.position.set(-2.78, y4 + 1.18, 3.48); f4.add(openDoorGlass);
    this.box(1.18, .08, .08, '#1e293b', -2.78, y4 + 2.36, 3.48, { parent: f4, cast: false });
    // Teras parapet duvarı + demir korkuluk (sol x=-10, arka z=-8, ön z=7.6)
    const paraM = mat('#dad4c8', { roughness: .85 });
    const railM = mat(railC, { roughness: .45, metalness: .6 });
    const tWalls: [number, number, number, number][] = [
      [.32, 15.6, -9.85, -.2], [8.0, .32, -6.0, -7.85], [12.2, .32, -3.9, 7.45],
    ];
    for (const [w, d, x, z] of tWalls) {
      this.box(w, .82, d, paraM, x, y4 + .41, z, { parent: f4, cast: false });
      this.box(w > d ? w : .07, .07, d > w ? d : .07, railM, x, y4 + 1.15, z, { parent: f4, cast: false });
    }
    for (let z = -7.5; z <= 7.0; z += 3.5) this.box(.06, .34, .06, railM, -9.85, y4 + .98, z, { parent: f4, cast: false });
    for (let x = -9.5; x <= 2.0; x += 2.8) this.box(.06, .34, .06, railM, x, y4 + .98, 7.45, { parent: f4, cast: false });

    // Kömürlü mangal + ahşap teras masası + şemsiye + pergola (yerel y = 0..3.3 -> subgroup y = y4)
    const tg = new THREE.Group();
    tg.position.set(0, y4, 0);
    const bx = ROOF_BBQ.x, bz = ROOF_BBQ.z;
    const ironM = mat('#202428', { roughness: .48, metalness: .65 });
    for (const lx of [-.65, .65]) for (const lz of [-.35, .35]) this.box(.06, .75, .06, ironM, bx + lx, .375, bz + lz, { parent: tg, cast: false });
    this.box(1.45, .34, .78, ironM, bx, .82, bz, { parent: tg, cast: false });
    this.box(.55, .06, .74, mat('#9a6b42', { roughness: .8 }), bx + .98, .78, bz, { parent: tg, cast: false });
    this.box(1.48, .08, .08, '#9aa2ab', bx, 1.02, bz - .38, { parent: tg, cast: false });
    for (let i = -5; i <= 5; i++) this.box(.03, .02, .68, '#b8bec5', bx + i * .12, 1.01, bz, { parent: tg, cast: false });

    // Ahşap teras masası + tabureler + şemsiye + pergola
    const woodM = mat('#8a5a36', { roughness: .75 });
    this.box(2.8, .12, 1.5, woodM, -6.0, .78, 3.2, { parent: tg, cast: false });
    for (const lx of [-7.15, -4.85]) for (const lz of [2.6, 3.8]) this.box(.12, .76, .12, '#3a2d24', lx, .38, lz, { parent: tg, cast: false });
    for (const [cx, cz] of [[-6.9, 4.35], [-6.0, 4.35], [-5.1, 4.35], [-6.9, 2.05], [-6.0, 2.05], [-5.1, 2.05]] as const) {
      this.box(.46, .08, .46, '#e5e7eb', cx, .48, cz, { parent: tg, cast: false });
      this.box(.08, .46, .08, '#9ca3af', cx - .14, .23, cz - .14, { parent: tg, cast: false });
      this.box(.08, .46, .08, '#9ca3af', cx + .14, .23, cz + .14, { parent: tg, cast: false });
    }
    this.box(.07, 2.9, .07, '#4b5563', -6.0, 1.45, 3.2, { parent: tg, cast: false });
    const umb = new THREE.Mesh(new THREE.ConeGeometry(2.2, .85, 8, 1, true), mat('#c8202f', { side: THREE.DoubleSide }));
    umb.position.set(-6.0, 2.95, 3.2); tg.add(umb);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.14, .18, .38, 10), mat('#cbd5e1', { metalness: .7, roughness: .25 }));
    pot.position.set(-5.3, 1.03, 3.2); tg.add(pot);
    for (const px of [-9.2, -3.0]) for (const pz of [-4.4, 5.2]) this.box(.16, 3.1, .16, '#5c3d28', px, 1.55, pz, { parent: tg, cast: false });
    for (const pz of [-4.4, 5.2]) this.box(6.4, .12, .12, '#5c3d28', -6.1, 3.1, pz, { parent: tg, cast: false });
    this.mergeStaticInto(tg);

    // Kömür yatağı (dinamik parlaklık) + köfte/sucuk/biber şişleri + duman + gece ışıkları
    this.bbqEmberMat = new THREE.MeshStandardMaterial({ color: '#2c2826', emissive: '#ff4a08', emissiveIntensity: 0.05, roughness: .9 });
    const embers = new THREE.Mesh(new THREE.BoxGeometry(1.28, .08, .62), this.bbqEmberMat);
    embers.position.set(bx, .96, bz); tg.add(embers);
    this.bbqMeatGroup.visible = false;
    for (let i = 0; i < 4; i++) {
      const sz = bz - .22 + i * .145;
      this.box(1.18, .02, .02, '#d1d5db', bx, 1.06, sz, { parent: this.bbqMeatGroup, cast: false });
      for (let k = 0; k < 5; k++) {
        const isPep = k % 2 === 1;
        const m = new THREE.Mesh(
          isPep ? new THREE.BoxGeometry(.09, .06, .08) : new THREE.CylinderGeometry(.045, .045, .12, 8),
          new THREE.MeshStandardMaterial({ color: isPep ? '#2e7d32' : '#b8422b', roughness: .6 }),
        );
        m.rotation.z = Math.PI / 2; m.position.set(bx - .36 + k * .18, 1.07, sz);
        if (!isPep) m.userData.isMeat = true;
        this.bbqMeatGroup.add(m);
      }
    }
    tg.add(this.bbqMeatGroup);
    const smG = new THREE.SphereGeometry(.18, 7, 6);
    for (let i = 0; i < 8; i++) {
      const smM = new THREE.MeshBasicMaterial({ color: '#e5e7eb', transparent: true, opacity: 0, depthWrite: false });
      const sm = new THREE.Mesh(smG, smM);
      const ox = bx + (i % 3 - 1) * .28, oz = bz + ((i % 2) - .5) * .18;
      sm.position.set(ox, 1.15, oz); tg.add(sm);
      this.bbqSmoke.push({ m: sm, phase: i / 8, ox, oz });
    }
    const bulbCols = ['#ffd166', '#ff6b6b', '#4ecdc4', '#ffe66d', '#a8dadc'];
    for (let i = 0; i < 7; i++) {
      const bm = new THREE.MeshStandardMaterial({ color: bulbCols[i % bulbCols.length], emissive: bulbCols[i % bulbCols.length], emissiveIntensity: .35, toneMapped: false });
      bm.userData.day = .2; bm.userData.base = 2.0; NIGHT.mats.push(bm);
      const b = new THREE.Mesh(new THREE.SphereGeometry(.09, 6, 5), bm);
      b.position.set(-8.8 + i * .9, 2.95, 5.2); tg.add(b);
    }
    const bbqSign = signPlane('🔥 MANGAL', 1.4, .32, '#b91c1c', '#fff6dc');
    bbqSign.position.set(bx, 1.68, bz - .42); tg.add(bbqSign);
    f4.add(tg);
    this.mergeStaticInto(f4);
    const f4Sign = signPlane('4. KAT · ⬅️ TERAS & MANGAL', 2.25, .36, '#1e3a5f', '#ffcf1f');
    f4Sign.position.set(0, y4 + 2.65, 2.15); f4.add(f4Sign);
    const terSign = signPlane('🔥 TERAS & MANGAL ÇIKIŞI →', 2.45, .44, '#b91c1c', '#ffffff');
    terSign.position.set(-2.04, y4 + 2.92, 4.8); terSign.rotation.y = Math.PI / 2; f4.add(terSign);
    root.add(f4);
    this.scene.add(root);
  }

  /** Apartman kapısının dokusuz, gece değişmeyen parçaları tek mesh: market önünden bakınca görüş alanında kaldığı için +~11 çizim çağrısı yapıyordu. Görünüm aynı (renkler vertex color). */
  private mergeAptDoor() {
    const ag = this.aptDoorGroup; ag.updateMatrixWorld(true);
    const night = new Set<THREE.Material>(NIGHT.mats);
    const list = ag.children.filter(o => { const m = o as THREE.Mesh; return m.isMesh && !Array.isArray(m.material) && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(m.material as THREE.MeshStandardMaterial).map && !night.has(m.material as THREE.Material) && !(m.material as THREE.Material).transparent; }) as THREE.Mesh[];
    if (list.length < 2) return;
    const inv = ag.matrixWorld.clone().invert();
    const geos = list.map(m => {
      const g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      const c = (m.material as THREE.MeshStandardMaterial).color, n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return g.index ? g.toNonIndexed() : g;
    });
    const merged = mergeGeometries(geos, false); if (!merged) return;
    const src = list[0].material as THREE.MeshStandardMaterial;
    const mm = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: src.roughness, metalness: src.metalness }));
    mm.receiveShadow = true; mm.castShadow = false;
    for (const m of list) { ag.remove(m); m.geometry.dispose(); }
    ag.add(mm);
  }

  /** Sağ arka giriş: sağ yan duvarda (x=14, z≈-6.5) kapı görseli + "ARKA GİRİŞ" tabelası, içeride de aynı kapı */


  depoGroup = new THREE.Group();
  /** Marketin altındaki bodrum depo + yürünebilir merdiven. Depo yerel koordinatları: market deposu (x 6..14, z -10..-3) köşesine oturur. */
  private basement() {
    const g = this.depoGroup; g.visible = false;
    const B = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number, parent: THREE.Object3D = g) => this.box(w, h, d, c, x, y, z, { parent, cast: false });
    const DY = DEPO_Y, CH = 3.25, CT = 3.0; // zemin -3.6, bodrum tavanı -0.35; merdiven üstü tavanı +3.0
    const floorTex = canvasTex(256, 256, (c, w) => {
      c.fillStyle = '#8d9094'; c.fillRect(0, 0, w, w);
      for (let i = 0; i < 900; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.07)'; c.fillRect((i * 53) % w, (i * 97) % w, 3, 3); }
      c.strokeStyle = '#6f7276'; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, w); c.stroke(); c.beginPath(); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); }
      c.fillStyle = '#e0b323'; c.fillRect(0, 0, w, 5); c.fillRect(0, w - 5, w, 5);
    }, 5, 4);
    const blockTex = canvasTex(256, 256, (c, w) => {
      c.fillStyle = '#b9c3b4'; c.fillRect(0, 0, w, w);
      c.fillStyle = '#8d978a'; for (let r = 0; r < 8; r++) { c.fillRect(0, r * 32, w, 3); for (let k = 0; k < 4; k++) c.fillRect(k * 64 + (r % 2) * 32, r * 32, 3, 32); }
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(0, 0, w, 40);
    }, 6, 2);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(20, .2, 16), new THREE.MeshStandardMaterial({ map: floorTex, roughness: .85 }));
    fl.position.set(0, DY - .1, 0); fl.receiveShadow = true; g.add(fl);
    const wallM = new THREE.MeshStandardMaterial({ map: blockTex, roughness: .9 });
    const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallM); m.position.set(x, y, z); m.receiveShadow = true; g.add(m); };
    const WH = CT - DY;
    wall(.3, WH, 16.3, -10.1, DY + WH / 2, 0); wall(.3, WH, 16.3, 10.1, DY + WH / 2, 0);
    wall(20.5, WH, .3, 0, DY + WH / 2, -8.1); wall(20.5, WH, .3, 0, DY + WH / 2, 8.1);
    B(13.6, .2, 16.5, '#c9ccc6', -3.3, DY + CH + .1, 0); // bodrum tavanı (x -10.1..3.5)
    B(6.8, .2, 16.5, '#c9ccc6', 6.8, CT + .1, 0); // merdiven tarafı yüksek tavan
    B(.2, CT - DY - CH, 16.3, '#cfd6cb', 3.5, (CT + DY + CH) / 2, 0); // tavan kotu geçiş duvarı
    // asma floresan armatürler
    const tubeM = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eaf6ff', emissiveIntensity: 1.4, toneMapped: false });
    for (const x of [-6, -1.5, 3, 7.5]) for (const z of [-3.5, 3.5]) {
      B(.06, .5, .06, '#555b61', x - .8, DY + CH - .25, z); B(.06, .5, .06, '#555b61', x + .8, DY + CH - .25, z);
      B(2.2, .1, .34, '#d7dde2', x, DY + CH - .55, z);
      const t = new THREE.Mesh(new THREE.BoxGeometry(2.0, .05, .2), tubeM); t.position.set(x, DY + CH - .62, z); g.add(t);
    }
    // çelik depo rafları (2 sıra, 4 kat)
    const rackM = '#2f5fa8', beamM = '#e0701c', goods = ['#c79a5b', '#d9b27a', '#b8884e', '#cfe3f2', '#e8e2d2'];
    for (const rx of [-6.5, -1.5]) {
      for (const sx of [-.55, .55]) for (const sz of [-4.6, -1.6, 1.6, 4.6]) B(.09, 2.9, .09, rackM, rx + sx, DY + 1.45, sz);
      for (let lv = 0; lv < 4; lv++) {
        const y = DY + .25 + lv * .72;
        for (const sx of [-.55, .55]) B(.07, .12, 9.4, beamM, rx + sx, y, 0);
        B(1.15, .04, 9.3, '#9aa2a8', rx, y + .07, 0);
        if (lv < 3) for (let k = 0; k < 6; k++) {
          if ((k + lv + Math.round(rx)) % 4 === 3) continue;
          const zz = -4.0 + k * 1.6;
          B(.95, .55, 1.25, goods[(k + lv) % goods.length], rx, y + .37, zz);
          B(.5, .14, .02, '#f6f1e4', rx, y + .37, zz + .63);
        }
      }
    }
    // arka duvar boyunca koli yığınları
    for (const [x, z, n] of [[-9.2, -7.2, 3], [-8.0, -7.3, 2], [4.8, -7.3, 4], [6.0, -7.2, 2], [-3.5, -7.3, 2]] as const)
      for (let i = 0; i < n; i++) { B(1.05, .62, 1.0, i % 2 ? '#d9b27a' : '#c79a5b', x, DY + .31 + i * .62, z); }
    // ahşap paletler + 19 L damacana paleti + shrink kolili içecek paketleri
    const pallet = (x: number, z: number) => { B(1.3, .06, 1.15, '#c49a62', x, DY + .12, z); B(1.3, .06, 1.15, '#c49a62', x, DY + .02, z); for (const dx of [-.5, 0, .5]) B(.14, .08, 1.15, '#a67c48', x + dx, DY + .07, z); };
    pallet(-8.6, 1.2); pallet(-8.6, 2.7); pallet(1.5, -6.9); pallet(3.0, -6.9);
    const jugM = new THREE.MeshStandardMaterial({ color: '#7cc4ee', transparent: true, opacity: .66, roughness: .12 });
    const jugGeo = new THREE.CylinderGeometry(.17, .165, .5, 10), o = new THREE.Object3D();
    const jugs = new THREE.InstancedMesh(jugGeo, jugM, 8), caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .06, .05, 8), mat('#1f6fd1'), 8);
    let ji = 0;
    for (const pz of [1.2, 2.7]) for (const dx of [-.3, .3]) for (const dz of [-.27, .27]) {
      o.position.set(-8.6 + dx, DY + .15 + .25, pz + dz); o.updateMatrix(); jugs.setMatrixAt(ji, o.matrix);
      o.position.y = DY + .15 + .52; o.updateMatrix(); caps.setMatrixAt(ji, o.matrix); ji++;
    }
    g.add(jugs, caps);
    const packM = ['#d62828', '#1f6fd1', '#e8f1f8'];
    for (const [px, pz] of [[1.5, -6.9], [3.0, -6.9]] as const) for (let i = 0; i < 3; i++) {
      B(1.2, .34, 1.05, packM[i], px, DY + .32 + i * .35, pz);
      B(1.22, .05, 1.07, '#ffffff', px, DY + .32 + i * .35, pz);
    }
    // shrink film parlaklığı için üst kapak
    // el arabası
    const hx = 4.6, hz = 4.6;
    B(.5, .04, .7, '#c0392b', hx, DY + .12, hz);
    B(.5, .8, .04, '#c0392b', hx, DY + .5, hz - .35);
    for (const sx of [-.2, .2]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .06, 10), mat('#1f2327')); wh.rotation.z = Math.PI / 2; wh.position.set(hx + sx, DY + .12, hz - .3); g.add(wh); B(.04, .04, .5, '#c0392b', hx + sx, DY + .04, hz + .1); }
    for (const sx of [-.22, .22]) B(.04, .04, .3, '#2c3238', hx + sx, DY + .92, hz - .48);
    // --- Merdiven: sağ arka köşe, x 7.0..9.8, z -7.9 (alt, DY) -> z -1.9 (üst sahanlık, y=0) ---
    const S = DEPO_STAIR, n = 16, run = (S.zTop - S.zBot) / n, rise = -DY / n;
    for (let i = 0; i < n; i++) {
      const top = DY + (i + 1) * rise;
      B(S.x1 - S.x0, top - DY + .02, run + .02, i % 2 ? '#b9b3a6' : '#c6c0b3', (S.x0 + S.x1) / 2, DY + (top - DY) / 2, S.zBot + (i + .5) * run);
      B(S.x1 - S.x0, .04, .06, '#e0b323', (S.x0 + S.x1) / 2, top + .02, S.zBot + i * run + .03);
    }
    B(S.x1 - S.x0 + .1, .2, 1.3, '#c6c0b3', (S.x0 + S.x1) / 2, -.1, S.zTop + .65); // üst sahanlık (market döşemesiyle aynı kot)
    // merdiven yan duvarları: sol yan (-x) ve sağ yan (+x, dış duvar) + arka
    B(.16, CT - DY, 7.4, '#cfd6cb', S.x0 - .08, DY + (CT - DY) / 2, -4.2);
    // korkuluk
    for (let i = 0; i <= 4; i++) { const zz = S.zBot + i * 1.5, yy = DY + (zz - S.zBot) / (S.zTop - S.zBot) * -DY; B(.05, 1.0, .05, '#3a4046', S.x0 + .12, yy + .5, zz); }
    const rail = B(.06, .06, 6.5, '#3a4046', S.x0 + .12, 0, (S.zBot + S.zTop) / 2); rail.rotation.x = -Math.atan2(-DY, S.zTop - S.zBot);
    this.mergeStaticInto(g);
    const up = signPlane('⬆️ MARKETE ÇIKIŞ', 1.9, .4, '#1f7a3a', '#ffffff'); up.position.set((S.x0 + S.x1) / 2, 2.5, S.zTop + 1.28); up.rotation.y = Math.PI; g.add(up);
    const ds = signPlane('📦 ALT KAT DEPO', 2.2, .46, '#3a3f44', '#ffcf1f'); ds.position.set(-4, DY + 2.6, -7.93); g.add(ds);
    this.scene.add(g);

    // --- Market içindeki merdiven girişi: market deposunun sol arka köşesi (x 6..9, z -10..-7.4 civarı) ---
    const e = new THREE.Group();
    const E = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) => this.box(w, h, d, c, x, y, z, { parent: e, cast: false });
    // açıklık: koyu merdiven boşluğu + inen ilk basamaklar (görsel)
    E(2.6, .02, 2.4, '#15181b', 7.45, .035, -8.75);
    for (let i = 0; i < 5; i++) E(2.3, .05, .36, '#8d877b', 7.45, .03 - i * .0, -9.65 + i * .38);
    for (let i = 0; i < 5; i++) E(2.3, .02, .34, '#3a3d40', 7.45, .045, -9.65 + i * .38);
    // kapı kasası ve yan korkuluklar
    for (const sx of [-1, 1]) E(.14, 2.7, .16, '#3a3f44', 7.45 + sx * 1.38, 1.35, -7.55);
    E(2.9, .16, .16, '#3a3f44', 7.45, 2.7, -7.55);
    for (const sx of [-1, 1]) { E(.06, .06, 2.3, '#e0b323', 7.45 + sx * 1.32, 1.0, -8.75); for (const zz of [-9.8, -8.7, -7.7]) E(.05, 1.0, .05, '#3a4046', 7.45 + sx * 1.32, .5, zz); }
    this.mergeStaticInto(e);
    const sg = signPlane('⬇️ ALT KAT DEPO', 2.3, .46, '#1f7a3a', '#ffffff'); sg.position.set(7.45, 3.05, -7.45); e.add(sg);
    const sg2 = signPlane('DEPO MERDİVENİ', 1.9, .32, '#3a3f44', '#ffcf1f'); sg2.position.set(7.45, 2.5, -7.45); e.add(sg2);
    this.interiorGroup.add(e); // dışarıdayken market içiyle birlikte gizlenir
    this.depoEntryParts = e;
  }
  depoEntryParts: THREE.Object3D | null = null;
  /** Bodrum depo yürüyüşü: sınırlar, raflar/paletler ve merdiven yüksekliği */
  depoCollide(p: { x: number; y: number; z: number }, r = 0.35) {
    const S = DEPO_STAIR;
    const onStair = p.x > S.x0 - .05 && p.x < S.x1 + .05 && p.z > S.zBot - .3;
    p.x = Math.max(-9.95 + r, Math.min(9.95 - r, p.x));
    p.z = Math.max(-7.95 + r, Math.min(7.95 - r, p.z));
    if (onStair) {
      const t = Math.max(0, Math.min(1, (p.z - S.zBot) / (S.zTop - S.zBot)));
      p.y = DEPO_Y + t * -DEPO_Y;
      if (p.z > S.zTop) p.z = Math.min(p.z, S.zTop + 1.1 - r);
    } else p.y = DEPO_Y;
    const boxes: AABB[] = [
      { minX: S.x0 - .2, maxX: S.x0 + .02, minZ: -8, maxZ: S.zTop + 1.3 }, // merdiven sol yan duvarı
      { minX: -7.3, maxX: -5.7, minZ: -4.8, maxZ: 4.8 }, { minX: -2.3, maxX: -.7, minZ: -4.8, maxZ: 4.8 }, // raflar
      { minX: -9.4, maxX: -7.8, minZ: .5, maxZ: 3.4 }, // damacana paletleri
      { minX: .8, maxX: 3.7, minZ: -7.6, maxZ: -6.2 }, // içecek paletleri
      { minX: -9.9, maxX: -7.3, minZ: -7.95, maxZ: -6.6 }, { minX: 4.2, maxX: 6.7, minZ: -7.95, maxZ: -6.6 }, { minX: -4.1, maxX: -2.9, minZ: -7.95, maxZ: -6.7 },
      { minX: 4.2, maxX: 5.0, minZ: 4.1, maxZ: 5.1 }, // el arabası
    ];
    if (!onStair && p.z < S.zBot + .2 && p.x > S.x0 - .2) { /* merdiven altından yana geçiş serbest */ }
    for (let it = 0; it < 2; it++) for (const c of boxes) {
      const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
      else { const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, t = c.maxZ - p.z, m = Math.min(l, rr, b, t);
        if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r; else if (m === b) p.z = c.minZ - r; else p.z = c.maxZ + r; }
    }
  }

  /** dokusuz, opak, gece değişmeyen parçaları tek vertex-color mesh'te birleştirir (iç mekân çizim çağrısını düşük tutar) */
  private mergeStaticInto(g: THREE.Group) {
    g.updateMatrixWorld(true);
    const night = new Set<THREE.Material>(NIGHT.mats);
    const list = g.children.filter(o => { const m = o as THREE.Mesh; return m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as {isSprite?: boolean}).isSprite && !Array.isArray(m.material) && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(m.material as THREE.MeshStandardMaterial).map && !night.has(m.material as THREE.Material) && !(m.material as THREE.Material).transparent; }) as THREE.Mesh[];
    if (list.length < 2) return;
    const inv = g.matrixWorld.clone().invert();
    const geos = list.map(m => {
      const gg = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
      for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k);
      if (!gg.attributes.normal) gg.computeVertexNormals();
      if (!gg.attributes.uv) gg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2));
      const c = (m.material as THREE.MeshStandardMaterial).color, n = gg.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return gg.index ? gg.toNonIndexed() : gg;
    });
    const merged = mergeGeometries(geos, false); if (!merged) return;
    const mm = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .08 }));
    mm.receiveShadow = true; mm.castShadow = list.some(m => m.castShadow);
    for (const m of list) { g.remove(m); m.geometry.dispose(); }
    g.add(mm);
  }
  private propGroup(x: number, z: number) { const g = new THREE.Group(); g.position.set(x, 0, z); this.scene.add(g); return g; }

  /** Kırmızı kasa ayrıntıları: gri metal üstte konveyör bandı + barkod okuyucu camı, kasiyer ekranı/tuş takımı, koyu baza ve sarı şerit; yanında 19 L su damacanaları */
  private checkoutDetails() {
    const g = this.propGroup(8, 5.5);
    const B = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number, cast = true) => this.box(w, h, d, c, x, y, z, { parent: g, cast });
    B(3.0, .12, 1.0, '#8f1622', 0, .06, 0);
    B(3.02, .05, 1.02, '#ffcf1f', 0, .86, 0);
    B(2.2, .012, .78, '#2b2f33', -.35, 1.006, 0, false);
    for (let i = 0; i < 7; i++) B(.02, .006, .76, '#555c63', -1.35 + i * .33, 1.014, 0, false);
    B(.36, .02, .32, '#c0c6cb', .84, .995, .22, false);
    B(.34, .012, .3, mat('#9fdcff', { emissive: '#5ab8ff', emissiveIntensity: .35, roughness: .1 }), .84, 1.007, .22, false);
    B(.26, .2, .03, '#1b1f23', 1.0, 1.2, -.2, false);
    B(.3, .03, .2, '#3a4046', 1.0, 1.355, -.1, false);
    this.mergeStaticInto(g);
    // su damacanaları: kasanın sağ yanında, sigara dolabı ile kasa arasındaki boşlukta 2×2 + üstte 1
    const jg = this.propGroup(0, 0);
    const jugM = new THREE.MeshStandardMaterial({ color: '#7cc4ee', transparent: true, opacity: .62, roughness: .12, metalness: .02 });
    const body = new THREE.CylinderGeometry(.155, .15, .4, 10), shoulder = new THREE.CylinderGeometry(.055, .155, .1, 10), neck = new THREE.CylinderGeometry(.05, .05, .08, 8);
    for (const [x, z] of [[10.0, 5.3], [10.42, 5.3], [10.0, 5.74], [10.42, 5.74], [10.21, 5.52]] as const) {
      const y0 = x === 10.21 ? .5 : 0;
      for (const [geo, yy] of [[body, .2], [shoulder, .45], [neck, .54]] as const) { const m = new THREE.Mesh(geo, jugM); m.position.set(x, y0 + yy, z); jg.add(m); }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(.056, .056, .04, 8), mat('#1f6fd1')); cap.position.set(x, y0 + .6, z); jg.add(cap);
    }
    const caps = jg.children.filter(c => (c as THREE.Mesh).material !== jugM);
    void caps;
    this.mergeStaticInto(jg);
    const jugGlass = new THREE.Group(); // şeffaf gövdeler ayrı kalır: tek InstancedMesh
    jg.children.slice().forEach(c => { if ((c as THREE.Mesh).material === jugM) { jg.remove(c); jugGlass.add(c); } });
    const jm = jugGlass.children as THREE.Mesh[];
    if (jm.length) {
      // geometri türüne göre grupla
      const byGeo = new Map<THREE.BufferGeometry, THREE.Mesh[]>();
      for (const m of jm) { let a = byGeo.get(m.geometry); if (!a) byGeo.set(m.geometry, a = []); a.push(m); }
      const o = new THREE.Object3D();
      for (const [geo, ms] of byGeo) { const im = new THREE.InstancedMesh(geo, jugM, ms.length); ms.forEach((m, i) => { o.position.copy(m.position); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); jg.add(im); for (const m of ms) jugGlass.remove(m); }
    }
    this.colliders.push({ minX: 9.83, maxX: 10.6, minZ: 5.12, maxZ: 5.92 });
  }

  /** Yeşil çerçeveli cam kapılı içecek dolabı: ofis ön duvarında (z=2), ışıklı arka panelde canvas şişe/kutu sıraları (su, ayran, soda, meyve suyu), yarı saydam cam kapılar + kulplar */
  private drinkCooler() {
    const g = this.propGroup(10.8, 2.5);
    const B = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number, cast = true) => this.box(w, h, d, c, x, y, z, { parent: g, cast });
    const green = '#189c4b', greenD = '#0f7a39';
    B(2.4, .12, .78, '#2b2f33', 0, .06, 0);
    B(2.4, 2.0, .06, greenD, 0, 1.12, -.36);
    for (const sx of [-1, 1]) B(.09, 2.0, .78, green, sx * 1.155, 1.12, 0);
    B(2.4, .1, .78, green, 0, 2.07, 0);
    B(2.22, .08, .72, green, 0, .2, 0);
    B(2.4, .26, .8, greenD, 0, 2.25, 0);
    const tex = canvasTex(512, 512, (c, w, h) => {
      c.fillStyle = '#eaf6ff'; c.fillRect(0, 0, w, h);
      const rows = 5, rh = h / rows;
      const kinds = [
        { body: '#bfe3f7', cap: '#1f6fd1', label: '#ffffff' },
        { body: '#f4f1e6', cap: '#2f9e44', label: '#2f9e44' },
        { body: '#3aa655', cap: '#d9dde1', label: '#ffffff' },
        { body: '#f6a623', cap: '#e8590c', label: '#fff3bf' },
        { body: '#e03131', cap: '#c92a2a', label: '#ffffff' },
      ];
      for (let r = 0; r < rows; r++) {
        const yb = r * rh;
        for (let i = 0; i < 7; i++) {
          const k = kinds[(r + i) % kinds.length], x = 14 + i * 70, bw = 46, bh = rh - 34;
          c.fillStyle = k.body; c.beginPath(); c.roundRect(x, yb + 22, bw, bh, 9); c.fill();
          c.fillStyle = k.cap; c.fillRect(x + bw / 2 - 8, yb + 10, 16, 14);
          c.fillStyle = k.label; c.fillRect(x + 3, yb + 22 + bh * .38, bw - 6, bh * .26);
          c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(x + 6, yb + 28, 6, bh - 16);
        }
        c.fillStyle = '#c7d2da'; c.fillRect(0, yb + rh - 8, w, 8);
        c.fillStyle = '#ffcf1f'; c.fillRect(0, yb + rh - 8, w, 3);
      }
    });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.8), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: .55, roughness: .6 }));
    back.position.set(0, 1.12, -.325); g.add(back);
    for (let r = 1; r < 5; r++) B(2.2, .025, .5, '#dfe6ea', 0, .24 + r * .36, -.07, false);
    B(.07, 1.84, .05, green, -1.07, 1.12, .37, false); B(.07, 1.84, .05, green, 1.07, 1.12, .37, false); B(.06, 1.84, .05, green, 0, 1.12, .37, false);
    B(2.2, .06, .05, green, 0, 2.01, .37, false); B(2.2, .06, .05, green, 0, .23, .37, false);
    for (const sx of [-1, 1]) B(.035, .7, .04, '#d8dde2', sx * .09, 1.15, .42, false);
    this.mergeStaticInto(g);
    const glass = new THREE.MeshPhysicalMaterial({ color: '#d6eefb', roughness: .05, metalness: .05, transparent: true, opacity: .26, depthWrite: false });
    for (const sx of [-1, 1]) { const gp = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.72), glass); gp.position.set(sx * .535, 1.12, .372); gp.renderOrder = 2; g.add(gp); }
    const sg = signPlane('Cappy', 2.1, .24, '#0f7a39', '#ffeb3b'); sg.position.set(0, 2.25, .405); g.add(sg);
    const topG = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      this.box(.48, .3, .58, '#c8202f', -.78 + i * .52, 2.53, 0, { parent: topG, cast: false });
      this.box(.5, .05, .6, '#f8fafc', -.78 + i * .52, 2.53, 0, { parent: topG, cast: false });
    }
    this.mergeStaticInto(topG); g.add(topG);
    this.colliders.push({ minX: 9.6, maxX: 12.0, minZ: 2.1, maxZ: 2.92 });
    this.mapRects.push({ x: 10.8, z: 2.5, w: 2.4, d: .8, c: '#189c4b' });

    const pg = this.propGroup(12.75, 2.5);
    const PB = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) => this.box(w, h, d, c, x, y, z, { parent: pg, cast: false });
    const blue = '#0d47a1', blueD = '#082f6e';
    PB(1.3, .12, .78, '#2b2f33', 0, .06, 0); PB(1.3, 2.0, .06, blueD, 0, 1.12, -.36);
    for (const sx of [-1, 1]) PB(.08, 2.0, .78, blue, sx * .61, 1.12, 0);
    PB(1.3, .1, .78, blue, 0, 2.07, 0); PB(1.3, .26, .8, blueD, 0, 2.25, 0);
    for (let r = 1; r < 5; r++) PB(1.12, .025, .5, '#dfe6ea', 0, .24 + r * .36, -.07);
    PB(.06, 1.84, .05, blue, -.56, 1.12, .37); PB(.06, 1.84, .05, blue, .56, 1.12, .37);
    PB(1.16, .06, .05, blue, 0, 2.01, .37); PB(1.16, .06, .05, blue, 0, .23, .37);
    PB(.035, .65, .04, '#d8dde2', -.45, 1.15, .42);
    this.mergeStaticInto(pg);
    const pBack = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.8), new THREE.MeshStandardMaterial({ map: tex, emissive: '#dff2ff', emissiveMap: tex, emissiveIntensity: .55, roughness: .6 }));
    pBack.position.set(0, 1.12, -.325); pg.add(pBack);
    const pGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.72), glass); pGlass.position.set(0, 1.12, .372); pGlass.renderOrder = 2; pg.add(pGlass);
    const psg = signPlane('PEPSI', 1.12, .22, '#082f6e', '#ffffff'); psg.position.set(0, 2.25, .405); pg.add(psg);
    this.colliders.push({ minX: 12.08, maxX: 13.42, minZ: 2.1, maxZ: 2.92 });
  }

  /** Manav kasaları: manav tezgâhının önünde, müşteriye doğru eğik ahşap kasalar; renkli meyve/sebze yığınları ve sarı fiyat etiketleri */
  private produceCrates() {
    // ön vitrin boyunca (x -8.8..-4.4, z≈8.95): sol kapı (x -12.4) ve sepetler (x 3.7..5.4) ile görev noktaları (-8.6, 8.4) açık kalır
    const g = this.propGroup(-6.6, 9.08);
    const B = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) => this.box(w, h, d, c, x, y, z, { parent: g });
    const wood = '#c08a4e', woodD = '#8d5e30';
    const kinds = ['#e8442f', '#d62828', '#f5a623', '#f7d51d', '#3f8f3a'];
    const fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(.1, 7, 5), mat('#ffffff', { roughness: .5 }), 5 * 20);
    const o = new THREE.Object3D(), col = new THREE.Color(); let fi = 0;
    // ortak eğik tabla: ön (iç taraf, -z) alçak, arka (vitrin, +z) yüksek
    B(4.5, .08, 1.0, '#6b7076', 0, .5, 0).rotation.x = .24;
    for (const x of [-2.1, 0, 2.1]) { B(.07, .5, .07, '#4b5056', x, .25, -.32); B(.07, .72, .07, '#4b5056', x, .36, .34); }
    B(4.5, .1, .06, '#4b5056', 0, .2, -.32);
    for (let i = 0; i < 4; i++) B(.03, .05, .95, woodD, -1.32 + i * .88, .55 - .0, 0).rotation.x = .24;
    for (let i = 0; i < 5; i++) {
      const x = -1.76 + i * .88;
      // kasa kenarları (eğik tablaya oturur)
      for (const sx of [-1, 1]) B(.04, .2, .9, wood, x + sx * .42, .64 - 0 * sx, 0).rotation.x = .24;
      B(.86, .16, .04, woodD, x, .47, -.44);
      B(.86, .26, .04, wood, x, .78, .44);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) {
        const lz = -.28 + b * .27, base = .56 + lz * Math.tan(.24);
        for (const top of [0, 1]) {
          if (top && (a + b) % 2) continue; // üst kat seyrek: yığılmış görünüm
          const lx = -.3 + a * .2 + (top ? .1 : 0);
          if (top && lx > .34) continue;
          o.position.set(x + lx, base + .1 + top * .13, lz + (top ? .02 : 0)); o.rotation.set(0, 0, 0);
          const ban = i === 3; o.scale.set(ban ? 1.5 : 1, ban ? .7 : .95, ban ? .7 : 1); o.updateMatrix();
          fruit.setMatrixAt(fi, o.matrix); fruit.setColorAt(fi, col.set(kinds[i]).offsetHSL(0, 0, ((a * 7 + b * 3 + top) % 5 - 2) * .025)); fi++;
        }
      }
      const tag = signPlane(['DOMATES', 'ELMA', 'PORTAKAL', 'MUZ', 'SALATALIK'][i], .56, .15, '#ffcf1f', '#1b1f23');
      tag.position.set(x, .44, -.47); tag.rotation.y = Math.PI; g.add(tag);
    }
    fruit.count = fi; fruit.castShadow = true; g.add(fruit);
    this.mergeStaticInto(g);
    this.colliders.push({ minX: -8.9, maxX: -4.3, minZ: 8.6, maxZ: 9.55 });
  }


  private rand() { this.rng = (this.rng * 16807) % 2147483647; return this.rng / 2147483647; }

  box(w: number, h: number, d: number, m: THREE.Material | string, x: number, y: number, z: number, opt: { solid?: boolean; block?: boolean; parent?: THREE.Object3D; map?: string; cast?: boolean } = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m);
    mesh.position.set(x, y, z); mesh.castShadow = opt.cast !== false; mesh.receiveShadow = true;
    (opt.parent ?? this.scene).add(mesh);
    if (opt.solid) this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    if (opt.block) { this.blockers.push(mesh); mesh.raycast = function (this: THREE.Mesh, rc, hits) { const m = this.material as THREE.Material; const o = m.side; m.side = THREE.DoubleSide; THREE.Mesh.prototype.raycast.call(this, rc, hits); m.side = o; }; }
    if (opt.map) this.mapRects.push({ x, z, w, d, c: opt.map });
    return mesh;
  }
  private plane(w: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.receiveShadow = true; this.scene.add(p); return p;
  }

  /** Prosedürel gökyüzü/yer ortam haritası (dış HDR dosyası gerektirmez, GLB yansımalarını canlandırır). */
  initEnvironment(renderer: THREE.WebGLRenderer) {
    if (this.envReady) return;
    this.envReady = true;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(50, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        top: { value: new THREE.Color('#4f93e6') },
        mid: { value: new THREE.Color('#dce9f7') },
        bot: { value: new THREE.Color('#6b5f52') },
        sunDir: { value: new THREE.Vector3(0.45, 0.55, 0.4).normalize() },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir;
        varying vec3 vDir;
        void main(){
          float h = vDir.y;
          vec3 c = h >= 0.0 ? mix(mid, top, pow(clamp(h, 0.0, 1.0), 0.7)) : mix(mid, bot, smoothstep(0.0, -0.35, h));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += vec3(1.0, 0.88, 0.7) * pow(s, 24.0) * 1.1;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));
    // sıcak alt yansıma ve gökyüzü dolgu panelleri (metalik araç kaportasında belirgin yansıma çizgileri verir)
    const skyPanel = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.7, 1.55) }));
    skyPanel.position.set(14, 16, 10); skyPanel.lookAt(0, 0, 0); envScene.add(skyPanel);
    const coolPanel = new THREE.Mesh(new THREE.PlaneGeometry(28, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 1.25, 1.7) }));
    coolPanel.position.set(-16, 12, -12); coolPanel.lookAt(0, 0, 0); envScene.add(coolPanel);
    const rt = pmrem.fromScene(envScene, 0.035);
    // sahne geneline değil yalnızca GLB araç boyasına uygulanır (sahne geneli ortam haritası tüm sahneyi yıkıyordu)
    this.envMap = rt.texture; this.scene.userData.envMap = rt.texture;
    if ('environmentIntensity' in this.scene) (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.85;
    for (const m of this.envUsers) { m.envMap = rt.texture; m.needsUpdate = true; }
    this.envUsers.length = 0;
    pmrem.dispose();
  }

  private sky() {
    const geo = new THREE.SphereGeometry(950, 40, 20);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color('#2f7de0') },
        mid: { value: new THREE.Color('#9bc8f0') },
        bot: { value: new THREE.Color('#ffe0bd') },
        sunDir: { value: this.sunDir.clone() },
        sunColor: { value: new THREE.Color('#fff0cc') },
        night: { value: 0.0 },
        dusk: { value: 0.0 },
      },
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
        uniform vec3 sunDir; uniform vec3 sunColor; uniform float night; uniform float dusk;
        varying vec3 vp;
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        void main(){
          vec3 d = normalize(vp);
          float h = d.y;
          vec3 c = h > 0.14 ? mix(mid, top, smoothstep(0.14, 0.72, h)) : mix(bot, mid, smoothstep(-0.04, 0.14, h));
          // Güneş halesi + diski
          float s = max(dot(d, normalize(sunDir)), 0.0);
          float halo = pow(s, 14.0) * (0.28 + 0.42 * dusk) * (1.0 - night * 0.85);
          float disc = smoothstep(0.9985, 0.9994, s) * (1.0 - night * 0.95);
          c += sunColor * (halo + disc * 1.4);
          // Ufuk sıcak şeridi
          float horizon = exp(-abs(h - 0.01) * 14.0) * dusk * 0.35;
          c += vec3(1.0, 0.48, 0.22) * horizon;
          // Gece yıldızları
          if (night > 0.05 && h > 0.08) {
            vec3 cell = floor(d * 190.0);
            float r = hash(cell);
            if (r > 0.9945) {
              float star = smoothstep(0.08, 0.35, h) * night * (0.4 + 0.6 * (r - 0.9945) / 0.0055);
              c += vec3(0.85, 0.92, 1.0) * star * 1.25;
            }
          }
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    });
    this.skyU = m.uniforms as unknown as typeof this.skyU;
    const sky = new THREE.Mesh(geo, m); sky.renderOrder = -1; sky.frustumCulled = false; this.scene.add(sky);
    // Uludağ silueti (Bursa'nın simgesi) — gün döngüsüne göre renk değiştirir
    const addMnt = (geoM: THREE.BufferGeometry, x: number, y: number, z: number, day: string, dusk: string, night: string) => {
      const mm = new THREE.MeshBasicMaterial({ color: day, fog: false });
      const mesh = new THREE.Mesh(geoM, mm);
      mesh.position.set(x, y, z); this.scene.add(mesh);
      this.mountainMats.push({ mat: mm, day: new THREE.Color(day), dusk: new THREE.Color(dusk), night: new THREE.Color(night) });
    };
    addMnt(new THREE.ConeGeometry(340, 178, 9, 1), 760, 62, -170, '#7a92ab', '#6c5a74', '#162138');
    addMnt(new THREE.ConeGeometry(114, 62, 9, 1), 760, 120, -170, '#eef4fa', '#f7b99b', '#3a4a68');
    addMnt(new THREE.ConeGeometry(250, 118, 8, 1), 640, 32, -520, '#8ba2ba', '#7e6678', '#1b2740');
    addMnt(new THREE.ConeGeometry(210, 95, 7, 1), 790, 22, 190, '#869fb8', '#786075', '#19243b');
    // Süzülen bulutlar (gün döngüsüne göre renklenir)
    this.cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .78, fog: false });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const an = this.rand() * 6.28, rad = 520 + this.rand() * 240;
      const x = Math.cos(an) * rad, z = Math.sin(an) * rad, y = 140 + this.rand() * 90;
      const puffs = 3 + Math.floor(this.rand() * 3);
      for (let j = 0; j < puffs; j++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(18 + this.rand() * 16, 12, 8), this.cloudMat);
        b.position.set(j * 22 - (puffs - 1) * 11, this.rand() * 9, this.rand() * 12);
        b.scale.set(1.25, .38 + this.rand() * .15, 0.9);
        g.add(b);
      }
      g.position.set(x, y, z);
      g.userData.ang = an; g.userData.rad = rad; g.userData.spd = 0.004 + this.rand() * 0.004;
      this.clouds.push(g);
      this.scene.add(g);
    }
  }
  private lights() {
    this.hemi = new THREE.HemisphereLight('#dff0ff', '#b9a98f', 1.15); this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    sun.position.set(32, 48, 28); sun.castShadow = true;
    const smSize = matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
    sun.shadow.mapSize.set(smSize, smSize);
    const c = sun.shadow.camera; c.left = -40; c.right = 40; c.top = 40; c.bottom = -40; // 19.12 (3. adım): oyuncuyu izleyen dar gölge alanı → aynı çözünürlükte daha keskin gölgeler
    c.near = 2; c.far = 180;
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.035;
    this.scene.add(sun, sun.target); this.sun = sun;
  }
  hemi!: THREE.HemisphereLight;
  skyU!: {
    top: { value: THREE.Color };
    mid: { value: THREE.Color };
    bot: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 };
    sunColor: { value: THREE.Color };
    night: { value: number };
    dusk: { value: number };
  };
  /** 0..1 gün döngüsü (herkeste aynı). Döner: gündüzlük 0..1 */
  night = 0;
  setTime(_c: number) {
    // MO-26: Gece modu kapalı — her zaman aydınlık, ferah gündüz
    const day = 1;
    const dusk = 0;
    this.night = 0;

    const elev = 0.72;
    const azim = 0.42;
    this.sunDir.set(azim, elev, 0.42).normalize();

    const L = (a: string, b: string, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k);
    this.sun.intensity = 0.62 * this.night + (2.85 - dusk * 0.25) * day; // gece: ay ışığı yönlü, gölgeler hafif okunur
    this.sun.color.copy(L('#8fb0f0', '#fff1d2', day)).lerp(new THREE.Color('#ff8a3c'), dusk * 0.9); // altın saat: daha sıcak güneş
    this.hemi.intensity = 0.72 + 0.58 * day; // gece biraz daha açık mavi dolgu (sokak ve araçlar seçilsin), gündüz daha az yıkama
    this.hemi.color.copy(L('#3f5a96', '#cfe8ff', day)).lerp(new THREE.Color('#f2a874'), dusk * 0.4); // serin mavi gök dolgusu
    this.hemi.groundColor.copy(L('#2a2c3a', '#a08c70', day)).lerp(new THREE.Color('#7a5536'), dusk * 0.45); // sıcak yer yansıması

    this.skyU.top.value.copy(L('#05091a', '#2f7de0', day)).lerp(new THREE.Color('#3b4a7a'), dusk * 0.3);
    this.skyU.mid.value.copy(L('#0f1a38', '#9bc8f0', day)).lerp(new THREE.Color('#f39458'), dusk * 0.68);
    this.skyU.bot.value.copy(L('#182442', '#ffe0bd', day)).lerp(new THREE.Color('#ff6f3c'), dusk * 0.78);
    this.skyU.sunDir.value.copy(this.sunDir);
    this.skyU.sunColor.value.copy(L('#8cb4ff', '#fff2cf', day)).lerp(new THREE.Color('#ff9d52'), dusk * 0.9);
    this.skyU.night.value = this.night;
    this.skyU.dusk.value = dusk;

    const fogColor = L('#14203c', '#d3e2f0', day).lerp(this.skyU.bot.value, dusk * 0.6); // sis ufuk rengiyle eşleşir
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fogColor);
      this.scene.fog.density = 0.0021 + dusk * 0.0007 + this.night * 0.0009;
    } else if (this.scene.fog) {
      (this.scene.fog as THREE.Fog).color.copy(fogColor);
    }
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(fogColor);
    if ('environmentIntensity' in this.scene) (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.32 + 0.58 * day + dusk * 0.12;

    if (this.cloudMat) {
      this.cloudMat.color.copy(L('#283452', '#ffffff', day)).lerp(new THREE.Color('#ffb58a'), dusk * 0.72);
      this.cloudMat.opacity = 0.42 + 0.36 * day;
    }
    for (const mm of this.mountainMats) {
      mm.mat.color.copy(mm.night).lerp(mm.day, day).lerp(mm.dusk, dusk * 0.65);
    }
    for (const hm of this.lampHalos) hm.opacity = 0.26 * Math.max(0, this.night - 0.08);
    for (const m of NIGHT.mats) m.emissiveIntensity = (m.userData.day ?? 0) + (m.userData.base ?? 1) * this.night;
    return day;
  }
  private snapR = new THREE.Vector3(); private snapU = new THREE.Vector3(); private snapP = new THREE.Vector3();
  /** Gölge kamerası oyuncuyu izler; hedef ışık uzayında gölge dokusu pikseli (texel) adımlarına yuvarlanır → hareket ederken gölge kenarları titremez. */
  followSun(x: number, z: number) {
    const d = this.sunDir, R = this.snapR, U = this.snapU, P = this.snapP;
    R.set(0, 1, 0).cross(d); if (R.lengthSq() < 1e-6) R.set(1, 0, 0); R.normalize();
    U.copy(d).cross(R).normalize();
    const cam = this.sun.shadow.camera, texel = (cam.right - cam.left) / this.sun.shadow.mapSize.x;
    P.set(x, 0, z);
    const pr = Math.round(P.dot(R) / texel) * texel, pu = Math.round(P.dot(U) / texel) * texel, pd = P.dot(d);
    P.copy(R).multiplyScalar(pr).addScaledVector(U, pu).addScaledVector(d, pd);
    this.sun.target.position.copy(P);
    this.sun.position.copy(P).addScaledVector(d, 68); this.sun.position.y = Math.max(12, this.sun.position.y);
    this.sun.target.updateMatrixWorld();
  }

  private market() {
    const H = 4.2, T = 0.3;
    this.interiorStart = this.scene.children.length;
    // açık gri/mavi karo zemin (4x4 karo, ince derz)
    const floorTex = canvasTex(512, 512, (g, w) => {
      const n = 4, t = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const k = (i * 7 + j * 3) % 5; g.fillStyle = ['#d6dee6', '#dbe3ea', '#d2dbe4', '#dde4ea', '#d8e0e8'][k]; g.fillRect(i * t, j * t, t, t);
        g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(i * t + 6, j * t + 6, t - 12, t * .18);
      }
      g.strokeStyle = '#aab6c2'; g.lineWidth = 4; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, w); g.stroke(); g.beginPath(); g.moveTo(0, i * t); g.lineTo(w, i * t); g.stroke(); }
    }, 14, 10);
    this.plane(28, 20, new THREE.MeshStandardMaterial({ map: floorTex, roughness: .18, metalness: .08, envMapIntensity: 1.15 }), 0, 0.02, 0);
    this.mapRects.push({ x: 0, z: 0, w: 28, d: 20, c: '#e9e4da' });
    const wall = mat('#f4f2ec', { roughness: .85 }), dark = mat('#40464c');
    const W = (w: number, d: number, x: number, z: number, m: THREE.Material = wall, h = H) => this.box(w, h, d, m, x, h / 2, z, { solid: true, block: true });
    // kapı boşluklarını fiziksel olarak kapat (geçiş kapı tetikleyicisiyle olur)
    this.colliders.push({ minX: -2, maxX: 2, minZ: 9.9, maxZ: 10.1 }, { minX: 10, maxX: 13, minZ: -10.1, maxZ: -9.9 });
    // dış duvarlar
    W(24, T, -2, -10); W(1, T, 13.5, -10); W(T, 20, -14, 0);
    // sağ yan duvar (x=14): görünmez bırakıldı — Meshy modelinin sağ yanı açık, duvar önünü kapatan düz gri bir levha gibi duruyordu.
    // Çarpışma kalır; içeri geçiş sağ arka kapı tetikleyicisiyle olur.
    this.colliders.push(this.rightWallCol, this.outBuildingCol);
    // yükleme rampası kepengi (x 10..13)
    const dock = this.box(3, 3.2, .12, mat('#9aa3ab', { metalness: .4, roughness: .45 }), 11.5, 1.6, -10);
    this.box(3, 1, T, wall, 11.5, 3.7, -10, { block: true });
    this.doors.push({ panels: [{ mesh: dock, closed: dock.position.clone(), open: new THREE.Vector3(11.5, 4.6, -10) }], cx: 11.5, cz: -10, range: 4.5, t: 0, wasOpen: false });
    // ön cephe: alçak duvar + vitrin camı + üst bant
    const glass = new THREE.MeshPhysicalMaterial({ color: '#c4e6f8', roughness: .04, metalness: .12, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.45, transparent: true, opacity: .30, depthWrite: false });
    for (const [x0, x1] of [[-14, -2], [2, 14]]) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      this.facadeHide.push(this.box(w, .6, T, dark, cx, .3, 10, { block: true }));
      const g = this.box(w, 2.6, .08, glass, cx, 1.9, 10, { cast: false, block: true }); g.renderOrder = 2; this.facadeHide.push(g);
      this.facadeHide.push(this.box(w, 1, T, dark, cx, 3.7, 10, { block: true }));
      this.colliders.push({ minX: x0, maxX: x1, minZ: 9.85, maxZ: 10.15 });
      for (let x = x0 + 3; x < x1; x += 3) this.facadeHide.push(this.box(.12, 2.6, .14, dark, x, 1.9, 10));
    }
    this.facadeHide.push(this.box(4, 1, T, dark, 0, 3.7, 10, { block: true }));
    // ön giriş ortadan kaldırıldı: orta bölüm sabit vitrin camı. Girişler kenarlarda: sol kapı (x≈-12.4) ve sağ kapı (x≈11.2, GLB'deki kapı + basamaklar)
    const mid = this.box(4, 3.2, .08, glass, 0, 1.6, 10.02, { cast: false }); this.facadeHide.push(mid);
    this.facadeHide.push(this.box(.12, 3.2, .14, dark, 0, 1.6, 10));
    this.facadeHide.push(this.box(4, .6, T, dark, 0, .3, 10, { block: true }));
    // kenar kapıları (içeriden görünür cam kapı + kırmızı çerçeve); dışarıdan GLB cephesi görünür
    const dglass = new THREE.MeshPhysicalMaterial({ color: '#bfe0f2', roughness: .05, metalness: .1, transparent: true, opacity: .55, depthWrite: false });
    for (const [dx, nm] of [[FRONT_DOORS.left, 'SOL GİRİŞ'], [FRONT_DOORS.right, 'SAĞ GİRİŞ']] as const) {
      for (const sx of [-1, 1]) this.facadeHide.push(this.box(.1, 3.2, .12, '#c8202f', dx + sx * 1.0, 1.6, 10.02));
      this.facadeHide.push(this.box(2.1, .12, .12, '#c8202f', dx, 3.2, 10.02));
      const lf = this.box(1.9, 3.0, .06, dglass, dx, 1.5, 10.0, { cast: false }); lf.renderOrder = 2; this.facadeHide.push(lf);
      this.facadeHide.push(this.box(.04, .5, .05, '#d8dde2', dx + .7, 1.4, 9.95, { cast: false }));
      const sg = signPlane('🚪 ' + nm, 1.8, .4, '#c8202f', '#ffffff'); sg.position.set(dx, 3.55, 9.8); sg.rotation.y = Math.PI; this.facadeHide.push(sg); this.scene.add(sg);
    }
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
      // 1. kat krem sıva + kemerli pencereler, 2-3. kat tuğla kırmızısı + balkonlar (gerçek bina)
      g.fillStyle = '#b5543d'; g.fillRect(0, 0, w, h * .66); g.fillStyle = '#efdccb'; g.fillRect(0, h * .66, w, h * .34);
      for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) {
        const x = 40 + i * 164, y = f === 2 ? 270 : 20 + f * 125;
        g.fillStyle = '#2f4553';
        if (f === 2) { g.beginPath(); g.moveTo(x, y + 90); g.lineTo(x, y + 30); g.arc(x + 45, y + 30, 45, Math.PI, 0); g.lineTo(x + 90, y + 90); g.fill(); }
        else { g.fillRect(x - 10, y, 110, 82); g.fillStyle = '#d9d4cc'; g.fillRect(x - 22, y + 82, 134, 12); g.strokeStyle = '#3d3d3d'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(x - 20 + k * 16, y + 82); g.lineTo(x - 20 + k * 16, y + 58); g.stroke(); } g.beginPath(); g.moveTo(x - 22, y + 58); g.lineTo(x + 112, y + 58); g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 4, y + 8, 26, 60);
      }
    });
    const facM = new THREE.MeshStandardMaterial({ map: fac, roughness: .85 });
    const upper = new THREE.Mesh(new THREE.BoxGeometry(28.4, 9, 20.4), [mat('#efe7dc'), mat('#efe7dc'), mat('#d8d2c8'), mat('#efe7dc'), facM, mat('#efe7dc')]);
    upper.position.set(0, H + 4.9, 0); upper.castShadow = true; up.add(upper);
    this.box(28.8, .4, 20.8, mat('#c95a4b'), 0, H + 9.6, 0, { parent: up });
    const sign = signPlane('PEHLİVAN', 4.6, 1.1, '#ffffff', '#d42433'); sign.position.set(9.5, H - .1 + 1.15, 10.42);
    this.box(28.6, 1.6, .4, mat('#8d949a', { metalness: .5, roughness: .4 }), 0, H + .9, 10.2, { parent: up });
    up.add(sign);
    // Türk bayrağı
    const flag = canvasTex(192, 128, (g, w, h) => { g.fillStyle = '#e30a17'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.arc(70, 64, 32, 0, 7); g.fill(); g.fillStyle = '#e30a17'; g.beginPath(); g.arc(79, 64, 26, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(112, 64, 11, 0, 7); g.fill(); });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(3, 2, 10, 4), new THREE.MeshStandardMaterial({ map: flag, roughness: .55, side: THREE.DoubleSide })); fl.position.set(11, H + 11.6, 10.3); up.add(fl); this.flagMesh = fl;
    this.box(.08, 4, .08, '#ccc', 9.45, H + 11, 10.3, { parent: up });
    // tavan LED panelleri (içeriden görünür)
    // tavan: beyaz paneller + floresan lamba armatürleri (tek doku, 2 çizim çağrısı)
    const ceilTex = canvasTex(512, 512, (g, w) => {
      g.fillStyle = '#cfd5db'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = '#f8f9fa'; g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122); g.fillStyle = 'rgba(0,0,0,.028)'; for (let k = 0; k < 32; k++) g.fillRect(i * 128 + 8 + (k * 37) % 112, j * 128 + 8 + (k * 53) % 112, 2, 2); }
    }, 14, 10);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(28, 20), new THREE.MeshBasicMaterial({ map: ceilTex, color: new THREE.Color(1.18, 1.18, 1.2) })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H - .01, 0); this.scene.add(ceil);
    const ledM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.47, 1.5), toneMapped: false });
    const leds: THREE.BufferGeometry[] = [];
    for (const x of [-10, -5, 0, 5, 10]) for (const z of [-6.5, -2, 2.5, 7]) { const q = new THREE.PlaneGeometry(1.35, .65); q.rotateX(Math.PI / 2); q.translate(x, H - .025, z); leds.push(q); }
    const tg = mergeGeometries(leds); if (tg) this.scene.add(new THREE.Mesh(tg, ledM));
    this.interior();
    this.interiorWalls(H);
    // iç mekânı tek gruba topla
    this.scene.add(this.interiorGroup);
    for (const c of this.scene.children.slice(this.interiorStart, -1)) this.interiorGroup.add(c);
    this.interiorGroup.visible = !this.facadeLoaded;
  }

  /** Market içi duvarlar: açık krem boyalı duvar; kırmızı fayans yalnızca şarküteri dolabının arkasında (sağ duvar, z 4.3..7.7). İnce paneller; çarpışma değişmez */
  private interiorWalls(H: number) {
    const tile = canvasTex(512, 512, (g, w) => {
      const n = 8, t = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const k = (i * 5 + j * 3) % 4; g.fillStyle = ['#c8202f', '#cc2433', '#c31d2c', '#cf2736'][k]; g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
        const gr = g.createLinearGradient(i * t, j * t, i * t + t, j * t + t); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.08)');
        g.fillStyle = gr; g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      }
      g.fillStyle = '#f1d9d4'; g.fillRect(0, 0, w, w); // derz (fayanslar üstüne çizilir)
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const k = (i * 5 + j * 3) % 4; g.fillStyle = ['#c8202f', '#cc2433', '#c31d2c', '#cf2736'][k]; g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
        const gr = g.createLinearGradient(i * t, j * t, i * t + t, j * t + t); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.08)');
        g.fillStyle = gr; g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      }
    });
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ map: tile, roughness: .32, metalness: .04 });
    const cream = new THREE.MeshStandardMaterial({ color: '#f3ecdf', roughness: .9 });
    const panel = (w: number, h: number, x: number, y: number, z: number, ry: number, red = false) => {
      let pm = cream;
      if (red) { const t = tile.clone(); t.repeat.set(w / 2, h / 2); t.needsUpdate = true; pm = m.clone(); pm.map = t; }
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pm); p.position.set(x, y, z); p.rotation.y = ry; p.receiveShadow = true; this.scene.add(p);
    };
    const e = .17; // duvar iç yüzünden içeri
    // arka duvar (z=-10), yükleme kepengi (x 10..13) hariç
    panel(24, H, -2, H / 2, -10 + e, 0); panel(1, H, 13.5, H / 2, -10 + e, 0); panel(3, H - 3.2, 11.5, 3.2 + (H - 3.2) / 2, -10 + e, 0);
    // sol duvar (x=-14): arka şarküteri/kuruyemiş köşesi (z -10..-6.4) kırmızı fayans, kalanı krem
    panel(3.6, H, -14 + e, H / 2, -8.2, Math.PI / 2, true);
    panel(16.4, H, -14 + e, H / 2, 1.8, Math.PI / 2);
    const winG = new THREE.Group();
    const clM = new THREE.MeshBasicMaterial({ color: '#d8eefc' });
    for (let x = -11; x <= 3; x += 3.5) {
      this.box(2.6, .62, .06, '#e5e7eb', x, 3.62, -9.8, { parent: winG, cast: false });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .48), clM); p.position.set(x, 3.62, -9.76); winG.add(p);
    }
    for (let z = -4.5; z <= 5.5; z += 3.3) {
      this.box(.06, .62, 2.4, '#e5e7eb', -13.8, 3.62, z, { parent: winG, cast: false });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .48), clM); p.position.set(-13.76, 3.62, z); p.rotation.y = Math.PI / 2; winG.add(p);
    }
    this.box(.08, .72, .72, '#e2e6ea', -13.8, 3.45, -8.2, { parent: winG, cast: false });
    this.box(.1, .56, .56, '#3a4046', -13.78, 3.45, -8.2, { parent: winG, cast: false });
    for (let k = -2; k <= 2; k++) this.box(.11, .03, .54, '#9aa2ab', -13.76, 3.45 + k * .1, -8.2, { parent: winG, cast: false });
    this.mergeStaticInto(winG); this.scene.add(winG);
    // sağ duvar (x=14): arka bölüm düz krem, şarküteri dolabı (z 4.3..7.7) arkası kırmızı fayans
    panel(14.3, H, 14 - e, H / 2, -10 + 7.15, -Math.PI / 2);
    panel(3.4, H, 14 - e, H / 2, 6, -Math.PI / 2, true); panel(2.3, H, 14 - e, H / 2, 7.7 + 1.15, -Math.PI / 2);
    // ön cephe iç yüzü: vitrin üstü bant ve kapı üstü
    for (const [x0, x1] of [[-14, -2], [2, 14]]) panel(x1 - x0, 1, (x0 + x1) / 2, 3.7, 10 - e, Math.PI);
    panel(4, 1, 0, 3.7, 10 - e, Math.PI);
    // iç bölmeler: depo ve ofis duvarları (iki yüz)
    const ih = 3, iw: [number, number, number, number][] = [[.3, 7, 6, -6.5], [1, .3, 6.5, -3], [5, .3, 11.5, -3], [.3, 1.5, 9, -2.25], [.3, 2, 9, 1], [5, .3, 11.5, 2]];
    for (const [w, d, x, z] of iw) {
      if (w > d) { panel(w, ih, x, ih / 2, z + d / 2 + .01, 0); panel(w, ih, x, ih / 2, z - d / 2 - .01, Math.PI); }
      else { panel(d, ih, x + w / 2 + .01, ih / 2, z, Math.PI / 2); panel(d, ih, x - w / 2 - .01, ih / 2, z, -Math.PI / 2); }
    }
  }

  /** Gondol raf şablonu: 1 m genişlik, 8 m uzunluk, 4 kat. Gövde tek birleşik geometri, ürün yüzleri tek doku. */
  private shelfTemplate(): THREE.Group {
    const g = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [];
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); const col = new THREE.Color(c); const n = b.attributes.position.count; const arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; } b.setAttribute('color', new THREE.BufferAttribute(arr, 3)); parts.push(b); };
    const W = '#f4f5f6', RD = '#c8202f', Y = '#ffcf1f';
    add(.2, 1.95, 8, 0, .98, 0, W);            // beyaz orta sırt
    add(1, .18, 8.04, 0, .09, 0, RD);          // kırmızı alt baza
    add(.98, 1.95, .06, 0, .98, -4, W); add(.98, 1.95, .06, 0, .98, 4, W); // beyaz uç paneller
    add(.9, .06, 8, 0, 1.97, 0, W);            // beyaz üst kapak
    const tiers = [.22, .66, 1.1, 1.54];
    for (const y of tiers) {
      add(.96, .04, 8, 0, y, 0, '#f2f3f5');
      for (const sd of [-1, 1]) { add(.03, .08, 8, sd * .485, y + .01, 0, Y); }
    }
    const body = mergeGeometries(parts)!; const bm = new THREE.Mesh(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55 })); bm.castShadow = true; bm.receiveShadow = true; g.add(bm);
    // ürün dolu raf yüzü dokusu: 4 kat, her katta renkli paketler/kutular/şişeler (ürünler tek tek modellenmez)
    const face = canvasTex(1024, 256, (gc, w, h) => {
      let sd = 7; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      const pal = ['#e63946', '#f4a261', '#2a9d8f', '#264653', '#e9c46a', '#8338ec', '#ff006e', '#3a86ff', '#fb8500', '#06d6a0', '#f8f9fa', '#6d4c41', '#43aa8b', '#f94144'];
      gc.fillStyle = '#eceef0'; gc.fillRect(0, 0, w, h);
      const rows = 4, rh = h / rows;
      for (let t = 0; t < rows; t++) {
        const y0 = t * rh; gc.fillStyle = '#e4e7ea'; gc.fillRect(0, y0, w, rh);
        let x = 4;
        while (x < w - 8) {
          const kind = r(), c = pal[(r() * pal.length) | 0];
          if (kind < .45) { // kutu
            const bw = 22 + r() * 16, bh = rh * (.55 + r() * .3); gc.fillStyle = c; gc.fillRect(x, y0 + rh - 8 - bh, bw, bh);
            gc.fillStyle = 'rgba(255,255,255,.75)'; gc.fillRect(x + 3, y0 + rh - 8 - bh * .62, bw - 6, bh * .22);
            gc.fillStyle = 'rgba(0,0,0,.18)'; gc.fillRect(x + bw - 4, y0 + rh - 8 - bh, 4, bh); x += bw + 3;
          } else if (kind < .75) { // şişe
            const bw = 14 + r() * 6, bh = rh * (.62 + r() * .25); gc.fillStyle = c; gc.beginPath(); gc.roundRect(x, y0 + rh - 8 - bh, bw, bh, 5); gc.fill();
            gc.fillStyle = '#f1f1f1'; gc.fillRect(x + bw * .3, y0 + rh - 12 - bh, bw * .4, 6); gc.fillStyle = 'rgba(255,255,255,.85)'; gc.fillRect(x + 2, y0 + rh - 8 - bh * .55, bw - 4, bh * .25); x += bw + 3;
          } else { // paket / poşet
            const bw = 26 + r() * 12, bh = rh * (.5 + r() * .25); gc.fillStyle = c; gc.beginPath(); gc.roundRect(x, y0 + rh - 8 - bh, bw, bh, 8); gc.fill();
            gc.fillStyle = 'rgba(255,230,120,.9)'; gc.beginPath(); gc.arc(x + bw / 2, y0 + rh - 8 - bh / 2, bh * .2, 0, 7); gc.fill(); x += bw + 3;
          }
        }
        gc.fillStyle = '#ffcf1f'; gc.fillRect(0, y0 + rh - 8, w, 8); // raf ön kenarı / fiyat şeridi
        gc.fillStyle = '#c8202f'; for (let k = 0; k < w; k += 64) gc.fillRect(k + 10, y0 + rh - 6, 26, 4);
      }
    });
    face.wrapS = THREE.RepeatWrapping; face.repeat.set(4, 1);
    const fm = new THREE.MeshStandardMaterial({ map: face, roughness: .6 });
    // her katın ön yüzü: iki tarafta, kat yüksekliği kadar
    const faces: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) {
      const y0 = tiers[k] + .02, y1 = k < 3 ? tiers[k + 1] - .005 : 1.94;
      const v1 = 1 - k / 4, v0 = 1 - (k + 1) / 4;
      for (const sd of [-1, 1]) {
        const q = new THREE.PlaneGeometry(7.9, y1 - y0); const uv = q.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > .5 ? v1 : v0);
        if (sd > 0) q.rotateY(Math.PI / 2); else q.rotateY(-Math.PI / 2);
        q.translate(sd * .3, (y0 + y1) / 2, 0); faces.push(q);
      }
    }
    const fg = mergeGeometries(faces)!; g.add(new THREE.Mesh(fg, fm));
    // birkaç renkli küçük kutu (üst kat önünde, derinlik hissi)
    const bx: THREE.BufferGeometry[] = [], cols = ['#ffb703', '#219ebc', '#e63946', '#8ac926', '#f72585'];
    for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) { const b = new THREE.BoxGeometry(.16, .2, .22); b.translate(sd * .36, tiers[3] + .12, -3.3 + i * 1.3); const c = new THREE.Color(cols[(i + (sd > 0 ? 2 : 0)) % cols.length]); const n = b.attributes.position.count, arr = new Float32Array(n * 3); for (let q = 0; q < n; q++) { arr[q * 3] = c.r; arr[q * 3 + 1] = c.g; arr[q * 3 + 2] = c.b; } b.setAttribute('color', new THREE.BufferAttribute(arr, 3)); bx.push(b); }
    g.add(new THREE.Mesh(mergeGeometries(bx)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 })));
    return g;
  }

  private interior() {
    const white = mat('#f7f7f5'), red = mat('#c8202f'), yel = mat('#ffcf1f');
    const pal = ['#e63946', '#f4a261', '#2a9d8f', '#264653', '#e9c46a', '#8338ec', '#ff006e', '#3a86ff', '#fb8500', '#06d6a0', '#ffffff', '#6d4c41'];
    const o = new THREE.Object3D(), col = new THREE.Color();
    // ===== raflar: tek şablon (kırmızı gövde + 4 kat, sarı fiyat şeritleri, ürün dolu canvas dokusu) → clone ile çoğaltılır =====
    const tpl = this.shelfTemplate();
    for (const gx of [-6, -2, 2]) {
      const shelf = tpl.clone(); shelf.position.set(gx, 0, -2); this.scene.add(shelf);
      this.colliders.push({ minX: gx - .5, maxX: gx + .5, minZ: -6.05, maxZ: 2.05 });
      for (let bz = -5.3; bz <= 1.3; bz += 1.3) this.box(.7, .4, .8, '#c89d66', gx, 2.15, bz);
      const signM = signPlane(gx === -6 ? 'ATIŞTIRMALIK' : gx === -2 ? 'GIDA · MAKARNA' : 'DETERJAN · KİŞİSEL', 3, .45, '#c8202f', '#ffffff');
      signM.position.set(gx, 2.9, 2.1); this.scene.add(signM);
    }
    void red; void yel; void white;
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
    for (const [x, z, n] of [[11.2, -8.6, 3], [13.2, -5, 2], [13.2, -7.8, 3]] as const) for (let i = 0; i < n; i++) this.box(1.1, .6, 1.1, '#c79a5b', x, .3 + i * .6, z, { solid: i === 0 });
    this.box(1.2, .15, 1, '#b07a3c', 9.6, .08, -8.6);
    // müşteri sepetleri
    for (let i = 0; i < 3; i++) this.box(.5, .3, .35, '#c8202f', 4 + i * .55, .15, 8.9);
    this.colliders.push({ minX: 3.7, maxX: 5.4, minZ: 8.7, maxZ: 9.1 }); // müşteri sepetleri
    this.colliders.push({ minX: 9.0, maxX: 10.2, minZ: -9.1, maxZ: -8.1 }); // depo paleti
    this.colliders.push({ minX: 6.05, maxX: 8.85, minZ: -9.95, maxZ: -7.5 }); // alt kat depo merdiven boşluğu (geçiş [E] ile)
    this.checkoutDetails();
    this.drinkCooler();
    this.produceCrates();
    this.photoInteriorProps();
  }
  private photoInteriorProps() {
    const g = this.propGroup(0, 0);
    const B = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) => this.box(w, h, d, c, x, y, z, { parent: g, cast: false });
    const clipCols = ['#e63946', '#ffcf1f', '#2a9d8f', '#f4a261', '#3a86ff'];
    for (const cz of [4.2, -6.8]) {
      B(.46, 4.2, .46, '#f6f7f8', -4.0, 2.1, cz);
      B(.5, .14, .5, '#c8202f', -4.0, .07, cz);
      for (let i = 0; i < 6; i++) {
        B(.04, .18, .14, clipCols[i % clipCols.length], -3.74, 1.0 + i * .22, cz);
        B(.14, .18, .04, clipCols[(i + 2) % clipCols.length], -4.0, 1.0 + i * .22, cz + .25);
      }
      this.colliders.push({ minX: -4.28, maxX: -3.72, minZ: cz - .28, maxZ: cz + .28 });
    }
    for (let i = 0; i < 4; i++) {
      const y = .12 + i * .13;
      B(.48, .18, .34, '#9aa2ab', 9.0, y, 2.85);
      B(.44, .03, .04, '#c8202f', 9.0, y + .1, 2.68);
      B(.44, .03, .04, '#c8202f', 9.0, y + .1, 3.02);
    }
    B(.9, .86, 2.5, '#f2ede4', -13.25, .43, -7.2);
    B(.94, .12, 2.54, '#c8202f', -13.25, .06, -7.2);
    const nutCols = ['#d4a03a', '#b56c2c', '#e6c278', '#8d4f25', '#c98834', '#d9b061'];
    for (let i = 0; i < 6; i++) B(.58, .16, .34, nutCols[i], -13.2, .94, -8.2 + i * .4);
    B(.08, .58, .08, '#9aa2ab', -12.82, 1.15, -8.42); B(.08, .58, .08, '#9aa2ab', -12.82, 1.15, -5.98);
    B(.88, .06, 2.5, '#d7dde2', -13.25, 1.44, -7.2);
    B(.52, 1.55, .75, '#c8202f', -13.35, .78, -5.45);
    for (let r = 0; r < 4; r++) B(.56, .08, .7, '#ffcf1f', -13.32, .38 + r * .32, -5.45);
    this.colliders.push({ minX: -13.8, maxX: -12.7, minZ: -8.5, maxZ: -5.0 });
    B(.55, 2.0, .95, '#6b3f22', -13.35, 1.0, 3.3);
    B(.58, .28, .98, '#4a2a15', -13.35, 1.98, 3.3);
    this.colliders.push({ minX: -13.75, maxX: -12.95, minZ: 2.78, maxZ: 3.82 });
    const crateC = ['#2f9e44', '#c8202f', '#e0b323'], prodC = ['#3fa34d', '#d62828', '#f7d51d'];
    for (let i = 0; i < 3; i++) {
      B(.62, .26, .52, crateC[i], -13.25, .13 + i * .28, 4.35);
      B(.52, .12, .42, prodC[i], -13.25, .28 + i * .28, 4.35);
    }
    this.mergeStaticInto(g);

    const clkTex = canvasTex(128, 128, (c) => {
      c.fillStyle = '#adb5bd'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(64, 64, 53, 0, 7); c.fill();
      c.strokeStyle = '#1f2937'; c.lineWidth = 4;
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42); c.lineTo(64 + Math.cos(a) * 49, 64 + Math.sin(a) * 49); c.stroke(); }
      c.lineWidth = 5; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + 22, 64 - 18); c.stroke();
      c.lineWidth = 3; c.beginPath(); c.moveTo(64, 64); c.lineTo(64 - 8, 64 - 36); c.stroke();
      c.fillStyle = '#c8202f'; c.beginPath(); c.arc(64, 64, 4, 0, 7); c.fill();
    });
    const clk = new THREE.Mesh(new THREE.CircleGeometry(.24, 18), new THREE.MeshBasicMaterial({ map: clkTex }));
    clk.position.set(-4.0, 3.15, 4.44); g.add(clk);

    const kGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.48, .62), new THREE.MeshPhysicalMaterial({ color: '#d6eefb', roughness: .06, transparent: true, opacity: .3, depthWrite: false }));
    kGlass.position.set(-12.78, 1.15, -7.2); kGlass.rotation.y = Math.PI / 2; kGlass.renderOrder = 2; g.add(kGlass);
    const nesS = signPlane('NESCAFÉ', .72, .22, '#c8202f', '#ffffff'); nesS.position.set(-13.06, 1.66, -5.45); nesS.rotation.y = Math.PI / 2; g.add(nesS);
    const tadS = signPlane('Tadım', .9, .24, '#4a2a15', '#ffcf1f'); tadS.position.set(-13.04, 1.98, 3.3); tadS.rotation.y = Math.PI / 2; g.add(tadS);
    const tadTex = canvasTex(128, 256, (c, w, h) => {
      c.fillStyle = '#5a341c'; c.fillRect(0, 0, w, h);
      const cols = ['#e63946', '#2a9d8f', '#f4a261', '#e9c46a', '#457b9d'];
      for (let r = 0; r < 6; r++) for (let i = 0; i < 4; i++) {
        c.fillStyle = cols[(r + i) % cols.length]; c.fillRect(8 + i * 29, 10 + r * 40, 24, 30);
        c.fillStyle = '#fff'; c.fillRect(10 + i * 29, 18 + r * 40, 20, 8);
      }
    });
    const tadF = new THREE.Mesh(new THREE.PlaneGeometry(.88, 1.55), new THREE.MeshStandardMaterial({ map: tadTex, roughness: .6 }));
    tadF.position.set(-13.05, 1.0, 3.3); tadF.rotation.y = Math.PI / 2; g.add(tadF);

    const o = new THREE.Object3D();
    const w5M = new THREE.MeshStandardMaterial({ color: '#9ed6f5', transparent: true, opacity: .68, roughness: .12 });
    const w5 = new THREE.InstancedMesh(new THREE.CylinderGeometry(.085, .085, .34, 8), w5M, 24);
    const w5c = new THREE.InstancedMesh(new THREE.CylinderGeometry(.032, .032, .04, 8), mat('#1f6fd1'), 24);
    let wi = 0;
    for (let i = 0; i < 12; i++) {
      const zz = -.5 + i * .24;
      o.position.set(-13.5, .17, zz); o.updateMatrix(); w5.setMatrixAt(wi, o.matrix);
      o.position.set(-13.5, .36, zz); o.updateMatrix(); w5c.setMatrixAt(wi, o.matrix); wi++;
    }
    for (let i = 0; i < 10; i++) {
      const zz = -8.2 + i * .24;
      o.position.set(-12.6, .17, zz); o.updateMatrix(); w5.setMatrixAt(wi, o.matrix);
      o.position.set(-12.6, .36, zz); o.updateMatrix(); w5c.setMatrixAt(wi, o.matrix); wi++;
    }
    w5.count = wi; w5c.count = wi; g.add(w5, w5c);
  }


  private exterior() {
    // yükleme rampası ve kamyon
    this.box(4.6, .12, 4.4, '#8c939a', 11.5, .06, -12.2, { cast: false, map: '#8c939a' });
    this.truck(11.5, -19.6);
    // market önü (Foto 5): gümüş kompozit üst tabela + mercan-kırmızı PEHLİVAN, iki kenarda siyah granit basamaklı kapılar, ortada baklava ızgara + Algida afişi + kafesli 2 klima motoru + metal raf, solda kırmızı ALGIDA tezgâh & şemsiye & ağaç
    const fg = new THREE.Group();
    const FB = (w: number, h: number, d: number, c: THREE.Material | string, x: number, y: number, z: number) => this.box(w, h, d, c, x, y, z, { parent: fg, cast: false });
    // 1. Gümüş/gri alüminyum kompozit üst tabela bandı (x -14.2..+10.06, z=10.12)
    FB(24.4, 1.12, .24, '#cfd5dc', -2.07, 3.82, 10.12);
    for (let x = -12; x <= 8; x += 4) FB(.04, 1.12, .26, '#9aa3ad', x, 3.82, 10.12);
    FB(24.4, .08, .28, '#7c8590', -2.07, 3.26, 10.12);
    // 2. İki kenar giriş kapısı (Sol x=-12.8, Sağ x=8.8): koyu çerçeveli cam kapı + 3 siyah granit basamak
    for (const dx of [FRONT_DOORS.left, FRONT_DOORS.right]) {
      FB(2.1, .14, .16, '#23282e', dx, 3.12, 10.08);
      for (const sx of [-1, 1]) FB(.12, 3.12, .16, '#23282e', dx + sx * 1.0, 1.56, 10.08);
      FB(.05, .45, .06, '#d8dde2', dx + .55, 1.35, 10.16);
      // 3 siyah granit basamak
      FB(2.3, .14, .95, '#1d2024', dx, .07, 10.55);
      FB(2.3, .14, .65, '#25292e', dx, .21, 10.4);
      FB(2.3, .14, .36, '#2d3238', dx, .35, 10.25);
    }
    // 3. Orta vitrin bölümleri (kapısız: x -11.4..+7.4): koyu vitrin çerçevesi + 2 kafesli klima motoru + eğik metal raf
    FB(19.0, .48, .18, '#3a4046', -2.0, .24, 10.08);
    for (const px of [-11.5, -5.8, -0.8, 4.2, 7.5]) FB(.14, 3.2, .18, '#2b3036', px, 1.6, 10.08);
    // İki dış klima motoru (x=-4.2 ve x=1.0, z=10.68) — açık gri koruma kafesi + beyaz oluklu yağmur çatısı
    for (const ax of [-4.2, 1.0]) {
      FB(1.3, .95, .56, '#e5e9ed', ax, .52, 10.62); // klima gövdesi
      FB(.44, .44, .05, '#2b3036', ax - .24, .56, 10.91); // fan ızgarası
      // koruma kafesi dikmeleri + beyaz oluklu üst çatı
      for (const sx of [-.75, .75]) for (const sz of [-.38, .38]) FB(.05, 1.18, .05, '#9aa2ab', ax + sx, .59, 10.68 + sz);
      FB(1.56, .05, .82, '#9aa2ab', ax, 1.18, 10.68);
      const roof = FB(1.75, .06, 1.05, '#f4f6f8', ax, 1.28, 10.74); roof.rotation.x = .18;
      this.colliders.push({ minX: ax - .82, maxX: ax + .82, minZ: 10.2, maxZ: 11.18 });
    }
    // Sol klima yanında eğik metal sergi rafı (x=-7.0, z=10.68)
    FB(1.9, .08, .72, '#555c64', -7.0, .82, 10.65).rotation.x = .26;
    FB(1.9, .08, .72, '#555c64', -7.0, .42, 10.72).rotation.x = .26;
    for (const sx of [-.88, .88]) FB(.06, 1.1, .06, '#3a4046', -7.0 + sx, .55, 10.42);
    for (let i = 0; i < 4; i++) FB(.38, .22, .32, ['#e63946', '#ffcf1f', '#2a9d8f', '#f4a261'][i], -7.65 + i * .44, .98, 10.66);
    this.colliders.push({ minX: -8.0, maxX: -6.0, minZ: 10.25, maxZ: 11.1 });
    // 4. En solda kırmızı ALGIDA tezgâh/dondurma dolabı + şemsiye direği/tabanı + yeşil ağaç
    FB(1.6, .88, .85, '#d81e2c', -15.6, .44, 10.75);
    FB(1.64, .06, .88, '#f8fafc', -15.6, .90, 10.75);
    FB(.55, .14, .55, '#c8202f', -15.6, .07, 11.6); // şemsiye kırmızı tabanı
    FB(.06, 2.55, .06, '#e2e6ea', -15.6, 1.35, 11.6); // direk
    // Sol köşede yapraklı yeşil ağaç (x=-17.8, z=10.3)
    FB(.32, 2.2, .32, '#6b4a2b', -17.8, 1.1, 10.3);
    this.colliders.push({ minX: -16.5, maxX: -14.7, minZ: 10.25, maxZ: 11.95 });
    this.colliders.push({ minX: -18.2, maxX: -17.4, minZ: 9.9, maxZ: 10.7 });
    this.mergeStaticInto(fg);
    // Ağaç tacı + kırmızı ALGIDA şemsiyesi
    const treeTop = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), mat('#2f8545', { roughness: .85 }));
    treeTop.position.set(-17.8, 3.05, 10.3); fg.add(treeTop);
    const um = new THREE.Mesh(new THREE.ConeGeometry(1.85, .75, 8, 1, true), mat('#d81e2c', { side: THREE.DoubleSide }));
    um.position.set(-15.6, 2.65, 11.6); fg.add(um);
    // Tabela: sağ-ortada büyük mercan-kırmızı beyaz konturlu PEHLİVAN + sağ kapı üstünde Pehlivan MARKET
    const pehTex = canvasTex(1024, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.font = '900 165px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 18; c.strokeStyle = '#ffffff'; c.strokeText('PEHLİVAN', w / 2, h / 2 + 6);
      c.fillStyle = '#e5484d'; c.fillText('PEHLİVAN', w / 2, h / 2 + 6);
    });
    const pehSign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.15), new THREE.MeshBasicMaterial({ map: pehTex, transparent: true }));
    pehSign.position.set(2.4, 3.84, 10.26); fg.add(pehSign);
    const pmLintel = signPlane('Pehlivan MARKET', 2.0, .32, '#23282e', '#ffcf1f');
    pmLintel.position.set(FRONT_DOORS.right, 3.08, 10.18); fg.add(pmLintel);
    // Kapı camları (koyu yansıtıcı cam)
    const dGlassM = new THREE.MeshPhysicalMaterial({ color: '#8ab8d4', roughness: .08, metalness: .2, transparent: true, opacity: .48 });
    for (const dx of [FRONT_DOORS.left, FRONT_DOORS.right]) {
      const dg = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 2.95), dGlassM); dg.position.set(dx, 1.56, 10.12); fg.add(dg);
    }
    // Orta vitrin baklava desenli metal güvenlik ızgarası + orta-sağ kırmızı Algida / M mini afişi
    const algida = canvasTex(256, 320, (c) => {
      c.fillStyle = '#e30613'; c.fillRect(0, 0, 256, 320);
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(128, 86, 56, 0, 7); c.fill();
      c.fillStyle = '#e30613'; c.font = '900 36px system-ui'; c.textAlign = 'center'; c.fillText('ALGIDA', 128, 98);
      c.fillStyle = '#ffcf1f'; c.font = '900 30px system-ui'; c.fillText('M mini', 128, 186);
      c.fillStyle = '#f7c948'; c.beginPath(); c.moveTo(96, 210); c.lineTo(160, 210); c.lineTo(128, 296); c.fill();
      c.fillStyle = '#6b3a1e'; c.beginPath(); c.arc(128, 210, 32, Math.PI, 0); c.fill();
    });
    const algPost = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.4), new THREE.MeshStandardMaterial({ map: algida, roughness: .5 }));
    algPost.position.set(3.2, 1.8, 10.10); fg.add(algPost);
    const algFront = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .65), new THREE.MeshStandardMaterial({ map: algida, roughness: .5 }));
    algFront.position.set(-15.6, .48, 11.2); fg.add(algFront);
    const diamTex = canvasTex(64, 64, (c, w) => {
      c.clearRect(0, 0, w, w); c.strokeStyle = 'rgba(55,62,70,.92)'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(0, 32); c.lineTo(32, 0); c.lineTo(64, 32); c.lineTo(32, 64); c.closePath(); c.stroke();
    }, 28, 4);
    const meshPlane = new THREE.Mesh(new THREE.PlaneGeometry(18.8, 2.65), new THREE.MeshBasicMaterial({ map: diamTex, transparent: true, alphaTest: .25, side: THREE.DoubleSide }));
    meshPlane.position.set(-2.0, 1.82, 10.16); fg.add(meshPlane);
    this.scene.add(fg);
    this.box(1.6, 1.2, 1.1, '#2d6a3e', -19.5, .6, 12.2, { solid: true, map: '#2d6a3e' });
    // sokak levhası
    this.box(.08, 3, .08, '#666', 14.8, 1.5, 11.2, { solid: true });
    const st = signPlane('Alemdar Mah. 1. Işıklı Sk. No:51', 4.2, .5, '#1d4ed8', '#ffffff'); st.position.set(14.8, 3.1, 11.25); this.scene.add(st);
    this.park(167, 27);
  }
  private park(px: number, pz: number) {
    const ps = textSprite('🌳 Alemdar Parkı', '#22a861', '#fff', .7); ps.position.set(px, 5, pz - 18); this.scene.add(ps);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, .7, 32), mat('#cfc8bb')); basin.position.set(px, .35, pz); basin.castShadow = basin.receiveShadow = true; this.scene.add(basin);
    this.colliders.push({ minX: px - 3.2, maxX: px + 3.2, minZ: pz - 3.2, maxZ: pz + 3.2 });
    const water = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, .1, 32), mat('#4aa3d8', { roughness: .05, metalness: .3, transparent: true, opacity: .85 })); water.position.set(px, .66, pz); this.scene.add(water); this.water = water;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.35, .5, 2.4, 12), mat('#cfc8bb')); col.position.set(px, 1.2, pz); this.scene.add(col);
    for (const [x, z] of [[-6, 0], [6, 6], [-5, 10], [5, -9]] as const) { this.box(2, .45, .6, '#8a5a3a', px + x, .45, pz + z, { solid: true }); }
    this.mapRects.push({ x: px, z: pz, w: 30, d: 50, c: '#4f8a34' });
  }
  lamp(x: number, z: number) {
    this.box(.14, 5.4, .14, '#2b3035', x, 2.7, z, { solid: true });
    this.box(1, .1, .26, '#2b3035', x, 5.4, z);
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff8de', emissive: '#ffdf9a', emissiveIntensity: .35, roughness: .2, toneMapped: false });
    bulbMat.userData.day = .2; bulbMat.userData.base = 2.6; NIGHT.mats.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(.72, .06, .22), bulbMat); bulb.position.set(x, 5.33, z); this.scene.add(bulb);
    // Gece sokağı ısıtan performans dostu ışık halesi (PointLight maliyeti olmadan)
    const haloMat = new THREE.MeshBasicMaterial({ color: '#ffcf7d', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const halo = new THREE.Mesh(new THREE.ConeGeometry(3.2, 5.2, 12, 1, true), haloMat);
    halo.position.set(x, 2.72, z);
    this.scene.add(halo);
    this.lampHalos.push(haloMat);
  }
  private trunkGeo = new THREE.CylinderGeometry(.14, .2, 1.8, 7);
  private leafGeo = new THREE.IcosahedronGeometry(1.2, 1);
  tree(x: number, z: number, s: number) {
    const t = new THREE.Mesh(this.trunkGeo, mat('#6b4a2e')); t.position.set(x, .9 * s, z); t.scale.setScalar(s); t.castShadow = true; this.scene.add(t);
    const l = new THREE.Mesh(this.leafGeo, mat(this.rand() > .5 ? '#3d7a34' : '#4c8c3a', { flatShading: true })); l.position.set(x, 2.5 * s, z); l.scale.set(s, s * 1.1, s); l.castShadow = true; this.scene.add(l);
    this.colliders.push({ minX: x - .25, maxX: x + .25, minZ: z - .25, maxZ: z + .25 });
    this.mapRects.push({ x, z, w: 1.6, d: 1.6, c: '#3d7a34' });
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
    const hx = 197, hz = -55;
    for (const px of [-15, -5, 5, 15]) for (const pz of [-10, 10]) this.box(.6, 7, .6, '#8c939a', hx + px, 3.5, hz + pz, { solid: true });
    const roof = this.box(34, .5, 24, '#2f855a', hx, 7.2, hz, { map: '#2f855a' }); roof.rotation.z = .02;
    const hsf = signPlane('BURSA SEBZE-MEYVE HALİ', 14, 1.4, '#2f855a', '#ffffff'); hsf.position.set(hx, 6.2, hz - 12.05); hsf.rotation.y = Math.PI; this.scene.add(hsf);
    const fr = ['#f27d16', '#e8442f', '#9bc23b', '#ffcf1f', '#7cb342', '#c0392b'];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const cx = hx - 12 + i * 7, cz = hz - 3 + j * 8;
      this.box(4, .8, 2, '#8b5a2b', cx, .4, cz, { solid: true });
      for (let k = 0; k < 6; k++) this.box(.6, .3, .6, fr[(i + j + k) % fr.length], cx - 1.6 + (k % 3) * 1.6 / 1.5 + .2, .95, cz - .5 + Math.floor(k / 3) * 1);
    }
    this.label(hx, hz - 12, '🥬 Hal', '#2f855a');
    // Toptancı deposu
    const tx = 368, tz = -372;
    this.box(26, 9, 16, mat('#d9d4cc'), tx, 4.5, tz, { solid: true, block: true, map: '#8a8378' });
    this.box(26.4, .4, 16.4, '#9aa3ab', tx, 9.2, tz);
    this.box(7, 5, .1, mat('#8f99a3', { metalness: .4 }), tx, 2.5, tz + 8.06, { cast: false });
    const ts = signPlane('TOPTANCI DEPOSU', 12, 1.3, '#f08a00', '#ffffff'); ts.position.set(tx, 7, tz + 8.07); this.scene.add(ts);
    for (const px of [-8, 8]) for (let i = 0; i < 2; i++) this.box(1.2, .9, 1, '#c79a5b', tx + px, .45 + i * .9, tz + 12, { solid: i === 0 });
    this.label(tx, tz + 13, '📦 Toptancı', '#f08a00');
    // Banka / Kargo / Fatura noktası
    const BZ = 209, bk: [number, string, string][] = [[145, 'BANKA', '#0b4ea2'], [155, 'KARGO', '#e0303f'], [165, 'FATURA · PTT', '#f2b705']];
    for (const [x, n, c] of bk) {
      this.box(8.6, 7, 8, mat('#e9e4dc'), x, 3.5, BZ + 36, { solid: true, block: true, map: '#b9b3a8' });
      this.box(8, .4, 1.6, mat(c), x, 3.4, BZ + 31.4);
      this.box(5, 2.6, .1, mat('#9ecbe0', { roughness: .1, emissive: '#3b5566', emissiveIntensity: .2 }), x, 1.4, BZ + 31.96, { cast: false });
      const sg = signPlane(n, 6.5, .9, c, n.startsWith('FATURA') ? '#1d2124' : '#ffffff'); sg.position.set(x, 4.6, BZ + 31.97); this.scene.add(sg);
    }
    this.label(155, BZ + 26.6, '🏦 Banka · Kargo · Fatura', '#0b4ea2');
    this.station();
  }
  /** Kükürtlü Petrol: kanopi, pompa adaları, fiyat totemi, istasyon marketi ve geniş beton saha (Mudanya Cd. kenarı) */
  private station() {
    const S = STATION, cx = (S.minX + S.maxX) / 2, cz = (S.minZ + S.maxZ) / 2;
    const conc = canvasTex(128, 128, (g, w) => { g.fillStyle = '#b9bab6'; g.fillRect(0, 0, w, w); for (let i = 0; i < 700; i++) { const v = 170 + Math.floor(Math.random() * 30); g.fillStyle = 'rgb(' + v + ',' + v + ',' + (v - 4) + ')'; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } g.strokeStyle = '#8d8e8a'; g.lineWidth = 2; g.strokeRect(0, 0, w, w); }, (S.maxX - S.minX) / 4, (S.maxZ - S.minZ) / 4);
    const padM = new THREE.MeshStandardMaterial({ map: conc, emissive: '#fff1d4', emissiveMap: conc, emissiveIntensity: 0, roughness: .85, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -14 }); padM.userData.day = 0; padM.userData.base = .42; NIGHT.mats.push(padM);
    const pad = this.plane(S.maxX - S.minX, S.maxZ - S.minZ, padM, cx, .055, cz); pad.renderOrder = 1;
    this.mapRects.push({ x: cx, z: cz, w: S.maxX - S.minX, d: S.maxZ - S.minZ, c: '#a8aaa6' });
    // şerit okları / park çizgileri
    for (const x of [244.6, 251, 257.4]) this.plane(.15, 20, mat('#f2efe4'), x, .065, -389).renderOrder = 2;
    // kanopi
    const C = { x: 251, z: -389, w: 15, d: 22, y: 5.6 };
    const canM = mat('#f6f6f4', { roughness: .5, emissive: '#fff4dc', emissiveIntensity: 0 }); canM.userData.day = 0; canM.userData.base = .45; NIGHT.mats.push(canM);
    this.box(C.w, .7, C.d, canM, C.x, C.y, C.z, { map: '#d7263d' });
    this.box(C.w + .1, .14, C.d + .1, '#ffcf1f', C.x, C.y - .38, C.z);
    const f1 = signPlane('⛽ KÜKÜRTLÜ PETROL', C.d, .62, '#d7263d', '#ffffff'); f1.position.set(C.x + C.w / 2 + .03, C.y + .02, C.z); f1.rotation.y = Math.PI / 2; this.scene.add(f1);
    const f2 = signPlane('⛽ KÜKÜRTLÜ PETROL', C.d, .62, '#d7263d', '#ffffff'); f2.position.set(C.x - C.w / 2 - .03, C.y + .02, C.z); f2.rotation.y = -Math.PI / 2; this.scene.add(f2);
    const f3 = signPlane('KÜKÜRTLÜ PETROL', C.w, .62, '#d7263d', '#ffffff'); f3.position.set(C.x, C.y + .02, C.z + C.d / 2 + .03); this.scene.add(f3);
    const f4 = signPlane('KÜKÜRTLÜ PETROL', C.w, .62, '#d7263d', '#ffffff'); f4.position.set(C.x, C.y + .02, C.z - C.d / 2 - .03); f4.rotation.y = Math.PI; this.scene.add(f4);
    const lightM = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4dc', emissiveIntensity: .3, toneMapped: false }); lightM.userData.day = .3; lightM.userData.base = 2.4; NIGHT.mats.push(lightM);
    for (const x of [247, 255]) for (const z of [-396, -389, -382]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .7), lightM); l.rotation.x = Math.PI / 2; l.position.set(x, C.y - .37, z); this.scene.add(l); }
    const glowM = new THREE.MeshBasicMaterial({ color: '#fff0c8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 28), glowM); glow.rotation.x = -Math.PI / 2; glow.scale.set(9, 13, 1); glow.position.set(C.x, .08, C.z); this.scene.add(glow); this.lampHalos.push(glowM);
    const glow2 = glow.clone(); glow2.scale.set(6.5, 10, 1); glow2.position.y = .085; this.scene.add(glow2);
    for (const x of [246.5, 255.5]) for (const z of [-393.8, -384.2]) this.box(.5, C.y - .35, .5, mat('#e9e9e6', { metalness: .3, roughness: .4 }), x, (C.y - .35) / 2, z, { solid: true });
    // pompa adaları + pompalar
    const disp = canvasTex(128, 160, g => {
      g.fillStyle = '#1f2328'; g.fillRect(0, 0, 128, 160); g.fillStyle = '#d7263d'; g.fillRect(0, 0, 128, 26); g.fillStyle = '#fff'; g.font = '900 17px system-ui'; g.textAlign = 'center'; g.fillText('KÜKÜRTLÜ', 64, 19);
      const rows: [string, string, string][] = [['BENZİN', '44,90', '#22c55e'], ['MOTORİN', '46,20', '#111827'], ['LPG', '23,50', '#3b82f6']];
      rows.forEach(([n, p, c], i) => { const y = 36 + i * 40; g.fillStyle = c === '#111827' ? '#e5e7eb' : c; g.fillRect(8, y, 112, 14); g.fillStyle = c === '#111827' ? '#111' : '#fff'; g.font = '800 12px system-ui'; g.fillText(n, 64, y + 11); g.fillStyle = '#000'; g.fillRect(14, y + 16, 100, 20); g.fillStyle = '#ffb703'; g.font = '700 18px monospace'; g.fillText(p + ' ₺', 64, y + 32); });
    });
    const dispM = new THREE.MeshStandardMaterial({ map: disp, emissive: '#ffffff', emissiveMap: disp, emissiveIntensity: .15, roughness: .4 }); dispM.userData.day = .15; dispM.userData.base = .9; NIGHT.mats.push(dispM);
    for (const x of [246.5, 255.5]) {
      this.box(1.6, .22, 11, mat('#d4cfc5'), x, .11, -389, { solid: true });
      this.box(1.66, .06, 11.06, '#ffcf1f', x, .24, -389, { cast: false });
      for (const z of [-391.4, -386.6]) {
        this.box(.62, 1.9, 1.15, mat('#f4f4f2', { roughness: .35 }), x, 1.17, z);
        this.box(.66, .34, 1.2, '#d7263d', x, 2.28, z);
        for (const sd of [1, -1]) {
          const scr = new THREE.Mesh(new THREE.PlaneGeometry(.95, 1.2), dispM); scr.position.set(x + sd * .32, 1.35, z); scr.rotation.y = sd * Math.PI / 2; this.scene.add(scr);
          this.box(.05, .8, .05, '#1b1b1b', x + sd * .36, .85, z + .42); this.box(.09, .14, .2, '#2f2f2f', x + sd * .38, 1.25, z + .42);
        }
      }
    }
    // istasyon marketi
    this.box(7, 4, 16, mat('#f3efe8'), 236.5, 2, -389, { solid: true, block: true, map: '#1d4ed8' });
    this.box(7.4, .35, 16.4, '#d7263d', 236.5, 4.15, -389);
    const kgM = mat('#9ecbe0', { roughness: .1, metalness: .2, emissive: '#ffe7b0', emissiveIntensity: .08 }); kgM.userData.day = .08; kgM.userData.base = 1.3; NIGHT.mats.push(kgM);
    this.box(.08, 2.6, 10, kgM, 240.04, 1.5, -390.5, { cast: false });
    this.box(.1, 2.4, 1.7, '#2f3a44', 240.05, 1.2, -383.6, { cast: false });
    const ms = signPlane('İSTASYON MARKET', 9, .9, '#1d4ed8', '#ffffff'); ms.position.set(240.12, 3.4, -389); ms.rotation.y = Math.PI / 2; this.scene.add(ms);
    this.box(1.6, .95, .7, '#e9ecee', 241.2, .48, -396.5, { solid: true });
    this.box(1.1, 1.3, .8, '#2563eb', 241.2, .65, -380.2, { solid: true });
    const lpg = signPlane('LPG TÜP', 1.1, .3, '#2563eb', '#ffffff'); lpg.position.set(241.62, 1.45, -380.2); lpg.rotation.y = Math.PI / 2; this.scene.add(lpg);
    // hava-su direği
    this.box(.4, 1.3, .4, '#1d4ed8', 242, .65, -374.5, { solid: true });
    const hs = signPlane('HAVA · SU', 1.2, .3, '#1d4ed8', '#ffffff'); hs.position.set(242.22, 1.5, -374.5); hs.rotation.y = Math.PI / 2; this.scene.add(hs);
    // fiyat totemi (yoldan iki yönden okunur)
    const tot = canvasTex(256, 1024, g => {
      g.fillStyle = '#1f2328'; g.fillRect(0, 0, 256, 1024); g.fillStyle = '#d7263d'; g.fillRect(0, 0, 256, 300); g.fillStyle = '#ffcf1f'; g.fillRect(0, 290, 256, 16);
      g.fillStyle = '#fff'; g.font = '900 120px system-ui'; g.textAlign = 'center'; g.fillText('⛽', 128, 140); g.font = '900 40px system-ui'; g.fillText('KÜKÜRTLÜ', 128, 205); g.fillText('PETROL', 128, 255);
      const rows: [string, string, string][] = [['BENZİN', '44,90', '#22c55e'], ['MOTORİN', '46,20', '#e5e7eb'], ['LPG', '23,50', '#3b82f6']];
      rows.forEach(([n, p, c], i) => { const y = 340 + i * 200; g.fillStyle = c; g.fillRect(16, y, 224, 46); g.fillStyle = c === '#e5e7eb' ? '#111' : '#fff'; g.font = '900 34px system-ui'; g.fillText(n, 128, y + 36); g.fillStyle = '#000'; g.fillRect(16, y + 56, 224, 100); g.fillStyle = '#ffb703'; g.font = '700 64px monospace'; g.fillText(p, 118, y + 130); g.font = '700 34px system-ui'; g.fillText('₺', 222, y + 128); });
    });
    const totM = new THREE.MeshStandardMaterial({ map: tot, emissive: '#ffffff', emissiveMap: tot, emissiveIntensity: .12, roughness: .4, side: THREE.DoubleSide }); totM.userData.day = .12; totM.userData.base = 1; NIGHT.mats.push(totM);
    const TX = 263.6, TZ = -405.2;
    this.box(2.1, 7.6, .5, '#2d3136', TX, 3.8, TZ, { solid: true });
    for (const sd of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 7.2), totM); p.position.set(TX, 3.85, TZ + sd * .26); p.rotation.y = sd > 0 ? 0 : Math.PI; this.scene.add(p); }
    this.label(258, -373, '⛽ Kükürtlü Petrol', '#d7263d');
  }
  private label(x: number, z: number, t: string, c: string) {
    this.box(.1, 2, .1, '#666', x + 2.2, 1, z, { solid: true });
    const l = textSprite(t, c, '#ffffff', .55); l.position.set(x + 2.2, 2.5, z); this.scene.add(l);
  }

  landmark(x: number, z: number, y: number, t: string, c: string) {
    const l = textSprite(t, c, '#ffffff', 1.1); l.position.set(x, y, z); (l.material as THREE.SpriteMaterial).depthTest = true; l.renderOrder = 0; this.scene.add(l); this.labels.push(l);
  }
  labels: THREE.Sprite[] = [];
  private boundary() {
    const B = BOUNDS;
    this.colliders.push({ minX: B.minX - 5, maxX: B.minX, minZ: B.minZ - 5, maxZ: B.maxZ + 5 }, { minX: B.maxX, maxX: B.maxX + 5, minZ: B.minZ - 5, maxZ: B.maxZ + 5 },
      { minX: B.minX, maxX: B.maxX, minZ: B.minZ - 5, maxZ: B.minZ }, { minX: B.minX, maxX: B.maxX, minZ: B.maxZ, maxZ: B.maxZ + 5 });
  }
  // 19.12 sokak PBR: şehir yollarıyla aynı dokular (streetmat.ts), dünya ölçeğinde tekrar
  private asphaltP?: ReturnType<typeof asphaltPBR>; private paveP?: ReturnType<typeof sidewalkPBR>;
  private asphaltMat() {
    const t = this.asphaltP ??= asphaltPBR();
    const m = new THREE.MeshStandardMaterial({ color: '#d0d0d0', map: t.map, roughnessMap: t.roughnessMap, roughness: 1, bumpMap: t.bumpMap, bumpScale: .25 });
    m.onBeforeCompile = shader => {
      // düzlem UV'si yerine dünya XZ: şehir asfaltıyla aynı ölçek ve yön
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  { vec4 wp = modelMatrix * vec4(position, 1.0); vMapUv = wp.xz / ' + ASPHALT_TILE.toFixed(1) + '; vRoughnessMapUv = vMapUv; vBumpMapUv = vMapUv; }');
    };
    return m;
  }
  private pavingMat(w: number, d: number) {
    const t = this.paveP ??= sidewalkPBR();
    const cl = (x: THREE.Texture) => { const c = x.clone(); c.repeat.set(w / SIDEWALK_TILE, d / SIDEWALK_TILE); c.needsUpdate = true; return c; };
    return new THREE.MeshStandardMaterial({ color: '#d6d3cc', map: cl(t.map), roughnessMap: cl(t.roughnessMap), roughness: 1, bumpMap: cl(t.bumpMap), bumpScale: .35 });
  }
  /** Orhan Sokak: market önü dar sokak, yaya geçidi ve karşıdaki toprak otopark */
  private street() {
    this.box(60, .14, 1.35, this.pavingMat(60, 1.35), 0, .07, 10.85, { cast: false });
    this.box(60, .145, .03, redWhiteCurbMat(60), 0, .07, 11.535, { cast: false }); // yola bakan kenar: kırmızı-beyaz bordür boyası
    for (let i = 0; i < 9; i++) this.plane(3, .5, mat('#f6f6f2'), 0, .05, 11.4 + i * 1.12);
    // marketin karşısındaki yol: iki araç yan yana geçebilsin diye güneye doğru genişletildi (z 18.75 → 21.3)
    const asphaltTex = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#3f444b'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 3600; i++) {
        const v = 50 + Math.floor(Math.random() * 44);
        g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        g.fillRect(Math.random() * w, Math.random() * w, 2, 2);
      }
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, w * 0.48, w * 0.45, 5);
    }, 10, 1);
    void asphaltTex;
    const ext = this.plane(64, 2.7, this.asphaltMat(), 0, .031, 20.0); ext.renderOrder = 0;
    const sw = this.plane(28.6, 1.6, this.pavingMat(28.6, 1.6), 0, .045, 22.1); sw.receiveShadow = true;
    // karşı kaldırım bordürü: kırmızı-beyaz boyalı taşlar (~1 m)
    this.box(28.6, .14, .18, redWhiteCurbMat(28.6), 0, .07, 21.35, { cast: false });
    const dirt = canvasTex(128, 128, (g, w) => { g.fillStyle = '#9b8466'; g.fillRect(0, 0, w, w); for (let i = 0; i < 900; i++) { g.fillStyle = i % 3 ? '#8a7457' : '#ab9576'; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); } }, 6, 4);
    const lot = this.plane(28, 14.6, new THREE.MeshStandardMaterial({ map: dirt, roughness: 1, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }), 0, .05, 30.2);
    lot.renderOrder = 1;
    this.mapRects.push({ x: 0, z: 30.2, w: 28, d: 14.6, c: '#9b8466' }); this.mapRects.push({ x: 0, z: 20.0, w: 64, d: 2.7, c: '#41464c' });
    // otopark duvarları kaldırıldı (marketi görmeyi engelliyordu)
    this.tree(-11.5, 35.6, 1.2);
    const sg = textSprite('🅿️ Otopark', '#1d4ed8', '#fff', .55); sg.position.set(-13, 3.2, 23.4); this.scene.add(sg);
    // Veteriner Kliniği (Kükürtlü Caddesi'ndeki dükkân, ~400 m) — OSM'deki gerçek veteriner harita dışında kaldığı için
    {
      const vx = 198.1, vz = 341.9, nx = -.93, nz = -.38, ry = Math.atan2(nx, nz);
      const put = (w: number, h: number, d: number, m: THREE.Material | string, ox: number, y: number, oz: number) => { const b = this.box(w, h, d, m, vx + nx * oz + nz * ox, y, vz + nz * oz - nx * ox); b.rotation.y = ry; return b; };
      put(4.6, 2.6, .14, '#f0fdfa', 0, 1.3, .08);
      put(1.2, 2.1, .1, mat('#5eead4', { roughness: .2 }), 0, 1.05, .17);
      for (const sx of [-1.6, 1.6]) put(1.0, 1.1, .1, mat('#99f6e4', { roughness: .2 }), sx, 1.45, .17);
      const sign = signPlane('🐾 VETERİNER KLİNİĞİ', 4.4, .8, '#0f766e', '#ffffff'); sign.position.set(vx + nx * .22, 3.0, vz + nz * .22); sign.rotation.y = ry; this.scene.add(sign);
      const paw = textSprite('🐾 Veteriner', '#0f766e', '#fff', .6); paw.position.set(vx + nx * 1.5, 4.2, vz + nz * 1.5); this.scene.add(paw);
      this.mapRects.push({ x: vx, z: vz, w: 5, d: 3, c: '#0f766e' });
    }
    const os = signPlane('ORHAN SK.', 3.2, .7, '#41464c', '#f4f1e6'); os.rotation.x = -Math.PI / 2; os.position.set(-9, .06, 14.5); this.scene.add(os);
    // elektrik direği ve teller (market sağ köşesi)
    this.box(.32, 9, .32, '#b9b5ad', 15.2, 4.5, 11, { solid: true });
    this.box(2.4, .12, .12, '#8c877f', 15.2, 8.4, 11);
    const wire = new THREE.LineBasicMaterial({ color: '#222' });
    for (const [dx, dz] of [[-40, 0], [0, 26], [30, -4], [-38, 3]] as const) for (const o of [-1, 0, 1]) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(15.2 + o, 8.4, 11), new THREE.Vector3(15.2 + dx / 2, 7.2, 11 + dz / 2), new THREE.Vector3(15.2 + dx + o, 8.2, 11 + dz)]);
      this.scene.add(new THREE.Line(g, wire));
    }
  }
  private decor() {
    // kaldırımda yaya bariyerleri ve saksılar
    for (const x of [-8, 8]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.45, .35, .6, 12), mat('#7b6a58')); p.position.set(x, .3, 11.6); p.castShadow = true; this.scene.add(p); this.colliders.push({ minX: x - .45, maxX: x + .45, minZ: 11.15, maxZ: 12.05 }); const l = new THREE.Mesh(this.leafGeo, mat('#4c8c3a', { flatShading: true })); l.scale.setScalar(.45); l.position.set(x, .85, 11.6); this.scene.add(l); }
  }

  blocked(x: number, z: number, r = 0.35) {
    const pq = { x, z }; this.propPush(pq, r); if (Math.abs(pq.x - x) + Math.abs(pq.z - z) > 1e-4) return true;
    if (this.colliders.some(c => x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ)) return true;
    const q = { x, z }; const pu = this.polys.push(q, r); return Math.abs(pu.x) + Math.abs(pu.z) > 1e-4;
  }
  private validate() {
    const bad: string[] = [];
    for (const t of TASKS) t.steps.forEach((s, i) => { if (this.blocked(s.x, s.z, .3)) bad.push(t.id + '#' + i); });
    for (const h of HELPS) if (this.blocked(h.x, h.z, .3)) bad.push(h.id);
    if (bad.length) console.warn('[world] engelli görev noktaları:', bad.join(', '));
  }
  // dairesel oyuncu - AABB çözümlemesi
  collide(p: { x: number; z: number }, r = 0.35) {
    const o = this.push(p, r); this.propPush(p, r); return o;
  }
  /** donatı çarpışması (ızgaradan yalnızca yakındaki hücreler) */
  propPush(p: { x: number; z: number }, r = 0.35) {
    const ci = Math.floor(p.x / 8), cj = Math.floor(p.z / 8);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const l = this.propGrid.get((i + 512) * 1024 + j + 512); if (!l) continue;
      for (const c of l) {
        const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
        const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = (r - d) / d; p.x += dx * push; p.z += dz * push; }
        else { const a = p.x - c.minX, b = c.maxX - p.x, e = p.z - c.minZ, f = c.maxZ - p.z, m = Math.min(a, b, e, f);
          if (m === a) p.x = c.minX - r; else if (m === b) p.x = c.maxX + r; else if (m === e) p.z = c.minZ - r; else p.z = c.maxZ + r; }
      }
    }
  }
  /** itme vektörü döndürür (araç çarpışması için) */
  push(p: { x: number; z: number }, r = 0.35) {
    const ox = p.x, oz = p.z;
    for (let it = 0; it < 2; it++) for (const c of this.colliders) {
      const nx = Math.max(c.minX, Math.min(p.x, c.maxX)), nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = (r - d) / d; p.x += dx * push; p.z += dz * push; }
        else { const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, t = c.maxZ - p.z, m = Math.min(l, rr, b, t);
          if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r; else if (m === b) p.z = c.minZ - r; else p.z = c.maxZ + r; }
      }
    }
    this.polys.push(p, r);
    return { x: p.x - ox, z: p.z - oz };
  }
  update(dt: number, time: number, actors: { x: number; z: number }[]) {
    for (const d of this.doors) {
      const near = actors.some(a => Math.hypot(a.x - d.cx, a.z - d.cz) < d.range);
      if (near && !d.wasOpen) this.onDoor?.();
      d.wasOpen = near;
      d.t += ((near ? 1 : 0) - d.t) * Math.min(1, dt * 5);
      for (const p of d.panels) p.mesh.position.lerpVectors(p.closed, p.open, d.t);
    }
    if (this.bbqSmoke.length) {
      const active = this.bbqState !== 'off';
      const intense = this.bbqState === 'cooking' ? 1.5 : this.bbqState === 'lit' ? 1.0 : 0.65;
      for (const s of this.bbqSmoke) {
        const sm = s.m.material as THREE.MeshBasicMaterial;
        if (!active) { sm.opacity = 0; continue; }
        const t = (s.phase + time * (this.bbqState === 'cooking' ? 0.55 : 0.35)) % 1;
        s.m.position.set(s.ox + Math.sin(time * 2 + s.phase * 10) * 0.22 * t, 1.12 + t * 2.6, s.oz + Math.cos(time * 1.5 + s.phase * 8) * 0.16 * t);
        s.m.scale.setScalar(0.55 + t * 1.85 * intense);
        sm.opacity = Math.sin(t * Math.PI) * 0.42 * intense;
      }
    }
    if (this.water) {
      this.water.position.y = .66 + Math.sin(time * 2.2) * .02;
      this.water.rotation.y = time * 0.15;
    }
    for (const c of this.clouds) {
      c.userData.ang += c.userData.spd * dt;
      c.position.x = Math.cos(c.userData.ang) * c.userData.rad;
      c.position.z = Math.sin(c.userData.ang) * c.userData.rad;
    }
    if (this.flagMesh && this.marketUpper.visible && !this.facadeLoaded) {
      const pos = this.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const weight = (px + 1.5) / 3.0;
        pos.setZ(i, Math.sin(time * 4.5 - px * 2.2) * 0.16 * weight);
      }
      pos.needsUpdate = true;
    }
  }
}
