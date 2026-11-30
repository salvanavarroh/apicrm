-- Estado del crédito según sus cuotas: todas anuladas → anulado (no "pagado").
-- Lo encontró scripts/test-finance-db.sql al deshacer una venta financiada.
create or replace function public.fin_loans_sync_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  lid uuid := coalesce(new.loan_id, old.loan_id);
  open_ int;
  live int;
  next_ text;
begin
  if lid is null then return null; end if;
  select count(*) filter (where cancelled_at is null and paid_at is null),
         count(*) filter (where cancelled_at is null)
    into open_, live
  from public.fin_dues where loan_id = lid;
  next_ := case when live = 0 then 'cancelled' when open_ = 0 then 'paid' else 'active' end;
  update public.fin_loans set status = next_
  where id = lid and status is distinct from next_
    and not (status = 'cancelled' and next_ = 'active');
  return null;
end;
$$;
