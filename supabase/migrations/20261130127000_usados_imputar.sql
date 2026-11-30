-- ============================================================================
-- Imputar un egreso: una salida de caja cargada como "Gasto / proveedor" sin
-- gasto asociado (el cajero pagó algo y no sabía a qué cargarlo) se vincula
-- DESPUÉS a un gasto. Es la única excepción a "el destino no se edita", y vale
-- una sola vez: de NULL a un gasto en la misma moneda.
-- ============================================================================
create or replace function public.fin_movements_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a record;
  e record;
  imputing boolean := old.expense_id is null and new.expense_id is not null
                      and old.due_id is null and old.direction = 'out' and old.category = 'expense'
                      and old.reverses_id is null;
begin
  if imputing then
    select * into e from public.fin_expenses where id = new.expense_id;
    if e.currency <> new.currency then
      raise exception 'El gasto tiene que estar en la moneda del egreso (%)', new.currency using errcode = '23514';
    end if;
    new.unit_id := coalesce(new.unit_id, e.unit_id);
    new.supplier_id := coalesce(new.supplier_id, e.supplier_id);
    if exists (select 1 from public.fin_movements where reverses_id = old.id) then
      raise exception 'El egreso está revertido: no se imputa' using errcode = '23514';
    end if;
  end if;
  if (new.account_id, new.direction, new.amount, new.currency, new.method,
      case when imputing then null else new.expense_id end,
      new.due_id, new.loan_id, new.reverses_id, new.transfer_group, new.trade_in_unit_id, new.company_id)
     is distinct from
     (old.account_id, old.direction, old.amount, old.currency, old.method, old.expense_id,
      old.due_id, old.loan_id, old.reverses_id, old.transfer_group, old.trade_in_unit_id, old.company_id) then
    raise exception 'El importe, la caja y el destino de un movimiento no se editan: revertilo y cargalo de nuevo'
      using errcode = '23514';
  end if;
  if old.reconciled_at is not null and new.reconciled_at is not null
     and (new.op_date, new.cash_date, new.category, new.concept, new.counterparty, new.unit_id, new.supplier_id, new.expense_id)
         is distinct from
         (old.op_date, old.cash_date, old.category, old.concept, old.counterparty, old.unit_id, old.supplier_id, old.expense_id) then
    raise exception 'El movimiento está conciliado: desconcilialo para editarlo' using errcode = '23514';
  end if;
  if (old.reconciled_at is null) <> (new.reconciled_at is null) and public.current_role() <> 'admin'
     and auth.role() <> 'service_role' then
    raise exception 'Sólo un administrador concilia movimientos' using errcode = '42501';
  end if;
  if new.cash_date is distinct from old.cash_date and new.account_id is not null then
    select * into a from public.fin_accounts where id = new.account_id;
    if a.locked_until is not null and (new.cash_date <= a.locked_until or old.cash_date <= a.locked_until) then
      raise exception 'La caja "%" está cerrada hasta el %', a.name, to_char(a.locked_until, 'DD/MM/YYYY')
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
