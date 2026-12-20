import * as THREE from 'three';
import { Avatar } from './avatar';
import { Audio } from './audio';
import { World } from './world';

export interface SimProduct {
  id: string;
  name: string;
  icon: string;
  zone: string;
  color: string;
  boxQty: number;
  cost: number;
  market: number;
  maxStock: number;
  pos: { x: number; z: number };
}

export const SIM_PRODUCTS: SimProduct[] = [
  { id: 'ekmek', name: 'Ekmek', icon: '🥖', zone: 'Ekmek Tezgâhı', color: '#d99b4e', boxQty: 8, cost: 10, market: 15, maxStock: 32, pos: { x: 2.0, z: 6.0 } },
  { id: 'sut', name: 'Süt 1L', icon: '🥛', zone: 'Soğuk Dolap', color: '#5fa8e8', boxQty: 6, cost: 28, market: 40, maxStock: 24, pos: { x: -4.5, z: -8.3 } },
  { id: 'makarna', name: 'Makarna', icon: '🍝', zone: 'Orta Raf', color: '#e6b83a', boxQty: 8, cost: 18, market: 26, maxStock: 32, pos: { x: -2.0, z: 2.2 } },
  { id: 'biskuvi', name: 'Bisküvi & Çikolata', icon: '🍫', zone: 'Atıştırmalık Rafı', color: '#c84b31', boxQty: 10, cost: 15, market: 24, maxStock: 40, pos: { x: -6.0, z: 2.2 } },
  { id: 'icecek', name: 'Soğuk İçecek (Cappy/Pepsi)', icon: '🥤', zone: 'İçecek Dolabı', color: '#189c4b', boxQty: 6, cost: 22, market: 35, maxStock: 24, pos: { x: 11.2, z: 3.3 } },
  { id: 'su5l', name: '5L Su', icon: '💧', zone: 'Su Alanı', color: '#38bdf8', boxQty: 4, cost: 25, market: 38, maxStock: 20, pos: { x: -12.3, z: 0.5 } },
  { id: 'manav', name: 'Manav (Meyve-Sebze)', icon: '🍅', zone: 'Manav Kasaları', color: '#22a861', boxQty: 8, cost: 30, market: 46, maxStock: 32, pos: { x: -6.6, z: 8.1 } },
  { id: 'kuruyemis', name: 'Kuruyemiş', icon: '🥜', zone: 'Kuruyemiş Tezgâhı', color: '#b07a3c', boxQty: 6, cost: 45, market: 68, maxStock: 24, pos: { x: -12.0, z: -7.2 } },
];

export const PC_POS = { x: 10.6, z: 4.5 };
export const SIGN_POS = { x: -10.8, z: 9.2 };
export const REGISTER_POS = { x: 8.0, z: 4.4 };

export interface SimCampaign {
  id: string;
  name: string;
  icon: string;
  desc: string;
  products: 'all' | string[];
  discountPct: number;
  durationSec: number;
  cost: number;
  spawnMult: number;
  extraItems: number;
  maxCust: number;
}

export const SIM_CAMPAIGNS: SimCampaign[] = [
  { id: 'haftasonu', name: 'Hafta Sonu Fırsatı', icon: '🔥', desc: 'Tüm ürünlerde %15 indirim · Müşteri hızı 1.8×', products: 'all', discountPct: 15, durationSec: 180, cost: 40, spawnMult: 1.8, extraItems: 1, maxCust: 6 },
  { id: 'icecek', name: 'İçecek & Atıştırmalık Şöleni', icon: '🥤', desc: 'İçecek & Bisküvi %20 indirim · Müşteri hızı 2.0×', products: ['icecek', 'biskuvi'], discountPct: 20, durationSec: 180, cost: 50, spawnMult: 2.0, extraItems: 2, maxCust: 6 },
  { id: 'manav', name: 'Taze Manav & Ekmek Günleri', icon: '🍅', desc: 'Manav & Ekmek %15 indirim · Müşteri hızı 1.8×', products: ['manav', 'ekmek'], discountPct: 15, durationSec: 180, cost: 35, spawnMult: 1.8, extraItems: 1, maxCust: 6 },
  { id: 'buyuk', name: 'Büyük Pehlivan İndirimi', icon: '🎉', desc: 'Tüm mağazada %25 indirim · Müşteri akını 2.5×!', products: 'all', discountPct: 25, durationSec: 150, cost: 80, spawnMult: 2.5, extraItems: 2, maxCust: 8 },
];

export interface LeaderEntry { id: string; name: string; earned: number; profit: number; day: number; sold: number; online: boolean; isMe: boolean; }

interface SimSave {
  balance: number;
  level: number;
  xp: number;
  day: number;
  clockMin: number;
  open: boolean;
  stock: Record<string, number>;
  prices: Record<string, number>;
  stats: { sales: number; spent: number; customers: number };
  totalEarned: number;
  netProfit: number;
  itemsSold: number;
  campaignSpent: number;
}

interface DeliveryBox {
  id: number;
  productId: string;
  qty: number;
  mesh: THREE.Group;
  x: number;
  z: number;
}

interface BasketItem {
  productId: string;
  name: string;
  icon: string;
  price: number;
  scanned: boolean;
  discountPct?: number;
}

const MALE_NAMES = ['Ahmet','Mehmet','Ali','Mustafa','Emre','Kerem','Burak','Yusuf','Hasan','Hüseyin','Can','Mert','Ömer','Kaan','Eren','Tarık','Serkan','Volkan'];
const FEMALE_NAMES = ['Ayşe','Fatma','Zeynep','Elif','Merve','Selin','Defne','Büşra','Esra','Gamze','Melis','Ceren','Naz','Seda','Sibel','Yasemin','Hande','İrem'];

interface SimCustomer {
  id: number;
  name: string;
  gender: 'male' | 'female';
  variant: number;
  av: Avatar;
  x: number;
  z: number;
  state: 'browse' | 'toQueue' | 'queue' | 'leave';
  targets: string[];
  targetIdx: number;
  waitT: number;
  basket: BasketItem[];
  payMethod: 'card' | 'cash';
  cashGiven: number;
  bagMesh: THREE.Mesh;
  exitX: number;
}

export const MARKET_SEASON = 2;
const SAVE_KEY = 'pm_sim_v2';
const LEGACY_SAVE_KEY = 'pm_sim_v1';
/** Eski sezon (v1) market kayıtlarını sil: herkes sıfırdan başlar */
export function wipeLegacySimSaves() {
  try {
    const del: string[] = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && (k === LEGACY_SAVE_KEY || k.startsWith(LEGACY_SAVE_KEY + '_'))) del.push(k); }
    for (const k of del) localStorage.removeItem(k);
  } catch { /* ignore */ }
}
export const fmtProfit = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '') + fmtTL(Math.abs(n));
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmtTL = (n: number) => '₺' + n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtClock = (m: number) => {
  const hh = Math.floor(m / 60), mm = Math.floor(m % 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
};
const roundHalf = (n: number) => Math.round(n * 2) / 2;

export interface SimDeps {
  scene: THREE.Scene;
  world: World;
  audio: Audio;
  heroGroup: THREE.Group;
  P: THREE.Vector3;
  getZone: () => string;
  toast: (msg: string, ms?: number, big?: boolean) => void;
  confetti: (n?: number) => void;
  onEarn?: (totalEarned: number) => void;
  getLeaderboard?: () => LeaderEntry[];
}

export class SupermarketSim {
  state: SimSave;
  private deps: SimDeps;
  private cart: Record<string, number> = {};
  private boxes: DeliveryBox[] = [];
  private nextBoxId = 1;
  private carried: { productId: string; qty: number } | null = null;
  private carryMesh: THREE.Group;
  private outBoxGroup = new THREE.Group();
  private custGroup = new THREE.Group();
  private ringMeshes = new Map<string, THREE.Mesh>();
  private openSignMesh!: THREE.Mesh;
  private customers: SimCustomer[] = [];
  private nextCustId = 1;
  private spawnT = 1.5;
  private clockAcc = 0;
  private playerKey = '';
  activeCampaign: { def: SimCampaign; endsAt: number } | null = null;
  campaignSignsGroup = new THREE.Group();
  private campHudTick = 0;

  pcOpen = false;
  priceProductId: string | null = null;
  checkoutCust: SimCustomer | null = null;
  dayModalOpen = false;
  leaderOpen = false;
  private pcTab: 'order' | 'campaign' | 'manage' = 'order';
  private cardInput = '';
  private cashChangeGiven = 0;

  private hudEl!: HTMLElement;
  private carryEl!: HTMLElement;
  private pcEl!: HTMLElement;
  private priceEl!: HTMLElement;
  private cashierEl!: HTMLElement;
  private dayEl!: HTMLElement;
  private leaderEl!: HTMLElement;

  constructor(deps: SimDeps) {
    this.deps = deps;
    this.state = this.loadState();
    this.carryMesh = this.makeBoxMesh('#c79a5b', '#ffcf1f');
    this.carryMesh.visible = false;
    this.carryMesh.position.set(0, 0.92, 0.56);
    this.carryMesh.scale.setScalar(0.85);
    this.deps.heroGroup.add(this.carryMesh);

    this.deps.scene.add(this.outBoxGroup);
    this.deps.world.interiorGroup.add(this.custGroup);

    this.build3DStations();
    this.buildUI();
    this.renderHud();
  }

  get modalOpen() {
    return this.pcOpen || !!this.priceProductId || !!this.checkoutCust || this.dayModalOpen || this.leaderOpen;
  }

  private defaultState(): SimSave {
    const stock: Record<string, number> = {};
    const prices: Record<string, number> = {};
    for (const p of SIM_PRODUCTS) {
      stock[p.id] = p.boxQty >= 8 ? 5 : 4;
      prices[p.id] = p.market;
    }
    return {
      balance: 1250,
      level: 1,
      xp: 0,
      day: 1,
      clockMin: 480,
      open: false,
      stock,
      prices,
      stats: { sales: 0, spent: 0, customers: 0 },
      totalEarned: 0,
      netProfit: 0,
      itemsSold: 0,
      campaignSpent: 0,
    };
  }

  private loadState(): SimSave {
    wipeLegacySimSaves();
    const def = this.defaultState();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<SimSave>;
      return {
        ...def,
        ...parsed,
        stock: { ...def.stock, ...(parsed.stock ?? {}) },
        prices: { ...def.prices, ...(parsed.prices ?? {}) },
        stats: { ...def.stats, ...(parsed.stats ?? {}) },
      };
    } catch { return def; }
  }

  saveState() {
    try {
      const k = this.playerKey ? SAVE_KEY + '_' + this.playerKey : SAVE_KEY;
      localStorage.setItem(k, JSON.stringify(this.state));
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch { /* ignore */ }
  }

  setPlayer(playerKey: string, syncedEarned = 0, synced?: { profit: number; sold: number; day: number }) {
    this.playerKey = playerKey;
    const def = this.defaultState();
    try {
      const raw = localStorage.getItem(SAVE_KEY + '_' + playerKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SimSave>;
        this.state = {
          ...def,
          ...parsed,
          stock: { ...def.stock, ...(parsed.stock ?? {}) },
          prices: { ...def.prices, ...(parsed.prices ?? {}) },
          stats: { ...def.stats, ...(parsed.stats ?? {}) },
          totalEarned: Math.max(parsed.totalEarned ?? 0, syncedEarned),
        };
      } else {
        this.state = { ...def, totalEarned: Math.max(0, syncedEarned) };
        if (synced) { this.state.netProfit = synced.profit; this.state.itemsSold = synced.sold; }
      }
    } catch {
      this.state = { ...def, totalEarned: Math.max(0, syncedEarned) };
    }
    this.refreshOpenSign();
    this.renderHud();
  }

  private xpNeed() { return 100 + (this.state.level - 1) * 60; }

  private addStoreXp(amt: number) {
    this.state.xp += amt;
    while (this.state.xp >= this.xpNeed()) {
      this.state.xp -= this.xpNeed();
      this.state.level++;
      this.deps.audio.play('done');
      this.deps.confetti(40);
      this.deps.toast('🎉 Mağaza Seviyesi Atladı: Sv. ' + this.state.level + '!', 3500, true);
    }
  }

  private makeCanvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d')!, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private makeBoxMesh(boxColor: string, labelColor: string) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.42, 0.46),
      new THREE.MeshStandardMaterial({ color: boxColor, roughness: 0.85 })
    );
    body.position.y = 0.21;
    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(0.57, 0.04, 0.12),
      new THREE.MeshStandardMaterial({ color: '#e5d5b5', roughness: 0.7 })
    );
    tape.position.y = 0.425;
    const lbl = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.16, 0.47),
      new THREE.MeshStandardMaterial({ color: labelColor, roughness: 0.5 })
    );
    lbl.position.y = 0.22;
    g.add(body, tape, lbl);
    return g;
  }

  private build3DStations() {
    const ig = this.deps.world.interiorGroup;

    // 1. PehlivanOS Bilgisayar Terminali (kasa yanı, x=10.6, z=4.5)
    const pc = new THREE.Group();
    pc.position.set(PC_POS.x, 0, PC_POS.z);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.82, 0.65), new THREE.MeshStandardMaterial({ color: '#e8ecf1', roughness: 0.6 }));
    desk.position.y = 0.41;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 }));
    stand.position.set(0, 0.92, -0.06);
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.05), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 }));
    mon.position.set(0, 1.2, -0.06);
    const scrTex = this.makeCanvasTex(256, 160, (c, w, h) => {
      c.fillStyle = '#0f4c81'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1e88e5'; c.fillRect(0, 0, w, 34);
      c.fillStyle = '#fff'; c.font = '800 22px system-ui'; c.textAlign = 'center'; c.fillText('PEHLİVAN OS', w / 2, 24);
      c.fillStyle = '#dbeafe'; c.fillRect(16, 48, 98, 44); c.fillRect(140, 48, 98, 44);
      c.fillStyle = '#0f4c81'; c.font = '700 16px system-ui'; c.fillText('📦 SİPARİŞ', 65, 76); c.fillText('📊 YÖNETİM', 189, 76);
      c.fillStyle = '#38bdf8'; c.fillRect(16, 108, 222, 34);
      c.fillStyle = '#fff'; c.fillText('[E] Bilgisayarı Aç', w / 2, 130);
    });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38), new THREE.MeshBasicMaterial({ map: scrTex }));
    scr.position.set(0, 1.2, -0.032);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.16), new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 }));
    kb.position.set(0, 0.84, 0.16);
    pc.add(desk, stand, mon, scr, kb);
    ig.add(pc);
    this.deps.world.colliders.push({ minX: PC_POS.x - 0.6, maxX: PC_POS.x + 0.6, minZ: PC_POS.z - 0.36, maxZ: PC_POS.z + 0.36 });

    // 2. AÇIK / KAPALI Tabelası (ön giriş içi, x=-10.8, z=9.2)
    this.openSignMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    this.openSignMesh.position.set(SIGN_POS.x, 2.05, SIGN_POS.z + 0.55);
    this.openSignMesh.rotation.y = Math.PI;
    ig.add(this.openSignMesh);
    this.refreshOpenSign();

    // 3. 8 ürün rafı yer halkaları
    const ringGeo = new THREE.RingGeometry(0.36, 0.52, 20);
    ringGeo.rotateX(-Math.PI / 2);
    for (const p of SIM_PRODUCTS) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffcf1f', transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
      m.position.set(p.pos.x, 0.04, p.pos.z);
      ig.add(m);
      this.ringMeshes.set(p.id, m);
    }
    const campTex = this.makeCanvasTex(256, 96, (c, w, h) => {
      c.fillStyle = '#dc2626'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#facc15'; c.lineWidth = 8; c.strokeRect(5, 5, w - 10, h - 10);
      c.fillStyle = '#ffffff'; c.font = '900 34px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('🔥 KAMPANYA!', w / 2, h / 2 + 2);
    });
    const campGeo = new THREE.PlaneGeometry(1.45, 0.54);
    const campMat = new THREE.MeshBasicMaterial({ map: campTex, side: THREE.DoubleSide });
    for (const pt of [{ x: 2.0, z: 6.0, ry: 0 }, { x: -2.0, z: 2.2, ry: 0 }, { x: -6.6, z: 8.1, ry: 0 }, { x: 10.6, z: 3.3, ry: -Math.PI / 2 }]) {
      const m = new THREE.Mesh(campGeo, campMat);
      m.position.set(pt.x, 2.55, pt.z);
      m.rotation.y = pt.ry;
      this.campaignSignsGroup.add(m);
    }
    this.campaignSignsGroup.visible = false;
    ig.add(this.campaignSignsGroup);
  }

  private refreshOpenSign() {
    const isOpen = this.state.open;
    const tex = this.makeCanvasTex(256, 128, (c, w, h) => {
      c.fillStyle = isOpen ? '#15803d' : '#b91c1c';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#ffffff'; c.font = '900 54px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(isOpen ? 'AÇIK' : 'KAPALI', w / 2, h / 2 + 2);
    });
    const mat = this.openSignMesh.material as THREE.MeshBasicMaterial;
    if (mat.map) mat.map.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
  }

  private buildUI() {
    this.hudEl = document.createElement('div');
    this.hudEl.id = 'simHud';
    this.hudEl.className = 'sim-hud hide';
    this.hudEl.innerHTML = `
      <div class="sim-chip sim-bal" id="simBal">₺1.250,00</div>
      <div class="sim-chip sim-profit" id="simProfit" title="Net Kâr: satış − satılan ürün maliyeti − kampanya gideri">📈 ₺0,00</div>
      <div class="sim-chip sim-lvl"><span id="simLvl">Sv. 1</span><i class="sim-xpbar"><b id="simXpFill"></b></i></div>
      <div class="sim-chip sim-clk" id="simClk">Gün 1 · 08:00</div>
      <div class="sim-camp-pill hide" id="simCampPill"></div>
      <button class="sim-btn-lead" id="simLeadBtn" title="Lider Tablosu">🏆 Lider</button>
      <button class="sim-btn-char" id="simCharBtn" title="Karakterini Düzenle">🎨 Karakter</button>
      <button class="sim-btn-open" id="simOpenBtn">🔴 KAPALI</button>
      <button class="sim-btn-day" id="simDayBtn" title="Günü Bitir">🌙 Günü Bitir</button>
    `;
    document.body.appendChild(this.hudEl);
    this.hudEl.querySelector('#simOpenBtn')!.addEventListener('click', () => this.toggleOpen());
    this.hudEl.querySelector('#simDayBtn')!.addEventListener('click', () => this.openDaySummary());
    this.hudEl.querySelector('#simLeadBtn')!.addEventListener('click', () => this.openLeaderboard());

    this.carryEl = document.createElement('div');
    this.carryEl.id = 'simCarry';
    this.carryEl.className = 'sim-carry hide';
    this.carryEl.innerHTML = `<span id="simCarryTxt"></span><button id="simDropBtn">Bırak [G]</button>`;
    document.body.appendChild(this.carryEl);
    this.carryEl.querySelector('#simDropBtn')!.addEventListener('click', () => this.dropCarried());

    this.pcEl = document.createElement('div'); this.pcEl.id = 'simPcModal'; this.pcEl.className = 'sim-modal hide'; document.body.appendChild(this.pcEl);
    this.priceEl = document.createElement('div'); this.priceEl.id = 'simPriceModal'; this.priceEl.className = 'sim-modal hide'; document.body.appendChild(this.priceEl);
    this.cashierEl = document.createElement('div'); this.cashierEl.id = 'simCashierModal'; this.cashierEl.className = 'sim-modal hide'; document.body.appendChild(this.cashierEl);
    this.dayEl = document.createElement('div'); this.dayEl.id = 'simDayModal'; this.dayEl.className = 'sim-modal hide'; document.body.appendChild(this.dayEl);
    this.leaderEl = document.createElement('div'); this.leaderEl.id = 'simLeaderModal'; this.leaderEl.className = 'sim-modal hide'; document.body.appendChild(this.leaderEl);

    addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.modalOpen) { this.closeAllModals(); e.stopPropagation(); }
      else if (e.key.toLowerCase() === 'g' && !this.modalOpen && this.carried) { this.dropCarried(); }
    }, true);
  }

  setHudVisible(v: boolean) {
    this.hudEl.classList.toggle('hide', !v);
    if (!v) this.carryEl.classList.add('hide');
    else this.renderHud();
  }

  closeAllModals() {
    this.pcOpen = false;
    this.priceProductId = null;
    this.checkoutCust = null;
    this.dayModalOpen = false;
    this.leaderOpen = false;
    this.pcEl.classList.add('hide');
    this.priceEl.classList.add('hide');
    this.cashierEl.classList.add('hide');
    this.dayEl.classList.add('hide');
    this.leaderEl.classList.add('hide');
  }

  renderHud() {
    const bal = this.hudEl.querySelector('#simBal');
    if (bal) bal.textContent = fmtTL(this.state.balance);
    const pfEl = this.hudEl.querySelector('#simProfit'); if (pfEl) { const v = this.state.netProfit ?? 0; pfEl.textContent = '📈 ' + fmtProfit(v); pfEl.classList.toggle('neg', v < 0); }
    const lvl = this.hudEl.querySelector('#simLvl');
    if (lvl) lvl.textContent = 'Sv. ' + this.state.level;
    const xp = this.hudEl.querySelector('#simXpFill') as HTMLElement | null;
    if (xp) xp.style.width = Math.min(100, (this.state.xp / this.xpNeed()) * 100) + '%';
    const clk = this.hudEl.querySelector('#simClk');
    if (clk) clk.textContent = 'Gün ' + this.state.day + ' · ' + fmtClock(this.state.clockMin);
    const ob = this.hudEl.querySelector('#simOpenBtn');
    if (ob) {
      ob.textContent = this.state.open ? '🟢 AÇIK' : '🔴 KAPALI';
      ob.classList.toggle('is-open', this.state.open);
    }
    const cp = this.hudEl.querySelector('#simCampPill');
    if (cp) {
      if (this.activeCampaign) {
        const rem = Math.max(0, Math.ceil((this.activeCampaign.endsAt - Date.now()) / 1000));
        const mm = String(Math.floor(rem / 60)).padStart(2, '0'), ss2 = String(rem % 60).padStart(2, '0');
        cp.textContent = this.activeCampaign.def.icon + ' ' + this.activeCampaign.def.name + ' · ' + mm + ':' + ss2;
        cp.classList.remove('hide');
      } else {
        cp.classList.add('hide');
      }
    }
    const db = this.hudEl.querySelector('#simDayBtn');
    if (db) db.classList.toggle('hide', this.state.open && this.state.clockMin < 1260);

    if (this.carried) {
      const p = SIM_PRODUCTS.find(x => x.id === this.carried!.productId)!;
      this.carryEl.classList.remove('hide');
      this.carryEl.querySelector('#simCarryTxt')!.textContent = '📦 ' + p.icon + ' ' + p.name + ' (' + this.carried.qty + ' adet)';
    } else {
      this.carryEl.classList.add('hide');
    }
  }

  toggleOpen() {
    if (!this.state.open && this.state.clockMin >= 1260) {
      this.deps.toast('🌙 Saat 21:00 oldu! Önce Günü Bitir ile yeni güne geç.', 2600);
      this.openDaySummary();
      return;
    }
    this.state.open = !this.state.open;
    this.refreshOpenSign();
    if (!this.state.open) {
      if (this.checkoutCust) { this.checkoutCust = null; this.cashierEl.classList.add('hide'); }
      for (const c of this.customers) { c.state = 'leave'; }
    } else {
      this.spawnT = 1.0;
    }
    this.saveState();
    this.renderHud();
    this.deps.audio.play('click');
    this.deps.toast(this.state.open ? '🟢 Mağaza AÇILDI! Müşteriler geliyor…' : '🔴 Mağaza KAPANDI — müşteriler çıkıyor.', 2400, true);
    if (this.pcOpen) this.renderPc();
  }

  openDaySummary() {
    this.closeAllModals();
    this.dayModalOpen = true;
    const net = this.state.stats.sales - this.state.stats.spent;
    const np = this.state.netProfit ?? 0;
    this.dayEl.innerHTML = `
      <div class="sim-card sim-day-card">
        <div class="sim-head"><b>📊 Gün ${this.state.day} Sonu Raporu</b><button id="simDayClose">✕</button></div>
        <div class="sim-day-grid">
          <div><span>Müşteri Sayısı</span><b>${this.state.stats.customers}</b></div>
          <div><span>Toplam Satış</span><b class="pos">${fmtTL(this.state.stats.sales)}</b></div>
          <div><span>Toptan Harcama</span><b class="neg">-${fmtTL(this.state.stats.spent)}</b></div>
          <div><span>Günlük Kasa Farkı</span><b class="${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : ''}${fmtTL(net)}</b></div>
          <div><span>Toplam Net Kâr</span><b class="${np >= 0 ? 'pos' : 'neg'}">${fmtProfit(np)}</b></div>
          <div><span>Toplam Ciro</span><b class="pos">${fmtTL(this.state.totalEarned ?? 0)}</b></div>
        </div>
        <div class="sim-foot">
          <button class="sim-primary" id="simNextDayBtn">☀️ Yeni Güne Başla (08:00)</button>
        </div>
      </div>
    `;
    this.dayEl.classList.remove('hide');
    this.dayEl.querySelector('#simDayClose')!.addEventListener('click', () => this.closeAllModals());
    this.dayEl.querySelector('#simNextDayBtn')!.addEventListener('click', () => this.startNextDay());
  }

  startNextDay() {
    this.state.day++;
    this.deps.onEarn?.(this.state.totalEarned ?? 0);
    this.state.clockMin = 480;
    this.state.open = false;
    this.state.stats = { sales: 0, spent: 0, customers: 0 };
    for (const c of this.customers) this.custGroup.remove(c.av.group);
    this.customers = [];
    this.refreshOpenSign();
    this.saveState();
    this.closeAllModals();
    this.renderHud();
    this.deps.audio.play('done');
    this.deps.toast('☀️ Gün ' + this.state.day + ' başladı! (08:00)', 2600, true);
  }

  effectivePrice(productId: string): { price: number; discountPct: number } {
    const p = SIM_PRODUCTS.find(x => x.id === productId);
    const base = this.state.prices[productId] ?? p?.market ?? 20;
    const ac = this.activeCampaign;
    if (ac && (ac.def.products === 'all' || ac.def.products.includes(productId))) {
      const disc = Math.max(1, roundHalf(base * (1 - ac.def.discountPct / 100)));
      return { price: disc, discountPct: ac.def.discountPct };
    }
    return { price: base, discountPct: 0 };
  }

  startCampaign(id: string): boolean {
    const def = SIM_CAMPAIGNS.find(c => c.id === id);
    if (!def) return false;
    if (this.activeCampaign) {
      this.deps.toast('⚠️ Zaten aktif bir kampanya var! Önce bitmesini bekle veya iptal et.', 2200);
      return false;
    }
    if (this.state.balance < def.cost) {
      this.deps.audio.play('error');
      this.deps.toast('❌ Afiş masrafı için yetersiz bakiye (' + fmtTL(def.cost) + ')', 2200);
      return false;
    }
    this.state.balance = roundHalf(this.state.balance - def.cost);
    this.state.stats.spent = roundHalf(this.state.stats.spent + def.cost);
    this.state.campaignSpent = r2((this.state.campaignSpent ?? 0) + def.cost);
    this.state.netProfit = r2((this.state.netProfit ?? 0) - def.cost);
    this.deps.onEarn?.(this.state.totalEarned);
    this.activeCampaign = { def, endsAt: Date.now() + def.durationSec * 1000 };
    this.campaignSignsGroup.visible = true;
    this.spawnT = Math.min(this.spawnT, 0.8);
    this.saveState();
    this.renderHud();
    this.deps.audio.play('done');
    this.deps.confetti(28);
    this.deps.toast(def.icon + ' Kampanya başladı: ' + def.name + '! Müşteriler akın ediyor!', 3200, true);
    if (this.pcOpen) this.renderPc();
    return true;
  }

  stopCampaign() {
    if (!this.activeCampaign) return;
    this.activeCampaign = null;
    this.campaignSignsGroup.visible = false;
    this.renderHud();
    this.deps.audio.play('click');
    this.deps.toast('📣 Kampanya sonlandırıldı.', 1800);
    if (this.pcOpen) this.renderPc();
  }

  openLeaderboard() {
    this.closeAllModals();
    this.leaderOpen = true;
    const rows = (this.deps.getLeaderboard ? this.deps.getLeaderboard() : []).sort((a, b) => (b.profit - a.profit) || (b.earned - a.earned));
    const top = rows[0];
    const medals = ['🥇', '🥈', '🥉'];
    const listHtml = rows.length === 0
      ? '<div class="sim-lead-empty">Yeni sezon başladı! İlk satışı yap, Net Kârını artır ve lider ol! 🛒</div>'
      : rows.slice(0, 25).map((r, i) => {
          const rankLbl = i < 3 ? medals[i] + ' #' + (i + 1) : '#' + (i + 1);
          const dot = r.online ? '<i class="sim-on-dot" title="Çevrimiçi"></i>' : '';
          const pf = r.profit ?? 0;
          return '<div class="sim-lead-row sim-lead-row2' + (r.isMe ? ' is-me' : '') + '">' +
            '<span class="sim-lead-rank">' + rankLbl + '</span>' +
            '<span class="sim-lead-name"><span class="sim-lead-nm">' + dot + r.name + (r.isMe ? ' <small>(Sen)</small>' : '') + '</span>' +
              '<small class="sim-lead-sub">Ciro: ' + fmtTL(r.earned ?? 0) + ' · Gün ' + (r.day ?? 1) + ' · ' + (r.sold ?? 0) + ' satış</small></span>' +
            '<b class="sim-lead-val sim-lead-profit ' + (pf < 0 ? 'neg' : 'pos') + '">' + fmtProfit(pf) + '</b>' +
          '</div>';
        }).join('');
    this.leaderEl.innerHTML =
      '<div class="sim-card sim-lead-card">' +
        '<div class="sim-head sim-os-head"><b>🏆 Pehlivan Market Kâr Liderliği</b><button id="simLeadClose">✕</button></div>' +
        '<div class="sim-lead-note">🆕 Yeni sezon · Herkes sıfırdan başlar · Sıralama: <b>Net Kâr</b> (satış − satılan ürün maliyeti − kampanya gideri)</div>' +
        (top ? '<div class="sim-lead-champ">👑 #1 Lider: <b>' + top.name + '</b> · <span>' + fmtProfit(top.profit ?? 0) + '</span></div>' : '') +
        '<div class="sim-lead-body">' + listHtml + '</div>' +
        '<div class="sim-foot"><small style="margin-right:auto;color:#475569;font-weight:700">Senin Net Kârın: ' + fmtProfit(this.state.netProfit ?? 0) + ' · Ciro: ' + fmtTL(this.state.totalEarned ?? 0) + '</small><button class="sim-primary" id="simLeadOk">Kapat</button></div>' +
      '</div>';
    this.leaderEl.classList.remove('hide');
    this.leaderEl.querySelector('#simLeadClose')!.addEventListener('click', () => this.closeAllModals());
    this.leaderEl.querySelector('#simLeadOk')!.addEventListener('click', () => this.closeAllModals());
  }

  openPc(tab: 'order' | 'campaign' | 'manage' = 'order') {
    this.closeAllModals();
    this.pcOpen = true;
    this.pcTab = tab;
    this.pcEl.classList.remove('hide');
    this.renderPc();
  }

  private cartTotals() {
    let items = 0, sub = 0;
    for (const [id, q] of Object.entries(this.cart)) {
      if (q <= 0) continue;
      const p = SIM_PRODUCTS.find(x => x.id === id);
      if (!p) continue;
      items += q;
      sub += q * p.boxQty * p.cost;
    }
    const ship = items === 0 ? 0 : sub >= 500 ? 0 : 25;
    return { items, sub, ship, total: sub + ship };
  }

  addToCart(productId: string, delta = 1) {
    this.cart[productId] = Math.max(0, (this.cart[productId] ?? 0) + delta);
    if (this.cart[productId] === 0) delete this.cart[productId];
    this.deps.audio.play('click');
    if (this.pcOpen) this.renderPc();
  }

  placeOrder(): boolean {
    const { items, total } = this.cartTotals();
    if (items === 0) { this.deps.toast('Sepet boş!', 1600); return false; }
    if (this.state.balance < total) { this.deps.audio.play('error'); this.deps.toast('❌ Yetersiz bakiye!', 2000); return false; }
    this.state.balance = roundHalf(this.state.balance - total);
    this.state.stats.spent = roundHalf(this.state.stats.spent + total);
    for (const [id, count] of Object.entries(this.cart)) {
      const p = SIM_PRODUCTS.find(x => x.id === id);
      if (!p) continue;
      for (let i = 0; i < count; i++) this.spawnSidewalkBox(p);
    }
    this.cart = {};
    this.saveState();
    this.renderHud();
    this.deps.audio.play('done');
    this.deps.toast('📦 Sipariş kapıya bırakıldı! Ön kaldırımdan kolileri al.', 3200, true);
    if (this.pcOpen) this.renderPc();
    return true;
  }

  private spawnSidewalkBox(p: SimProduct) {
    const idx = this.boxes.length;
    const col = idx % 6, row = Math.floor(idx / 6);
    const x = -10.8 + col * 0.85, z = 12.15 + row * 0.72;
    const mesh = this.makeBoxMesh('#c79a5b', p.color);
    mesh.position.set(x, 0, z);
    this.outBoxGroup.add(mesh);
    this.boxes.push({ id: this.nextBoxId++, productId: p.id, qty: p.boxQty, mesh, x, z });
  }

  private renderPc() {
    const tot = this.cartTotals();
    const stockVal = SIM_PRODUCTS.reduce((s, p) => s + (this.state.stock[p.id] ?? 0) * (this.state.prices[p.id] ?? p.market), 0);
    const campBody = this.pcTab === 'campaign' ? (
      (this.activeCampaign ? '<div class="sim-camp-active"><b>' + this.activeCampaign.def.icon + ' Aktif Kampanya: ' + this.activeCampaign.def.name + '</b><button class="sim-sec" id="simCampStop">İptal Et</button></div>' : '') +
      '<div class="sim-camp-grid">' +
      SIM_CAMPAIGNS.map(c => {
        const isAct = this.activeCampaign?.def.id === c.id;
        return '<div class="sim-camp-card' + (isAct ? ' on' : '') + '">' +
          '<div class="sim-camp-top"><span>' + c.icon + '</span><div><b>' + c.name + '</b><small>' + c.desc + '</small></div></div>' +
          '<div class="sim-camp-meta"><span>Süre: ' + (c.durationSec / 60).toFixed(1).replace('.0', '') + ' dk</span><b>Afiş: ' + fmtTL(c.cost) + '</b></div>' +
          '<button class="sim-primary" data-camp="' + c.id + '"' + (this.activeCampaign ? ' disabled' : '') + '>' + (isAct ? '✓ Aktif' : '📣 Kampanyayı Başlat') + '</button>' +
        '</div>';
      }).join('') +
      '</div>'
    ) : '';
    const body = this.pcTab === 'campaign' ? campBody : this.pcTab === 'order' ? `
      <div class="sim-prod-grid">
        ${SIM_PRODUCTS.map(p => {
          const st = this.state.stock[p.id] ?? 0;
          const inCart = this.cart[p.id] ?? 0;
          const boxPrice = p.boxQty * p.cost;
          return `<div class="sim-prod">
            <div class="sim-prod-top"><span class="sim-ico" style="background:${p.color}22;color:${p.color}">${p.icon}</span><div><b>${p.name}</b><small>${p.zone} · Stok: ${st}/${p.maxStock}</small></div></div>
            <div class="sim-prod-mid"><span>${p.boxQty}’li koli · ₺${p.cost}/ad</span><b>${fmtTL(boxPrice)}</b></div>
            <div class="sim-prod-act">
              ${inCart > 0 ? `<button data-dec="${p.id}">−</button><span>${inCart}</span><button data-inc="${p.id}">+</button>` : `<button class="sim-add" data-inc="${p.id}">+ Sepete Ekle</button>`}
            </div>
          </div>`;
        }).join('')}
      </div>
      <div class="sim-cart-bar">
        <div><b>Sepet: ${tot.items} koli</b> · <small>Kargo: ${tot.ship === 0 ? 'Ücretsiz' : fmtTL(tot.ship)}</small> · <b class="sim-tot">${fmtTL(tot.total)}</b></div>
        <button class="sim-primary" id="simOrderBtn" ${tot.items === 0 ? 'disabled' : ''}>Sipariş Ver</button>
      </div>
    ` : `
      <div class="sim-day-grid">
        <div><span>Bugünkü Satış</span><b class="pos">${fmtTL(this.state.stats.sales)}</b></div>
        <div><span>Toptan Harcama</span><b class="neg">-${fmtTL(this.state.stats.spent)}</b></div>
        <div><span>Müşteri Sayısı</span><b>${this.state.stats.customers}</b></div>
        <div><span>Raf Stok Değeri</span><b>${fmtTL(stockVal)}</b></div>
      </div>
      <div class="sim-foot">
        <button class="sim-sec" id="simPcToggleOpen">${this.state.open ? '🔴 Mağazayı Kapat' : '🟢 Mağazayı Aç'}</button>
        <button class="sim-primary" id="simPcEndDay">🌙 Günü Bitir</button>
      </div>
    `;

    this.pcEl.innerHTML = `
      <div class="sim-card sim-pc-card">
        <div class="sim-head sim-os-head">
          <div><b>🖥️ PehlivanOS</b> <small>Bakiye: ${fmtTL(this.state.balance)} · Net Kâr: ${fmtProfit(this.state.netProfit ?? 0)}</small></div>
          <div class="sim-tabs">
            <button class="${this.pcTab === 'order' ? 'on' : ''}" data-tab="order">📦 Market</button>
            <button class="${this.pcTab === 'campaign' ? 'on' : ''}" data-tab="campaign">📣 Kampanya</button>
            <button class="${this.pcTab === 'manage' ? 'on' : ''}" data-tab="manage">📊 Yönetim</button>
          </div>
          <button id="simPcClose">✕</button>
        </div>
        <div class="sim-pc-body">${body}</div>
      </div>
    `;
    this.pcEl.querySelector('#simPcClose')!.addEventListener('click', () => this.closeAllModals());
    this.pcEl.querySelectorAll('button[data-tab]').forEach(b => b.addEventListener('click', () => {
      this.pcTab = (b as HTMLElement).dataset.tab as 'order' | 'campaign' | 'manage';
      this.renderPc();
    }));
    this.pcEl.querySelectorAll('button[data-inc]').forEach(b => b.addEventListener('click', () => this.addToCart((b as HTMLElement).dataset.inc!, 1)));
    this.pcEl.querySelectorAll('button[data-dec]').forEach(b => b.addEventListener('click', () => this.addToCart((b as HTMLElement).dataset.dec!, -1)));
    this.pcEl.querySelector('#simOrderBtn')?.addEventListener('click', () => this.placeOrder());
    this.pcEl.querySelector('#simPcToggleOpen')?.addEventListener('click', () => this.toggleOpen());
    this.pcEl.querySelector('#simPcEndDay')?.addEventListener('click', () => this.openDaySummary());
    this.pcEl.querySelectorAll('button[data-camp]').forEach(b => b.addEventListener('click', () => this.startCampaign((b as HTMLElement).dataset.camp!)));
    this.pcEl.querySelector('#simCampStop')?.addEventListener('click', () => this.stopCampaign());
  }

  private pickupBox(box: DeliveryBox) {
    if (this.carried) { this.deps.toast('Önce elindeki koliyi rafa diz veya bırak [G]!', 1800); return; }
    this.carried = { productId: box.productId, qty: box.qty };
    this.outBoxGroup.remove(box.mesh);
    this.deps.world.interiorGroup.remove(box.mesh);
    this.boxes = this.boxes.filter(b => b.id !== box.id);
    const p = SIM_PRODUCTS.find(x => x.id === box.productId)!;
    (this.carryMesh.children[2] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.5 });
    this.carryMesh.visible = true;
    this.deps.audio.play('take');
    this.deps.toast('📦 ' + p.name + ' kolisini aldın! Yeşil halkalı rafa götür.', 2200);
    this.renderHud();
  }

  dropCarried() {
    if (!this.carried) return;
    const cid = this.carried.productId;
    const p = SIM_PRODUCTS.find(x => x.id === cid)!;
    const mesh = this.makeBoxMesh('#c79a5b', p.color);
    const x = this.deps.P.x, z = this.deps.P.z;
    mesh.position.set(x, 0, z);
    if (this.deps.getZone() === 'out') this.outBoxGroup.add(mesh);
    else this.deps.world.interiorGroup.add(mesh);
    this.boxes.push({ id: this.nextBoxId++, productId: p.id, qty: this.carried.qty, mesh, x, z });
    this.carried = null;
    this.carryMesh.visible = false;
    this.deps.audio.play('click');
    this.renderHud();
  }

  stockShelf(productId: string): boolean {
    if (!this.carried || this.carried.productId !== productId) return false;
    const p = SIM_PRODUCTS.find(x => x.id === productId)!;
    const cur = this.state.stock[productId] ?? 0;
    const room = p.maxStock - cur;
    if (room <= 0) { this.deps.toast('Raf dolu (' + cur + '/' + p.maxStock + ')!', 1600); return false; }
    const add = Math.min(room, this.carried.qty);
    this.state.stock[productId] = cur + add;
    this.carried.qty -= add;
    this.deps.audio.play('take');
    if (this.carried.qty <= 0) {
      this.carried = null;
      this.carryMesh.visible = false;
      this.deps.toast('✅ ' + p.name + ' rafa dizildi! Stok: ' + this.state.stock[productId], 2000);
    } else {
      this.deps.toast('✅ +' + add + ' ' + p.name + ' rafa eklendi (Kolide ' + this.carried.qty + ' kaldı)', 1800);
    }
    this.saveState();
    this.renderHud();
    return true;
  }

  openPriceModal(productId: string) {
    this.closeAllModals();
    this.priceProductId = productId;
    this.priceEl.classList.remove('hide');
    this.renderPriceModal();
  }

  setPrice(productId: string, val: number) {
    const clean = Math.max(1, roundHalf(val));
    this.state.prices[productId] = clean;
    this.saveState();
    if (this.priceProductId === productId) this.renderPriceModal();
  }

  private renderPriceModal() {
    const p = SIM_PRODUCTS.find(x => x.id === this.priceProductId);
    if (!p) return;
    const cur = this.state.prices[p.id] ?? p.market;
    const profit = cur - p.cost;
    const ratio = cur / p.market;
    const tag = ratio <= 1.15 ? '✅ Uygun Fiyat' : ratio <= 1.3 ? '⚠️ Biraz Pahalı' : '❌ Çok Pahalı (Müşteri almaz)';
    this.priceEl.innerHTML = `
      <div class="sim-card sim-price-card">
        <div class="sim-head sim-os-head"><b>🏷️ Fiyat Belirle · ${p.icon} ${p.name}</b><button id="simPrClose">✕</button></div>
        <div class="sim-pr-meta">
          <div><span>Maliyet</span><b>${fmtTL(p.cost)}</b></div>
          <div><span>Piyasa</span><b>${fmtTL(p.market)}</b></div>
          <div><span>Kâr</span><b class="${profit >= 0 ? 'pos' : 'neg'}">${profit >= 0 ? '+' : ''}${fmtTL(profit)}</b></div>
        </div>
        <div class="sim-pr-edit">
          <button data-d="-5">−5</button><button data-d="-1">−1</button>
          <input id="simPrInput" type="number" step="0.5" min="1" value="${cur}" />
          <button data-d="1">+1</button><button data-d="5">+5</button>
        </div>
        <div class="sim-pr-tag">${tag}</div>
        <div class="sim-foot"><button class="sim-primary" id="simPrSave">Kaydet</button></div>
      </div>
    `;
    this.priceEl.querySelector('#simPrClose')!.addEventListener('click', () => this.closeAllModals());
    this.priceEl.querySelectorAll('button[data-d]').forEach(b => b.addEventListener('click', () => {
      this.setPrice(p.id, (this.state.prices[p.id] ?? p.market) + Number((b as HTMLElement).dataset.d));
      this.deps.audio.play('click');
    }));
    const inp = this.priceEl.querySelector('#simPrInput') as HTMLInputElement;
    inp.addEventListener('change', () => this.setPrice(p.id, Number(inp.value) || p.market));
    this.priceEl.querySelector('#simPrSave')!.addEventListener('click', () => {
      this.setPrice(p.id, Number(inp.value) || cur);
      this.deps.audio.play('done');
      this.deps.toast('🏷️ ' + p.name + ' fiyatı: ' + fmtTL(this.state.prices[p.id]), 1800);
      this.closeAllModals();
    });
  }

  spawnCustomerNow(): SimCustomer | null {
    const stocked = SIM_PRODUCTS.filter(p => (this.state.stock[p.id] ?? 0) > 0);
    if (stocked.length === 0) return null;
    const skins = ['#f3c9a2', '#e0b088', '#c9936c', '#f5d4b3'];
    const shirts = ['#2563eb', '#e11d48', '#059669', '#d97706', '#7c3aed', '#0891b2'];
    const pants = ['#1e293b', '#334155', '#4b5563', '#3f3f46'];
    const id = this.nextCustId++;
    const isFemale = id % 2 === 1;
    const gender: 'male' | 'female' = isFemale ? 'female' : 'male';
    const variant = isFemale ? (7 + (id % 6)) : (id % 7);
    const name = isFemale ? FEMALE_NAMES[id % FEMALE_NAMES.length] : MALE_NAMES[id % MALE_NAMES.length];
    const av = new Avatar({
      shirt: shirts[id % shirts.length],
      pants: pants[id % pants.length],
      skin: skins[id % skins.length],
      noCap: true,
      variant,
      name,
      rank: 'Müşteri',
      rankColor: isFemale ? '#fbcfe8' : '#bfdbfe',
    });
    const useLeft = id % 2 === 0;
    const sx = useLeft ? -12.4 : 8.8, sz = 8.4;
    av.group.position.set(sx, 0, sz);
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.34, 0.14),
      new THREE.MeshStandardMaterial({ color: '#c4955e', roughness: 0.85 })
    );
    bag.position.set(0.32, 0.72, 0.18);
    bag.visible = false;
    av.group.add(bag);
    this.custGroup.add(av.group);

    const extra = this.activeCampaign ? this.activeCampaign.def.extraItems : 0;
    const count = Math.min(stocked.length, 1 + (id % 3) + extra);
    const targets: string[] = [];
    for (let i = 0; i < count; i++) {
      const pick = stocked[(id + i * 3) % stocked.length];
      if (!targets.includes(pick.id)) targets.push(pick.id);
    }
    const cust: SimCustomer = {
      id, name, gender, variant, av, x: sx, z: sz, state: 'browse', targets, targetIdx: 0, waitT: 0,
      basket: [], payMethod: id % 2 === 0 ? 'card' : 'cash', cashGiven: 0, bagMesh: bag, exitX: sx,
    };
    this.customers.push(cust);
    return cust;
  }

  private queueCustomers() {
    return this.customers.filter(c => c.state === 'queue' || c.state === 'toQueue');
  }

  headQueueCustomer(): SimCustomer | null {
    return this.customers.find(c => c.state === 'queue') ?? null;
  }

  private updateCustomers(dt: number) {
    if (this.state.open && this.state.clockMin < 1260) {
      this.spawnT -= dt;
      const maxC = this.activeCampaign ? this.activeCampaign.def.maxCust : 4;
      const mult = this.activeCampaign ? this.activeCampaign.def.spawnMult : 1;
      if (this.spawnT <= 0 && this.customers.length < maxC) {
        this.spawnCustomerNow();
        this.spawnT = (6.5 + Math.random() * 3.5) / mult;
      }
    }
    const qList = this.queueCustomers();
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      let tx = c.x, tz = c.z, spd = 2.4;
      if (c.state === 'browse') {
        const pid = c.targets[c.targetIdx];
        const prod = SIM_PRODUCTS.find(p => p.id === pid);
        if (!prod) { c.state = c.basket.length ? 'toQueue' : 'leave'; continue; }
        tx = prod.pos.x; tz = prod.pos.z;
        const d = Math.hypot(tx - c.x, tz - c.z);
        if (d < 0.75) {
          c.waitT += dt;
          if (c.waitT > 0.9) {
            c.waitT = 0;
            const st = this.state.stock[pid] ?? 0;
            const ep = this.effectivePrice(pid);
            const pr = ep.price;
            if (st > 0) {
              if (pr > prod.market * 1.3) {
                c.av.showEmote('😡');
                this.deps.toast('💬 Müşteri: "' + prod.name + ' çok pahalı!"', 2000);
              } else if (ep.discountPct > 0 || pr <= prod.market * 1.15 || Math.random() < 0.65) {
                const take = Math.min(st, 1 + (c.id % 2) + (ep.discountPct > 0 ? 1 : 0));
                this.state.stock[pid] = st - take;
                for (let k = 0; k < take; k++) {
                  c.basket.push({ productId: pid, name: prod.name, icon: prod.icon, price: pr, scanned: false, discountPct: ep.discountPct });
                }
                c.av.showEmote('🛒');
              }
            }
            c.targetIdx++;
            if (c.targetIdx >= c.targets.length) {
              if (c.basket.length > 0) {
                const tot = c.basket.reduce((s, it) => s + it.price, 0);
                const bills = [20, 50, 100, 200, 300, 400, 500];
                c.cashGiven = bills.find(b => b >= tot) ?? Math.ceil(tot / 50) * 50;
                c.state = 'toQueue';
              } else {
                c.state = 'leave';
              }
            }
          }
          c.av.animate(dt, 0, false);
          continue;
        }
      } else if (c.state === 'toQueue' || c.state === 'queue') {
        const qi = Math.max(0, qList.indexOf(c));
        tx = 7.6; tz = 6.55 + qi * 1.05;
        const d = Math.hypot(tx - c.x, tz - c.z);
        if (d < 0.35) {
          c.state = 'queue';
          c.av.group.rotation.y = Math.PI;
          c.av.animate(dt, 0, false);
          continue;
        }
      } else if (c.state === 'leave') {
        spd = 3.2;
        tx = c.exitX; tz = 9.0;
        if (Math.hypot(tx - c.x, tz - c.z) < 0.7) {
          this.custGroup.remove(c.av.group);
          this.customers.splice(i, 1);
          continue;
        }
      }
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const step = Math.min(d, spd * dt);
        c.x += (dx / d) * step; c.z += (dz / d) * step;
        c.av.group.position.set(c.x, 0, c.z);
        c.av.group.rotation.y = Math.atan2(dx, dz);
        c.av.animate(dt, spd, false);
      }
    }
  }

  openCheckout(cust?: SimCustomer) {
    const c = cust ?? this.headQueueCustomer();
    if (!c) { this.deps.toast('Kasada bekleyen müşteri yok.', 1600); return; }
    this.closeAllModals();
    this.checkoutCust = c;
    this.cardInput = '';
    this.cashChangeGiven = 0;
    this.cashierEl.classList.remove('hide');
    this.renderCheckout();
  }

  scanItem(idx: number) {
    if (!this.checkoutCust) return;
    const it = this.checkoutCust.basket[idx];
    if (!it || it.scanned) return;
    it.scanned = true;
    this.deps.audio.play('click');
    this.renderCheckout();
  }

  scanAll() {
    if (!this.checkoutCust) return;
    for (const it of this.checkoutCust.basket) it.scanned = true;
    this.deps.audio.play('click');
    this.renderCheckout();
  }

  submitCard(valStr?: string): boolean {
    if (!this.checkoutCust) return false;
    const c = this.checkoutCust;
    const total = roundHalf(c.basket.reduce((s, it) => s + it.price, 0));
    const entered = roundHalf(Number((valStr ?? this.cardInput).replace(',', '.')));
    if (Math.abs(entered - total) > 0.01) {
      this.deps.audio.play('error');
      this.deps.toast('❌ Tutar yanlış! POS\'a tam ' + fmtTL(total) + ' gir.', 2000);
      return false;
    }
    this.finishCheckout(c, total);
    return true;
  }

  addCashChange(amt: number) {
    this.cashChangeGiven = roundHalf(this.cashChangeGiven + amt);
    this.deps.audio.play('click');
    this.renderCheckout();
  }

  submitCash(): boolean {
    if (!this.checkoutCust) return false;
    const c = this.checkoutCust;
    const total = roundHalf(c.basket.reduce((s, it) => s + it.price, 0));
    const need = roundHalf(c.cashGiven - total);
    if (Math.abs(this.cashChangeGiven - need) > 0.01) {
      this.deps.audio.play('error');
      this.deps.toast('❌ Para üstü tam ' + fmtTL(need) + ' olmalı!', 2000);
      return false;
    }
    this.finishCheckout(c, total);
    return true;
  }

  private finishCheckout(c: SimCustomer, total: number) {
    this.state.balance = roundHalf(this.state.balance + total);
    this.state.stats.sales = roundHalf(this.state.stats.sales + total);
    this.state.totalEarned = roundHalf((this.state.totalEarned ?? 0) + total);
    let cp = 0;
    for (const it of c.basket) { const prod = SIM_PRODUCTS.find(p => p.id === it.productId); cp += it.price - (prod?.cost ?? 0); }
    this.state.netProfit = r2((this.state.netProfit ?? 0) + cp);
    this.state.itemsSold = (this.state.itemsSold ?? 0) + c.basket.length;
    this.state.stats.customers++;
    this.deps.onEarn?.(this.state.totalEarned);
    this.addStoreXp(20);
    c.bagMesh.visible = true;
    c.state = 'leave';
    c.av.showEmote('😊');
    this.saveState();
    this.closeAllModals();
    this.renderHud();
    this.deps.audio.play('done');
    this.deps.confetti(18);
    this.deps.toast('✅ Ödeme alındı: +' + fmtTL(total) + ' (+20 XP)', 2400, true);
  }

  private renderCheckout() {
    const c = this.checkoutCust;
    if (!c) return;
    const scannedTot = roundHalf(c.basket.filter(x => x.scanned).reduce((s, x) => s + x.price, 0));
    const allScanned = c.basket.every(x => x.scanned);
    const total = roundHalf(c.basket.reduce((s, x) => s + x.price, 0));
    const needChange = roundHalf(c.cashGiven - total);

    const payPanel = !allScanned
      ? `<div class="sim-pay-wait"><p>Ürünleri barkoddan okut (üzerine tıkla)</p><button class="sim-primary" id="simScanAll">⚡ Tümünü Okut</button></div>`
      : c.payMethod === 'card'
        ? `<div class="sim-pos">
            <div class="sim-pos-lbl">💳 Kredi Kartı · POS Terminali (Tutarı gir: <b>${fmtTL(total)}</b>)</div>
            <div class="sim-pos-disp">${this.cardInput || '0'}</div>
            <div class="sim-pos-grid">
              ${['1','2','3','4','5','6','7','8','9','.','0','del'].map(k => `<button data-pk="${k}">${k === 'del' ? '⌫' : k}</button>`).join('')}
            </div>
            <button class="sim-primary sim-pos-ok" id="simCardOk">✓ Onayla</button>
          </div>`
        : `<div class="sim-cash">
            <div class="sim-cash-meta">
              <div><span>Toplam</span><b>${fmtTL(total)}</b></div>
              <div><span>Alınan</span><b>${fmtTL(c.cashGiven)}</b></div>
              <div><span>Para Üstü</span><b class="pos">${fmtTL(needChange)}</b></div>
              <div><span>Verilen</span><b>${fmtTL(this.cashChangeGiven)}</b></div>
            </div>
            <div class="sim-bills">
              ${[200, 100, 50, 20, 10, 5, 1, 0.5].map(v => `<button data-bill="${v}">₺${v === 0.5 ? '0,50' : v}</button>`).join('')}
            </div>
            <div class="sim-foot">
              <button class="sim-sec" id="simCashReset">Sıfırla</button>
              <button class="sim-primary" id="simCashOk">✓ Tamamla</button>
            </div>
          </div>`;

    this.cashierEl.innerHTML = `
      <div class="sim-card sim-cashier-card">
        <div class="sim-head sim-os-head"><b>🧾 Kasa · ${c.name} (${c.payMethod === 'card' ? '💳 Kart' : '💵 Nakit'})</b><button id="simCsClose">✕</button></div>
        <div class="sim-cs-body">
          <div class="sim-basket">
            <div class="sim-bhead"><span>Sepetteki Ürünler</span><b>Okutulan: ${fmtTL(scannedTot)}</b></div>
            <div class="sim-blist">
              ${c.basket.map((it, idx) => `<button class="sim-bitem ${it.scanned ? 'done' : ''}" data-sc="${idx}"><span>${it.icon} ${it.name}${it.discountPct ? ' <em class="sim-disc">🔥 -%' + it.discountPct + '</em>' : ''}</span><b>${fmtTL(it.price)} ${it.scanned ? '✓' : '· Okut'}</b></button>`).join('')}
            </div>
          </div>
          <div class="sim-paybox">${payPanel}</div>
        </div>
      </div>
    `;
    this.cashierEl.querySelector('#simCsClose')!.addEventListener('click', () => this.closeAllModals());
    this.cashierEl.querySelectorAll('button[data-sc]').forEach(b => b.addEventListener('click', () => this.scanItem(Number((b as HTMLElement).dataset.sc))));
    this.cashierEl.querySelector('#simScanAll')?.addEventListener('click', () => this.scanAll());
    this.cashierEl.querySelectorAll('button[data-pk]').forEach(b => b.addEventListener('click', () => {
      const k = (b as HTMLElement).dataset.pk!;
      if (k === 'del') this.cardInput = this.cardInput.slice(0, -1);
      else if (this.cardInput.length < 8) this.cardInput += k;
      this.deps.audio.play('click');
      this.renderCheckout();
    }));
    this.cashierEl.querySelector('#simCardOk')?.addEventListener('click', () => this.submitCard());
    this.cashierEl.querySelectorAll('button[data-bill]').forEach(b => b.addEventListener('click', () => this.addCashChange(Number((b as HTMLElement).dataset.bill))));
    this.cashierEl.querySelector('#simCashReset')?.addEventListener('click', () => { this.cashChangeGiven = 0; this.renderCheckout(); });
    this.cashierEl.querySelector('#simCashOk')?.addEventListener('click', () => this.submitCash());
  }

  private nearestBox(r = 1.8): DeliveryBox | null {
    const z = this.deps.getZone();
    if (z !== 'out' && z !== 'in') return null;
    let best: DeliveryBox | null = null, bd = r;
    for (const b of this.boxes) {
      const d = Math.hypot(this.deps.P.x - b.x, this.deps.P.z - b.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  private nearestShelf(r = 2.0): SimProduct | null {
    if (this.deps.getZone() !== 'in') return null;
    let best: SimProduct | null = null, bd = r;
    for (const p of SIM_PRODUCTS) {
      const d = Math.hypot(this.deps.P.x - p.pos.x, this.deps.P.z - p.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  getPrompt(): { html: string; act: string } | null {
    if (this.modalOpen) return null;
    const z = this.deps.getZone();
    const px = this.deps.P.x, pz = this.deps.P.z;

    if (!this.carried) {
      const bx = this.nearestBox();
      if (bx) {
        const p = SIM_PRODUCTS.find(x => x.id === bx.productId)!;
        return { html: '<kbd>E</kbd>📦 Koliyi al: ' + p.icon + ' ' + p.name + ' (' + bx.qty + ')', act: '📦' };
      }
    }
    if (z !== 'in') return null;

    if (Math.hypot(px - PC_POS.x, pz - PC_POS.z) < 1.9) {
      return { html: '<kbd>E</kbd>🖥️ PehlivanOS (Sipariş & Yönetim)', act: '🖥️' };
    }
    if (Math.hypot(px - SIGN_POS.x, pz - SIGN_POS.z) < 1.8) {
      return { html: '<kbd>E</kbd>' + (this.state.open ? '🔴 Mağazayı Kapat' : '🟢 Mağazayı Aç'), act: this.state.open ? '🔴' : '🟢' };
    }
    if (Math.hypot(px - REGISTER_POS.x, pz - REGISTER_POS.z) < 2.1 && this.headQueueCustomer()) {
      return { html: '<kbd>E</kbd>🧾 Kasaya geç (Müşteri bekliyor)', act: '🧾' };
    }
    const sh = this.nearestShelf();
    if (sh) {
      if (this.carried && this.carried.productId === sh.id) {
        return { html: '<kbd>E</kbd>📥 Rafa diz: ' + sh.icon + ' ' + sh.name, act: '📥' };
      }
      if (!this.carried) {
        return { html: '<kbd>E</kbd>🏷️ Fiyat belirle: ' + sh.icon + ' ' + sh.name + ' (' + fmtTL(this.state.prices[sh.id] ?? sh.market) + ' · Stok ' + (this.state.stock[sh.id] ?? 0) + ')', act: '🏷️' };
      }
    }
    return null;
  }

  interact(): boolean {
    if (this.modalOpen) return true;
    const z = this.deps.getZone();
    const px = this.deps.P.x, pz = this.deps.P.z;

    if (!this.carried) {
      const bx = this.nearestBox();
      if (bx) { this.pickupBox(bx); return true; }
    }
    if (z !== 'in') return false;

    if (Math.hypot(px - PC_POS.x, pz - PC_POS.z) < 1.9) { this.openPc('order'); return true; }
    if (Math.hypot(px - SIGN_POS.x, pz - SIGN_POS.z) < 1.8) { this.toggleOpen(); return true; }
    if (Math.hypot(px - REGISTER_POS.x, pz - REGISTER_POS.z) < 2.1 && this.headQueueCustomer()) { this.openCheckout(); return true; }
    const sh = this.nearestShelf();
    if (sh) {
      if (this.carried && this.carried.productId === sh.id) { this.stockShelf(sh.id); return true; }
      if (!this.carried) { this.openPriceModal(sh.id); return true; }
    }
    return false;
  }

  update(dt: number, time: number) {
    if (this.state.open && this.state.clockMin < 1260) {
      this.clockAcc += dt;
      if (this.clockAcc >= 0.75) {
        this.clockAcc -= 0.75;
        this.state.clockMin = Math.min(1260, this.state.clockMin + 1);
        if (this.state.clockMin === 1260) {
          this.state.open = false;
          this.refreshOpenSign();
          if (this.checkoutCust) { this.checkoutCust = null; this.cashierEl.classList.add('hide'); }
          for (const c of this.customers) c.state = 'leave';
          this.deps.toast('🌙 Saat 21:00 — Mağaza kapandı! Günü Bitir ile raporu gör.', 3400, true);
        }
        this.renderHud();
      }
    }
    for (const [id, mesh] of this.ringMeshes) {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      if (this.carried && this.carried.productId === id) {
        mat.color.set('#22c55e');
        mat.opacity = 0.55 + Math.sin(time * 6) * 0.3;
      } else {
        mat.color.set('#ffcf1f');
        mat.opacity = 0.3;
      }
    }
    if (this.activeCampaign) {
      this.campHudTick += dt;
      if (Date.now() >= this.activeCampaign.endsAt) {
        const nm = this.activeCampaign.def.name;
        this.activeCampaign = null;
        this.campaignSignsGroup.visible = false;
        this.renderHud();
        this.deps.toast('📣 Kampanya sona erdi: ' + nm, 2600);
        if (this.pcOpen) this.renderPc();
      } else if (this.campHudTick >= 1) {
        this.campHudTick = 0;
        this.renderHud();
      }
    }
    this.updateCustomers(dt);
  }

  get debug() {
    return {
      state: this.state,
      boxesCount: this.boxes.length,
      carried: this.carried,
      customersCount: this.customers.length,
      get queueCount() { return 0; },
      getCustomers: () => this.customers.map(c => ({ id: c.id, name: c.name, gender: c.gender, variant: c.variant, state: c.state })),
      openPc: (t?: 'order' | 'manage') => this.openPc(t),
      addToCart: (id: string, d?: number) => this.addToCart(id, d),
      placeOrder: () => this.placeOrder(),
      pickupFirstBox: () => { if (this.boxes[0]) this.pickupBox(this.boxes[0]); },
      stockShelf: (id: string) => this.stockShelf(id),
      openPriceModal: (id: string) => this.openPriceModal(id),
      setPrice: (id: string, v: number) => this.setPrice(id, v),
      toggleOpen: () => this.toggleOpen(),
      spawnCustomerAtQueue: (payMethod: 'card' | 'cash') => {
        const c = this.spawnCustomerNow();
        if (!c) return null;
        const p = SIM_PRODUCTS[0];
        c.basket = [
          { productId: p.id, name: p.name, icon: p.icon, price: this.effectivePrice(p.id).price, scanned: false, discountPct: this.effectivePrice(p.id).discountPct },
          { productId: 'sut', name: 'Süt 1L', icon: '🥛', price: this.effectivePrice('sut').price, scanned: false, discountPct: this.effectivePrice('sut').discountPct },
        ];
        c.payMethod = payMethod;
        const tot = roundHalf(c.basket.reduce((s, x) => s + x.price, 0));
        c.cashGiven = Math.ceil(tot / 50) * 50;
        c.x = 7.6; c.z = 6.55; c.state = 'queue';
        c.av.group.position.set(c.x, 0, c.z);
        c.av.group.rotation.y = Math.PI;
        return { id: c.id, total: tot, cashGiven: c.cashGiven, payMethod };
      },
      openCheckout: () => this.openCheckout(),
      scanAll: () => this.scanAll(),
      submitCard: (v: string) => this.submitCard(v),
      addCashChange: (a: number) => this.addCashChange(a),
      submitCash: () => this.submitCash(),
      openDaySummary: () => this.openDaySummary(),
      startNextDay: () => this.startNextDay(),
      closeAllModals: () => this.closeAllModals(),
      startCampaign: (id: string) => this.startCampaign(id),
      stopCampaign: () => this.stopCampaign(),
      getActiveCampaign: () => this.activeCampaign ? { id: this.activeCampaign.def.id, name: this.activeCampaign.def.name, signsVis: this.campaignSignsGroup.visible } : null,
      openLeaderboard: () => this.openLeaderboard(),
      getLeaderboard: () => this.deps.getLeaderboard ? this.deps.getLeaderboard() : [],
    };
  }
}
