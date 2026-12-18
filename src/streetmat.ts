// Sokak yüzeyleri (19.12, 1. adım): prosedürel, düşük çözünürlüklü PBR dokular — asfalt, kilit taşı kaldırım, rögar kapağı.
// Hepsi canvas'ta üretilir (indirme yok), RepeatWrapping; renk (sRGB) + gri roughness + gri bump aynı desenden.
import * as THREE from 'three';

let seed = 20261219;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** döşemeli çizim: kenardan taşan şekilleri karşı kenara da çizer (dikişsiz tekrar) */
function wrap(S: number, x: number, y: number, r: number, draw: (x: number, y: number) => void) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const px = x + ox, py = y + oy; if (px > -r && px < S + r && py > -r && py < S + r) draw(px, py); }
}

export interface PBR { map: THREE.Texture; roughnessMap: THREE.Texture; bumpMap: THREE.Texture }

/** Asfalt: agrega taneleri, lastik izi bantları, ziftle kapatılmış çatlaklar, yama tonları. 512 px = 8 m */
export function asphaltPBR(): PBR {
  const S = 512, col = canvas(S, S), rgh = canvas(S, S), bmp = canvas(S, S);
  const c = col.getContext('2d')!, r = rgh.getContext('2d')!, b = bmp.getContext('2d')!;
  c.fillStyle = '#4a4e54'; c.fillRect(0, 0, S, S);
  r.fillStyle = 'rgb(236,236,236)'; r.fillRect(0, 0, S, S); // ~0.925
  b.fillStyle = 'rgb(128,128,128)'; b.fillRect(0, 0, S, S);
  // geniş ton farkları (eski/yeni serim)
  for (let i = 0; i < 7; i++) {
    const x = rnd() * S, y = rnd() * S, rad = 60 + rnd() * 110, light = rnd() < .5;
    wrap(S, x, y, rad, (px, py) => {
      const gr = c.createRadialGradient(px, py, 0, px, py, rad); gr.addColorStop(0, light ? 'rgba(150,150,150,.10)' : 'rgba(20,22,26,.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gr; c.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    });
  }
  // yamalar: daha koyu dikdörtgen asfalt, kenarı zift çizgisi
  for (let i = 0; i < 3; i++) {
    const x = rnd() * S, y = rnd() * S, w = 70 + rnd() * 90, h = 50 + rnd() * 80;
    wrap(S, x, y, Math.max(w, h), (px, py) => {
      c.fillStyle = 'rgba(34,36,40,.22)'; c.fillRect(px, py, w, h);
      c.strokeStyle = 'rgba(18,18,20,.35)'; c.lineWidth = 2; c.strokeRect(px, py, w, h);
      r.fillStyle = 'rgba(205,205,205,.6)'; r.fillRect(px, py, w, h); // yama biraz daha düz
      b.fillStyle = 'rgba(118,118,118,.5)'; b.fillRect(px, py, w, h);
    });
  }
  // lastik izleri: doku v yönünde iki koyu, hafif parlak bant (dünya eksenine göre; hafif)
  for (const cx of [S * .3, S * .7]) {
    const gr = c.createLinearGradient(cx - 34, 0, cx + 34, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.5, 'rgba(12,12,14,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.fillRect(cx - 34, 0, 68, S);
    const g2 = r.createLinearGradient(cx - 34, 0, cx + 34, 0); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(.5, 'rgba(196,196,196,.55)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    r.fillStyle = g2; r.fillRect(cx - 34, 0, 68, S);
  }
  // agrega
  for (let i = 0; i < 26000; i++) {
    const x = rnd() * S, y = rnd() * S, v = rnd(), s = rnd() < .85 ? 1 : 2;
    const g = v < .5 ? 40 + rnd() * 25 : 105 + rnd() * 60;
    c.fillStyle = `rgba(${g | 0},${(g + 2) | 0},${(g + 5) | 0},${.35 + rnd() * .4})`; c.fillRect(x, y, s, s);
    const h = v < .5 ? 95 : 165; b.fillStyle = `rgba(${h},${h},${h},.55)`; b.fillRect(x, y, s, s);
    const rr = v < .5 ? 245 : 222; r.fillStyle = `rgba(${rr},${rr},${rr},.35)`; r.fillRect(x, y, s, s);
  }
  // ziftle kapatılmış çatlaklar
  for (let i = 0; i < 6; i++) {
    let x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI * 2; const pts: [number, number][] = [[x, y]];
    for (let k = 0, n = 6 + (rnd() * 8 | 0); k < n; k++) { a += (rnd() - .5) * 1.1; x += Math.cos(a) * (10 + rnd() * 16); y += Math.sin(a) * (10 + rnd() * 16); pts.push([x, y]); }
    const x0 = pts[0][0], y0 = pts[0][1];
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const path = (g: CanvasRenderingContext2D) => { g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px - x0 + ox + x0, py - y0 + oy + y0) : g.moveTo(px + ox, py + oy)); g.stroke(); };
      c.strokeStyle = 'rgba(20,20,22,.42)'; c.lineWidth = 1.6; c.lineCap = 'round'; path(c);
      r.strokeStyle = 'rgba(190,190,190,.7)'; r.lineWidth = 3; path(r);
      b.strokeStyle = 'rgba(80,80,80,.7)'; b.lineWidth = 2.2; path(b);
    }
  }
  return { map: tex(col, true), roughnessMap: tex(rgh, false), bumpMap: tex(bmp, false) };
}

/** Kaldırım: gri beton kilit taşı, "S" profilli taşlar sıralar hâlinde kilitlenir, koyu derzler. 256 px = 2 m → taş ~25×12.5 cm */
export function sidewalkPBR(): PBR {
  const S = 256, col = canvas(S, S), rgh = canvas(S, S), bmp = canvas(S, S);
  const c = col.getContext('2d')!, r = rgh.getContext('2d')!, b = bmp.getContext('2d')!;
  // derz
  c.fillStyle = '#6a6863'; c.fillRect(0, 0, S, S); r.fillStyle = 'rgb(150,150,150)'; r.fillRect(0, 0, S, S); b.fillStyle = 'rgb(50,50,50)'; b.fillRect(0, 0, S, S);
  const L = 32, W = 16, A = 2.4, J = 1.3; // taş uzunluğu, genişliği, S dalga genliği, derz
  const stone = (g: CanvasRenderingContext2D, x0: number, y0: number) => {
    // yatay taş: üst ve alt kenar aynı fazda S dalgası → komşu sıralarla kilitlenir
    g.beginPath(); const N = 16;
    for (let k = 0; k <= N; k++) { const u = k / N, x = x0 + J / 2 + u * (L - J), y = y0 + W / 2 + A * Math.sin(u * Math.PI * 2) - (W - J) / 2; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    for (let k = N; k >= 0; k--) { const u = k / N, x = x0 + J / 2 + u * (L - J), y = y0 + W / 2 + A * Math.sin(u * Math.PI * 2) + (W - J) / 2; g.lineTo(x, y); }
    g.closePath(); g.fill();
  };
  let row = 0;
  for (let y = -W; y < S + W; y += W, row++) {
    const off = (row % 2) * L / 2;
    for (let x = -L; x < S + L; x += L) {
      const t = rnd(), shade = 146 + t * 30, warm = rnd() < .15 ? 10 : 0;
      const rr = 214 + t * 26;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        c.fillStyle = `rgb(${(shade + warm) | 0},${shade | 0},${(shade - 7) | 0})`; stone(c, x + off + ox, y + oy);
        r.fillStyle = `rgb(${rr | 0},${rr | 0},${rr | 0})`; stone(r, x + off + ox, y + oy);
        b.fillStyle = 'rgb(195,195,195)'; stone(b, x + off + ox, y + oy);
      }
    }
  }
  for (let i = 0; i < 6000; i++) { const x = rnd() * S, y = rnd() * S, v = rnd() < .5 ? 0 : 255; c.fillStyle = `rgba(${v},${v},${v},.06)`; c.fillRect(x, y, 1, 1); b.fillStyle = `rgba(${v},${v},${v},.12)`; b.fillRect(x, y, 1, 1); }
  return { map: tex(col, true), roughnessMap: tex(rgh, false), bumpMap: tex(bmp, false) };
}

/** Döküm rögar kapağı: koyu demir, eşmerkezli halkalar ve baklava kabartma, iki kaldırma deliği. 128 px */
export function manholeTexture() {
  const S = 128, c0 = canvas(S, S), g = c0.getContext('2d')!, m = S / 2;
  g.fillStyle = '#3a3a3c'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#2a2a2c'; g.beginPath(); g.arc(m, m, 62, 0, 7); g.fill();
  g.strokeStyle = '#55555a'; g.lineWidth = 3; g.beginPath(); g.arc(m, m, 58, 0, 7); g.stroke();
  g.strokeStyle = '#4a4a4e'; g.lineWidth = 2;
  for (const rr of [46, 34, 20]) { g.beginPath(); g.arc(m, m, rr, 0, 7); g.stroke(); }
  g.save(); g.beginPath(); g.arc(m, m, 56, 0, 7); g.clip();
  g.strokeStyle = 'rgba(110,110,116,.45)'; g.lineWidth = 1.5;
  for (let k = -S; k < S * 2; k += 9) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + S, S); g.stroke(); g.beginPath(); g.moveTo(k, S); g.lineTo(k + S, 0); g.stroke(); }
  g.restore();
  g.fillStyle = '#151516'; for (const dx of [-40, 40]) { g.beginPath(); g.arc(m + dx, m, 3.5, 0, 7); g.fill(); }
  for (let i = 0; i < 900; i++) { const v = rnd() < .5 ? 0 : 200; g.fillStyle = `rgba(${v},${v},${v},.08)`; g.fillRect(rnd() * S, rnd() * S, 1, 1); }
  return tex(c0, true);
}

export const ASPHALT_TILE = 8;   // m / doku tekrarı
export const SIDEWALK_TILE = 2;  // m / doku tekrarı

/** Kirmizi-beyaz bordur boyasi: len m uzunluk icin ~1 m'lik donusumlu seritler (tek doku, tek cizim) */
export function redWhiteCurbMat(len: number) {
  const n = Math.max(2, Math.round(len)), c = canvas(n * 8, 8), g = c.getContext('2d')!;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#ece8df' : '#bd3a30'; g.fillRect(i * 8, 0, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return new THREE.MeshStandardMaterial({ map: t, roughness: .82 });
}

/** Rögar kapağı alfa maskesi: daire içi opak, dışı saydam */
export function manholeAlpha() {
  const S = 128, c = canvas(S, S), g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff'; g.beginPath(); g.arc(S / 2, S / 2, 62, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); return t;
}
