-- ============================================================================
-- Usados: operaciones que tocan varias tablas, en UNA transacción.
--
-- Todas son SECURITY INVOKER: corren con la RLS del usuario (un gerente no
-- puede registrar la venta de una unidad de otra sucursal ni mover una caja que
-- no ve). Si algo falla, no queda nada a medias.
-- ============================================================================

-- La auditoría toma el motivo también al insertar (ej. una reversa).
create or replace function public.fin_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o jsonb;
  n jsonb;
  diff jsonb := '{}'::jsonb;
  k text;
  ignored text[] := array['updated_at', 'created_at', 'edit_reason', 'status_changed_at',
                          'status_changed_by', 'paid_amount', 'paid_at'];
  row_ jsonb;
  unit uuid;
  reason text;
begin
  if tg_op = 'INSERT' then
    row_ := to_jsonb(new);
    reason := nullif(trim(row_ ->> 'edit_reason'), '');
  elsif tg_op = 'UPDATE' then
    o := to_jsonb(old);
    n := to_jsonb(new);
    row_ := n;
    for k in select jsonb_object_keys(n) loop
      if k = any(ignored) then continue; end if;
      if (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    reason := nullif(trim(n ->> 'edit_reason'), '');
    if diff = '{}'::jsonb and reason is null then
      if n ? 'edit_reason' then new := jsonb_populate_record(new, jsonb_build_object('edit_reason', null)); end if;
      return new;
    end if;
  else
    row_ := to_jsonb(old);
  end if;

  unit := case
    when tg_table_name = 'stock_units' then (row_ ->> 'id')::uuid
    else coalesce(nullif(row_ ->> 'unit_id', ''), nullif(row_ ->> 'trade_in_unit_id', ''))::uuid
  end;

  insert into public.fin_audit_log (company_id, branch_id, table_name, record_id, unit_id, action, changes, reason, actor_id)
  values (
    (row_ ->> 'company_id')::uuid,
    nullif(row_ ->> 'branch_id', '')::uuid,
    tg_table_name,
    (row_ ->> 'id')::uuid,
    unit,
    lower(tg_op),
    case tg_op when 'UPDATE' then diff when 'DELETE' then row_ else null end,
    reason,
    auth.uid()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  if row_ ? 'edit_reason' then
    new := jsonb_populate_record(new, jsonb_build_object('edit_reason', null));
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Venta: datos de la venta + plan de cobro (contado, cuotas, permuta, crédito
-- de la agencia) + lo que se cobra en el acto.
--
-- p = {
--   sold_at, sale_price, delivered (bool), delivered_at, lead_id, buyer_name,
--   buyer_doc, buyer_phone, seller_id, payment_method, sale_notes,
--   paperwork_income, paperwork_currency, sale_collected_by,
--   consignor_payout_override,
--   lines: [{ kind: cash|installment|trade_in|loan, amount, due_date,
--             description, trade_in_unit_id,
--             collect: { account_id, method, date } | null,
--             loan: { annual_rate, schedule: [{installment_no, due_date, amount, capital, interest}] } }]
-- }
-- ----------------------------------------------------------------------------
create or replace function public.fin_register_sale(p_unit_id uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  u public.stock_units;
  l jsonb;
  s jsonb;
  d_id uuid;
  loan_id_ uuid;
  planned numeric := 0;
  deposits numeric := 0;
  price numeric := (p ->> 'sale_price')::numeric;
  delivered boolean := coalesce((p ->> 'delivered')::boolean, false);
  owner_collects boolean;
  title text;
begin
  select * into u from public.stock_units where id = p_unit_id for update;
  if u.id is null then
    raise exception 'Unidad no encontrada' using errcode = 'P0002';
  end if;
  if u.status in ('sold', 'delivered', 'returned', 'written_off') then
    raise exception 'La unidad ya está %', case u.status when 'returned' then 'devuelta' when 'written_off' then 'dada de baja' else 'vendida' end
      using errcode = '23514';
  end if;
  if price is null or price <= 0 then
    raise exception 'Falta el precio de venta' using errcode = '23514';
  end if;
  title := u.brand || ' ' || u.model || coalesce(' ' || u.plate, '');
  owner_collects := u.origin = 'consignment' and coalesce(p ->> 'sale_collected_by', 'agency') = 'owner';

  update public.stock_units set
    status = case when delivered then 'delivered' else 'sold' end,
    sold_at = (p ->> 'sold_at')::date,
    sale_price = price,
    delivered_at = case when delivered then coalesce((p ->> 'delivered_at')::date, (p ->> 'sold_at')::date) end,
    lead_id = coalesce(nullif(p ->> 'lead_id', '')::uuid, lead_id),
    buyer_name = nullif(trim(p ->> 'buyer_name'), ''),
    buyer_doc = nullif(trim(p ->> 'buyer_doc'), ''),
    buyer_phone = nullif(trim(p ->> 'buyer_phone'), ''),
    seller_id = nullif(p ->> 'seller_id', '')::uuid,
    payment_method = nullif(p ->> 'payment_method', ''),
    sale_notes = nullif(trim(p ->> 'sale_notes'), ''),
    paperwork_income = nullif(p ->> 'paperwork_income', '')::numeric,
    paperwork_currency = coalesce(nullif(p ->> 'paperwork_currency', ''), 'ARS'),
    sale_collected_by = case when u.origin = 'consignment' then coalesce(nullif(p ->> 'sale_collected_by', ''), 'agency') else 'agency' end,
    consignor_payout_override = case when u.origin = 'consignment' then nullif(p ->> 'consignor_payout_override', '')::numeric end
  where id = u.id;

  select coalesce(sum(amount), 0) into deposits
  from public.fin_dues
  where unit_id = u.id and source = 'deposit' and cancelled_at is null;

  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]'::jsonb)) loop
    if owner_collects then
      raise exception 'En una consignación que cobra el dueño no se carga plan de cobro: la agencia cobra la comisión'
        using errcode = '23514';
    end if;
    if coalesce((l ->> 'amount')::numeric, 0) <= 0 then
      continue;
    end if;
    planned := planned + (l ->> 'amount')::numeric;

    if l ->> 'kind' = 'loan' then
      insert into public.fin_loans (company_id, direction, counterparty, lead_id, unit_id, currency, principal,
                                    annual_rate, installments_count, start_date, created_by, notes)
      values (u.company_id, 'granted', coalesce(nullif(trim(p ->> 'buyer_name'), ''), 'Comprador'),
              nullif(p ->> 'lead_id', '')::uuid, u.id, u.currency, (l ->> 'amount')::numeric,
              nullif(l -> 'loan' ->> 'annual_rate', '')::numeric,
              jsonb_array_length(coalesce(l -> 'loan' -> 'schedule', '[]'::jsonb)),
              (p ->> 'sold_at')::date, auth.uid(), 'Financiación de la venta de ' || title)
      returning id into loan_id_;
      if jsonb_array_length(coalesce(l -> 'loan' -> 'schedule', '[]'::jsonb)) = 0 then
        raise exception 'El crédito no tiene cuotas' using errcode = '23514';
      end if;
      for s in select * from jsonb_array_elements(l -> 'loan' -> 'schedule') loop
        insert into public.fin_dues (company_id, direction, source, unit_id, loan_id, counterparty, description,
                                     currency, amount, due_date, financed, installment_no, capital, interest, created_by)
        values (u.company_id, 'receivable', 'loan', u.id, loan_id_, coalesce(nullif(trim(p ->> 'buyer_name'), ''), 'Comprador'),
                'Cuota ' || (s ->> 'installment_no') || ' · ' || title, u.currency, (s ->> 'amount')::numeric,
                (s ->> 'due_date')::date, true, (s ->> 'installment_no')::int, (s ->> 'capital')::numeric,
                (s ->> 'interest')::numeric, auth.uid());
      end loop;
      continue;
    end if;

    insert into public.fin_dues (company_id, direction, source, unit_id, counterparty, description, currency,
                                 amount, due_date, financed, created_by)
    values (u.company_id, 'receivable', 'sale', u.id, nullif(trim(p ->> 'buyer_name'), ''),
            coalesce(nullif(trim(l ->> 'description'), ''),
                     case l ->> 'kind'
                       when 'cash' then 'Contado'
                       when 'installment' then 'Cuota'
                       when 'trade_in' then 'Permuta'
                     end || ' · ' || title),
            u.currency, (l ->> 'amount')::numeric,
            coalesce(nullif(l ->> 'due_date', '')::date, (p ->> 'sold_at')::date),
            l ->> 'kind' = 'installment', auth.uid())
    returning id into d_id;

    if l ->> 'kind' = 'trade_in' then
      insert into public.fin_movements (company_id, account_id, direction, amount, currency, op_date, cash_date,
                                        category, method, concept, due_id, unit_id, trade_in_unit_id, created_by)
      values (u.company_id, null, 'in', (l ->> 'amount')::numeric, u.currency, (p ->> 'sold_at')::date,
              (p ->> 'sold_at')::date, 'sale', 'trade_in', 'Usado tomado en parte de pago', d_id, u.id,
              nullif(l ->> 'trade_in_unit_id', '')::uuid, auth.uid());
    elsif l -> 'collect' is not null and jsonb_typeof(l -> 'collect') = 'object'
          and nullif(l -> 'collect' ->> 'account_id', '') is not null then
      insert into public.fin_movements (company_id, account_id, direction, amount, currency, op_date, cash_date,
                                        category, method, concept, counterparty, due_id, unit_id, created_by)
      values (u.company_id, (l -> 'collect' ->> 'account_id')::uuid, 'in', (l ->> 'amount')::numeric, u.currency,
              (p ->> 'sold_at')::date, coalesce(nullif(l -> 'collect' ->> 'date', '')::date, (p ->> 'sold_at')::date),
              'sale', coalesce(nullif(l -> 'collect' ->> 'method', ''), 'cash'), 'Cobro venta ' || title,
              nullif(trim(p ->> 'buyer_name'), ''), d_id, u.id, auth.uid());
    end if;
  end loop;

  if not owner_collects and planned + deposits > price + 0.009 then
    raise exception 'El plan de cobro (% con señas) supera el precio de venta (%)',
      to_char(planned + deposits, 'FM999G999G999G990D00'), to_char(price, 'FM999G999G999G990D00')
      using errcode = '23514';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Seña: deja la unidad reservada y cobra la seña en una caja. La seña después
-- cuenta como parte del cobro de la venta.
-- ----------------------------------------------------------------------------
create or replace function public.fin_register_deposit(p_unit_id uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  u public.stock_units;
  d_id uuid;
  amt numeric := (p ->> 'amount')::numeric;
  dt date := coalesce(nullif(p ->> 'date', '')::date, current_date);
begin
  select * into u from public.stock_units where id = p_unit_id for update;
  if u.id is null then
    raise exception 'Unidad no encontrada' using errcode = 'P0002';
  end if;
  if u.status not in ('preparing', 'available', 'reserved') then
    raise exception 'Sólo se seña una unidad en stock' using errcode = '23514';
  end if;
  if amt is null or amt <= 0 then
    raise exception 'Falta el importe de la seña' using errcode = '23514';
  end if;
  insert into public.fin_dues (company_id, direction, source, unit_id, counterparty, description, currency, amount, due_date, created_by)
  values (u.company_id, 'receivable', 'deposit', u.id, nullif(trim(p ->> 'counterparty'), ''),
          'Seña ' || u.brand || ' ' || u.model || coalesce(' ' || u.plate, ''), u.currency, amt, dt, auth.uid())
  returning id into d_id;
  insert into public.fin_movements (company_id, account_id, direction, amount, currency, op_date, cash_date, category,
                                    method, concept, counterparty, due_id, unit_id, created_by)
  values (u.company_id, (p ->> 'account_id')::uuid, 'in', amt, u.currency, dt, dt, 'deposit',
          coalesce(nullif(p ->> 'method', ''), 'cash'), 'Seña ' || u.brand || ' ' || u.model,
          nullif(trim(p ->> 'counterparty'), ''), d_id, u.id, auth.uid());
  if coalesce((p ->> 'reserve')::boolean, true) and u.status <> 'reserved' then
    update public.stock_units
    set status = 'reserved',
        lead_id = coalesce(nullif(p ->> 'lead_id', '')::uuid, lead_id),
        buyer_name = coalesce(nullif(trim(p ->> 'counterparty'), ''), buyer_name)
    where id = u.id;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Deshacer una venta (Admin, con motivo). No se puede si ya hay cobros de la
-- venta o pagos al consignante: primero se revierten. Las señas quedan.
-- ----------------------------------------------------------------------------
create or replace function public.fin_unregister_sale(p_unit_id uuid, p_reason text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  u public.stock_units;
begin
  if nullif(trim(p_reason), '') is null then
    raise exception 'Indicá el motivo' using errcode = '23514';
  end if;
  select * into u from public.stock_units where id = p_unit_id for update;
  if u.status not in ('sold', 'delivered') then
    raise exception 'La unidad no está vendida' using errcode = '23514';
  end if;
  if exists (select 1 from public.fin_dues
             where unit_id = u.id and cancelled_at is null and paid_amount > 0
               and source in ('sale', 'loan', 'paperwork', 'consignor', 'commission')) then
    raise exception 'Hay cobros o pagos registrados de esta venta: revertilos antes de deshacerla'
      using errcode = '23514';
  end if;
  update public.fin_dues set cancelled_at = now()
  where unit_id = u.id and cancelled_at is null and source in ('sale', 'loan');
  update public.fin_loans set status = 'cancelled'
  where unit_id = u.id and direction = 'granted' and status = 'active';
  update public.stock_units set
    status = case when exists (select 1 from public.fin_dues where unit_id = u.id and source = 'deposit' and cancelled_at is null)
                  then 'reserved' else 'available' end,
    sold_at = null, sale_price = null, delivered_at = null, paperwork_income = null,
    seller_id = null, payment_method = null, consignor_payout_override = null,
    edit_reason = 'Venta deshecha: ' || trim(p_reason)
  where id = u.id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Reversa: el movimiento opuesto exacto, con motivo. Si es una pata de una
-- transferencia o un cambio de moneda, se revierten todas las patas.
-- ----------------------------------------------------------------------------
create or replace function public.fin_reverse_movement(p_id uuid, p_reason text, p_date date default null)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  m public.fin_movements;
  r public.fin_movements;
  g uuid;
begin
  if nullif(trim(p_reason), '') is null then
    raise exception 'Indicá el motivo de la reversa' using errcode = '23514';
  end if;
  select * into m from public.fin_movements where id = p_id;
  if m.id is null then
    raise exception 'Movimiento no encontrado' using errcode = 'P0002';
  end if;
  if m.reverses_id is not null then
    raise exception 'Es una reversa: no se revierte' using errcode = '23514';
  end if;
  if exists (select 1 from public.fin_movements where reverses_id = m.id) then
    raise exception 'Ya está revertido' using errcode = '23514';
  end if;
  if m.method = 'trade_in' then
    raise exception 'Una permuta se deshace deshaciendo la venta' using errcode = '23514';
  end if;
  g := case when m.transfer_group is not null then gen_random_uuid() end;
  for r in
    select * from public.fin_movements
    where id = m.id or (m.transfer_group is not null and transfer_group = m.transfer_group)
  loop
    if exists (select 1 from public.fin_movements where reverses_id = r.id) then
      continue;
    end if;
    insert into public.fin_movements (company_id, branch_id, account_id, direction, amount, currency, op_date, cash_date,
                                      category, method, concept, counterparty, unit_id, expense_id, due_id, loan_id,
                                      supplier_id, transfer_group, reverses_id, usd_rate, notes, edit_reason, created_by)
    values (r.company_id, r.branch_id, r.account_id, case r.direction when 'in' then 'out' else 'in' end, r.amount,
            r.currency, coalesce(p_date, current_date), coalesce(p_date, current_date), r.category, r.method,
            'Reversa: ' || coalesce(r.concept, ''), r.counterparty, r.unit_id, r.expense_id, r.due_id, r.loan_id,
            r.supplier_id, g, r.id, r.usd_rate, trim(p_reason), trim(p_reason), auth.uid());
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Transferencia entre cajas (misma moneda) o cambio de moneda (en una caja o
-- entre dos). Dos patas con el mismo grupo.
-- p = { from_account, to_account, date, method, concept,
--       amount, currency,                  -- lo que sale
--       to_amount, to_currency, usd_rate } -- lo que entra (cambio)
-- ----------------------------------------------------------------------------
create or replace function public.fin_transfer(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  g uuid := gen_random_uuid();
  cid uuid := public.current_company_id();
  amt numeric := (p ->> 'amount')::numeric;
  cur text := p ->> 'currency';
  to_amt numeric := coalesce(nullif(p ->> 'to_amount', '')::numeric, (p ->> 'amount')::numeric);
  to_cur text := coalesce(nullif(p ->> 'to_currency', ''), p ->> 'currency');
  exch boolean;
  dt date := coalesce(nullif(p ->> 'date', '')::date, current_date);
  cat text;
begin
  exch := to_cur <> cur;
  cat := case when exch then 'exchange' else 'transfer' end;
  if amt is null or amt <= 0 or to_amt is null or to_amt <= 0 then
    raise exception 'Importe inválido' using errcode = '23514';
  end if;
  if not exch and (p ->> 'from_account') = (p ->> 'to_account') then
    raise exception 'Elegí dos cajas distintas' using errcode = '23514';
  end if;
  insert into public.fin_movements (company_id, account_id, direction, amount, currency, op_date, cash_date, category,
                                    method, concept, transfer_group, usd_rate, created_by)
  values (cid, (p ->> 'from_account')::uuid, 'out', amt, cur, dt, dt, cat,
          coalesce(nullif(p ->> 'method', ''), 'cash'), nullif(trim(p ->> 'concept'), ''), g,
          nullif(p ->> 'usd_rate', '')::numeric, auth.uid());
  insert into public.fin_movements (company_id, account_id, direction, amount, currency, op_date, cash_date, category,
                                    method, concept, transfer_group, usd_rate, created_by)
  values (cid, (p ->> 'to_account')::uuid, 'in', to_amt, to_cur, dt, dt, cat,
          coalesce(nullif(p ->> 'method', ''), 'cash'), nullif(trim(p ->> 'concept'), ''), g,
          nullif(p ->> 'usd_rate', '')::numeric, auth.uid());
  return g;
end;
$$;

-- ----------------------------------------------------------------------------
-- Crédito (recibido u otorgado sin venta): el crédito, sus cuotas y, si se
-- indica caja, el desembolso.
-- p = { direction, counterparty, lead_id, currency, principal, annual_rate,
--       start_date, notes, branch_id,
--       schedule: [{installment_no, due_date, amount, capital, interest}],
--       disburse: { account_id, method, date } | null }
-- ----------------------------------------------------------------------------
create or replace function public.fin_create_loan(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
  l_id uuid;
  s jsonb;
  dir text := p ->> 'direction';
  princ numeric := (p ->> 'principal')::numeric;
  cap_sum numeric := 0;
begin
  if dir not in ('received', 'granted') then
    raise exception 'Tipo de crédito inválido' using errcode = '23514';
  end if;
  if princ is null or princ <= 0 then
    raise exception 'Falta el capital' using errcode = '23514';
  end if;
  if jsonb_array_length(coalesce(p -> 'schedule', '[]'::jsonb)) = 0 then
    raise exception 'Cargá al menos una cuota' using errcode = '23514';
  end if;
  insert into public.fin_loans (company_id, branch_id, direction, counterparty, lead_id, currency, principal,
                                annual_rate, installments_count, start_date, notes, created_by)
  values (cid, nullif(p ->> 'branch_id', '')::uuid, dir, trim(p ->> 'counterparty'), nullif(p ->> 'lead_id', '')::uuid,
          p ->> 'currency', princ, nullif(p ->> 'annual_rate', '')::numeric,
          jsonb_array_length(p -> 'schedule'), coalesce(nullif(p ->> 'start_date', '')::date, current_date),
          nullif(trim(p ->> 'notes'), ''), auth.uid())
  returning id into l_id;

  for s in select * from jsonb_array_elements(p -> 'schedule') loop
    cap_sum := cap_sum + coalesce(nullif(s ->> 'capital', '')::numeric, (s ->> 'amount')::numeric);
    insert into public.fin_dues (company_id, branch_id, direction, source, loan_id, counterparty, description, currency,
                                 amount, due_date, financed, installment_no, capital, interest, created_by)
    values (cid, nullif(p ->> 'branch_id', '')::uuid,
            case dir when 'received' then 'payable' else 'receivable' end, 'loan', l_id, trim(p ->> 'counterparty'),
            'Cuota ' || (s ->> 'installment_no') || ' · ' || trim(p ->> 'counterparty'), p ->> 'currency',
            (s ->> 'amount')::numeric, (s ->> 'due_date')::date, dir = 'granted', (s ->> 'installment_no')::int,
            nullif(s ->> 'capital', '')::numeric, nullif(s ->> 'interest', '')::numeric, auth.uid());
  end loop;

  if abs(cap_sum - princ) > 1 then
    raise exception 'El capital de las cuotas (%) no coincide con el capital del crédito (%)',
      to_char(cap_sum, 'FM999G999G999G990D00'), to_char(princ, 'FM999G999G999G990D00')
      using errcode = '23514';
  end if;

  if p -> 'disburse' is not null and jsonb_typeof(p -> 'disburse') = 'object'
     and nullif(p -> 'disburse' ->> 'account_id', '') is not null then
    insert into public.fin_movements (company_id, account_id, direction, amount, currency, op_date, cash_date, category,
                                      method, concept, counterparty, loan_id, created_by)
    values (cid, (p -> 'disburse' ->> 'account_id')::uuid, case dir when 'received' then 'in' else 'out' end, princ,
            p ->> 'currency', coalesce(nullif(p -> 'disburse' ->> 'date', '')::date, current_date),
            coalesce(nullif(p -> 'disburse' ->> 'date', '')::date, current_date), 'loan',
            coalesce(nullif(p -> 'disburse' ->> 'method', ''), 'transfer'),
            case dir when 'received' then 'Crédito recibido de ' else 'Crédito otorgado a ' end || trim(p ->> 'counterparty'),
            trim(p ->> 'counterparty'), l_id, auth.uid());
  end if;
  return l_id;
end;
$$;

-- El estado del crédito sigue a sus cuotas.
create or replace function public.fin_loans_sync_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  lid uuid := coalesce(new.loan_id, old.loan_id);
  open_ int;
begin
  if lid is null then return null; end if;
  select count(*) into open_ from public.fin_dues
  where loan_id = lid and cancelled_at is null and paid_at is null;
  update public.fin_loans
  set status = case when open_ = 0 then 'paid' else 'active' end
  where id = lid and status <> 'cancelled'
    and status is distinct from case when open_ = 0 then 'paid' else 'active' end;
  return null;
end;
$$;
create trigger fin_dues_loan_status
  after insert or update of paid_at, cancelled_at or delete on public.fin_dues
  for each row execute function public.fin_loans_sync_status();

grant execute on function public.fin_register_sale(uuid, jsonb) to authenticated;
grant execute on function public.fin_register_deposit(uuid, jsonb) to authenticated;
grant execute on function public.fin_unregister_sale(uuid, text) to authenticated;
grant execute on function public.fin_reverse_movement(uuid, text, date) to authenticated;
grant execute on function public.fin_transfer(jsonb) to authenticated;
grant execute on function public.fin_create_loan(jsonb) to authenticated;
