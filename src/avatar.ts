import * as THREE from 'three';
import { mat } from './world';
import { onChars, makeChar, hashStr, CHAR_RATIO, type CharInstance } from './chars';

function plateTexture(name: string, rank: string, rankColor: string, you: boolean) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  g.font = '800 40px system-ui,sans-serif';
  const nw = g.measureText(name).width; g.font = '800 26px system-ui,sans-serif'; const rw = g.measureText(rank).width;
  const w = Math.ceil(Math.max(nw, rw + 40)) + 48, h = 104; c.width = w; c.height = h;
  g.fillStyle = you ? 'rgba(200,32,47,.92)' : 'rgba(20,23,28,.82)'; g.beginPath(); g.roundRect(0, 0, w, 60, 18); g.fill();
  g.fillStyle = '#fff'; g.font = '800 40px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, 32);
  g.fillStyle = rankColor; g.beginPath(); g.roundRect(w / 2 - rw / 2 - 16, 66, rw + 32, 34, 17); g.fill();
  g.fillStyle = '#111'; g.font = '800 26px system-ui,sans-serif'; g.fillText(rank, w / 2, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { t, aspect: w / h };
}
function emojiTexture(e: string) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(64, 60, 54, 0, 7); g.fill(); g.beginPath(); g.moveTo(50, 108); g.lineTo(64, 126); g.lineTo(78, 108); g.fill();
  g.font = '64px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const geo = {
  body: new THREE.CapsuleGeometry(.26, .5, 6, 14), head: new THREE.SphereGeometry(.21, 20, 16), leg: new THREE.CapsuleGeometry(.085, .42, 4, 8),
  arm: new THREE.CapsuleGeometry(.065, .4, 4, 8), cap: new THREE.CylinderGeometry(.215, .22, .12, 18), brim: new THREE.BoxGeometry(.3, .03, .18),
  apron: new THREE.BoxGeometry(.36, .5, .05), eye: new THREE.SphereGeometry(.028, 8, 6), shadow: new THREE.CircleGeometry(.38, 20), basket: new THREE.BoxGeometry(.32, .18, .22), hand: new THREE.SphereGeometry(.075, 8, 6), shoe: new THREE.BoxGeometry(.15, .09, .26), cane: new THREE.CylinderGeometry(.022, .022, 1.0, 6), bag: new THREE.BoxGeometry(.26, .3, .12),
};

export interface AvatarOpts { shirt: string; cap?: string; apron?: boolean; skin?: string; name?: string; rank?: string; rankColor?: string; you?: boolean; basket?: boolean;
  /** başörtüsü rengi (şapka yerine) */ scarf?: string; noCap?: boolean; cane?: boolean; bag?: string; apronColor?: string; pants?: string; hair?: string; variant?: number; kid?: boolean }
export class Avatar {
  group = new THREE.Group();
  private root = new THREE.Group();
  private legL: THREE.Group; private legR: THREE.Group; private armL: THREE.Group; private armR: THREE.Group;
  private plate: THREE.Sprite | null = null; private emote: THREE.Sprite | null = null; private emoteT = 0;
  private phase = Math.random() * 6;
  private ch: CharInstance | null = null; private cur = ''; private at = Math.random() * 2; private o: AvatarOpts;
  /** aksesuarlar (sepet, baston, çanta): model gelince kol kemiğine taşınır */
  private extras: { m: THREE.Object3D; side: 'arm-left' | 'arm-right' }[] = [];
  private plateKey = '';
  /** el sallama (görev NPC'leri oyuncu yaklaşınca) */
  waving = false;
  constructor(o: AvatarOpts) {
    this.o = o;
    const skin = mat(o.skin ?? '#e9b48f'), shirt = mat(o.shirt), pants = mat(o.pants ?? '#2b2f36');
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.root) => { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me; };
    const limb = (x: number, y: number) => { const g = new THREE.Group(); g.position.set(x, y, 0); this.root.add(g); return g; };
    this.legL = limb(-.11, .62); this.legR = limb(.11, .62); mk(geo.leg, pants, 0, -.3, 0, this.legL); mk(geo.leg, pants, 0, -.3, 0, this.legR);
    mk(geo.body, shirt, 0, 1.0, 0);
    if (o.apron !== false) mk(geo.apron, mat(o.apronColor ?? '#c8202f'), 0, .92, .22);
    this.armL = limb(-.34, 1.28); this.armR = limb(.34, 1.28); mk(geo.arm, shirt, 0, -.26, 0, this.armL); mk(geo.arm, shirt, 0, -.26, 0, this.armR);
    // eller ve ayakkabılar (yedek prosedürel karakter)
    for (const a of [this.armL, this.armR]) mk(geo.hand, skin, 0, -.53, 0, a);
    for (const l of [this.legL, this.legR]) mk(geo.shoe, mat('#2a211c'), 0, -.57, .045, l);
    mk(geo.head, skin, 0, 1.58, 0);
    mk(geo.eye, mat('#1b1b1b'), -.075, 1.6, .19); mk(geo.eye, mat('#1b1b1b'), .075, 1.6, .19);
    if (o.scarf) { const sc = mat(o.scarf); const h = mk(geo.head, sc, 0, 1.6, -.025); h.scale.set(1.14, 1.12, 1.1); const d = mk(geo.apron, sc, 0, 1.36, -.12); d.scale.set(1.1, .7, 1); }
    else if (o.hair) { const h = mk(geo.head, mat(o.hair), 0, 1.63, -.03); h.scale.set(1.04, .9, 1.02); }
    else if (!o.noCap) { mk(geo.cap, mat(o.cap ?? o.shirt), 0, 1.74, 0); mk(geo.brim, mat(o.cap ?? o.shirt), 0, 1.71, .2); }
    if (o.cane) { const c = mk(geo.cane, mat('#6b4a2e'), 0, -.62, .1, this.armL); c.rotation.x = .1; this.extras.push({ m: c, side: 'arm-left' }); }
    if (o.bag) this.extras.push({ m: mk(geo.bag, mat(o.bag), 0, -.5, 0, this.armL), side: 'arm-left' });
    if (o.basket) this.extras.push({ m: mk(geo.basket, mat('#c8202f'), 0, -.48, .1, this.armR), side: 'arm-right' });
    const sh = new THREE.Mesh(geo.shadow, new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .22, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = .03; this.group.add(sh);
    this.group.add(this.root);
    if (o.name) this.setPlate(o.name, o.rank ?? '', o.rankColor ?? '#9aa5b1', !!o.you);
    onChars(() => this.useModel());
  }
  /** GLB karakter modeli geldiyse prosedürel gövdeyi gizle, modeli ekle (yüklenemezse prosedürel kalır; ona da el/ayak eklenir) */
  private useModel() {
    if (this.ch) return;
    const o = this.o; const v = o.variant ?? (o.apron !== false && !o.name ? 13 : hashStr(o.name ?? String(Math.random())) % 13);
    const ch = makeChar(v, o.apron !== false); if (!ch) return;
    this.ch = ch;
    if (o.kid) ch.root.scale.multiplyScalar(.66);
    this.root.visible = false;
    this.group.add(ch.root);
    for (const c of this.root.children) c.visible = false;
    // aksesuarları kol kemiğine bağla (model birimi: 1/CHAR_SCALE)
    for (const e of this.extras) { const bone = ch.bones[e.side]; if (!bone) continue; bone.add(e.m); e.m.position.set(0, -.2, .03); e.m.scale.setScalar(CHAR_RATIO / 2.66);  // aksesuar boyu karakterle birlikte küçülür
      e.m.visible = true; }
    if (this.plate) this.plate.position.y = (o.kid ? 1.75 : 2.25) * CHAR_RATIO;
    this.play('idle');
  }
  private play(n: string) {
    const ch = this.ch; if (!ch || this.cur === n) return; const a = ch.actions[n]; if (!a) return;
    const prev = ch.actions[this.cur]; a.reset().play(); if (prev) { a.crossFadeFrom(prev, .18, false); }
    this.cur = n;
  }
  setPlate(name: string, rank: string, color: string, you = false) {
    const key = name + rank + color + you; if (key === this.plateKey) return; this.plateKey = key;
    if (this.plate) { this.group.remove(this.plate); this.plate.material.map?.dispose(); this.plate.material.dispose(); }
    const { t, aspect } = plateTexture(name, rank, color, you);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    s.scale.set(.62 * aspect, .62, 1); s.position.y = this.ch ? 2.25 * CHAR_RATIO : 2.35; s.renderOrder = 20; this.plate = s; this.group.add(s);
  }
  set plateVisible(v: boolean) { if (this.plate) this.plate.visible = v; }
  /** isim etiketi / emoji balonları (duvardan görünmesin diye bölgeye göre gizlenir) */
  set tagsVisible(v: boolean) { for (const c of this.group.children) if (c instanceof THREE.Sprite) c.visible = v; }
  set bodyVisible(v: boolean) { this.root.visible = v && !this.ch; if (this.ch) this.ch.root.visible = v; }
  showEmote(e: string) {
    if (this.emote) { this.group.remove(this.emote); this.emote.material.map?.dispose(); this.emote.material.dispose(); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(e), depthTest: false, transparent: true }));
    s.scale.set(.7, .7, 1); s.position.y = this.ch ? 3.0 * CHAR_RATIO : 3.0; s.renderOrder = 21; this.emote = s; this.emoteT = 4; this.group.add(s);
  }
  animate(dt: number, speed: number, working: boolean) {
    if (this.ch) { this.animateModel(dt, speed, working); return; }
    const k = Math.min(1, dt * 10);
    if (working) {
      this.phase += dt * 12; const s = Math.sin(this.phase);
      this.armL.rotation.x += (-1.2 + s * .35 - this.armL.rotation.x) * k; this.armR.rotation.x += (-1.2 - s * .35 - this.armR.rotation.x) * k;
      this.legL.rotation.x *= .8; this.legR.rotation.x *= .8; this.root.position.y = Math.abs(s) * .02;
    } else if (speed > .2) {
      this.phase += dt * (4 + speed * 1.6); const s = Math.sin(this.phase), a = Math.min(1, speed / 4) * .75;
      this.legL.rotation.x = s * a; this.legR.rotation.x = -s * a; this.armL.rotation.x = -s * a * .9; this.armR.rotation.x = s * a * .9;
      this.root.position.y = Math.abs(Math.cos(this.phase)) * .05 * Math.min(1, speed / 4);
    } else {
      this.legL.rotation.x *= .8; this.legR.rotation.x *= .8; this.armL.rotation.x *= .8; this.armR.rotation.x *= .8;
      this.phase += dt * 2; this.root.position.y = Math.sin(this.phase) * .008;
    }
    this.armR.rotation.z += ((this.waving ? 2.5 + Math.sin(this.phase * 5) * .4 : 0) - this.armR.rotation.z) * k;
    if (this.emote) {
      this.emoteT -= dt; this.emote.position.y = (this.ch ? 3.0 * CHAR_RATIO : 3.0) + Math.sin(this.emoteT * 4) * .05;
      this.emote.material.opacity = Math.min(1, this.emoteT);
      if (this.emoteT <= 0) { this.group.remove(this.emote); this.emote.material.map?.dispose(); this.emote.material.dispose(); this.emote = null; }
    }
  }
  private animateModel(dt: number, speed: number, working: boolean) {
    const ch = this.ch!; this.at += dt;
    this.play(working ? 'idle' : speed > 5.2 ? 'sprint' : speed > .2 ? 'walk' : 'idle');
    const a = ch.actions[this.cur]; if (a) a.timeScale = this.cur === 'walk' ? Math.max(.6, Math.min(1.8, speed / 2.2)) : this.cur === 'sprint' ? 1.2 : 1;
    ch.mixer.update(dt);
    // çalışma: kollar öne (raf dizme vb.)
    if (working) { const s = Math.sin(this.at * 12); for (const [bn, k] of [['arm-left', 1], ['arm-right', -1]] as const) { const b = ch.bones[bn]; if (b) b.rotation.x = -1.1 + s * .3 * k; } }
    // el sallama
    const ar = ch.bones['arm-right']; if (ar && this.waving && !working) { ar.rotation.z = -2.4 + Math.sin(this.at * 12) * .35; ar.rotation.x = 0; }
    if (this.emote) {
      this.emoteT -= dt; this.emote.position.y = (this.ch ? 3.0 * CHAR_RATIO : 3.0) + Math.sin(this.emoteT * 4) * .05;
      this.emote.material.opacity = Math.min(1, this.emoteT);
      if (this.emoteT <= 0) { this.group.remove(this.emote); this.emote.material.map?.dispose(); this.emote.material.dispose(); this.emote = null; }
    }
  }
  dispose() { this.group.parent?.remove(this.group); }
}

// Ortam NPC'leri: yayalar ve müşteriler sabit rotalarda dolaşır
export class Npc {
  av: Avatar; private i = 0; private wait = 0; private fallT = 0; private hopT = 0;
  /** komik düşüş: yere yatar, kalkar (kan yok) */
  fall() { if (this.fallT > 0) return; this.fallT = 2.6; this.hopT = 0; this.av.showEmote('😵'); }
  get down() { return this.fallT > 0; } private hx = 0; private hz = 0;
  /** araç yaklaşınca kenara zıpla */
  hop(fx: number, fz: number) { if (this.hopT > 0) return; const g = this.av.group.position; let dx = g.x - fx, dz = g.z - fz; const l = Math.hypot(dx, dz) || 1; this.hx = dx / l; this.hz = dz / l; this.hopT = .55; this.av.showEmote('😱'); }
  constructor(public path: [number, number][], opts: AvatarOpts, public speed = 1.4, scene: THREE.Scene) {
    this.av = new Avatar(opts); this.i = Math.floor(Math.random() * path.length);
    const p = path[this.i]; this.av.group.position.set(p[0], 0, p[1]); scene.add(this.av.group);
  }
  update(dt: number) {
    const g = this.av.group;
    if (this.fallT > 0) { this.fallT -= dt; const t = this.fallT; g.rotation.x = t > 2.2 ? -1.5 * (2.6 - t) / .4 : t > .5 ? -1.5 : -1.5 * t / .5; g.position.y = .2 * Math.min(1, g.rotation.x / -1.5); if (this.fallT <= 0) { g.rotation.x = 0; g.position.y = 0; this.av.showEmote('😅'); } this.av.animate(dt, 0, false); return; }
    if (this.hopT > 0) { this.hopT -= dt; g.position.x += this.hx * 6 * dt; g.position.z += this.hz * 6 * dt; g.position.y = Math.sin(Math.max(0, this.hopT) / .55 * Math.PI) * .7; this.av.animate(dt, 5, false); if (this.hopT <= 0) g.position.y = 0; return; }
    if (this.wait > 0) { this.wait -= dt; this.av.animate(dt, 0, false); return; }
    const t = this.path[(this.i + 1) % this.path.length], dx = t[0] - g.position.x, dz = t[1] - g.position.z, d = Math.hypot(dx, dz);
    if (d < .2) { this.i = (this.i + 1) % this.path.length; if (Math.random() < .35) this.wait = 1 + Math.random() * 3; return; }
    const st = Math.min(d, this.speed * dt); g.position.x += dx / d * st; g.position.z += dz / d * st;
    let r = Math.atan2(dx, dz) - g.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); g.rotation.y += r * Math.min(1, dt * 6);
    this.av.animate(dt, this.speed, false);
  }
}
