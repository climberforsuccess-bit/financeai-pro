-- Lista de bajas de correo: quien responde «salir» se registra aquí
-- (desde Admin) y ningún correo de retención/lead/relanzamiento/semanal
-- le vuelve a escribir. Solo service role: RLS sin políticas.
create table if not exists public.email_opt_outs (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table public.email_opt_outs enable row level security;
