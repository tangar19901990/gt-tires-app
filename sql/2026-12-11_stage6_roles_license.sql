-- ============================================================
-- 11.12.2026 — етап 6 аудиту: доступ до app_* за ролями + дата сервера в ліцензії
-- ============================================================
-- Проблема: політики app_bookings, app_clients, app_orders, app_prices,
-- app_categories, app_services, gt_queue і mini_app_bookings пускали
-- БУДЬ-ЯКОГО залогіненого (using (true)). Новий акаунт без ролі (майстер,
-- випадкова реєстрація) бачив би клієнтів, заявки й міг міняти прайс.
-- Тепер — лише ролі owner/master з v4_user_roles, як у таблицях v4_*.
-- Читання прайсу/категорій/послуг/черги для anon (Mini App) не змінюється.
-- Заявки з Mini App (anon insert у mini_app_bookings) не змінюються.
--
-- check_license тепер віддає ще й server_date, щоб CRM порівнювала
-- paid_until з датою сервера, а не пристрою. Старі копії CRM поле ігнорують.
--
-- Сумісність: зараз у базі 1 користувач з роллю owner — для нього нічого
-- не змінюється. Безпечно запускати повторно.
-- Запускати: Supabase → SQL Editor (або міграцією).
-- ============================================================

begin;

-- 0. Знімок поточних політик (для відкату)
create table if not exists public._policy_backup_20261211_stage6 as
  select now() as saved_at, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_policies
  where schemaname = 'public'
    and tablename in ('app_bookings','app_clients','app_orders','app_prices','app_categories',
                      'app_services','gt_queue','mini_app_bookings');
alter table public._policy_backup_20261211_stage6 enable row level security;
revoke all on public._policy_backup_20261211_stage6 from anon, authenticated;

-- 1. Службові таблиці Mini App/CRM: лише owner/master
drop policy if exists app_bookings_auth on public.app_bookings;
create policy app_bookings_staff on public.app_bookings for all to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));

drop policy if exists app_clients_auth on public.app_clients;
create policy app_clients_staff on public.app_clients for all to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));

drop policy if exists app_orders_auth on public.app_orders;
create policy app_orders_staff on public.app_orders for all to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));

-- 2. Прайс, категорії, послуги: читають усі (як було), пишуть лише owner/master
drop policy if exists app_prices_auth_write on public.app_prices;
drop policy if exists app_prices_write on public.app_prices;
create policy app_prices_staff_write on public.app_prices for all to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));
-- залогінений теж має бачити прайс (раніше це давала політика запису)
drop policy if exists app_prices_auth_read on public.app_prices;
create policy app_prices_auth_read on public.app_prices for select to authenticated using (true);

drop policy if exists app_categories_auth_write on public.app_categories;
create policy app_categories_staff_write on public.app_categories for all to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));
drop policy if exists app_categories_auth_read on public.app_categories;
create policy app_categories_auth_read on public.app_categories for select to authenticated using (true);

drop policy if exists app_services_auth_write on public.app_services;
create policy app_services_staff_write on public.app_services for all to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));
drop policy if exists app_services_auth_read on public.app_services;
create policy app_services_auth_read on public.app_services for select to authenticated using (true);

-- 3. Перемикач «ВІЛЬНО/ЗАЙНЯТО»: читають усі (як було), міняють owner/master
drop policy if exists gt_queue_update_authenticated on public.gt_queue;
drop policy if exists gt_queue_write on public.gt_queue;
create policy gt_queue_staff_update on public.gt_queue for update to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));

-- 4. Заявки Mini App: клієнт (anon) лише створює, читають і закривають owner/master
drop policy if exists "authenticated can read bookings" on public.mini_app_bookings;
drop policy if exists "authenticated can update bookings" on public.mini_app_bookings;
create policy mini_app_bookings_staff_read on public.mini_app_bookings for select to authenticated
  using (public.v4_role() in ('owner','master'));
create policy mini_app_bookings_staff_update on public.mini_app_bookings for update to authenticated
  using (public.v4_role() in ('owner','master')) with check (public.v4_role() in ('owner','master'));

-- 5. check_license: додати дату сервера (тип результату змінюється → drop + create)
drop function if exists public.check_license(text);
create function public.check_license(p_slug text)
returns table (is_active boolean, paid_until date, server_date date)
language sql
stable
security definer
set search_path = public
as $$
  select l.is_active, l.paid_until, current_date
  from public.licenses l
  where l.client_slug = p_slug
  limit 1;
$$;
revoke all on function public.check_license(text) from public;
grant execute on function public.check_license(text) to anon, authenticated;

commit;

-- ============================================================
-- ПЕРЕВІРКА:
--   select tablename, policyname, roles, cmd, qual, with_check from pg_policies
--     where tablename in ('app_bookings','app_clients','app_orders','app_prices','app_categories',
--                         'app_services','gt_queue','mini_app_bookings') order by 1, 2;
--   -- жодної політики з qual='true' для authenticated, крім *_auth_read (лише SELECT)
--   select * from public.check_license('gt-tires');   -- має бути колонка server_date
--
-- ВІДКАТ (повертає «будь-який залогінений»):
--   політики — зі знімка public._policy_backup_20261211_stage6:
--     drop policy app_bookings_staff on public.app_bookings;
--     create policy app_bookings_auth on public.app_bookings for all to authenticated using (true) with check (true);
--     (так само для app_clients, app_orders; app_*_staff_write → app_*_auth_write;
--      gt_queue_staff_update → gt_queue_update_authenticated (update, true);
--      mini_app_bookings_staff_* → "authenticated can read/update bookings" (true))
--   check_license — без server_date: див. sql/2026-12-11_check_license_rpc.sql
--     (спершу drop function public.check_license(text)).
-- ============================================================
