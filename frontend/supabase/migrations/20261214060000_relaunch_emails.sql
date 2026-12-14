-- Correo de relanzamiento a usuarios anteriores (14-dic-2026): un solo
-- envío por persona. La PK en profile_id es el reclamo atómico que se
-- inserta antes de enviar, igual que welcome_emails y retention_emails.
-- code_id guarda qué código Pro de 1 mes se le mandó a cada quien.
-- RLS sin políticas de cliente: solo el backend (service_role) la toca.

create table if not exists public.relaunch_emails (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  code_id uuid references public.promo_codes(id) on delete set null,
  sent_at timestamptz not null default now()
);

alter table public.relaunch_emails enable row level security;

revoke all on public.relaunch_emails from anon, authenticated;
grant select, insert, update, delete on public.relaunch_emails to service_role;
