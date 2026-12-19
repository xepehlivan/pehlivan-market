// 4. adım (19.12): statik sahne nesnelerini çizim çağrısı azaltmak için birleştir / örnekle.
// - Dünya ağaçları (gövde + taç) iki InstancedMesh olur (taç rengi instanceColor ile korunur).
// - Doğrudan sahneye eklenmiş, dokusuz, opak MeshStandardMaterial'lı statik küçük nesneler (kutular, kasalar, direkler…)
//   malzeme özellikleri + gölge bayrakları aynı olanlarla, 150 m'lik uzamsal hücrelerde tek geometride birleştirilir (renk vertex color'a taşınır).
// Görünümü değişebilen / hareket eden nesneler dışarıda bırakılır: kapı panelleri, facadeHide, marketUpper, gece malzemeleri (NIGHT), şeffaflar.
// Kamera çarpışması için kullanılan blockers listesindeki nesneler sahnede görünmez olarak kalır (ışın testi görünmezliği dikkate almaz), çizilmez.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NIGHT } from './city';
import type { World } from './world';

const CELL = 150;

export function batchStatic(world: World) {
  const scene = world.scene;
  scene.updateMatrixWorld(true);
  const stats = { trees: 0, merged: 0, batches: 0, hiddenBlockers: 0 };

  // ---------- ağaçlar ----------
  const trunks: THREE.Mesh[] = [], leaves: THREE.Mesh[] = [];
  for (const o of scene.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) continue;
    const g = m.geometry as THREE.CylinderGeometry & THREE.IcosahedronGeometry;
    if (g.type === 'CylinderGeometry' && g.parameters.radialSegments === 7 && g.parameters.height === 1.8 && (m.material as THREE.MeshStandardMaterial).color.getHexString() === '6b4a2e') trunks.push(m);
    else if (g.type === 'IcosahedronGeometry' && g.parameters.radius === 1.2 && g.parameters.detail === 1) leaves.push(m);
  }
  const TCELL = 120;
  const inst = (list: THREE.Mesh[], colorize: boolean) => {
    if (list.length < 2) return;
    // 120 m'lik hücrelere böl: görüş alanı / gölge kamerası dışındaki hücreler tek tek elenir (tüm ağaçlar tek InstancedMesh olsaydı hep çizilirdi)
    const cells = new Map<string, THREE.Mesh[]>();
    for (const m of list) { const k = Math.floor(m.position.x / TCELL) + ',' + Math.floor(m.position.z / TCELL); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(m); }
    for (const group of cells.values()) {
      const src = group[0];
      const mat = (src.material as THREE.MeshStandardMaterial).clone();
      if (colorize) mat.color.set('#ffffff');
      const im = new THREE.InstancedMesh(src.geometry, mat, group.length);
      const c = new THREE.Color();
      group.forEach((m, i) => { m.updateMatrix(); im.setMatrixAt(i, m.matrix); if (colorize) im.setColorAt(i, c.copy((m.material as THREE.MeshStandardMaterial).color)); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = group.some(m => m.castShadow); im.receiveShadow = group.some(m => m.receiveShadow);
      im.computeBoundingSphere();
      im.name = colorize ? 'treesCrown' : 'treesTrunk';
      scene.add(im);
    }
    for (const m of list) scene.remove(m);
    stats.trees += list.length;
  };
  inst(trunks, false); inst(leaves, true);

  // ---------- statik küçük nesneler ----------
  const exclude = new Set<THREE.Object3D>();
  for (const d of world.doors) for (const p of d.panels) exclude.add(p.mesh);
  for (const o of world.facadeHide) exclude.add(o);
  exclude.add(world.marketUpper);
  const blockers = new Set<THREE.Object3D>(world.blockers);
  const night = new Set<THREE.Material>(NIGHT.mats);
  type Item = { m: THREE.Mesh; key: string };
  const groups = new Map<string, Item[]>();
  for (const o of scene.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible || exclude.has(m)) continue;
    if (Array.isArray(m.material) || m.children.length) continue;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat.type !== 'MeshStandardMaterial' || mat.map || mat.transparent || mat.vertexColors || night.has(mat) || mat.alphaTest > 0) continue;
    if (m.geometry.type === 'BufferGeometry' && !m.geometry.index && m.geometry.attributes.position.count > 3000) continue;
    if ((m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) continue;
    m.geometry.computeBoundingSphere();
    const r = (m.geometry.boundingSphere?.radius ?? 0) * m.matrixWorld.getMaxScaleOnAxis();
    if (r > 30) continue; // büyük birleşik yüzeyler olduğu gibi kalsın
    const cx = Math.floor(m.matrixWorld.elements[12] / CELL), cz = Math.floor(m.matrixWorld.elements[14] / CELL);
    const key = [cx, cz, mat.roughness, mat.metalness, mat.side, mat.flatShading, mat.emissive.getHexString(), mat.emissiveIntensity, mat.envMap ? 1 : 0, mat.envMapIntensity, m.castShadow ? 1 : 0, m.receiveShadow ? 1 : 0, m.renderOrder, mat.polygonOffset ? `${mat.polygonOffsetFactor}/${mat.polygonOffsetUnits}` : '0', mat.depthWrite ? 1 : 0].join('|');
    let a = groups.get(key); if (!a) groups.set(key, a = []);
    a.push({ m, key });
  }
  const col = new THREE.Color();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const { m } of list) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(m.matrixWorld);
      col.copy((m.material as THREE.MeshStandardMaterial).color);
      const n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
      g.clearGroups();
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const src = list[0].m, sm = src.material as THREE.MeshStandardMaterial;
    const mat = sm.clone(); mat.color.set('#ffffff'); mat.vertexColors = true;
    if (sm.envMap) mat.envMap = sm.envMap;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow; mesh.renderOrder = src.renderOrder;
    mesh.name = 'batchedStatic';
    scene.add(mesh); stats.batches++;
    for (const { m } of list) {
      stats.merged++;
      if (blockers.has(m)) { m.visible = false; stats.hiddenBlockers++; }
      else scene.remove(m);
    }
  }

  // ---------- bulutlar: her bulutun parçaları tek mesh ----------
  let clouds = 0;
  for (const g of scene.children) {
    if (!(g as THREE.Group).isGroup || g.children.length < 2 || !g.children.every(c => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).material === (g.children[0] as THREE.Mesh).material && ((c as THREE.Mesh).material as THREE.Material).type === 'MeshBasicMaterial' && c.children.length === 0)) continue;
    const mat = (g.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
    if (!mat.transparent || mat.fog !== false) continue;
    g.updateMatrixWorld(true);
    const geos = g.children.map(c => { const mm = c as THREE.Mesh; mm.updateMatrix(); const q = mm.geometry.index ? mm.geometry.toNonIndexed() : mm.geometry.clone(); q.applyMatrix4(mm.matrix); return q; });
    const merged = mergeGeometries(geos, false); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat); mesh.name = 'cloudMerged';
    for (const c of [...g.children]) g.remove(c);
    g.add(mesh); clouds++;
  }
  console.info('[batch] ağaç parçası', stats.trees, 'birleşen nesne', stats.merged, 'grup', stats.batches, 'gizli blocker', stats.hiddenBlockers, 'bulut', clouds);
}
