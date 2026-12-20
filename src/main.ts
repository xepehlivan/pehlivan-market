import { CharCreator } from './charCreator';
import { MARKET_SEASON, wipeLegacySimSaves, SupermarketSim } from './sim';
import './styles.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { World, isInsideMarket, mat, FRONT_DOORS, APT_DOOR, APT_EXIT, APT_FLOOR_H, APT_TOP_Y, ROOF_BBQ, DEPO_Y, DEPO_STAIR, DEPO_ENTRY } from './world';
import { Avatar, Npc } from './avatar';
import { loadChars } from './chars';
import { Net, localPlayers, type PosMsg, type PresenceMeta, type NetMode, type ConnState } from './net';
import { Audio, Ambience } from './audio';
import { Vehicle, VEH_NAMES, updateVehicleBeams, type VehKind } from './vehicles';
import { missionFor, BADGES, type Mission, type Obj } from './missions';
import { route, streetName, trafficRoads } from './route';
import { Life } from './life';
import { batchStatic } from './batch';
import { Locals } from './locals';
import { STATION_STOP } from './places';
import { CatQuest, VET } from './cat';
import { NIGHT, updateTrafficLights } from './city';
import { custOf, activeSlots, scoreToPoints, SCENARIOS, type Scenario } from './customers';
import { cityMapCanvas } from './city';
import { TASK_BY_ID, HELPS, HELP_COOLDOWN, RANKS, rankOf, keyOf, today, fmt, esc, blankPlayer, type PlayerData } from './data';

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
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.04;
const world = new World();
world.initEnvironment(renderer);
const scene = world.scene;
const camera = new THREE.PerspectiveCamera(60, 1, .2, 2200);
const audio = new Audio();
const ambience = new Ambience(audio);
// 5. adım: ambiyans yalnız kullanıcı hareketinden sonra başlar (otomatik oynatma engeline takılmaz)
const ambStart = () => { if (me) ambience.start(); };
addEventListener('pointerdown', ambStart, { passive: true }); addEventListener('keydown', ambStart); addEventListener('touchend', ambStart, { passive: true });
world.onDoor = () => audio.play('door');

// Post-processing: masaüstünde yumuşak bloom (sokak lambaları, farlar, sirenler, tabelalar parlar)
const useBloom = !isTouch;
const composer = useBloom ? new EffectComposer(renderer) : null;
const bloomPass = useBloom ? new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.45, 1.35) : null;
if (composer && bloomPass) {
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
}

function resize() {
  applyLayout();
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer?.setSize(w, h);
  bloomPass?.resolution.set(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------- Durum ----------
const players = new Map<string, PlayerData>();
let me: PlayerData | null = null;
let online: PresenceMeta[] = [];
let tab: 'tasks' | 'board' | 'players' | 'log' = 'tasks';
loadChars();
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
    if (meta?.char) av.setCustom(meta.char); scene.add(av.group); p = { av, buf: [], meta, last: performance.now(), task: '' }; peers.set(id, p);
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
    if (p) { p.meta = o; const r = rankOf(o.points); p.av.setPlate(o.name, r.rank.name, r.rank.color); if (o.char && JSON.stringify(p.av.getCustom()) !== JSON.stringify(o.char)) p.av.setCustom(o.char); } }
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
// görev / teslimat noktalarında bekleyen kişiler
const locals = new Locals(scene, world);
locals.addAtCurb('Ayşe Teyze', '🏠 Siparişini bekliyor', -105.2, -33, { shirt: '#7b3f61', scarf: '#e9d5ff', cane: true, bag: '#e76f51', skin: '#f1c9a5', pants: '#5b4b6b', variant: 7 }, '#ffb4d9');
locals.add('Halcı Rıza Amca', '🥬 Hal esnafı', 197, -63.6, Math.PI, { shirt: '#2f855a', cap: '#5b3a1e', apron: true, apronColor: '#8b5a2b', skin: '#c98f6c', variant: 0 }, '#9ae6b4');
locals.add('Toptancı Kemal Abi', '📦 Toptancı', 364.5, -360.6, Math.atan2(3.5, 5.6), { shirt: '#f08a00', cap: '#333333', skin: '#e0ac85', variant: 1 }, '#fbd38d');
locals.add('Pompacı Yusuf Abi', '⛽ Pompacı', 255.5, -389, -Math.PI / 2, { shirt: '#d7263d', cap: '#d7263d', apron: true, apronColor: '#ffcf1f', variant: 2 }, '#ffcf1f');
locals.add('Hasan Amca', '💧 Su bekliyor', 243.4, -376.4, Math.PI / 2, { shirt: '#5b7083', cap: '#3d3d3d', cane: true, skin: '#e9b48f', variant: 3 }, '#bfdbfe');
locals.add('Veteriner Elif Hanım', '🐾 Veteriner', 195.8, 343.3, Math.atan2(-.93, -.38), { shirt: '#ffffff', noCap: true, hair: '#3b2a20', pants: '#4a6fa5', variant: 8 }, '#99f6e4');
locals.add('Veznedar Selin', '🏦 Banka', 147.8, 240.5, Math.PI, { shirt: '#0b4ea2', noCap: true, hair: '#2b1d14', pants: '#1f2937', variant: 9 }, '#bfdbfe');
locals.add('Kargocu Murat', '📦 Kargo', 157.8, 240.5, Math.PI, { shirt: '#e0303f', cap: '#e0303f', variant: 4 }, '#fecaca');
locals.add('PTT Memuru Ahmet', '✉️ PTT', 167.8, 240.5, Math.PI, { shirt: '#f2b705', cap: '#1d2124', variant: 5 }, '#fde68a');
void STATION_STOP;
const npcs: Npc[] = [];
const shirts = ['#3a86ff', '#ff006e', '#8338ec', '#06d6a0', '#fb8500', '#118ab2', '#e9c46a', '#6d4c41'];
const inside: [number, number][] = [[-4, 4], [-4, -7], [0, -7], [0, 3.8], [4, 3.8], [4, -7], [-8.4, -7], [-8.4, 3]];
void shirts; void inside; // MO-26: eski sabit iç NPC'ler kaldırıldı; müşteriler yalnız sim.ts ile AÇIK iken gelir

// ---------- Kapı geçişi: iç / dış bölge ----------
type Zone = 'in' | 'out' | 'apt' | 'depo';
const zoneOf = (x: number, z: number): Zone => isInsideMarket(x, z) ? 'in' : 'out';
let zone: Zone = 'out', fading = false, snapCam = true, doorCd = 0;
// ---------- Apartman şifreli girişi (493) ve çatı mangalı ----------
const APT_PIN = '493';
let aptPinOpen = false, aptPinVal = '', aptPinVerified = false;
function syncZoneVis() {
  const inZone = !!(me && zone === 'in');
  const inApt = !!(me && zone === 'apt');
  const inDepo = !!(me && zone === 'depo');
  world.depoGroup.visible = inDepo;
  world.aptGroup.visible = inApt;
  world.marketUpper.visible = !(inZone || inApt || inDepo);
  world.setInside(inZone);
  world.interiorGroup.visible = inZone;
}
type BbqState = 'off' | 'lit' | 'cooking' | 'ready';
let bbqState: BbqState = 'off', bbqProg = 0;
function nearAptDoor(r = 2.2) { return !driving && zone === 'out' && Math.hypot(P.x - APT_DOOR.outX, P.z - APT_DOOR.outZ) < r; }
function nearAptExit(r = 2.0) { return !driving && zone === 'apt' && P.y < 1.0 && Math.hypot(P.x - APT_EXIT.x, P.z - APT_EXIT.z) < r; }
function nearDepoEntry(r = 1.9) { return !driving && zone === 'in' && Math.hypot(P.x - DEPO_ENTRY.x, P.z - (DEPO_ENTRY.z + 1.6)) < r; }
function nearDepoExit(r = 1.8) { return !driving && zone === 'depo' && P.y > -0.4 && Math.hypot(P.x - (DEPO_STAIR.x0 + DEPO_STAIR.x1) / 2, P.z - (DEPO_STAIR.zTop + .6)) < r; }
function depoFade(to: () => void) {
  if (fading || !me || driving) return;
  fading = true; working = null; doorCd = 1.2;
  const f = $('fade'); f.classList.remove('out'); f.classList.add('on'); audio.play('door');
  setTimeout(() => {
    to(); snapCam = true; heroSpeed = 0; forcePos = true;
    for (const k in keys) keys[k] = false; joy = { x: 0, y: 0, full: false };
    routeKey = '';
    setTimeout(() => { f.classList.add('out'); f.classList.remove('on'); setTimeout(() => { fading = false; }, 150); }, 140);
  }, 230);
}
function enterDepo() {
  depoFade(() => {
    P.set((DEPO_STAIR.x0 + DEPO_STAIR.x1) / 2, 0, DEPO_STAIR.zTop + .55);
    hero.group.rotation.y = Math.PI; yaw = 0; pitch = .35; zone = 'depo'; syncZoneVis();
    toast('📦 Alt kat depoya indin — merdivenden aşağı yürü!', 2800, true);
  });
}
function exitDepo() {
  depoFade(() => {
    P.set(DEPO_ENTRY.backX, 0, DEPO_ENTRY.backZ);
    hero.group.rotation.y = 0; yaw = Math.PI; pitch = .45; zone = 'in'; syncZoneVis();
    persist(true);
  });
}
function nearBbq(r = 2.4) { return !driving && zone === 'apt' && P.y >= APT_TOP_Y - 0.6 && Math.hypot(P.x - ROOF_BBQ.x, P.z - ROOF_BBQ.z) < r; }
function renderPin() {
  const el = $('pinDisp'); el.classList.remove('err');
  el.textContent = aptPinVal.padEnd(3, '_').split('').join(' ');
}
function openAptPin() {
  if (aptPinOpen || fading) return;
  aptPinOpen = true; aptPinVal = ''; renderPin();
  $('aptPin').classList.remove('hide');
  for (const k in keys) keys[k] = false; joy = { x: 0, y: 0, full: false };
}
function closeAptPin() { aptPinOpen = false; $('aptPin').classList.add('hide'); }
function enterApt() {
  if (fading || !me || driving || !aptPinVerified) return;
  aptPinVerified = false;
  fading = true; working = null; doorCd = 1.2;
  const f = $('fade'); f.classList.remove('out'); f.classList.add('on'); audio.play('door');
  setTimeout(() => {
    world.resetAptFloor();
    P.set(0.5, 0, 5.0);
    hero.group.rotation.y = Math.PI; yaw = 0; pitch = 0.25; zone = 'apt'; syncZoneVis(); snapCam = true; heroSpeed = 0; forcePos = true;
    for (const k in keys) keys[k] = false; joy = { x: 0, y: 0, full: false };
    toast('🔓 Şifre doğru! Pehlivan Apartmanı girişindesin — merdivenle 4. kata çıkabilir, dairelere girebilirsin 🏠', 4200, true);
    routeKey = '';
    setTimeout(() => { f.classList.add('out'); f.classList.remove('on'); setTimeout(() => { fading = false; }, 150); }, 140);
  }, 230);
}
function exitApt() {
  if (fading || !me || driving) return;
  fading = true; working = null; doorCd = 1.2;
  const f = $('fade'); f.classList.remove('out'); f.classList.add('on'); audio.play('door');
  setTimeout(() => {
    P.set(APT_DOOR.outX + 0.4, 0, APT_DOOR.outZ);
    hero.group.rotation.y = Math.PI / 2; yaw = -Math.PI / 2; pitch = 0.3; zone = 'out'; syncZoneVis(); snapCam = true; heroSpeed = 0; forcePos = true;
    for (const k in keys) keys[k] = false; joy = { x: 0, y: 0, full: false };
    persist(true); routeKey = '';
    setTimeout(() => { f.classList.add('out'); f.classList.remove('on'); setTimeout(() => { fading = false; }, 150); }, 140);
  }, 230);
}
function pressAptPin(k: string) {
  if (!aptPinOpen) return;
  if (k === 'clear') { aptPinVal = ''; audio.play('click'); renderPin(); return; }
  if (k === 'back') { aptPinVal = aptPinVal.slice(0, -1); audio.play('click'); renderPin(); return; }
  if (k === 'ok') {
    if (aptPinVal === APT_PIN) { aptPinVerified = true; closeAptPin(); audio.play('done'); enterApt(); }
    else {
      audio.play('error');
      const d = $('pinDisp'); d.classList.remove('err'); void d.offsetWidth; d.classList.add('err');
      toast('❌ Hatalı şifre!', 1800);
      aptPinVal = '';
      setTimeout(renderPin, 320);
    }
    return;
  }
  if (/^\d$/.test(k) && aptPinVal.length < 3) {
    aptPinVal += k; audio.play('click'); renderPin();
    if (aptPinVal.length === 3) { setTimeout(() => pressAptPin('ok'), 180); }
  }
}
$('pinGrid').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button[data-k]') as HTMLButtonElement | null;
  if (b) pressAptPin(b.dataset.k!);
});
$('pinClose').onclick = closeAptPin;
addEventListener('keydown', e => {
  if (!aptPinOpen) return;
  e.stopPropagation();
  if (e.key === 'Escape') closeAptPin();
  else if (e.key === 'Backspace') pressAptPin('back');
  else if (e.key === 'Enter') pressAptPin('ok');
  else if (/^\d$/.test(e.key)) pressAptPin(e.key);
}, true);
function interactBbq() {
  if (bbqState === 'off') {
    bbqState = 'lit'; bbqProg = 0; world.setBbqState('lit');
    audio.play('take'); toast('🔥 Mangal yakıldı! Kömürler közleniyor…', 2500, true);
  } else if (bbqState === 'lit') {
    bbqState = 'cooking'; bbqProg = 0; world.setBbqState('cooking');
    audio.play('click'); toast('🍢 Köfte, sucuk ve biberler ızgarada pişiyor!', 2400);
  } else if (bbqState === 'ready') {
    bbqState = 'lit'; bbqProg = 0; world.setBbqState('lit');
    audio.play('done'); confetti(35); addXp(40, 'Çatı mangalı'); floatText('+40 XP', '#f97316');
    toast('😋 Nefis mangal! Bursa manzarasında afiyet olsun! +40 XP', 3200, true);
  }
}
interface Door { name: string; auto: boolean; out: { x: number; z: number }; inn: { x: number; z: number }; toIn: { x: number; z: number; ry: number; yaw: number }; toOut: { x: number; z: number; ry: number; yaw: number }; w: number }
const DOORS: Door[] = [
  // ön giriş kenarlarda: sol kapı ve sağ kapı (ortadan giriş yok)
  { name: 'Sol kapı', auto: true, out: { x: FRONT_DOORS.left, z: 11.45 }, inn: { x: FRONT_DOORS.left, z: 9.1 }, toIn: { x: FRONT_DOORS.left, z: 7.6, ry: Math.PI, yaw: 0 }, toOut: { x: FRONT_DOORS.left, z: 13.4, ry: 0, yaw: Math.PI }, w: 1.2 },
  { name: 'Sağ kapı', auto: true, out: { x: FRONT_DOORS.right, z: 11.45 }, inn: { x: FRONT_DOORS.right, z: 9.1 }, toIn: { x: FRONT_DOORS.right, z: 7.6, ry: Math.PI, yaw: 0 }, toOut: { x: FRONT_DOORS.right, z: 13.4, ry: 0, yaw: Math.PI }, w: 1.2 },
  { name: 'Depo kapısı', auto: false, out: { x: 11.5, z: -10.8 }, inn: { x: 11.5, z: -9.4 }, toIn: { x: 11.5, z: -7.2, ry: 0, yaw: Math.PI }, toOut: { x: 11.5, z: -13.6, ry: Math.PI, yaw: 0 }, w: 1.4 },
];
function nearDoor(r = 1.7): { d: Door; dist: number } | null {
  if (zone === 'apt' || zone === 'depo') return null;
  let best: { d: Door; dist: number } | null = null;
  for (const d of DOORS) { const p = zone === 'out' ? d.out : d.inn; const dist = Math.hypot(P.x - p.x, P.z - p.z); if (dist < r && (!best || dist < best.dist)) best = { d, dist }; }
  return best;
}
function passDoor(d: Door) {
  if (fading || !me || driving) return;
  if (zone === 'out' && catQ.blocking) { catQ.blockMsg(); doorCd = 1.5; return; } fading = true; working = null; doorCd = 1.2;
  const to = zone === 'out' ? d.toIn : d.toOut; const nz: Zone = zone === 'out' ? 'in' : 'out';
  const f = $('fade'); f.classList.remove('out'); f.classList.add('on'); audio.play('door');
  setTimeout(() => {
    P.set(to.x, 0, to.z); hero.group.rotation.y = to.ry; yaw = to.yaw; pitch = nz === 'in' ? .5 : .3; zone = nz; snapCam = true; heroSpeed = 0; forcePos = true;
    for (const k in keys) keys[k] = false; joy = { x: 0, y: 0, full: false };
    persist(true); routeKey = '';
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
const vw = new Vehicle('vw', true, scene); vw.place(-7.8, 30.1, Math.PI);
const tucson = new Vehicle('tucson', false, scene); tucson.place(-2.6, 30.3, Math.PI);
const c3 = new Vehicle('c3', false, scene); c3.place(2.4, 30.5, Math.PI);
const ford = new Vehicle('ford', true, scene); ford.place(8.1, 29.7, Math.PI);
vehicles.push(vw, tucson, c3, ford);
const vehById = (id: string) => vehicles.find(v => v.id === id);
let driving: Vehicle | null = null, crashCd = 0, vehT = 0, custT = 0;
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
  if (!me) return;
  if (performance.now() < licenseUntil) { toast('🚫 Ehliyetine el konuldu: ' + Math.ceil((licenseUntil - performance.now()) / 1000) + ' sn daha yürüyeceksin', 2600); audio.play('error'); return; }
  if (v.id === 'ford' && rankOf(me.points).level < 3 && objOf()?.veh !== 'ford') { toast('🔒 Ford Transit 3. seviyede açılır — şimdilik VW’yi kullan', 2800); audio.play('error'); return; }
  if (vehBusy(v)) { toast((v.driverName || 'Başka biri') + ' bu aracı kullanıyor'); audio.play('error'); return; }
  driving = v; v.driver = me.id; v.lastBy = me.id; v.v = 0; working = null; hero.group.visible = false; document.body.classList.add('driving');
  plateFor(v, me.name); sendVeh(v, me.id); audio.play('door'); yaw = v.h + Math.PI; pitch = .32;
  if (!localStorage.getItem('pm_tip_ped')) { localStorage.setItem('pm_tip_ped', '1'); setTimeout(() => toast('🚶 Mahallede çok yaya var — yavaş sür, korna (H) ile uyar. 3 yayaya çarparsan polis gelir!', 4800), 4800); }
  toast('🚐 ' + VEH_NAMES[v.id] + (isTouch ? ' — ◀ ▶ direksiyon, GAZ / FREN' : ' — W/↑ gaz · S/↓ fren-geri · A/D direksiyon · Boşluk el freni · H korna · R radyo · E/F in'), 4500);
}
function exitVehicle(kicked = false) {
  const v = driving; if (!v || !me) return; driving = null; document.body.classList.remove('driving'); if (audio.radioOn) audio.radio(false);
  v.v = 0; v.driver = null; plateFor(v, ''); if (!kicked) sendVeh(v, '');
  const side = [[1.9, .6], [-1.9, .6], [0, -v.len / 2 - 1.2], [0, v.len / 2 + 1.2]];
  for (const [ox, oz] of side) { const x = v.x + Math.cos(v.h) * ox + Math.sin(v.h) * oz, z = v.z - Math.sin(v.h) * ox + Math.cos(v.h) * oz; if (!world.blocked(x, z, .4)) { P.set(x, 0, z); break; } }
  world.collide(P); hero.setCustom(charCreator.reloadForPlayer(me.id));
  hero.group.visible = true; audio.play('door'); persist(true);
}
// ---------- Kazalar: tutanak, yaya, polis ----------
let pedHits = 0, starLvl = 0, lastHitAt = 0, licenseUntil = 0, tutOpen = false;
let police: { v: Vehicle; path: { x: number; z: number }[]; i: number; phase: 'come' | 'talk' | 'leave'; t: number; rt: number } | null = null;
let policeVeh: Vehicle | null = null;
function crash(impact: number, kind: 'wall' | 'car' | 'ped', other?: Vehicle | null) {
  if (!me || crashCd > 0) return;
  crashCd = kind === 'car' ? 5 : 2.2; audio.play('crash');
  $('crashFx').classList.remove('on'); void $('crashFx').offsetWidth; $('crashFx').classList.add('on');
  if (ms) ms.crashes++;
  if (kind === 'wall') { const dmg = Math.max(5, Math.min(30, Math.round(impact * 2))); addMoney(-dmg); floatText('-' + dmg + '₺', '#c8202f'); toast('💥 Araç hasar aldı: -' + dmg + '₺ · yavaş ve dikkatli sür', 2400); }
  else if (kind === 'car') openTutanak(impact, other ?? null);
  else {
    pedHits++; starLvl = Math.min(5, pedHits); lastHitAt = performance.now(); addMoney(-20);
    me.log = [{ id: 'crash-ped', p: 0, at: Date.now() }, ...me.log].slice(0, 30);
    toast('😵 Yayaya çarptın! Neyse ki kalktı. Yaya çarpma: ' + Math.min(pedHits, 3) + '/3 · -20₺', 3200, true);
    if (pedHits >= 3 && !police) callPolice();
  }
  persist(true); renderHud();
}
function openTutanak(impact: number, other: Vehicle | null) {
  if (!me || !driving) return;
  const sev = impact > 7 ? 'Ağır' : impact > 4 ? 'Orta' : 'Hafif', fine = sev === 'Ağır' ? 120 : sev === 'Orta' ? 80 : 40, xp = sev === 'Ağır' ? 30 : sev === 'Orta' ? 20 : 10;
  addMoney(-fine); driving.v = 0; tutOpen = true; audio.play('paper');
  const d = new Date(), ln = (a: string, b: string) => '<div class="ln"><span>' + a + '</span><b>' + b + '</b></div>';
  $('tutBody').innerHTML = '<h2>KAZA TUTANAĞI</h2><div class="stamp">TUTANAK</div>' + ln('Tarih', d.toLocaleDateString('tr-TR') + ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })) + ln('Yer', esc(streetName(driving.x, driving.z)) + ', Osmangazi') +
    ln('Sürücü', esc(me.name)) + ln('Araç 1', VEH_NAMES[driving.id]) + ln('Araç 2', other ? VEH_NAMES[other.id] : 'Park hâlindeki araç') + ln('Hasar', sev) + ln('Para cezası', '-' + fine + ' ₺') + ln('XP cezası', '-' + xp + ' XP') +
    '<p style="font-size:13px;margin:8px 0 0">🚦 Kavşaklarda yavaşla, aynalara bak, takip mesafesini koru!</p><button id="tutOk">Tamam, dikkat edeceğim</button>';
  $('tutanak').classList.remove('hide');
  $('tutOk').onclick = () => { $('tutanak').classList.add('hide'); tutOpen = false; addXp(-xp, 'tut'); persist(true); };
}
function callPolice() {
  if (!me) return;
  if (!policeVeh) policeVeh = new Vehicle('police', false, scene);
  const a = Math.random() * Math.PI * 2; let sx = P.x + Math.cos(a) * 140, sz = P.z + Math.sin(a) * 140; const L = Math.hypot(sx, sz); if (L > 480) { sx *= 480 / L; sz *= 480 / L; }
  const path = route(sx, sz, P.x, P.z); policeVeh.place(path[0].x, path[0].z, 0); policeVeh.group.visible = true;
  police = { v: policeVeh, path, i: 1, phase: 'come', t: 0, rt: 0 }; audio.siren(true);
  toast('🚨 Polis geliyor! 3 yayaya çarptın, olduğun yerde bekle.', 4500, true);
}
function updatePolice(dt: number, time: number) {
  if (!police || !me) return; const v = police.v; police.t += dt;
  const blink = Math.floor(time * 5) % 2; if (v.siren.length) { (v.siren[0].material as THREE.MeshStandardMaterial).emissiveIntensity = blink ? 2.5 : .1; (v.siren[1].material as THREE.MeshStandardMaterial).emissiveIntensity = blink ? .1 : 2.5; }
  if (police.phase === 'talk') return;
  if (police.phase === 'come') { police.rt += dt; if (police.rt > 3) { police.rt = 0; police.path = route(v.x, v.z, P.x, P.z); police.i = 1; }
    if (Math.hypot(P.x - v.x, P.z - v.z) < 8 || police.t > 60) { police.phase = 'talk'; policeTalk(); return; } }
  if (police.phase === 'leave' && police.t > 14) { v.group.visible = false; police = null; return; }
  const tg = police.path[Math.min(police.i, police.path.length - 1)]; const dx = tg.x - v.x, dz = tg.z - v.z, d = Math.hypot(dx, dz);
  if (d < 2 && police.i < police.path.length - 1) police.i++;
  if (d > .5) { const sp = Math.min(16, 4 + police.t * 4); const k = Math.min(1, sp * dt / d); v.x += dx * k; v.z += dz * k; let dh = Math.atan2(dx, dz) - v.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); v.h += dh * Math.min(1, dt * 6); }
  v.sync();
}
function policeTalk() {
  if (!me || !police) return;
  phone('👮', 'Komiser Rıza', '🚓 Trafik polisi', ['Dur bakalım genç! Bugün 3 kişiye çarptın.', 'Neyse ki herkes kalkıp yoluna devam etti ama trafik kuralları çok önemli!', 'Ceza 150₺. Ehliyetine de 60 saniye el koyuyorum, biraz yürü ve kuralları düşün. 😉'], [{ t: '🙏 Tamam, özür dilerim', f: () => {
    if (!me || !police) return; addMoney(-150); if (driving) exitVehicle(); licenseUntil = performance.now() + 60000; pedHits = 0; starLvl = 0;
    me.log = [{ id: 'police', p: -40, at: Date.now() }, ...me.log].slice(0, 30); addXp(-40, 'police');
    const v = police.v; police.phase = 'leave'; police.t = 0; police.path = route(v.x, v.z, v.x + (v.x > 0 ? -220 : 220), v.z + 120); police.i = 1; audio.siren(false);
    toast('🚫 Ehliyetine 60 sn el konuldu. Yürüyerek devam!', 3500, true); persist(true); renderHud();
  } }]);
}

// ---------- Kızgın müşteriler ----------
interface Cust { k: number; av: Avatar; sc: Scenario; name: string; x: number; z: number; t: number; leaving: number }
const custs = new Map<number, Cust>(), custDone = new Set<number>(JSON.parse(localStorage.getItem('pm3_cust') || '[]') as number[]);
const custClaim = new Map<number, { by: string; n: string; at: number }>();
let talking: { c: Cust; step: number; total: number } | null = null;
function syncCustomers() {
  const live = new Set(activeSlots());
  for (const k of live) if (!custs.has(k) && !custDone.has(k)) {
    const o = custOf(k); const av = new Avatar({ shirt: o.shirt, cap: '#444', apron: false, skin: '#e0ac85', variant: o.variant, name: '😠 ' + o.name, rank: o.sc.title, rankColor: '#ffb4a2' });
    av.group.position.set(o.spot[0], 0, o.spot[1]); scene.add(av.group); custs.set(k, { k, av, sc: o.sc, name: o.name, x: o.spot[0], z: o.spot[1], t: 0, leaving: 0 });
  }
  for (const [k, c] of custs) if (k >= 0 && (!live.has(k) || custDone.has(k)) && !c.leaving && talking?.c !== c) { c.av.dispose(); custs.delete(k); }
}
function nearCust() { for (const c of custs.values()) if (!c.leaving && zoneOf(c.x, c.z) === zone && Math.hypot(P.x - c.x, P.z - c.z) < 2.2) return c; return null; }
function claimedByOther(c: Cust) { const cl = custClaim.get(c.k); return cl && cl.by !== me?.id && Date.now() - cl.at < 60000 ? cl : null; }
function talk(c: Cust) {
  if (!me) return; const cl = c.k >= 0 ? claimedByOther(c) : null; if (cl) { toast(cl.n + ' bu müşteriyle ilgileniyor'); return; }
  if (c.k >= 0) net.sendEv('cust', { k: c.k, by: me.id, n: me.name }); custClaim.set(c.k, { by: me.id, n: me.name, at: Date.now() });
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
  const pts = scoreToPoints(total), happy = pts >= 25, isMis = c.k < 0;
  const xp = Math.max(0, pts), tip = happy ? Math.round(pts / 3) : 0;
  me.taskCounts.cust = tc('cust') + 1; if (happy) me.taskCounts.happy = tc('happy') + 1;
  if (!isMis) { custDone.add(c.k); localStorage.setItem('pm3_cust', JSON.stringify([...custDone].slice(-30))); net.sendEv('cust', { k: c.k, by: me.id, done: 1 }); }
  c.av.showEmote(happy ? '😊' : '😡'); c.av.setPlate(c.name, happy ? 'Mutlu ayrıldı' : 'Kızgın gitti', happy ? '#4cc38a' : '#ff6b6b'); c.leaving = 3;
  if (tip) addMoney(tip);
  floatText(happy ? '+' + xp + ' XP' : '😡', happy ? '#22a861' : '#c8202f'); audio.play(happy ? 'done' : 'error');
  toast(happy ? '🤝 ' + reply + ' Müşteri memnun: +' + xp + ' XP' + (tip ? ' · bahşiş +' + tip + '₺' : '') : '😡 ' + reply + ' Müşteri kızgın gitti. Bir dahakine sakin ve kibar ol.', 3800, happy);
  if (isMis && ms) { ms.cust = Math.max(0, total) / 6; missionCust = null; if (!happy) ms.crashes += 0; nextObj(); }
  if (xp) addXp(xp, isMis ? 'Görev müşterisi' : 'Müşteri', 'cust-' + c.sc.id);
  checkBadges(0); persist(true); renderAll(); void net.updateMeta(metaOf());
}

// ---------- Hedef işareti: tek ışık sütunu + zemin halkası ----------
function labelSprite(text: string, bg: string, fg = '#1d2124') {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; g.font = '800 40px system-ui,sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 40; c.width = w; c.height = 64;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, 64, 20); g.fill(); g.fillStyle = fg; g.font = '800 40px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(.42 * w / 64, .42, 1); s.renderOrder = 15; return s;
}
const objMark = new THREE.Group();
const objRing = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.3, 40), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide }));
{ const beam = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 36, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = 18; objMark.add(beam); objRing.rotation.x = -Math.PI / 2; objRing.position.y = .07; objMark.add(objRing); }
objMark.visible = false; scene.add(objMark);
let routeKey = '', routePts: { x: number; z: number }[] = [], routeAt = 0;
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
function persist(now = false) { if (!me) return; me.pos = zone === 'depo' ? { x: DEPO_ENTRY.backX, y: 0, z: DEPO_ENTRY.backZ, ry: 0 } : (zone === 'apt' || (zone === 'out' && isInsideMarket(P.x, P.z))) ? { x: 15.0, y: 0, z: APT_DOOR.outZ, ry: hero.group.rotation.y } : { x: P.x, y: 0, z: P.z, ry: hero.group.rotation.y }; players.set(me.id, me); if (now) { saveT = performance.now(); void net.save(me); } }
// ---------- GTA tarzı görev motoru ----------
const tc = (k: string) => me?.taskCounts[k] ?? 0;
const money = () => tc('money');
function addMoney(d: number) { if (!me) return; me.taskCounts.money = Math.max(0, money() + d); renderHud(); }
const dayKey = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
function addXp(d: number, _why: string, id?: string) {
  if (!me || !d) return; const before = rankOf(me.points).level; me.points = Math.max(0, me.points + d);
  if (id) me.log = [{ id, p: d, at: Date.now() }, ...me.log].slice(0, 30);
  const after = rankOf(me.points).level; if (after > before) levelUp(after);
  renderHud(); void net.updateMeta(metaOf());
}
function confetti(n = 90) {
  const c = $('confetti'); const cols = ['#ffcc33', '#ff3b30', '#22c55e', '#3b82f6', '#a855f7', '#ff7aa8'];
  for (let i = 0; i < n; i++) { const e = document.createElement('i'); e.style.left = Math.random() * 100 + 'vw'; e.style.background = cols[i % cols.length]; e.style.animationDuration = (1.8 + Math.random() * 1.6) + 's'; e.style.animationDelay = Math.random() * .5 + 's'; c.appendChild(e); setTimeout(() => e.remove(), 4200); }
}
function levelUp(L: number) {
  const r = rankOf(me!.points); audio.play('level'); confetti(120);
  const unlock = L === 2 ? '📯 Korna açıldı (H)' : L === 3 ? '🚚 Ford Transit açıldı!' : r.rank.lv === L ? 'Yeni rütbe: ' + r.rank.name : 'Harika gidiyorsun!';
  const b = $('lvlBanner'); b.innerHTML = 'SEVİYE ' + L + '!<small>' + unlock + '</small>'; b.classList.remove('hide'); setTimeout(() => b.classList.add('hide'), 3600);
}
function award(id: string) { if (!me || me.completed.includes('b:' + id)) return; me.completed.push('b:' + id); const b = BADGES.find(x => x.id === id)!; toast('🎖️ Yeni rozet: ' + b.icon + ' ' + b.name, 4000, true); confetti(50); }
function checkBadges(stars: number) {
  if (!me) return; if (tc('safe') >= 3) award('safe'); if (tc('happy') >= 5) award('friend'); if (tc('kids') >= 1) award('hero'); if (tc('mission') > 12) award('story'); if (stars === 3) award('star3');
}
interface MS { m: Mission; oi: number; prog: number; t0: number; crashes: number; cust: number }
let ms: MS | null = null, callOpen = false, nextCallAt = 0, missionCust: Cust | null = null;
const curMissionN = () => Math.max(1, tc('mission') || 1);
let typeT = 0;
function phone(pic: string, name: string, sub: string, lines: string[], btns: { t: string; sec?: boolean; f: () => void }[]) {
  callOpen = true; $('callPic').textContent = pic; $('callName').textContent = name; $('callSub').textContent = sub; $('call').classList.remove('hide'); audio.play('take');
  const full = lines.join(' '); let i = 0; clearInterval(typeT); const el = $('callText'); el.textContent = '';
  typeT = window.setInterval(() => { i += 2; el.textContent = full.slice(0, i); if (i >= full.length) clearInterval(typeT); }, 28);
  const bb = $('callBtns'); bb.innerHTML = '';
  for (const b of btns) { const x = document.createElement('button'); x.textContent = b.t; if (b.sec) x.className = 'sec2'; x.onclick = () => { clearInterval(typeT); $('call').classList.add('hide'); callOpen = false; b.f(); }; bb.appendChild(x); }
}
function callBoss() {
  if (!me || ms || callOpen) return; const m = missionFor(curMissionN());
  phone('👴', 'Hacı Pehlivan', '📞 Patron arıyor…', m.call, [{ t: 'Sonra', sec: true, f: () => { nextCallAt = performance.now() + 60000; } }, { t: '✅ Kabul et', f: () => startMission(m) }]);
}
let cardT = 0;
function showCard(html: string, dur = 0, cls = '') { const c = $('mcard'); c.className = cls; c.innerHTML = html; clearTimeout(cardT); if (dur) cardT = window.setTimeout(() => c.classList.add('hide'), dur); }
function hideCard() { $('mcard').classList.add('hide'); }
function startMission(m: Mission) {
  ms = { m, oi: 0, prog: 0, t0: performance.now(), crashes: 0, cust: -1 }; routeKey = ''; missionCust = null;
  showCard('<div class="ttl">GÖREV ' + m.n + '</div><div class="sub">' + esc(m.title) + '</div>', 2800); audio.play('take');
  renderObj(); renderPanel();
}
const objOf = () => ms ? ms.m.objs[ms.oi] ?? null : null;
function objTarget(): { x: number; z: number } | null {
  const o = objOf(); if (!o) return null;
  if (o.k === 'veh') { if (driving) return null; let b: Vehicle | null = null, bd = 1e9; for (const v of vehicles) { if (!v.drivable || vehBusy(v) || (o.veh !== 'any' && v.id !== o.veh)) continue; if (o.veh === 'any' && v.id === 'ford' && rankOf(me!.points).level < 3) continue; const d = Math.hypot(v.x - P.x, v.z - P.z); if (d < bd) { bd = d; b = v; } } return b ? { x: b.x, z: b.z } : null; }
  return o.x !== undefined ? { x: o.x, z: o.z! } : null;
}
function nextObj() {
  if (!ms) return;
  { const o0 = objOf(); if (o0?.who && o0.k === 'drive') { locals.thank(o0.who); toast('😊 ' + o0.who + ': "Çok teşekkürler evladım, eline sağlık!"', 2600); } } audio.play('step'); ms.oi++; ms.prog = 0; routeKey = '';
  if (ms.oi >= ms.m.objs.length) completeMission(); else { toast('✅ Sıradaki hedef: ' + ms.m.objs[ms.oi].label, 2600); renderObj(); renderPanelSoon(); }
}
function spawnMissionCust(o: Obj) {
  const sc = SCENARIOS.find(x => x.id === o.sc) ?? SCENARIOS[0];
  const av = new Avatar({ shirt: '#8d6e63', cap: '#444', apron: false, skin: '#e0ac85', name: '😠 Sabırsız müşteri', rank: sc.title, rankColor: '#ffb4a2' });
  av.group.position.set(o.x!, 0, o.z!); scene.add(av.group);
  missionCust = { k: -1, av, sc, name: 'Sabırsız müşteri', x: o.x!, z: o.z!, t: 0, leaving: 0 }; custs.set(-1, missionCust);
}
function updateMission(dt: number) {
  if (!ms || !me || callOpen) return; const o = objOf(); if (!o) return;
  const el = (performance.now() - ms.t0) / 1000;
  if (ms.m.limit && el > ms.m.limit) { failMission('Süre doldu!'); return; }
  const tg = objTarget(), d = tg ? Math.hypot(tg.x - P.x, tg.z - P.z) : 1e9, same = tg ? (driving ? true : zoneOf(tg.x, tg.z) === zone) : false;
  switch (o.k) {
    case 'go': if (same && d < (o.r ?? 2.2)) nextObj(); break;
    case 'work': if (!driving && same && d < 1.9 && heroSpeed === 0) { ms.prog += dt; if (ms.prog >= (o.dur ?? 3)) nextObj(); } break;
    case 'veh': if (driving && (o.veh === 'any' || driving.id === o.veh)) nextObj(); break;
    case 'drive': if (driving && d < (o.r ?? 7) && Math.abs(driving.v) < 2.5) { ms.prog += dt; if (ms.prog >= (o.dur ?? 3)) nextObj(); } break;
    case 'exit': if (!driving && d < 15) nextObj(); break;
    case 'cust': if (!missionCust) spawnMissionCust(o); break;
  }
}
function completeMission() {
  if (!ms || !me) return;
  if (catQ.blocking) { if (!catQ.popup) catQ.blockMsg(); ms.oi = Math.max(0, ms.m.objs.length - 1); ms.prog = 0; return; } const m = ms.m, el = (performance.now() - ms.t0) / 1000;
  const s2 = ms.crashes === 0, par = m.limit ? m.limit * .75 : m.objs.reduce((a, o) => a + (o.dur ?? 3), 0) + 90 + (m.drive ? 200 : 0);
  const s3 = ms.cust >= 0 ? ms.cust >= .75 : el <= par, stars = 1 + (s2 ? 1 : 0) + (s3 ? 1 : 0);
  const xp = m.xp + (stars - 1) * 25, cash = m.money + (stars === 3 ? 20 : 0);
  me.taskCounts.mission = m.n + 1; me.done++; me.dayDone++;
  let bonus = 0;
  if (m.drive) { if (s2) me.taskCounts.safe = tc('safe') + 1; const dk = dayKey(); if (tc('dcDay') !== dk) { me.taskCounts.dcDay = dk; me.taskCounts.dcN = 0; }
    if (s2 && tc('dcN') < 3) { me.taskCounts.dcN = tc('dcN') + 1; if (tc('dcN') === 3) { addMoney(100); bonus = 150; setTimeout(() => toast('🏅 Günlük görev tamam: kazasız 3 teslimat! +150 XP +100₺', 4500, true), 3000); } } }
  addMoney(cash); ms = null; objMark.visible = false; routePts = []; renderObj();
  const row = (a: string, b: string) => '<div class="row"><span>' + a + '</span><b>' + b + '</b></div>';
  showCard('<div class="ttl">GÖREV TAMAMLANDI</div><div class="sub">' + esc(m.title) + '</div><div class="box"><div class="stars">' + '<b>★</b>'.repeat(stars) + '<i>★</i>'.repeat(3 - stars) + '</div>' +
    row('⏱ Süre', fmt(el) + (s3 && ms === null && m.limit ? ' (hızlı!)' : '')) + row(m.drive ? '🚐 Kaza' : '🧹 Özen', s2 ? 'Yok 👍' : 'Var') + (m.objs.some(o => o.k === 'cust') ? row('🤝 Müşteri', s3 ? 'Çok memnun' : 'İdare eder') : '') +
    row('✨ XP', '+' + (xp + bonus)) + row('💰 Para', '+₺' + cash) + '<button id="mcOk">Devam</button></div>', 12000);
  $('mcOk').onclick = hideCard; audio.play('done'); confetti(60);
  addXp(xp + bonus, 'Görev', 'm:' + m.n); checkBadges(stars); persist(true); renderAll();
  nextCallAt = performance.now() + 9000;
}
function failMission(why: string) {
  if (!ms) return; const m = ms.m; ms = null; renderObj(); objMark.visible = false; routePts = []; audio.play('error');
  if (missionCust) { missionCust.av.dispose(); custs.delete(-1); missionCust = null; }
  showCard('<div class="ttl">GÖREV BAŞARISIZ</div><div class="sub">' + esc(why) + '</div><div class="box"><button id="retryBtn">🔁 Tekrar dene</button></div>', 0, 'fail');
  $('retryBtn').onclick = () => { hideCard(); startMission(m); };
}
// ---- hedef rehberi: ok, ışık sütunu, GPS rotası ----
function updateGuide(now: number, time: number) {
  if (now >= 0 && time >= 0) return;
  const ct = catQ.target(); const tg = ct ?? objTarget(); const ti = $('targetInfo');
  if (!tg || (!ms && !ct)) { arrow.visible = false; objMark.visible = false; routePts = []; ti.classList.add('hide'); return; }
  const gp = driving ? { x: tg.x, z: tg.z, door: false } : goalPoint(tg.x, tg.z); const gd = Math.hypot(gp.x - P.x, gp.z - P.z);
  objMark.visible = true; objMark.position.set(gp.x, 0, gp.z); objRing.scale.setScalar(1 + Math.sin(time * 4) * .08);
  arrow.visible = gd > 2.5 && camMode !== 'first'; arrow.position.set(P.x, .15, P.z); arrow.rotation.y = Math.atan2(gp.x - P.x, gp.z - P.z);
  const txt = (gp.door ? '🚪 Önce kapıdan geç · ' : '🎯 ') + (ct ? ct.label : objOf()?.label ?? '') + ' · ' + Math.round(gd) + ' m'; ti.classList.remove('hide'); if (ti.textContent !== txt) ti.textContent = txt;
  const key = gp.x.toFixed(0) + ',' + gp.z.toFixed(0);
  if (key !== routeKey || now - routeAt > 2000) { routeKey = key; routeAt = now; routePts = zone === 'out' && gd > 25 ? route(P.x, P.z, gp.x, gp.z) : [{ x: P.x, z: P.z }, gp]; }
  if (now - uiT2 > 250) { uiT2 = now; renderObj(); }
}
let uiT2 = 0;
// ---- yan işler ----
function nearHelp() { if (driving || zone !== 'out') return null; for (const h of HELPS) { if (helpCd[h.id] && Date.now() - helpCd[h.id] < HELP_COOLDOWN) continue; if (Math.hypot(P.x - h.x, P.z - h.z) < 2.4) return h; } return null; }
function finishHelp() {
  const h = HELPS.find(x => x.id === helpJob!.id)!; helpJob = null; helpCd[h.id] = Date.now(); localStorage.setItem('pm3_help', JSON.stringify(helpCd));
  addMoney(15); floatText('+30 XP', '#ff7aa8'); audio.play('coin'); toast('💗 ' + h.title + ': +30 XP, +15₺'); addXp(30, 'Yardım', h.id); persist(true);
}
let kid: { av: Avatar; follow: boolean } | null = null, kidAt = performance.now() + 60000;
function spawnKid() {
  const h = HELPS[Math.floor(Math.random() * HELPS.length)]; if (!h) return;
  const av = new Avatar({ shirt: '#ff8fab', cap: '#ffd166', apron: false, skin: '#f1c27d', name: '😢 Kayıp çocuk', rank: 'Annesini arıyor', rankColor: '#f9a8d4' });
  av.group.scale.setScalar(.62); av.group.position.set(h.x + 1.2, 0, h.z + 1.2); world.collide(av.group.position); scene.add(av.group); kid = { av, follow: false };
}
function updateKid(dt: number) {
  if (!me) return;
  if (!kid) { if (performance.now() > kidAt) { kidAt = performance.now() + 240000; spawnKid(); } return; }
  const g = kid.av.group.position; kid.av.tagsVisible = zone === 'out';
  if (kid.follow) {
    const dx = P.x - g.x, dz = P.z - g.z, d = Math.hypot(dx, dz);
    if (driving) { g.set(P.x + 2, 0, P.z + 2); } else if (d > 1.6) { const sp = Math.min(d * 2, 8) * dt; g.x += dx / d * sp; g.z += dz / d * sp; kid.av.group.rotation.y = Math.atan2(dx, dz); kid.av.animate(dt, 3, false); } else kid.av.animate(dt, 0, false);
    if (Math.hypot(g.x, g.z - 12.5) < 3.5) {
      me.taskCounts.kids = tc('kids') + 1; addMoney(25); kid.av.showEmote('🥰'); const k = kid; kid = null; setTimeout(() => k.av.dispose(), 2500);
      toast('🧒 Çocuk annesine kavuştu! "Çok teşekkürler evladım!" +60 XP, +25₺', 4500, true); confetti(40); addXp(60, 'Kayıp çocuk', 'kid'); checkBadges(0); persist(true);
    }
  } else kid.av.animate(dt, 0, true);
}
// ---- dünya: trafik, polis, gün döngüsü, maaş, korna, radyo ----
const traffic: { v: Vehicle; pts: [number, number][]; seg: number; t: number; dir: number; sp: number; cur: number; off: number }[] = [];
trafficRoads(6).forEach((r, i) => { const v = new Vehicle((['car', 'taxi', 'car', 'car', 'taxi', 'car'] as VehKind[])[i], false, scene); v.ai = true; traffic.push({ v, pts: r.p as [number, number][], seg: Math.floor(r.p.length / 2) % Math.max(1, r.p.length - 1), t: .5, dir: i % 2 ? 1 : -1, sp: 6 + (i % 3) * 1.5, cur: 0, off: r.w / 4 }); vehicles.push(v); });
function updateTraffic(dt: number) {
  for (const a of traffic) {
    const p = a.pts; if (p.length < 2) continue; let A = p[a.seg], B = p[a.seg + 1];
    let fx = (B[0] - A[0]) * a.dir, fz = (B[1] - A[1]) * a.dir; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    const ax = a.v.x + fx * 6, az = a.v.z + fz * 6;
    let block = Math.hypot(ax - P.x, az - P.z) < 4 || life.anyNear(ax, az, 2.2); if (!block) for (const o of vehicles) if (o !== a.v && Math.hypot(o.x - ax, o.z - az) < 3.5) { block = true; break; }
    if (police && Math.hypot(police.v.x - ax, police.v.z - az) < 4) block = true;
    a.cur += ((block ? 0 : a.sp) - a.cur) * Math.min(1, dt * (block ? 6 : 1.5));
    a.t += a.dir * a.cur * dt / L;
    if (a.t > 1) { if (a.seg < p.length - 2) { a.seg++; a.t = 0; } else { a.dir = -1; a.t = 1; } }
    else if (a.t < 0) { if (a.seg > 0) { a.seg--; a.t = 1; } else { a.dir = 1; a.t = 0; } }
    A = p[a.seg]; B = p[a.seg + 1];
    const x = A[0] + (B[0] - A[0]) * a.t, z = A[1] + (B[1] - A[1]) * a.t;
    a.v.x = x + fz * a.off * -1; a.v.z = z + fx * a.off; let dh = Math.atan2(fx, fz) - a.v.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); a.v.h += dh * Math.min(1, dt * 5); a.v.sync();
  }
}
batchStatic(world);
const life = new Life(world, scene, vehicles, news, k => audio.play(k as 'horn'), isTouch);
const catQ = new CatQuest({
  life, scene, P, heroYaw: () => hero.group.rotation.y, driving: () => driving, zone: () => zone, me: () => me, money, setMoney: v => { if (me) { me.taskCounts.money = v; renderHud(); } },
  addXp: (d, w, id) => addXp(d, w, id), toast: (t, ms, big) => toast(t, ms, big), sfx: k => audio.play(k as 'crash'), confetti: n => confetti(n),
  missionAccident: () => { if (ms) ms.crashes++; }, persist: () => persist(true), refresh: () => { routeKey = ''; renderObj(); renderPanelSoon(); }, routeReset: () => { routeKey = ''; },
});
const headL = new THREE.SpotLight('#fff3c4', 0, 45, .55, .5, 1.2); scene.add(headL, headL.target);
let clockOverride: number | null = null, dayT = 0, salaryAt = performance.now();
function updateWorldExtras(dt: number, time: number, now: number) {
  updateTraffic(dt); updatePolice(dt, time); updateKid(dt);
  if (now - dayT > 400) {
    dayT = now;
    world.setTime(clockOverride ?? (Date.now() % 600000) / 600000);
    if (NIGHT.glow) NIGHT.glow.opacity = .46 * Math.max(0, world.night - .05);
    updateVehicleBeams(world.night);
    renderer.toneMappingExposure = 1.02 + world.night * 0.16;
    if (bloomPass) bloomPass.strength = 0.22 + world.night * 0.1;
    updateTrafficLights(Date.now());
  }
  if (driving && world.night > .3) { const h = driving.h; headL.intensity = 80 * world.night; headL.position.set(driving.x + Math.sin(h) * 2.2, 1.1, driving.z + Math.cos(h) * 2.2); headL.target.position.set(driving.x + Math.sin(h) * 16, 0, driving.z + Math.cos(h) * 16); headL.target.updateMatrixWorld(); } else headL.intensity = 0;
  if (me && starLvl > 0 && now - lastHitAt > 90000) { starLvl--; pedHits = Math.min(pedHits, starLvl); lastHitAt = now; renderHud(); }
  if (me && now - salaryAt > 300000) { salaryAt = now; addMoney(20); toast('💵 Maaş yattı: +20₺', 2200); }
  if (nextCallAt) nextCallAt = 0; // MO-25: no forced boss calls
}
let newsT = 0;
function news(s: string) { const el = $('ticker'); el.textContent = '📰 ' + s.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ''); el.classList.remove('hide'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); clearTimeout(newsT); newsT = window.setTimeout(() => el.classList.add('hide'), 7500); }
function horn() { if (!me) return; if (rankOf(me.points).level < 2) { toast('🔒 Korna 2. seviyede açılır', 1800); return; } audio.play('horn'); const o = driving ?? { x: P.x, z: P.z }; for (const n of npcs) { const g = n.av.group.position; if (Math.hypot(g.x - o.x, g.z - o.z) < 14) n.hop(o.x, o.z); } life.scare(o.x, o.z, 16); }
function radioNext() { if (!driving) { toast('📻 Radyo araçta çalışır', 1600); return; } if (!audio.radioOn) audio.radio(true, 0); else if (audio.station < 2) audio.radio(true, audio.station + 1); else audio.radio(false); toast(audio.radioOn ? '📻 ' + Audio.STATIONS[audio.station] : '📻 Radyo kapalı', 1600); }
addEventListener('keydown', e => { if (!me || e.repeat) return; const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return; const k = e.key.toLowerCase(); if (k === 'h') horn(); else if (k === 'r' && driving) radioNext(); });
$('dH').addEventListener('pointerdown', e => { e.preventDefault(); horn(); });
$('dRadio').addEventListener('pointerdown', e => { e.preventDefault(); radioNext(); });
wipeLegacySimSaves();
const sim = new SupermarketSim({
  scene, world, audio, heroGroup: hero.group, P,
  getZone: () => zone,
  toast, confetti,
  onEarn: total => {
    if (!me) return;
    me.taskCounts.marketSeason = MARKET_SEASON;
    me.taskCounts.marketProfit = Math.round((sim.state.netProfit ?? 0) * 100) / 100;
    me.taskCounts.marketDay = sim.state.day ?? 1;
    me.taskCounts.marketSold = sim.state.itemsSold ?? 0;
    me.taskCounts.marketEarned = Math.round(total * 100) / 100;
    players.set(me.id, me);
    persist(true);
    net.updateMeta(metaOf());
  },
  getLeaderboard: () => {
    type E = { id: string; name: string; earned: number; profit: number; day: number; sold: number; online: boolean; isMe: boolean };
    const byId = new Map<string, E>();
    const onlineMap = new Map(online.map(o => [o.id, o]));
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    for (const p of players.values()) {
      const tc = p.taskCounts ?? {};
      if (tc.marketSeason !== MARKET_SEASON) continue; // eski sezon / eski oyuncular gösterilmez
      byId.set(p.id, { id: p.id, name: p.name, earned: Math.max(0, num(tc.marketEarned)), profit: num(tc.marketProfit), day: Math.max(1, num(tc.marketDay)), sold: num(tc.marketSold), online: onlineMap.has(p.id), isMe: !!me && p.id === me.id });
    }
    for (const o of online) {
      if (o.marketSeason !== MARKET_SEASON) continue;
      const prev = byId.get(o.id);
      byId.set(o.id, { id: o.id, name: o.name, earned: Math.max(prev?.earned ?? 0, num(o.marketEarned)), profit: prev && prev.earned > num(o.marketEarned) ? prev.profit : num(o.marketProfit), day: Math.max(prev?.day ?? 1, num(o.marketDay)), sold: Math.max(prev?.sold ?? 0, num(o.marketSold)), online: true, isMe: !!me && o.id === me.id });
    }
    if (me) {
      byId.set(me.id, { id: me.id, name: me.name, earned: sim.state.totalEarned ?? 0, profit: sim.state.netProfit ?? 0, day: sim.state.day ?? 1, sold: sim.state.itemsSold ?? 0, online: true, isMe: true });
    }
    return [...byId.values()].sort((a, b) => (b.profit - a.profit) || (b.earned - a.earned));
  },
});
const charCreator = new CharCreator({
  getPlayerKey: () => {
    if (me) return me.id;
    const raw = ($('nameInput') as HTMLInputElement)?.value?.trim();
    return raw ? keyOf(raw) : undefined;
  },
  onSave: cfg => {
    hero.setCustom(cfg);
    if (me) {
      net.updateMeta(metaOf());
      toast('🎨 Karakterin güncellendi!', 2000);
    }
  },
});
charCreator.updateLoginBadge();
hero.setCustom(charCreator.current);
document.getElementById('btnLoginChar')?.addEventListener('click', () => { audio.play('click'); charCreator.open(); });
document.getElementById('simCharBtn')?.addEventListener('click', () => { audio.play('click'); charCreator.open(); });

function interact() {
  if (!me || talking || fading || callOpen || tutOpen || catQ.popup || aptPinOpen || sim.modalOpen || charCreator.isOpen) return;
  if (nearAptDoor()) { openAptPin(); return; }
  if (nearDepoEntry()) { enterDepo(); return; }
  if (nearDepoExit()) { exitDepo(); return; }
  if (nearAptExit()) { exitApt(); return; }
  if (nearBbq()) { interactBbq(); return; }
  if (catQ.interact()) return;
  if (sim.interact()) return;
  if (driving) { if (Math.abs(driving.v) < 3) exitVehicle(); else toast('Önce yavaşla 🚦', 1400); return; }
  { const cp = catQ.prompt(); if (cp && !driving) { $('prompt').classList.remove('hide'); $('promptText').innerHTML = cp; $('promptFill').style.width = '0'; $('mobileAct').textContent = '🐱'; return; } }
  const nc = nearCust(); if (nc) { talk(nc); return; }
  const nd = nearDoor(1.5); if (nd) { passDoor(nd.d); return; }
  if (kid && !kid.follow && Math.hypot(P.x - kid.av.group.position.x, P.z - kid.av.group.position.z) < 2.6) { kid.follow = true; kid.av.showEmote('😢'); toast('🧒 "Annemi kaybettim!" — Çocuğu marketin kapısına götür, annesi orada bekliyor.', 4500, true); return; }
  const nv = nearVehicle(); if (nv) { enterVehicle(nv); return; }
  const hp = nearHelp(); if (hp && !helpJob) { helpJob = { id: hp.id, t: 0 }; audio.play('click'); }
}
function emote(e: string) { if (!me) return; hero.showEmote(e); net.sendEmote(me.id, e); audio.play('emote'); }
function metaOf(): PresenceMeta { const r = rankOf(me!.points); return { id: me!.id, name: me!.name, rank: r.rank.name, color: me!.color, points: me!.points, at: Date.now(), char: charCreator.current, marketEarned: Math.round((sim.state.totalEarned ?? 0) * 100) / 100, marketSeason: MARKET_SEASON, marketProfit: Math.round((sim.state.netProfit ?? 0) * 100) / 100, marketDay: sim.state.day ?? 1, marketSold: sim.state.itemsSold ?? 0 }; }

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
  $('pPoints').textContent = String(r.level); $('rankFill').style.width = Math.round(r.progress * 100) + '%';
  $('pMoney').textContent = '₺' + money(); $('pStars').textContent = starLvl ? '★'.repeat(starLvl) : '';
  $('rankNext').textContent = me.points + ' XP · Seviye ' + (r.level + 1) + ' için ' + r.toNext + ' XP';
  hero.setPlate(me.name, 'Sv.' + r.level + ' ' + r.rank.name, r.rank.color, true);
}
function renderObj() {
  const box = $('objBox'); const o = objOf(); const ct = catQ.target();
  if (ct) { box.classList.remove('hide'); $('objTitle').textContent = '🐱 ' + catQ.title(); $('objText').textContent = 'Hedef: ' + ct.label; $('objTimer').textContent = ms && ms.m.limit ? '⏱ Görev süresi: ' + fmt(Math.max(0, ms.m.limit - (performance.now() - ms.t0) / 1000)) : ''; return; }
  if (catQ.phase === 'treat' || catQ.phase === 'choice') { box.classList.remove('hide'); $('objTitle').textContent = '🐱 KEDİ KAZASI'; $('objText').textContent = 'Hedef: Tedavinin bitmesini bekle'; $('objTimer').textContent = ''; return; }
  if (!ms || !o) { box.classList.add('hide'); return; }
  box.classList.remove('hide'); $('objTitle').textContent = 'GÖREV ' + ms.m.n + ' · ' + ms.m.title.toLocaleUpperCase('tr-TR');
  $('objText').textContent = 'Hedef: ' + o.label;
  const el = (performance.now() - ms.t0) / 1000; $('objTimer').textContent = ms.m.limit ? '⏱ ' + fmt(Math.max(0, ms.m.limit - el)) : '';
}
let panelT = 0; function renderPanelSoon() { if (!panelT) panelT = window.setTimeout(() => { panelT = 0; renderPanel(); }, 250); }
function renderAll() { renderHud(); renderPanel(); }
const LOGN: Record<string, string> = { 'crash-ped': '😵 Yayaya çarpma', crash: '💥 Kaza', tut: '📝 Kaza tutanağı', police: '🚓 Polis cezası', kid: '🧒 Kayıp çocuk', daily: '🏅 Günlük görev', salary: '💵 Maaş', cat: '🐱 Kediye çarpma', cathome: '😻 Kedi sokağına bırakıldı' };
function logName(id: string) {
  if (LOGN[id]) return LOGN[id];
  if (id.startsWith('m:')) { const n = +id.slice(2); return '🎬 Görev ' + n + ' · ' + missionFor(n).title; }
  if (id.startsWith('cust-')) return '🤝 Müşteri';
  const hp = HELPS.find(x => x.id === id); if (hp) return '💗 ' + hp.title;
  const t = TASK_BY_ID.get(id); return t ? t.title : 'Etkinlik';
}
function renderPanel() {
  if (!me) return; let h = ''; const r = rankOf(me.points);
  if (tab === 'tasks') {
    const n = curMissionN(), m = ms ? ms.m : missionFor(n);
    h += '<div class="sec">🎬 ' + (ms ? 'Aktif görev' : 'Sıradaki görev') + '</div><div class="tk mis"><h3>GÖREV ' + m.n + ' · ' + esc(m.title) + '</h3><span class="p">+' + m.xp + ' XP · ₺' + m.money + '</span><small>' +
      m.objs.map((o, i) => ms && i < ms.oi ? '<span class="ok">✔ ' + esc(o.label) + '</span>' : ms && i === ms.oi ? '<span class="cur">▶ ' + esc(o.label) + '</span>' : '○ ' + esc(o.label)).join('<br>') +
      (m.limit ? '<br>⏱ Süre sınırı: ' + fmt(m.limit) : '') + '</small>' + (ms ? '' : '<button data-call="1">📞 Hacı Pehlivan\'ı ara</button>') + '</div>';
    if (n > 12 || (ms && ms.m.n > 12)) h += '<p class="empty">🏆 Hikâye bitti! Artık serbest teslimatlar geliyor.</p>';
    const dcN = tc('dcDay') === dayKey() ? tc('dcN') : 0;
    h += '<div class="sec">🏅 Günlük görev</div><div class="tk"><h3>Kazasız 3 teslimat</h3><span class="p">+150 XP · ₺100</span><small>' + '🟩'.repeat(dcN) + '⬜'.repeat(3 - dcN) + ' ' + dcN + '/3</small></div>';
    const freeC = [...custs.values()].filter(c => c.k >= 0 && !c.leaving && !claimedByOther(c)).length, freeH = HELPS.filter(x => !helpCd[x.id] || Date.now() - helpCd[x.id] > HELP_COOLDOWN).length;
    h += '<div class="sec">✨ Yan işler (isteğe bağlı)</div><div class="pp"><i style="background:#ff3b30"></i><span>Kızgın müşteri<small>Haritada kırmızı nokta · iyi iletişim = XP + bahşiş</small></span><b>' + freeC + '</b></div>' +
      '<div class="pp"><i style="background:#ff7aa8"></i><span>Mahalleye yardım<small>Pembe noktalar · +30 XP, +15₺</small></span><b>' + freeH + '</b></div>' +
      '<div class="pp"><i style="background:#f472b6"></i><span>Kayıp çocuk<small>' + (kid ? (kid.follow ? 'Çocuğu marketin kapısına götür!' : 'Haritada pembe yıldız') : 'Şu an kayıp çocuk yok') + '</small></span><b>' + (kid ? '1' : '0') + '</b></div>';
    h += '<div class="sec">💰 Cüzdan</div><p class="empty">₺' + money() + ' · Her 5 dakikada maaş +20₺, mutlu müşteriden bahşiş.</p>';
    h += '<div class="sec">🔓 Seviye ödülleri</div>' + [[2, '📯 Korna (H)'], [3, '🚚 Ford Transit'], [3, '🟢 Tezgâhtar rozeti'], [5, '🔵 Reyon Sorumlusu'], [7, '🟣 Usta'], [10, '🟡 Pehlivan']].map(([lv, t]) => '<div class="pp"><i style="background:' + (r.level >= (lv as number) ? '#22c55e' : '#cbd5e1') + '"></i><span>' + t + '</span><b>Sv. ' + lv + '</b></div>').join('');
    h += '<div class="sec">🎖️ Rozetler</div><div class="badges">' + BADGES.map(b => '<span class="' + (me!.completed.includes('b:' + b.id) ? '' : 'off') + '" title="' + esc(b.desc) + '">' + b.icon + ' ' + esc(b.name) + '</span>').join('') + '</div>';
  } else if (tab === 'board') {
    const lb = [...players.values()].sort((a, b) => b.points - a.points).slice(0, 25);
    h = '<p class="empty">' + (net.mode === 'online' ? '🟢 Canlı: herkes aynı tabloyu görüyor.' : '💾 Çevrimdışı: bu cihazdaki kayıtlar.') + '</p><ol class="lb">' + lb.map(q => { const rr = rankOf(q.points); return '<li class="' + (q.id === me!.id ? 'me' : '') + '"><span>' + esc(q.name) + ' <small class="mut">' + rr.rank.name + '</small></span><b>Sv. ' + rr.level + ' · ' + q.points + ' XP</b></li>'; }).join('') + '</ol>';
    h += '<div class="sec">Rütbeler</div>' + RANKS.map(x => '<div class="pp"><i style="background:' + x.color + '"></i><span>' + x.name + '</span><b>Sv. ' + x.lv + '+</b></div>').join('');
  } else if (tab === 'players') {
    const list = online.length ? online : [metaOf()];
    h = '<p class="empty">Şu an dünyada ' + list.length + ' çalışan var. İsimleri başlarının üstünde görürsün.</p>' + list.map(o => {
      const p = peers.get(o.id), isMe = o.id === me!.id; const pos = isMe ? P : p?.av.group.position;
      const where = pos ? (isInsideMarket(pos.x, pos.z) ? '🏪 Markette' : '🌍 Dışarıda') : '…';
      return '<div class="pp"><i style="background:' + o.color + '"></i><span>' + esc(o.name) + (isMe ? ' (sen)' : '') + '<small>' + o.rank + ' · Sv. ' + rankOf(o.points).level + '</small></span><b>' + where + '</b></div>';
    }).join('');
  } else {
    h = me.log.length ? '<ul class="log">' + me.log.map(l => { const d = new Date(l.at);
      return '<li><span>' + esc(logName(l.id)) + ' <small class="mut">' + d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) + '</small></span>' + (l.p ? '<b class="' + (l.p < 0 ? 'neg' : '') + '">' + (l.p > 0 ? '+' : '') + l.p + ' XP</b>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="empty">Henüz kayıt yok.</p>';
    h += '<div class="sec">İstatistik</div><p class="empty">Toplam ' + me.done + ' görev · ' + tc('happy') + ' mutlu müşteri · ' + tc('safe') + ' kazasız sürüş.</p>';
  }
  $('panelBody').innerHTML = h;
}
$('panelBody').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button[data-call]'); if (b && !ms && !callOpen) { setPanel(false); callBoss(); } });
$('tabs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; tab = b.dataset.t as typeof tab; for (const x of $('tabs').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b)); renderPanel(); });
function setPanel(open: boolean) {
  $('panel').classList.toggle('closed', !open);
  document.body.classList.toggle('sheet-open', open && isMobileUI());
  if (open) renderPanel();
}
function togglePanel() { setPanel($('panel').classList.contains('closed')); }
function toggleSound() { const on = audio.toggle(); ambience.start(); ambience.setMuted(); $('btnSound').textContent = on ? '🔊' : '🔇'; $('menuSound').textContent = (on ? '🔊' : '🔇') + ' Ses'; toast(on ? 'Ses açık' : 'Ses kapalı', 1200); }
$('btnPanel').onclick = togglePanel; $('btnCam').onclick = cycleCam; $('btnSound').onclick = toggleSound; $('btnSound').textContent = audio.enabled ? '🔊' : '🔇'; $('menuSound').textContent = (audio.enabled ? '🔊' : '🔇') + ' Ses';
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
  me.name = name; cur();
  localStorage.setItem('pm3_last', name);
  players.set(me.id, me);
  hero.group.visible = true;
  if (me.pos && Number.isFinite(me.pos.x) && localStorage.getItem('pm3_world') === 'osm1') { P.set(me.pos.x, 0, me.pos.z); hero.group.rotation.y = me.pos.ry; yaw = me.pos.ry + Math.PI; toast('📍 Kaldığın yerden devam ediyorsun'); }
  else { P.set(0, 0, 13); hero.group.rotation.y = Math.PI; yaw = 0; }
  zone = zoneOf(P.x, P.z); snapCam = true; fading = false;
  localStorage.setItem('pm3_world', 'osm1');
  world.collide(P);
  $('login').classList.add('hide'); $('hud').classList.remove('hide');
  ambience.setActive(true); ambience.start();
  await net.join(metaOf()); persist(true);
  me.active = []; {
    const tc = me.taskCounts ?? {};
    const fresh = tc.marketSeason !== MARKET_SEASON;
    if (fresh) { tc.marketSeason = MARKET_SEASON; tc.marketEarned = 0; tc.marketProfit = 0; tc.marketDay = 1; tc.marketSold = 0; me.taskCounts = tc; }
    sim.setPlayer(me.id, fresh ? 0 : (tc.marketEarned ?? 0), fresh ? undefined : { profit: tc.marketProfit ?? 0, sold: tc.marketSold ?? 0, day: tc.marketDay ?? 1 });
    if (fresh) persist(true);
  } renderAll(); nextCallAt = 0; sim.setHudVisible(true);
  toast('Hoş geldin ' + name + '! Pehlivan Market seni bekliyor 🛒', 3200, true);
});
async function logout() { if (!me) return; ambience.setActive(false); // çıkışta ambiyans susar
  if (driving) exitVehicle(); persist(true); working = null; await net.leave(); me = null; hero.group.visible = false; for (const p of peers.values()) p.av.dispose(); peers.clear(); ms = null; renderObj(); sim.setHudVisible(false); $('hud').classList.add('hide'); $('login').classList.remove('hide'); renderKnown(); }
addEventListener('pagehide', () => { if (me) persist(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && me) persist(true); ambience.setBackground(document.hidden); });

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
  if (routePts.length > 1) { mg.strokeStyle = '#7c3aed'; mg.lineWidth = 5 / sc; mg.lineJoin = 'round'; mg.lineCap = 'round'; mg.globalAlpha = .85; mg.beginPath(); mg.moveTo(P.x, P.z); for (const q of routePts.slice(1)) mg.lineTo(q.x, q.z); mg.stroke(); mg.globalAlpha = 1; }
  { const tg = objTarget(); if (tg) { mg.fillStyle = '#ffd23f'; mg.strokeStyle = '#111'; mg.lineWidth = 1.5 / sc; mg.beginPath(); mg.arc(tg.x, tg.z, 6 / sc, 0, 7); mg.fill(); mg.stroke(); } }
  mg.fillStyle = 'rgba(40,40,60,.75)'; for (const q of life.peds) { if (Math.abs(q.x - P.x) > 90 || Math.abs(q.z - P.z) > 90) continue; mg.beginPath(); mg.arc(q.x, q.z, 1.7 / Math.max(.5, sc), 0, 7); mg.fill(); }
  for (const hp of HELPS) if (!helpCd[hp.id] || Date.now() - helpCd[hp.id] > HELP_COOLDOWN) { mg.fillStyle = '#ff7aa8'; mg.beginPath(); mg.arc(hp.x, hp.z, 3 / sc, 0, 7); mg.fill(); }
  if (kid) { mg.fillStyle = '#f472b6'; mg.font = (14 / sc) + 'px system-ui'; mg.textAlign = 'center'; mg.fillText('★', kid.av.group.position.x, kid.av.group.position.z + 5 / sc); }
  if (police) { mg.fillStyle = Math.floor(performance.now() / 250) % 2 ? '#2563eb' : '#ef4444'; mg.beginPath(); mg.arc(police.v.x, police.v.z, 5 / sc, 0, 7); mg.fill(); }
  for (const p of peers.values()) { mg.fillStyle = p.meta?.color ?? '#3a86ff'; mg.beginPath(); mg.arc(p.av.group.position.x, p.av.group.position.z, 2.4, 0, 7); mg.fill(); mg.strokeStyle = '#fff'; mg.lineWidth = .8; mg.stroke(); }
  mg.restore();
  mg.save(); mg.translate(R, R); mg.rotate(Math.PI - hero.group.rotation.y + th);
  mg.fillStyle = '#c8202f'; mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.beginPath(); mg.moveTo(0, -9); mg.lineTo(7, 7); mg.lineTo(0, 3); mg.lineTo(-7, 7); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
  mg.fillStyle = 'rgba(255,255,255,.9)'; mg.font = '700 13px system-ui'; mg.textAlign = 'center'; mg.fillText('K', R + Math.sin(th) * (R - 12), R - Math.cos(th) * (R - 12) + 4);
}

// ---------- Çarpışma: insanlar birbirinin, yayadaki oyuncu park etmiş araçların içinden geçemez ----------
const PR = .35; // oyuncu yarıçapı
type Body = { x: number; z: number; r: number; mv?: { x: number; z: number } | null };
const bodies: Body[] = [], bodyGrid = new Map<number, number[]>();
const bkey = (x: number, z: number) => (Math.floor(x / 4) + 512) * 1024 + Math.floor(z / 4) + 512;
/** yakındaki insanlar (aynı bölgede): NPC müşteriler, kızgın müşteriler, yayalar, mahalle sakinleri, diğer oyuncular, kayıp çocuk */
function collectBodies() {
  bodies.length = 0; bodyGrid.clear();
  const add = (x: number, z: number, r: number, mv?: { x: number; z: number } | null) => { if (zoneOf(x, z) !== zone) return; const i = bodies.push({ x, z, r, mv }) - 1; const k = bkey(x, z); let l = bodyGrid.get(k); if (!l) bodyGrid.set(k, l = []); l.push(i); };
  for (const n of npcs) if (!n.down) add(n.av.group.position.x, n.av.group.position.z, .32, n.av.group.position);
  for (const c of custs.values()) if (!c.leaving) add(c.x, c.z, .32);
  for (const l of locals.list) add(l.x, l.z, .32);
  if (zone === 'out') {
    for (const p of life.peds) if (p.fall <= 0) add(p.x, p.z, .3, p);
    if (kid && !kid.follow) add(kid.av.group.position.x, kid.av.group.position.z, .22);
  }
  for (const [id, p] of peers) if (!vehicles.some(v => v.driver === id)) { const g = p.av.group.position; add(g.x, g.z, .32); }
}
function nearBodies(x: number, z: number, f: (b: Body) => void) {
  const ci = Math.floor(x / 4), cj = Math.floor(z / 4);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const l = bodyGrid.get((i + 512) * 1024 + j + 512); if (l) for (const k of l) f(bodies[k]); }
}
/** daire-daire itme: oyuncuyu kişiden dışarı iter (merkeze göre yön; tam üst üste ise sabit yön) */
function separatePlayer() {
  if (!me || driving) return;
  let moved = false;
  for (let it = 0; it < 2; it++) nearBodies(P.x, P.z, b => {
    const rr = PR + b.r; let dx = P.x - b.x, dz = P.z - b.z; const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return;
    if (d2 < 1e-6) { dx = 1; dz = 0; P.x = b.x + rr; moved = true; return; }
    const d = Math.sqrt(d2), k = (rr - d) / d; P.x += dx * k; P.z += dz * k; moved = true;
  });
  if (moved) { world.collide(P); if (zone !== 'out') world.push(P); }
  // itme sonrası bölge değişmesin diye: kişi itmesi oyuncuyu duvarın/kapının ötesine taşıyamaz (duvarlar collide ile korunur)
}
/** yayadaki oyuncu park etmiş / duran araçların içinden geçemez (dönen dikdörtgen) */
function vehiclePush() {
  if (!me || driving || zone !== 'out') return;
  const list: Vehicle[] = [...vehicles]; for (const t of traffic) list.push(t.v); if (police) list.push(police.v);
  for (const v of list) {
    if (Math.abs(v.x - P.x) > 6 || Math.abs(v.z - P.z) > 6) continue;
    const c = Math.cos(v.h), s = Math.sin(v.h), dx = P.x - v.x, dz = P.z - v.z;
    // yerel: sağ = (cos h, -sin h), ileri = (sin h, cos h)
    const lx = dx * c - dz * s, lz = dx * s + dz * c, hw = v.r + PR, hl = v.len / 2 + PR;
    if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) continue;
    const px = hw - Math.abs(lx), pz = hl - Math.abs(lz); let nx = lx, nz = lz;
    if (px < pz) nx = lx + (lx >= 0 ? px : -px); else nz = lz + (lz >= 0 ? pz : -pz);
    P.x = v.x + nx * c + nz * s; P.z = v.z - nx * s + nz * c;
  }
}
/** yayalar / NPC'ler birbirinin içinden geçmesin: yakın çiftleri yarım yarım ayır (ızgara, yalnızca komşu hücreler) */
function separateCrowd() {
  const mv = bodies.filter(b => b.mv);
  if (mv.length < 2) return;
  const g = new Map<number, Body[]>();
  for (const b of mv) { const k = bkey(b.x, b.z); let l = g.get(k); if (!l) g.set(k, l = []); l.push(b); }
  for (let pass = 0; pass < 2; pass++) for (let bi = 0; bi < mv.length; bi++) {
    const b = mv[bi], bp = b.mv!;
    const ci = Math.floor(bp.x / 4), cj = Math.floor(bp.z / 4);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const l = g.get((i + 512) * 1024 + j + 512); if (!l) continue;
      for (const o of l) {
        if (o === b) continue;
        const op = o.mv!, rr = b.r + o.r; let dx = bp.x - op.x, dz = bp.z - op.z; const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        if (d2 < 1e-8) { dx = Math.cos(bi * 2.4); dz = Math.sin(bi * 2.4); bp.x += dx * rr * .5; bp.z += dz * rr * .5; continue; }
        const d = Math.sqrt(d2), k = (rr - d) / d * .5; bp.x += dx * k; bp.z += dz * k;
      }
    }
  }
}
// ---------- Ana döngü ----------
const camLook = new THREE.Vector3(), camPos = new THREE.Vector3(0, 30, 40), ray = new THREE.Raycaster();
let curbAt = 0;
let lastPosAt = 0, last = performance.now(), mmT = 0, posT = 0, lastSent = '', uiT = 0, intro = 0;
function loop(now: number) {
  const dt = Math.min(.05, (now - last) / 1000), rdt = Math.min(1, (now - last) / 1000); last = now; const time = now / 1000;
  if (me) {
    crashCd -= dt;
    if (driving) {
      const v = driving;
      const gas = (keys.w || keys.arrowup || drv.g ? 1 : 0) - (keys.s || keys.arrowdown || drv.b ? 1 : 0);
      const st = (keys.a || keys.arrowleft || drv.l ? 1 : 0) - (keys.d || keys.arrowright || drv.r ? 1 : 0);
      const sp0 = Math.abs(v.v);
      const peds = [...npcs.filter(n => !n.down).map(n => ({ x: n.av.group.position.x, z: n.av.group.position.z, hit: () => n.fall() })), ...life.near(v.x, v.z, 9)];
      catQ.checkHit(v);
      for (const n of npcs) { const g = n.av.group.position; if (!n.down && sp0 > 3 && Math.hypot(g.x - v.x, g.z - v.z) < 5 + sp0 * .3) n.hop(v.x, v.z); }
      const frozen = tutOpen || callOpen || (police && police.phase === 'talk');
      const res = v.drive(dt, frozen ? { gas: 0, steer: 0, hand: true } : { gas, steer: st, hand: !!keys[' '] }, world, vehicles, peds);
      if (frozen) v.v *= .8;
      if (res.curb > 2.2 && now - curbAt > 3500) { curbAt = now; toast('🚧 Kaldırıma çıkamazsın, yolda kal!', 1500); audio.play('click'); }
      if (res.ped) crash(sp0 * 3.6, 'ped'); else if (res.hitVeh && res.impact > 1.6) crash(res.impact, 'car', res.hitVeh); else if (res.impact > 2.4) crash(res.impact, 'wall');
      P.set(v.x, 0, v.z); hero.group.rotation.y = v.h; heroSpeed = 0;
      $('spd').textContent = String(Math.round(Math.abs(v.v) * 3.6));
      if (now - vehT > 100) { vehT = now; sendVeh(v, me.id); }
    } else {
    // hareket (kameraya göre)
    let ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joy.x;
    let iz = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + joy.y;
    const m = Math.min(1, Math.hypot(ix, iz));
    const busy = !!helpJob || fading || aptPinOpen || tutOpen || (!!police && police.phase === 'talk');
    doorCd -= dt;
    if (!driving && !fading && doorCd <= 0) { const nd = nearDoor(.9); if (nd && nd.d.auto && Math.abs(P.x - (zone === 'out' ? nd.d.out.x : nd.d.inn.x)) < nd.d.w && Math.abs(P.z - (zone === 'out' ? nd.d.out.z : nd.d.inn.z)) < .85) passDoor(nd.d); }
    if (m > .12 && !busy) {
      const a = Math.atan2(ix, iz); ix = Math.sin(a) * m; iz = Math.cos(a) * m;
      const cy = camMode === 'orbit' ? orbitAng : yaw;
      const dx = ix * Math.cos(cy) + iz * Math.sin(cy), dz = -ix * Math.sin(cy) + iz * Math.cos(cy);
      const sprint = keys.shift || sprintToggle || !!joy.full;
      const sp = (sprint ? 7.8 : 4.4) * m;
      P.x += dx * sp * dt; P.z += dz * sp * dt;
      if (zone === 'apt') { world.aptCollide(P); }
      else if (zone === 'depo') { world.depoCollide(P); }
      else { P.y = 0; world.collide(P); vehiclePush(); separatePlayer(); }
      const target = camMode === 'first' ? yaw + Math.PI : Math.atan2(dx, dz);
      let d = target - hero.group.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); hero.group.rotation.y += d * Math.min(1, dt * 12);
      heroSpeed = sp;
    } else heroSpeed = 0;
    if (zone === 'apt') world.aptCollide(P);
    if (zone === 'depo') world.depoCollide(P);
    if (bbqState === 'cooking') {
      bbqProg += dt;
      if (bbqProg >= 2.6) {
        bbqState = 'ready'; bbqProg = 2.6; world.setBbqState('ready');
        audio.play('step'); toast('🍢 Mangal pişti! [E] ile al ve afiyetle ye!', 2800, true);
      }
    }
    if (camMode === 'first' && m <= .12) hero.group.rotation.y = yaw + Math.PI;
    }
    if (helpJob) { helpJob.t += rdt; if (helpJob.t >= 2) finishHelp(); }
    updateMission(rdt);
    hero.animate(dt, heroSpeed, !!helpJob || (!!ms && ms.prog > 0 && objOf()?.k === 'work'));
    updateGuide(now, time);
    sim.update(dt, time);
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
  const head = new THREE.Vector3(P.x, P.y + 1.55, P.z);
  if (driving) zone = 'out';
  const inZone = zone === 'in';
  const inApt = zone === 'apt';
  const inDepo = zone === 'depo';
  const onTerrace = inApt && P.y >= APT_TOP_Y - 0.5 && P.x < -2.2;
  syncZoneVis();
  if (me) { ambience.setEnv(inZone || inDepo || (inApt && !onTerrace), world.night); ambience.update(); }
  if (!me) { intro += dt * .05; camPos.set(Math.sin(intro) * 46, 24, 12 + Math.cos(intro) * 46); if (camPos.z < 24) camPos.z = 24 + (24 - camPos.z) * .2; camera.position.lerp(camPos, .04); camera.lookAt(0, 4, 8); }
  else if (camMode === 'first') { hero.bodyVisible = false; hero.plateVisible = false; camera.position.set(P.x, P.y + 1.62, P.z); camera.lookAt(P.x + Math.sin(yaw + Math.PI) * Math.cos(pitch) * 10, P.y + 1.62 - Math.sin(pitch) * 10, P.z + Math.cos(yaw + Math.PI) * Math.cos(pitch) * 10); }
  else {
    hero.bodyVisible = true; hero.plateVisible = true;
    let want: THREE.Vector3;
    if (camMode === 'orbit') { orbitAng += dt * .05; want = new THREE.Vector3(P.x + Math.sin(orbitAng) * 26, P.y + 30, P.z + Math.cos(orbitAng) * 26); }
    else {
      if (driving) { head.set(driving.x, 2.1, driving.z); if (performance.now() - camDragAt > 1500) { let dd = driving.h + Math.PI - yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); yaw += dd * Math.min(1, dt * 2.5); } }
      const d = driving ? (driving.id === 'ford' ? 11 : 9) : inZone || inDepo ? Math.min(dist, 4.8) : (inApt && !onTerrace) ? Math.min(dist, 3.6) : dist; want = new THREE.Vector3(P.x + Math.sin(yaw) * Math.cos(pitch) * d, P.y + 1.55 + Math.sin(pitch) * d, P.z + Math.cos(yaw) * Math.cos(pitch) * d);
      const dir = want.clone().sub(head), len = dir.length(); dir.normalize(); ray.set(head, dir); ray.far = len;
      if (!inApt && !inDepo) { const hit = (driving ? ray.intersectObjects([...world.blockers, world.marketUpper], true) : ray.intersectObjects(world.blockers, false))[0]; if (hit) want = head.clone().addScaledVector(dir, Math.max(.6, hit.distance - (driving ? 1 : .3))); }
      if (inDepo) { want.x = Math.max(-9.6, Math.min(9.6, want.x)); want.z = Math.max(-7.6, Math.min(7.6, want.z)); want.y = Math.min(Math.max(want.y, P.y + .45), P.x > 3.5 ? 2.7 : -.6); }
      else if (inZone) { want.x = Math.max(-13.5, Math.min(13.5, want.x)); want.z = Math.max(-9.5, Math.min(9.5, want.z)); want.y = Math.min(Math.max(want.y, .5), 3.9); }
      else if (inApt && !onTerrace) {
        want.x = Math.max(-9.6, Math.min(9.6, want.x)); want.z = Math.max(-7.6, Math.min(7.2, want.z));
        const fBase = Math.floor(P.y / APT_FLOOR_H + 0.15) * APT_FLOOR_H;
        want.y = Math.min(Math.max(want.y, P.y + 0.45), Math.max(P.y + 2.5, fBase + APT_FLOOR_H - 0.35));
      } else if (!driving && !inApt && !inDepo) { // dış kamera market cephesinin içine girmesin
        const maxX = world.facadeLoaded ? 10.4 : 14.8;
        const bx = (q: THREE.Vector3) => q.x > -14.8 && q.x < maxX && q.z > -10.8 && q.z < 10.8 && q.y < 14.4;
        const steps = Math.ceil(want.distanceTo(head) / .4); for (let i = 1; i <= steps; i++) { const q = head.clone().lerp(want, i / steps); if (bx(q)) { want = head.clone().lerp(want, Math.max(.25, (i - 1.6) / steps)); break; } }
      }
      // binaların içine girmesin (OSM binaları)
      if (!inApt && !inDepo) { const steps = Math.ceil(want.distanceTo(head) / .5); for (let i = 1; i <= steps; i++) { const q = head.clone().lerp(want, i / steps); if (world.polys.solidAt(q.x, q.y, q.z)) { want = head.clone().lerp(want, Math.max(0, (i - 1.5) / steps)); break; } } }
      want.y = Math.max(onTerrace ? APT_TOP_Y + 0.45 : inDepo ? DEPO_Y + .3 : .35, want.y);
      // araçtayken engel kamerayı yaklaştırırsa yukarı kaldır (aracın içine girmesin)
      if (driving && want.distanceTo(head) < d * .7) { const pp = 1.15; want = new THREE.Vector3(head.x + Math.sin(yaw) * Math.cos(pp) * d, head.y + Math.sin(pp) * d, head.z + Math.cos(yaw) * Math.cos(pp) * d); }
    }
    if (snapCam) { camera.position.copy(want); camLook.copy(head); snapCam = false; }
    camera.position.lerp(want, Math.min(1, dt * 10)); camLook.lerp(camMode === 'orbit' ? new THREE.Vector3(P.x, P.y, P.z) : head, Math.min(1, dt * 14)); camera.lookAt(camLook);
  }
  const targetFov = driving ? 60 + Math.min(8, Math.abs(driving.v) * 0.42) : 60;
  if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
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
  for (const n of npcs) { const nz = zoneOf(n.av.group.position.x, n.av.group.position.z); n.av.tagsVisible = nz === zone; n.av.group.visible = !(zone === 'out' && nz === 'in' && world.facadeLoaded); }
  locals.update(dt, P.x, P.z, !me || zone === 'out');
  { let rw: { who: string; x: number; z: number } | null = null; if (ms) for (const o of ms.m.objs.slice(ms.oi, ms.oi + 2)) if (o.k === 'drive' && o.who && o.x !== undefined) { rw = { who: o.who, x: o.x, z: o.z! }; break; } locals.setReceiver(rw ? rw.who : null, rw?.x, rw?.z); }
  for (const c of custs.values()) { const cz = zoneOf(c.x, c.z); c.av.tagsVisible = cz === zone; c.av.group.visible = !(zone === 'out' && cz === 'in' && world.facadeLoaded); }
  if (me && now - custT > 1000) { custT = now; syncCustomers(); }
  for (const [k, c] of custs) {
    c.t += dt;
    if (c.leaving) { c.leaving -= dt; const g = c.av.group; g.position.z += dt * 2.2; c.av.animate(dt, 2.2, false); if (c.leaving <= 0) { c.av.dispose(); custs.delete(k); } continue; }
    if (c.t > 4) { c.t = 0; c.av.showEmote(claimedByOther(c) ? '💬' : '😠'); }
    const g = c.av.group; g.rotation.y = Math.atan2(P.x - g.position.x, P.z - g.position.z); c.av.animate(dt, 0, true);
  }
  updateWorldExtras(dt, time, now);
  catQ.update(dt); if (me) catQ.settleDebt();
  life.update(dt, time, { px: P.x, pz: P.z, driving, outside: !me || zone === 'out', foot: heroSpeed });
  if (me) { collectBodies(); separateCrowd(); if (!driving) { vehiclePush(); separatePlayer(); } }

  for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.t += dt; f.s.position.y += dt * 1.1; f.s.material.opacity = 1 - f.t / 1.6; if (f.t > 1.6) { scene.remove(f.s); floats.splice(i, 1); } }
  if (me && now - mmT > 90) { mmT = now; drawMinimap(); }
  if (composer) composer.render(); else renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
function updatePrompt() {
  const el = $('prompt'), tx = $('promptText'), fill = $('promptFill'), act = $('mobileAct');
  const sp = sim.getPrompt(); if (sp) { el.classList.remove('hide'); tx.innerHTML = sp.html; fill.style.width = '0'; act.textContent = sp.act; return; }
  const show = (html: string, pct = 0, a = 'E') => { el.classList.remove('hide'); tx.innerHTML = html; fill.style.width = Math.min(100, pct) + '%'; act.textContent = a; };
  if (!me) { el.classList.add('hide'); return; }
  if (helpJob) return show('💗 Yardım ediliyor…', helpJob.t / 2 * 100);
  const o = objOf();
  if (o && ms && ms.prog > 0 && (o.k === 'work' || o.k === 'drive')) return show((o.k === 'drive' ? '📦 ' : '🔧 ') + esc(o.label) + '…', ms.prog / (o.dur ?? 3) * 100);
  if (driving) { $('dX').textContent = 'İn'; return show('🚐 ' + VEH_NAMES[driving.id] + (isTouch ? '' : ' · <kbd>E</kbd> in · <kbd>H</kbd> korna · <kbd>R</kbd> radyo'), 0, 'İn'); }
  if (!fading && nearAptDoor()) return show('<kbd>E</kbd>🔐 Apartman girişi (şifreli)', 0, '🔐');
  if (!fading && nearDepoEntry()) return show('<kbd>E</kbd>⬇️ Alt kat depoya in', 0, '⬇️');
  if (!fading && nearDepoExit()) return show('<kbd>E</kbd>⬆️ Markete çık', 0, '⬆️');
  if (!fading && nearAptExit()) return show('<kbd>E</kbd>🚪 Sokağa çık (dışarı)', 0, '🚪');
  if (nearBbq()) {
    if (bbqState === 'off') return show('<kbd>E</kbd>🔥 Mangalı yak', 0, '🔥');
    if (bbqState === 'lit') return show('<kbd>E</kbd>🍢 Köfte / sucuk pişir', 0, '🍢');
    if (bbqState === 'cooking') return show('🔥 Mangal pişiyor…', bbqProg / 2.6 * 100, '🔥');
    return show('<kbd>E</kbd>😋 Afiyetle ye (+40 XP)', 100, '😋');
  }
  const nc = nearCust(); if (nc) { const cl = nc.k >= 0 ? claimedByOther(nc) : null; return show(cl ? esc(cl.n) + ' bu müşteriyle ilgileniyor' : '<kbd>E</kbd>🗣️ Müşteriyle konuş: ' + esc(nc.sc.title), 0, '💬'); }
  if (!fading) { const nd = nearDoor(1.5); if (nd) return show('<kbd>E</kbd>🚪 ' + (zone === 'out' ? 'Markete gir' : 'Dışarı çık') + ' · ' + nd.d.name, 0, '🚪'); }
  if (kid && !kid.follow && Math.hypot(P.x - kid.av.group.position.x, P.z - kid.av.group.position.z) < 2.6) return show('<kbd>E</kbd>🧒 Kayıp çocukla konuş', 0, '💬');
  const nv = nearVehicle(); if (nv) { const lock = performance.now() < licenseUntil ? '🚫 Ehliyetine el konuldu (' + Math.ceil((licenseUntil - performance.now()) / 1000) + ' sn)' : nv.id === 'ford' && rankOf(me.points).level < 3 && o?.veh !== 'ford' ? '🔒 Ford 3. seviyede açılır' : ''; return show(vehBusy(nv) ? esc(nv.driverName) + ' bu aracı kullanıyor' : lock || '<kbd>E</kbd>🚐 Bin: ' + VEH_NAMES[nv.id], 0, 'Bin'); }
  const hp = nearHelp(); if (hp) return show('<kbd>E</kbd>💗 ' + esc(hp.title) + ' (+30 XP)');
  if (o && o.k === 'work') { const tg = objTarget(); if (tg && Math.hypot(tg.x - P.x, tg.z - P.z) < 1.9) return show('🔧 Dur ve çalış: ' + esc(o.label), 0); }
  act.textContent = 'E'; el.classList.add('hide');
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
(window as unknown as { __pm: unknown }).__pm = { sim: sim.debug, charCreator: charCreator.debug, hero, get bbq() { return bbqState; }, get aptPinOpen() { return aptPinOpen; }, openAptPin, pressAptPin,  audio, ambience,  catQ, VET,  life,  get ms() { return ms; }, startMission, missionFor, callBoss, crash, callPolice, npcs, get police() { return police; }, get tutOpen() { return tutOpen; }, setClock: (c: number | null) => { clockOverride = c; dayT = 0; }, resetCd: () => { crashCd = 0; }, addXp, spawnKid, get kid() { return kid; }, traffic, scene, get zone() { return zone; }, get fading() { return fading; }, passDoor, DOORS, nearDoor, world, players, peers, get me() { return me; }, P, vehicles, get driving() { return driving; }, custs, locals, enterVehicle, exitVehicle, talk, drv, renderer, composer, bloomPass, get yaw() { return yaw; }, set yaw(v: number) { yaw = v; }, set pitch(v: number) { pitch = v; } };
