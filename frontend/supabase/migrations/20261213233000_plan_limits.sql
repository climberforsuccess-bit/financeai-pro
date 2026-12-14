-- Planes Gratis vs Pro + topes diarios de IA (acuerdo 13-dic-2026).
-- Gratis: 2 escaneos/día y 20/mes, 1 insight/día. Pro: 10/día sin tope mensual, 10 insights.
--
-- El plan NO vive en profiles: esa tabla la puede actualizar su dueño
-- desde el cliente, y cualquiera se pondría Pro gratis. Vive en
-- user_plans, que el cliente solo puede leer; escribirla es solo del
-- backend (service_role) o manual por Orledis hasta que exista Stripe.
-- Sin fila en user_plans = plan Gratis.

create table if not exists public.user_plans (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  plan_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_plans enable row level security;

drop policy if exists "Users can read own plan" on public.user_plans;
create policy "Users can read own plan"
  on public.user_plans
  for select
  to authenticated
  using (auth.uid() = profile_id);

revoke all on public.user_plans from anon, authenticated;
grant select on public.user_plans to authenticated;
grant select, insert, update, delete on public.user_plans to service_role;

-- Conteo diario persistente. Sin políticas para el cliente: solo el
-- backend (service_role) lo toca, vía consume_ai_usage.
create table if not exists public.ai_usage (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  usage_day date not null,
  kind text not null check (kind in ('scan', 'insights')),
  count integer not null default 0 check (count >= 0),
  primary key (profile_id, usage_day, kind)
);

alter table public.ai_usage enable row level security;

revoke all on public.ai_usage from anon, authenticated;
grant select, insert, update, delete on public.ai_usage to service_role;

-- Incremento atómico con doble tope: devuelve el conteo diario nuevo,
-- -1 si se alcanzó el tope diario, -2 si el mensual (mes calendario
-- America/New_York, p_month_start = día 1). Advisory lock por
-- usuario+tipo: dos llamadas simultáneas no se pasan de ningún tope.
create or replace function public.consume_ai_usage(
  p_profile_id uuid,
  p_kind text,
  p_limit integer,
  p_usage_day date,
  p_monthly_limit integer default null,
  p_month_start date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_month_count integer;
begin
  if p_limit <= 0 then
    return -1;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_profile_id::text || ':' || p_kind));

  if p_monthly_limit is not null and p_month_start is not null then
    select coalesce(sum(count), 0) into v_month_count
    from public.ai_usage
    where profile_id = p_profile_id
      and kind = p_kind
      and usage_day >= p_month_start
      and usage_day < (p_month_start + interval '1 month')::date;
    if v_month_count >= p_monthly_limit then
      return -2;
    end if;
  end if;

  insert into public.ai_usage (profile_id, usage_day, kind, count)
  values (p_profile_id, p_usage_day, p_kind, 1)
  on conflict (profile_id, usage_day, kind)
  do update set count = public.ai_usage.count + 1
    where public.ai_usage.count < p_limit
  returning count into v_count;

  return coalesce(v_count, -1);
end;
$$;

revoke all on function public.consume_ai_usage(uuid, text, integer, date, integer, date)
  from public, anon, authenticated;
grant execute on function public.consume_ai_usage(uuid, text, integer, date, integer, date)
  to service_role;
