// Kedi kazası: veterinere götürmeden markete dönülemez (nazik, kansız)
import * as THREE from 'three';
import type { Cat } from './life';

export const VET = { x: 198.1 - .93 * 3.2, z: 341.9 - .38 * 3.2 };
export const VET_COST = 80;
export const VET_TIME = 25;

export interface CatDeps {
  life: { hurtCat(c: Cat): void; healCat(c: Cat): void; placeCat(c: Cat, x: number, z: number): void; catsNear(x: number, z: number, r: number): Cat[]; say(w: { x: number; z: number }, t: string, d?: number): void };
  scene: THREE.Scene;
  P: THREE.Vector3;
  heroYaw: () => number;
  driving: () => { x: number; z: number; h: number; v: number } | null;
  zone: () => string;
  me: () => { taskCounts: Record<string, number>; log: { id: string; p: number; at: number }[]; completed: string[] } | null;
  money: () => number;
  setMoney: (v: number) => void;
  addXp: (d: number, why: string, id?: string) => void;
  toast: (m: string, ms?: number, big?: boolean) => void;
  sfx: (k: string) => void;
  confetti: (n?: number) => void;
  missionAccident: () => void;
  persist: () => void;
  refresh: () => void;
  routeReset: () => void;
}

type Phase = 'hurt' | 'carry' | 'treat' | 'choice' | 'return';

export class CatQuest {
  phase: Phase | null = null;
  cat: Cat | null = null;
  home = { x: 0, z: 0 };
  treatT = 0; private lastT = 0;
  popup = false;
  private carryMesh: THREE.Group;
  private debt = 0;
  constructor(private d: CatDeps) {
    this.carryMesh = new THREE.Group();
    const mm = new THREE.MeshStandardMaterial({ color: '#d0883a' });
    const body = new THREE.Mesh(new THREE.BoxGeometry(.22, .2, .42), mm); body.position.y = 0; this.carryMesh.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(.18, .16, .16), mm); head.position.set(0, .1, .24); this.carryMesh.add(head);
    this.carryMesh.visible = false; d.scene.add(this.carryMesh);
  }
  get pending() { return this.phase !== null; }
  get blocking() { return this.phase === 'hurt' || this.phase === 'carry' || this.phase === 'treat' || this.phase === 'choice'; }
  private el(id: string) { return document.getElementById(id)!; }
  private show(html: string) { this.el('catBody').innerHTML = html; this.el('catpop').classList.remove('hide'); this.popup = true; }
  hide() { this.el('catpop').classList.add('hide'); this.popup = false; }

  /** araç kedilere değdiyse */
  checkHit(v: { x: number; z: number; h: number; v: number; len: number; circles: number[]; r: number; circlePos(i: number): { x: number; z: number } }) {
    if (this.pending || Math.abs(v.v) < 1.2) return;
    for (const c of this.d.life.catsNear(v.x, v.z, v.len / 2 + 2)) {
      for (let i = 0; i < v.circles.length; i++) { const q = v.circlePos(i); if (Math.hypot(c.x - q.x, c.z - q.z) < v.r + .6) { this.hit(c); return; } }
    }
  }
  hit(c: Cat) {
    if (this.pending) return;
    this.cat = c; this.phase = 'hurt'; this.home = { x: c.hx, z: c.hz };
    this.d.life.hurtCat(c); this.d.missionAccident(); this.d.sfx('crash');
    this.d.addXp(-15, 'Kedi', 'cat');
    this.d.routeReset();
    this.show('<div class="vet">🐱</div><h2>Kediye çarptın!</h2><p>Kedicik "Miyav!" dedi ve patisi acıdı. Hemen veterinere götürmelisin.</p><p>🩹 Kedinin yanına git ve <b>E</b> ile kucağına al. Tedavi bitene kadar markete giremezsin.</p><button id="catOk">Tamam, yardım edeyim</button>');
    this.el('catOk').onclick = () => this.hide();
    this.d.refresh(); this.d.persist();
  }
  nearCat() { const c = this.cat; return this.phase === 'hurt' && c && !this.d.driving() && Math.hypot(this.d.P.x - c.x, this.d.P.z - c.z) < 2.4; }
  nearVet(r = 5) { return Math.hypot(this.d.P.x - VET.x, this.d.P.z - VET.z) < r; }
  pickUp() {
    if (this.phase !== 'hurt' || !this.cat) return;
    this.phase = 'carry'; this.cat.carry = true; this.d.sfx('step'); this.d.routeReset();
    this.d.toast('🐱 Kediyi kucağına aldın. Şimdi Veteriner Kliniği\'ne götür!', 3800, true); this.d.refresh();
  }
  /** E ile etkileşim: true => işlendi */
  interact(): boolean {
    if (this.popup) return true;
    if (this.nearCat()) { this.pickUp(); return true; }
    if (this.phase === 'carry' && this.nearVet(6) && (!this.d.driving() || Math.abs(this.d.driving()!.v) < 3)) { this.startTreat(); return true; }
    if (this.phase === 'return' && !this.d.driving() && Math.hypot(this.d.P.x - this.home.x, this.d.P.z - this.home.z) < 3.5) { this.dropHome(); return true; }
    return false;
  }
  prompt(): string | null {
    if (this.nearCat()) return '<kbd>E</kbd>🐱 Yaralı kediyi kucağına al';
    if (this.phase === 'carry' && this.nearVet(6)) return '<kbd>E</kbd>🏥 Veteriner Elif Hanım\'a kediyi teslim et';
    if (this.phase === 'return' && !this.d.driving() && Math.hypot(this.d.P.x - this.home.x, this.d.P.z - this.home.z) < 3.5) return '<kbd>E</kbd>🐱 Kediyi sokağına bırak';
    return null;
  }
  startTreat() {
    if (this.phase !== 'carry' || !this.cat) return;
    this.phase = 'treat'; this.treatT = 0; this.cat.carry = true;
    const m = this.d.money(); this.debt = 0;
    let costTxt: string;
    if (m >= VET_COST) { this.d.setMoney(m - VET_COST); costTxt = 'Tedavi ücreti: <b>' + VET_COST + '₺</b>'; }
    else { this.debt = VET_COST - Math.max(0, m); this.d.setMoney(0); this.d.addXp(-25, 'Veteriner borcu'); costTxt = 'Paran yetmedi (' + Math.max(0, m) + '₺). Kalan <b>' + this.debt + '₺</b> borç yazıldı, sonra ödersin. (-25 XP)'; }
    this.d.sfx('paper');
    this.show('<div class="vet">👩‍⚕️</div><h2>Veteriner Elif Hanım</h2><p>"Merhaba! Kediciği hemen tedavi edelim, merak etme iyileşecek." 🩺</p><p>' + costTxt + '</p><p id="catTreatTxt">Tedavi ediliyor…</p><div class="bar"><i id="catBar"></i></div>');
    this.d.refresh();
  }
  private finishTreat() {
    this.d.sfx('done'); this.d.confetti(40);
    this.show('<div class="vet">😻</div><h2>Kedi iyileşti!</h2><p>Elif Hanım: "Geçmiş olsun! Artık çok iyi. İstersen onu sokağına, evine geri götürebilirsin." 💖</p><button id="catHome">🏠 Sokağına götür (+20 XP, +15₺)</button><button id="catStay" class="sec2">Veterinerde kalsın</button>');
    this.el('catHome').onclick = () => { this.hide(); this.phase = 'return'; if (this.cat) { this.cat.carry = true; } this.d.routeReset(); this.d.toast('🐱 Kediyi sokağına götür (isteğe bağlı)', 3500); this.d.refresh(); };
    this.el('catStay').onclick = () => { this.hide(); if (this.cat) { this.cat.carry = false; this.d.life.healCat(this.cat); this.d.life.placeCat(this.cat, VET.x + 1.5, VET.z + 1); this.cat.hx = VET.x + 1.5; this.cat.hz = VET.z + 1; } this.end(); this.d.toast('😻 Kedi veterinere emanet edildi. Artık markete dönebilirsin!', 3800, true); };
    this.d.persist();
  }
  private dropHome() {
    if (!this.cat) return; this.cat.carry = false; this.d.life.healCat(this.cat); this.d.life.placeCat(this.cat, this.home.x, this.home.z);
    this.d.addXp(20, 'Kedi', 'cathome'); this.d.setMoney(this.d.money() + 15); this.d.confetti(30);
    this.end(); this.d.toast('😻 Kedi sokağına kavuştu! +20 XP, +15₺', 3800, true);
  }
  private end() { this.phase = null; this.cat = null; this.carryMesh.visible = false; this.d.routeReset(); this.d.refresh(); this.d.persist(); }
  blockMsg() { this.d.toast('🐱 Önce kediyi veterinere götür!', 2800, true); this.d.sfx('error'); }
  target(): { x: number; z: number; label: string } | null {
    if (this.phase === 'hurt' && this.cat) return { x: this.cat.x, z: this.cat.z, label: '🐱 Yaralı kediyi al (E)' };
    if (this.phase === 'carry') return { x: VET.x, z: VET.z, label: '🏥 Kediyi Veteriner Kliniği\'ne götür' };
    if (this.phase === 'return') return { x: this.home.x, z: this.home.z, label: '🏠 İyileşen kediyi sokağına bırak (isteğe bağlı)' };
    return null;
  }
  title() { return this.phase === 'return' ? 'KEDİ İYİLEŞTİ' : 'KEDİ KAZASI'; }
  update(dt: number) {
    const now = performance.now(); const rdt = this.lastT ? Math.min(1, (now - this.lastT) / 1000) : dt; this.lastT = now;
    if (this.phase === 'treat') {
      this.treatT += rdt; const b = document.getElementById('catBar'); if (b) b.style.width = Math.min(100, this.treatT / VET_TIME * 100) + '%';
      if (this.treatT >= VET_TIME) { this.phase = 'choice'; this.finishTreat(); }
    }
    // kucakta taşınan kedi
    const carried = this.cat && this.cat.carry && (this.phase === 'carry' || this.phase === 'return' || this.phase === 'treat');
    const v = this.d.driving();
    if (carried && this.phase !== 'treat' && !v) { const y = this.d.heroYaw(); this.carryMesh.visible = true; this.carryMesh.position.set(this.d.P.x + Math.sin(y) * .42, 1.0, this.d.P.z + Math.cos(y) * .42); this.carryMesh.rotation.y = y; }
    else if (carried && v && this.phase !== 'treat') { this.carryMesh.visible = true; this.carryMesh.position.set(v.x + Math.cos(v.h) * .5, 1.35, v.z - Math.sin(v.h) * .5); this.carryMesh.rotation.y = v.h; }
    else this.carryMesh.visible = false;
  }
  /** borç varsa para kazanınca otomatik ödenir */
  settleDebt() { if (this.debt > 0) { const m = this.d.money(); if (m > 0) { const pay = Math.min(m, this.debt); this.debt -= pay; this.d.setMoney(m - pay); if (this.debt === 0) this.d.toast('💳 Veteriner borcu ödendi', 2200); } } }
}
