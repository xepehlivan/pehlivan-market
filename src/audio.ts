type Sfx = 'horn' | 'level' | 'paper' | 'crash' | 'take' | 'done' | 'rank' | 'step' | 'emote' | 'error' | 'click' | 'door' | 'coin';

export class Audio {
  enabled = localStorage.getItem('pm3_sound') !== '0';
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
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
