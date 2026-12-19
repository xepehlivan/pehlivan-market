type Sfx = 'horn' | 'level' | 'paper' | 'crash' | 'take' | 'done' | 'rank' | 'step' | 'emote' | 'error' | 'click' | 'door' | 'coin';

export class Audio {
  enabled = localStorage.getItem('pm3_sound') !== '0';
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  // 5. adım: ambiyans aynı AudioContext ve ana kazancı kullanır
  get context() { return this.ctx; }
  get masterNode() { return this.master; }
  ensureCtx() { return this.ensure(); }
  private ensure() {
    if (!this.ctx) {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = 0.35; this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }
  toggle() { this.enabled = !this.enabled; localStorage.setItem('pm3_sound', this.enabled ? '1' : '0'); if (this.enabled) this.play('click'); return this.enabled; }
  private tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.6, slide = 0) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, ctx.currentTime + start);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + start + dur);
    g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    o.connect(g); g.connect(this.master!); o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + dur + 0.05);
  }
  private sirenT = 0;
  siren(on: boolean) {
    clearInterval(this.sirenT); this.sirenT = 0;
    if (!on || !this.enabled || !this.ensure()) return;
    let hi = false; const step = () => { hi = !hi; this.tone(hi ? 960 : 720, 0, .42, 'sawtooth', .12, hi ? -200 : 200); };
    step(); this.sirenT = window.setInterval(step, 450);
  }
  // ---- prosedürel araç radyosu ----
  radioOn = false; station = 0; private radioT = 0; private beat = 0;
  static STATIONS = ['Pehlivan FM', 'Bursa Pop', 'Uludağ Lo-fi'];
  radio(on: boolean, station = this.station) {
    clearInterval(this.radioT); this.radioT = 0; this.radioOn = on; this.station = station;
    if (!on || !this.enabled || !this.ensure()) return;
    const keys = [[261.6, 392, 440, 349.2], [293.7, 440, 493.9, 392], [220, 329.6, 293.7, 261.6]][station];
    const bpm = [118, 128, 84][station], step = 60000 / bpm / 2; this.beat = 0;
    const scale = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2];
    this.radioT = window.setInterval(() => {
      const b = this.beat++, bar = Math.floor(b / 8) % 4, root = keys[bar];
      if (b % 4 === 0) this.tone(root / 2, 0, step / 1000 * 1.8, 'triangle', .22);
      if (b % 2 === 0) this.tone(root * [1, 5 / 4, 3 / 2, 2][(b / 2) % 4], 0, step / 1000 * .9, station === 2 ? 'sine' : 'square', .05);
      if (Math.random() < (station === 1 ? .55 : .4)) this.tone(root * 2 * scale[Math.floor(Math.random() * scale.length)], 0, step / 1000 * 1.2, 'sine', .09);
      if (station !== 2 && b % 2 === 1) this.tone(6000, 0, .03, 'square', .02);
    }, step);
  }
  play(kind: Sfx) {
    if (!this.enabled) return;
    if (!this.ensure()) return;
    switch (kind) {
      case 'horn': this.tone(392, 0, .35, 'square', .3); this.tone(494, 0, .35, 'square', .25); break;
      case 'level': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, i * .09, .3, 'triangle', .45)); break;
      case 'paper': this.tone(2400, 0, .06, 'sawtooth', .08, -1800); this.tone(1800, .07, .06, 'sawtooth', .06, -1200); break;
      case 'crash': this.tone(110, 0, .4, 'sawtooth', .55, -70); this.tone(70, .03, .5, 'square', .4, -30); this.tone(900, 0, .12, 'square', .2, -600); break;
      case 'take': this.tone(520, 0, .12, 'triangle'); this.tone(780, .08, .16, 'triangle'); break;
      case 'done': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * .08, .22, 'triangle', .5)); break;
      case 'rank': [392, 523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, i * .1, .35, 'square', .25)); break;
      case 'step': this.tone(880, 0, .1, 'sine', .4); this.tone(1175, .09, .15, 'sine', .4); break;
      case 'emote': this.tone(660, 0, .08, 'sine', .35, 200); break;
      case 'error': this.tone(220, 0, .18, 'sawtooth', .25, -60); break;
      case 'click': this.tone(1200, 0, .04, 'square', .15); break;
      case 'door': this.tone(180, 0, .35, 'sine', .2, 120); break;
      case 'coin': this.tone(988, 0, .08, 'square', .25); this.tone(1319, .07, .2, 'square', .25); break;
    }
  }
}

// ---- 5. adım (19.12): prosedürel sokak / market içi ambiyansı (ses dosyası yok) ----
// Tek döngülü gürültü tamponu iki yoldan geçer: dışarı = alçak geçiren şehir uğultusu, içerisi = daha boğuk dolap/klima uğultusu + oda tonu.
// Bölge değişince kazançlar setTargetAtTime ile yumuşak geçer. Kuş cıvıltıları yalnız gündüz dışarıda, kısa süreli osilatörlerle seyrek çalınır.
export class Ambience {
  private amb: GainNode | null = null;
  private outG: GainNode | null = null;
  private inG: GainNode | null = null;
  private inside = false; private night = 0;
  private nextBird = 0; private chirps = 0;
  private bg = false; private active = true;
  constructor(private audio: Audio) {}
  get started() { return !!this.amb; }
  get state() { return this.audio.context?.state ?? 'none'; }
  get info() { return { started: this.started, state: this.state, inside: this.inside, night: +this.night.toFixed(2), chirps: this.chirps, enabled: this.audio.enabled, ambGain: this.amb ? +this.amb.gain.value.toFixed(3) : null, outGain: this.outG ? +this.outG.gain.value.toFixed(3) : null, inGain: this.inG ? +this.inG.gain.value.toFixed(3) : null }; }
  /** Kullanıcı hareketiyle (giriş düğmesi / ilk dokunuş) çağrılır; AudioContext ancak o zaman oluşur. */
  start() {
    if (this.amb) { this.sync(); return; }
    const ctx = this.audio.ensureCtx(); if (!ctx || !this.audio.masterNode) return;
    const len = Math.floor(ctx.sampleRate * 3), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * .1848) * .11; }
    // döngü dikişini yumuşat
    const fade = Math.floor(ctx.sampleRate * .05); for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = fade / ctx.sampleRate;
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(this.audio.masterNode);
    const lpOut = ctx.createBiquadFilter(); lpOut.type = 'lowpass'; lpOut.frequency.value = 380; lpOut.Q.value = .5;
    this.outG = ctx.createGain(); this.outG.gain.value = 0;
    src.connect(lpOut); lpOut.connect(this.outG); this.outG.connect(this.amb);
    const lpIn = ctx.createBiquadFilter(); lpIn.type = 'lowpass'; lpIn.frequency.value = 160; lpIn.Q.value = .7;
    this.inG = ctx.createGain(); this.inG.gain.value = 0;
    src.connect(lpIn); lpIn.connect(this.inG); this.inG.connect(this.amb);
    const hum = ctx.createOscillator(); hum.type = 'sine'; hum.frequency.value = 100; // dolap motoru uğultusu (şebeke 50 Hz'in 2. harmoniği)
    const humG = ctx.createGain(); humG.gain.value = .22; hum.connect(humG); humG.connect(this.inG); hum.start();
    src.start();
    this.nextBird = ctx.currentTime + 2.5;
    this.sync();
  }
  setEnv(inside: boolean, night: number) { if (inside === this.inside && Math.abs(night - this.night) < .01) return; this.inside = inside; this.night = night; this.sync(); }
  setMuted() { this.sync(); }
  /** Giriş ekranındayken (oyuncu yokken) ambiyans susar. */
  setActive(a: boolean) { if (a !== this.active) { this.active = a; this.sync(); } }
  setBackground(bg: boolean) {
    this.bg = bg; const ctx = this.audio.context; if (!ctx) return;
    if (bg) { this.sync(); window.setTimeout(() => { if (this.bg && ctx.state === 'running') void ctx.suspend().catch(() => {}); }, 700); }
    else { this.sync(); if (ctx.state === 'suspended') void ctx.resume().catch(() => {}); }
  }
  private sync() {
    if (!this.amb || !this.outG || !this.inG) return;
    const ctx = this.audio.context!, t = ctx.currentTime;
    const on = this.audio.enabled && !this.bg && this.active ? 1 : 0;
    const day = 1 - Math.min(1, this.night);
    this.amb.gain.setTargetAtTime(on, t, .25);
    this.outG.gain.setTargetAtTime(this.inside ? 0 : .34 * (.55 + .45 * day), t, .8);
    this.inG.gain.setTargetAtTime(this.inside ? .42 : 0, t, .8);
  }
  /** Oyun döngüsünden çağrılır; kuşları zamanlar (kare başına maliyeti yok denecek kadar az). */
  update() {
    if (!this.amb || this.bg || !this.audio.enabled || this.inside || this.night > .45) return;
    const ctx = this.audio.context!; if (ctx.state !== 'running') return;
    const t = ctx.currentTime; if (t < this.nextBird) return;
    this.nextBird = t + 3.5 + Math.random() * 6;
    const n = 2 + Math.floor(Math.random() * 3), base = 2600 + Math.random() * 1500, pan = Math.random() * 1.2 - .6;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = pan; p.connect(this.amb); }
    for (let i = 0; i < n; i++) {
      const s = t + .05 + i * (.11 + Math.random() * .05), dur = .07 + Math.random() * .05;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(base * (.92 + Math.random() * .1), s); o.frequency.exponentialRampToValueAtTime(base * (1.15 + Math.random() * .2), s + dur * .6); o.frequency.exponentialRampToValueAtTime(base * .95, s + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(.05, s + .015); g.gain.exponentialRampToValueAtTime(.0001, s + dur);
      o.connect(g); g.connect(p ?? this.amb); o.start(s); o.stop(s + dur + .03);
    }
    this.chirps++;
  }
}
