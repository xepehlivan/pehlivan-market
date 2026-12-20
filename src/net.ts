import type { CharConfig } from './charConfig';
import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import { type PlayerData, rankOf, today, colorFor } from './data';

export interface PosMsg { id: string; x: number; y: number; z: number; ry: number; s: number; w: number; t: string }
export interface PresenceMeta { id: string; name: string; rank: string; color: string; points: number; at: number; char?: CharConfig; marketEarned?: number; marketSeason?: number; marketProfit?: number; marketDay?: number; marketSold?: number }
/** ?qa=1: otomatik testler Supabase players tablosuna yazmaz */
export const QA_MODE = (() => { try { return new URLSearchParams(location.search).get('qa') === '1'; } catch { return false; } })();
export type NetMode = 'offline' | 'online';
export type ConnState = 'connecting' | 'connected' | 'disconnected' | 'offline';
export interface NetHandlers {
  rows(rows: PlayerData[]): void;
  row(row: PlayerData): void;
  pos(m: PosMsg): void;
  emote(id: string, e: string): void;
  presence(list: PresenceMeta[]): void;
  status(text: string, mode: NetMode): void;
  conn(state: ConnState): void;
  /** Kanala yeni biri katıldı: konumumuzu hemen yayınla ki bizi görsün */
  peerJoined(id: string): void;
  /** araç / müşteri olayları (broadcast) */
  ev(k: string, d: Record<string, unknown>): void;
}
interface Row {
  id: string; name: string; points: number; rank: string; done: number; completed: string[] | null; task_counts: Record<string, number> | null;
  active: string[] | null; progress: Record<string, { s: number; t: number }> | null; log: PlayerData['log'] | null; day: string | null; day_done: number | null;
  pos_x: number | null; pos_y: number | null; pos_z: number | null; rot_y: number | null; color: string | null; updated_at: string | null; owner_id?: string | null;
}
const LS_PLAYERS = 'pm3_players';
export function localPlayers(): Record<string, PlayerData> { try { return JSON.parse(localStorage.getItem(LS_PLAYERS) || '{}'); } catch { return {}; } }
function saveLocal(p: PlayerData) { const all = localPlayers(); all[p.id] = p; try { localStorage.setItem(LS_PLAYERS, JSON.stringify(all)); } catch { /* dolu */ } }

export function fromRow(r: Row): PlayerData {
  return {
    id: r.id, name: r.name, points: r.points | 0, done: r.done | 0, completed: r.completed ?? [], taskCounts: r.task_counts ?? {},
    active: r.active ?? [], progress: r.progress ?? {}, log: r.log ?? [], day: r.day ?? today(), dayDone: r.day_done ?? 0,
    pos: r.pos_x == null ? null : { x: r.pos_x, y: r.pos_y ?? 0, z: r.pos_z ?? 0, ry: r.rot_y ?? 0 }, color: r.color ?? colorFor(r.id),
    updatedAt: r.updated_at ? Date.parse(r.updated_at) : Date.now(),
  };
}
export function toRow(p: PlayerData) {
  return {
    id: p.id, name: p.name, points: Math.max(0, Math.round(p.points)), rank: rankOf(p.points).rank.name, done: p.done | 0,
    completed: p.completed, task_counts: p.taskCounts, active: p.active, progress: p.progress, log: p.log.slice(0, 20), day: p.day, day_done: p.dayDone | 0,
    pos_x: p.pos ? +p.pos.x.toFixed(2) : null, pos_y: p.pos ? +p.pos.y.toFixed(2) : null, pos_z: p.pos ? +p.pos.z.toFixed(2) : null, rot_y: p.pos ? +p.pos.ry.toFixed(3) : null, color: p.color,
  };
}

/*
 * ÖNEMLİ — Supabase Realtime presence sınırı:
 * İstemci başına presence olayı sayısı sınırlıdır (~10-12 olay / ~45 sn'yi aşınca sunucu
 * "Client presence rate limit exceeded" diyip kanalı kapatır). Bu yüzden presence'a SADECE
 * kimlik bilgisi (id, isim, rütbe, renk, puan) yazılır; konum 10 Hz Broadcast ile gider.
 * Presence güncellemesi en fazla 8 sn'de bir ve yalnızca değişiklik / seyrek yenileme için yapılır.
 */
const TRACK_MIN_GAP = 8000, TRACK_REFRESH = 45000;

export class Net {
  mode: NetMode = 'offline';
  conn: ConnState = 'connecting';
  uid: string | null = null;
  canWrite = false;
  private sb: SupabaseClient | null = null;
  private ch: RealtimeChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private joined = false;
  private meta: PresenceMeta | null = null;
  private localPeers = new Map<string, PresenceMeta & { seen: number }>();
  private hb = 0;
  private gen = 0;            // her kanal kurulumunda artar; eski kanalların geri çağrıları yok sayılır
  private retry = 0;
  private retryT = 0;
  private lastTrack = 0;
  private trackT = 0;
  private known = new Set<string>();
  private listening = false;
  constructor(private h: NetHandlers) {}

  private setConn(s: ConnState) { if (this.conn !== s) { this.conn = s; this.h.conn(s); } }

  async start() {
    await this.stop();
    // Bağlantı bilgileri yalnızca build ortam değişkenlerinden gelir (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
    try { localStorage.removeItem('pm3_supabase'); } catch { /* eski tarayıcı ayarı */ }
    const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim(), key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
    if (!url || !key) return this.startOffline('Çevrimdışı mod — sunucu ayarlanmadı (aynı tarayıcıdaki sekmeler birbirini görür)');
    try {
      this.setConn('connecting');
      this.h.status('Sunucuya bağlanılıyor…', 'offline');
      this.sb = createClient(url, key, { auth: { persistSession: true, storageKey: 'pm3-auth' }, realtime: { params: { eventsPerSecond: 30 } } });
      const { data: s } = await this.sb.auth.getSession();
      this.uid = s.session?.user.id ?? null;
      if (!this.uid) {
        const { data, error } = await this.sb.auth.signInAnonymously();
        if (!error) this.uid = data.user?.id ?? null;
      }
      this.canWrite = !!this.uid;
      const { data, error } = await this.sb.from('players').select('*').order('points', { ascending: false }).limit(300);
      if (error) throw error;
      this.mode = 'online';
      const rows = (data as Row[]).map(fromRow); this.h.rows(rows);
      this.openChannel();
      this.armLifecycle();
      this.h.status('Sunucuya bağlanıldı · ' + rows.length + ' kayıtlı oyuncu', 'online');
    } catch (e) {
      console.warn('[net] bağlantı hatası', e);
      await this.stop();
      this.startOffline('Sunucuya bağlanılamadı — çevrimdışı mod');
    }
  }

  // ---- Realtime kanalı: kurulum, otomatik yeniden bağlanma ----
  private async freshAuth() {
    if (!this.sb) return;
    try { const { data } = await this.sb.auth.getSession(); const t = data.session?.access_token; if (t) await this.sb.realtime.setAuth(t); } catch { /* yoksay */ }
  }
  private openChannel() {
    if (!this.sb) return;
    const gen = ++this.gen;
    if (this.ch) { const old = this.ch; this.ch = null; void this.sb.removeChannel(old).catch(() => undefined); }
    this.joined = false; this.known.clear();
    this.setConn('connecting');
    const ch = this.sb.channel('pehlivan-market-world', { config: { broadcast: { self: false, ack: false }, presence: { key: 'p-' + Math.random().toString(36).slice(2, 10) } } });
    this.ch = ch;
    ch
      .on('broadcast', { event: 'pos' }, ({ payload }) => { if (gen === this.gen) this.h.pos(payload as PosMsg); })
      .on('broadcast', { event: 'emote' }, ({ payload }) => { if (gen === this.gen) this.h.emote((payload as { id: string }).id, (payload as { e: string }).e); })
      .on('broadcast', { event: 'ev' }, ({ payload }) => { if (gen === this.gen) { const p = payload as { k: string; d: Record<string, unknown> }; this.h.ev(p.k, p.d); } })
      .on('presence', { event: 'sync' }, () => { if (gen === this.gen) this.emitPresence(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, (pl) => { const r = pl.new as Row; if (gen === this.gen && r && r.id) this.h.row(fromRow(r)); })
      .subscribe((st, err) => {
        if (gen !== this.gen) return;
        if (st === 'SUBSCRIBED') {
          this.joined = true; this.retry = 0; this.setConn('connected');
          this.lastTrack = 0; this.track(true);
        } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
          console.warn('[net] kanal durumu', st, err?.message ?? '');
          this.joined = false; this.setConn('disconnected'); this.scheduleRejoin();
        }
      });
  }
  private scheduleRejoin(now = false) {
    if (this.mode !== 'online' || !this.sb) return;
    clearTimeout(this.retryT);
    const delay = now ? 0 : Math.min(30000, 1000 * 2 ** this.retry++) + Math.random() * 500;
    this.retryT = window.setTimeout(async () => { if (this.mode !== 'online') return; await this.freshAuth(); this.openChannel(); }, delay);
  }
  private armLifecycle() {
    if (this.listening) return; this.listening = true;
    const kick = () => {
      if (this.mode !== 'online') return;
      if (!this.channelHealthy()) { this.retry = 0; this.scheduleRejoin(true); }
      else { this.track(false); }
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    addEventListener('online', kick); addEventListener('focus', kick); addEventListener('pageshow', kick);
    // bekçi: kanal 'joined' değilse (sessiz kopma) yeniden kur; seyrek presence yenilemesi
    window.setInterval(() => {
      if (this.mode !== 'online') return;
      if (!this.channelHealthy()) { if (this.conn === 'connected') { this.joined = false; this.setConn('disconnected'); } if (!this.retryT || this.retry === 0) this.scheduleRejoin(); }
      else if (this.meta && Date.now() - this.lastTrack > TRACK_REFRESH) this.track(true);
    }, 5000);
  }
  private channelHealthy() { return !!this.ch && this.joined && (this.ch as unknown as { state?: string }).state === 'joined'; }

  /** presence güncellemesi (hız sınırlı) */
  private track(force: boolean) {
    if (this.mode !== 'online' || !this.joined || !this.meta || !this.ch) return;
    const wait = TRACK_MIN_GAP - (Date.now() - this.lastTrack);
    if (wait > 0) { if (force && !this.trackT) this.trackT = window.setTimeout(() => { this.trackT = 0; this.track(true); }, wait + 50); return; }
    if (!force && Date.now() - this.lastTrack < TRACK_REFRESH) return;
    this.lastTrack = Date.now();
    void this.ch.track(this.meta).catch(() => undefined);
  }

  private startOffline(msg: string) {
    this.mode = 'offline'; this.canWrite = true; this.setConn('offline');
    this.h.rows(Object.values(localPlayers()));
    if ('BroadcastChannel' in window) {
      this.bc = new BroadcastChannel('pehlivan-market-local');
      this.bc.onmessage = (ev) => {
        const m = ev.data as { k: string; d: unknown };
        if (m.k === 'pos') this.h.pos(m.d as PosMsg);
        else if (m.k === 'emote') { const d = m.d as { id: string; e: string }; this.h.emote(d.id, d.e); }
        else if (m.k === 'hb') { const d = m.d as PresenceMeta; this.localPeers.set(d.id, { ...d, seen: Date.now() }); this.emitPresence(); }
        else if (m.k === 'bye') { this.localPeers.delete(m.d as string); this.emitPresence(); }
        else if (m.k === 'row') this.h.row(m.d as PlayerData);
        else if (m.k === 'ev') { const p = m.d as { k: string; d: Record<string, unknown> }; this.h.ev(p.k, p.d); }
      };
      this.hb = window.setInterval(() => {
        if (this.meta) this.bc?.postMessage({ k: 'hb', d: this.meta });
        const now = Date.now(); let ch = false;
        for (const [k, v] of this.localPeers) if (now - v.seen > 6000) { this.localPeers.delete(k); ch = true; }
        if (ch) this.emitPresence();
      }, 2000);
    }
    this.h.status(msg, 'offline');
  }
  private emitPresence() {
    const list: PresenceMeta[] = [];
    if (this.mode === 'online' && this.ch) {
      const st = this.ch.presenceState<PresenceMeta>();
      const seen = new Set<string>();
      for (const arr of Object.values(st)) for (const m of arr) if (m.id && !seen.has(m.id)) { seen.add(m.id); list.push({ id: m.id, name: m.name, rank: m.rank, color: m.color, points: m.points, at: m.at }); }
    } else {
      if (this.meta) list.push(this.meta);
      for (const v of this.localPeers.values()) if (v.id !== this.meta?.id) list.push(v);
    }
    this.h.presence(list);
    const ids = new Set(list.map(l => l.id));
    for (const id of ids) if (!this.known.has(id) && id !== this.meta?.id) this.h.peerJoined(id);
    this.known = ids;
  }
  /** Bu isim başka bir cihaza (anonim kullanıcıya) mı ait? */
  async loadPlayer(id: string): Promise<{ row: PlayerData | null; foreign: boolean }> {
    if (this.mode === 'online' && this.sb) {
      const { data, error } = await this.sb.from('players').select('*').eq('id', id).maybeSingle();
      if (!error && data) { const r = data as Row; return { row: fromRow(r), foreign: !!(r.owner_id && this.uid && r.owner_id !== this.uid) }; }
    }
    return { row: localPlayers()[id] ?? null, foreign: false };
  }
  async join(meta: PresenceMeta) {
    this.meta = meta;
    if (this.mode === 'online') { this.lastTrack = 0; this.track(true); }
    else { this.bc?.postMessage({ k: 'hb', d: meta }); this.emitPresence(); }
  }
  async updateMeta(meta: PresenceMeta) {
    const prev = this.meta; this.meta = meta;
    if (prev && prev.rank === meta.rank && prev.points === meta.points && prev.name === meta.name && prev.marketProfit === meta.marketProfit && prev.marketEarned === meta.marketEarned && prev.marketDay === meta.marketDay && JSON.stringify(prev.char ?? null) === JSON.stringify(meta.char ?? null)) return;
    if (this.mode === 'online') this.track(true); else this.bc?.postMessage({ k: 'hb', d: meta });
  }
  get ready() { return this.mode === 'online' && this.joined; }
  sendPos(m: PosMsg) {
    if (this.mode === 'online') { if (this.joined) void this.ch?.send({ type: 'broadcast', event: 'pos', payload: m }); }
    else this.bc?.postMessage({ k: 'pos', d: m });
  }
  sendEmote(id: string, e: string) {
    if (this.mode === 'online') { if (this.joined) void this.ch?.send({ type: 'broadcast', event: 'emote', payload: { id, e } }); }
    else this.bc?.postMessage({ k: 'emote', d: { id, e } });
  }
  sendEv(k: string, d: Record<string, unknown>) {
    if (this.mode === 'online') { if (this.joined) void this.ch?.send({ type: 'broadcast', event: 'ev', payload: { k, d } }); }
    else this.bc?.postMessage({ k: 'ev', d: { k, d } });
  }
  private lastErr = 0;
  async save(p: PlayerData) {
    p.updatedAt = Date.now(); saveLocal(p);
    if (QA_MODE) return true; // ?qa=1: test koşuları canlı oyuncu tablosuna yazmaz
    if (this.mode === 'online' && this.sb && this.canWrite) {
      const { error } = await this.sb.from('players').upsert(toRow(p), { onConflict: 'id' });
      if (error && Date.now() - this.lastErr > 15000) { this.lastErr = Date.now(); console.warn('[net] kayıt hatası', error.message); this.h.status('Kayıt hatası — tekrar denenecek', 'online'); }
      return !error;
    }
    if (this.mode === 'offline') this.bc?.postMessage({ k: 'row', d: p });
    return true;
  }
  async leave() {
    clearTimeout(this.trackT); this.trackT = 0;
    if (this.mode === 'online') { try { await this.ch?.untrack(); } catch { /* yoksay */ } } else if (this.meta) this.bc?.postMessage({ k: 'bye', d: this.meta.id });
    this.meta = null;
  }
  async stop() {
    this.gen++; clearTimeout(this.retryT); clearTimeout(this.trackT); this.trackT = 0; this.retryT = 0;
    try { if (this.ch && this.sb) await this.sb.removeChannel(this.ch); } catch { /* yoksay */ }
    this.ch = null; this.joined = false; this.sb = null;
    if (this.bc) { this.bc.close(); this.bc = null; }
    clearInterval(this.hb); this.localPeers.clear();
  }
}
