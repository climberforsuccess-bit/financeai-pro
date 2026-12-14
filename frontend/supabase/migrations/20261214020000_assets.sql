-- Activos registrados por el usuario (cuentas, 401k, carro) para patrimonio
-- neto real: activos - deuda. RLS dueño-solo.
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  name text not null,
  amount numeric not null default 0,
  created_at timestamptz not null default now()
);

alter table public.assets enable row level security;

drop policy if exists "Users manage own assets" on public.assets;
create policy "Users manage own assets"
  on public.assets
  for all
  to authenticated
  using (auth.uid() = profile_id)
  with check (auth.uid() = profile_id);
