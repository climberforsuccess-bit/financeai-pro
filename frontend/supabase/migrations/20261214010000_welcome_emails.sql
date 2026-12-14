-- Marca de correo de bienvenida enviado (una sola vez por usuario).
-- RLS activado sin políticas de cliente: solo el service role del backend
-- puede leer/escribir, así nadie puede marcarse ni desmarcarse desde el cliente.
create table if not exists public.welcome_emails (
  profile_id uuid primary key,
  sent_at timestamptz not null default now()
);

alter table public.welcome_emails enable row level security;
