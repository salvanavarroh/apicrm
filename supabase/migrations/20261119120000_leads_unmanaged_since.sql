-- ============================================================================
-- `unmanaged_since`: desde cuándo cuenta el reloj de "sin gestión".
--
-- EL PROBLEMA (reportado 19/11/2026, cuenta API)
-- Karina Cárdenas: el vendedor la contactó el 9/11 y en el mismo momento agendó
-- el seguimiento para el 24/11. El 19/11 la ficha decía "9 d sin gestión" y la
-- próxima acción gritaba "Volvé a contactarlo — AHORA". Pero el lead no estaba
-- abandonado: el próximo paso estaba agendado y todavía no había llegado.
--
-- `last_managed_at` mide bien cuándo se trabajó el lead por última vez, pero no
-- alcanza para decir si está abandonado: un seguimiento agendado a dos semanas
-- es exactamente lo que se espera de un vendedor que gestiona.
--
-- LA REGLA
--   unmanaged_since = lo más tardío entre
--     · last_managed_at (la última gestión)
--     · el vencimiento de la tarea pendiente más lejana
--     · la visita agendada más lejana
--
-- Mientras haya un próximo paso agendado a futuro, `unmanaged_since` está en el
-- futuro y el lead NO aparece como sin gestión. Si la tarea vence y nadie la
-- completa, el reloj arranca desde el vencimiento: ese es el momento en que el
-- lead se empezó a descuidar.
--
-- `last_managed_at` no cambia de significado ("última vez que se trabajó"), y es
-- lo que se sigue mostrando como "hace X" en las tarjetas.
-- ============================================================================

alter table public.leads
  add column if not exists unmanaged_since timestamptz;

-- Vencimiento del próximo paso agendado más lejano. NULL si no hay ninguno.
-- Las tareas guardan fecha + hora local (Argentina); sin hora, vale el día
-- entero, hasta las 23:59.
create or replace function public.lead_scheduled_horizon(p_lead_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select max(h) from (
    select ((t.due_date + coalesce(t.due_time, time '23:59'))
              at time zone 'America/Argentina/Buenos_Aires') as h
    from public.lead_tasks t
    where t.lead_id = p_lead_id
      and t.completed_at is null
      and t.due_date is not null
    union all
    select v.scheduled_at
    from public.visits v
    where v.lead_id = p_lead_id
      and v.status = 'scheduled'
  ) x;
$$;

-- Backfill. Sin el trigger de updated_at: no cambió nada que un usuario vea, y
-- mover updated_at de todos los leads ensuciaría cualquier "modificados
-- recientemente".
alter table public.leads disable trigger leads_set_updated_at;
update public.leads l
set unmanaged_since = greatest(
  l.last_managed_at,
  coalesce(public.lead_scheduled_horizon(l.id), l.last_managed_at)
);
alter table public.leads enable trigger leads_set_updated_at;

alter table public.leads
  alter column unmanaged_since set not null,
  alter column unmanaged_since set default now();

create index if not exists leads_unmanaged_since_idx
  on public.leads (unmanaged_since);

-- ---------------------------------------------------------------------------
-- En el propio lead: se recalcula en cada insert/update. El nombre empieza con
-- "zz_" para que corra DESPUÉS de leads_status_timestamp_trg (los BEFORE del
-- mismo evento corren en orden alfabético), que es el que mueve last_managed_at
-- al cambiar de estado.
-- ---------------------------------------------------------------------------
create or replace function public.leads_set_unmanaged_since()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.unmanaged_since = greatest(
    new.last_managed_at,
    coalesce(public.lead_scheduled_horizon(new.id), new.last_managed_at)
  );
  return new;
end;
$$;

drop trigger if exists zz_leads_unmanaged_since on public.leads;
create trigger zz_leads_unmanaged_since
  before insert or update on public.leads
  for each row execute function public.leads_set_unmanaged_since();

-- ---------------------------------------------------------------------------
-- Tareas y visitas: agendar, reprogramar, completar o borrar mueve el horizonte.
-- Sólo se toca el lead si el valor cambia, para no disparar updates de más.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_lead_unmanaged_since()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead uuid := coalesce(new.lead_id, old.lead_id);
begin
  -- Si la tarea cambió de lead (raro, pero posible), se refrescan los dos.
  if tg_op = 'UPDATE' and old.lead_id is distinct from new.lead_id then
    update public.leads
    set unmanaged_since = greatest(
      last_managed_at,
      coalesce(public.lead_scheduled_horizon(id), last_managed_at)
    )
    where id = old.lead_id;
  end if;

  if v_lead is not null then
    update public.leads
    set unmanaged_since = greatest(
      last_managed_at,
      coalesce(public.lead_scheduled_horizon(id), last_managed_at)
    )
    where id = v_lead
      and unmanaged_since is distinct from greatest(
        last_managed_at,
        coalesce(public.lead_scheduled_horizon(id), last_managed_at)
      );
  end if;
  return null;
end;
$$;

drop trigger if exists lead_tasks_refresh_unmanaged on public.lead_tasks;
create trigger lead_tasks_refresh_unmanaged
  after insert or update or delete on public.lead_tasks
  for each row execute function public.refresh_lead_unmanaged_since();

drop trigger if exists visits_refresh_unmanaged on public.visits;
create trigger visits_refresh_unmanaged
  after insert or update or delete on public.visits
  for each row execute function public.refresh_lead_unmanaged_since();
