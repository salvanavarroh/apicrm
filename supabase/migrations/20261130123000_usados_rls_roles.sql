-- Finanzas es de Admin y Gerente. `fin_branch_ids()` devuelve la sucursal del
-- perfil para CUALQUIER rol, así que las policies que la usan sin chequear el
-- rol dejaban a un vendedor ver, por ejemplo, una permuta (movimiento sin caja)
-- de su sucursal. Lo encontró scripts/test-finance-db.sql.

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
    and public.current_role() in ('admin', 'manager')
    and (
      public.current_role() = 'admin'
      or a.responsible_id = auth.uid()
      or (a.visibility = 'branch' and a.branch_id in (select public.fin_branch_ids()))
    );
$$;

drop policy "fin_movements_select" on public.fin_movements;
create policy "fin_movements_select"
  on public.fin_movements for select to authenticated
  using (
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
