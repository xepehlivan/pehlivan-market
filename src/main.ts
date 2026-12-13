import './styles.css';
import * as THREE from 'three';
import { World, isInsideMarket, mat } from './world';
import { Avatar, Npc } from './avatar';
import { Net, localPlayers, type PosMsg, type PresenceMeta, type NetMode, type ConnState } from './net';
import { Audio } from './audio';
import { Vehicle, VEH_NAMES } from './vehicles';
import { custOf, activeSlots, scoreToPoints, type Scenario } from './customers';
import { cityMapCanvas, GEO } from './city';
import { TASKS, TASK_BY_ID, CATEGORY_META, HELPS, HELP_COOLDOWN, MAX_ACTIVE, RANKS, rankOf, keyOf, today, fmt, esc, blankPlayer, taskDuration, type PlayerData, type Task, type Category } from './data';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
// Mobil düzen: dokunmatik cihaz ya da dar ekran. Masaüstü düzeni değişmez.
const isMobileUI = () => isTouch || innerWidth < 820;
function applyLayout() { const b = document.body; b.classList.toggle('mobile', isMobileUI()); b.classList.toggle('landscape', innerWidth > innerHeight); }
applyLayout();

// ---------- Render & sahne ----------
const canvas = $<HTMLCanvasElement>('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const world = new World();
const scene = world.scene;
const camera = new THREE.PerspectiveCamera(60, 1, .2, 2000);
const audio = new Audio();
world.onDoor = () => audio.play('door');

function resize() { applyLayout(); const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------- Durum ----------
const players = new Map<string, PlayerData>();
let me: PlayerData | null = null;
let online: PresenceMeta[] = [];
let tab: 'tasks' | 'board' | 'players' | 'log' = 'tasks';
const hero = new Avatar({ shirt: '#f2f2f2', cap: '#c8202f' });
hero.group.visible = false; scene.add(hero.group);
const P = hero.group.position;
let heroSpeed = 0, working: { id: string } | null = null, helpJob: { id: string; t: number } | null = null;
const helpCd: Record<string, number> = JSON.parse(localStorage.getItem('pm3_help') || '{}');

// ---------- Ağ ----------
interface Peer { av: Avatar; buf: { at: number; x: number; z: number; ry: number; s: number; w: number }[]; meta?: PresenceMeta; last: number; task: string }
const peers = new Map<string, Peer>();
const net = new Net({
  rows(rows) { players.clear(); for (const r of rows) players.set(r.id, r); renderAll(); renderKnown(); },
  row(r) { if (me && r.id === me.id) return; players.set(r.id, r); syncPeers(); renderPanelSoon(); },
  pos(m) { onPos(m); },
  emote(id, e) { const p = peers.get(id); if (p) { p.av.showEmote(e); audio.play('emote'); } },
  presence(list) { online = list; syncPeers(); renderPanelSoon(); $('onlineCount').textContent = String(Math.max(1, list.length)); },
  status(text, _mode: NetMode) { $('connStatus').textContent = text; },
  conn(s) { onConn(s); },
  peerJoined() { forcePos = true; for (const v of vehicles) if (v.lastBy === me?.id && !driving) sendVeh(v, ''); },
  ev(k, d) { onEv(k, d); },
});
let forcePos = false, wasConnected = false;
function onConn(s: ConnState) {
  $('connDot').className = 'dot ' + s;
  const bar = $('connBar'), txt = { connecting: 'Bağlanıyor…', disconnected: 'Bağlantı yok · yeniden deneniyor', offline: 'Çevrimdışı', connected: '' }[s];
  bar.textContent = txt; bar.className = s === 'connected' ? 'hide' : s === 'connecting' ? 'wait' : 'off';
  $('btnOnline').title = { connecting: 'Bağlanıyor…', disconnected: 'Bağlantı yok', offline: 'Çevrimdışı mod', connected: 'Bağlı · çevrimiçi oyuncular' }[s];
  if (s === 'connected') { if (me && wasConnected === false && hadDrop) toast('✅ Bağlantı yeniden kuruldu'); wasConnected = true; hadDrop = false; forcePos = true; }
  else if (s === 'disconnected' && wasConnected) { wasConnected = false; hadDrop = true; if (me) toast('📡 Bağlantı koptu, yeniden bağlanılıyor…'); }
}
let hadDrop = false;
function peerFor(id: string) {
  let p = peers.get(id);
  if (!p) {
    const row = players.get(id), meta = online.find(o => o.id === id);
    const color = meta?.color ?? row?.color ?? '#3a86ff';
    const av = new Avatar({ shirt: color, cap: color, skin: ['#e9b48f', '#c98f6c', '#f1c9a5', '#a8714f'][id.length % 4], name: meta?.name ?? row?.name ?? id, rank: meta?.rank ?? rankOf(row?.points ?? 0).rank.name, rankColor: rankOf(meta?.points ?? row?.points ?? 0).rank.color });
    scene.add(av.group); p = { av, buf: [], meta, last: performance.now(), task: '' }; peers.set(id, p);
  }
  return p;
}
function onPos(m: PosMsg) {
  if (!me || m.id === me.id) return;
  const p = peerFor(m.id), now = performance.now();
  if (!p.buf.length) p.av.group.position.set(m.x, m.y, m.z);
  p.buf.push({ at: now, x: m.x, z: m.z, ry: m.ry, s: m.s, w: m.w }); if (p.buf.length > 20) p.buf.shift();
  p.last = now; p.task = m.t;
}
function syncPeers() {
  const ids = new Set(online.map(o => o.id));
  for (const o of online) {
    if (!me || o.id === me.id) continue;
    // Konum yayını gelene dek son kayıtlı konumdan avatar oluştur (hareketsiz oyuncu da görünsün).
    let p = peers.get(o.id);
    if (!p) { const row = players.get(o.id); if (row?.pos) { p = peerFor(o.id); p.av.group.position.set(row.pos.x, 0, row.pos.z); p.av.group.rotation.y = row.pos.ry; } }
    if (p) { p.meta = o; const r = rankOf(o.points); p.av.setPlate(o.name, r.rank.name, r.rank.color); } }
  for (const [id, p] of peers) if (!ids.has(id)) { p.av.dispose(); peers.delete(id); }
}
const INTERP = 140;
function updatePeers(dt: number) {
  const now = performance.now(), rt = now - INTERP;
  for (const [id, p] of peers) {
    if (now - p.last > 12000 && !online.some(o => o.id === id)) { p.av.dispose(); peers.delete(id); continue; }
    const b = p.buf, g = p.av.group; if (!b.length) continue;
    let x = b[b.length - 1].x, z = b[b.length - 1].z, ry = b[b.length - 1].ry;
    for (let i = b.length - 1; i > 0; i--) if (b[i - 1].at <= rt && b[i].at >= rt) {
      const a = b[i - 1], c = b[i], u = (rt - a.at) / Math.max(1, c.at - a.at);
      x = a.x + (c.x - a.x) * u; z = a.z + (c.z - a.z) * u; let d = c.ry - a.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); ry = a.ry + d * u; break;
    }
    const ox = g.position.x, oz = g.position.z;
    if (Math.hypot(x - ox, z - oz) > 8) g.position.set(x, 0, z); else { g.position.x += (x - ox) * Math.min(1, dt * 14); g.position.z += (z - oz) * Math.min(1, dt * 14); }
    let d = ry - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * Math.min(1, dt * 12);
    const sp = Math.hypot(g.position.x - ox, g.position.z - oz) / Math.max(dt, 1e-3);
    p.av.animate(dt, sp, !!b[b.length - 1].w);
  }
}

// ---------- NPC'ler ----------
const npcs: Npc[] = [];
const shirts = ['#3a86ff', '#ff006e', '#8338ec', '#06d6a0', '#fb8500', '#118ab2', '#e9c46a', '#6d4c41'];
const inside: [number, number][] = [[-4, 4], [-4, -7], [0, -7], [0, 3.8], [4, 3.8], [4, -7], [-8.4, -7], [-8.4, 3]];
for (let i = 0; i < 3; i++) npcs.push(new Npc(i % 2 ? [...inside].reverse() : inside, { shirt: shirts[i], cap: '#333', apron: false, basket: true, skin: ['#c98f6c', '#f1c9a5', '#e9b48f'][i] }, 1.1, scene));
const sidewalks: [number, number][][] = [];
{ const near = GEO.roads.filter(r => r.w <= 8 && r.p.length >= 2 && r.p.some(([x, z]) => Math.hypot(x, z) < 160)); for (let i = 0; i < Math.min(12, near.length); i++) { const r = near[(i * 5) % near.length]; const off = r.w / 2 + .6; const pts = r.p.map(([x, z], j) => { const q = r.p[Math.min(j + 1, r.p.length - 1)], o = r.p[Math.max(j - 1, 0)]; let dx = q[0] - o[0], dz = q[1] - o[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; return [x - dz * off, z + dx * off] as [number, number]; }); sidewalks.push([...pts, ...pts.slice(1, -1).reverse()]); } }
sidewalks.forEach((p, i) => { npcs.push(new Npc(p, { shirt: shirts[(i + 3) % shirts.length], cap: shirts[i % shirts.length], apron: false, skin: ['#c98f6c', '#f1c9a5', '#e9b48f', '#a8714f'][i % 4] }, 1.3 + (i % 3) * .2, scene)); });

// ---------- Kapı geçişi: iç / dış bölge ----------
type Zone = 'in' | 'out';
const zoneOf = (x: number, z: number): Zone => isInsideMarket(x, z) ? 'in' : 'out';
let zone: Zone = 'out', fading = false, snapCam = true, doorCd = 0;
interface Door { name: string; auto: boolean; out: { x: number; z: number }; inn: { x: number; z: number }; toIn: { x: number; z: number; ry: number; yaw: number }; toOut: { x: number; z: number; ry: number; yaw: number }; w: number }
const DOORS: Door[] = [
  { name: 'Ön kapı', auto: true, out: { x: 0, z: 10.9 }, inn: { x: 0, z: 9.1 }, toIn: { x: 0, z: 7.2, ry: Math.PI, yaw: 0 }, toOut: { x: 0, z: 14, ry: 0, yaw: Math.PI }, w: 1.8 },
  { name: 'Depo kapısı', auto: false, out: { x: 11.5, z: -10.8 }, inn: { x: 11.5, z: -9.4 }, toIn: { x: 11.5, z: -7.2, ry: 0, yaw: Math.PI }, toOut: { x: 11.5, z: -13.6, ry: Math.PI, yaw: 0 }, w: 1.4 },
];
function nearDoor(r = 1.7): { d: Door; dist: number } | null {
  let best: { d: Door; dist: number } | null = null;
  for (const d of DOORS) { const p = zone === 'out' ? d.out : d.inn; const dist = Math.hypot(P.x - p.x, P.z - p.z); if (dist < r && (!best || dist < best.dist)) best = { d, dist }; }
  return best;
}
function passDoor(d: Door) {
  if (fading || !me || driving) return; fading = true; working = null; doorCd = 1.2;
  const to = zone === 'out' ? d.toIn : d.toOut; const nz: Zone = zone === 'out' ? 'in' : 'out';
  const f = $('fade'); f.classList.remove('out'); f.classList.add('on'); audio.play('door');
  setTimeout(() => {
    P.set(to.x, 0, to.z); hero.group.rotation.y = to.ry; yaw = to.yaw; pitch = nz === 'in' ? .5 : .3; zone = nz; snapCam = true; heroSpeed = 0; forcePos = true;
    for (const k in keys) keys[k] = false; joy = { x: 0, y: 0, full: false };
    persist(true); computeTargets();
    setTimeout(() => { f.classList.add('out'); f.classList.remove('on'); setTimeout(() => { fading = false; }, 150); }, 140);
  }, 230);
}
/** hedef başka bölgedeyse oku kapıya çevir */
function goalPoint(gx: number, gz: number): { x: number; z: number; door: boolean } {
  if (zoneOf(gx, gz) === zone) return { x: gx, z: gz, door: false };
  let best = DOORS[0], bc = 1e9;
  for (const d of DOORS) { const p = zone === 'out' ? d.out : d.inn; const q = zone === 'out' ? d.inn : d.out; const c = Math.hypot(p.x - P.x, p.z - P.z) + Math.hypot(q.x - gx, q.z - gz); if (c < bc) { bc = c; best = d; } }
  const p = zone === 'out' ? best.out : best.inn; return { x: p.x, z: p.z, door: true };
}

// ---------- Araçlar (Orhan Sk. karşısındaki toprak otopark, burnu markete dönük) ----------
const vehicles: Vehicle[] = [];
const vw = new Vehicle('vw', true, scene); vw.place(-7.8, 24.6, Math.PI);
const tucson = new Vehicle('tucson', false, scene); tucson.place(-2.6, 24.8, Math.PI);
const c3 = new Vehicle('c3', false, scene); c3.place(2.4, 25.0, Math.PI);
const ford = new Vehicle('ford', true, scene); ford.place(8.1, 24.2, Math.PI);
vehicles.push(vw, tucson, c3, ford);
const vehById = (id: string) => vehicles.find(v => v.id === id);
let driving: Vehicle | null = null, crashCd = 0, vehT = 0, custT = 0, takenAt: Record<string, number> = {}, taskCrash: Record<string, number> = {};
const DRV_TIMEOUT = 4500;
function vehBusy(v: Vehicle) { return !!v.driver && v.driver !== me?.id && performance.now() - v.remoteAt < DRV_TIMEOUT; }
function sendVeh(v: Vehicle, by: string) { net.sendEv('veh', { v: v.id, by, n: me?.name ?? '', x: +v.x.toFixed(2), z: +v.z.toFixed(2), h: +v.h.toFixed(3), s: +v.v.toFixed(1) }); }
function plateFor(v: Vehicle, name: string) {
  if (v.plate) { v.group.remove(v.plate); v.plate = null; }
  if (name) { const s = labelSprite('🚐 ' + name, '#1d2124', '#fff'); s.position.y = v.id === 'ford' ? 3.6 : 2.9; v.group.add(s); v.plate = s; }
}
const vehTarget = new Map<string, { x: number; z: number; h: number }>();
function onEv(k: string, d: Record<string, unknown>) {
  if (k === 'veh') {
    const v = vehById(String(d.v)); if (!v || !v.drivable) return; const by = String(d.by ?? '');
    if (by && me && by === me.id) return;
    if (driving === v && by && me && by < me.id) { exitVehicle(true); toast(String(d.n) + ' bu araca bindi — araçtan indin', 3000); }
    if (by) { if (v.driver !== by) plateFor(v, String(d.n)); v.driver = by; v.driverName = String(d.n); v.remoteAt = performance.now(); v.lastBy = by; }
    else { if (v.driver) plateFor(v, ''); v.driver = null; v.lastBy = String(d.n ?? ''); }
    if (driving !== v) vehTarget.set(v.id, { x: Number(d.x), z: Number(d.z), h: Number(d.h) });
  } else if (k === 'cust') {
    const kk = Number(d.k); if (d.done) custDone.add(kk); else if (d.by) custClaim.set(kk, { by: String(d.by), n: String(d.n ?? ''), at: Date.now() });
  }
}
function nearVehicle() { let best: Vehicle | null = null, bd = 1e9; for (const v of vehicles) { if (!v.drivable) continue; const d = Math.hypot(P.x - v.x, P.z - v.z); if (d < v.len / 2 + 1.6 && d < bd) { bd = d; best = v; } } return best; }
function enterVehicle(v: Vehicle) {
  if (!me) return; if (vehBusy(v)) { toast((v.driverName || 'Başka biri') + ' bu aracı kullanıyor'); audio.play('error'); return; }
  driving = v; v.driver = me.id; v.lastBy = me.id; v.v = 0; working = null; hero.group.visible = false; document.body.classList.add('driving');
  plateFor(v, me.name); sendVeh(v, me.id); audio.play('door'); yaw = v.h + Math.PI; pitch = .32;
  toast('🚐 ' + VEH_NAMES[v.id] + (isTouch ? ' — ◀ ▶ direksiyon, GAZ / FREN' : ' — W/↑ gaz · S/↓ fren-geri · A/D direksiyon · Boşluk el freni · E/F in'), 4500);
}
function exitVehicle(kicked = false) {
  const v = driving; if (!v || !me) return; driving = null; document.body.classList.remove('driving');
  v.v = 0; v.driver = null; plateFor(v, ''); if (!kicked) sendVeh(v, '');
  const side = [[1.9, .6], [-1.9, .6], [0, -v.len / 2 - 1.2], [0, v.len / 2 + 1.2]];
  for (const [ox, oz] of side) { const x = v.x + Math.cos(v.h) * ox + Math.sin(v.h) * oz, z = v.z - Math.sin(v.h) * ox + Math.cos(v.h) * oz; if (!world.blocked(x, z, .4)) { P.set(x, 0, z); break; } }
  world.collide(P); hero.group.visible = true; audio.play('door'); persist(true);
}
function crash(impact: number, ped: boolean) {
  if (!me || crashCd > 0) return;
  const pen = ped ? Math.min(40, Math.round(20 + impact * 1.5)) : Math.max(5, Math.min(25, Math.round(5 + (impact - 2.4) * 2.2)));
  crashCd = 2.2; me.points = Math.max(0, me.points - pen);
  me.log = [{ id: ped ? 'crash-ped' : 'crash', p: -pen, at: Date.now() }, ...me.log].slice(0, 20);
  for (const t of me.active) taskCrash[t] = (taskCrash[t] ?? 0) + 1;
  floatText('-' + pen, '#c8202f'); audio.play('crash'); toast((ped ? '🚑 Yayaya çarptın! ' : '💥 Kaza! ') + '-' + pen + ' puan · yavaş ve dikkatli sür', 2600, true);
  $('crashFx').classList.remove('on'); void $('crashFx').offsetWidth; $('crashFx').classList.add('on');
  persist(true); renderAll(); void net.updateMeta(metaOf());
}

// ---------- Kızgın müşteriler ----------
interface Cust { k: number; av: Avatar; sc: Scenario; name: string; x: number; z: number; t: number; leaving: number }
const custs = new Map<number, Cust>(), custDone = new Set<number>(JSON.parse(localStorage.getItem('pm3_cust') || '[]') as number[]);
const custClaim = new Map<number, { by: string; n: string; at: number }>();
let talking: { c: Cust; step: number; total: number } | null = null;
function syncCustomers() {
  const live = new Set(activeSlots());
  for (const k of live) if (!custs.has(k) && !custDone.has(k)) {
    const o = custOf(k); const av = new Avatar({ shirt: o.shirt, cap: '#444', apron: false, skin: '#e0ac85', name: '😠 ' + o.name, rank: o.sc.title, rankColor: '#ffb4a2' });
    av.group.position.set(o.spot[0], 0, o.spot[1]); scene.add(av.group); custs.set(k, { k, av, sc: o.sc, name: o.name, x: o.spot[0], z: o.spot[1], t: 0, leaving: 0 });
  }
  for (const [k, c] of custs) if ((!live.has(k) || custDone.has(k)) && !c.leaving && talking?.c !== c) { c.av.dispose(); custs.delete(k); }
}
function nearCust() { for (const c of custs.values()) if (!c.leaving && zoneOf(c.x, c.z) === zone && Math.hypot(P.x - c.x, P.z - c.z) < 2.2) return c; return null; }
function claimedByOther(c: Cust) { const cl = custClaim.get(c.k); return cl && cl.by !== me?.id && Date.now() - cl.at < 60000 ? cl : null; }
function talk(c: Cust) {
  if (!me) return; const cl = claimedByOther(c); if (cl) { toast(cl.n + ' bu müşteriyle ilgileniyor'); return; }
  net.sendEv('cust', { k: c.k, by: me.id, n: me.name }); custClaim.set(c.k, { by: me.id, n: me.name, at: Date.now() });
  talking = { c, step: 0, total: 0 }; renderDlg(''); $('dlg').classList.remove('hide'); audio.play('click');
}
function renderDlg(reply: string) {
  if (!talking) return; const { c, step } = talking; const st = c.sc.steps[step];
  $('dlgBody').innerHTML = '<div class="dh">' + c.sc.icon + ' <b>' + esc(c.name) + '</b> · ' + esc(c.sc.title) + ' <small>Adım ' + (step + 1) + '/' + c.sc.steps.length + '</small></div>' + (reply ? '<p class="rp">' + esc(reply) + '</p>' : '') + '<p class="say">“' + esc(st.say) + '”</p>' +
    st.opts.map((o, i) => ({ o, i })).sort((a, b) => ((a.i * 7 + c.k) % 3) - ((b.i * 7 + c.k) % 3)).map(({ o, i }) => '<button data-o="' + i + '">' + esc(o.t) + '</button>').join('') + '<button class="mut" data-o="x">Vazgeç</button>';
}
function pickOpt(i: number) {
  if (!talking || !me) return; const { c } = talking; const st = c.sc.steps[talking.step], o = st.opts[i];
  talking.total += o.s;
  if (o.s < 0 && talking.total < 0) return endTalk(o.r);
  talking.step++;
  if (talking.step >= c.sc.steps.length) return endTalk(o.r);
  renderDlg(o.r);
}
function endTalk(reply: string) {
  if (!talking || !me) return; const { c, total } = talking; talking = null; $('dlg').classList.add('hide');
  const pts = scoreToPoints(total); me.points = Math.max(0, me.points + pts); me.taskCounts.cust = (me.taskCounts.cust ?? 0) + 1;
  me.log = [{ id: 'cust-' + c.sc.id, p: pts, at: Date.now() }, ...me.log].slice(0, 20);
  custDone.add(c.k); localStorage.setItem('pm3_cust', JSON.stringify([...custDone].slice(-30))); net.sendEv('cust', { k: c.k, by: me.id, done: 1 });
  const happy = pts >= 25; c.av.showEmote(happy ? '😊' : '😡'); c.av.setPlate(c.name, happy ? 'Mutlu ayrıldı' : 'Kızgın gitti', happy ? '#4cc38a' : '#ff6b6b'); c.leaving = 3;
  floatText((pts >= 0 ? '+' : '') + pts, happy ? '#22a861' : '#c8202f'); audio.play(happy ? 'done' : 'error');
  toast(happy ? '🤝 ' + reply + ' Müşteri memnun: +' + pts + ' puan' : '😡 ' + reply + ' Müşteri kızgın gitti: ' + pts + ' puan', 3800, happy);
  persist(true); renderAll(); void net.updateMeta(metaOf());
}

// ---------- Görev işaretleri / ışık sütunları ----------
interface Marker { g: THREE.Group; ring: THREE.Mesh; beam: THREE.Mesh; gem: THREE.Mesh; label: THREE.Sprite; key: string }
const markers = new Map<string, Marker>();
const ringGeo = new THREE.RingGeometry(.55, .75, 40), beamGeo = new THREE.CylinderGeometry(.35, .35, 30, 16, 1, true), gemGeo = new THREE.OctahedronGeometry(.28);
function labelSprite(text: string, bg: string, fg = '#1d2124') {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; g.font = '800 40px system-ui,sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 40; c.width = w; c.height = 64;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 64, 20); g.fill(); g.fillStyle = fg; g.font = '800 40px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(.42 * w / 64, .42, 1); s.renderOrder = 15; return s;
}
function makeMarker(key: string, x: number, z: number, color: string, text: string, beamOn: boolean) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = .04;
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); beam.position.y = 15; beam.visible = beamOn;
  const gem = new THREE.Mesh(gemGeo, mat(color, { emissive: color, emissiveIntensity: .8, roughness: .3 })); gem.position.y = 1.9;
  const label = labelSprite(text, color); label.position.y = 2.55;
  g.add(ring, beam, gem, label); scene.add(g);
  const m = { g, ring, beam, gem, label, key }; return m;
}
function takenBy(id: string): PlayerData | null {
  const t = TASK_BY_ID.get(id); if (!t || t.shared) return null;
  const onlineIds = new Set(online.map(o => o.id));
  for (const p of players.values()) {
    if (me && p.id === me.id) continue;
    if (!p.active.includes(id)) continue;
    if (onlineIds.has(p.id) || Date.now() - p.updatedAt < 15 * 60 * 1000) return p;
  }
  return null;
}
interface Target { kind: 'task' | 'help'; id: string; x: number; z: number; label: string; points: number; mine: boolean; step?: number; color: string }
let targets: Target[] = [];
function computeTargets() {
  const out: Target[] = [];
  if (me) {
    for (const t of TASKS) {
      const mine = me.active.includes(t.id);
      if (!mine && takenBy(t.id)) continue;
      const st = mine ? (me.progress[t.id]?.s ?? 0) : 0, step = t.steps[Math.min(st, t.steps.length - 1)];
      out.push({ kind: 'task', id: t.id, x: step.x, z: step.z, label: mine ? step.label : t.title, points: t.points, mine, step: st, color: mine ? '#ffcf1f' : CATEGORY_META[t.cat].color });
    }
    const now = Date.now();
    for (const h of HELPS) if (!helpCd[h.id] || now - helpCd[h.id] > HELP_COOLDOWN) out.push({ kind: 'help', id: h.id, x: h.x, z: h.z, label: h.title, points: h.points, mine: false, color: '#ff7aa8' });
  }
  targets = out;
  const keep = new Set<string>();
  for (const t of out) {
    const key = t.kind + t.id + (t.mine ? 'm' + t.step : ''); const id = t.kind + ':' + t.id; keep.add(id);
    let m = markers.get(id);
    if (m && m.key !== key) { scene.remove(m.g); markers.delete(id); m = undefined; }
    if (!m) { m = makeMarker(key, t.x, t.z, t.color, (t.kind === 'help' ? '💗 +' : t.mine ? '★ +' : '+') + t.points, t.mine); markers.set(id, m); }
    m.beam.visible = t.mine;
  }
  for (const [id, m] of markers) if (!keep.has(id)) { scene.remove(m.g); markers.delete(id); }
}
// yön oku
const arrow = new THREE.Group();
{ const a = new THREE.Mesh(new THREE.ConeGeometry(.22, .55, 4), mat('#ffcf1f', { emissive: '#ffb000', emissiveIntensity: .7 })); a.rotation.x = Math.PI / 2; a.position.z = .9; arrow.add(a); }
arrow.visible = false; scene.add(arrow);

// ---------- Girdi ----------
const keys: Record<string, boolean> = {};
let joy: { x: number; y: number; full?: boolean } = { x: 0, y: 0 }, sprintToggle = false;
let camMode: 'third' | 'first' | 'orbit' = 'third';
let yaw = Math.PI, pitch = .38, dist = 6.5, orbitAng = 0, camDragAt = 0;
const drv = { l: false, r: false, g: false, b: false };
addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase(); keys[k] = true;
  if (!me) return;
  if (driving && k === ' ') { e.preventDefault(); return; }
  if (k === 'f' && (driving || nearVehicle())) { if (driving) exitVehicle(); else enterVehicle(nearVehicle()!); return; }
  if (k === 'e' || k === ' ') { e.preventDefault(); interact(); }
  else if (k === 'v') cycleCam();
  else if (k === 'tab') { e.preventDefault(); togglePanel(); }
  else if (k === 'm') toggleSound();
  else if ('12345'.includes(k) && k.length === 1) emote(['👋', '👍', '😄', '☕', '🙋'][+k - 1]);
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
{ // kamera sürükleme + tıklayınca etkileşim
  let drag: { id: number; x: number; y: number; moved: number } | null = null;
  canvas.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    const s = isTouch ? .0055 : .0045; yaw -= dx * s; if (camMode === 'orbit') orbitAng -= dx * s;
    pitch = Math.max(camMode === 'first' ? -1.2 : -.35, Math.min(1.35, pitch + dy * s)); camDragAt = performance.now();
  });
  const up = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) { if (drag.moved < 6 && me && !isTouch) interact(); drag = null; } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('dblclick', () => { if (!isTouch && me) void canvas.requestPointerLock?.(); });
  addEventListener('mousemove', e => { if (document.pointerLockElement !== canvas) return; yaw -= e.movementX * .0028; if (camMode === 'orbit') orbitAng -= e.movementX * .0028; pitch = Math.max(camMode === 'first' ? -1.2 : -.35, Math.min(1.35, pitch + e.movementY * .0028)); camDragAt = performance.now(); });
  canvas.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(2.5, Math.min(18, dist * (e.deltaY > 0 ? 1.1 : .9))); }, { passive: false });
}
{ // sanal joystick
  const J = $('joystick'), K = $('knob'); let id: number | null = null;
  const mv = (e: PointerEvent) => {
    const r = J.getBoundingClientRect(); let dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2; const m = r.width * .38, d = Math.hypot(dx, dy);
    if (d > m) { dx *= m / d; dy *= m / d; }
    K.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    // ölü bölge %16: titreyen parmakla istemsiz yürümeyi engeller, kalan aralık yumuşakça ölçeklenir
    const mag = Math.min(1, Math.hypot(dx, dy) / m), dz = .16;
    if (mag < dz) joy = { x: 0, y: 0, full: false };
    else { const k = (mag - dz) / (1 - dz) / mag; joy = { x: dx / m * k, y: dy / m * k, full: mag > .96 }; }
  };
  J.addEventListener('pointerdown', e => { id = e.pointerId; J.setPointerCapture(id); mv(e); });
  J.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const end = () => { id = null; joy = { x: 0, y: 0, full: false }; K.style.transform = ''; };
  J.addEventListener('pointerup', end); J.addEventListener('pointercancel', end);
  $('mobileAct').addEventListener('click', () => interact());
  $('mobileSprint').addEventListener('click', () => { sprintToggle = !sprintToggle; $('mobileSprint').classList.toggle('on', sprintToggle); });
}
function cycleCam() {
  camMode = camMode === 'third' ? 'first' : camMode === 'first' ? 'orbit' : 'third';
  if (camMode === 'first') pitch = 0; else pitch = .38;
  toast({ third: '🎥 Üçüncü şahıs kamera', first: '👁️ Birinci şahıs kamera', orbit: '🛰️ Yörünge (kuşbakışı) kamera' }[camMode], 1500);
}

// ---------- Görev mantığı ----------
function cur() { if (me && me.day !== today()) { me.day = today(); me.dayDone = 0; } return me; }
let saveT = 0;
function persist(now = false) { if (!me) return; me.pos = { x: P.x, y: 0, z: P.z, ry: hero.group.rotation.y }; players.set(me.id, me); if (now) { saveT = performance.now(); void net.save(me); } }
function take(t: Task) {
  const p = cur(); if (!p) return;
  if (p.active.includes(t.id)) return;
  if (p.active.length >= MAX_ACTIVE) { toast('Aynı anda en fazla ' + MAX_ACTIVE + ' görev alabilirsin'); audio.play('error'); return; }
  const by = takenBy(t.id); if (by) { toast(by.name + ' bu görevi yapıyor'); audio.play('error'); return; }
  p.active.push(t.id); p.progress[t.id] = { s: 0, t: 0 }; takenAt[t.id] = Date.now(); taskCrash[t.id] = 0; persist(true); audio.play('take');
  toast('Görev senin: ' + t.title + (t.steps.length > 1 ? ' · ' + t.steps.length + ' adım' : '') + ' — sarı ışığa git!');
  computeTargets(); renderAll();
}
function finish(t: Task) {
  const p = cur()!; const before = rankOf(p.points).rank.name;
  let bonus = Math.random() < .18 ? 5 + Math.floor(Math.random() * 11) : 0;
  if (t.veh) {
    const safe = !taskCrash[t.id], fast = takenAt[t.id] && (Date.now() - takenAt[t.id]) / 1000 < t.veh;
    if (safe) { bonus += 15; setTimeout(() => toast('🛡️ Kazasız sürüş bonusu: +15 puan'), 1200); }
    if (fast) { bonus += 20; setTimeout(() => toast('⏱️ Zamanında teslimat bonusu: +20 puan'), 2400); }
  }
  p.active = p.active.filter(i => i !== t.id); delete p.progress[t.id];
  p.points += t.points + bonus; p.done++; p.dayDone++; p.taskCounts[t.id] = (p.taskCounts[t.id] ?? 0) + 1;
  if (!p.completed.includes(t.id)) p.completed.push(t.id);
  p.log = [{ id: t.id, p: t.points + bonus, at: Date.now() }, ...p.log].slice(0, 20);
  persist(true);
  const after = rankOf(p.points).rank.name;
  floatText('+' + (t.points + bonus) + ' puan', '#22a861');
  if (after !== before) { audio.play('rank'); toast('🏆 Tebrikler! Yeni rütben: ' + after, 4000, true); } else { audio.play('done'); toast('+' + t.points + ' puan! Eline sağlık 👏'); }
  if (bonus) setTimeout(() => toast('🎁 Sürpriz! Patron beğendi: +' + bonus + ' puan'), 1800);
  computeTargets(); renderAll(); void net.updateMeta(metaOf());
}
function nearest(radius: number) {
  let best: Target | null = null, bd = radius;
  for (const t of targets) { if (!driving && zoneOf(t.x, t.z) !== zone) continue; const r = driving ? 6 : Math.abs(t.z) > 10.5 || Math.abs(t.x) > 14.5 ? 2.2 : 1.4; const d = Math.hypot(P.x - t.x, P.z - t.z); if (d < Math.min(bd, r)) { bd = d; best = t; } }
  return best;
}
let near: Target | null = null;
function interact() {
  if (!me || talking) return;
  if (driving) { if (near && near.kind === 'task' && Math.abs(driving.v) < 1.5) { const t = TASK_BY_ID.get(near.id)!; if (!me.active.includes(t.id)) take(t); else if (working?.id === t.id) working = null; else { working = { id: t.id }; audio.play('click'); } } else exitVehicle(); return; }
  const nc = nearCust(); if (nc) { talk(nc); return; }
  { const nd = nearDoor(); if (nd && (!near || nd.dist < Math.hypot(P.x - near.x, P.z - near.z))) { passDoor(nd.d); return; } }
  const nv = nearVehicle(); if (nv && !near) { enterVehicle(nv); return; }
  if (!near) { if (working) { working = null; } return; }
  if (near.kind === 'help') { if (!helpJob) { helpJob = { id: near.id, t: 0 }; audio.play('click'); } return; }
  const t = TASK_BY_ID.get(near.id)!;
  if (!me.active.includes(t.id)) take(t);
  else if (working?.id === t.id) { working = null; persist(true); }
  else { working = { id: t.id }; audio.play('click'); }
}
function emote(e: string) { if (!me) return; hero.showEmote(e); net.sendEmote(me.id, e); audio.play('emote'); }
function metaOf(): PresenceMeta { const r = rankOf(me!.points); return { id: me!.id, name: me!.name, rank: r.rank.name, color: me!.color, points: me!.points, at: Date.now() }; }

// ---------- UI ----------
function toast(m: string, ms = 2600, big = false) {
  const box = $('toasts'); const d = document.createElement('div'); d.className = 'toast' + (big ? ' big' : ''); d.textContent = m; box.appendChild(d);
  while (box.children.length > 3) box.firstChild?.remove();
  setTimeout(() => d.remove(), ms);
}
const floats: { s: THREE.Sprite; t: number }[] = [];
function floatText(text: string, color: string) { const s = labelSprite(text, color, '#fff'); s.position.set(P.x, 2.6, P.z); scene.add(s); floats.push({ s, t: 0 }); }
function renderHud() {
  if (!me) return; const r = rankOf(me.points);
  $('pName').textContent = me.name; const b = $('pRank'); b.textContent = r.rank.name; b.style.background = r.rank.color;
  $('pPoints').textContent = String(me.points); $('rankFill').style.width = Math.round(r.progress * 100) + '%';
  $('rankNext').textContent = r.next ? (r.next.min - me.points) + ' puan sonra: ' + r.next.name + ' · bugün ' + me.dayDone + ' görev' : 'En yüksek rütbe: Pehlivan! · bugün ' + me.dayDone + ' görev';
  hero.setPlate(me.name, r.rank.name, r.rank.color, true);
}
let panelT = 0; function renderPanelSoon() { if (!panelT) panelT = window.setTimeout(() => { panelT = 0; renderPanel(); }, 250); }
function renderAll() { renderHud(); renderPanel(); }
function renderPanel() {
  if (!me) return; let h = '';
  if (tab === 'tasks') {
    const mine = TASKS.filter(t => me!.active.includes(t.id));
    h += '<div class="sec">⭐ Üzerimdekiler (' + mine.length + '/' + MAX_ACTIVE + ')</div>';
    h += mine.length ? mine.map(t => { const pr = me!.progress[t.id] ?? { s: 0, t: 0 }, st = t.steps[pr.s]; const doneSec = t.steps.slice(0, pr.s).reduce((a, b) => a + b.dur, 0) + pr.t, tot = taskDuration(t);
      return '<div class="tk"><h3>' + esc(t.title) + '</h3><span class="p">+' + t.points + '</span><small>Adım ' + (pr.s + 1) + '/' + t.steps.length + ': ' + esc(st.label) + ' · 📍 ' + esc(st.place) + ' · ' + fmt(tot - doneSec) + ' kaldı</small><button class="mine" disabled>Sende</button><div class="bar"><i style="width:' + Math.round(doneSec / tot * 100) + '%"></i></div></div>'; }).join('')
      : '<p class="empty">Aşağıdan bir görev üstlen ya da dünyadaki renkli işaretlere yürü.</p>';
    let lc = '';
    for (const t of TASKS) {
      if (me.active.includes(t.id)) continue;
      const by = takenBy(t.id), outside = t.steps.some(s => Math.abs(s.z) > 10.5 || Math.abs(s.x) > 14.5);
      if (t.cat !== lc) { lc = t.cat; h += '<div class="sec">' + CATEGORY_META[t.cat as Category].icon + ' ' + t.cat + '</div>'; }
      h += '<div class="tk"><h3>' + esc(t.title) + '</h3><span class="p">+' + t.points + '</span><small>' + (outside ? '🌍 Açık dünya' : '🏪 Markette') + ' · ' + fmt(taskDuration(t)) + (t.steps.length > 1 ? ' · ' + t.steps.length + ' adım' : '') + (me.taskCounts[t.id] ? ' · ✓' + me.taskCounts[t.id] : '') + (by ? ' · ' + esc(by.name) + ' yapıyor' : '') + '</small><button data-take="' + t.id + '"' + (by ? ' disabled' : '') + '>' + (by ? 'Dolu' : 'Üstlen') + '</button></div>';
    }
  } else if (tab === 'board') {
    const lb = [...players.values()].sort((a, b) => b.points - a.points).slice(0, 25);
    h = '<p class="empty">' + (net.mode === 'online' ? '🟢 Canlı: herkes aynı tabloyu görüyor.' : '💾 Çevrimdışı: bu cihazdaki puanlar.') + '</p><ol class="lb">' + lb.map((q, i) => { const r = rankOf(q.points); return '<li class="' + (q.id === me!.id ? 'me' : '') + '"><span class="n">' + (i + 1) + '</span><span class="nm">' + esc(q.name) + '<small><span style="color:' + r.rank.color + '">●</span> ' + r.rank.name + ' · ' + q.done + ' görev</small></span><span class="s">' + q.points + '</span></li>'; }).join('') + '</ol>';
    h += '<div class="sec">Rütbeler</div>' + RANKS.map(r => '<div class="pp"><i style="background:' + r.color + '"></i><span>' + r.name + '</span><b>' + r.min + '+ puan</b></div>').join('');
  } else if (tab === 'players') {
    const list = online.length ? online : [metaOf()];
    h = '<p class="empty">Şu an dünyada ' + list.length + ' çalışan var. İsimleri başlarının üstünde görürsün.</p>' + list.map(o => {
      const p = peers.get(o.id), isMe = o.id === me!.id; const pos = isMe ? P : p?.av.group.position; const tk = isMe ? working?.id : p?.task; const tt = tk ? TASK_BY_ID.get(tk) : null;
      const where = pos ? (isInsideMarket(pos.x, pos.z) ? '🏪 Markette' : '🌍 Dışarıda') : '…';
      return '<div class="pp"><i style="background:' + o.color + '"></i><span>' + esc(o.name) + (isMe ? ' (sen)' : '') + '<small>' + o.rank + ' · ' + o.points + ' puan · ' + (tt ? 'Çalışıyor: ' + esc(tt.title) : 'Geziniyor') + '</small></span><b>' + where + '</b></div>';
    }).join('');
  } else {
    h = me.log.length ? '<ul class="log">' + me.log.map(l => { const t = TASK_BY_ID.get(l.id); const hp = HELPS.find(x => x.id === l.id); const d = new Date(l.at); const sp = l.id === 'crash' ? '💥 Kaza' : l.id === 'crash-ped' ? '🚑 Yayaya çarpma' : l.id.startsWith('cust-') ? '🗣️ Kızgın müşteri' : l.id === 'bonus' ? '🎁 Sürüş bonusu' : '';
      return '<li><span>' + esc(sp || t?.title || hp?.title || 'Görev') + ' <small class="mut">' + d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) + '</small></span><b' + (l.p < 0 ? ' class="neg"' : '') + '>' + (l.p < 0 ? '' : '+') + l.p + '</b></li>'; }).join('') + '</ul>' : '<p class="empty">Tamamlanan görevler burada görünür.</p>';
    h += '<div class="sec">İstatistik</div><p class="empty">Toplam ' + me.done + ' görev · ' + me.completed.length + '/' + TASKS.length + ' farklı görev denendi.</p>';
  }
  $('panelBody').innerHTML = h;
}
$('panelBody').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button[data-take]') as HTMLButtonElement | null; if (b) { const t = TASK_BY_ID.get(b.dataset.take!); if (t) take(t); } });
$('tabs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; tab = b.dataset.t as typeof tab; for (const x of $('tabs').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b)); renderPanel(); });
function setPanel(open: boolean) {
  $('panel').classList.toggle('closed', !open);
  document.body.classList.toggle('sheet-open', open && isMobileUI());
  if (open) renderPanel();
}
function togglePanel() { setPanel($('panel').classList.contains('closed')); }
function toggleSound() { const on = audio.toggle(); $('btnSound').textContent = on ? '🔊' : '🔇'; $('menuSound').textContent = (on ? '🔊' : '🔇') + ' Ses'; toast(on ? 'Ses açık' : 'Ses kapalı', 1200); }
$('btnPanel').onclick = togglePanel; $('btnCam').onclick = cycleCam; $('btnSound').onclick = toggleSound; $('btnSound').textContent = audio.enabled ? '🔊' : '🔇';
$('btnOnline').onclick = () => { setPanel(true); ($('tabs').querySelector('[data-t=players]') as HTMLButtonElement).click(); };
$('btnExit').onclick = () => { void logout(); };
for (const b of document.querySelectorAll<HTMLButtonElement>('#emotes button')) b.onclick = () => emote(b.dataset.emote!);
$('panelClose').onclick = () => setPanel(false);
$('sheetBackdrop').onclick = () => setPanel(false);
setPanel(!isMobileUI());   // mobilde panel kapalı başlar
addEventListener('resize', () => { if (!isMobileUI()) document.body.classList.remove('sheet-open'); else if (!$('panel').classList.contains('closed')) document.body.classList.add('sheet-open'); });
// ☰ menü (mobil)
{
  const menu = $('menu'), mb = $('menuBtn');
  const close = () => { menu.classList.add('hide'); mb.setAttribute('aria-expanded', 'false'); };
  mb.onclick = () => { const open = menu.classList.contains('hide'); menu.classList.toggle('hide', !open); mb.setAttribute('aria-expanded', String(open)); };
  menu.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return;
    if (b.dataset.emote) { emote(b.dataset.emote); close(); return; }
    const a = b.dataset.act;
    if (a === 'cam') cycleCam(); else if (a === 'sound') toggleSound(); else if (a === 'exit') { close(); void logout(); return; }
    else if (a === 'bigmap') { document.body.classList.toggle('bigmap'); }
    else if (a === 'map') { document.body.classList.toggle('nomap'); localStorage.setItem('pm3_nomap', document.body.classList.contains('nomap') ? '1' : '0'); }
    if (a !== 'sound' && a !== 'map') close();
  });
  addEventListener('pointerdown', e => { if (!menu.classList.contains('hide') && !menu.contains(e.target as Node) && e.target !== mb) close(); });
  if (localStorage.getItem('pm3_nomap') === '1') document.body.classList.add('nomap');
}

// araç dokunmatik kontrolleri
for (const [id, k] of [['dL', 'l'], ['dR', 'r'], ['dG', 'g'], ['dB', 'b']] as const) {
  const b = $(id); const on = (v: boolean) => (e: Event) => { e.preventDefault(); drv[k] = v; b.classList.toggle('on', v); };
  b.addEventListener('pointerdown', e => { b.setPointerCapture((e as PointerEvent).pointerId); on(true)(e); }); b.addEventListener('pointerup', on(false)); b.addEventListener('pointercancel', on(false)); b.addEventListener('lostpointercapture', on(false));
}
$('dX').addEventListener('click', () => interact());
$('dlg').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button[data-o]') as HTMLButtonElement | null; if (!b) return; if (b.dataset.o === 'x') { talking = null; $('dlg').classList.add('hide'); return; } pickOpt(+b.dataset.o!); });
// ---------- Giriş ----------
function renderKnown() {
  const all = new Map<string, PlayerData>(); for (const p of Object.values(localPlayers())) all.set(p.id, p); for (const p of players.values()) all.set(p.id, p);
  const list = [...all.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  $('knownPlayers').innerHTML = list.map(p => '<button type="button" data-n="' + esc(p.name) + '">' + esc(p.name) + ' · ' + p.points + '</button>').join('');
}
$('knownPlayers').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b) { ($('nameInput') as HTMLInputElement).value = b.dataset.n!; ($('loginForm') as HTMLFormElement).requestSubmit(); } });
($('nameInput') as HTMLInputElement).value = localStorage.getItem('pm3_last') ?? '';
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault(); audio.play('click');
  const name = ($('nameInput') as HTMLInputElement).value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || !keyOf(name)) { $('loginErr').textContent = 'En az 2 harfli bir isim yaz.'; return; }
  const id = keyOf(name); $('loginErr').textContent = '';
  const { row, foreign } = await net.loadPlayer(id);
  if (foreign) { $('loginErr').textContent = 'Bu isim başka bir cihazda kayıtlı. Farklı bir isim seç.'; return; }
  if (online.some(o => o.id === id)) { $('loginErr').textContent = 'Bu isimle şu an biri oyunda.'; return; }
  const local = localPlayers()[id];
  me = row ?? local ?? blankPlayer(name);
  if (local && row && local.points > row.points && local.updatedAt > row.updatedAt) me = local;
  me.name = name; me.active = me.active.filter(i => TASK_BY_ID.has(i)); cur();
  localStorage.setItem('pm3_last', name);
  players.set(me.id, me);
  hero.group.visible = true;
  if (me.pos && Number.isFinite(me.pos.x) && localStorage.getItem('pm3_world') === 'osm1') { P.set(me.pos.x, 0, me.pos.z); hero.group.rotation.y = me.pos.ry; yaw = me.pos.ry + Math.PI; toast('📍 Kaldığın yerden devam ediyorsun'); }
  else { P.set(0, 0, 13); hero.group.rotation.y = Math.PI; yaw = 0; }
  zone = zoneOf(P.x, P.z); snapCam = true; fading = false;
  localStorage.setItem('pm3_world', 'osm1');
  world.collide(P);
  $('login').classList.add('hide'); $('hud').classList.remove('hide');
  await net.join(metaOf()); persist(true);
  computeTargets(); renderAll();
  toast('Hoş geldin ' + name + '! Görev panelinden iş üstlen 💪', 3500, true);
});
async function logout() { if (!me) return; if (driving) exitVehicle(); persist(true); working = null; await net.leave(); me = null; hero.group.visible = false; for (const p of peers.values()) p.av.dispose(); peers.clear(); computeTargets(); $('hud').classList.add('hide'); $('login').classList.remove('hide'); renderKnown(); }
addEventListener('pagehide', () => { if (me) persist(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && me) persist(true); });

// ---------- Minimap ----------
const mm = $<HTMLCanvasElement>('minimap'), mg = mm.getContext('2d')!; const cityMap = cityMapCanvas();
function drawMinimap() {
  const W = mm.width, R = W / 2, sc = document.body.classList.contains('bigmap') ? .32 : driving ? .6 : 1.1; mg.save(); mg.clearRect(0, 0, W, W);
  mg.beginPath(); mg.arc(R, R, R, 0, 7); mg.clip(); mg.fillStyle = '#c9c5bd'; mg.fillRect(0, 0, W, W);
  const th = camMode === 'orbit' ? orbitAng : yaw; mg.translate(R, R); mg.rotate(th); mg.scale(sc, sc); mg.translate(-P.x, -P.z);
  mg.drawImage(cityMap, -550, -550);
  for (const r of world.mapRects) { if (r.w * r.d > 4000) continue; mg.fillStyle = r.c; mg.fillRect(r.x - r.w / 2, r.z - r.d / 2, r.w, r.d); }
  for (const v of vehicles) { mg.save(); mg.translate(v.x, v.z); mg.rotate(-v.h); mg.fillStyle = v.id === 'vw' ? '#111' : v.id === 'ford' ? '#fff' : '#888'; mg.strokeStyle = v.drivable ? '#ffcf1f' : '#333'; mg.lineWidth = 1; mg.fillRect(-1, -v.len / 2, 2, v.len); mg.strokeRect(-1, -v.len / 2, 2, v.len); mg.restore(); }
  for (const c of custs.values()) { mg.fillStyle = '#ff3b30'; mg.beginPath(); mg.arc(c.x, c.z, 2.2, 0, 7); mg.fill(); }
  for (const t of targets) { mg.fillStyle = t.color; mg.beginPath(); mg.arc(t.x, t.z, t.mine ? 3.4 : 1.8, 0, 7); mg.fill(); if (t.mine) { mg.strokeStyle = '#111'; mg.lineWidth = .8; mg.stroke(); } }
  for (const p of peers.values()) { mg.fillStyle = p.meta?.color ?? '#3a86ff'; mg.beginPath(); mg.arc(p.av.group.position.x, p.av.group.position.z, 2.4, 0, 7); mg.fill(); mg.strokeStyle = '#fff'; mg.lineWidth = .8; mg.stroke(); }
  mg.restore();
  mg.save(); mg.translate(R, R); mg.rotate(Math.PI - hero.group.rotation.y + th);
  mg.fillStyle = '#c8202f'; mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.beginPath(); mg.moveTo(0, -9); mg.lineTo(7, 7); mg.lineTo(0, 3); mg.lineTo(-7, 7); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
  mg.fillStyle = 'rgba(255,255,255,.9)'; mg.font = '700 13px system-ui'; mg.textAlign = 'center'; mg.fillText('K', R + Math.sin(th) * (R - 12), R - Math.cos(th) * (R - 12) + 4);
}

// ---------- Ana döngü ----------
const camLook = new THREE.Vector3(), camPos = new THREE.Vector3(0, 30, 40), ray = new THREE.Raycaster();
let lastPosAt = 0, last = performance.now(), mmT = 0, posT = 0, tgtT = 0, lastSent = '', uiT = 0, intro = 0;
function loop(now: number) {
  const dt = Math.min(.05, (now - last) / 1000), rdt = Math.min(1, (now - last) / 1000); last = now; const time = now / 1000;
  if (me) {
    crashCd -= dt;
    if (driving) {
      const v = driving;
      const gas = (keys.w || keys.arrowup || drv.g ? 1 : 0) - (keys.s || keys.arrowdown || drv.b ? 1 : 0);
      const st = (keys.a || keys.arrowleft || drv.l ? 1 : 0) - (keys.d || keys.arrowright || drv.r ? 1 : 0);
      const sp0 = Math.abs(v.v);
      const peds = npcs.map(n => ({ x: n.av.group.position.x, z: n.av.group.position.z, hit: () => n.hop(v.x, v.z) }));
      for (const n of npcs) { const g = n.av.group.position; if (sp0 > 3 && Math.hypot(g.x - v.x, g.z - v.z) < 5 + sp0 * .3) n.hop(v.x, v.z); }
      const res = v.drive(dt, { gas, steer: st, hand: !!keys[' '] }, world, vehicles, peds);
      if (res.ped) crash(sp0 * 3.6, true); else if (res.impact > 2.4) crash(res.impact, false);
      P.set(v.x, 0, v.z); hero.group.rotation.y = v.h; heroSpeed = 0;
      $('spd').textContent = String(Math.round(Math.abs(v.v) * 3.6));
      if (now - vehT > 100) { vehT = now; sendVeh(v, me.id); }
    } else {
    // hareket (kameraya göre)
    let ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joy.x;
    let iz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + joy.y;
    const m = Math.min(1, Math.hypot(ix, iz));
    const busy = !!helpJob || fading;
    doorCd -= dt;
    if (!driving && !fading && doorCd <= 0) { const nd = nearDoor(.9); if (nd && nd.d.auto && Math.abs(P.x - (zone === 'out' ? nd.d.out.x : nd.d.inn.x)) < nd.d.w && Math.abs(P.z - (zone === 'out' ? nd.d.out.z : nd.d.inn.z)) < .85) passDoor(nd.d); }
    if (m > .12 && !busy) {
      const a = Math.atan2(ix, iz); ix = Math.sin(a) * m; iz = Math.cos(a) * m;
      const cy = camMode === 'orbit' ? orbitAng : yaw;
      const dx = ix * Math.cos(cy) + iz * Math.sin(cy), dz = -ix * Math.sin(cy) + iz * Math.cos(cy);
      const sprint = keys.shift || sprintToggle || !!joy.full;
      const sp = (sprint ? 7.8 : 4.4) * m;
      P.x += dx * sp * dt; P.z += dz * sp * dt;
      world.collide(P);
      const target = camMode === 'first' ? yaw + Math.PI : Math.atan2(dx, dz);
      let d = target - hero.group.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); hero.group.rotation.y += d * Math.min(1, dt * 12);
      heroSpeed = sp;
      if (working) { working = null; toast('İş duraklatıldı — geri dönünce kaldığın yerden devam', 1800); persist(true); }
    } else heroSpeed = 0;
    if (camMode === 'first' && m <= .12) hero.group.rotation.y = yaw + Math.PI;
    }
    // görev ilerlemesi
    if (working) {
      const t = TASK_BY_ID.get(working.id)!, pr = me.progress[t.id] ?? (me.progress[t.id] = { s: 0, t: 0 }), st = t.steps[pr.s];
      if (Math.hypot(P.x - st.x, P.z - st.z) > (driving ? 7 : 2.6)) working = null;
      else if (st.drive && !driving) { working = null; toast('🚐 Bu adım için araçla gel (VW ya da Ford)', 2500); }
      else {
        pr.t += rdt;
        if (pr.t >= st.dur) {
          if (pr.s + 1 < t.steps.length) { pr.s++; pr.t = 0; working = null; audio.play('step'); const nx = t.steps[pr.s]; toast('✅ Adım tamam! Sıradaki: ' + nx.label + ' (📍 ' + nx.place + ')', 3500); persist(true); computeTargets(); renderPanel(); }
          else { working = null; finish(t); }
        }
      }
    }
    if (helpJob) {
      helpJob.t += rdt;
      if (helpJob.t >= 2) { const h = HELPS.find(x => x.id === helpJob!.id)!; helpJob = null; helpCd[h.id] = Date.now(); localStorage.setItem('pm3_help', JSON.stringify(helpCd)); me.points += h.points; me.log = [{ id: h.id, p: h.points, at: Date.now() }, ...me.log].slice(0, 20); floatText('+' + h.points, '#ff7aa8'); audio.play('coin'); toast('💗 ' + h.title + ': +' + h.points + ' puan'); persist(true); computeTargets(); renderAll(); void net.updateMeta(metaOf()); }
    }
    hero.animate(dt, heroSpeed, !!working || !!helpJob);
    // yakın hedef & yön oku
    near = nearest(2.4);
    if (now - tgtT > 1000) { tgtT = now; computeTargets(); }
    const mineT = targets.filter(t => t.mine);
    let goal: Target | null = null, gd = 1e9; for (const t of mineT) { const d = Math.hypot(t.x - P.x, t.z - P.z); if (d < gd) { gd = d; goal = t; } }
    arrow.visible = !!goal && gd > 2.5 && camMode !== 'first';
    const gp = goal ? goalPoint(goal.x, goal.z) : null; if (gp && gp.door) { gd = Math.hypot(gp.x - P.x, gp.z - P.z); arrow.visible = gd > 1.2 && camMode !== 'first'; }
    if (goal && gp) { arrow.position.set(P.x, .15, P.z); arrow.rotation.y = Math.atan2(gp.x - P.x, gp.z - P.z); }
    const ti = $('targetInfo'); if (goal) { ti.classList.remove('hide'); const txt = gp && gp.door ? '🚪 ' + goal.label + ' · önce kapıdan geç (' + Math.round(gd) + ' m)' : '🎯 ' + goal.label + ' · ' + Math.round(gd) + ' m'; if (ti.textContent !== txt) ti.textContent = txt; } else ti.classList.add('hide');
    // prompt
    if (now - uiT > 100) { uiT = now; updatePrompt(); }
    // ağ: konum yayını 10 Hz
    if (now - posT > 100) {
      posT = now; const msg: PosMsg = { id: me.id, x: +P.x.toFixed(2), y: 0, z: +P.z.toFixed(2), ry: +hero.group.rotation.y.toFixed(2), s: heroSpeed > 5 ? 2 : heroSpeed > 0 ? 1 : 0, w: working || helpJob ? 1 : 0, t: working?.id ?? '' };
      const k = msg.x + ',' + msg.z + ',' + msg.ry + ',' + msg.w; if (k !== lastSent || forcePos || now - lastPosAt > 1500) { lastSent = k; lastPosAt = now; forcePos = false; net.sendPos(msg); }
    }
    if (now - saveT > 5000) persist(true);
  }
  // kamera
  const head = new THREE.Vector3(P.x, 1.55, P.z);
  if (driving) zone = 'out';
  const inZone = zone === 'in';
  world.marketUpper.visible = !(me && inZone);
  if (!me) { intro += dt * .05; camPos.set(Math.sin(intro) * 46, 24, 12 + Math.cos(intro) * 46); if (camPos.z < 24) camPos.z = 24 + (24 - camPos.z) * .2; camera.position.lerp(camPos, .04); camera.lookAt(0, 4, 8); }
  else if (camMode === 'first') { hero.bodyVisible = false; hero.plateVisible = false; camera.position.set(P.x, 1.62, P.z); camera.lookAt(P.x + Math.sin(yaw + Math.PI) * Math.cos(pitch) * 10, 1.62 - Math.sin(pitch) * 10, P.z + Math.cos(yaw + Math.PI) * Math.cos(pitch) * 10); }
  else {
    hero.bodyVisible = true; hero.plateVisible = true;
    let want: THREE.Vector3;
    if (camMode === 'orbit') { orbitAng += dt * .05; want = new THREE.Vector3(P.x + Math.sin(orbitAng) * 26, 30, P.z + Math.cos(orbitAng) * 26); }
    else {
      if (driving) { head.set(driving.x, 2.1, driving.z); if (performance.now() - camDragAt > 1500) { let dd = driving.h + Math.PI - yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); yaw += dd * Math.min(1, dt * 2.5); } }
      const d = driving ? (driving.id === 'ford' ? 11 : 9) : inZone ? Math.min(dist, 4.8) : dist; want = new THREE.Vector3(P.x + Math.sin(yaw) * Math.cos(pitch) * d, 1.55 + Math.sin(pitch) * d, P.z + Math.cos(yaw) * Math.cos(pitch) * d);
      const dir = want.clone().sub(head), len = dir.length(); dir.normalize(); ray.set(head, dir); ray.far = len;
      const hit = (driving ? ray.intersectObjects([...world.blockers, world.marketUpper], true) : ray.intersectObjects(world.blockers, false))[0]; if (hit) want = head.clone().addScaledVector(dir, Math.max(.6, hit.distance - (driving ? 1 : .3)));
      if (inZone) { want.x = Math.max(-13.5, Math.min(13.5, want.x)); want.z = Math.max(-9.5, Math.min(9.5, want.z)); want.y = Math.min(Math.max(want.y, .5), 3.9); }
      else if (!driving) { // dış kamera market cephesinin içine girmesin
        const bx = (q: THREE.Vector3) => q.x > -14.8 && q.x < 14.8 && q.z > -10.8 && q.z < 10.8 && q.y < 14.4;
        const steps = Math.ceil(want.distanceTo(head) / .4); for (let i = 1; i <= steps; i++) { const q = head.clone().lerp(want, i / steps); if (bx(q)) { want = head.clone().lerp(want, Math.max(.25, (i - 1.6) / steps)); break; } }
      }
      // binaların içine girmesin (OSM binaları)
      { const steps = Math.ceil(want.distanceTo(head) / .5); for (let i = 1; i <= steps; i++) { const q = head.clone().lerp(want, i / steps); if (world.polys.solidAt(q.x, q.y, q.z)) { want = head.clone().lerp(want, Math.max(0, (i - 1.5) / steps)); break; } } }
      want.y = Math.max(.35, want.y);
      // araçtayken engel kamerayı yaklaştırırsa yukarı kaldır (aracın içine girmesin)
      if (driving && want.distanceTo(head) < d * .7) { const pp = 1.15; want = new THREE.Vector3(head.x + Math.sin(yaw) * Math.cos(pp) * d, head.y + Math.sin(pp) * d, head.z + Math.cos(yaw) * Math.cos(pp) * d); }
    }
    if (snapCam) { camera.position.copy(want); camLook.copy(head); snapCam = false; }
    camera.position.lerp(want, Math.min(1, dt * 10)); camLook.lerp(camMode === 'orbit' ? new THREE.Vector3(P.x, 0, P.z) : head, Math.min(1, dt * 14)); camera.lookAt(camLook);
  }
  world.followSun(me ? P.x : 0, me ? P.z : 0);
  // dünya güncellemeleri
  const actors = [{ x: P.x, z: P.z }]; for (const p of peers.values()) actors.push(p.av.group.position); for (const n of npcs) actors.push(n.av.group.position);
  world.update(dt, time, me ? actors : actors.slice(1));
  for (const n of npcs) n.update(dt);
  updatePeers(dt);
  for (const v of vehicles) {
    if (v === driving || !v.drivable) continue;
    if (v.driver && performance.now() - v.remoteAt > DRV_TIMEOUT) { v.driver = null; plateFor(v, ''); }
    const t = vehTarget.get(v.id); if (!t) continue;
    const k = Math.min(1, dt * 8); if (Math.hypot(t.x - v.x, t.z - v.z) > 25) { v.x = t.x; v.z = t.z; v.h = t.h; } else { v.x += (t.x - v.x) * k; v.z += (t.z - v.z) * k; let d = t.h - v.h; d = Math.atan2(Math.sin(d), Math.cos(d)); v.h += d * k; }
    v.sync();
  }
  for (const [id, p] of peers) { const pz = zoneOf(p.av.group.position.x, p.av.group.position.z); p.av.group.visible = pz === zone && !vehicles.some(v => v.driver === id); }
  for (const n of npcs) n.av.tagsVisible = zoneOf(n.av.group.position.x, n.av.group.position.z) === zone;
  for (const c of custs.values()) c.av.tagsVisible = zoneOf(c.x, c.z) === zone;
  if (me && now - custT > 1000) { custT = now; syncCustomers(); }
  for (const [k, c] of custs) {
    c.t += dt;
    if (c.leaving) { c.leaving -= dt; const g = c.av.group; g.position.z += dt * 2.2; c.av.animate(dt, 2.2, false); if (c.leaving <= 0) { c.av.dispose(); custs.delete(k); } continue; }
    if (c.t > 4) { c.t = 0; c.av.showEmote(claimedByOther(c) ? '💬' : '😠'); }
    const g = c.av.group; g.rotation.y = Math.atan2(P.x - g.position.x, P.z - g.position.z); c.av.animate(dt, 0, true);
  }
  for (const m of markers.values()) { m.gem.position.y = 1.9 + Math.sin(time * 3 + m.g.position.x) * .12; m.gem.rotation.y += dt * 2; m.ring.scale.setScalar(1 + Math.sin(time * 4) * .07); const vis = zoneOf(m.g.position.x, m.g.position.z) === zone; m.g.visible = vis; m.label.visible = Math.hypot(m.g.position.x - P.x, m.g.position.z - P.z) < (m.beam.visible ? 400 : 35); m.gem.visible = true; }
  for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.t += dt; f.s.position.y += dt * 1.1; f.s.material.opacity = 1 - f.t / 1.6; if (f.t > 1.6) { scene.remove(f.s); floats.splice(i, 1); } }
  if (me && now - mmT > 90) { mmT = now; drawMinimap(); }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
function updatePrompt() {
  const el = $('prompt'), tx = $('promptText'), fill = $('promptFill');
  const key = 'E';
  if (helpJob) { el.classList.remove('hide'); tx.textContent = '💗 Yardım ediliyor…'; fill.style.width = Math.min(100, helpJob.t / 2 * 100) + '%'; return; }
  const act = $('mobileAct');
  if (me && !driving && !fading) { const nd = nearDoor(1.5); if (nd && (!near || nd.dist < Math.hypot(P.x - near.x, P.z - near.z)) && !nearCust()) { el.classList.remove('hide'); tx.innerHTML = '<kbd>' + key + '</kbd>🚪 ' + (zone === 'out' ? 'Markete gir' : 'Dışarı çık') + ' · ' + nd.d.name; fill.style.width = '0'; act.textContent = '🚪'; return; } }
  if (me && driving) { const work = near && near.kind === 'task' && Math.abs(driving.v) < 1.5; $('dX').textContent = work ? 'İş' : 'İn'; if (!work) { el.classList.remove('hide'); tx.innerHTML = '🚐 ' + VEH_NAMES[driving.id] + (isTouch ? '' : ' · <kbd>E</kbd>/<kbd>F</kbd> in · Boşluk el freni'); fill.style.width = '0'; return; } }
  if (me && !driving) { const nc = nearCust(); if (nc) { el.classList.remove('hide'); const cl = claimedByOther(nc); tx.innerHTML = cl ? esc(cl.n) + ' bu müşteriyle ilgileniyor' : '<kbd>' + key + '</kbd>🗣️ Müşteriyle konuş: ' + esc(nc.sc.title); fill.style.width = '0'; act.textContent = '💬'; return; }
    const nv = nearVehicle(); if (nv && !near) { el.classList.remove('hide'); tx.innerHTML = vehBusy(nv) ? esc(nv.driverName) + ' bu aracı kullanıyor' : '<kbd>' + key + '</kbd>🚐 Bin: ' + VEH_NAMES[nv.id]; fill.style.width = '0'; act.textContent = 'Bin'; return; } }
  act.textContent = 'E';
  if (!near || !me) { el.classList.add('hide'); return; }
  el.classList.remove('hide');
  if (near.kind === 'help') { tx.innerHTML = '<kbd>' + key + '</kbd>💗 ' + esc(near.label) + ' (+' + near.points + ')'; fill.style.width = '0'; return; }
  const t = TASK_BY_ID.get(near.id)!;
  if (me.active.includes(t.id)) {
    const pr = me.progress[t.id] ?? { s: 0, t: 0 }, st = t.steps[pr.s], rem = st.dur - pr.t;
    tx.innerHTML = working?.id === t.id ? '🔧 Çalışıyor… ' + esc(st.label) + ' · ' + fmt(rem) + ' kaldı <small class="mut">(' + key + ': durdur)</small>' : '<kbd>' + key + '</kbd>' + (pr.t > 0 ? 'Devam et: ' : 'İşi yap: ') + esc(st.label) + ' (' + fmt(rem) + ')';
    fill.style.width = Math.min(100, pr.t / st.dur * 100) + '%';
  } else {
    const by = takenBy(t.id);
    tx.innerHTML = by ? esc(by.name) + ' bu işi yapıyor' : '<kbd>' + key + '</kbd>Üstlen: ' + esc(t.title) + ' (+' + t.points + ', ' + fmt(taskDuration(t)) + ')';
    fill.style.width = '0';
  }
}
renderKnown();
onConn('connecting');
void net.start();
// ---------- Sürüm denetimi: yeni build yayınlandıysa eski paket çalışmasın ----------
async function checkVersion() {
  if (typeof __BUILD_ID__ === 'undefined' || __BUILD_ID__ === 'dev') return;
  try {
    const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const { id } = await r.json() as { id?: string };
    if (!id || id === __BUILD_ID__ || sessionStorage.getItem('pm3_reloaded') === id) return;
    sessionStorage.setItem('pm3_reloaded', id);
    if (me) persist(true);
    toast('🔄 Yeni sürüm var, yenileniyor…', 2500);
    setTimeout(() => { const u = new URL(location.href); u.searchParams.set('v', id); location.replace(u.toString()); }, 1200);
  } catch { /* çevrimdışı: sonra tekrar dener */ }
}
void checkVersion(); setInterval(checkVersion, 90000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkVersion(); });
requestAnimationFrame(loop);
(window as unknown as { __pm: unknown }).__pm = { scene, get zone() { return zone; }, get fading() { return fading; }, passDoor, DOORS, nearDoor, world, players, peers, get me() { return me; }, P, vehicles, get driving() { return driving; }, custs, enterVehicle, exitVehicle, talk, drv, renderer, get yaw() { return yaw; }, set yaw(v: number) { yaw = v; }, set pitch(v: number) { pitch = v; } };
