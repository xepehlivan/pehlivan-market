import * as THREE from 'three';
import { mat } from './world';
import { onChars, makeChar, hashStr, CHAR_RATIO, type CharInstance } from './chars';
import { sizeScale, type CharConfig } from './charConfig';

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
  private customCfg: CharConfig | null = null;
  private customParts: THREE.Object3D[] = [];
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
    const o = this.o;
    const isFemName = !!o.name && /(Teyze|Hanım|Abla|Ayşe|Fatma|Zeynep|Elif|Merve|Selin|Defne|Büşra|Esra|Gamze|Melis|Ceren|Naz|Seda|Sibel|Yasemin|Hande|İrem)/i.test(o.name);
    const autoV = o.apron !== false && !o.name ? 13 : (isFemName ? 7 + (hashStr(o.name ?? 'f') % 6) : (hashStr(o.name ?? String(Math.random())) % 7));
    const v = this.customCfg ? this.customCfg.variant : (o.variant ?? autoV);
    const ch = makeChar(v, this.customCfg ? false : o.apron !== false); if (!ch) return;
    this.ch = ch;
    if (o.kid) ch.root.scale.multiplyScalar(.66);
    this.root.visible = false;
    this.group.add(ch.root);
    for (const c of this.root.children) c.visible = false;
    // aksesuarları kol kemiğine bağla (model birimi: 1/CHAR_SCALE)
    for (const e of this.extras) { const bone = ch.bones[e.side]; if (!bone) continue; bone.add(e.m); e.m.position.set(0, -.2, .03); e.m.scale.setScalar(CHAR_RATIO / 2.66);  // aksesuar boyu karakterle birlikte küçülür
      e.m.visible = true; }
    if (this.plate) this.plate.position.y = (o.kid ? 1.75 : 2.25) * CHAR_RATIO;
    if (this.customCfg) this.applyCustomParts();
    this.play('idle');
  }
  private play(n: string) {
    const ch = this.ch; if (!ch || this.cur === n) return; const a = ch.actions[n]; if (!a) return;
    const prev = ch.actions[this.cur]; a.reset().play(); if (prev) { a.crossFadeFrom(prev, .18, false); }
    this.cur = n;
  }

  getCustom(): CharConfig | null { return this.customCfg; }

  setCustom(cfg: CharConfig) {
    const prevVariant = this.customCfg?.variant;
    this.customCfg = { ...cfg };
    this.o.variant = cfg.variant;
    this.o.kid = cfg.size === 'kid';
    if (this.ch) {
      if (prevVariant !== cfg.variant) {
        this.clearCustomParts();
        for (const s of this.skinMats) s.clone.dispose();
        this.skinMats = [];
        this.ch.mixer.stopAllAction();
        this.group.remove(this.ch.root);
        this.ch = null;
        this.cur = '';
        this.useModel();
      } else {
        this.applyCustomParts();
      }
    } else {
      // Procedural fallback before GLB arrives
      this.root.scale.setScalar(sizeScale(cfg.size));
    }
  }

  private clearCustomParts() {
    for (const p of this.customParts) {
      p.parent?.remove(p);
      p.traverse(o => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach(x => x.dispose());
          else m.material?.dispose();
        }
      });
    }
    this.customParts = [];
  }

  private skinMats: { m: THREE.SkinnedMesh; orig: THREE.Material | THREE.Material[]; clone: THREE.Material }[] = [];
  private skinU: { value: THREE.Color } = { value: new THREE.Color('#ffffff') };
  private skinOn: { value: number } = { value: 0 };

  /** Ten rengi: yalnızca baş kemiğine bağlı köşeler + kol kemiklerinde ten rengine benzeyen pikseller (eller) boyanır; kıyafet etkilenmez. */
  private applySkin() {
    const ch = this.ch, cfg = this.customCfg;
    if (!ch || !cfg) return;
    const on = !!cfg.skin;
    if (on && !this.skinMats.length) {
      ch.root.traverse(o => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isSkinnedMesh || !m.skeleton) return;
        const names = m.skeleton.bones.map(b => b.name.replace(/_\d+$/, ''));
        const headIdx = names.map((n, i) => (n === 'head' ? i : -1)).filter(i => i >= 0);
        const armIdx = names.map((n, i) => (n.startsWith('arm-') ? i : -1)).filter(i => i >= 0);
        const orig = m.material;
        const base = (Array.isArray(orig) ? orig[0] : orig) as THREE.MeshStandardMaterial;
        const clone = base.clone();
        const inList = (arr: number[]) => arr.length ? arr.map(i => `abs(j - ${i.toFixed(1)}) < 0.5`).join(' || ') : 'false';
        const headTest = inList(headIdx), armTest = inList(armIdx);
        clone.onBeforeCompile = (shader) => {
          shader.uniforms.uSkin = this.skinU;
          shader.uniforms.uSkinOn = this.skinOn;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying float vSkinHead;\nvarying float vSkinArm;')
            .replace('#include <skinning_vertex>', `#include <skinning_vertex>
              vSkinHead = 0.0; vSkinArm = 0.0;
              #ifdef USE_SKINNING
              {
                vec4 sw = skinWeight; vec4 si = skinIndex;
                for (int k = 0; k < 4; k++) {
                  float j = si[k];
                  if (${headTest}) vSkinHead += sw[k];
                  if (${armTest}) vSkinArm += sw[k];
                }
              }
              #endif
            `);
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 uSkin;\nuniform float uSkinOn;\nvarying float vSkinHead;\nvarying float vSkinArm;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              if (uSkinOn > 0.5) {
                vec3 c = diffuseColor.rgb;
                float skinLike = step(c.g, c.r) * step(c.b, c.g) * step(0.04, c.r - c.b) * step(c.b, 0.82 * c.r) * step(0.12, c.r);
                float w = max(vSkinHead * max(skinLike, step(0.95, vSkinHead) * 0.0), vSkinArm * skinLike);
                float lum = dot(c, vec3(0.299, 0.587, 0.114));
                vec3 tinted = uSkin * clamp(lum / 0.68, 0.45, 1.25);
                diffuseColor.rgb = mix(c, tinted, clamp(w, 0.0, 1.0));
              }
            `);
        };
        clone.customProgramCacheKey = () => 'pm-skin-' + headIdx.join('.') + '-' + armIdx.join('.');
        m.material = clone;
        this.skinMats.push({ m, orig, clone });
      });
    }
    if (on) this.skinU.value.set(cfg.skin);
    this.skinOn.value = on ? 1 : 0;
  }

  private applyCustomParts() {
    const ch = this.ch, cfg = this.customCfg;
    if (!ch || !cfg) return;
    this.clearCustomParts();
    this.applySkin();

    const sc = sizeScale(cfg.size);
    ch.root.scale.setScalar(2.05 * sc);
    if (this.plate) this.plate.position.y = (cfg.size === 'kid' ? 1.9 : 2.25 * sc) * CHAR_RATIO;

    const std = (color: string, rough = 0.7, metal = 0.0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    const topMat = std(cfg.topColor, 0.68);
    const botMat = std(cfg.bottomColor, 0.78);
    const hairMat = std(cfg.headColor, 0.7);
    const shoeMat = std(cfg.shoeColor, 0.6);

    const boneMap: Record<string, THREE.Object3D> = {};
    ch.root.traverse(o => { if ((o as THREE.Bone).isBone) boneMap[o.name.replace(/_\d+$/, '')] = o; });
    const torso = boneMap['torso'] ?? ch.bones['torso'];
    const head = boneMap['head'] ?? ch.bones['head'];
    const legL = boneMap['leg-left'] ?? ch.bones['leg-left'];
    const legR = boneMap['leg-right'] ?? ch.bones['leg-right'];
    const add = (parent: THREE.Object3D | undefined, g: THREE.Object3D) => { if (!parent) return; parent.add(g); this.customParts.push(g); };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; return b; };

    // 1. Üst kıyafet (yelek + kemer)
    if (torso) {
      const vest = new THREE.Group();
      vest.add(box(0.245, 0.165, 0.195, topMat, 0, 0.095, 0), box(0.255, 0.042, 0.205, botMat, 0, 0.018, 0));
      add(torso, vest);
    }
    // 2. Alt kıyafet + ayakkabı
    for (const lg of [legL, legR]) {
      if (!lg) continue;
      const wrap = box(0.118, 0.11, 0.118, botMat, 0, -0.055, 0);
      add(lg, wrap);
      const shoe = box(0.132, 0.075, 0.185, shoeMat, 0, -0.142, 0.025);
      add(lg, shoe);
    }

    // 3. Saç / Başlık
    if (head && cfg.head !== 'none') {
      const g = new THREE.Group();
      if (cfg.head === 'shortHair') {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat);
        cap.scale.set(1.02, 0.72, 1.0); cap.position.set(0, 0.19, -0.012);
        const back = box(0.3, 0.13, 0.06, hairMat, 0, 0.15, -0.13);
        g.add(cap, back);
      } else if (cfg.head === 'longHair') {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
        cap.scale.set(1.03, 0.78, 1.02); cap.position.set(0, 0.185, -0.012);
        const back = box(0.31, 0.34, 0.07, hairMat, 0, 0.04, -0.135);
        const sideL = box(0.05, 0.26, 0.2, hairMat, -0.15, 0.07, -0.02);
        const sideR = box(0.05, 0.26, 0.2, hairMat, 0.15, 0.07, -0.02);
        g.add(cap, back, sideL, sideR);
      } else if (cfg.head === 'cap') {
        const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.085, 16), hairMat); dome.position.set(0, 0.285, 0);
        g.add(dome, box(0.21, 0.022, 0.14, hairMat, 0, 0.25, 0.135));
      } else if (cfg.head === 'beanie') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.158, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
        dome.scale.set(1.02, 0.9, 1.02); dome.position.set(0, 0.2, -0.005);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.163, 0.163, 0.05, 18), hairMat); rim.position.set(0, 0.215, -0.005);
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), hairMat); pom.position.set(0, 0.35, -0.005);
        g.add(dome, rim, pom);
      } else if (cfg.head === 'bandana') {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.16, 0.055, 18), hairMat); band.position.set(0, 0.2, -0.005);
        const knot = box(0.05, 0.05, 0.05, hairMat, 0, 0.2, -0.165);
        const tail = box(0.035, 0.09, 0.02, hairMat, 0.03, 0.15, -0.18);
        g.add(band, knot, tail);
      } else if (cfg.head === 'headphones') {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 8, 20, Math.PI), hairMat); arc.position.set(0, 0.17, 0);
        const dark = std('#1f2937', 0.4);
        const eL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), dark); eL.rotation.z = Math.PI / 2; eL.position.set(-0.165, 0.15, 0);
        const eR = eL.clone(); eR.position.x = 0.165;
        g.add(arc, eL, eR);
      } else if (cfg.head === 'chef') {
        const white = std(cfg.headColor === '#1c1917' ? '#f8fafc' : cfg.headColor, 0.8);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 0.07, 18), white); band.position.set(0, 0.27, 0);
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), white); puff.scale.set(1.1, 0.8, 1.1); puff.position.set(0, 0.36, 0);
        g.add(band, puff);
      } else if (cfg.head === 'crown') {
        const gold = cfg.headColor === '#6b3e1e' ? std('#facc15', 0.25, 0.65) : std(cfg.headColor, 0.25, 0.6);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.055, 16), gold); band.position.set(0, 0.295, 0);
        g.add(band);
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.085, 4), gold);
          tip.position.set(Math.sin(ang) * 0.11, 0.355, Math.cos(ang) * 0.11);
          g.add(tip);
        }
      }
      add(head, g);
    }

    // 4. Gözlük (başlıkla birlikte kullanılabilir)
    if (head && cfg.glasses !== 'none') {
      const g = new THREE.Group();
      const frameCol = cfg.glasses === 'sun' ? '#0f172a' : cfg.glasses === 'sport' ? '#dc2626' : '#1e293b';
      const frame = std(frameCol, 0.3, 0.3);
      const lensMat = new THREE.MeshStandardMaterial({ color: cfg.glasses === 'sun' ? '#0b1220' : cfg.glasses === 'sport' ? '#38bdf8' : '#dbeafe', roughness: 0.1, metalness: 0.2, transparent: cfg.glasses !== 'sun', opacity: cfg.glasses === 'sun' ? 1 : 0.55 });
      const zy = 0.148;
      if (cfg.glasses === 'round') {
        for (const x of [-0.058, 0.058]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 18), frame); r.position.set(x, 0.135, zy); g.add(r);
          const l = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), lensMat); l.position.set(x, 0.135, zy); g.add(l); }
        g.add(box(0.032, 0.008, 0.008, frame, 0, 0.142, zy));
      } else if (cfg.glasses === 'sport') {
        g.add(box(0.24, 0.05, 0.02, lensMat, 0, 0.135, zy), box(0.25, 0.012, 0.024, frame, 0, 0.162, zy));
      } else {
        const h = cfg.glasses === 'sun' ? 0.056 : 0.046;
        for (const x of [-0.058, 0.058]) g.add(box(0.092, h, 0.022, lensMat, x, 0.135, zy), box(0.098, 0.01, 0.026, frame, x, 0.135 + h / 2, zy));
        g.add(box(0.036, 0.012, 0.022, frame, 0, 0.142, zy));
      }
      g.add(box(0.012, 0.012, 0.2, frame, -0.15, 0.145, 0.05), box(0.012, 0.012, 0.2, frame, 0.15, 0.145, 0.05));
      add(head, g);
    }

    // 5. Kıyafet / Ekipman
    if (torso && cfg.gear !== 'none') {
      const g = new THREE.Group();
      if (cfg.gear === 'apron') {
        const apMat = std('#c8202f', 0.78);
        g.add(box(0.22, 0.19, 0.024, apMat, 0, 0.05, 0.112), box(0.14, 0.09, 0.024, apMat, 0, 0.155, 0.108), box(0.065, 0.028, 0.01, std('#ffcf1f'), 0.025, 0.155, 0.123));
      } else if (cfg.gear === 'vest') {
        const vMat = std('#84cc16', 0.7);
        const refl = std('#e5e7eb', 0.4);
        g.add(box(0.07, 0.17, 0.02, vMat, -0.07, 0.1, 0.104), box(0.07, 0.17, 0.02, vMat, 0.07, 0.1, 0.104), box(0.25, 0.16, 0.018, vMat, 0, 0.1, -0.104));
        g.add(box(0.07, 0.02, 0.022, refl, -0.07, 0.07, 0.106), box(0.07, 0.02, 0.022, refl, 0.07, 0.07, 0.106), box(0.25, 0.02, 0.02, refl, 0, 0.07, -0.106));
        g.add(box(0.05, 0.03, 0.2, vMat, -0.075, 0.18, 0), box(0.05, 0.03, 0.2, vMat, 0.075, 0.18, 0));
      } else if (cfg.gear === 'backpack') {
        g.add(box(0.21, 0.21, 0.105, botMat, 0, 0.105, -0.145), box(0.15, 0.09, 0.032, topMat, 0, 0.065, -0.205));
      } else if (cfg.gear === 'bowtie') {
        const bt = std('#b91c1c', 0.5);
        const l = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.055, 4), bt); l.rotation.z = Math.PI / 2; l.position.set(-0.03, 0.17, 0.106);
        const r = l.clone(); r.rotation.z = -Math.PI / 2; r.position.x = 0.03;
        g.add(l, r, box(0.018, 0.022, 0.02, bt, 0, 0.17, 0.11));
      } else if (cfg.gear === 'tie') {
        const t = std('#1d4ed8', 0.5);
        g.add(box(0.03, 0.03, 0.018, t, 0, 0.172, 0.106), box(0.036, 0.12, 0.016, t, 0, 0.1, 0.107));
      } else if (cfg.gear === 'scarf') {
        const s = std('#ea580c', 0.9);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 20), s); ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.185, 0);
        g.add(ring, box(0.05, 0.14, 0.02, s, 0.035, 0.1, 0.108));
      }
      add(torso, g);
    }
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
