-- Progreso por tarjeta (14-dic-2026): saldo inicial como punto de partida.
-- Al crear la tarjeta se guarda su saldo inicial; las existentes sin dato
-- lo fijan con su saldo actual la primera vez que se editan (sin inventar
-- historia). NULL = todavía sin punto de partida.
alter table public.cards add column if not exists initial_balance numeric;
