-- ============================================================================
-- "Saldado antes del sistema": compras, gastos y cobros que se pagaron antes de
-- empezar a usar las cajas (ej. el stock importado desde Excel). Cuentan como
-- pagados, pero NO son movimientos de caja: esa plata ya está reflejada en el
-- saldo inicial de cada caja. Sin esto, importar el stock histórico dejaba cada
-- compra como "deuda a pagar".
-- ============================================================================
alter table public.fin_expenses add column settled_outside_at date;
alter table public.fin_dues add column settled_outside_at date;

create or replace function public.fin_recalc_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  paid numeric;
  last_date date;
  e record;
begin
  if p_id is null then return; end if;
  select amount, settled_outside_at into e from public.fin_expenses where id = p_id;
  select coalesce(sum(case when direction = 'out' then amount else -amount end), 0), max(cash_date)
    into paid, last_date
  from public.fin_movements where expense_id = p_id;
  if e.settled_outside_at is not null then
    paid := e.amount;
    last_date := e.settled_outside_at;
  end if;
  perform set_config('fin.recalc', '1', true);
  update public.fin_expenses
  set paid_amount = greatest(paid, 0),
      paid_at = case when paid >= e.amount and paid > 0 then last_date else null end
  where id = p_id;
  perform set_config('fin.recalc', '0', true);
end;
$$;

create or replace function public.fin_recalc_due(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  d record;
  paid numeric;
  last_date date;
begin
  if p_id is null then return; end if;
  select direction, amount, settled_outside_at into d from public.fin_dues where id = p_id;
  if d.direction is null then return; end if;
  select coalesce(sum(case when (direction = 'in') = (d.direction = 'receivable') then amount else -amount end), 0),
         max(cash_date)
    into paid, last_date
  from public.fin_movements where due_id = p_id;
  if d.settled_outside_at is not null then
    paid := d.amount;
    last_date := d.settled_outside_at;
  end if;
  perform set_config('fin.recalc', '1', true);
  update public.fin_dues
  set paid_amount = greatest(paid, 0),
      paid_at = case when paid >= d.amount and paid > 0 then last_date else null end
  where id = p_id;
  perform set_config('fin.recalc', '0', true);
end;
$$;

-- El guard respeta lo saldado fuera de caja.
create or replace function public.fin_paid_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('fin.recalc', true), '0') = '1' then
    return new;
  end if;
  if new.settled_outside_at is not null then
    new.paid_amount := new.amount;
    new.paid_at := new.settled_outside_at;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.paid_amount := 0;
    new.paid_at := null;
  else
    if old.settled_outside_at is not null then
      -- Se des-marcó: vuelve a lo que digan los movimientos (se recalcula después).
      new.paid_amount := 0;
      new.paid_at := null;
    else
      new.paid_amount := old.paid_amount;
      new.paid_at := case
        when old.paid_amount >= new.amount and old.paid_amount > 0 then coalesce(old.paid_at, current_date)
        else null
      end;
    end if;
  end if;
  return new;
end;
$$;

-- Al des-marcar, recalcular con los movimientos reales.
create or replace function public.fin_settled_outside_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.settled_outside_at is not null and new.settled_outside_at is null then
    if tg_table_name = 'fin_expenses' then
      perform public.fin_recalc_expense(new.id);
    else
      perform public.fin_recalc_due(new.id);
    end if;
  end if;
  return null;
end;
$$;
create trigger fin_expenses_settled_outside after update of settled_outside_at on public.fin_expenses
  for each row execute function public.fin_settled_outside_changed();
create trigger fin_dues_settled_outside after update of settled_outside_at on public.fin_dues
  for each row execute function public.fin_settled_outside_changed();
