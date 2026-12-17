// Meshy.ai yaya karakteri (public/assets/pedestrian.glb): 2.2k / 650 üçgenlik iki LOD, iskelet + Walking/Running animasyonu.
// Kalabalık için "vertex animation texture" (VAT): yükleme anında her poz CPU'da bir kez iskeletle şekillendirilir, konumlar
// float dokuya yazılır; tüm yayalar LOD başına TEK InstancedMesh ile çizilir (mobilde 2 çizim çağrısı). Örnek başına:
// iki kare + karışım (akıcı yürüme), gömlek / pantolon / deri / saç rengi (maske dokusuyla yalnız o bölgeler boyanır).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { NIGHT } from './city';

export const WALK_N = 24, RUN_N = 16;
export const F = { walk: 0, run: WALK_N, idle: WALK_N + RUN_N, sit: WALK_N + RUN_N + 1, waveA: WALK_N + RUN_N + 2, waveB: WALK_N + RUN_N + 3, talk: WALK_N + RUN_N + 4, phone: WALK_N + RUN_N + 5 };
const FRAMES = WALK_N + RUN_N + 6;
// maske bölgelerinin ortalama doğrusal parlaklığı (bake betiğinden): gölge/kıvrım detayı korunarak yeni renge taşınır
const MEAN = { shirt: .084, pants: .243, leather: .075, hair: .18 };
export const PED_H = 1.75;

export interface PedLod { mesh: THREE.InstancedMesh; anim: THREE.InstancedBufferAttribute; shirt: THREE.InstancedBufferAttribute; pants: THREE.InstancedBufferAttribute; leather: THREE.InstancedBufferAttribute; hair: THREE.InstancedBufferAttribute; tris: number }
export interface PedModel { lods: PedLod[]; handR: THREE.Vector3; handL: THREE.Vector3; headTop: number; headY: number; sitHip: number }

function rotWorld(b: THREE.Object3D, axis: THREE.Vector3, ang: number) {
  const wq = b.getWorldQuaternion(new THREE.Quaternion()), pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
  const nq = new THREE.Quaternion().setFromAxisAngle(axis, ang).multiply(wq); b.quaternion.copy(pq.invert().multiply(nq)); b.updateMatrixWorld(true);
}

export function loadPedModel(maxN: number): Promise<PedModel> {
  const url = new URL('assets/pedestrian.glb', document.baseURI).href;
  return new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(url, g => {
    try { res(build(g.scene, g.animations, maxN)); } catch (e) { rej(e); }
  }, undefined, rej));
}

function build(root: THREE.Object3D, clips: THREE.AnimationClip[], maxN: number): PedModel {
  const sms: THREE.SkinnedMesh[] = []; root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) sms.push(o as THREE.SkinnedMesh); });
  sms.sort((a, b) => (b.geometry.index!.count) - (a.geometry.index!.count));
  if (!sms.length) throw new Error('yaya modelinde iskelet yok');
  const bone = (n: string) => sms[0].skeleton.bones.find(b => b.name === n)!;
  const hips = bone('Hips');
  const mixer = new THREE.AnimationMixer(root);
  const walk = clips.find(c => /walk/i.test(c.name)), run = clips.find(c => /run/i.test(c.name)) ?? walk;
  const restQ = new Map(sms[0].skeleton.bones.map(b => [b, b.quaternion.clone()] as const)), restP = new Map(sms[0].skeleton.bones.map(b => [b, b.position.clone()] as const));
  const reset = () => { mixer.stopAllAction(); for (const [b, q] of restQ) b.quaternion.copy(q); for (const [b, p] of restP) b.position.copy(p); root.updateMatrixWorld(true); };
  const pose = (clip: THREE.AnimationClip | undefined, t: number) => { reset(); if (clip) { const a = mixer.clipAction(clip); a.reset().play(); mixer.setTime(t); } root.updateMatrixWorld(true); };
  // ölçek: dinlenme pozunda boy 1.75 m, ayak y=0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true); const k = PED_H / (box.max.y - box.min.y), y0 = box.min.y;
  const cap = (sm: THREE.SkinnedMesh, P: Float32Array, N: Float32Array, row: number, hx: number, hz: number, dy = 0) => {
    sm.skeleton.update(); const bm = sm.skeleton.boneMatrices!, geo = sm.geometry, pos = geo.attributes.position, nrm = geo.attributes.normal, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    const n = pos.count, m = new THREE.Matrix4(), acc = new THREE.Matrix4(), v = new THREE.Vector3(), nn = new THREE.Vector3(), W = new THREE.Matrix4().copy(sm.matrixWorld).multiply(sm.bindMatrixInverse), nm = new THREE.Matrix3();
    for (let i = 0; i < n; i++) {
      acc.elements.fill(0);
      for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (!w) continue; m.fromArray(bm, si.getComponent(i, j) * 16); for (let e = 0; e < 16; e++) acc.elements[e] += m.elements[e] * w; }
      acc.premultiply(W).multiply(sm.bindMatrix);
      v.fromBufferAttribute(pos, i).applyMatrix4(acc); nm.getNormalMatrix(acc); nn.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
      const o = (row * n + i) * 4; P[o] = (v.x - hx) * k; P[o + 1] = (v.y - y0) * k + dy; P[o + 2] = (v.z - hz) * k; P[o + 3] = 1; N[o] = nn.x; N[o + 1] = nn.y; N[o + 2] = nn.z; N[o + 3] = 0;
    }
  };
  const hipsW = () => hips.getWorldPosition(new THREE.Vector3());
  // dinlenme kalça konumu (kök hareketini sıfırlamak için)
  pose(undefined, 0); const h0 = hipsW();
  // poz listesi: [klip, zaman, özel ayar]
  type PoseFn = () => void;
  const rows: PoseFn[] = [];
  for (let i = 0; i < WALK_N; i++) rows.push(() => pose(walk, (walk?.duration ?? 1) * i / WALK_N));
  for (let i = 0; i < RUN_N; i++) rows.push(() => pose(run, (run?.duration ?? 1) * i / RUN_N));
  // ayakta durma: yürüyüşte bacakların en yakın olduğu kare, kollar yana indirilmiş
  let idleT = 0, best = 1e9; const lf = bone('LeftFoot'), rf = bone('RightFoot');
  for (let i = 0; i < 32; i++) { const t = (walk?.duration ?? 1) * i / 32; pose(walk, t); const d = lf.getWorldPosition(new THREE.Vector3()).distanceTo(rf.getWorldPosition(new THREE.Vector3())); if (d < best) { best = d; idleT = t; } }
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  const idle = () => { pose(walk, idleT); for (const s of ['Left', 'Right']) { const arm = bone(s + 'Arm'), fa = bone(s + 'ForeArm'); // kolu dikey aşağı çek
      const sp = arm.getWorldPosition(new THREE.Vector3()), ep = fa.getWorldPosition(new THREE.Vector3()), cur = ep.clone().sub(sp).normalize(), want = new THREE.Vector3(Math.sign(sp.x - hipsW().x) * .16, -1, .04).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(cur, want), wq = arm.getWorldQuaternion(new THREE.Quaternion()), pq = arm.parent!.getWorldQuaternion(new THREE.Quaternion());
      arm.quaternion.copy(pq.invert().multiply(q.multiply(wq))); arm.updateMatrixWorld(true); } };
  rows.push(idle);
  // oturma: uyluklar öne, dizler aşağı
  rows.push(() => { idle(); for (const s of ['Left', 'Right']) { const up = bone(s + 'UpLeg'), lg = bone(s + 'Leg'); const hz = up.getWorldPosition(new THREE.Vector3()).z;
      rotWorld(up, X, -1.45); if (lg.getWorldPosition(new THREE.Vector3()).z < hz) rotWorld(up, X, 2.9);
      const kz = lg.getWorldPosition(new THREE.Vector3()), ft = bone(s + 'Foot'); rotWorld(lg, X, 1.45); if (ft.getWorldPosition(new THREE.Vector3()).y > kz.y) rotWorld(lg, X, -2.9); } });
  // el sallama (iki uç; aralarında karıştırılır)
  const wave = (a: number) => () => { idle(); const s = 'Right', arm = bone(s + 'Arm'), hand = bone(s + 'Hand'), head = bone('Head');
    rotWorld(arm, Z, a); if (hand.getWorldPosition(new THREE.Vector3()).y < head.getWorldPosition(new THREE.Vector3()).y) rotWorld(arm, Z, -2 * a); rotWorld(bone(s + 'ForeArm'), Z, a > 0 ? .25 : -.25); };
  rows.push(wave(2.6), wave(2.1));
  // konuşma jesti: sağ kol öne
  rows.push(() => { idle(); const arm = bone('RightArm'), hand = bone('RightHand'); const z0 = hand.getWorldPosition(new THREE.Vector3()).z; rotWorld(arm, X, -.9); if (hand.getWorldPosition(new THREE.Vector3()).z < z0) rotWorld(arm, X, 1.8); });
  // telefona bakma: ön kol yukarı, el göğüs önünde
  rows.push(() => { idle(); const arm = bone('RightArm'), fa = bone('RightForeArm'), hand = bone('RightHand'); const z0 = hand.getWorldPosition(new THREE.Vector3()).z; rotWorld(arm, X, -.35); if (hand.getWorldPosition(new THREE.Vector3()).z < z0) rotWorld(arm, X, .7);
    const y0h = hand.getWorldPosition(new THREE.Vector3()).y; rotWorld(fa, X, -1.7); if (hand.getWorldPosition(new THREE.Vector3()).y < y0h) rotWorld(fa, X, 3.4); });
  if (rows.length !== FRAMES) throw new Error('poz sayısı');
  const lods: PedLod[] = []; let handR = new THREE.Vector3(), handL = new THREE.Vector3(), headTop = PED_H, headY = 1.4, sitHip = .56;
  for (const sm of sms.slice(0, 2)) {
    const n = sm.geometry.attributes.position.count, P = new Float32Array(n * FRAMES * 4), N = new Float32Array(n * FRAMES * 4);
    rows.forEach((fn, r) => {
      fn(); const hp = hipsW(); const isRun = r >= F.run && r < F.idle;
      // kök hareketi: kalçanın yatay kayması sıfırlanır (yalnız ileri/geri; yanal salınım kalır)
      let dy = 0; if (r === F.sit) { dy = sitHip - (hp.y - y0) * k; }
      cap(sm, P, N, r, h0.x, isRun || r < F.run ? hp.z : h0.z, dy);
      if (sm === sms[0] && r === F.idle) { const rh = bone('RightHand').getWorldPosition(new THREE.Vector3()), lh = bone('LeftHand').getWorldPosition(new THREE.Vector3()), hd = bone('Head').getWorldPosition(new THREE.Vector3());
        handR.set((rh.x - h0.x) * k, (rh.y - y0) * k, (rh.z - h0.z) * k); handL.set((lh.x - h0.x) * k, (lh.y - y0) * k, (lh.z - h0.z) * k); headY = (hd.y - y0) * k; }
    });
    const mkTex = (a: Float32Array) => { const t = new THREE.DataTexture(a, n, FRAMES, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
    const vatP = mkTex(P), vatN = mkTex(N);
    const geo = new THREE.BufferGeometry(); geo.setIndex(sm.geometry.index); geo.setAttribute('position', sm.geometry.attributes.position); geo.setAttribute('normal', sm.geometry.attributes.normal); geo.setAttribute('uv', sm.geometry.attributes.uv);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
    const src = sm.material as THREE.MeshStandardMaterial; const map = src.map!, mask = src.emissiveMap!; mask.colorSpace = THREE.NoColorSpace; mask.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map, roughness: .82, metalness: 0, emissive: '#ffffff', emissiveIntensity: 0, side: THREE.DoubleSide });
    mat.userData.day = .42; mat.userData.base = .3; NIGHT.mats.push(mat); // Meshy aslında taban dokuyu emissive olarak da veriyor: gündüz de hafif ışıma
    mat.onBeforeCompile = sh => {
      sh.uniforms.vatP = { value: vatP }; sh.uniforms.vatN = { value: vatN }; sh.uniforms.pedMask = { value: mask };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform highp sampler2D vatP; uniform highp sampler2D vatN;
attribute vec3 aAnim; attribute vec3 aShirt; attribute vec3 aPants; attribute vec3 aLeather; attribute vec3 aHair;
varying vec3 vShirt; varying vec3 vPants; varying vec3 vLeather; varying vec3 vHair;`)
        .replace('#include <beginnormal_vertex>', `ivec2 ta = ivec2(gl_VertexID, int(aAnim.x)), tb = ivec2(gl_VertexID, int(aAnim.y));
vec3 objectNormal = normalize(mix(texelFetch(vatN, ta, 0).xyz, texelFetch(vatN, tb, 0).xyz, aAnim.z));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`)
        .replace('#include <begin_vertex>', `vec3 transformed = mix(texelFetch(vatP, ta, 0).xyz, texelFetch(vatP, tb, 0).xyz, aAnim.z);
vShirt = aShirt; vPants = aPants; vLeather = aLeather; vHair = aHair;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D pedMask; varying vec3 vShirt; varying vec3 vPants; varying vec3 vLeather; varying vec3 vHair;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{ vec4 mk = texture2D(pedMask, vMapUv); float L = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
  vec3 c = diffuseColor.rgb;
  c = mix(c, vShirt * clamp(L / ${MEAN.shirt.toFixed(3)}, .25, 2.2), mk.r);
  c = mix(c, vPants * clamp(L / ${MEAN.pants.toFixed(3)}, .25, 1.8), mk.g);
  c = mix(c, vLeather * clamp(L / ${MEAN.leather.toFixed(3)}, .25, 2.2), mk.b);
  c = mix(c, vHair * clamp(L / ${MEAN.hair.toFixed(3)}, .3, 1.9), mk.a);
  diffuseColor.rgb = c; }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;');
    };
    mat.customProgramCacheKey = () => 'pedvat';
    const ia = (k2: number) => new THREE.InstancedBufferAttribute(new Float32Array(maxN * k2), k2).setUsage(THREE.DynamicDrawUsage);
    const anim = ia(3), shirt = ia(3), pants = ia(3), leather = ia(3), hair = ia(3);
    geo.setAttribute('aAnim', anim); geo.setAttribute('aShirt', shirt); geo.setAttribute('aPants', pants); geo.setAttribute('aLeather', leather); geo.setAttribute('aHair', hair);
    const mesh = new THREE.InstancedMesh(geo, mat, maxN); mesh.frustumCulled = false; mesh.count = 0; mesh.castShadow = false; mesh.receiveShadow = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    lods.push({ mesh, anim, shirt, pants, leather, hair, tris: geo.index!.count / 3 });
  }
  reset();
  headTop = PED_H;
  return { lods, handR, handL, headTop, headY, sitHip };
}
