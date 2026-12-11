-- Етап 3 аудиту (11.12.2026): адмінка ліцензій пускає лише власника, що увійшов через Supabase Auth.
-- Раніше admin_* перевіряли пароль через admin_check(p_token). Лічильник невдалих спроб там не працював:
-- raise у функціях-обгортках відкочував запис про невдачу, тож пароль можна було перебирати.
-- Тепер перевірка — v4_is_owner() (роль owner у v4_user_roles для auth.uid()).
-- p_token лишається в сигнатурах, щоб не ламати виклики, але ігнорується.

create or replace function public.admin_licenses(p_token text)
 returns setof licenses language plpgsql security definer set search_path to 'public' as $function$
begin
  if not v4_is_owner() then raise exception 'Немає доступу'; end if;
  return query select * from licenses order by paid_until desc nulls last;
end; $function$;

create or replace function public.admin_leads(p_token text)
 returns setof leads language plpgsql security definer set search_path to 'public' as $function$
begin
  if not v4_is_owner() then raise exception 'Немає доступу'; end if;
  return query select * from leads order by created_at desc limit 200;
end; $function$;

create or replace function public.admin_toggle(p_token text, p_slug text, p_active boolean)
 returns json language plpgsql security definer set search_path to 'public' as $function$
begin
  if not v4_is_owner() then raise exception 'Немає доступу'; end if;
  update licenses set is_active = p_active where client_slug = lower(trim(p_slug));
  return json_build_object('ok', true);
end; $function$;

create or replace function public.admin_lead_status(p_token text, p_id uuid, p_status text, p_note text default null)
 returns json language plpgsql security definer set search_path to 'public' as $function$
begin
  if not v4_is_owner() then raise exception 'Немає доступу'; end if;
  update leads set status = p_status,
                   admin_note = coalesce(p_note, admin_note),
                   handled_at = now()
   where id = p_id;
  return json_build_object('ok', true);
end; $function$;

create or replace function public.admin_grant(p_token text, p_slug text, p_days integer default 14, p_lead_id uuid default null,
  p_trial boolean default true, p_plan text default null, p_price integer default null, p_business_name text default null)
 returns json language plpgsql security definer set search_path to 'public' as $function$
declare
  v_lead  leads%rowtype;
  v_until date;
  v_slug  text;
  v_name  text;
  v_exist licenses%rowtype;
begin
  if not v4_is_owner() then raise exception 'Немає доступу'; end if;

  v_slug := lower(trim(coalesce(p_slug,'')));
  if v_slug = '' then raise exception 'Порожній client_slug'; end if;

  if p_lead_id is not null then
    select * into v_lead from leads where id = p_lead_id;
  end if;

  -- for update: два одночасні продовження не перезапишуть одне одного
  select * into v_exist from licenses where client_slug = v_slug for update;

  v_name := coalesce(nullif(trim(coalesce(p_business_name,'')),''),
                     v_lead.shop_name, v_exist.business_name, v_slug);

  v_until := greatest(coalesce(v_exist.paid_until, current_date), current_date)
             + coalesce(p_days, 14);

  if v_exist.client_slug is null then
    insert into licenses (client_slug, business_name, paid_until, is_active,
                          city, phone, telegram, plan_id, price, is_trial, lead_id)
    values (v_slug, v_name, v_until, true,
            v_lead.city, v_lead.phone, v_lead.telegram,
            coalesce(p_plan, v_lead.plan_id), p_price, p_trial, p_lead_id);
  else
    update licenses set
      paid_until    = v_until,
      is_active     = true,
      business_name = v_name,
      city          = coalesce(city,     v_lead.city),
      phone         = coalesce(phone,    v_lead.phone),
      telegram      = coalesce(telegram, v_lead.telegram),
      plan_id       = coalesce(p_plan,   plan_id),
      price         = coalesce(p_price,  price),
      is_trial      = p_trial,
      lead_id       = coalesce(p_lead_id, lead_id)
    where client_slug = v_slug;
  end if;

  if p_price is not null and p_price > 0 then
    insert into saas_payments (client_slug, amount, months, method)
    values (v_slug, p_price, greatest(1, round(coalesce(p_days,14) / 30.0)::int), 'manual');
  end if;

  if p_lead_id is not null then
    update leads set status = 'done', handled_at = now() where id = p_lead_id;
  end if;

  return json_build_object('ok', true, 'client_slug', v_slug,
                           'business_name', v_name, 'paid_until', v_until);
end; $function$;

-- Анонім більше не може навіть викликати ці функції.
revoke execute on function public.admin_licenses(text) from public, anon;
revoke execute on function public.admin_leads(text) from public, anon;
revoke execute on function public.admin_toggle(text, text, boolean) from public, anon;
revoke execute on function public.admin_lead_status(text, uuid, text, text) from public, anon;
revoke execute on function public.admin_grant(text, text, integer, uuid, boolean, text, integer, text) from public, anon;
grant execute on function public.admin_licenses(text) to authenticated;
grant execute on function public.admin_leads(text) to authenticated;
grant execute on function public.admin_toggle(text, text, boolean) to authenticated;
grant execute on function public.admin_lead_status(text, uuid, text, text) to authenticated;
grant execute on function public.admin_grant(text, text, integer, uuid, boolean, text, integer, text) to authenticated;

-- Відкат: повернути в кожній функції рядок
--   if not admin_check(p_token) then raise exception 'Невірний пароль'; end if;
-- замість перевірки v4_is_owner() і знову видати execute для anon.
