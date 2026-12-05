-- ============================================================
-- 05.12.2026 — закрити запис у app_prices та gt_queue для anon
-- ============================================================
-- Запускати: Supabase → SQL Editor. Безпечно запускати повторно.
--
-- ПОРЯДОК (важливо):
--   1) СПОЧАТКУ задеплой нову Mini App (gt-tires-miniapp.html із входом адміна).
--   2) ПОТІМ запусти цей скрипт.
--   Інакше редагування прайсу і перемикач «ВІЛЬНО/ЗАЙНЯТО» в Mini App
--   перестануть працювати, поки не буде нової версії.
--
-- ПЕРЕД ЗАПУСКОМ переглянь, чи не підкинули чужих рядків (до цього запис був
-- відкритий усім з anon-ключем). Ці запити лише читають:
--
--   select id, category, name, price, source from public.app_prices order by sort;
--   select id, name, price from public.app_prices
--     where id::text !~ '^[A-Za-z0-9_-]+$' or name ~ '[<>]' or price ~ '[<>]';
--   select * from public.gt_queue;
--
-- Для кожного клієнта (окремий Supabase-проєкт) — запускати той самий скрипт.
-- ============================================================

begin;

-- 0. Знімок поточних політик (для відкату). RLS без політик = anon не бачить.
create table if not exists public._policy_backup_20261205 as
  select now() as saved_at, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_policies
  where schemaname = 'public' and tablename in ('app_prices', 'gt_queue');
alter table public._policy_backup_20261205 enable row level security;

-- 1. RLS увімкнено
alter table public.app_prices enable row level security;
alter table public.gt_queue   enable row level security;

-- 2. Прибрати ВСІ старі політики на цих двох таблицях (зокрема «ALL для public»)
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('app_prices', 'gt_queue')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- 3. Читання — усім: Mini App показує клієнтам прайс і «ВІЛЬНО/ЗАЙНЯТО»
create policy app_prices_read on public.app_prices
  for select to anon, authenticated using (true);
create policy gt_queue_read on public.gt_queue
  for select to anon, authenticated using (true);

-- 4. Запис — лише після входу (адмін у Mini App, CRM-синхронізація прайсу)
create policy app_prices_write on public.app_prices
  for all to authenticated using (true) with check (true);
create policy gt_queue_write on public.gt_queue
  for all to authenticated using (true) with check (true);

-- 5. Страховка на рівні прав: anon не пише, навіть якщо політику колись додадуть помилково
revoke insert, update, delete, truncate on public.app_prices from anon;
revoke insert, update, delete, truncate on public.gt_queue   from anon;

commit;

-- ============================================================
-- ПЕРЕВІРКА (має бути лише SELECT для anon):
--   select tablename, policyname, roles, cmd from pg_policies
--     where tablename in ('app_prices','gt_queue') order by 1, 2;
--   select grantee, table_name, privilege_type from information_schema.role_table_grants
--     where table_name in ('app_prices','gt_queue') and grantee = 'anon';
--
-- ВІДКАТ (лише в разі аварії — знову відкриває запис усім):
--   drop policy if exists app_prices_read  on public.app_prices;
--   drop policy if exists app_prices_write on public.app_prices;
--   drop policy if exists gt_queue_read    on public.gt_queue;
--   drop policy if exists gt_queue_write   on public.gt_queue;
--   create policy "open all" on public.app_prices for all to public using (true) with check (true);
--   create policy "open all" on public.gt_queue   for all to public using (true) with check (true);
--   grant insert, update, delete on public.app_prices to anon;
--   grant insert, update, delete on public.gt_queue   to anon;
-- ============================================================
