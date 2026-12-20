// Kızgın müşteri olayları: herkes aynı zamanda aynı müşteriyi görür (zaman dilimine göre belirlenir)
export interface Opt { t: string; s: number; r: string }
export interface Step { say: string; opts: Opt[] }
export interface Scenario { id: string; icon: string; title: string; steps: Step[] }
export const SCENARIOS: Scenario[] = [
  { id: 'skt', icon: '🥛', title: 'Tarihi geçmiş yoğurt', steps: [
    { say: 'Bu yoğurdun tarihi geçmiş! Çocuğuma yedirecektim, çok kızgınım!', opts: [
      { t: 'Çok haklısınız, özür dilerim. Hemen bakıyorum.', s: 2, r: 'Hmm… peki, bakalım.' },
      { t: 'Gösterin bakayım, bir kontrol edeyim.', s: 1, r: 'Al bak işte!' },
      { t: 'Benim suçum değil ki.', s: -1, r: 'Ne biçim konuşma bu!' } ] },
    { say: 'Peki şimdi ne olacak?', opts: [
      { t: 'Taze bir yoğurtla hemen değiştiriyorum, rafı da kontrol edeceğim.', s: 2, r: 'Bu iyi oldu.' },
      { t: 'Paranızı geri verebilirim.', s: 1, r: 'Olur, en azından bu.' },
      { t: 'Başka marketten alırsınız.', s: -1, r: 'Bir daha gelmem!' } ] },
    { say: 'Bir daha böyle olmasın ama.', opts: [
      { t: 'Söz, son kullanma tarihlerini her gün kontrol edeceğiz. Teşekkürler!', s: 2, r: 'Sağ ol evladım 😊' },
      { t: 'Tamam.', s: 0, r: 'Neyse…' },
      { t: 'Olur olur, hadi güle güle.', s: -1, r: 'Hıh!' } ] } ] },
  { id: 'para', icon: '💰', title: 'Yanlış para üstü', steps: [
    { say: 'Para üstümü eksik verdiniz! 10 lira eksik!', opts: [
      { t: 'Kusura bakmayın, hemen kontrol edelim.', s: 2, r: 'Tamam, bakalım.' },
      { t: 'Emin misiniz?', s: 0, r: 'Tabii ki eminim!' },
      { t: 'Bizde hata olmaz.', s: -1, r: 'Olur olur, oldu işte!' } ] },
    { say: 'Fişte de yazıyor bak.', opts: [
      { t: 'Haklısınız, eksik 10 lirayı hemen veriyorum.', s: 2, r: 'Teşekkür ederim.' },
      { t: 'Kasayı sayınca veririz.', s: 1, r: 'Bekleyeyim bari.' },
      { t: 'Sonra gelin.', s: -1, r: 'Olmaz öyle şey!' } ] },
    { say: 'Dikkat edin lütfen.', opts: [
      { t: 'Elbette, bir daha iki kere sayacağım. İyi günler!', s: 2, r: 'İyi günler 😊' },
      { t: 'Peki.', s: 0, r: 'Hıı.' },
      { t: 'Siz de dikkat edin.', s: -1, r: 'Terbiyesiz!' } ] } ] },
  { id: 'kuyruk', icon: '⏳', title: 'Uzun kasa kuyruğu', steps: [
    { say: 'Yarım saattir sıra bekliyorum! Neden bu kadar yavaş?', opts: [
      { t: 'Beklettiğimiz için çok özür dilerim.', s: 2, r: 'Peki…' },
      { t: 'Bugün çok kalabalık.', s: 1, r: 'O sizin sorununuz.' },
      { t: 'Beklemek istemeyen gitsin.', s: -1, r: 'Pes doğrusu!' } ] },
    { say: 'Acelem var, işe yetişeceğim.', opts: [
      { t: 'Hemen ikinci kasayı açıp sizi alıyorum.', s: 2, r: 'Harika!' },
      { t: 'Birkaç dakika daha sürer.', s: 0, r: 'Of ya.' },
      { t: 'Benim de acelem var.', s: -1, r: 'İnanılmaz!' } ] },
    { say: 'Tamam, teşekkürler.', opts: [
      { t: 'Rica ederim, işinizde kolaylık dilerim!', s: 2, r: 'Sağ ol 😊' },
      { t: 'Hı hı.', s: 0, r: '…' },
      { t: '(Cevap verme)', s: -1, r: 'Kaba!' } ] } ] },
  { id: 'etiket', icon: '🏷️', title: 'Etiket fiyatı farklı', steps: [
    { say: 'Rafta 20 lira yazıyor, kasada 25 lira çıktı! Kandırıyor musunuz?', opts: [
      { t: 'Asla, bir yanlışlık olmuş. Hemen bakıyorum.', s: 2, r: 'Bak bakalım.' },
      { t: 'Etiket eski olabilir.', s: 1, r: 'Benim suçum mu?' },
      { t: 'Kasa ne diyorsa o.', s: -1, r: 'Olmaz öyle!' } ] },
    { say: 'Ne yapacaksınız?', opts: [
      { t: 'Raftaki fiyattan, yani 20 liradan vereceğim.', s: 2, r: 'Adil bir çözüm.' },
      { t: 'Patrona sorayım.', s: 1, r: 'Hadi sor.' },
      { t: '25 lira, isterseniz almayın.', s: -1, r: 'Almıyorum!' } ] },
    { say: 'Etiketleri düzeltin bari.', opts: [
      { t: 'Hemen yenisini basıp değiştiriyorum, uyardığınız için teşekkürler!', s: 2, r: 'Eline sağlık 😊' },
      { t: 'Sonra bakarım.', s: 0, r: 'Peki.' },
      { t: 'Size ne?', s: -1, r: 'Hıh!' } ] } ] },
  { id: 'kirik', icon: '🥚', title: 'Kırık yumurta', steps: [
    { say: 'Eve gidince baktım, yumurtaların yarısı kırık çıktı!', opts: [
      { t: 'Ay çok üzüldüm, kusura bakmayın.', s: 2, r: 'Evet, çok sinir oldum.' },
      { t: 'Taşırken kırılmış olabilir.', s: 0, r: 'Ben dikkatli taşıdım!' },
      { t: 'Biz sağlam verdik.', s: -1, r: 'Yalan mı söylüyorum?' } ] },
    { say: 'Ne yapacağız şimdi?', opts: [
      { t: 'Yeni bir koliyle değiştiriyorum, sağlam mı diye birlikte bakalım.', s: 2, r: 'Süper.' },
      { t: 'Kırık olanların parasını iade ederim.', s: 1, r: 'Olur.' },
      { t: 'Yapacak bir şey yok.', s: -1, r: 'Rezalet!' } ] },
    { say: 'Teşekkür ederim.', opts: [
      { t: 'Ne demek, yine bekleriz! Afiyet olsun.', s: 2, r: 'Mutlaka gelirim 😊' },
      { t: 'Tamamdır.', s: 0, r: 'Peki.' },
      { t: 'Bir dahakine dikkat edin.', s: -1, r: 'Hıh!' } ] } ] },
];
export const CUST_PERIOD = 100000, CUST_LIFE = 200000;
// Müşterinin çıkabileceği yerler (market içi ve önü)
export const CUST_SPOTS: [number, number][] = [[7.5, 7.2], [-9.6, 4], [-4, 2.6], [0, 3.6], [4.6, 2.6], [-1.5, 12.2], [3, 12.4], [-7, -7.4]];
function hash(n: number) { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0; }
const CUST_PEOPLE: { name: string; gender: 'male' | 'female'; variant: number }[] = [
  { name: 'Ayşe Teyze', gender: 'female', variant: 7 },
  { name: 'Mehmet Amca', gender: 'male', variant: 0 },
  { name: 'Fatma Hanım', gender: 'female', variant: 8 },
  { name: 'Ali Bey', gender: 'male', variant: 1 },
  { name: 'Zeynep Abla', gender: 'female', variant: 9 },
  { name: 'Hasan Amca', gender: 'male', variant: 2 },
  { name: 'Elif Hanım', gender: 'female', variant: 10 },
  { name: 'Mustafa Bey', gender: 'male', variant: 3 },
];
export function custOf(k: number) {
  const h = hash(k);
  const who = CUST_PEOPLE[(h >>> 12) % CUST_PEOPLE.length];
  return { k, sc: SCENARIOS[h % SCENARIOS.length], spot: CUST_SPOTS[(h >>> 8) % CUST_SPOTS.length], shirt: ['#e76f51', '#457b9d', '#8338ec', '#2a9d8f', '#f4a261'][(h >>> 4) % 5], name: who.name, gender: who.gender, variant: who.variant };
}
export function activeSlots(now = Date.now()) { const out: number[] = []; const k = Math.floor(now / CUST_PERIOD); for (let i = k - 1; i <= k; i++) if (now - i * CUST_PERIOD < CUST_LIFE) out.push(i); return out; }
export function scoreToPoints(total: number) { return total >= 6 ? 80 : total === 5 ? 60 : total === 4 ? 40 : total === 3 ? 25 : total === 2 ? 10 : total === 1 ? 5 : -10; }
