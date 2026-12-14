-- Calendario de vencimientos de tarjetas + avisos (14-dic-2026).
alter table public.cards add column if not exists due_day int check (due_day between 1 and 31);
alter table public.cards add column if not exists minimum_payment numeric not null default 0;
alter table public.cards add column if not exists statement_day int check (statement_day between 1 and 31);

-- Un aviso por tarjeta por ciclo: PK (profile_id, card_id, due_date)
-- es el reclamo atómico antes de enviar. RLS sin políticas de cliente.
create table if not exists public.card_due_alerts (
  profile_id uuid not null,
  card_id uuid not null references public.cards(id) on delete cascade,
  due_date date not null,
  sent_at timestamptz not null default now(),
  primary key (profile_id, card_id, due_date)
);
alter table public.card_due_alerts enable row level security;
revoke all on public.card_due_alerts from anon, authenticated;
grant select, insert, update, delete on public.card_due_alerts to service_role;
