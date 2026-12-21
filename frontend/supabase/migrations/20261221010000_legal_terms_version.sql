-- Versión de términos aceptada (21-dic-2026): junto a legal_accepted_at,
-- guarda qué versión del texto legal aceptó cada usuario (fecha de última
-- actualización, hoy 2026-12-16). El frontend tolera que esta columna aún
-- no exista: la versión también queda en los metadatos de Auth.
alter table public.profiles add column if not exists legal_terms_version text;
