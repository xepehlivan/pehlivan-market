// Açık dünyadaki özel yerler (sürülebilir alanlar, benzinlik, teslimat noktaları) — city/world/main ortak kullanır
export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }
/** Kükürtlü Petrol: OSM'deki gerçek benzinlik (Mudanya Cd. batı yakası) yerine kurulan istasyon */
export const STATION = { x: 249, z: -389, minX: 231, maxX: 266.5, minZ: -407, maxZ: -371 };
/** pompaların ortasındaki dolum şeridi (görev hedefi) */
export const STATION_STOP = { x: 250, z: -389 };
/** Pehlivan Market karşısındaki toprak otopark + genişletilmiş yol */
export const MARKET_LOT: Rect = { minX: -14.2, maxX: 14.2, minZ: 18, maxZ: 37.6 };
export const ORHAN_EXT: Rect = { minX: -32, maxX: 32, minZ: 18.4, maxZ: 21.6 };
/** market önü kaldırımı: yol bandı buraya taşsa da araç çıkamaz */
export const MARKET_WALK: Rect = { minX: -32, maxX: 32, minZ: 6, maxZ: 11.55 };
/** Hal önündeki yükleme meydanı */
export const HAL_YARD: Rect = { minX: 175, maxX: 212, minZ: -82, maxZ: -66 };
/** Banka / Kargo / PTT önündeki cep */
export const BANK_BAY: Rect = { minX: 139, maxX: 171, minZ: 234.5, maxZ: 239.2 };
/** sokak süslemesi / şerit / bordür konmayacak bölgeler */
export const NO_DECOR: Rect[] = [
  { minX: -40, maxX: 40, minZ: -26, maxZ: 40 }, STATION, { minX: 176, maxX: 218, minZ: -82, maxZ: -40 }, { minX: 352, maxX: 384, minZ: -382, maxZ: -350 },
  { minX: 138, maxX: 172, minZ: 232, maxZ: 252 }, { minX: 190, maxX: 206, minZ: 334, maxZ: 350 },
];
export const inRect = (r: Rect, x: number, z: number, pad = 0) => x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad;
export const inNoDecor = (x: number, z: number, pad = 0) => NO_DECOR.some(r => inRect(r, x, z, pad));
