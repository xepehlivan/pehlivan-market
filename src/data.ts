import { GEO } from './city';
export type Category = 'Manav' | 'İçecek' | 'Raf' | 'Kasa' | 'Ofis' | 'Depo' | 'Temizlik' | 'Müşteri' | 'Dış iş';

export interface TaskStep { label: string; x: number; z: number; dur: number; place: string; drive?: boolean }
export interface Task { id: string; cat: Category; title: string; points: number; steps: TaskStep[]; shared?: boolean; veh?: number }

export const CATEGORY_META: Record<Category, { icon: string; color: string }> = {
  'Manav': { icon: '🍊', color: '#f08a24' },
  'İçecek': { icon: '🥤', color: '#2f9be0' },
  'Raf': { icon: '🛒', color: '#ffcf1f' },
  'Kasa': { icon: '💳', color: '#c8202f' },
  'Ofis': { icon: '🗂️', color: '#8b7bff' },
  'Depo': { icon: '📦', color: '#c79a5b' },
  'Temizlik': { icon: '🧽', color: '#38c6b0' },
  'Müşteri': { icon: '🙂', color: '#ff7aa8' },
  'Dış iş': { icon: '🚚', color: '#22a861' },
};

const s = (label: string, x: number, z: number, dur: number, place = 'Market', drive = false): TaskStep => ({ label, x, z, dur, place, drive });
const one = (id: string, cat: Category, title: string, points: number, x: number, z: number, dur: number, place = 'Market'): Task =>
  ({ id, cat, title, points, steps: [s(title, x, z, dur, place)] });

// Orijinal Pehlivan Market görev listesi (puanlar ve süreler korunmuştur; dış işler açık dünyaya taşındı)
export const TASKS: Task[] = [
  one('manav1', 'Manav', 'Sebze-meyveleri paketle, streçle', 30, -12, 3.6, 40, 'Manav'),
  one('manav2', 'Manav', 'Çürük ve ezik meyveleri ayıkla', 20, -10, 3.6, 25, 'Manav'),
  one('manav3', 'Manav', 'Manav kasalarını (muz, portakal) doldur', 20, -7.3, 6, 25, 'Manav'),
  one('ice1', 'İçecek', 'Cappy ve meşrubat dolaplarını doldur', 25, -5, -8.1, 35, 'Soğuk dolaplar'),
  one('ice2', 'İçecek', 'Su ve damacanaları diz', 25, -12.2, -3, 30, 'Su reyonu'),
  one('ice3', 'İçecek', 'Dondurma dolabını kontrol et, buzunu al', 25, -3, 5.3, 20, 'Dondurma dolabı'),
  one('raf4', 'Raf', 'Orta gondol raflara mal diz', 35, -4, -3, 45, 'Gondol reyonu'),
  one('raf3', 'Raf', 'Sarı fiyat etiketlerini bas', 30, 4, -1, 25, 'Gondol reyonu'),
  one('raf2', 'Raf', 'Son kullanma tarihlerini kontrol et', 40, 0, -4, 50, 'Gondol reyonu'),
  one('raf1', 'Raf', 'Atıştırmalık rafını önden diz (yüzle)', 20, -4, 1, 20, 'Gondol reyonu'),
  one('raf5', 'Raf', 'Ekmek tezgâhını düzenle, bayatları ayır', 20, 2, 4.6, 20, 'Ekmek tezgâhı'),
  one('raf6', 'Raf', 'Deterjan ve temizlik rafını düzenle', 20, 4, -5, 25, 'Gondol reyonu'),
  one('sig1', 'Kasa', 'Sigaraları aç', 20, 12.4, 6, 20, 'Kasa'),
  one('kas1', 'Kasa', 'Kasayı aç, bozuk para hazırla', 15, 8, 4.3, 15, 'Kasa'),
  one('kas2', 'Kasa', 'Kasa önü reyonunu düzenle', 20, 5.2, 7.4, 20, 'Kasa'),
  one('kas3', 'Kasa', 'Gün sonu kasa sayımı yap', 40, 9.6, 4.3, 40, 'Kasa'),
  one('fat1', 'Ofis', 'Faturaları incele', 30, 11, -1.4, 35, 'Ofis'),
  one('dep1', 'Depo', 'Gelen malı teslim al, say', 50, 11.5, -8.4, 60, 'Depo'),
  one('dep2', 'Depo', 'Boş kolileri katla', 15, 7.8, -6, 20, 'Depo'),
  one('dep3', 'Depo', 'Depoyu süpür, düzenle', 25, 10, -5, 35, 'Depo'),
  one('su1', 'Depo', 'Palet suyu indir', 45, 11.5, -12.5, 50, 'Yükleme rampası'),
  one('tem1', 'Temizlik', 'Seramik zemini paspasla', 25, -0.6, 3.2, 40, 'Market'),
  one('tem2', 'Temizlik', 'Vitrin camlarını ve kepenk önünü sil', 20, -7, 11.2, 25, 'Market önü'),
  { id: 'tem3', cat: 'Temizlik', title: 'Çöpleri çıkar', points: 15, steps: [
    s('Çöp poşetlerini topla', -12.8, 8.8, 8), s('Sokaktaki konteynere at', -17.4, 12.3, 7, 'Sokak') ] },
  one('tem4', 'Temizlik', 'Soğutucu dolapların camlarını sil', 15, 0.5, -8.1, 20, 'Soğuk dolaplar'),
  one('mus1', 'Müşteri', 'Müşteriye ürün bulmada yardım et', 10, -6.6, 3.4, 15, 'Market'),
  one('mus2', 'Müşteri', 'Sipariş hazırla, poşetle', 25, 5.4, 4.2, 30, 'Kasa'),
  { id: 'dis1', cat: 'Dış iş', title: 'Dış işlemler (banka, fatura, kargo)', points: 40, steps: [
    s('Bankaya para yatır', 145, 238.5, 20, 'Banka'), s('Kargoyu teslim et', 155, 238.5, 20, 'Kargo'), s('Faturaları öde', 165, 238.5, 20, 'Fatura noktası') ] },
  { id: 'dis2', cat: 'Dış iş', title: 'Toptancıdan mal al (araçla), koli koli indir, rafa diz', points: 120, shared: true, veh: 240, steps: [
    s('Araçla toptancıya git, malları yükle', 368, -355, 15, 'Toptancı deposu', true), s('Araçla dönüp markete getir', 0, 19, 8, 'Market karşısı otopark', true), s('Koli koli rampaya indir', 8.6, -12.5, 10, 'Yükleme rampası'), s('Malları rafa diz', 0, 0.6, 10, 'Gondol reyonu') ] },
  { id: 'hal1', cat: 'Dış iş', title: 'Araçla sebze-meyve haline git', points: 60, veh: 200, steps: [
    s('Hal\'den taze sebze-meyve al (araçla)', 197, -70, 30, 'Bursa Sebze-Meyve Hali', true), s('Araçla markete getir', 0, 19, 8, 'Market karşısı otopark', true), s('Manava yerleştir', -8.6, 8.4, 30, 'Manav') ] },
  { id: 'tes1', cat: 'Dış iş', title: 'Müşteriye eve teslimat (Alemdar Camii)', points: 70, veh: 180, steps: [
    s('Siparişi araca yükle', 0, 19, 10, 'Otopark'), s('Araçla adrese teslim et', -105.2, -33, 12, 'Alemdar Camii yakını', true) ] },
  { id: 'tes2', cat: 'Dış iş', title: 'Benzinlik yanındaki müşteriye su götür', points: 90, veh: 240, steps: [
    s('Su damacanalarını araca yükle', 0, 19, 12, 'Otopark'), s('Araçla Kükürtlü Petrol\'deki Hasan Amca\'ya götür', 246, -376, 12, 'Kükürtlü Petrol', true) ] },
];
export const TASK_BY_ID = new Map(TASKS.map(t => [t.id, t]));
export const taskDuration = (t: Task) => t.steps.reduce((a, b) => a + b.dur, 0);
export const MAX_ACTIVE = 3;

// Açık dünyadaki mahalle yardımları (5 dk'da bir yeniden çıkar)
const HELP_T: [string, number][] = [['Yaşlı komşuya poşet taşı', 15], ['Parkta çay dağıt', 10], ['Kayıp koliyi sahibine ulaştır', 15], ['Bozuk para dolu çantayı bul, sahibine ver', 10], ['Mahalle bakkalına ekmek bırak', 15], ['Yoldaki kolileri topla', 25], ['Kaldırımdaki camları süpür', 15], ['Komşunun kedisini bul', 20]];
function helpSpots() {
  const pts: [number, number][] = [];
  for (const r of GEO.roads) if (r.w <= 8) for (const [x, z] of r.p) { const d = Math.hypot(x, z); if (d > 50 && d < 300) pts.push([x, z]); }
  const out: { id: string; title: string; points: number; x: number; z: number }[] = [];
  for (let i = 0; i < HELP_T.length && pts.length; i++) { const p = pts[Math.floor((i * 7919 + 13) % pts.length)]; out.push({ id: 'h' + (i + 1), title: HELP_T[i][0], points: HELP_T[i][1], x: p[0], z: p[1] }); }
  return out;
}
export const HELPS = helpSpots();
export const HELP_COOLDOWN = 5 * 60 * 1000;

export interface Rank { lv: number; min: number; name: string; color: string }
export const RANKS: Rank[] = [
  { lv: 1, min: 0, name: 'Çırak', color: '#9aa5b1' },
  { lv: 3, min: 360, name: 'Tezgâhtar', color: '#4cc38a' },
  { lv: 5, min: 1200, name: 'Reyon Sorumlusu', color: '#3e9bff' },
  { lv: 7, min: 2520, name: 'Usta', color: '#b26bff' },
  { lv: 10, min: 5400, name: 'Pehlivan', color: '#f5b400' },
];
/** XP sistemi: seviye L için gereken toplam XP = 60·L·(L−1) */
export const xpFor = (L: number) => 60 * L * (L - 1);
export function levelOf(xp: number) { let L = 1; while (xp >= xpFor(L + 1)) L++; return L; }
export function rankOf(points: number) {
  const level = levelOf(Math.max(0, points));
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (level >= RANKS[i].lv) idx = i;
  const rank = RANKS[idx], next = RANKS[idx + 1] ?? null;
  const progress = (points - xpFor(level)) / (xpFor(level + 1) - xpFor(level));
  return { rank, idx, next, level, progress: Math.max(0, Math.min(1, progress)), toNext: xpFor(level + 1) - points };
}

export const keyOf = (n: string) => n.toLocaleLowerCase('tr').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i')
  .replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const fmt = (x: number) => { x = Math.max(0, Math.ceil(x)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
export const esc = (v: unknown) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function colorFor(id: string) {
  let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pal = ['#e63946', '#2a9d8f', '#3a86ff', '#8338ec', '#fb8500', '#06d6a0', '#ff006e', '#f4a261', '#118ab2', '#9b5de5'];
  return pal[h % pal.length];
}

export interface LogEntry { id: string; p: number; at: number }
export interface PlayerData {
  id: string; name: string; points: number; done: number; completed: string[]; taskCounts: Record<string, number>;
  active: string[]; progress: Record<string, { s: number; t: number }>; log: LogEntry[]; day: string; dayDone: number;
  pos: { x: number; y: number; z: number; ry: number } | null; color: string; updatedAt: number;
}
export function blankPlayer(name: string): PlayerData {
  const id = keyOf(name);
  return { id, name, points: 0, done: 0, completed: [], taskCounts: {}, active: [], progress: {}, log: [], day: today(), dayDone: 0, pos: null, color: colorFor(id), updatedAt: Date.now() };
}
