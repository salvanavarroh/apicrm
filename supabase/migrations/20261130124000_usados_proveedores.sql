-- Usados · Fase 5: ficha de proveedor con datos administrativos (spec §5:
-- "nombre/razón social, rubro, contacto y datos administrativos").
alter table public.fin_suppliers
  add column contact_name text,
  add column email text,
  add column address text,
  -- CBU / alias / banco: para pagarle por transferencia.
  add column bank_info text;
