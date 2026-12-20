export type CharGender = 'male' | 'female';
/** eski (v1) tek aksesuar alanı — geriye dönük uyumluluk için korunur */
export type CharAccessory = 'none' | 'cap' | 'glasses' | 'backpack' | 'apron' | 'crown';
export type CharSize = 'kid' | 'short' | 'normal' | 'tall';
export type CharHead = 'none' | 'shortHair' | 'longHair' | 'cap' | 'beanie' | 'bandana' | 'headphones' | 'chef' | 'crown';
export type CharGlasses = 'none' | 'sun' | 'classic' | 'round' | 'sport';
export type CharGear = 'none' | 'apron' | 'vest' | 'backpack' | 'bowtie' | 'tie' | 'scarf';

export interface CharConfig {
  gender: CharGender;
  variant: number;
  topColor: string;
  bottomColor: string;
  accessory: CharAccessory;
  size: CharSize;
  skin: string;
  head: CharHead;
  headColor: string;
  glasses: CharGlasses;
  gear: CharGear;
  shoeColor: string;
}

export const MALE_VARIANTS = [
  { id: 0, label: 'Erkek 1' }, { id: 1, label: 'Erkek 2' }, { id: 2, label: 'Erkek 3' }, { id: 3, label: 'Erkek 4' },
  { id: 4, label: 'Erkek 5' }, { id: 5, label: 'Erkek 6' }, { id: 6, label: 'Erkek 7' }, { id: 13, label: 'İşçi' },
];
export const FEMALE_VARIANTS = [
  { id: 7, label: 'Kadın 1' }, { id: 8, label: 'Kadın 2' }, { id: 9, label: 'Kadın 3' },
  { id: 10, label: 'Kadın 4' }, { id: 11, label: 'Kadın 5' }, { id: 12, label: 'Kadın 6' },
];

export const CHAR_COLORS = [
  '#dc2626', '#ef4444', '#f97316', '#f59e0b', '#facc15', '#84cc16', '#16a34a', '#14b8a6',
  '#0891b2', '#0ea5e9', '#2563eb', '#4f46e5', '#7c3aed', '#c026d3', '#ec4899', '#f8fafc',
];
export const CHAR_COLORS_EXTRA = ['#1e293b', '#78350f'];

export const SKIN_TONES: { color: string; label: string }[] = [
  { color: '#fde4c7', label: 'Açık' },
  { color: '#f2c9a0', label: 'Buğday' },
  { color: '#d9a066', label: 'Sıcak' },
  { color: '#c68642', label: 'Bronz' },
  { color: '#8d5524', label: 'Esmer' },
  { color: '#5c3a21', label: 'Koyu' },
];

export const HEAD_OPTIONS: { id: CharHead; icon: string; label: string }[] = [
  { id: 'none', icon: '🚫', label: 'Yok' },
  { id: 'shortHair', icon: '💇', label: 'Saç (Kısa)' },
  { id: 'longHair', icon: '👩', label: 'Saç (Uzun)' },
  { id: 'cap', icon: '🧢', label: 'Şapka / Kep' },
  { id: 'beanie', icon: '🎿', label: 'Bere' },
  { id: 'bandana', icon: '🟥', label: 'Bandana' },
  { id: 'headphones', icon: '🎧', label: 'Kulaklık' },
  { id: 'chef', icon: '👨‍🍳', label: 'Aşçı Şapkası' },
  { id: 'crown', icon: '👑', label: 'Kral Tacı' },
];

export const HEAD_COLORS: { color: string; label: string }[] = [
  { color: '#1c1917', label: 'Siyah' }, { color: '#6b3e1e', label: 'Kahverengi' }, { color: '#eab308', label: 'Sarı' }, { color: '#c2410c', label: 'Kızıl' },
  { color: '#f1f5f9', label: 'Beyaz' }, { color: '#2563eb', label: 'Mavi' }, { color: '#ec4899', label: 'Pembe' }, { color: '#16a34a', label: 'Yeşil' },
];

export const GLASSES_OPTIONS: { id: CharGlasses; icon: string; label: string }[] = [
  { id: 'none', icon: '🚫', label: 'Yok' },
  { id: 'sun', icon: '🕶️', label: 'Güneş Gözlüğü' },
  { id: 'classic', icon: '👓', label: 'Klasik Gözlük' },
  { id: 'round', icon: '⭕', label: 'Yuvarlak Gözlük' },
  { id: 'sport', icon: '🥽', label: 'Spor Gözlük' },
];

export const GEAR_OPTIONS: { id: CharGear; icon: string; label: string }[] = [
  { id: 'none', icon: '🚫', label: 'Yok' },
  { id: 'apron', icon: '🥼', label: 'Market Önlüğü' },
  { id: 'vest', icon: '🦺', label: 'Kasa Yeleği' },
  { id: 'backpack', icon: '🎒', label: 'Sırt Çantası' },
  { id: 'bowtie', icon: '🎀', label: 'Papyon' },
  { id: 'tie', icon: '👔', label: 'Kravat' },
  { id: 'scarf', icon: '🧣', label: 'Atkı' },
];

export const SHOE_COLORS: { color: string; label: string }[] = [
  { color: '#111827', label: 'Siyah' }, { color: '#f8fafc', label: 'Beyaz' }, { color: '#dc2626', label: 'Kırmızı' }, { color: '#2563eb', label: 'Mavi' },
  { color: '#78350f', label: 'Kahverengi' }, { color: '#16a34a', label: 'Yeşil' }, { color: '#facc15', label: 'Sarı' }, { color: '#7c3aed', label: 'Mor' },
];

export const SIZE_OPTIONS: { id: CharSize; icon: string; label: string; scale: number }[] = [
  { id: 'kid', icon: '🧒', label: 'Çocuk (Selim)', scale: 0.8 },
  { id: 'short', icon: '🙂', label: 'Kısa', scale: 0.9 },
  { id: 'normal', icon: '🧑', label: 'Normal', scale: 1.0 },
  { id: 'tall', icon: '🧍', label: 'Uzun', scale: 1.1 },
];

export const CHAR_ACCESSORIES: { id: CharAccessory; icon: string; label: string }[] = [
  { id: 'none', icon: '🚫', label: 'Yok' },
  { id: 'cap', icon: '🧢', label: 'Şapka' },
  { id: 'glasses', icon: '🕶️', label: 'Gözlük' },
  { id: 'backpack', icon: '🎒', label: 'Çanta' },
  { id: 'apron', icon: '👔', label: 'Önlük' },
  { id: 'crown', icon: '👑', label: 'Kral Tacı' },
];

export const DEFAULT_CHAR: CharConfig = {
  gender: 'male',
  variant: 0,
  topColor: '#dc2626',
  bottomColor: '#1e293b',
  accessory: 'cap',
  size: 'normal',
  skin: '',
  head: 'cap',
  headColor: '#2563eb',
  glasses: 'none',
  gear: 'none',
  shoeColor: '#111827',
};

const STORE_KEY = 'pm_char_v1';

interface CharStore {
  default: CharConfig;
  byPlayer: Record<string, CharConfig>;
}

const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);

function sanitize(rawIn: Partial<CharConfig> | null | undefined): CharConfig {
  const raw = rawIn ?? {};
  const g: CharGender = raw.gender === 'female' ? 'female' : 'male';
  const list = g === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
  const v = typeof raw.variant === 'number' && list.some(x => x.id === raw.variant) ? raw.variant : list[0].id;
  const acc: CharAccessory = CHAR_ACCESSORIES.some(a => a.id === raw.accessory) ? raw.accessory! : DEFAULT_CHAR.accessory;
  const sz: CharSize = SIZE_OPTIONS.some(s => s.id === raw.size) ? raw.size! : 'normal';
  // v1 kayıtları: tek "accessory" alanını yeni ayrı yuvalara taşı
  const legacy = raw.head === undefined && raw.glasses === undefined && raw.gear === undefined;
  let head: CharHead = HEAD_OPTIONS.some(h => h.id === raw.head) ? raw.head! : 'none';
  let glasses: CharGlasses = GLASSES_OPTIONS.some(x => x.id === raw.glasses) ? raw.glasses! : 'none';
  let gear: CharGear = GEAR_OPTIONS.some(x => x.id === raw.gear) ? raw.gear! : 'none';
  if (legacy) {
    if (acc === 'cap') head = 'cap';
    else if (acc === 'crown') head = 'crown';
    else if (acc === 'glasses') glasses = 'sun';
    else if (acc === 'backpack') gear = 'backpack';
    else if (acc === 'apron') gear = 'apron';
  }
  return {
    gender: g,
    variant: v,
    topColor: isHex(raw.topColor) ? raw.topColor : DEFAULT_CHAR.topColor,
    bottomColor: isHex(raw.bottomColor) ? raw.bottomColor : DEFAULT_CHAR.bottomColor,
    accessory: acc,
    size: sz,
    skin: isHex(raw.skin) ? raw.skin : '',
    head,
    headColor: isHex(raw.headColor) ? raw.headColor : (head === 'cap' ? raw.topColor && isHex(raw.topColor) ? raw.topColor : DEFAULT_CHAR.headColor : '#6b3e1e'),
    glasses,
    gear,
    shoeColor: isHex(raw.shoeColor) ? raw.shoeColor : DEFAULT_CHAR.shoeColor,
  };
}

export function normalizeChar(raw: Partial<CharConfig> | null | undefined): CharConfig { return sanitize(raw); }

export function loadCharConfig(playerKey?: string): CharConfig {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { ...DEFAULT_CHAR };
    const st = JSON.parse(raw) as Partial<CharStore>;
    if (playerKey && st.byPlayer?.[playerKey]) return sanitize(st.byPlayer[playerKey]);
    if (st.default) return sanitize(st.default);
  } catch { /* ignore */ }
  return { ...DEFAULT_CHAR };
}

export function saveCharConfig(cfg: CharConfig, playerKey?: string) {
  const clean = sanitize(cfg);
  try {
    let st: CharStore = { default: clean, byPlayer: {} };
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CharStore>;
      st = { default: clean, byPlayer: { ...(parsed.byPlayer ?? {}) } };
    }
    if (playerKey) st.byPlayer[playerKey] = clean;
    localStorage.setItem(STORE_KEY, JSON.stringify(st));
  } catch { /* ignore */ }
}

export function charSummary(cfg: CharConfig): string {
  const list = cfg.gender === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
  const vl = list.find(x => x.id === cfg.variant)?.label ?? list[0].label;
  const hd = HEAD_OPTIONS.find(a => a.id === cfg.head);
  const sz = cfg.size === 'kid' ? ' · Çocuk' : cfg.size === 'short' ? ' · Kısa' : cfg.size === 'tall' ? ' · Uzun' : '';
  return vl + (hd && hd.id !== 'none' ? ' · ' + hd.icon + ' ' + hd.label : '') + sz;
}

export function sizeScale(s: CharSize): number {
  return SIZE_OPTIONS.find(x => x.id === s)?.scale ?? 1;
}
