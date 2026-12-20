import * as THREE from 'three';
import { Avatar } from './avatar';
import {
  CHAR_ACCESSORIES, CHAR_COLORS, FEMALE_VARIANTS, MALE_VARIANTS,
  charSummary, loadCharConfig, saveCharConfig,
  type CharAccessory, type CharConfig, type CharGender, type CharSize,
} from './charConfig';

export class CharCreator {
  isOpen = false;
  private cfg: CharConfig;
  private draft: CharConfig;
  private el: HTMLElement;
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
    this.draft = next;
    if (this.pAv) this.pAv.setCustom(this.draft);
    this.syncButtons();
  }

  randomize() {
    const gender: CharGender = Math.random() < 0.5 ? 'male' : 'female';
    const vList = gender === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
    const variant = vList[Math.floor(Math.random() * vList.length)].id;
    const topColor = CHAR_COLORS[Math.floor(Math.random() * CHAR_COLORS.length)];
    const bottomColor = CHAR_COLORS[Math.floor(Math.random() * CHAR_COLORS.length)];
    const accessory = CHAR_ACCESSORIES[Math.floor(Math.random() * CHAR_ACCESSORIES.length)].id;
    const size: CharSize = Math.random() < 0.35 ? 'kid' : 'normal';
    this.setDraft({ gender, variant, topColor, bottomColor, accessory, size });
  }

  save() {
    this.cfg = { ...this.draft };
    saveCharConfig(this.cfg, this.getPlayerKey());
    this.updateLoginBadge();
    this.onSaveCb(this.current);
    this.close();
  }

  private render() {
    const d = this.draft;
    const vList = d.gender === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
    const varBtns = vList.map(v => '<button type="button" class="cc-pill" data-var="' + v.id + '">' + v.label + '</button>').join('');
    const topBtns = CHAR_COLORS.map(c => '<button type="button" class="cc-sw" data-top="' + c + '" style="background:' + c + '" aria-label="' + c + '"></button>').join('');
    const botBtns = CHAR_COLORS.map(c => '<button type="button" class="cc-sw" data-bot="' + c + '" style="background:' + c + '" aria-label="' + c + '"></button>').join('');
    const accBtns = CHAR_ACCESSORIES.map(a => '<button type="button" class="cc-pill" data-acc="' + a.id + '">' + a.icon + ' ' + a.label + '</button>').join('');
    this.el.innerHTML =
      '<div class="cc-card">' +
        '<div class="cc-head"><b>🎨 Karakterini Oluştur</b>' +
          '<div class="cc-head-acts"><button type="button" class="cc-rand" id="ccRand">🎲 Rastgele</button><button type="button" class="cc-close" id="ccClose">✕</button></div>' +
        '</div>' +
        '<div class="cc-body">' +
          '<div class="cc-preview-col"><canvas id="ccCanvas" width="220" height="250"></canvas>' +
            '<div class="cc-turn"><button type="button" id="ccTurnL">◀</button><small>Canlı 3B Önizleme</small><button type="button" id="ccTurnR">▶</button></div>' +
          '</div>' +
          '<div class="cc-opts">' +
            '<div class="cc-sec"><label>Cinsiyet</label><div class="cc-row"><button type="button" class="cc-pill" data-gender="male">👦 Erkek</button><button type="button" class="cc-pill" data-gender="female">👧 Kadın</button></div></div>' +
            '<div class="cc-sec"><label>Karakter Modeli</label><div class="cc-row cc-wrap" id="ccVarRow">' + varBtns + '</div></div>' +
            '<div class="cc-sec"><label>Üst Kıyafet Rengi</label><div class="cc-swatches">' + topBtns + '</div></div>' +
            '<div class="cc-sec"><label>Alt / Pantolon Rengi</label><div class="cc-swatches">' + botBtns + '</div></div>' +
            '<div class="cc-sec"><label>Aksesuar / Şapka</label><div class="cc-row cc-wrap">' + accBtns + '</div></div>' +
            '<div class="cc-sec"><label>Boy</label><div class="cc-row"><button type="button" class="cc-pill" data-size="normal">🧑 Normal</button><button type="button" class="cc-pill" data-size="kid">🧒 Çocuk (Selim)</button></div></div>' +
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
    this.el.querySelectorAll('button[data-gender]').forEach(b => b.addEventListener('click', () => this.setDraft({ gender: (b as HTMLElement).dataset.gender as CharGender })));
    this.el.querySelectorAll('button[data-top]').forEach(b => b.addEventListener('click', () => this.setDraft({ topColor: (b as HTMLElement).dataset.top! })));
    this.el.querySelectorAll('button[data-bot]').forEach(b => b.addEventListener('click', () => this.setDraft({ bottomColor: (b as HTMLElement).dataset.bot! })));
    this.el.querySelectorAll('button[data-acc]').forEach(b => b.addEventListener('click', () => this.setDraft({ accessory: (b as HTMLElement).dataset.acc as CharAccessory })));
    this.el.querySelectorAll('button[data-size]').forEach(b => b.addEventListener('click', () => this.setDraft({ size: (b as HTMLElement).dataset.size as CharSize })));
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
    this.el.querySelectorAll('button[data-gender]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.gender === d.gender));
    this.el.querySelectorAll('button[data-var]').forEach(b => b.classList.toggle('on', Number((b as HTMLElement).dataset.var) === d.variant));
    this.el.querySelectorAll('button[data-top]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.top === d.topColor));
    this.el.querySelectorAll('button[data-bot]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.bot === d.bottomColor));
    this.el.querySelectorAll('button[data-acc]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.acc === d.accessory));
    this.el.querySelectorAll('button[data-size]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.size === d.size));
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
      isOpen: () => this.isOpen,
    };
  }
}
