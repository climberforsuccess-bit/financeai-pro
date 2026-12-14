-- Zona horaria por cliente (14-dic-2026): el cliente la escoge según
-- su ciudad en Configuración. Sin valor, la app usa America/New_York.
alter table public.profiles add column if not exists timezone text;
