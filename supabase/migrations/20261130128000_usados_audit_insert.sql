-- El historial muestra QUÉ se dio de alta (concepto, importe), no sólo "alta":
-- en un INSERT la auditoría guarda la fila, igual que en un DELETE.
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
    case tg_op when 'UPDATE' then diff else row_ - array['edit_reason'] end,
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
