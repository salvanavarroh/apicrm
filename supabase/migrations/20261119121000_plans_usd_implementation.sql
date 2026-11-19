-- ============================================================================
-- Planes nuevos, facturación en USD y costo de implementación.
--
-- 1) PLANES (propuesta comercial nov-2026): Free, Starter, Professional,
--    Enterprise y Corporate. Los valores viejos del enum (inicial, estandar,
--    personalizado) no se pueden borrar de un enum de Postgres sin recrearlo;
--    quedan como legacy y el catálogo en código (`src/lib/plans.ts`) no los
--    ofrece en altas nuevas.
--
-- 2) USD: desde ahora `companies.monthly_price` y `groups.monthly_price` son
--    dólares, y cada pago guarda su moneda. Los pagos ya registrados eran en
--    pesos y se conservan como históricos en ARS.
--
-- 3) IMPLEMENTACIÓN: cuánto se cobra por implementar el CRM y si se cobró.
--    `implementation_fee` NULL = no se cargó; 0 = bonificada.
-- ============================================================================

alter type public.company_plan add value if not exists 'free';
alter type public.company_plan add value if not exists 'starter';
alter type public.company_plan add value if not exists 'professional';
alter type public.company_plan add value if not exists 'enterprise';
alter type public.company_plan add value if not exists 'corporate';

-- ---------------------------------------------------------------- moneda --
alter table public.subscription_payments
  add column if not exists currency text not null default 'USD'
    check (currency in ('ARS', 'USD'));

-- Todo lo registrado hasta hoy se cobró en pesos.
update public.subscription_payments
set currency = 'ARS'
where created_at < '2026-11-20';

comment on column public.companies.monthly_price is
  'Importe mensual a facturar, en USD (desde nov-2026).';
comment on column public.subscription_payments.currency is
  'Moneda del importe. Los pagos previos a nov-2026 son ARS; los nuevos, USD.';

-- -------------------------------------------------------- implementación --
alter table public.companies
  add column if not exists implementation_fee numeric(12, 2)
    check (implementation_fee is null or implementation_fee >= 0),
  add column if not exists implementation_paid_at timestamptz,
  add column if not exists implementation_marked_by uuid
    references public.profiles (id) on delete set null,
  add column if not exists implementation_notes text;

comment on column public.companies.implementation_fee is
  'Costo de implementación del CRM en USD. NULL = sin cargar, 0 = bonificada.';
comment on column public.companies.implementation_paid_at is
  'Cuándo se cobró la implementación. NULL = pendiente de cobro.';
