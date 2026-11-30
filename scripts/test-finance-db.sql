-- ============================================================================
-- Test de la lógica de plata de Finanzas EN LA BASE (triggers, RLS, deudas
-- automáticas, auditoría). Corre como usuarios reales de la concesionaria API
-- y termina con RAISE: TODO SE DESHACE. El resultado viene en el mensaje de
-- error ("RESULT: ...").
--
-- Uso: scripts/test-finance-db.sh
-- ============================================================================
do $$
declare
  admin_id uuid := '309f4695-3d56-4d4c-95c1-d0265ff8b669';
  mgr_chile uuid := '3e0acd7e-a5c1-40b7-b065-c8822371b4e1';
  seller_id uuid := '76c1db24-0906-448c-a41e-4890490cc4b7';
  cid uuid := '935bd828-ddfe-4d60-b787-00bf0cdce61e';
  arg uuid := 'e77be70d-ee43-4e3f-903d-93753e79ce9e';
  chi uuid := '2a3f4926-4999-4e15-836c-2fb0f7f1d71d';
  fails text[] := '{}';
  ok int := 0;
  caja uuid; caja2 uuid; caja_admins uuid;
  u_own uuid; u_cons uuid; u_trade uuid; u_chile uuid;
  e1 uuid; d uuid; m1 uuid; m2 uuid; g uuid;
  n numeric; t text; c int; b boolean;
  procedure_dummy int;
begin
  -- -------------------------------------------------------------- admin --
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);

  insert into fin_accounts (company_id, name, branch_id, visibility, opening_ars, opening_usd)
  values (cid, 'T Caja ARG', arg, 'branch', 1000000, 500) returning id into caja;
  insert into fin_accounts (company_id, name, branch_id, visibility)
  values (cid, 'T Caja CHI', chi, 'branch') returning id into caja2;
  insert into fin_accounts (company_id, name, visibility)
  values (cid, 'T Caja socios', 'admins') returning id into caja_admins;

  -- 1) Unidad propia: la compra genera la deuda a pagar.
  insert into stock_units (company_id, branch_id, origin, brand, model, plate, currency, purchase_price, list_price, purchased_from, entry_date)
  values (cid, arg, 'purchase', 'VW', 'Gol', 'AA111AA', 'ARS', 10000000, 13000000, 'Juan Pérez', '2026-11-01')
  returning id into u_own;
  select count(*), max(amount) into c, n from fin_dues where unit_id = u_own and source = 'purchase' and cancelled_at is null;
  if c = 1 and n = 10000000 then ok := ok + 1; else fails := fails || format('compra→deuda: %s %s', c, n); end if;

  -- Pago parcial de la compra.
  select id into d from fin_dues where unit_id = u_own and source = 'purchase';
  insert into fin_movements (company_id, account_id, direction, amount, currency, category, due_id, cash_date)
  values (cid, caja, 'out', 4000000, 'ARS', 'purchase', d, '2026-11-01') returning id into m1;
  select paid_amount, paid_at is null into n, b from fin_dues where id = d;
  if n = 4000000 and b then ok := ok + 1; else fails := fails || format('pago parcial compra: %s', n); end if;
  insert into fin_movements (company_id, account_id, direction, amount, currency, category, due_id, cash_date)
  values (cid, caja, 'out', 6000000, 'ARS', 'purchase', d, '2026-11-05');
  select paid_at into t from fin_dues where id = d;
  if t = '2026-11-05' then ok := ok + 1; else fails := fails || format('compra saldada: %s', t); end if;

  -- 2) Gasto con pagos parciales: lo pagado sale de los movimientos.
  insert into fin_expenses (company_id, unit_id, kind, category, amount, currency, expense_date, paid_at, paid_amount)
  values (cid, u_own, 'unit', 'chapista', 800000, 'ARS', '2026-11-03', '2026-11-03', 999)
  returning id into e1;
  select paid_amount, paid_at into n, t from fin_expenses where id = e1;
  if n = 0 and t is null then ok := ok + 1; else fails := fails || format('gasto nace adeudado: %s %s', n, t); end if;
  insert into fin_movements (company_id, account_id, direction, amount, currency, category, expense_id, cash_date)
  values (cid, caja, 'out', 300000, 'ARS', 'expense', e1, '2026-11-04') returning id into m2;
  select paid_amount into n from fin_expenses where id = e1;
  if n = 300000 then ok := ok + 1; else fails := fails || format('pago parcial gasto: %s', n); end if;
  -- No se puede escribir lo pagado a mano.
  update fin_expenses set paid_amount = 800000, paid_at = '2026-11-04' where id = e1;
  select paid_amount into n from fin_expenses where id = e1;
  if n = 300000 then ok := ok + 1; else fails := fails || format('pagado a mano: %s', n); end if;
  -- Moneda distinta: rechazado.
  begin
    insert into fin_movements (company_id, account_id, direction, amount, currency, category, expense_id)
    values (cid, caja, 'out', 10, 'USD', 'expense', e1);
    fails := fails || 'pago en otra moneda aceptado'::text;
  exception when others then ok := ok + 1; end;
  -- Reversa: vuelve a adeudado.
  insert into fin_movements (company_id, account_id, direction, amount, currency, category, expense_id, reverses_id, cash_date)
  values (cid, caja, 'in', 300000, 'ARS', 'expense', e1, m2, '2026-11-06');
  select paid_amount into n from fin_expenses where id = e1;
  if n = 0 then ok := ok + 1; else fails := fails || format('reversa gasto: %s', n); end if;
  -- Doble reversa: rechazada.
  begin
    insert into fin_movements (company_id, account_id, direction, amount, currency, category, expense_id, reverses_id)
    values (cid, caja, 'in', 300000, 'ARS', 'expense', e1, m2);
    fails := fails || 'doble reversa aceptada'::text;
  exception when others then ok := ok + 1; end;
  -- El importe no se edita.
  begin
    update fin_movements set amount = 1 where id = m1;
    fails := fails || 'edición de importe aceptada'::text;
  exception when others then ok := ok + 1; end;
  -- No se borran (sin policy de delete: 0 filas).
  delete from fin_movements where id = m1;
  get diagnostics c = row_count;
  if c = 0 then ok := ok + 1; else fails := fails || 'movimiento borrado'::text; end if;

  -- 3) Consignación vendida, cobra la agencia: liquidación al dueño.
  insert into stock_units (company_id, branch_id, origin, brand, model, currency, list_price, consignor_name,
                           commission_type, commission_value, entry_date)
  values (cid, arg, 'consignment', 'Toyota', 'Hilux', 'ARS', 20000000, 'Ana Dueña', 'percent', 5, '2026-10-01')
  returning id into u_cons;
  select count(*) into c from fin_dues where unit_id = u_cons and cancelled_at is null;
  if c = 0 then ok := ok + 1; else fails := fails || format('consignación sin deudas antes de vender: %s', c); end if;
  insert into fin_expenses (company_id, unit_id, kind, category, amount, currency, charged_to_owner)
  values (cid, u_cons, 'unit', 'detail', 100000, 'ARS', true);
  update stock_units set status = 'sold', sold_at = '2026-11-10', sale_price = 20000000, paperwork_income = 300000,
    buyer_name = 'Comprador SA' where id = u_cons;
  select amount into n from fin_dues where unit_id = u_cons and source = 'consignor' and cancelled_at is null;
  -- 20.000.000 − 5% (1.000.000) − 100.000 a cargo del dueño
  if n = 18900000 then ok := ok + 1; else fails := fails || format('liquidación consignante: %s', n); end if;
  select amount into n from fin_dues where unit_id = u_cons and source = 'paperwork' and cancelled_at is null;
  if n = 300000 then ok := ok + 1; else fails := fails || format('gestoría a cobrar: %s', n); end if;
  -- Otro gasto a cargo del dueño después de vender: baja la liquidación.
  insert into fin_expenses (company_id, unit_id, kind, category, amount, currency, charged_to_owner)
  values (cid, u_cons, 'unit', 'traslado', 50000, 'ARS', true);
  select amount into n from fin_dues where unit_id = u_cons and source = 'consignor' and cancelled_at is null;
  if n = 18850000 then ok := ok + 1; else fails := fails || format('liquidación recalculada: %s', n); end if;
  -- Cobra el dueño: pasa a ser una comisión a cobrarle.
  update stock_units set sale_collected_by = 'owner', edit_reason = 'test' where id = u_cons;
  select count(*) into c from fin_dues where unit_id = u_cons and source = 'consignor' and cancelled_at is null;
  select amount into n from fin_dues where unit_id = u_cons and source = 'commission' and cancelled_at is null;
  if c = 0 and n = 1150000 then ok := ok + 1; else fails := fails || format('cobra el dueño: %s %s', c, n); end if;

  -- 4) Unidad vendida: cambiar el precio sin motivo → rechazado.
  begin
    update stock_units set sale_price = 1 where id = u_cons;
    fails := fails || 'edición sin motivo aceptada'::text;
  exception when others then ok := ok + 1; end;
  update stock_units set sale_price = 19500000, edit_reason = 'Descuento acordado' where id = u_cons;
  select reason into t from fin_audit_log where record_id = u_cons and changes ? 'sale_price' order by id desc limit 1;
  if t = 'Descuento acordado' then ok := ok + 1; else fails := fails || format('motivo auditado: %s', t); end if;
  select edit_reason into t from stock_units where id = u_cons;
  if t is null then ok := ok + 1; else fails := fails || 'el motivo quedó pegado'::text; end if;
  select (changes -> 'sale_price' ->> 0) into t from fin_audit_log where record_id = u_cons and changes ? 'sale_price' order by id desc limit 1;
  if t::numeric = 20000000 then ok := ok + 1; else fails := fails || format('valor anterior auditado: %s', t); end if;

  -- 5) Permuta: la toma cancela parte de la venta sin entrar a caja.
  insert into stock_units (company_id, branch_id, origin, brand, model, currency, purchase_price, entry_date)
  values (cid, arg, 'trade_in', 'Fiat', 'Palio', 'ARS', 3000000, '2026-11-10') returning id into u_trade;
  select count(*) into c from fin_dues where unit_id = u_trade and cancelled_at is null;
  if c = 0 then ok := ok + 1; else fails := fails || 'toma generó deuda de compra'::text; end if;
  update stock_units set status = 'sold', sold_at = '2026-11-12', sale_price = 13000000 where id = u_own;
  insert into fin_dues (company_id, direction, source, unit_id, currency, amount, due_date)
  values (cid, 'receivable', 'sale', u_own, 'ARS', 13000000, '2026-11-12') returning id into d;
  insert into fin_movements (company_id, account_id, method, direction, amount, currency, category, due_id, trade_in_unit_id)
  values (cid, null, 'trade_in', 'in', 3000000, 'ARS', 'sale', d, u_trade);
  insert into fin_movements (company_id, account_id, direction, amount, currency, category, due_id)
  values (cid, caja, 'in', 5000000, 'ARS', 'sale', d);
  select paid_amount into n from fin_dues where id = d;
  if n = 8000000 then ok := ok + 1; else fails := fails || format('venta cobrada parcial: %s', n); end if;

  -- 6) Saldo de la caja = apertura + movimientos.
  select 1000000 + coalesce(sum(case when direction = 'in' then amount else -amount end), 0) into n
  from fin_movements where account_id = caja and currency = 'ARS';
  -- −4M −6M −300k +300k +5M
  if n = 1000000 - 10000000 + 5000000 then ok := ok + 1; else fails := fails || format('saldo caja: %s', n); end if;

  -- 7) Transferencia: dos patas, consolidado igual.
  g := gen_random_uuid();
  insert into fin_movements (company_id, account_id, direction, amount, currency, category, transfer_group)
  values (cid, caja, 'out', 100, 'USD', 'transfer', g), (cid, caja2, 'in', 100, 'USD', 'transfer', g);
  select coalesce(sum(case when direction = 'in' then amount else -amount end), 0) into n
  from fin_movements where account_id in (caja, caja2) and currency = 'USD';
  if n = 0 then ok := ok + 1; else fails := fails || format('transferencia consolidada: %s', n); end if;

  -- 8) Caja cerrada: no admite movimientos con fecha anterior.
  update fin_accounts set locked_until = '2026-11-30' where id = caja2;
  begin
    insert into fin_movements (company_id, account_id, direction, amount, currency, category, cash_date)
    values (cid, caja2, 'in', 1, 'ARS', 'other', '2026-11-15');
    fails := fails || 'caja cerrada aceptó movimiento'::text;
  exception when others then ok := ok + 1; end;

  -- 9) Unidad con plata movida no se borra.
  begin
    delete from stock_units where id = u_own;
    fails := fails || 'unidad con movimientos borrada'::text;
  exception when others then ok := ok + 1; end;

  -- 10) Compra de unidad cambiada a consignación con pagos → rechazado.
  begin
    update stock_units set origin = 'consignment', purchase_price = null, commission_type = 'fixed', commission_value = 1,
      edit_reason = 'test' where id = u_own;
    fails := fails || 'cambio de origen con pagos aceptado'::text;
  exception when others then ok := ok + 1; end;


  -- 11) Operaciones atómicas: seña → venta con plan (contado cobrado, cuotas,
  --     crédito de la agencia) → reversa → deshacer venta.
  declare
    u_sale uuid; v_due uuid; mv uuid; lid uuid;
  begin
    insert into stock_units (company_id, branch_id, origin, brand, model, currency, purchase_price, list_price)
    values (cid, arg, 'purchase', 'Peugeot', '208', 'ARS', 8000000, 11000000) returning id into u_sale;
    perform fin_register_deposit(u_sale, jsonb_build_object('amount', 500000, 'account_id', caja, 'counterparty', 'Luis'));
    select status into t from stock_units where id = u_sale;
    if t = 'reserved' then ok := ok + 1; else fails := fails || format('seña reserva: %s', t); end if;
    -- Plan que supera el precio → rechazado entero.
    begin
      perform fin_register_sale(u_sale, jsonb_build_object('sold_at', '2026-11-20', 'sale_price', 11000000,
        'lines', jsonb_build_array(jsonb_build_object('kind', 'cash', 'amount', 11000000))));
      fails := fails || 'plan excedido aceptado'::text;
    exception when others then ok := ok + 1; end;
    select status into t from stock_units where id = u_sale;
    if t = 'reserved' then ok := ok + 1; else fails := fails || format('venta a medias: %s', t); end if;
    perform fin_register_sale(u_sale, jsonb_build_object('sold_at', '2026-11-20', 'sale_price', 11000000, 'buyer_name', 'Luis',
      'seller_id', seller_id, 'paperwork_income', 200000,
      'lines', jsonb_build_array(
        jsonb_build_object('kind', 'cash', 'amount', 6500000, 'collect', jsonb_build_object('account_id', caja, 'method', 'transfer')),
        jsonb_build_object('kind', 'installment', 'amount', 2000000, 'due_date', '2026-12-20'),
        jsonb_build_object('kind', 'loan', 'amount', 2000000, 'loan', jsonb_build_object('annual_rate', 0, 'schedule', jsonb_build_array(
          jsonb_build_object('installment_no', 1, 'due_date', '2026-12-20', 'amount', 1000000, 'capital', 1000000, 'interest', 0),
          jsonb_build_object('installment_no', 2, 'due_date', '2027-01-20', 'amount', 1000000, 'capital', 1000000, 'interest', 0))))
      )));
    select count(*) into c from fin_dues where unit_id = u_sale and direction = 'receivable' and cancelled_at is null;
    -- seña + contado + cuota + 2 cuotas crédito + gestoría
    if c = 6 then ok := ok + 1; else fails := fails || format('cuentas a cobrar de la venta: %s', c); end if;
    select sum(paid_amount) into n from fin_dues where unit_id = u_sale and source in ('sale', 'deposit');
    if n = 7000000 then ok := ok + 1; else fails := fails || format('cobrado en el acto: %s', n); end if;
    -- Deshacer con cobros → rechazado.
    begin
      perform fin_unregister_sale(u_sale, 'se cayó');
      fails := fails || 'deshacer con cobros aceptado'::text;
    exception when others then ok := ok + 1; end;
    -- Revertir el cobro y deshacer.
    select m.id into mv from fin_movements m join fin_dues d on d.id = m.due_id where d.unit_id = u_sale and d.source = 'sale' and m.reverses_id is null;
    perform fin_reverse_movement(mv, 'cobro mal cargado');
    select paid_amount into n from fin_dues d where d.unit_id = u_sale and d.source = 'sale' and d.amount = 6500000;
    if n = 0 then ok := ok + 1; else fails := fails || format('reversa de cobro: %s', n); end if;
    select reason into t from fin_audit_log where table_name = 'fin_movements' and action = 'insert' and reason is not null order by id desc limit 1;
    if t = 'cobro mal cargado' then ok := ok + 1; else fails := fails || format('motivo de reversa: %s', t); end if;
    perform fin_unregister_sale(u_sale, 'se cayó la operación');
    select status into t from stock_units where id = u_sale;
    select count(*) into c from fin_dues where unit_id = u_sale and cancelled_at is null and source in ('sale', 'loan', 'paperwork');
    if t = 'reserved' and c = 0 then ok := ok + 1; else fails := fails || format('venta deshecha: %s %s', t, c); end if;
    select status into t from fin_loans where unit_id = u_sale;
    if t = 'cancelled' then ok := ok + 1; else fails := fails || format('crédito anulado: %s', t); end if;
  end;

  -- 12) Transferencia y cambio de moneda por RPC; reversa de toda la operación.
  declare g2 uuid; mv uuid;
  begin
    g2 := fin_transfer(jsonb_build_object('from_account', caja, 'to_account', caja, 'amount', 1000000, 'currency', 'ARS',
      'to_amount', 1000, 'to_currency', 'USD', 'usd_rate', 1000));
    select count(*) into c from fin_movements where transfer_group = g2 and category = 'exchange';
    if c = 2 then ok := ok + 1; else fails := fails || format('cambio de moneda: %s', c); end if;
    select id into mv from fin_movements where transfer_group = g2 and direction = 'out';
    perform fin_reverse_movement(mv, 'cotización mal');
    select count(*) into c from fin_movements where reverses_id in (select id from fin_movements where transfer_group = g2);
    if c = 2 then ok := ok + 1; else fails := fails || format('reversa de las dos patas: %s', c); end if;
  end;

  -- 13) Crédito recibido con desembolso y cuotas; pagar cuotas cierra el crédito.
  declare lid uuid; dd record;
  begin
    lid := fin_create_loan(jsonb_build_object('direction', 'received', 'counterparty', 'Banco', 'currency', 'ARS',
      'principal', 1000, 'schedule', jsonb_build_array(
        jsonb_build_object('installment_no', 1, 'due_date', '2026-12-01', 'amount', 600, 'capital', 500, 'interest', 100),
        jsonb_build_object('installment_no', 2, 'due_date', '2027-01-01', 'amount', 550, 'capital', 500, 'interest', 50)),
      'disburse', jsonb_build_object('account_id', caja)));
    select count(*) into c from fin_movements where loan_id = lid and direction = 'in';
    if c = 1 then ok := ok + 1; else fails := fails || format('desembolso: %s', c); end if;
    for dd in select id, amount from fin_dues where loan_id = lid loop
      insert into fin_movements (company_id, account_id, direction, amount, currency, category, due_id)
      values (cid, caja, 'out', dd.amount, 'ARS', 'loan', dd.id);
    end loop;
    select status into t from fin_loans where id = lid;
    if t = 'paid' then ok := ok + 1; else fails := fails || format('crédito saldado: %s', t); end if;
    begin
      perform fin_create_loan(jsonb_build_object('direction', 'received', 'counterparty', 'X', 'currency', 'ARS', 'principal', 1000,
        'schedule', jsonb_build_array(jsonb_build_object('installment_no', 1, 'due_date', '2026-12-01', 'amount', 10, 'capital', 10))));
      fails := fails || 'crédito con capital descuadrado aceptado'::text;
    exception when others then ok := ok + 1; end;
  end;


  -- 14) Saldado antes del sistema: pagado sin mover caja; al desmarcar vuelve.
  declare uh uuid; dh uuid; eh uuid;
  begin
    insert into stock_units (company_id, branch_id, origin, brand, model, currency, purchase_price)
    values (cid, arg, 'purchase', 'Renault', 'Clio', 'ARS', 5000) returning id into uh;
    select id into dh from fin_dues where unit_id = uh and source = 'purchase';
    update fin_dues set settled_outside_at = '2026-01-10' where id = dh;
    select paid_amount, paid_at into n, t from fin_dues where id = dh;
    if n = 5000 and t = '2026-01-10' then ok := ok + 1; else fails := fails || format('compra saldada fuera: %s %s', n, t); end if;
    insert into fin_expenses (company_id, unit_id, kind, category, amount, currency, settled_outside_at)
    values (cid, uh, 'unit', 'otros', 700, 'ARS', '2026-01-11') returning id into eh;
    select paid_amount into n from fin_expenses where id = eh;
    if n = 700 then ok := ok + 1; else fails := fails || format('gasto saldado fuera: %s', n); end if;
    update fin_expenses set settled_outside_at = null where id = eh;
    select paid_amount, paid_at into n, t from fin_expenses where id = eh;
    if n = 0 and t is null then ok := ok + 1; else fails := fails || format('desmarcar saldado: %s %s', n, t); end if;
    select count(*) into c from fin_movements where due_id = dh or expense_id = eh;
    if c = 0 then ok := ok + 1; else fails := fails || 'saldado fuera movió caja'::text; end if;
  end;


  -- 15) Imputar un egreso suelto a un gasto (una sola vez, misma moneda).
  declare mx uuid; ex uuid; ex2 uuid;
  begin
    insert into fin_movements (company_id, account_id, direction, amount, currency, category, concept)
    values (cid, caja, 'out', 900, 'ARS', 'expense', 'nafta') returning id into mx;
    insert into fin_expenses (company_id, branch_id, kind, category, amount, currency) values (cid, arg, 'variable', 'Combustible', 900, 'ARS') returning id into ex;
    update fin_movements set expense_id = ex where id = mx;
    select paid_amount into n from fin_expenses where id = ex;
    if n = 900 then ok := ok + 1; else fails := fails || format('imputación paga el gasto: %s', n); end if;
    insert into fin_expenses (company_id, branch_id, kind, category, amount, currency) values (cid, arg, 'variable', 'Otro', 900, 'ARS') returning id into ex2;
    begin
      update fin_movements set expense_id = ex2 where id = mx;
      fails := fails || 'reimputación aceptada'::text;
    exception when others then ok := ok + 1; end;
  end;

  insert into stock_units (company_id, branch_id, origin, brand, model, currency, purchase_price)
  values (cid, chi, 'purchase', 'Ford', 'Ka', 'ARS', 100) returning id into u_chile;

  -- --------------------------------------------------- gerente de CHILE --
  perform set_config('request.jwt.claims', json_build_object('sub', mgr_chile, 'role', 'authenticated')::text, true);
  select count(*) into c from fin_accounts where id in (caja, caja2, caja_admins);
  if c = 1 then ok := ok + 1; else fails := fails || format('gerente ve cajas: %s', c); end if;
  select count(*) into c from fin_movements where account_id = caja;
  if c = 0 then ok := ok + 1; else fails := fails || format('gerente ve movimientos de otra sucursal: %s', c); end if;
  select count(*) into c from fin_dues where unit_id in (u_own, u_cons, u_chile);
  if c = 1 then ok := ok + 1; else fails := fails || format('gerente ve deudas: %s', c); end if;
  begin
    insert into fin_movements (company_id, account_id, direction, amount, currency, category)
    values (cid, caja, 'in', 1, 'ARS', 'other');
    fails := fails || 'gerente movió caja ajena'::text;
  exception when others then ok := ok + 1; end;
  begin
    insert into fin_accounts (company_id, name) values (cid, 'T gerente');
    fails := fails || 'gerente creó caja'::text;
  exception when others then ok := ok + 1; end;
  select count(*) into c from fin_audit_log where unit_id in (u_own, u_cons);
  if c = 0 then ok := ok + 1; else fails := fails || format('gerente ve auditoría ajena: %s', c); end if;

  -- ------------------------------------------------------------ vendedor --
  perform set_config('request.jwt.claims', json_build_object('sub', seller_id, 'role', 'authenticated')::text, true);
  select count(*) into c from fin_movements;
  select count(*) + c into c from fin_accounts;
  select count(*) + c into c from fin_dues;
  if c = 0 then ok := ok + 1; else fails := fails || format('vendedor ve finanzas: %s', c); end if;
  select count(*) into c from stock_units_brief(null, array[u_own, u_cons]);
  if c = 2 then ok := ok + 1; else fails := fails || format('vendedor ve ficha breve: %s', c); end if;

  raise exception 'RESULT: % ok, % fallas: %', ok, coalesce(array_length(fails, 1), 0), fails;
end;
$$;
