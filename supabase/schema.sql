-- =====================================================================
-- Pehlivan Market — Osmangazi / Bursa · Açık Dünya (Supabase şeması)
-- Supabase > SQL Editor'de bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
-- Ön koşul: Authentication > Sign In / Providers > "Allow anonymous sign-ins" AÇIK
-- (her tarayıcı anonim bir kullanıcı alır; oyuncu satırını sadece sahibi değiştirebilir)
-- =====================================================================

create table if not exists public.players (
  id          text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 24),
  points      integer not null default 0 check (points between 0 and 10000000),
  rank        text not null default 'Çırak',
  done        integer not null default 0 check (done >= 0),
  completed   jsonb not null default '[]'::jsonb,   -- tamamlanan görev id'leri
  task_counts jsonb not null default '{}'::jsonb,   -- görev başına tamamlama sayısı
  active      jsonb not null default '[]'::jsonb,   -- üzerindeki görevler (en fazla 3)
  progress    jsonb not null default '{}'::jsonb,   -- görev adımı / süre ilerlemesi
  log         jsonb not null default '[]'::jsonb,   -- son 20 kayıt
  day         text,
  day_done    integer not null default 0,
  pos_x       real,                                  -- açık dünyada son konum
  pos_y       real,
  pos_z       real,
  rot_y       real,
  color       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists players_points_idx on public.players (points desc);
create index if not exists players_updated_idx on public.players (updated_at desc);
create index if not exists players_owner_idx on public.players (owner_id);

-- Rütbeyi puandan hesapla, updated_at'i güncelle, sahibi değiştirmeyi ve aşırı puan sıçramasını engelle
create or replace function public.players_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.rank := case
    when new.points >= 1500 then 'Pehlivan'
    when new.points >= 800  then 'Usta'
    when new.points >= 400  then 'Reyon Sorumlusu'
    when new.points >= 150  then 'Tezgâhtar'
    else 'Çırak' end;
  new.updated_at := now();
  if jsonb_typeof(new.active) <> 'array' or jsonb_array_length(new.active) > 3 then
    raise exception 'En fazla 3 aktif görev olabilir';
  end if;
  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
    if new.points - old.points > 600 then
      raise exception 'Tek seferde çok fazla puan artışı';
    end if;
  elsif new.points > 5000 then
    raise exception 'Başlangıç puanı çok yüksek';
  end if;
  return new;
end $$;

drop trigger if exists players_before_write on public.players;
create trigger players_before_write before insert or update on public.players
  for each row execute function public.players_before_write();

-- Row Level Security
alter table public.players enable row level security;

drop policy if exists "players_select_all" on public.players;
create policy "players_select_all" on public.players
  for select to anon, authenticated using (true);

drop policy if exists "players_insert_own" on public.players;
create policy "players_insert_own" on public.players
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "players_update_own" on public.players;
create policy "players_update_own" on public.players
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "players_delete_own" on public.players;
create policy "players_delete_own" on public.players
  for delete to authenticated using (owner_id = auth.uid());

grant select on public.players to anon, authenticated;
grant insert, update, delete on public.players to authenticated;

-- Realtime: puan tablosu canlı güncellensin (Presence/Broadcast tablo gerektirmez)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'players') then
    alter publication supabase_realtime add table players;
  end if;
end $$;
-- Elle eklemek isterseniz: alter publication supabase_realtime add table players;
