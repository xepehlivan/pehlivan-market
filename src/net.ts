import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import { type PlayerData, rankOf, today, colorFor } from './data';

export interface PosMsg { id: string; x: number; y: number; z: number; ry: number; s: number; w: number; t: string }
export interface PresenceMeta { id: string; name: string; rank: string; color: string; points: number; at: number; x?: number; z?: number; ry?: number }
export type NetMode = 'offline' | 'online';
export interface NetHandlers {
  rows(rows: PlayerData[]): void;
  row(row: PlayerData): void;
  pos(m: PosMsg): void;
  emote(id: string, e: string): void;
  presence(list: PresenceMeta[]): void;
  status(text: string, mode: NetMode): void;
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

export class Net {
  mode: NetMode = 'offline';
  uid: string | null = null;
  canWrite = false;
  private sb: SupabaseClient | null = null;
  private ch: RealtimeChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private subscribed = false;
  private meta: PresenceMeta | null = null;
  private localPeers = new Map<string, PresenceMeta & { seen: number }>();
  private hb = 0;
  private hbOnline = 0;
  private posOf: (() => { x: number; z: number; ry: number }) | null = null;
  /** Kendi güncel konumumuzu bildirir (presence ile geç katılanlara iletilir) */
  setPositionProvider(f: () => { x: number; z: number; ry: number }) { this.posOf = f; }
  private withPos(m: PresenceMeta): PresenceMeta { if (!this.posOf) return m; const p = this.posOf(); return { ...m, x: +p.x.toFixed(2), z: +p.z.toFixed(2), ry: +p.ry.toFixed(2) }; }
  constructor(private h: NetHandlers) {}

  async start() {
    await this.stop();
    // Bağlantı bilgileri yalnızca build ortam değişkenlerinden gelir (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
    try { localStorage.removeItem('pm3_supabase'); } catch { /* eski tarayıcı ayarı */ }
    const cfg = { url: (import.meta.env.VITE_SUPABASE_URL ?? '').trim(), key: (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim() };
    if (!cfg.url || !cfg.key) return this.startOffline('Çevrimdışı mod — Supabase ayarlanmadı (aynı tarayıcıdaki sekmeler birbirini görür)');
    try {
      this.h.status('Supabase\'e bağlanılıyor…', 'offline');
      this.sb = createClient(cfg.url, cfg.key, { auth: { persistSession: true, storageKey: 'pm3-auth' }, realtime: { params: { eventsPerSecond: 30 } } });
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
      this.ch = this.sb.channel('pehlivan-market-world', { config: { broadcast: { self: false, ack: false }, presence: { key: 'p-' + Math.random().toString(36).slice(2, 10) } } });
      this.ch
        .on('broadcast', { event: 'pos' }, ({ payload }) => this.h.pos(payload as PosMsg))
        .on('broadcast', { event: 'emote' }, ({ payload }) => this.h.emote((payload as { id: string }).id, (payload as { e: string }).e))
        .on('presence', { event: 'sync' }, () => this.emitPresence())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, (pl) => { const r = pl.new as Row; if (r && r.id) this.h.row(fromRow(r)); })
        .subscribe((st) => {
          if (st === 'SUBSCRIBED') { this.subscribed = true; if (this.meta) void this.ch?.track(this.meta); this.h.status('🟢 Canlı sunucu bağlı · ' + rows.length + ' kayıtlı oyuncu' + (this.canWrite ? '' : ' · ⚠️ anonim giriş kapalı, puanlar yerel'), 'online'); }
          else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') this.h.status('⚠️ Canlı kanal bağlantı sorunu, yeniden deneniyor…', 'online');
        });
      this.h.status('🟢 Supabase bağlı · ' + rows.length + ' kayıtlı oyuncu', 'online');
    } catch (e) {
      console.warn('[net] Supabase hatası', e);
      await this.stop();
      this.startOffline('⚠️ Sunucuya bağlanılamadı — çevrimdışı mod (' + ((e as Error)?.message ?? 'hata') + ')');
    }
  }
  private startOffline(msg: string) {
    this.mode = 'offline'; this.canWrite = true;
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
    this.meta = this.withPos(meta);
    this.startHeartbeat();
    if (this.mode === 'online') { if (this.subscribed) await this.ch?.track(meta); }
    else { this.bc?.postMessage({ k: 'hb', d: meta }); this.emitPresence(); }
  }
  async updateMeta(meta: PresenceMeta) {
    const prev = this.meta; this.meta = this.withPos(meta);
    if (prev && prev.rank === meta.rank && prev.points === meta.points && prev.name === meta.name) return;
    if (this.mode === 'online') { if (this.subscribed) await this.ch?.track(meta); } else this.bc?.postMessage({ k: 'hb', d: meta });
  }
  /** Düzenli presence güncellemesi: konum taşır ve kaçırılmış ayrılmaları temizler */
  private startHeartbeat() {
    clearInterval(this.hbOnline);
    this.hbOnline = window.setInterval(() => {
      if (!this.meta) return;
      this.meta = this.withPos(this.meta);
      if (this.mode === 'online') { if (this.subscribed) void this.ch?.track(this.meta); }
      else this.bc?.postMessage({ k: 'hb', d: this.meta });
    }, 4000);
  }
  sendPos(m: PosMsg) {
    if (this.mode === 'online') { if (this.subscribed) void this.ch?.send({ type: 'broadcast', event: 'pos', payload: m }); }
    else this.bc?.postMessage({ k: 'pos', d: m });
  }
  sendEmote(id: string, e: string) {
    if (this.mode === 'online') { if (this.subscribed) void this.ch?.send({ type: 'broadcast', event: 'emote', payload: { id, e } }); }
    else this.bc?.postMessage({ k: 'emote', d: { id, e } });
  }
  private lastErr = 0;
  async save(p: PlayerData) {
    p.updatedAt = Date.now(); saveLocal(p);
    if (this.mode === 'online' && this.sb && this.canWrite) {
      const { error } = await this.sb.from('players').upsert(toRow(p), { onConflict: 'id' });
      if (error && Date.now() - this.lastErr > 15000) { this.lastErr = Date.now(); console.warn('[net] kayıt hatası', error.message); this.h.status('⚠️ Kayıt hatası: ' + error.message, 'online'); }
      return !error;
    }
    if (this.mode === 'offline') this.bc?.postMessage({ k: 'row', d: p });
    return true;
  }
  async leave() {
    clearInterval(this.hbOnline);
    if (this.mode === 'online') await this.ch?.untrack(); else if (this.meta) this.bc?.postMessage({ k: 'bye', d: this.meta.id });
    this.meta = null;
  }
  async stop() {
    try { if (this.ch && this.sb) await this.sb.removeChannel(this.ch); } catch { /* yoksay */ }
    this.ch = null; this.subscribed = false; this.sb = null; clearInterval(this.hbOnline);
    if (this.bc) { this.bc.close(); this.bc = null; }
    clearInterval(this.hb); this.localPeers.clear();
  }
}
