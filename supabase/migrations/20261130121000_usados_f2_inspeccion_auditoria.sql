-- ============================================================================
-- Usados · Fase 2: ingreso e inspección, defectos y reparaciones, auditoría.
--
-- Spec sección 2. La auditoría cubre TODO Finanzas (unidades, gastos, archivos,
-- inspecciones, defectos y, en la fase 3, movimientos de caja, cobros y pagos):
-- valor anterior/nuevo, usuario, fecha y motivo.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helper: copia sucursal y concesionaria de la unidad a una fila hija.
-- ----------------------------------------------------------------------------
create or replace function public.fin_sync_unit_branch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.unit_id is not null then
    select u.branch_id, u.company_id into new.branch_id, new.company_id
    from public.stock_units u where u.id = new.unit_id;
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1) Lista de verificación configurable por concesionaria.
-- ----------------------------------------------------------------------------
create table public.fin_checklist_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  label text not null check (length(trim(label)) > 0),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index fin_checklist_items_uq on public.fin_checklist_items (company_id, lower(trim(label)));

-- Carga los ítems sugeridos la primera vez (cualquier Admin o Gerente).
create or replace function public.fin_checklist_ensure()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_company_id();
begin
  if cid is null or public.current_role() not in ('admin', 'manager') then
    return;
  end if;
  if exists (select 1 from public.fin_checklist_items where company_id = cid) then
    return;
  end if;
  insert into public.fin_checklist_items (company_id, label, sort)
  select cid, x.label, x.sort
  from (values
    ('Cricket / gato', 10),
    ('Rueda de auxilio', 20),
    ('Llave de rueda', 30),
    ('Herramientas', 40),
    ('Manual del usuario', 50),
    ('Llaves adicionales', 60),
    ('Cédula verde / azul', 70),
    ('Título', 80),
    ('VTV vigente', 90),
    ('Matafuego', 100),
    ('Balizas', 110)
  ) as x(label, sort)
  on conflict do nothing;
end;
$$;
revoke all on function public.fin_checklist_ensure() from public;
grant execute on function public.fin_checklist_ensure() to authenticated;

-- ----------------------------------------------------------------------------
-- 2) Inspección de ingreso (check-in). Se completa en etapas: borrador →
--    completa. Puede haber más de una (ej. re-inspección después de reparar).
-- ----------------------------------------------------------------------------
create table public.unit_inspections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  unit_id uuid not null references public.stock_units(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'completed')),
  inspected_at date not null default current_date,
  inspector_id uuid references public.profiles(id) on delete set null,
  km int check (km is null or km between 0 and 2000000),
  fuel_level text check (fuel_level is null or fuel_level in ('reserva', '1/4', '1/2', '3/4', 'lleno')),
  general_state text check (general_state is null or general_state in ('excelente', 'bueno', 'regular', 'malo')),
  exterior text,
  interior text,
  mechanical text,
  tires text,
  notes text,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index unit_inspections_unit_idx on public.unit_inspections (unit_id, inspected_at desc);

create trigger unit_inspections_set_updated_at
  before update on public.unit_inspections
  for each row execute function public.set_updated_at();
create trigger unit_inspections_sync_branch_trg
  before insert or update of unit_id on public.unit_inspections
  for each row execute function public.fin_sync_unit_branch();

-- Ítems de la inspección: copia del label (si después se renombra o se borra
-- el ítem de la lista, la inspección queda como se hizo).
create table public.unit_inspection_items (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.unit_inspections(id) on delete cascade,
  item_id uuid references public.fin_checklist_items(id) on delete set null,
  label text not null,
  state text check (state is null or state in ('present', 'absent', 'na')),
  note text,
  sort int not null default 0
);
create unique index unit_inspection_items_uq on public.unit_inspection_items (inspection_id, label);

-- ----------------------------------------------------------------------------
-- 3) Defectos y reparaciones. Un defecto es también la tarea de repararlo:
--    responsable, proveedor, vencimiento y estado. Al repararse se puede
--    vincular el gasto que generó.
-- ----------------------------------------------------------------------------
create table public.unit_defects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  unit_id uuid not null references public.stock_units(id) on delete cascade,
  inspection_id uuid references public.unit_inspections(id) on delete set null,
  area text not null default 'otro'
    check (area in ('exterior', 'interior', 'mecanica', 'neumaticos', 'documentacion', 'otro')),
  description text not null check (length(trim(description)) > 0),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  repair_needed boolean not null default true,
  responsible_id uuid references public.profiles(id) on delete set null,
  supplier_id uuid references public.fin_suppliers(id) on delete set null,
  due_date date,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'discarded')),
  expense_id uuid references public.fin_expenses(id) on delete set null,
  resolved_at date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index unit_defects_unit_idx on public.unit_defects (unit_id, status);
create index unit_defects_open_idx on public.unit_defects (company_id, status) where status in ('open', 'in_progress');

create trigger unit_defects_set_updated_at
  before update on public.unit_defects
  for each row execute function public.set_updated_at();
create trigger unit_defects_sync_branch_trg
  before insert or update of unit_id on public.unit_defects
  for each row execute function public.fin_sync_unit_branch();

-- La unidad arrastra a todos sus hijos si cambia de sucursal.
create or replace function public.stock_units_propagate_branch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.fin_expenses set branch_id = new.branch_id
  where unit_id = new.id and branch_id is distinct from new.branch_id;
  update public.fin_files set branch_id = new.branch_id
  where unit_id = new.id and branch_id is distinct from new.branch_id;
  update public.unit_inspections set branch_id = new.branch_id
  where unit_id = new.id and branch_id is distinct from new.branch_id;
  update public.unit_defects set branch_id = new.branch_id
  where unit_id = new.id and branch_id is distinct from new.branch_id;
  return null;
end;
$$;

-- RLS: igual que la unidad.
alter table public.fin_checklist_items enable row level security;
alter table public.unit_inspections enable row level security;
alter table public.unit_inspection_items enable row level security;
alter table public.unit_defects enable row level security;

create policy "fin_checklist_items_select"
  on public.fin_checklist_items for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
  );
create policy "fin_checklist_items_admin"
  on public.fin_checklist_items for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) = 'admin'
  )
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) = 'admin'
  );

create policy "unit_inspections_all"
  on public.unit_inspections for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
    and branch_id in (select public.fin_branch_ids())
  )
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
    and branch_id in (select public.fin_branch_ids())
  );

create policy "unit_inspection_items_all"
  on public.unit_inspection_items for all to authenticated
  using (exists (select 1 from public.unit_inspections i where i.id = unit_inspection_items.inspection_id))
  with check (exists (select 1 from public.unit_inspections i where i.id = unit_inspection_items.inspection_id));

create policy "unit_defects_all"
  on public.unit_defects for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
    and branch_id in (select public.fin_branch_ids())
  )
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
    and branch_id in (select public.fin_branch_ids())
  );

-- ----------------------------------------------------------------------------
-- 4) Auditoría.
--
-- Un trigger BEFORE (el último, por eso "zz_") compara OLD y NEW y guarda sólo
-- los campos que cambiaron, con quién y cuándo. El MOTIVO viaja en la propia
-- fila: la server action escribe `edit_reason` en el mismo UPDATE, el trigger
-- lo copia al log y lo borra de la fila (así no queda "pegado" para el
-- próximo cambio).
-- ----------------------------------------------------------------------------
alter table public.stock_units add column edit_reason text;
alter table public.fin_expenses add column edit_reason text;

create table public.fin_audit_log (
  id bigserial primary key,
  company_id uuid not null,
  branch_id uuid,
  table_name text not null,
  record_id uuid not null,
  unit_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  -- update: {"campo": [anterior, nuevo]}; delete: la fila completa.
  changes jsonb,
  reason text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index fin_audit_log_unit_idx on public.fin_audit_log (unit_id, created_at desc);
create index fin_audit_log_record_idx on public.fin_audit_log (table_name, record_id, created_at desc);
create index fin_audit_log_company_idx on public.fin_audit_log (company_id, created_at desc);

alter table public.fin_audit_log enable row level security;
-- Sólo lectura: lo escribe el trigger (security definer). Nadie lo edita.
create policy "fin_audit_log_select"
  on public.fin_audit_log for select to authenticated
  using (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or (
        (select public.current_role()) = 'manager'
        and branch_id in (select public.fin_branch_ids())
      )
    )
  );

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
    -- Los campos calculados por el sistema (saldo pagado) no se auditan: el
    -- movimiento que los cambió ya está auditado.
    if diff = '{}'::jsonb and reason is null then
      if n ? 'edit_reason' then new := jsonb_populate_record(new, jsonb_build_object('edit_reason', null)); end if;
      return new;
    end if;
  else
    row_ := to_jsonb(old);
  end if;

  unit := case
    when tg_table_name = 'stock_units' then (row_ ->> 'id')::uuid
    else nullif(row_ ->> 'unit_id', '')::uuid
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

create trigger zz_fin_audit before insert or update or delete on public.stock_units
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.fin_expenses
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.fin_files
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.unit_inspections
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.unit_defects
  for each row execute function public.fin_audit();
create trigger zz_fin_audit before insert or update or delete on public.fin_suppliers
  for each row execute function public.fin_audit();

-- ----------------------------------------------------------------------------
-- 5) Unidad vendida: el cierre de la operación no se toca sin rastro.
--    · Un Gerente sólo puede pasarla de vendida a entregada.
--    · Un Admin puede corregir cualquier dato, con motivo obligatorio.
--    · Los gastos de una unidad vendida: editarlos pide motivo; borrarlos,
--      sólo un Admin (queda la foto del gasto borrado en la auditoría).
-- ----------------------------------------------------------------------------
create or replace function public.stock_units_guard_closed()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  role_ text := public.current_role();
  closed boolean := old.status in ('sold', 'delivered');
  only_delivery boolean;
begin
  if auth.role() = 'service_role' or not closed then
    return new;
  end if;
  -- ¿Cambió algo más que la entrega?
  only_delivery := (to_jsonb(new) - array['status', 'delivered_at', 'updated_at', 'edit_reason',
                                          'status_changed_at', 'status_changed_by'])
                 = (to_jsonb(old) - array['status', 'delivered_at', 'updated_at', 'edit_reason',
                                          'status_changed_at', 'status_changed_by'])
                 and new.status in ('sold', 'delivered');
  if only_delivery then
    return new;
  end if;
  if role_ <> 'admin' then
    raise exception 'Sólo un administrador puede modificar una unidad vendida'
      using errcode = '42501';
  end if;
  if nullif(trim(new.edit_reason), '') is null then
    raise exception 'Indicá el motivo del cambio: la unidad ya está vendida'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger stock_units_guard_closed_trg
  before update on public.stock_units
  for each row execute function public.stock_units_guard_closed();

create or replace function public.fin_expenses_guard_closed()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  st text;
  uid uuid := coalesce(old.unit_id, new.unit_id);
begin
  if auth.role() = 'service_role' or uid is null then
    return coalesce(new, old);
  end if;
  select status into st from public.stock_units where id = uid;
  if st not in ('sold', 'delivered') then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if public.current_role() <> 'admin' then
      raise exception 'Sólo un administrador puede borrar gastos de una unidad vendida'
        using errcode = '42501';
    end if;
    return old;
  end if;
  -- Cambios hechos por el sistema (saldo pagado) no piden motivo.
  if (to_jsonb(new) - array['paid_amount', 'paid_at', 'updated_at', 'edit_reason'])
     = (to_jsonb(old) - array['paid_amount', 'paid_at', 'updated_at', 'edit_reason']) then
    return new;
  end if;
  if nullif(trim(new.edit_reason), '') is null then
    raise exception 'Indicá el motivo del cambio: la unidad ya está vendida'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger fin_expenses_guard_closed_trg
  before update or delete on public.fin_expenses
  for each row execute function public.fin_expenses_guard_closed();

comment on table public.fin_audit_log is
  'Historial de cambios de Finanzas: qué cambió (anterior/nuevo), quién, cuándo y por qué. Solo lectura.';
