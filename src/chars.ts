// Kenney "Mini Characters" (CC0, kenney.nl): 14 günlük karakter (erkek a–g, kadın a–f, işçi), eller ve ayakkabılar dahil.
// Tek GLB (meshopt), tek ortak doku/materyal. Deri ağırlıkları sert (her köşe tek kemiğe bağlı) → parçalar kemik uzayında
// ayrı geometrilere bölünür ve kalabalık için InstancedMesh ile çizilir (varyant başına 6 çizim çağrısı).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export const VARIANTS = ['male-a', 'male-b', 'male-c', 'male-d', 'male-e', 'male-f', 'male-g', 'female-a', 'female-b', 'female-c', 'female-d', 'female-e', 'female-f', 'worker'];
export const PARTS = ['leg-left', 'leg-right', 'torso', 'arm-left', 'arm-right', 'head'] as const;
/** model yüksekliği ~0.67 → insan boyu ~1.78 */
/** 18.12: 2.66 → 2.05 (Ertuğrul: "insanlar araba kadar"). Yetişkin ~1.42 m, baretli işçi ~1.69 m; VW tavanı 1.95 m */
export const CHAR_SCALE = 2.05;
/** eski ölçeğe göre oran: etiket/balon yükseklikleri için */
export const CHAR_RATIO = CHAR_SCALE / 2.66;

interface Clip { t: Float32Array; q: Float32Array[]; p: Float32Array } // q: parça sırasıyla PARTS, p: root y
export interface Variant { name: string; geo: THREE.BufferGeometry[]; bind: THREE.Vector3[]; top: number }
export interface CharLib { variants: Variant[]; mat: THREE.Material; clips: Record<string, Clip> }

let lib: CharLib | null = null; let loading: Promise<CharLib | null> | null = null;
const listeners: ((l: CharLib) => void)[] = [];
export const charLib = () => lib;
export function onChars(f: (l: CharLib) => void) { if (lib) f(lib); else listeners.push(f); }

export function loadChars(url = './assets/chars.glb') {
  if (loading) return loading;
  loading = new Promise(res => {
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(url, g => {
      try { rememberSource(g); lib = build(g); for (const f of listeners) f(lib); listeners.length = 0; res(lib); }
      catch (e) { console.warn('[chars] model hazırlanamadı, prosedürel karakterler kalır', e); res(null); }
    }, undefined, e => { console.warn('[chars] karakter modelleri yüklenemedi, prosedürel karakterler kalır', e); res(null); });
  });
  return loading;
}

function build(g: { scenes: THREE.Group[]; animations: THREE.AnimationClip[] }): CharLib {
  const variants: Variant[] = []; let mat: THREE.Material | null = null;
  for (const sc of g.scenes) {
    sc.updateMatrixWorld(true);
    const bones = new Map<string, THREE.Bone>(); const meshes: THREE.SkinnedMesh[] = [];
    sc.traverse(o => { if ((o as THREE.Bone).isBone) bones.set(o.name.replace(/_\d+$/, ''), o as THREE.Bone); if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    if (!meshes.length || PARTS.some(p => !bones.has(p))) continue;
    const bind = PARTS.map(p => bones.get(p)!.getWorldPosition(new THREE.Vector3()));
    const acc: Record<string, { p: number[]; n: number[]; u: number[]; i: number[] }> = {}; for (const p of PARTS) acc[p] = { p: [], n: [], u: [], i: [] };
    let top = 0;
    for (const m of meshes) {
      if (!mat) mat = m.material as THREE.Material;
      const geo = m.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, si = geo.attributes.skinIndex;
      const joints = m.skeleton.bones; const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: pos.count }, (_, i) => i);
      const remap = new Map<string, number>();
      for (let t = 0; t < idx.length; t += 3) {
        const jn = joints[si.getX(idx[t])].name.replace(/_\d+$/, ''); const a = acc[jn]; if (!a) continue;
        for (let k = 0; k < 3; k++) {
          const vi = idx[t + k], key = jn + vi; let ni = remap.get(key);
          if (ni === undefined) {
            const b = bind[PARTS.indexOf(jn as typeof PARTS[number])];
            ni = a.p.length / 3; remap.set(key, ni);
            a.p.push(pos.getX(vi) - b.x, pos.getY(vi) - b.y, pos.getZ(vi) - b.z); a.n.push(nor.getX(vi), nor.getY(vi), nor.getZ(vi)); a.u.push(uv.getX(vi), uv.getY(vi));
            top = Math.max(top, pos.getY(vi));
          }
          a.i.push(ni);
        }
      }
    }
    const geo = PARTS.map(p => { const a = acc[p]; const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2)); bg.setIndex(a.i); bg.computeBoundingSphere(); return bg; });
    variants.push({ name: sc.name, geo, bind, top });
  }
  if (!variants.length || !mat) throw new Error('varyant yok');
  (mat as THREE.MeshStandardMaterial).roughness = .85;
  // animasyonlar: tüm varyantlarda aynı → ilk varyantın klipleri, 12 fps örneklenmiş
  const clips: Record<string, Clip> = {};
  const first = g.scenes[0];
  for (const nm of ['idle', 'walk', 'sprint']) {
    const clip = g.animations.find(a => a.name.endsWith('|' + nm)); if (!clip) continue;
    const dur = clip.duration, N = Math.max(2, Math.round(dur * 12) + 1), t = new Float32Array(N), q: Float32Array[] = PARTS.map(() => new Float32Array(N * 4)), p = new Float32Array(N);
    const mixer = new THREE.AnimationMixer(first); const act = mixer.clipAction(clip); act.play();
    const bones = new Map<string, THREE.Object3D>(); first.traverse(o => bones.set(o.name.replace(/_\d+$/, ''), o));
    let prev = 0;
    for (let i = 0; i < N; i++) {
      const tt = dur * i / (N - 1); mixer.update(i === 0 ? 0 : tt - prev); prev = tt; t[i] = tt;
      PARTS.forEach((pn, k) => { const b = bones.get(pn)!; q[k][i * 4] = b.quaternion.x; q[k][i * 4 + 1] = b.quaternion.y; q[k][i * 4 + 2] = b.quaternion.z; q[k][i * 4 + 3] = b.quaternion.w; });
      p[i] = bones.get('root')!.position.y;
    }
    act.stop(); mixer.uncacheRoot(first);
    clips[nm] = { t, q, p };
  }
  // örnekleme bind pozunu bozmuş olabilir: ilk sahneyi sıfırla (avatarlar kendi klonlarını kullanır)
  return { variants, mat, clips };
}

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
/** klibi t anında örnekle → parça dönüşleri (PARTS sırası) ve root yüksekliği */
export function sampleClip(c: Clip, time: number, outQ: THREE.Quaternion[], loop = true) {
  const dur = c.t[c.t.length - 1]; let t = loop ? time % dur : Math.min(time, dur); if (t < 0) t += dur;
  let i = 0; while (i < c.t.length - 2 && c.t[i + 1] < t) i++;
  const f = Math.min(1, Math.max(0, (t - c.t[i]) / (c.t[i + 1] - c.t[i] || 1)));
  for (let k = 0; k < PARTS.length; k++) { const a = c.q[k]; _qa.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]); _qb.set(a[i * 4 + 4], a[i * 4 + 5], a[i * 4 + 6], a[i * 4 + 7]); outQ[k].slerpQuaternions(_qa, _qb, f); }
  return c.p[i] + (c.p[i + 1] - c.p[i]) * f;
}

/** tek karakter (oyuncu, diğer oyuncular, NPC, müşteri): iskelet klonu + AnimationMixer */
export interface CharInstance { root: THREE.Group; mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction>; bones: Record<string, THREE.Object3D>; height: number }
let srcScenes: THREE.Group[] | null = null, srcAnims: THREE.AnimationClip[] = [];
export function rememberSource(g: { scenes: THREE.Group[]; animations: THREE.AnimationClip[] }) { srcScenes = g.scenes; srcAnims = g.animations; }
export function makeChar(variant: number, apron = false): CharInstance | null {
  if (!srcScenes) return null;
  const sc = srcScenes[variant % srcScenes.length]; const root = skeletonClone(sc) as THREE.Group;
  root.scale.setScalar(CHAR_SCALE);
  if (apron) addApron(root);
  const bones: Record<string, THREE.Object3D> = {}; root.traverse(o => { bones[o.name.replace(/_\d+$/, '')] = o; if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  const mixer = new THREE.AnimationMixer(root); const actions: Record<string, THREE.AnimationAction> = {};
  for (const a of srcAnims) { const [v, nm] = a.name.split('|'); if (v !== sc.name) continue; actions[nm] = mixer.clipAction(a); }
  let top = .67; root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isMesh) { m.geometry.computeBoundingBox(); top = Math.max(top, m.geometry.boundingBox!.max.y); } });
  return { root, mixer, actions, bones, height: top * CHAR_SCALE };
}
export function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** market önlüğü (oyuncu): gövde kemiğine bağlı kırmızı önlük + askılar, tek mesh */
let apronGeo: THREE.BufferGeometry | null = null;
function addApron(root: THREE.Group) {
  if (!apronGeo) {
    const a = new THREE.BoxGeometry(.15, .17, .012); a.translate(0, .045, .083);
    const b = new THREE.BoxGeometry(.1, .07, .012); b.translate(0, .155, .07);
    const geos = [a, b]; apronGeo = mergeGeos(geos);
  }
  let torso: THREE.Object3D | null = null; root.traverse(o => { if (o.name.replace(/_\d+$/, '') === 'torso') torso = o; });
  if (!torso) return;
  const m = new THREE.Mesh(apronGeo, apronMat); m.castShadow = true; (torso as THREE.Object3D).add(m);
}
const apronMat = new THREE.MeshStandardMaterial({ color: '#c8202f', roughness: .8 });
function mergeGeos(gs: THREE.BufferGeometry[]) { const out = new THREE.BufferGeometry(); const P: number[] = [], N: number[] = []; for (const g of gs) { const n = g.index ? g.toNonIndexed() : g; P.push(...Array.from(n.attributes.position.array)); N.push(...Array.from(n.attributes.normal.array)); } out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return out; }
