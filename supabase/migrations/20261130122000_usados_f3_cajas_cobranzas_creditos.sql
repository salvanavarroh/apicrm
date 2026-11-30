-- ============================================================================
-- Usados · Fases 3, 4 y 5: cajas y libro de movimientos, cuentas por cobrar y
-- por pagar (cobranzas, pagos parciales, liquidación al consignante) y
-- créditos.
--
-- EL PRINCIPIO: la plata se mueve UNA vez y en UN lugar. Todo cobro o pago es
-- un movimiento de una caja (`fin_movements`). Lo "pagado" de un gasto, de una
-- cuota o de la compra de una unidad NO se escribe a mano: se calcula de sus
-- movimientos (trigger `fin_recalc_*`). Así un gasto pagado aparece una sola
-- vez en la caja, en el cashflow y en el saldo del proveedor.
--
-- QUÉ ES CADA COSA
--   fin_accounts   Cajas y cuentas (efectivo, banco). Saldo por moneda.
--   fin_movements  Entradas y salidas. Inmutables en lo que importa (importe,
--                  moneda, caja): una corrección es una REVERSA. Las
--                  transferencias entre cajas son dos movimientos con el mismo
--                  `transfer_group` y no cambian el saldo consolidado.
--   fin_dues       Lo que nos deben (cobrar) y lo que debemos (pagar) que no es
--                  un gasto: cuotas de una venta, seña, gestoría, compra de la
--                  unidad, liquidación al consignante, cuotas de créditos.
--   fin_expenses   (ya existía) Gastos. Siguen siendo su propia deuda.
--   fin_loans      Créditos recibidos y otorgados; sus cuotas son fin_dues.
--   fin_rates      Cotización del dólar por fecha, para vistas equivalentes.
--
-- MONEDAS. Nunca se suman. Un movimiento que paga un gasto o una cuota tiene
-- que estar en la moneda de esa deuda. El cambio de moneda es una operación
-- propia (categoría `exchange`: sale en una moneda, entra en la otra).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) Datos de la venta y de la compra en la unidad.
-- ----------------------------------------------------------------------------
alter table public.stock_units
  -- A quién se le compró (contraparte de la deuda de compra).
  add column purchased_from text,
  -- Venta
  add column buyer_name text,
  add column buyer_doc text,
  add column buyer_phone text,
  add column seller_id uuid references public.profiles(id) on delete set null,
  add column payment_method text
    check (payment_method is null or payment_method in ('contado', 'financiado', 'mixto')),
  add column sale_notes text,
  -- Consignación: quién cobra la venta. agency = la agencia cobra todo y le
  -- liquida al dueño; owner = el comprador le paga al dueño y el dueño le paga
  -- la comisión a la agencia.
  add column sale_collected_by text not null default 'agency'
    check (sale_collected_by in ('agency', 'owner')),
  -- Si se pactó otro monto a liquidar al dueño que el calculado.
  add column consignor_payout_override numeric(14, 2)
    check (consignor_payout_override is null or consignor_payout_override >= 0);

create index stock_units_seller_idx on public.stock_units (seller_id);

-- ----------------------------------------------------------------------------
-- 1) Cajas y cuentas.
-- ----------------------------------------------------------------------------
create table public.fin_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  -- NULL = de toda la concesionaria.
  branch_id uuid references public.branches(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'cash' check (kind in ('cash', 'bank', 'other')),
  responsible_id uuid references public.profiles(id) on delete set null,
  -- admins = sólo administradores (y el responsable); branch = también los
  -- gerentes de la sucursal de la caja.
  visibility text not null default 'branch' check (visibility in ('admins', 'branch')),
  opening_date date not null default current_date,
  opening_ars numeric(14, 2) not null default 0,
  opening_usd numeric(14, 2) not null default 0,
  -- Cierre: no se cargan ni se modifican movimientos con fecha <= locked_until.
  locked_until date,
  active boolean not null default true,
  sort int not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index fin_accounts_name_uq on public.fin_accounts (company_id, lower(trim(name)));
create trigger fin_accounts_set_updated_at
  before update on public.fin_accounts
  for each row execute function public.set_updated_at();

create or replace function public.fin_account_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select a.id
  from public.fin_accounts a
  where a.company_id = public.current_company_id()
    and (
      public.current_role() = 'admin'
      or a.responsible_id = auth.uid()
      or (
        public.current_role() = 'manager'
        and a.visibility = 'branch'
        and a.branch_id in (select public.fin_branch_ids())
      )
    );
$$;

-- ----------------------------------------------------------------------------
-- 2) Créditos (recibidos por la agencia u otorgados a compradores).
-- ----------------------------------------------------------------------------
create table public.fin_loans (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  direction text not null check (direction in ('received', 'granted')),
  counterparty text not null check (length(trim(counterparty)) > 0),
  lead_id uuid references public.leads(id) on delete set null,
  -- Crédito otorgado para la venta de una unidad: sus cuotas son el cobro
  -- financiado de esa venta (no hay salida de caja: el auto es el desembolso).
  unit_id uuid references public.stock_units(id) on delete restrict,
  currency char(3) not null default 'ARS' check (currency in ('ARS', 'USD')),
  principal numeric(14, 2) not null check (principal > 0),
  -- Tasa nominal anual en % (informativa; las cuotas se cargan o se generan).
  annual_rate numeric(8, 4) check (annual_rate is null or annual_rate >= 0),
  installments_count int check (installments_count is null or installments_count between 1 and 360),
  start_date date not null default current_date,
  status text not null default 'active' check (status in ('active', 'paid', 'cancelled')),
  notes text,
  edit_reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fin_loans_company_idx on public.fin_loans (company_id, status);
create index fin_loans_unit_idx on public.fin_loans (unit_id);
create trigger fin_loans_set_updated_at
  before update on public.fin_loans
  for each row execute function public.set_updated_at();
create trigger fin_loans_sync_branch_trg
  before insert or update of unit_id on public.fin_loans
  for each row execute function public.fin_sync_unit_branch();

-- ----------------------------------------------------------------------------
-- 3) Cuentas por cobrar y por pagar (no gastos).
-- ----------------------------------------------------------------------------
create table public.fin_dues (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  direction text not null check (direction in ('receivable', 'payable')),
  -- deposit    seña de una unidad (cobrar)
  -- sale       cobro de la venta: contado o cuotas (cobrar)
  -- paperwork  gestoría cobrada al comprador (cobrar; automática)
  -- commission comisión que paga el dueño cuando él cobra la venta (cobrar; automática)
  -- purchase   compra de la unidad (pagar; automática)
  -- consignor  liquidación al dueño de una consignación (pagar; automática)
  -- loan       cuota de un crédito (cobrar si es otorgado, pagar si es recibido)
  -- other      otra deuda
  source text not null
    check (source in ('deposit', 'sale', 'paperwork', 'commission', 'purchase', 'consignor', 'loan', 'other')),
  unit_id uuid references public.stock_units(id) on delete cascade,
  loan_id uuid references public.fin_loans(id) on delete cascade,
  counterparty text,
  description text,
  currency char(3) not null default 'ARS' check (currency in ('ARS', 'USD')),
  amount numeric(14, 2) not null check (amount > 0),
  due_date date,
  -- Venta a crédito (vs. contado), para separar los saldos pendientes.
  financed boolean not null default false,
  installment_no int,
  -- Créditos: cuánto de la cuota es capital y cuánto interés.
  capital numeric(14, 2),
  interest numeric(14, 2),
  -- Calculados de los movimientos. No se escriben a mano.
  paid_amount numeric(14, 2) not null default 0,
  paid_at date,
  -- Anulada (ej. venta que se cayó): no cuenta como pendiente.
  cancelled_at timestamptz,
  edit_reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_dues_loan_source check ((source = 'loan') = (loan_id is not null))
);
create index fin_dues_company_idx on public.fin_dues (company_id, direction, due_date);
create index fin_dues_unit_idx on public.fin_dues (unit_id);
create index fin_dues_loan_idx on public.fin_dues (loan_id, installment_no);
create index fin_dues_open_idx on public.fin_dues (company_id, direction)
  where cancelled_at is null and paid_at is null;
-- Las deudas automáticas son una por unidad y fuente.
create unique index fin_dues_auto_uq on public.fin_dues (unit_id, source)
  where source in ('purchase', 'consignor', 'paperwork', 'commission') and cancelled_at is null;

create trigger fin_dues_set_updated_at
  before update on public.fin_dues
  for each row execute function public.set_updated_at();

create or replace function public.fin_dues_sync_branch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.unit_id is not null then
    select u.branch_id, u.company_id into new.branch_id, new.company_id
    from public.stock_units u where u.id = new.unit_id;
  elsif new.loan_id is not null then
    select l.branch_id, l.company_id into new.branch_id, new.company_id
    from public.fin_loans l where l.id = new.loan_id;
  end if;
  return new;
end;
$$;
create trigger fin_dues_sync_branch_trg
  before insert or update of unit_id, loan_id on public.fin_dues
  for each row execute function public.fin_dues_sync_branch();

-- ----------------------------------------------------------------------------
-- 4) Gastos: lo pagado pasa a salir de los movimientos.
-- ----------------------------------------------------------------------------
alter table public.fin_expenses
  add column paid_amount numeric(14, 2) not null default 0,
  -- Periodicidad de los fijos (informativa; "Copiar fijos" usa los mensuales).
  add column frequency text check (frequency is null or frequency in ('once', 'monthly', 'bimonthly', 'quarterly', 'yearly'));

-- Categorías de gastos de unidad: se suman aceite/service, multas, reparación
-- general y traslado. (El check vive en la app: en la base la categoría es libre
-- porque los gastos generales usan texto libre.)

-- ----------------------------------------------------------------------------
-- 5) Movimientos de caja.
-- ----------------------------------------------------------------------------
create table public.fin_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  -- NULL sólo en una permuta: un usado tomado en parte de pago cancela deuda
  -- pero no es plata que entra a una caja.
  account_id uuid references public.fin_accounts(id) on delete restrict,
  direction text not null check (direction in ('in', 'out')),
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null check (currency in ('ARS', 'USD')),
  -- Fecha de la operación (venta, factura) y fecha en que la plata se movió.
  op_date date not null default current_date,
  cash_date date not null default current_date,
  category text not null check (category in (
    'sale', 'deposit', 'installment', 'paperwork', 'commission',
    'purchase', 'expense', 'consignor', 'loan',
    'capital', 'withdrawal', 'transfer', 'exchange', 'adjustment', 'other'
  )),
  concept text,
  method text not null default 'cash'
    check (method in ('cash', 'transfer', 'check', 'card', 'trade_in', 'other')),
  counterparty text,
  unit_id uuid references public.stock_units(id) on delete restrict,
  expense_id uuid references public.fin_expenses(id) on delete restrict,
  due_id uuid references public.fin_dues(id) on delete restrict,
  loan_id uuid references public.fin_loans(id) on delete restrict,
  supplier_id uuid references public.fin_suppliers(id) on delete set null,
  -- Permuta: la unidad que entró en parte de pago.
  trade_in_unit_id uuid references public.stock_units(id) on delete restrict,
  -- Transferencia o cambio de moneda: las dos patas comparten el grupo.
  transfer_group uuid,
  -- Reversa: apunta al movimiento que anula. Un movimiento se revierte una vez.
  reverses_id uuid unique references public.fin_movements(id) on delete restrict,
  -- Cotización (pesos por dólar) del día, si se cargó: para vistas equivalentes.
  usd_rate numeric(14, 4) check (usd_rate is null or usd_rate > 0),
  reconciled_at timestamptz,
  reconciled_by uuid references public.profiles(id) on delete set null,
  notes text,
  edit_reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fin_movements_trade_in check (
    (method = 'trade_in') = (account_id is null)
    and (method <> 'trade_in' or (direction = 'in' and due_id is not null))
  ),
  constraint fin_movements_one_target check (
    num_nonnulls(expense_id, due_id) <= 1
  )
);
create index fin_movements_account_idx on public.fin_movements (account_id, cash_date);
create index fin_movements_company_idx on public.fin_movements (company_id, cash_date);
create index fin_movements_expense_idx on public.fin_movements (expense_id);
create index fin_movements_due_idx on public.fin_movements (due_id);
create index fin_movements_unit_idx on public.fin_movements (unit_id);
create index fin_movements_loan_idx on public.fin_movements (loan_id);
create index fin_movements_transfer_idx on public.fin_movements (transfer_group);
create trigger fin_movements_set_updated_at
  before update on public.fin_movements
  for each row execute function public.set_updated_at();

-- Validación y completado al insertar.
create or replace function public.fin_movements_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a record;
  e record;
  d record;
  orig record;
begin
  if new.account_id is not null then
    select * into a from public.fin_accounts where id = new.account_id;
    if a.company_id is distinct from new.company_id then
      raise exception 'Caja inválida' using errcode = '23514';
    end if;
    if not a.active then
      raise exception 'La caja "%" está desactivada', a.name using errcode = '23514';
    end if;
    if a.locked_until is not null and new.cash_date <= a.locked_until then
      raise exception 'La caja "%" está cerrada hasta el %: usá una fecha posterior', a.name, to_char(a.locked_until, 'DD/MM/YYYY')
        using errcode = '23514';
    end if;
    new.branch_id := coalesce(new.branch_id, a.branch_id);
  end if;

  if new.expense_id is not null then
    select * into e from public.fin_expenses where id = new.expense_id;
    if e.currency <> new.currency then
      raise exception 'El pago tiene que estar en la moneda del gasto (%)', e.currency using errcode = '23514';
    end if;
    new.unit_id := coalesce(new.unit_id, e.unit_id);
    new.supplier_id := coalesce(new.supplier_id, e.supplier_id);
    new.branch_id := coalesce(new.branch_id, e.branch_id);
  end if;

  if new.due_id is not null then
    select * into d from public.fin_dues where id = new.due_id;
    if d.currency <> new.currency then
      raise exception 'El movimiento tiene que estar en la moneda de la deuda (%)', d.currency using errcode = '23514';
    end if;
    if d.cancelled_at is not null and new.reverses_id is null then
      raise exception 'Esa deuda está anulada' using errcode = '23514';
    end if;
    new.unit_id := coalesce(new.unit_id, d.unit_id);
    new.loan_id := coalesce(new.loan_id, d.loan_id);
    new.branch_id := coalesce(new.branch_id, d.branch_id);
  end if;

  if new.unit_id is not null and new.branch_id is null then
    select branch_id into new.branch_id from public.stock_units where id = new.unit_id;
  end if;

  if new.reverses_id is not null then
    select * into orig from public.fin_movements where id = new.reverses_id;
    if orig.reverses_id is not null then
      raise exception 'No se puede revertir una reversa' using errcode = '23514';
    end if;
    if new.amount <> orig.amount or new.currency <> orig.currency or new.direction = orig.direction
       or new.account_id is distinct from orig.account_id then
      raise exception 'La reversa tiene que ser el movimiento opuesto exacto' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;
create trigger fin_movements_before_insert_trg
  before insert on public.fin_movements
  for each row execute function public.fin_movements_before_insert();

-- Lo que cambia la plata no se edita: se revierte.
create or replace function public.fin_movements_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a record;
begin
  if (new.account_id, new.direction, new.amount, new.currency, new.method, new.expense_id,
      new.due_id, new.loan_id, new.reverses_id, new.transfer_group, new.trade_in_unit_id, new.company_id)
     is distinct from
     (old.account_id, old.direction, old.amount, old.currency, old.method, old.expense_id,
      old.due_id, old.loan_id, old.reverses_id, old.transfer_group, old.trade_in_unit_id, old.company_id) then
    raise exception 'El importe, la caja y el destino de un movimiento no se editan: revertilo y cargalo de nuevo'
      using errcode = '23514';
  end if;
  -- Conciliado: sólo se puede des-conciliar (Admin) o tocar las notas.
  if old.reconciled_at is not null and new.reconciled_at is not null
     and (new.op_date, new.cash_date, new.category, new.concept, new.counterparty, new.unit_id, new.supplier_id)
         is distinct from
         (old.op_date, old.cash_date, old.category, old.concept, old.counterparty, old.unit_id, old.supplier_id) then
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
create trigger fin_movements_guard_update_trg
  before update on public.fin_movements
  for each row execute function public.fin_movements_guard_update();

-- ----------------------------------------------------------------------------
-- 6) Recalcular lo pagado/cobrado de una deuda o un gasto.
--    Para lo que se PAGA (gasto, deuda a pagar): salidas − entradas (reversas).
--    Para lo que se COBRA: entradas − salidas.
-- ----------------------------------------------------------------------------
create or replace function public.fin_recalc_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  paid numeric;
  last_date date;
  amt numeric;
begin
  if p_id is null then return; end if;
  select coalesce(sum(case when direction = 'out' then amount else -amount end), 0),
         max(cash_date)
    into paid, last_date
  from public.fin_movements where expense_id = p_id;
  select amount into amt from public.fin_expenses where id = p_id;
  perform set_config('fin.recalc', '1', true);
  update public.fin_expenses
  set paid_amount = greatest(paid, 0),
      paid_at = case when paid >= amt and paid > 0 then last_date else null end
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
  dir text;
  amt numeric;
  paid numeric;
  last_date date;
begin
  if p_id is null then return; end if;
  select direction, amount into dir, amt from public.fin_dues where id = p_id;
  if dir is null then return; end if;
  select coalesce(sum(
           case when (direction = 'in') = (dir = 'receivable') then amount else -amount end
         ), 0),
         max(cash_date)
    into paid, last_date
  from public.fin_movements where due_id = p_id;
  perform set_config('fin.recalc', '1', true);
  update public.fin_dues
  set paid_amount = greatest(paid, 0),
      paid_at = case when paid >= amt and paid > 0 then last_date else null end
  where id = p_id;
  perform set_config('fin.recalc', '0', true);
end;
$$;

create or replace function public.fin_movements_after_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.fin_recalc_expense(new.expense_id);
    perform public.fin_recalc_due(new.due_id);
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    if tg_op = 'DELETE' or old.expense_id is distinct from new.expense_id then
      perform public.fin_recalc_expense(old.expense_id);
    end if;
    if tg_op = 'DELETE' or old.due_id is distinct from new.due_id then
      perform public.fin_recalc_due(old.due_id);
    end if;
  end if;
  return null;
end;
$$;
create trigger fin_movements_after_change_trg
  after insert or update or delete on public.fin_movements
  for each row execute function public.fin_movements_after_change();

-- Lo pagado no se escribe a mano (sólo el recálculo). Si cambia el importe del
-- gasto o de la deuda, se recalcula si quedó saldada.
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
  if tg_op = 'INSERT' then
    new.paid_amount := 0;
    new.paid_at := null;
  else
    new.paid_amount := old.paid_amount;
    new.paid_at := case
      when old.paid_amount >= new.amount and old.paid_amount > 0 then coalesce(old.paid_at, current_date)
      else null
    end;
  end if;
  return new;
end;
$$;
create trigger fin_expenses_paid_guard_trg
  before insert or update on public.fin_expenses
  for each row execute function public.fin_paid_guard();
create trigger fin_dues_paid_guard_trg
  before insert or update on public.fin_dues
  for each row execute function public.fin_paid_guard();

-- ----------------------------------------------------------------------------
-- 7) Deudas automáticas de una unidad. Se mantienen solas a partir de la ficha:
--    · Compra (origen "compra" con valor de compra) → a pagar a quien se le
--      compró. Una toma en parte de pago NO genera deuda: se cancela con la
--      permuta en la venta del otro auto.
--    · Gestoría cobrada al comprador → a cobrar.
--    · Consignación vendida, cobra la agencia → a pagar al dueño:
--        venta − comisión − gastos a cargo del dueño (o el monto pactado).
--    · Consignación vendida, cobra el dueño → a cobrarle al dueño:
--        comisión + gastos a cargo del dueño.
--    Si la venta se deshace, las deudas sin pagos se anulan; con pagos, hay que
--    revertirlos antes.
-- ----------------------------------------------------------------------------
create or replace function public.fin_upsert_auto_due(
  p_unit public.stock_units,
  p_source text,
  p_direction text,
  p_amount numeric,
  p_currency char(3),
  p_due_date date,
  p_counterparty text,
  p_description text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cur public.fin_dues;
begin
  select * into cur from public.fin_dues
  where unit_id = p_unit.id and source = p_source and cancelled_at is null
  limit 1;

  if p_amount is null or p_amount <= 0 then
    if cur.id is not null then
      if cur.paid_amount > 0 then
        raise exception 'Hay % registrados para "%": revertilos antes de cambiar la unidad',
          case when p_direction = 'payable' then 'pagos' else 'cobros' end, cur.description
          using errcode = '23514';
      end if;
      update public.fin_dues set cancelled_at = now() where id = cur.id;
    end if;
    return;
  end if;

  if cur.id is null then
    insert into public.fin_dues (company_id, branch_id, direction, source, unit_id, counterparty,
                                 description, currency, amount, due_date, created_by)
    values (p_unit.company_id, p_unit.branch_id, p_direction, p_source, p_unit.id, p_counterparty,
            p_description, p_currency, p_amount, p_due_date, coalesce(auth.uid(), p_unit.created_by));
  else
    if cur.currency <> p_currency and cur.paid_amount > 0 then
      raise exception 'Hay movimientos en % para "%": revertilos antes de cambiar la moneda',
        cur.currency, cur.description using errcode = '23514';
    end if;
    update public.fin_dues
    set amount = p_amount,
        currency = p_currency,
        due_date = coalesce(cur.due_date, p_due_date),
        counterparty = coalesce(p_counterparty, cur.counterparty),
        description = p_description
    where id = cur.id
      and (amount, currency, counterparty, description) is distinct from
          (p_amount, p_currency, coalesce(p_counterparty, cur.counterparty), p_description);
  end if;
end;
$$;

create or replace function public.fin_sync_unit_dues(p_unit_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.stock_units;
  sold boolean;
  commission numeric;
  owner_costs numeric := 0;
  missing boolean := false;
  r record;
  v numeric;
  payout numeric;
begin
  select * into u from public.stock_units where id = p_unit_id;
  if u.id is null then return; end if;
  sold := u.status in ('sold', 'delivered');

  -- Compra
  perform public.fin_upsert_auto_due(
    u, 'purchase', 'payable',
    case when u.origin = 'purchase' then u.purchase_price else null end,
    u.currency, u.entry_date, u.purchased_from,
    'Compra ' || u.brand || ' ' || u.model || coalesce(' ' || u.plate, '')
  );

  -- Gestoría cobrada
  perform public.fin_upsert_auto_due(
    u, 'paperwork', 'receivable',
    case when sold then u.paperwork_income else null end,
    u.paperwork_currency, u.sold_at, u.buyer_name,
    'Gestoría ' || u.brand || ' ' || u.model || coalesce(' ' || u.plate, '')
  );

  -- Consignación
  if u.origin = 'consignment' and sold then
    commission := case
      when u.commission_type = 'fixed' then coalesce(u.commission_value, 0)
      when u.commission_type = 'percent' then coalesce(u.sale_price, 0) * coalesce(u.commission_value, 0) / 100
      else 0
    end;
    for r in
      select amount, currency, usd_rate from public.fin_expenses
      where unit_id = u.id and charged_to_owner
    loop
      if r.currency = u.currency then
        v := r.amount;
      elsif r.usd_rate is not null then
        v := case when r.currency = 'USD' then r.amount * r.usd_rate else r.amount / r.usd_rate end;
      else
        v := null;
        missing := true;
      end if;
      owner_costs := owner_costs + coalesce(v, 0);
    end loop;

    if u.sale_collected_by = 'agency' then
      payout := coalesce(u.consignor_payout_override, u.sale_price - commission - owner_costs);
      perform public.fin_upsert_auto_due(u, 'commission', 'receivable', null, u.currency, null, null, null);
      perform public.fin_upsert_auto_due(
        u, 'consignor', 'payable', round(greatest(payout, 0), 2), u.currency, u.sold_at, u.consignor_name,
        'Liquidación al dueño ' || u.brand || ' ' || u.model || coalesce(' ' || u.plate, '')
      );
    else
      perform public.fin_upsert_auto_due(u, 'consignor', 'payable', null, u.currency, null, null, null);
      perform public.fin_upsert_auto_due(
        u, 'commission', 'receivable', round(commission + owner_costs, 2), u.currency, u.sold_at, u.consignor_name,
        'Comisión ' || u.brand || ' ' || u.model || coalesce(' ' || u.plate, '')
      );
    end if;
  else
    perform public.fin_upsert_auto_due(u, 'consignor', 'payable', null, u.currency, null, null, null);
    perform public.fin_upsert_auto_due(u, 'commission', 'receivable', null, u.currency, null, null, null);
  end if;

  -- Venta deshecha: anular cobros de venta sin cobrar (las señas cobradas
  -- quedan: se devuelven con un movimiento, no se borran).
  if not sold then
    update public.fin_dues
    set cancelled_at = now()
    where unit_id = u.id and source = 'sale' and cancelled_at is null and paid_amount = 0;
  end if;
end;
$$;

create or replace function public.stock_units_sync_dues_trg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.fin_sync_unit_dues(new.id);
  return null;
end;
$$;
create trigger stock_units_sync_dues
  after insert or update of origin, status, purchase_price, currency, entry_date, purchased_from,
    sale_price, sold_at, paperwork_income, paperwork_currency, commission_type, commission_value,
    sale_collected_by, consignor_payout_override, consignor_name, buyer_name, brand, model, plate
  on public.stock_units
  for each row execute function public.stock_units_sync_dues_trg();

create or replace function public.fin_expenses_sync_dues_trg()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op <> 'INSERT' and old.unit_id is not null and old.charged_to_owner then
    perform public.fin_sync_unit_dues(old.unit_id);
  end if;
  if tg_op <> 'DELETE' and new.unit_id is not null and new.charged_to_owner then
    perform public.fin_sync_unit_dues(new.unit_id);
  end if;
  return null;
end;
$$;
create trigger fin_expenses_sync_dues
  after insert or update of charged_to_owner, amount, currency, usd_rate, unit_id or delete
  on public.fin_expenses
  for each row execute function public.fin_expenses_sync_dues_trg();

-- Una unidad con plata movida no se borra: se da de baja.
create or replace function public.stock_units_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.fin_movements m
             where m.unit_id = old.id or m.trade_in_unit_id = old.id
                or m.due_id in (select d.id from public.fin_dues d where d.unit_id = old.id)
                or m.expense_id in (select e.id from public.fin_expenses e where e.unit_id = old.id)) then
    raise exception 'La unidad tiene movimientos de caja: no se puede borrar. Dala de baja.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;
create trigger stock_units_guard_delete_trg
  before delete on public.stock_units
  for each row execute function public.stock_units_guard_delete();

-- ----------------------------------------------------------------------------
-- 8) Cotizaciones registradas.
-- ----------------------------------------------------------------------------
create table public.fin_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  rate_date date not null,
  usd_rate numeric(14, 4) not null check (usd_rate > 0),
  source text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, rate_date)
);

-- ----------------------------------------------------------------------------
-- 9) RLS
-- ----------------------------------------------------------------------------
alter table public.fin_accounts enable row level security;
alter table public.fin_movements enable row level security;
alter table public.fin_dues enable row level security;
alter table public.fin_loans enable row level security;
alter table public.fin_rates enable row level security;

create policy "fin_accounts_select"
  on public.fin_accounts for select to authenticated
  using (id in (select public.fin_account_ids()));
create policy "fin_accounts_admin"
  on public.fin_accounts for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) = 'admin'
  )
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) = 'admin'
  );

-- Movimientos: los de las cajas que veo; las permutas (sin caja), por sucursal.
-- No hay policy de DELETE: un movimiento no se borra, se revierte.
create policy "fin_movements_select"
  on public.fin_movements for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (
      account_id in (select public.fin_account_ids())
      or (
        account_id is null
        and (
          (select public.current_role()) = 'admin'
          or branch_id in (select public.fin_branch_ids())
        )
      )
    )
  );
create policy "fin_movements_insert"
  on public.fin_movements for insert to authenticated
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
    and (
      account_id in (select public.fin_account_ids())
      or (
        account_id is null
        and (
          (select public.current_role()) = 'admin'
          or branch_id in (select public.fin_branch_ids())
        )
      )
    )
  );
create policy "fin_movements_update"
  on public.fin_movements for update to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
    and (
      account_id in (select public.fin_account_ids())
      or (account_id is null and ((select public.current_role()) = 'admin' or branch_id in (select public.fin_branch_ids())))
    )
  )
  with check (
    company_id = (select public.current_company_id())
  );

-- Deudas y créditos: como los gastos (Admin todo; Gerente sus sucursales).
create policy "fin_dues_all"
  on public.fin_dues for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or ((select public.current_role()) = 'manager' and branch_id in (select public.fin_branch_ids()))
    )
  )
  with check (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or ((select public.current_role()) = 'manager' and branch_id in (select public.fin_branch_ids()))
    )
  );

create policy "fin_loans_all"
  on public.fin_loans for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or ((select public.current_role()) = 'manager' and branch_id in (select public.fin_branch_ids()))
    )
  )
  with check (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or ((select public.current_role()) = 'manager' and branch_id in (select public.fin_branch_ids()))
    )
  );

create policy "fin_rates_all"
  on public.fin_rates for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
  )
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
  );

-- ----------------------------------------------------------------------------
-- 10) Auditoría de lo nuevo.
-- ----------------------------------------------------------------------------
create trigger zz_fin_audit before insert or update or delete on public.fin_accounts
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.fin_movements
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.fin_dues
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.fin_loans
  for each row execute function public.fin_audit();

-- ----------------------------------------------------------------------------
-- 11) Una caja para arrancar: la primera vez que un Admin entra a Cajas.
-- ----------------------------------------------------------------------------
create or replace function public.fin_accounts_ensure()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
begin
  if cid is null or public.current_role() <> 'admin' then
    return;
  end if;
  if exists (select 1 from public.fin_accounts where company_id = cid) then
    return;
  end if;
  insert into public.fin_accounts (company_id, name, kind, responsible_id, visibility, opening_date)
  values (cid, 'Caja principal', 'cash', auth.uid(), 'branch', current_date);
end;
$$;
revoke all on function public.fin_accounts_ensure() from public;
grant execute on function public.fin_accounts_ensure() to authenticated;

comment on table public.fin_accounts is 'Cajas y cuentas (efectivo, banco). Saldo = apertura + movimientos, por moneda.';
comment on table public.fin_movements is 'Libro de caja: cada entrada y salida. Inmutable en importe/caja/destino: se corrige con reversa.';
comment on table public.fin_dues is 'Cuentas por cobrar y por pagar que no son gastos (venta, seña, gestoría, compra, consignante, cuotas).';
comment on table public.fin_loans is 'Créditos recibidos por la agencia y otorgados a compradores. Sus cuotas son fin_dues.';
comment on table public.fin_rates is 'Cotización del dólar por fecha, para mostrar equivalencias sin tocar el importe original.';
