-- Correos de retención día 3 / día 7 (14-dic-2026).
-- RLS sin políticas de cliente: solo service role.
create table if not exists public.retention_emails (
  profile_id uuid not null,
  kind text not null check (kind in ('day3', 'day7')),
  sent_at timestamptz not null default now(),
  primary key (profile_id, kind)
);
alter table public.retention_emails enable row level security;
revoke all on public.retention_emails from anon, authenticated;
grant select, insert, update, delete on public.retention_emails to service_role;
