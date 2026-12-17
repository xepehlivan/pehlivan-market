// Görev / teslimat noktalarında gerçekten bekleyen kişiler (Ayşe Teyze, Halcı Rıza Amca, Pompacı Yusuf Abi…)
// Kaldırımda, yolun hemen kenarında dururlar; oyuncu yaklaşınca dönüp el sallarlar.
import * as THREE from 'three';
import { Avatar, type AvatarOpts } from './avatar';
import { GEO } from './city';
import { drivableAt } from './drivable';
import type { World } from './world';

export interface Local { name: string; x: number; z: number; ry: number; av: Avatar; dyn: boolean; col: number }
/** hedefin yanındaki yolun kaldırımında, yola bakan boş bir nokta */
export function curbSpot(world: World, x: number, z: number, shift = 0): { x: number; z: number; ry: number } {
  let best: { px: number; pz: number; dx: number; dz: number; hw: number } | null = null, bd = 1e9;
  for (const r of GEO.roads) for (let i = 1; i < r.p.length; i++) {
    const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]; const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)); const px = ax + ex * t, pz = az + ez * t, d = Math.hypot(px - x, pz - z);
    if (d < bd) { bd = d; const l = Math.sqrt(l2); best = { px, pz, dx: ex / l, dz: ez / l, hw: r.w / 2 }; }
  }
  if (!best || bd > 25) return { x, z, ry: 0 };
  const { px, pz, dx, dz, hw } = best, nx = -dz, nz = dx;
  // hedef yolun hangi tarafındaysa önce o taraf
  const side0 = (x - px) * nx + (z - pz) * nz >= 0 ? 1 : -1;
  for (const off of [hw + 1.7, hw + 2.3, hw + 1.3]) for (const t of [shift, shift + 2, shift - 2, shift + 4, shift - 4]) for (const sd of [side0, -side0]) {
    const cx = px + dx * t + nx * off * sd, cz = pz + dz * t + nz * off * sd;
    if (drivableAt(cx, cz) || world.polys.solidAt(cx, 1, cz) || world.polys.solidAt(cx - nx * sd * .6, 1, cz - nz * sd * .6) || world.blocked(cx, cz, .35)) continue;
    return { x: cx, z: cz, ry: Math.atan2(-nx * sd, -nz * sd) };
  }
  return { x: px + nx * (hw + 1.7) * side0, z: pz + nz * (hw + 1.7) * side0, ry: Math.atan2(-nx * side0, -nz * side0) };
}

export class Locals {
  list: Local[] = [];
  private receiver: Local | null = null;
  constructor(private scene: THREE.Scene, private world: World) {}
  add(name: string, role: string, x: number, z: number, ry: number, o: Omit<AvatarOpts, 'name' | 'rank'>, color = '#ffd23f', dyn = false) {
    const av = new Avatar({ apron: false, ...o, name, rank: role, rankColor: color });
    av.group.position.set(x, 0, z); av.group.rotation.y = ry; this.scene.add(av.group);
    const col = this.world.colliders.push({ minX: x - .3, maxX: x + .3, minZ: z - .3, maxZ: z + .3 }) - 1;
    const l: Local = { name, x, z, ry, av, dyn, col }; this.list.push(l); return l;
  }
  /** yolun kenarına otomatik yerleştir */
  addAtCurb(name: string, role: string, x: number, z: number, o: Omit<AvatarOpts, 'name' | 'rank'>, color?: string, shift = 0, dyn = false) {
    const s = curbSpot(this.world, x, z, shift); return this.add(name, role, s.x, s.z, s.ry, o, color, dyn);
  }
  byName(name: string) { return this.list.find(l => l.name === name) ?? null; }
  /** serbest teslimatlarda siparişi veren kişi hedefte belirir (aynı isimli sabit kişi zaten oradaysa gerekmez) */
  setReceiver(name: string | null, x = 0, z = 0) {
    if (this.receiver && (!name || this.receiver.name !== name || Math.hypot(this.receiver.x - x, this.receiver.z - z) > 30)) this.removeLocal(this.receiver), this.receiver = null;
    if (!name || this.receiver) return;
    const st = this.list.find(l => !l.dyn && l.name === name && Math.hypot(l.x - x, l.z - z) < 25); if (st) return;
    const busy = this.list.some(l => Math.hypot(l.x - x, l.z - z) < 12);
    const looks: Omit<AvatarOpts, 'name' | 'rank'>[] = [{ shirt: '#5b7083', cap: '#3d3d3d', bag: '#e9c46a' }, { shirt: '#b5838d', scarf: '#f4a261', bag: '#2a9d8f' }, { shirt: '#f1faee', apron: true, apronColor: '#457b9d', noCap: true, hair: '#2b2b2b' }, { shirt: '#6d4c41', cap: '#222' }, { shirt: '#ffffff', apron: true, apronColor: '#e9c46a', cap: '#ffffff' }, { shirt: '#ffffff', noCap: true, hair: '#4a3020', bag: '#2a9d8f' }];
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    this.receiver = this.addAtCurb(name, '📦 Sipariş bekliyor', x, z, looks[h % looks.length], '#ffd23f', busy ? 4 : 0, true);
  }
  /** teslimat bitince sevinç */
  thank(name: string) { const l = this.list.find(q => q.name === name); if (l) l.av.showEmote('😊'); }
  private removeLocal(l: Local) {
    l.av.dispose(); this.list = this.list.filter(q => q !== l);
    const c = this.world.colliders[l.col]; if (c) { c.minX = c.maxX = c.minZ = c.maxZ = 1e6; }
  }
  update(dt: number, px: number, pz: number, outside: boolean) {
    for (const l of this.list) {
      const g = l.av.group, d = Math.hypot(px - l.x, pz - l.z);
      g.visible = outside && d < 220; if (!g.visible) continue;
      const want = d < 16 ? Math.atan2(px - l.x, pz - l.z) : l.ry;
      let r = want - g.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); g.rotation.y += r * Math.min(1, dt * 3);
      l.av.waving = d < 24 && d > 2.2; l.av.plateVisible = d < 90;
      l.av.animate(dt, 0, false);
    }
  }
}
