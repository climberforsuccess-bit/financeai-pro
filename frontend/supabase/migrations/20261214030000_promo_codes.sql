-- Códigos promocionales de Pro (14-dic-2026): retención y recompensa
-- antes de Stripe. Los códigos los genera el servidor al azar
-- (XXXX-XXXX-XXXX, sin caracteres ambiguos): nunca texto predecible.
-- RLS activado sin políticas de cliente en ambas tablas: solo el
-- backend (service_role) las toca, así nadie puede listar códigos
-- ni marcarse redenciones desde el cliente.

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  months integer not null check (months in (1, 3, 6)),
  max_uses integer not null check (max_uses > 0),
  uses integer not null default 0 check (uses >= 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.promo_codes enable row level security;

revoke all on public.promo_codes from anon, authenticated;
grant select, insert, update, delete on public.promo_codes to service_role;

create table if not exists public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.promo_codes(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  unique (code_id, profile_id)
);

alter table public.promo_redemptions enable row level security;

revoke all on public.promo_redemptions from anon, authenticated;
grant select, insert, update, delete on public.promo_redemptions to service_role;
