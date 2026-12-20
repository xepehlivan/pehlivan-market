export type CharGender = 'male' | 'female';
export type CharAccessory = 'none' | 'cap' | 'glasses' | 'backpack' | 'apron' | 'crown';
export type CharSize = 'normal' | 'kid';

export interface CharConfig {
  gender: CharGender;
  variant: number;
  topColor: string;
  bottomColor: string;
  accessory: CharAccessory;
  size: CharSize;
}

export const MALE_VARIANTS = [
  { id: 0, label: 'Erkek 1' },
  { id: 1, label: 'Erkek 2' },
  { id: 2, label: 'Erkek 3' },
  { id: 3, label: 'Erkek 4' },
  { id: 4, label: 'Erkek 5' },
  { id: 5, label: 'Erkek 6' },
  { id: 6, label: 'Erkek 7' },
  { id: 13, label: 'İşçi' },
];

export const FEMALE_VARIANTS = [
  { id: 7, label: 'Kadın 1' },
  { id: 8, label: 'Kadın 2' },
  { id: 9, label: 'Kadın 3' },
  { id: 10, label: 'Kadın 4' },
  { id: 11, label: 'Kadın 5' },
  { id: 12, label: 'Kadın 6' },
];

export const CHAR_COLORS = [
  '#dc2626', '#2563eb', '#16a34a', '#f59e0b',
  '#7c3aed', '#ec4899', '#0891b2', '#f8fafc',
  '#1e293b', '#78350f',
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
};

const STORE_KEY = 'pm_char_v1';

interface CharStore {
  default: CharConfig;
  byPlayer: Record<string, CharConfig>;
}

function sanitize(raw: Partial<CharConfig> | null | undefined): CharConfig {
  const g: CharGender = raw?.gender === 'female' ? 'female' : 'male';
  const list = g === 'female' ? FEMALE_VARIANTS : MALE_VARIANTS;
  const v = typeof raw?.variant === 'number' && list.some(x => x.id === raw.variant) ? raw.variant : list[0].id;
  const acc: CharAccessory = CHAR_ACCESSORIES.some(a => a.id === raw?.accessory) ? raw!.accessory! : DEFAULT_CHAR.accessory;
  const sz: CharSize = raw?.size === 'kid' ? 'kid' : 'normal';
  return {
    gender: g,
    variant: v,
    topColor: typeof raw?.topColor === 'string' && raw.topColor.startsWith('#') ? raw.topColor : DEFAULT_CHAR.topColor,
    bottomColor: typeof raw?.bottomColor === 'string' && raw.bottomColor.startsWith('#') ? raw.bottomColor : DEFAULT_CHAR.bottomColor,
    accessory: acc,
    size: sz,
  };
}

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
  const acc = CHAR_ACCESSORIES.find(a => a.id === cfg.accessory);
  const sz = cfg.size === 'kid' ? ' · Çocuk' : '';
  return vl + (acc && acc.id !== 'none' ? ' · ' + acc.icon + ' ' + acc.label : '') + sz;
}
