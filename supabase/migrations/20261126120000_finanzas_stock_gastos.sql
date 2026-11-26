-- ============================================================================
-- Finanzas: stock (usados y 0km), gastos, proveedores y cashflow.
--
-- QUÉ RESUELVE (pedido del cliente, 26/11/2026)
--   · Cuánta plata hay invertida en stock propio (las consignaciones NO son
--     stock invertido: sólo dejan comisión).
--   · El margen de cada operación y el promedio:
--       stock propio   → precio de venta − (compra + reparaciones)
--       consignación   → comisión − gastos que absorbe la agencia
--       gestoría       → lo cobrado al cliente − lo pagado al gestor
--   · Cuánto se gastó por proveedor (chapista, mecánico, detail, neumáticos…),
--     cuánto está pagado y cuánto se adeuda; gastos fijos y variables.
--   · El flujo del dinero mes a mes, en cada moneda.
--
-- ES GESTIÓN, NO CONTABILIDAD. Sin IVA, sin asientos, sin facturación.
--
-- MONEDAS. Cada importe guarda su moneda (ARS o USD) y NO se convierte en el
-- camino. Un usado se compra en dólares y el chapista se paga en pesos: para el
-- margen de esa unidad hace falta pasar el gasto a la moneda de la unidad, y eso
-- se hace con la cotización que se carga EN EL GASTO (`usd_rate`). Inventar una
-- cotización es peor que pedirla.
--
-- QUIÉN LO VE. Admin (toda la concesionaria) y Gerente (sólo sus sucursales: la
-- de su perfil y las de sus gerencias). Los gastos generales sin sucursal los ve
-- sólo el Admin: el alquiler de la casa central no es de ninguna gerencia.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) Sucursales que ve el usuario actual en Finanzas.
-- ----------------------------------------------------------------------------
create or replace function public.fin_branch_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select b.id
  from public.branches b
  where b.company_id = public.current_company_id()
    and (
      public.current_role() = 'admin'
      or b.id = (select p.branch_id from public.profiles p where p.id = auth.uid())
      or b.id in (
        select m.branch_id from public.managements m where m.manager_id = auth.uid()
      )
    );
$$;

-- ----------------------------------------------------------------------------
-- 1) Proveedores de servicios (talleres, chapistas, gestores).
--    No confundir con el rol "Proveedor" (data_provider), que carga leads.
-- ----------------------------------------------------------------------------
create table public.fin_suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  category text not null default 'otros'
    check (category in ('chapista', 'mecanico', 'detail', 'neumaticos', 'gestoria', 'otros')),
  phone text,
  tax_id text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index fin_suppliers_company_name_uq
  on public.fin_suppliers (company_id, lower(trim(name)));

create trigger fin_suppliers_set_updated_at
  before update on public.fin_suppliers
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2) Unidades de stock.
-- ----------------------------------------------------------------------------
create table public.stock_units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,

  condition text not null default 'used' check (condition in ('new', 'used')),
  -- purchase  = compra directa
  -- trade_in  = toma en parte de pago
  -- consignment = consignación: el auto es del dueño, la agencia cobra comisión
  origin text not null default 'purchase'
    check (origin in ('purchase', 'trade_in', 'consignment')),
  status text not null default 'available'
    check (status in ('preparing', 'available', 'reserved', 'sold', 'returned')),

  brand text not null check (length(trim(brand)) > 0),
  model text not null check (length(trim(model)) > 0),
  version text,
  year smallint check (year is null or year between 1950 and 2100),
  km int check (km is null or km between 0 and 2000000),
  plate text,
  color text,
  notes text,

  -- Moneda de la unidad: compra, precio de lista, venta y comisión fija.
  currency char(3) not null default 'ARS' check (currency in ('ARS', 'USD')),
  entry_date date not null default current_date,
  -- Lo que costó. NULL en consignaciones (no es plata de la agencia).
  purchase_price numeric(14, 2) check (purchase_price is null or purchase_price >= 0),
  list_price numeric(14, 2) check (list_price is null or list_price >= 0),

  -- Consignación
  consignor_name text,
  consignor_phone text,
  -- Lo que se le paga al dueño al vender (informativo).
  consignor_price numeric(14, 2) check (consignor_price is null or consignor_price >= 0),
  commission_type text check (commission_type in ('percent', 'fixed')),
  commission_value numeric(14, 2) check (commission_value is null or commission_value >= 0),

  -- Venta
  sold_at date,
  sale_price numeric(14, 2) check (sale_price is null or sale_price >= 0),
  -- Lo que se le cobró al comprador por la gestoría (transferencia, etc.).
  paperwork_income numeric(14, 2) check (paperwork_income is null or paperwork_income >= 0),
  paperwork_currency char(3) not null default 'ARS' check (paperwork_currency in ('ARS', 'USD')),

  -- Vínculos opcionales con el CRM.
  lead_id uuid references public.leads(id) on delete set null,
  sale_id uuid references public.sales(id) on delete set null,
  used_valuation_id uuid references public.used_valuations(id) on delete set null,

  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint stock_units_consignment_no_purchase
    check (origin <> 'consignment' or purchase_price is null),
  constraint stock_units_sold_complete
    check (status <> 'sold' or (sold_at is not null and sale_price is not null))
);

create index stock_units_company_idx on public.stock_units (company_id, status);
create index stock_units_branch_idx on public.stock_units (branch_id);
create index stock_units_sold_idx on public.stock_units (company_id, sold_at);

create trigger stock_units_set_updated_at
  before update on public.stock_units
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3) Gastos: de una unidad (reparaciones, gestoría) o generales (fijos y
--    variables). Una sola tabla para que "cuánto le gasté a este proveedor" y
--    el cashflow salgan de un solo lugar.
-- ----------------------------------------------------------------------------
create table public.fin_expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  -- En gastos de unidad se copia de la unidad (trigger). En generales, NULL =
  -- de toda la concesionaria.
  branch_id uuid references public.branches(id) on delete set null,
  unit_id uuid references public.stock_units(id) on delete cascade,

  kind text not null check (kind in ('unit', 'fixed', 'variable')),
  -- Unidad: chapista, mecanico, detail, neumaticos, gestoria, otros.
  -- Generales: texto libre (alquiler, sueldos, publicidad…).
  category text not null check (length(trim(category)) > 0),
  description text,
  supplier_id uuid references public.fin_suppliers(id) on delete set null,

  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null default 'ARS' check (currency in ('ARS', 'USD')),
  -- Pesos por dólar, para pasar el gasto a la moneda de la unidad cuando no
  -- coinciden. Sin cotización, el gasto no entra al margen y la pantalla avisa.
  usd_rate numeric(14, 2) check (usd_rate is null or usd_rate > 0),

  expense_date date not null default current_date,
  due_date date,
  -- NULL = adeudado.
  paid_at date,
  -- Consignación: el gasto lo pone la agencia pero se le descuenta al dueño.
  -- No afecta el margen de la agencia.
  charged_to_owner boolean not null default false,

  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint fin_expenses_unit_kind check ((kind = 'unit') = (unit_id is not null))
);

create index fin_expenses_company_idx on public.fin_expenses (company_id, expense_date);
create index fin_expenses_unit_idx on public.fin_expenses (unit_id);
create index fin_expenses_supplier_idx on public.fin_expenses (supplier_id);
create index fin_expenses_branch_idx on public.fin_expenses (branch_id);

create trigger fin_expenses_set_updated_at
  before update on public.fin_expenses
  for each row execute function public.set_updated_at();

-- La sucursal de un gasto de unidad es la de la unidad.
create or replace function public.fin_expenses_sync_branch()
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

create trigger fin_expenses_sync_branch_trg
  before insert or update of unit_id, branch_id on public.fin_expenses
  for each row execute function public.fin_expenses_sync_branch();

-- Si la unidad cambia de sucursal, sus gastos la siguen.
create or replace function public.stock_units_propagate_branch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.fin_expenses
  set branch_id = new.branch_id
  where unit_id = new.id and branch_id is distinct from new.branch_id;
  return null;
end;
$$;

create trigger stock_units_propagate_branch_trg
  after update of branch_id on public.stock_units
  for each row
  when (old.branch_id is distinct from new.branch_id)
  execute function public.stock_units_propagate_branch();

-- ----------------------------------------------------------------------------
-- 4) RLS
-- ----------------------------------------------------------------------------
alter table public.fin_suppliers enable row level security;
alter table public.stock_units enable row level security;
alter table public.fin_expenses enable row level security;

-- Proveedores: catálogo de la concesionaria, lo usan Admin y Gerentes.
create policy "fin_suppliers_all"
  on public.fin_suppliers for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
  )
  with check (
    company_id = (select public.current_company_id())
    and (select public.current_role()) in ('admin', 'manager')
  );

create policy "stock_units_all"
  on public.stock_units for all to authenticated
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

create policy "fin_expenses_all"
  on public.fin_expenses for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or (
        (select public.current_role()) = 'manager'
        and branch_id in (select public.fin_branch_ids())
      )
    )
  )
  with check (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or (
        (select public.current_role()) = 'manager'
        and branch_id in (select public.fin_branch_ids())
      )
    )
  );

comment on table public.stock_units is
  'Unidades en stock (usados y 0km): compra, consignación, venta y margen. Módulo Finanzas.';
comment on table public.fin_expenses is
  'Gastos de unidades (reparaciones, gestoría) y generales (fijos/variables). NULL en paid_at = adeudado.';
comment on table public.fin_suppliers is
  'Proveedores de servicios (talleres, chapistas, gestores). No es el rol data_provider.';
