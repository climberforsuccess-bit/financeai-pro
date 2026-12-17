-- Lead magnet «Tu orden de pago por avalancha en 10 minutos» (16-dic-2026).
-- Captura opcional en la landing; el registro de la app sigue libre.
-- RLS activado sin políticas de cliente: solo service-role (backend).
create table if not exists public.lead_magnets (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  lang text not null default 'es' check (lang in ('es', 'en')),
  source text not null default 'landing',
  day0_sent_at timestamptz,
  day2_sent_at timestamptz,
  day4_sent_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.lead_magnets enable row level security;
