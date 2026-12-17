import { STATION_STOP } from './places';
// GTA tarzı hikâye görevleri: patron Hacı Pehlivan telefonla arar, görev oyuncuya verilir
export type ObjKind = 'go' | 'work' | 'veh' | 'drive' | 'exit' | 'cust';
export interface Obj { k: ObjKind; label: string; x?: number; z?: number; dur?: number; veh?: 'vw' | 'ford' | 'any'; sc?: string; r?: number; /** teslim alacak kişi (hedefte bekler) */ who?: string }
export interface Mission { n: number; title: string; call: string[]; objs: Obj[]; xp: number; money: number; limit?: number; drive?: boolean }
const LOT = { x: 0, z: 27.5 };
export const STORY: Mission[] = [
  { n: 1, title: 'İlk Gün', xp: 80, money: 40, call: ['Hayırlı sabahlar evlat! Ben Hacı Pehlivan.', 'Bugün marketteki ilk günün. Önce rafları bir düzenle bakalım.'], objs: [
    { k: 'go', label: 'Markete gir', x: 0, z: 6 }, { k: 'work', label: 'Bakliyat rafını düzenle', x: -4, z: -3, dur: 4 }, { k: 'work', label: 'Atıştırmalık rafını doldur', x: 4, z: -1, dur: 4 }] },
  { n: 2, title: 'Taze Manav', xp: 90, money: 45, call: ['Aferin! Raflar pırıl pırıl olmuş.', 'Şimdi manav reyonuna geç, domatesleri ve meyveleri diz.'], objs: [
    { k: 'work', label: 'Domatesleri diz', x: -12, z: 3.6, dur: 4 }, { k: 'work', label: 'Kapı önündeki meyve standını düzenle', x: -7.3, z: 6, dur: 4 }] },
  { n: 3, title: 'Hal Yolu', xp: 160, money: 80, limit: 300, drive: true, call: ['Manav boşaldı evlat! Siyah VW ile Hal\'e gidip sebze al.', 'Otopark karşıda, yaya geçidinden geç. Yavaş sür, kimseye çarpma!'], objs: [
    { k: 'veh', label: 'Siyah VW Transporter\'a bin', veh: 'vw' }, { k: 'drive', label: 'Hal\'e git ve sebzeleri yükle', x: 197, z: -70, dur: 4, who: 'Halcı Rıza Amca' }, { k: 'drive', label: 'Otoparka geri dön', x: LOT.x, z: LOT.z, dur: 1 },
    { k: 'exit', label: 'Araçtan in', x: LOT.x, z: LOT.z }, { k: 'work', label: 'Sebzeleri manava taşı', x: -8.6, z: 8.4, dur: 3 }] },
  { n: 4, title: 'Soğuk İçecekler', xp: 100, money: 50, call: ['Hava ısındı, herkes soğuk içecek istiyor.', 'Dolapları doldur, ayran bitmesin!'], objs: [
    { k: 'work', label: 'İçecek dolabını doldur', x: -5, z: -8.1, dur: 4 }, { k: 'work', label: 'Süt ürünleri dolabını düzenle', x: -12.2, z: -3, dur: 4 }] },
  { n: 5, title: 'Kasa Yoğun Saat', xp: 140, money: 70, call: ['Kasada kuyruk uzadı! Hemen kasaya geç.', 'Sabırsız bir müşteri var, onu güler yüzle sakinleştir.'], objs: [
    { k: 'work', label: 'Kasayı aç', x: 8, z: 4.3, dur: 3 }, { k: 'cust', label: 'Kuyruktaki müşteriyle konuş', x: 6.5, z: 6.8, sc: 'kuyruk' }] },
  { n: 6, title: 'Toptancı Seferi', xp: 220, money: 110, limit: 420, drive: true, call: ['Depo boşalmış evlat. Bu sefer uzun Ford Transit\'i al.', 'Toptancıdan koli yükle, rampaya getir. Ford uzundur, virajlarda dikkat!'], objs: [
    { k: 'veh', label: 'Ford Transit\'e bin', veh: 'ford' }, { k: 'drive', label: 'Toptancıya git, kolileri yükle', x: 368, z: -355, dur: 5, who: 'Toptancı Kemal Abi' }, { k: 'drive', label: 'Marketin arka rampasına getir', x: 11.5, z: -16, dur: 3, r: 9 }, { k: 'exit', label: 'Araçtan in', x: 11.5, z: -16 }] },
  { n: 7, title: 'Banka İşleri', xp: 150, money: 70, call: ['Bugün fatura günü. Bankaya, kargoya ve faturacıya uğra.', 'Yürüyerek de gidebilirsin, arabayla da.'], objs: [
    { k: 'go', label: 'Bankaya git', x: 145, z: 238.5, r: 3.5 }, { k: 'go', label: 'Kargoya uğra', x: 155, z: 238.5, r: 3.5 }, { k: 'go', label: 'Faturaları öde', x: 165, z: 238.5, r: 3.5 }] },
  { n: 8, title: 'Ayşe Teyze\'nin Siparişi', xp: 200, money: 100, limit: 240, drive: true, call: ['Ayşe Teyze telefonla sipariş verdi, yaşlı kadıncağız bekliyor.', 'Bir araca bin, siparişi kapısına götür. Çabuk ama dikkatli!'], objs: [
    { k: 'veh', label: 'VW ya da Ford\'a bin', veh: 'any' }, { k: 'drive', label: 'Ayşe Teyze\'nin evine teslim et', x: -105.2, z: -33, dur: 3, who: 'Ayşe Teyze' }, { k: 'drive', label: 'Otoparka dön', x: LOT.x, z: LOT.z, dur: 1 }, { k: 'exit', label: 'Araçtan in', x: LOT.x, z: LOT.z }] },
  { n: 9, title: 'Depo Düzeni', xp: 120, money: 60, call: ['Toptancıdan gelen kolileri depoya yerleştir.', 'Ağırları alta, hafifleri üste!'], objs: [
    { k: 'work', label: 'Kolileri depoya diz', x: 7.8, z: -6, dur: 4 }, { k: 'work', label: 'Stok listesini kontrol et', x: 10, z: -5, dur: 3 }] },
  { n: 10, title: 'Pırıl Pırıl', xp: 120, money: 60, call: ['Müfettiş gelecekmiş! Her yer temiz olmalı.', 'Önce içeriyi, sonra kapı önünü süpür.'], objs: [
    { k: 'work', label: 'Yerleri paspasla', x: -.6, z: 3.2, dur: 4 }, { k: 'work', label: 'Kapı önünü süpür', x: -7, z: 11.2, dur: 4 }] },
  { n: 11, title: 'Benzin Bitti', xp: 180, money: 90, drive: true, call: ['Vanın deposu boşalmış evlat.', 'Mudanya Caddesi\'ndeki Kükürtlü Petrol\'e git. Pompacı Yusuf Abi depoyu doldursun, sonra geri gel.'], objs: [
    { k: 'veh', label: 'Bir araca bin', veh: 'any' }, { k: 'drive', label: 'Kükürtlü Petrol\'de pompaların arasına gir, depoyu doldur', x: STATION_STOP.x, z: STATION_STOP.z, dur: 5, who: 'Pompacı Yusuf Abi' }, { k: 'drive', label: 'Otoparka dön', x: LOT.x, z: LOT.z, dur: 1 }, { k: 'exit', label: 'Araçtan in', x: LOT.x, z: LOT.z }] },
  { n: 12, title: 'Gün Sonu', xp: 200, money: 120, call: ['Harika bir gün geçirdin evlat, seninle gurur duyuyorum!', 'Kasayı say, ışıkları kontrol et. Yarın serbest teslimatlar seni bekliyor.'], objs: [
    { k: 'work', label: 'Kasayı say', x: 9.6, z: 4.3, dur: 4 }, { k: 'work', label: 'Ofiste günü kapat', x: 11, z: -1.4, dur: 3 }] },
];
const DEST = [
  { n: 'Hal', x: 197, z: -70 }, { n: 'Toptancı', x: 368, z: -355 }, { n: 'Ayşe Teyze', x: -105.2, z: -33 }, { n: 'Banka', x: 145, z: 238.5 }, { n: 'Kükürtlü Petrol', x: STATION_STOP.x, z: STATION_STOP.z }, { n: 'Park', x: 167, z: 10 },
];
const WHO = ['Mehmet Amca', 'Fatma Teyze', 'Kantinci Nuri Abi', 'Kahveci Hasan', 'Fırıncı Ali', 'Eczacı Zeynep'];
/** hikâye bitince: serbest teslimat görevleri */
export function missionFor(n: number): Mission {
  if (n <= STORY.length) return STORY[n - 1];
  const d = DEST[n % DEST.length], who = WHO[n % WHO.length], dist = Math.hypot(d.x, d.z - 20);
  return { n, title: 'Serbest Teslimat · ' + who, xp: 150 + Math.round(dist / 6), money: 60 + Math.round(dist / 8), limit: Math.round(90 + dist / 3.5), drive: true,
    call: [who + ' sipariş verdi evlat!', 'Paketi ' + d.n + ' tarafına götür. Saat işliyor!'],
    objs: [{ k: 'veh', label: 'Bir araca bin', veh: 'any' }, { k: 'drive', label: who + ' · teslim et (' + d.n + ')', x: d.x, z: d.z, dur: 3, who }, { k: 'drive', label: 'Otoparka dön', x: LOT.x, z: LOT.z, dur: 1 }, { k: 'exit', label: 'Araçtan in', x: LOT.x, z: LOT.z }] };
}
export const BADGES: { id: string; icon: string; name: string; desc: string }[] = [
  { id: 'safe', icon: '🛡️', name: 'Kazasız Şoför', desc: '3 sürüş görevini kazasız bitir' },
  { id: 'friend', icon: '🤝', name: 'Müşteri Dostu', desc: '5 müşteriyi mutlu et' },
  { id: 'hero', icon: '🧒', name: 'Kayıp Çocuk Kahramanı', desc: 'Kaybolan bir çocuğu ailesine kavuştur' },
  { id: 'story', icon: '🏆', name: 'Pehlivan\'ın Gururu', desc: 'Hikâyedeki 12 görevi bitir' },
  { id: 'star3', icon: '⭐', name: 'Üç Yıldız', desc: 'Bir görevi 3 yıldızla bitir' },
];
