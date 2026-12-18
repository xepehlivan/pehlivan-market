// Bina cepheleri (19.12, 2. adım): 6 farklı Bursa apartman cephesi, tek atlas (3×2 hücre), tek materyal.
// Her hücre 2 pencere × 2 kat (6.4 m × 6 m): perde / tül / stor / panjur çeşitleri. Renk + roughness (cam parlak) + bump (çerçeve girintili) + gece ışığı.
import * as THREE from 'three';

const COLS = 3, ROWS = 2, TW = 256, TH = 256; // hücre boyutu (px)

let seed = 424242;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rgb = (a: number, b: number, c: number, al?: number) => al === undefined ? 'rgb(' + (a | 0) + ',' + (b | 0) + ',' + (c | 0) + ')' : 'rgba(' + (a | 0) + ',' + (b | 0) + ',' + (c | 0) + ',' + al + ')';

interface Style { wall: string; band: string; frame: string; sill: string; kind: 'plaster' | 'mosaic' | 'brick'; accent?: string }
const STYLES: Style[] = [
  { wall: '#e9dfcb', band: '#d8cdb6', frame: '#f7f5ef', sill: '#cfc5b0', kind: 'plaster' },           // krem sıva
  { wall: '#d9ad5c', band: '#c4984b', frame: '#f4efe2', sill: '#b08a45', kind: 'plaster' },           // hardal / okr
  { wall: '#a9bfa6', band: '#95ac93', frame: '#f2f1ea', sill: '#8ba089', kind: 'plaster' },           // adaçayı / mint
  { wall: '#d49a86', band: '#c08673', frame: '#f6f0e8', sill: '#ad7462', kind: 'plaster' },           // somon / terakota
  { wall: '#d6d2c8', band: '#bdb9ae', frame: '#f4f3ee', sill: '#aaa69c', kind: 'mosaic' },            // açık mozaik
  { wall: '#e3d8c6', band: '#cfc2ad', frame: '#f7f4ec', sill: '#b8ab97', kind: 'brick', accent: '#9e5540' }, // krem + tuğla şerit
];

type Win = 'curtain' | 'sheer' | 'blind' | 'halfpanjur' | 'closedpanjur' | 'dark' | 'open';
const WINS: Win[] = ['curtain', 'sheer', 'blind', 'halfpanjur', 'closedpanjur', 'dark', 'open', 'curtain', 'sheer', 'blind'];

function canv(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export function facadeAtlas() {
  seed = 424242;
  const W = COLS * TW, H = ROWS * TH;
  const col = canv(W, H), rgh = canv(W, H), bmp = canv(W, H), lit = canv(W, H);
  const c = col.getContext('2d')!, r = rgh.getContext('2d')!, b = bmp.getContext('2d')!, l = lit.getContext('2d')!;
  l.fillStyle = '#000'; l.fillRect(0, 0, W, H);

  const drawWindow = (x: number, y: number, w: number, h: number, kind: Win, st: Style, litOn: boolean) => {
    c.fillStyle = st.frame; c.fillRect(x - 5, y - 5, w + 10, h + 10);
    b.fillStyle = 'rgb(70,70,70)'; b.fillRect(x - 5, y - 5, w + 10, h + 10);
    c.fillStyle = kind === 'dark' ? '#2b3a47' : '#4d6474'; c.fillRect(x, y, w, h);
    if (kind === 'curtain') {
      c.fillStyle = '#d9c9b4'; c.fillRect(x, y, w, h);
      c.fillStyle = '#c4b097'; for (let k = 0; k < 4; k++) { c.fillRect(x + k * 5, y, 2, h); c.fillRect(x + w - 4 - k * 5, y, 2, h); }
      c.fillStyle = '#8ea3b0'; c.fillRect(x + 20, y, w - 40, h);
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x + 24, y, 6, h);
    } else if (kind === 'sheer') {
      c.fillStyle = '#cfd3d1'; c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,.35)'; for (let k = 0; k < w; k += 6) c.fillRect(x + k, y, 2, h);
    } else if (kind === 'blind') {
      c.fillStyle = '#b9b2a4'; c.fillRect(x, y, w, h * .62);
      c.fillStyle = 'rgba(0,0,0,.12)'; for (let k = 0; k < h * .62; k += 4) c.fillRect(x, y + k, w, 1.5);
      c.fillStyle = '#8b8275'; c.fillRect(x, y + h * .62 - 2, w, 3);
    } else if (kind === 'halfpanjur') {
      c.fillStyle = '#8d9a86'; c.fillRect(x, y, w, h * .45);
      c.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 0; k < h * .45; k += 5) c.fillRect(x, y + k, w, 2);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.moveTo(x + 4, y + h); c.lineTo(x + 22, y + h * .45); c.lineTo(x + 30, y + h * .45); c.lineTo(x + 12, y + h); c.fill();
    } else if (kind === 'closedpanjur') {
      c.fillStyle = '#9a9184'; c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 0; k < h; k += 5) c.fillRect(x, y + k, w, 2);
      c.fillStyle = 'rgba(255,255,255,.12)'; for (let k = 2; k < h; k += 5) c.fillRect(x, y + k, w, 1);
    } else if (kind === 'open') {
      c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.moveTo(x + 4, y + h); c.lineTo(x + w * .45, y); c.lineTo(x + w * .6, y); c.lineTo(x + w * .15, y + h); c.fill();
    }
    c.fillStyle = st.frame; c.fillRect(x + w / 2 - 1.5, y, 3, h);
    c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1.5; c.strokeRect(x, y, w, h);
    c.fillStyle = st.sill; c.fillRect(x - 8, y + h + 5, w + 16, 5);
    c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(x - 8, y + h + 10, w + 16, 7);
    b.fillStyle = 'rgb(210,210,210)'; b.fillRect(x - 8, y + h + 5, w + 16, 5);
    b.fillStyle = 'rgb(150,150,150)'; b.fillRect(x, y, w, h);
    if (kind === 'closedpanjur' || kind === 'halfpanjur') { b.fillStyle = 'rgb(165,165,165)'; for (let k = 0; k < (kind === 'closedpanjur' ? h : h * .45); k += 5) b.fillRect(x, y + k, w, 2); }
    const matte = kind === 'closedpanjur' ? 215 : kind === 'blind' || kind === 'curtain' || kind === 'sheer' ? 150 : 42;
    r.fillStyle = rgb(matte, matte, matte); r.fillRect(x, y, w, h);
    if (kind === 'halfpanjur') { r.fillStyle = 'rgb(200,200,200)'; r.fillRect(x, y, w, h * .45); }
    r.fillStyle = 'rgb(120,120,120)'; r.fillRect(x + w / 2 - 1.5, y, 3, h); r.fillRect(x - 5, y - 5, w + 10, 5); r.fillRect(x - 5, y + h, w + 10, 5); r.fillRect(x - 5, y, 5, h); r.fillRect(x + w, y, 5, h);
    if (litOn && kind !== 'closedpanjur') { l.fillStyle = kind === 'blind' || kind === 'sheer' ? '#e8c27a' : '#ffd890'; l.fillRect(x, y, w, h); l.fillStyle = '#000'; l.fillRect(x + w / 2 - 1.5, y, 3, h); if (kind === 'blind') { l.fillStyle = 'rgba(0,0,0,.45)'; l.fillRect(x, y, w, h * .62); } }
  };

  STYLES.forEach((st, vi) => {
    const ox = (vi % COLS) * TW, oy = Math.floor(vi / COLS) * TH;
    c.fillStyle = st.wall; c.fillRect(ox, oy, TW, TH);
    r.fillStyle = 'rgb(232,232,232)'; r.fillRect(ox, oy, TW, TH);
    b.fillStyle = 'rgb(150,150,150)'; b.fillRect(ox, oy, TW, TH);
    if (st.kind === 'mosaic') {
      for (let y = 0; y < TH; y += 4) for (let x = 0; x < TW; x += 4) {
        const v = rnd(); const g = 190 + v * 40, tint = rnd();
        c.fillStyle = tint < .12 ? rgb(g, g - 12, g - 30) : tint < .2 ? rgb(g - 25, g - 15, g - 10) : rgb(g, g, g - 6);
        c.fillRect(ox + x + .5, oy + y + .5, 3, 3);
        const bb = 130 + v * 40; b.fillStyle = rgb(bb, bb, bb); b.fillRect(ox + x + .5, oy + y + .5, 3, 3);
      }
    }
    if (st.kind === 'brick') {
      for (const bx of [0, TW / 2]) for (const sx of [bx + 4, bx + TW / 2 - 14]) {
        for (let y = 0; y < TH; y += 6) for (let x = 0; x < 10; x += 5) {
          const off = ((y / 6) % 2) * 2.5; c.fillStyle = rnd() < .5 ? st.accent! : '#8f4a37'; c.fillRect(ox + sx + x + off - 2, oy + y, 4.4, 5);
        }
      }
    }
    for (let i = 0; i < 2600; i++) { const x = ox + rnd() * TW, y = oy + rnd() * TH, v = rnd() < .5 ? 0 : 255; c.fillStyle = rgb(v, v, v, .05); c.fillRect(x, y, 1.5, 1.5); b.fillStyle = rgb(v, v, v, .08); b.fillRect(x, y, 1.5, 1.5); }
    for (let i = 0; i < 5; i++) { const x = ox + rnd() * TW, y = oy + rnd() * TH, rad = 20 + rnd() * 40; const gr = c.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(60,50,40,.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    // kat silmesi: her katın üstünde yatay bant (hücre 2 kat)
    for (const fy of [0, TH / 2]) {
      c.fillStyle = st.band; c.fillRect(ox, oy + fy, TW, 7);
      c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(ox, oy + fy, TW, 2);
      c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(ox, oy + fy + 7, TW, 3);
      b.fillStyle = 'rgb(185,185,185)'; b.fillRect(ox, oy + fy, TW, 7);
    }
    for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 2; fx++) {
      const kind = WINS[Math.floor(rnd() * WINS.length)];
      drawWindow(ox + fx * (TW / 2) + 40, oy + fy * (TH / 2) + 34, 48, 66, kind, st, rnd() < .45);
    }
  });

  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
  };
  return { map: mk(col, true), roughnessMap: mk(rgh, false), bumpMap: mk(bmp, false), lit: mk(lit, true) };
}

/** MeshStandardMaterial'a atlas seçimi: uv (pencere birimi, 2 birim = 1 hücre) → hücre içi tekrar + varyant hücresi. aFacade = varyant (0..5). */
export function applyFacadeAtlas(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float aFacade;\nvarying float vFacade;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFacade = aFacade;');
    const C = COLS.toFixed(1), R = ROWS.toFixed(1);
    const fn = [
      'varying float vFacade;',
      'vec2 facadeUv(vec2 uv) {',
      '  vec2 cell = vec2(mod(vFacade, ' + C + '), floor(vFacade / ' + C + '));',
      '  vec2 f = fract(uv / 2.0);',
      '  f = f * 0.985 + 0.0075;',
      '  return (vec2(cell.x, ' + R + ' - 1.0 - cell.y) + f) / vec2(' + C + ', ' + R + ');',
      '}',
      'vec2 facadeDx(vec2 uv) { return dFdx(uv / 2.0) * 0.985 / vec2(' + C + ', ' + R + ') * vec2(1.0, -1.0); }',
      'vec2 facadeDy(vec2 uv) { return dFdy(uv / 2.0) * 0.985 / vec2(' + C + ', ' + R + ') * vec2(1.0, -1.0); }',
    ].join('\n');
    shader.fragmentShader = fn + '\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n  vec4 sampledDiffuseColor = textureGrad(map, facadeUv(vMapUv), facadeDx(vMapUv), facadeDy(vMapUv));\n  diffuseColor *= sampledDiffuseColor;\n#endif')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>'.replace('texture2D( roughnessMap, vRoughnessMapUv )', 'textureGrad( roughnessMap, facadeUv(vRoughnessMapUv), facadeDx(vRoughnessMapUv), facadeDy(vRoughnessMapUv) )'))
      .replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\n  vec4 emissiveColor = textureGrad(emissiveMap, facadeUv(vEmissiveMapUv), facadeDx(vEmissiveMapUv), facadeDy(vEmissiveMapUv));\n  totalEmissiveRadiance *= emissiveColor.rgb;\n#endif')
      .replace('float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;', 'float Hll = bumpScale * textureGrad( bumpMap, facadeUv( vBumpMapUv ), facadeDx(vBumpMapUv), facadeDy(vBumpMapUv) ).x;')
      .replace('float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;', 'float dBx = bumpScale * textureGrad( bumpMap, facadeUv( vBumpMapUv + dSTdx ), facadeDx(vBumpMapUv), facadeDy(vBumpMapUv) ).x - Hll;')
      .replace('float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;', 'float dBy = bumpScale * textureGrad( bumpMap, facadeUv( vBumpMapUv + dSTdy ), facadeDx(vBumpMapUv), facadeDy(vBumpMapUv) ).x - Hll;');
  };
  m.customProgramCacheKey = () => 'facadeAtlas';
}
