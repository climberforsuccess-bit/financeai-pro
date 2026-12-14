-- Aceptación legal guardada (14-dic-2026): quien entra con Google no pasa
-- por la casilla del registro con correo; la app se la pide una vez y la
-- guarda aquí, además de en los metadatos de Auth. El frontend tolera que
-- esta columna aún no exista.
alter table public.profiles add column if not exists legal_accepted_at timestamptz;
