create table if not exists public.weekly_emails (
  profile_id uuid not null,
  week_key text not null,
  sent_at timestamptz not null default now(),
  primary key (profile_id, week_key)
);
alter table public.weekly_emails enable row level security;
