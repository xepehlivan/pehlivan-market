import * as THREE from 'three';
import { Avatar } from './avatar';
import {
  CHAR_COLORS, CHAR_COLORS_EXTRA, FEMALE_VARIANTS, MALE_VARIANTS, SKIN_TONES, HEAD_OPTIONS, HEAD_COLORS, GLASSES_OPTIONS, GEAR_OPTIONS, SHOE_COLORS, SIZE_OPTIONS,
  charSummary, loadCharConfig, saveCharConfig, normalizeChar,
  type CharConfig, type CharGender, type CharSize, type CharHead, type CharGlasses, type CharGear,
} from './charConfig';

type Tab = 'model' | 'head' | 'clothes';

export class CharCreator {
  isOpen = false;
  private cfg: CharConfig;
  private draft: CharConfig;
  private el: HTMLElement;
  private tab: Tab = 'model';
  private onSaveCb: (cfg: CharConfig) => void;
  private getPlayerKey: () => string | undefined;

  private pRenderer: THREE.WebGLRenderer | null = null;
  private pScene: THREE.Scene | null = null;
  private pCam: THREE.PerspectiveCamera | null = null;
  private pAv: Avatar | null = null;
  private pRaf = 0;
  private pYaw = 0.35;

  constructor(opts: { onSave: (cfg: CharConfig) => void; getPlayerKey: () => string | undefined }) {
    this.onSaveCb = opts.onSave;
    this.getPlayerKey = opts.getPlayerKey;
    this.cfg = loadCharConfig(opts.getPlayerKey());
    this.draft = { ...this.cfg };
    this.el = document.createElement('div');
    this.el.id = 'charModal';
    this.el.className = 'cc-modal hide';
    document.body.appendChild(this.el);
    addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isOpen) { this.close(); e.stopPropagation(); }
    }, true);
  }

  get current(): CharConfig { return { ...this.cfg }; }

  reloadForPlayer(playerKey?: string): CharConfig {
    this.cfg = loadCharConfig(playerKey);
    this.draft = { ...this.cfg };
    this.updateLoginBadge();
    return this.current;
  }

  updateLoginBadge() {
    const b = document.getElementById('loginCharSummary');
    if (b) b.textContent = charSummary(this.cfg);
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.draft = { ...this.cfg };
    this.tab = 'model';
    this.el.classList.remove('hide');
    this.render();
    this.startPreview();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.stopPreview();
    this.el.classList.add('hide');
    this.el.innerHTML = '';
  }

  setDraft(patch: Partial<CharConfig>) {
    const next = { ...this.draft, ...patch };
    if (patch.gender && patch.gender !== this.draft.gender && patch.variant === undefined) {
      next.variant = patch.gender === 'female' ? FEMALE_VARIANTS[0].id : MALE_VARIANTS[0].id;
    }
    this.draft = normalizeChar(next);
    if (this.pAv) this.pAv.setCustom(this.draft);
    this.syncButtons();
  }

  randomize() {
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const gender: CharGender = Math.random() < 0.5 ? 'male' : 'female';
    const vList = gender === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
    const clothes = [...CHAR_COLORS, ...CHAR_COLORS_EXTRA];
    this.setDraft({
      gender, variant: pick(vList).id,
      skin: Math.random() < 0.25 ? '' : pick(SKIN_TONES).color,
      head: pick(HEAD_OPTIONS).id, headColor: pick(HEAD_COLORS).color,
      glasses: Math.random() < 0.5 ? 'none' : pick(GLASSES_OPTIONS).id,
      gear: Math.random() < 0.3 ? 'none' : pick(GEAR_OPTIONS).id,
      topColor: pick(clothes), bottomColor: pick(clothes),
      shoeColor: pick(SHOE_COLORS).color,
      size: pick(SIZE_OPTIONS).id,
    });
  }

  save() {
    this.cfg = { ...this.draft };
    saveCharConfig(this.cfg, this.getPlayerKey());
    this.updateLoginBadge();
    this.onSaveCb(this.current);
    this.close();
  }

  private sw(attr: string, list: { color: string; label: string }[], extra = '') {
    return list.map(c => '<button type="button" class="cc-sw" ' + attr + '="' + c.color + '" style="background:' + c.color + '" title="' + c.label + '" aria-label="' + c.label + '"></button>').join('') + extra;
  }
  private pills<T extends string>(attr: string, list: { id: T; icon: string; label: string }[]) {
    return list.map(o => '<button type="button" class="cc-pill" ' + attr + '="' + o.id + '">' + o.icon + ' ' + o.label + '</button>').join('');
  }

  private render() {
    const d = this.draft;
    const vList = d.gender === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
    const varBtns = vList.map(v => '<button type="button" class="cc-pill" data-var="' + v.id + '">' + v.label + '</button>').join('');
    const cloth = [...CHAR_COLORS, ...CHAR_COLORS_EXTRA].map(c => ({ color: c, label: c }));
    this.el.innerHTML =
      '<div class="cc-card">' +
        '<div class="cc-head"><b>🎨 Karakterini Oluştur</b>' +
          '<div class="cc-head-acts"><button type="button" class="cc-rand" id="ccRand">🎲 Rastgele</button><button type="button" class="cc-close" id="ccClose">✕</button></div>' +
        '</div>' +
        '<div class="cc-tabs"><button type="button" data-tab="model">🧍 Model & Ten</button><button type="button" data-tab="head">💇 Saç & Gözlük</button><button type="button" data-tab="clothes">👕 Kıyafet</button></div>' +
        '<div class="cc-body">' +
          '<div class="cc-preview-col"><canvas id="ccCanvas" width="220" height="250"></canvas>' +
            '<div class="cc-turn"><button type="button" id="ccTurnL">◀</button><small>Canlı 3B Önizleme</small><button type="button" id="ccTurnR">▶</button></div>' +
          '</div>' +
          '<div class="cc-opts">' +
            '<div class="cc-pane" data-pane="model">' +
              '<div class="cc-sec"><label>Cinsiyet</label><div class="cc-row"><button type="button" class="cc-pill" data-gender="male">👦 Erkek</button><button type="button" class="cc-pill" data-gender="female">👧 Kadın</button></div></div>' +
              '<div class="cc-sec"><label>Karakter Modeli</label><div class="cc-row cc-wrap" id="ccVarRow">' + varBtns + '</div></div>' +
              '<div class="cc-sec"><label>Ten Rengi</label><div class="cc-swatches"><button type="button" class="cc-sw cc-sw-orig" data-skin="" title="Orijinal" aria-label="Orijinal"></button>' + this.sw('data-skin', SKIN_TONES) + '</div></div>' +
              '<div class="cc-sec"><label>Boy / Yapı</label><div class="cc-row cc-wrap">' + this.pills('data-size', SIZE_OPTIONS) + '</div></div>' +
            '</div>' +
            '<div class="cc-pane" data-pane="head">' +
              '<div class="cc-sec"><label>Saç / Başlık</label><div class="cc-row cc-wrap">' + this.pills('data-head', HEAD_OPTIONS) + '</div></div>' +
              '<div class="cc-sec"><label>Saç / Başlık Rengi</label><div class="cc-swatches">' + this.sw('data-hcol', HEAD_COLORS) + '</div></div>' +
              '<div class="cc-sec"><label>Gözlük</label><div class="cc-row cc-wrap">' + this.pills('data-glasses', GLASSES_OPTIONS) + '</div></div>' +
            '</div>' +
            '<div class="cc-pane" data-pane="clothes">' +
              '<div class="cc-sec"><label>Üst Kıyafet Rengi</label><div class="cc-swatches">' + this.sw('data-top', cloth) + '</div></div>' +
              '<div class="cc-sec"><label>Alt / Pantolon Rengi</label><div class="cc-swatches">' + this.sw('data-bot', cloth) + '</div></div>' +
              '<div class="cc-sec"><label>Ayakkabı Rengi</label><div class="cc-swatches">' + this.sw('data-shoe', SHOE_COLORS) + '</div></div>' +
              '<div class="cc-sec"><label>Kıyafet / Ekipman</label><div class="cc-row cc-wrap">' + this.pills('data-gear', GEAR_OPTIONS) + '</div></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cc-foot"><button type="button" class="cc-cancel" id="ccCancel">Vazgeç</button><button type="button" class="cc-save" id="ccSave">✓ Karakteri Kaydet</button></div>' +
      '</div>';

    this.el.querySelector('#ccClose')!.addEventListener('click', () => this.close());
    this.el.querySelector('#ccCancel')!.addEventListener('click', () => this.close());
    this.el.querySelector('#ccRand')!.addEventListener('click', () => this.randomize());
    this.el.querySelector('#ccSave')!.addEventListener('click', () => this.save());
    this.el.querySelector('#ccTurnL')!.addEventListener('click', () => { this.pYaw -= 0.7; });
    this.el.querySelector('#ccTurnR')!.addEventListener('click', () => { this.pYaw += 0.7; });
    this.el.querySelectorAll('button[data-tab]').forEach(b => b.addEventListener('click', () => { this.tab = (b as HTMLElement).dataset.tab as Tab; this.syncButtons(); }));
    this.el.querySelectorAll('button[data-gender]').forEach(b => b.addEventListener('click', () => this.setDraft({ gender: (b as HTMLElement).dataset.gender as CharGender })));
    this.el.querySelectorAll('button[data-skin]').forEach(b => b.addEventListener('click', () => this.setDraft({ skin: (b as HTMLElement).dataset.skin! })));
    this.el.querySelectorAll('button[data-size]').forEach(b => b.addEventListener('click', () => this.setDraft({ size: (b as HTMLElement).dataset.size as CharSize })));
    this.el.querySelectorAll('button[data-head]').forEach(b => b.addEventListener('click', () => this.setDraft({ head: (b as HTMLElement).dataset.head as CharHead })));
    this.el.querySelectorAll('button[data-hcol]').forEach(b => b.addEventListener('click', () => this.setDraft({ headColor: (b as HTMLElement).dataset.hcol! })));
    this.el.querySelectorAll('button[data-glasses]').forEach(b => b.addEventListener('click', () => this.setDraft({ glasses: (b as HTMLElement).dataset.glasses as CharGlasses })));
    this.el.querySelectorAll('button[data-top]').forEach(b => b.addEventListener('click', () => this.setDraft({ topColor: (b as HTMLElement).dataset.top! })));
    this.el.querySelectorAll('button[data-bot]').forEach(b => b.addEventListener('click', () => this.setDraft({ bottomColor: (b as HTMLElement).dataset.bot! })));
    this.el.querySelectorAll('button[data-shoe]').forEach(b => b.addEventListener('click', () => this.setDraft({ shoeColor: (b as HTMLElement).dataset.shoe! })));
    this.el.querySelectorAll('button[data-gear]').forEach(b => b.addEventListener('click', () => this.setDraft({ gear: (b as HTMLElement).dataset.gear as CharGear })));
    this.bindVariantButtons();
    this.syncButtons();
  }

  private bindVariantButtons() {
    this.el.querySelectorAll('button[data-var]').forEach(b => b.addEventListener('click', () => this.setDraft({ variant: Number((b as HTMLElement).dataset.var) })));
  }

  private syncButtons() {
    const d = this.draft;
    const vList = d.gender === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
    const varRow = this.el.querySelector('#ccVarRow');
    if (varRow && varRow.children.length !== vList.length) {
      varRow.innerHTML = vList.map(v => '<button type="button" class="cc-pill" data-var="' + v.id + '">' + v.label + '</button>').join('');
      this.bindVariantButtons();
    }
    const on = (sel: string, key: string, val: string | number) => this.el.querySelectorAll(sel).forEach(b => b.classList.toggle('on', String((b as HTMLElement).dataset[key]) === String(val)));
    on('button[data-gender]', 'gender', d.gender);
    on('button[data-var]', 'var', d.variant);
    on('button[data-skin]', 'skin', d.skin);
    on('button[data-size]', 'size', d.size);
    on('button[data-head]', 'head', d.head);
    on('button[data-hcol]', 'hcol', d.headColor);
    on('button[data-glasses]', 'glasses', d.glasses);
    on('button[data-top]', 'top', d.topColor);
    on('button[data-bot]', 'bot', d.bottomColor);
    on('button[data-shoe]', 'shoe', d.shoeColor);
    on('button[data-gear]', 'gear', d.gear);
    this.el.querySelectorAll('button[data-tab]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.tab === this.tab));
    this.el.querySelectorAll('.cc-pane').forEach(p => p.classList.toggle('hide', (p as HTMLElement).dataset.pane !== this.tab));
  }

  private startPreview() {
    const canvas = this.el.querySelector('#ccCanvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    try {
      const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      r.setPixelRatio(Math.min(devicePixelRatio, 2));
      r.setSize(canvas.width, canvas.height, false);
      r.outputColorSpace = THREE.SRGBColorSpace;
      const sc = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(34, canvas.width / canvas.height, 0.1, 20);
      cam.position.set(0, 1.05, 3.05);
      cam.lookAt(0, 0.78, 0);
      sc.add(new THREE.HemisphereLight('#ffffff', '#94a3b8', 1.3));
      const dl = new THREE.DirectionalLight('#fff8eb', 1.35);
      dl.position.set(2, 4, 3);
      sc.add(dl);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.08, 24), new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.6 }));
      disc.position.y = -0.04;
      sc.add(disc);
      const av = new Avatar({ shirt: this.draft.topColor, pants: this.draft.bottomColor, apron: false, noCap: true });
      av.setCustom(this.draft);
      sc.add(av.group);
      this.pRenderer = r; this.pScene = sc; this.pCam = cam; this.pAv = av;
      let last = performance.now();
      const tick = (now: number) => {
        if (!this.isOpen || !this.pRenderer || !this.pScene || !this.pCam || !this.pAv) return;
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        this.pYaw += dt * 0.65;
        this.pAv.group.rotation.y = this.pYaw;
        this.pAv.animate(dt, 0, false);
        this.pRenderer.render(this.pScene, this.pCam);
        this.pRaf = requestAnimationFrame(tick);
      };
      this.pRaf = requestAnimationFrame(tick);
    } catch { /* fallback if WebGL unavailable */ }
  }

  private stopPreview() {
    if (this.pRaf) { cancelAnimationFrame(this.pRaf); this.pRaf = 0; }
    if (this.pAv) { this.pAv.dispose(); this.pAv = null; }
    if (this.pRenderer) { this.pRenderer.dispose(); this.pRenderer = null; }
    this.pScene = null;
    this.pCam = null;
  }

  get debug() {
    return {
      openModal: () => this.open(),
      closeModal: () => this.close(),
      setDraft: (p: Partial<CharConfig>) => this.setDraft(p),
      randomize: () => this.randomize(),
      save: () => this.save(),
      getCurrent: () => this.current,
      getDraft: () => ({ ...this.draft }),
      isOpen: () => this.isOpen,
    };
  }
}
