-- ============================================================
-- 11.12.2026 — закрити прямий доступ anon до таблиці licenses
-- ============================================================
-- Проблема: anon мав SELECT на всю таблицю licenses, а там телефони,
-- telegram, тариф і ціна всіх клієнтів. Будь-хто з публічним ключем
-- міг вивантажити список клієнтів.
--
-- ПОРЯДОК (важливо):
--   1) Запусти КРОК 1 (функція) — безпечно, нічого не ламає.
--   2) Задеплой CRM з новою перевіркою (gt-tires-v4-supabase-ready.html).
--      Копії клієнтів оновлюй tools/new-client.js з тим самим --slug.
--   3) Лише потім КРОК 2 (закрити таблицю). Клієнти зі старою версією
--      після кроку 2 не зможуть перевірити ліцензію — перевірка fail-open
--      (не блокує), тож вони працюватимуть, але без контролю оплати.
-- Запускати: Supabase → SQL Editor. Безпечно запускати повторно.
-- Для кожного клієнта з окремим проєктом — теж, якщо там є licenses.
-- ============================================================

-- КРОК 1. Функція: віддає лише два поля і лише для одного slug.
create or replace function public.check_license(p_slug text)
returns table (is_active boolean, paid_until date)
language sql
stable
security definer
set search_path = public
as $$
  select l.is_active, l.paid_until
  from public.licenses l
  where l.client_slug = p_slug
  limit 1;
$$;

revoke all on function public.check_license(text) from public;
grant execute on function public.check_license(text) to anon, authenticated;

-- ПЕРЕВІРКА кроку 1:
--   select * from public.check_license('gt-tires');

-- КРОК 2. Закрити таблицю (виконувати після деплою CRM).
-- begin;
--   create table if not exists public._policy_backup_20261211 as
--     select now() as saved_at, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
--     from pg_policies where schemaname='public' and tablename='licenses';
--   alter table public._policy_backup_20261211 enable row level security;
--
--   do $$ declare r record; begin
--     for r in select policyname from pg_policies where schemaname='public' and tablename='licenses'
--     loop execute format('drop policy %I on public.licenses', r.policyname); end loop;
--   end $$;
--
--   alter table public.licenses enable row level security;
--   revoke all on public.licenses from anon;
--   -- адмінка працює через функції admin_* (security definer) і не потребує прямого доступу
-- commit;
--
-- ПЕРЕВІРКА кроку 2 (від anon має бути помилка/0 рядків):
--   select * from public.licenses;
--
-- ВІДКАТ:
--   create policy licenses_anon_read on public.licenses for select to anon using (true);
--   grant select on public.licenses to anon;
