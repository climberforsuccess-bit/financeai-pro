-- Stripe billing (14-dic-2026, modo test primero): columnas en
-- user_plans para enlazar la suscripción y contar fundadores reales.
-- El backend tolera su ausencia hasta que se aplique esta migración.
alter table public.user_plans add column if not exists stripe_customer_id text;
alter table public.user_plans add column if not exists stripe_subscription_id text;
alter table public.user_plans add column if not exists is_founder boolean not null default false;
alter table public.user_plans add column if not exists billing_plan text;
create index if not exists user_plans_stripe_customer_idx on public.user_plans (stripe_customer_id);
create index if not exists user_plans_stripe_subscription_idx on public.user_plans (stripe_subscription_id);
