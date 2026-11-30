-- ============================================================================
-- Usados · Fase 1: ficha completa del vehículo, fotos y documentos, vínculo
-- con las consultas del CRM.
--
-- Spec: "Especificación funcional — Módulo de Usados y Gestión Financiera"
-- (26/11/2026), sección 1. Extiende `stock_units` (Finanzas), no la reemplaza.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Ficha: datos registrales, responsable, tenencia y estado comercial.
-- ----------------------------------------------------------------------------
alter table public.stock_units
  add column vin text,
  add column engine_number text,
  add column internal_code text,
  add column location text,
  add column fuel text check (fuel is null or fuel in ('nafta', 'diesel', 'gnc', 'hibrido', 'electrico')),
  add column responsible_id uuid references public.profiles(id) on delete set null,
  -- Descripción comercial y de estado. `notes` queda para notas internas.
  add column description text,
  -- Consignación: condiciones pactadas y hasta cuándo vale el acuerdo.
  add column consignment_terms text,
  add column consignment_until date,
  -- Estado comercial: cuándo y quién lo cambió por última vez. El recorrido
  -- completo queda en la auditoría (fase 2).
  add column status_changed_at timestamptz not null default now(),
  add column status_changed_by uuid references public.profiles(id) on delete set null,
  add column delivered_at date,
  add column written_off_reason text;

-- Estados: se suman "entregado" y "dado de baja". `preparing` se muestra como
-- "En revisión / preparación".
alter table public.stock_units drop constraint stock_units_status_check;
alter table public.stock_units add constraint stock_units_status_check
  check (status in ('preparing', 'available', 'reserved', 'sold', 'delivered', 'returned', 'written_off'));

-- Una unidad entregada también está vendida: necesita fecha y precio de venta.
alter table public.stock_units drop constraint stock_units_sold_complete;
alter table public.stock_units add constraint stock_units_sold_complete
  check (status not in ('sold', 'delivered') or (sold_at is not null and sale_price is not null));
alter table public.stock_units add constraint stock_units_delivered_date
  check (status <> 'delivered' or delivered_at is not null);

create unique index stock_units_internal_code_uq
  on public.stock_units (company_id, lower(trim(internal_code)))
  where internal_code is not null and trim(internal_code) <> '';
create index stock_units_plate_idx on public.stock_units (company_id, upper(plate));
create index stock_units_responsible_idx on public.stock_units (responsible_id);

create or replace function public.stock_units_track_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.status_changed_at := now();
    new.status_changed_by := coalesce(auth.uid(), new.status_changed_by, new.created_by);
  end if;
  return new;
end;
$$;

create trigger stock_units_track_status_trg
  before insert or update of status on public.stock_units
  for each row execute function public.stock_units_track_status();

-- ----------------------------------------------------------------------------
-- 2) Archivos de Finanzas: fotos y documentos de la unidad, comprobantes de
--    gastos y pagos, fotos de la inspección. Una tabla y un bucket.
--
--    `restricted` = sólo administradores (ej. cédula o título). El resto lo ve
--    quien ve la unidad o el gasto.
-- ----------------------------------------------------------------------------
create table public.fin_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  entity_type text not null
    check (entity_type in ('unit', 'expense', 'movement', 'supplier', 'loan', 'inspection', 'defect', 'due')),
  entity_id uuid not null,
  -- Toda foto o documento de un auto lleva la unidad, aunque cuelgue de una
  -- inspección o de un gasto: así la galería de la ficha muestra todo junto.
  unit_id uuid references public.stock_units(id) on delete cascade,
  kind text not null check (kind in ('photo', 'document', 'receipt')),
  -- cedula, titulo, vtv, informe, factura, recibo, otro…
  doc_type text,
  title text,
  path text not null unique,
  mime_type text,
  size_bytes bigint,
  is_cover boolean not null default false,
  sort int not null default 0,
  restricted boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index fin_files_entity_idx on public.fin_files (entity_type, entity_id);
create index fin_files_unit_idx on public.fin_files (unit_id, kind, sort);
-- Una sola foto principal por unidad.
create unique index fin_files_one_cover_uq on public.fin_files (unit_id) where is_cover;

-- La sucursal del archivo es la de su unidad (si tiene).
create or replace function public.fin_files_sync_branch()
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

create trigger fin_files_sync_branch_trg
  before insert or update of unit_id on public.fin_files
  for each row execute function public.fin_files_sync_branch();

-- Si la unidad cambia de sucursal, sus archivos la siguen (igual que los gastos).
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
  update public.fin_files
  set branch_id = new.branch_id
  where unit_id = new.id and branch_id is distinct from new.branch_id;
  return null;
end;
$$;

alter table public.fin_files enable row level security;

create policy "fin_files_all"
  on public.fin_files for all to authenticated
  using (
    company_id = (select public.current_company_id())
    and (
      (select public.current_role()) = 'admin'
      or (
        (select public.current_role()) = 'manager'
        and not restricted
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
        and not restricted
        and branch_id in (select public.fin_branch_ids())
      )
    )
  );

-- Bucket privado. Path = {company_id}/{entity_type}/{entity_id}/{uuid}.{ext}
insert into storage.buckets (id, name, public)
values ('finanzas', 'finanzas', false)
on conflict (id) do nothing;

-- Leer/borrar un objeto = poder ver su registro en fin_files (misma RLS).
drop policy if exists finanzas_select on storage.objects;
create policy finanzas_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'finanzas'
    and exists (select 1 from public.fin_files f where f.path = storage.objects.name)
  );

drop policy if exists finanzas_delete on storage.objects;
create policy finanzas_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'finanzas'
    and exists (select 1 from public.fin_files f where f.path = storage.objects.name)
  );

-- Subir: dentro de la carpeta de la propia concesionaria, Admin o Gerente.
drop policy if exists finanzas_insert on storage.objects;
create policy finanzas_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'finanzas'
    and (storage.foldername(name))[1] = (select public.current_company_id())::text
    and (select public.current_role()) in ('admin', 'manager')
  );

-- ----------------------------------------------------------------------------
-- 3) Consultas ↔ stock. Una consulta (lead_vehicles) puede apuntar a la unidad
--    concreta por la que preguntó el cliente. Los vendedores no ven Finanzas,
--    así que para elegir la unidad usan `stock_units_brief`, que devuelve sólo
--    lo publicable (sin costos).
-- ----------------------------------------------------------------------------
alter table public.lead_vehicles
  add column stock_unit_id uuid references public.stock_units(id) on delete set null;
create index lead_vehicles_stock_unit_idx on public.lead_vehicles (stock_unit_id);

create or replace function public.stock_units_brief(q text default null, ids uuid[] default null)
returns table (
  id uuid,
  branch_id uuid,
  condition text,
  status text,
  brand text,
  model text,
  version text,
  year smallint,
  km int,
  plate text,
  color text,
  internal_code text,
  currency char(3),
  list_price numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select u.id, u.branch_id, u.condition, u.status, u.brand, u.model, u.version,
         u.year, u.km, u.plate, u.color, u.internal_code, u.currency, u.list_price
  from public.stock_units u
  where u.company_id = public.current_company_id()
    and (
      (ids is not null and u.id = any(ids))
      or (
        ids is null
        and u.status in ('preparing', 'available', 'reserved')
        and (
          q is null or trim(q) = ''
          or concat_ws(' ', u.brand, u.model, u.version, u.year::text, u.plate, u.internal_code)
             ilike '%' || trim(q) || '%'
        )
      )
    )
  order by u.brand, u.model
  limit 50;
$$;

revoke all on function public.stock_units_brief(text, uuid[]) from public;
grant execute on function public.stock_units_brief(text, uuid[]) to authenticated;

comment on table public.fin_files is
  'Fotos, documentos y comprobantes de Finanzas (unidades, gastos, pagos, inspecciones). Bucket privado "finanzas".';
