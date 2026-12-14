-- Caché de respuestas de IA (14-dic-2026): misma pregunta + mismos datos
-- = misma respuesta guardada, sin llamar de nuevo al modelo y sin
-- consumir la cuota diaria del usuario. La clave es la huella SHA-256
-- de los hechos del Context Builder (+ pregunta normalizada en chat);
-- si cualquier dato cambia, la huella cambia y se genera respuesta nueva.
-- Solo se guarda lo que ya pasó el candado Validation. Vence a las 24 h.
--
-- Sin políticas para el cliente: solo el backend (service_role) lo toca,
-- igual que ai_usage. El cliente nunca lee ni escribe esta tabla.

create table if not exists public.ai_response_cache (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  cache_key text not null,
  kind text not null check (kind in ('insights', 'chat')),
  response jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (profile_id, cache_key)
);

alter table public.ai_response_cache enable row level security;

revoke all on public.ai_response_cache from anon, authenticated;
grant select, insert, update, delete on public.ai_response_cache to service_role;

create index if not exists ai_response_cache_expires_idx
  on public.ai_response_cache (expires_at);
