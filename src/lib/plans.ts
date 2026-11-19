import type { Database } from "@/types/database";

// ============================================================================
// Catálogo de planes de suscripción (propuesta comercial nov-2026).
//
// Vive en código a propósito: cambiar el precio de lista es editar este archivo
// y desplegar, sin migración ni tocar datos de las cuentas existentes.
//
// TODO EN USD. El precio de lista es de REFERENCIA: lo que se factura a cada
// concesionaria es `companies.monthly_price` (también USD desde nov-2026), que
// puede diferir por descuentos o acuerdos particulares. El plan dice "en qué
// está"; el monthly_price dice "cuánto paga". Al elegir un plan en el alta, el
// importe y la implementación se autocompletan con los de lista y se pueden
// editar.
//
// Los planes viejos (inicial, estandar, personalizado) quedan como legacy: no
// se ofrecen en altas nuevas, pero una cuenta que ya los tenía los sigue viendo.
// ============================================================================

export type CompanyPlan = Database["public"]["Enums"]["company_plan"];

/** Qué incluye un plan, fila por fila de la propuesta comercial. */
export type PlanFeatureValue = boolean | string;

export const PLAN_FEATURES = [
  { key: "crm", label: "CRM + Pipeline" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "agenda", label: "Agenda" },
  { key: "dashboard", label: "Dashboard gerencial" },
  { key: "ia", label: "IA de seguimiento" },
  { key: "mailing", label: "Envíos de mailing" },
  { key: "whatsappMasivo", label: "Envíos masivos de WhatsApp" },
  { key: "multiSucursal", label: "Multi sucursal" },
  { key: "api", label: "API" },
  { key: "capacitacion", label: "Capacitación" },
  { key: "motorbox", label: "Marketplace Motorbox" },
  { key: "bronce", label: "Publicaciones Bronce" },
] as const;

export type PlanFeatureKey = (typeof PLAN_FEATURES)[number]["key"];

export type PlanDefinition = {
  key: CompanyPlan;
  label: string;
  /** Precio de lista mensual en USD. `null` = a medida. */
  priceUsd: number | null;
  /** Tope de usuarios. `null` = ilimitados. */
  maxUsers: number | null;
  /** Costo de implementación de lista en USD. 0 = bonificada, null = consultar. */
  implementationUsd: number | null;
  description: string;
  /** Si es false no se ofrece en altas nuevas (queda para cuentas viejas). */
  available: boolean;
  /** Destacado en la propuesta ("el más contratado"). */
  highlighted?: boolean;
  features?: Record<PlanFeatureKey, PlanFeatureValue>;
};

const NONE_BUT_CRM: Record<PlanFeatureKey, PlanFeatureValue> = {
  crm: true,
  whatsapp: false,
  agenda: false,
  dashboard: false,
  ia: false,
  mailing: false,
  whatsappMasivo: false,
  multiSucursal: false,
  api: false,
  capacitacion: false,
  motorbox: false,
  bronce: false,
};

const CORE: Record<PlanFeatureKey, PlanFeatureValue> = {
  ...NONE_BUT_CRM,
  whatsapp: true,
  agenda: true,
  dashboard: true,
  ia: true,
  motorbox: "Paquete básico incluido",
  bronce: "Gratuitas",
};

export const COMPANY_PLANS: PlanDefinition[] = [
  {
    key: "free",
    label: "Free",
    priceUsd: 0,
    maxUsers: 1,
    implementationUsd: 0,
    description: "CRM + Pipeline para 1 usuario. Implementación bonificada.",
    available: true,
    features: NONE_BUT_CRM,
  },
  {
    key: "starter",
    label: "Starter",
    priceUsd: 149,
    maxUsers: 3,
    implementationUsd: 300,
    description:
      "Hasta 3 usuarios. CRM, WhatsApp, agenda, dashboard gerencial e IA de seguimiento. Capacitación básica.",
    available: true,
    features: { ...CORE, capacitacion: "Básica" },
  },
  {
    key: "professional",
    label: "Professional",
    priceUsd: 299,
    maxUsers: 8,
    implementationUsd: 700,
    description:
      "Hasta 8 usuarios. Todo Starter, multi sucursal y API opcionales, capacitación completa.",
    available: true,
    features: {
      ...CORE,
      multiSucursal: "Opcional",
      api: "Opcional",
      capacitacion: "Completa",
    },
  },
  {
    key: "enterprise",
    label: "Enterprise",
    priceUsd: 790,
    maxUsers: 60,
    implementationUsd: 1500,
    description:
      "Hasta 60 usuarios. Todo Professional con multi sucursal y API incluidos, capacitación premium.",
    available: true,
    highlighted: true,
    features: {
      ...CORE,
      multiSucursal: true,
      api: true,
      capacitacion: "Premium",
    },
  },
  {
    key: "corporate",
    label: "Corporate",
    priceUsd: null,
    maxUsers: null,
    implementationUsd: null,
    description:
      "A medida, usuarios ilimitados. Todo Enterprise más envíos de mailing y envíos masivos de WhatsApp.",
    available: true,
    features: {
      ...CORE,
      mailing: true,
      whatsappMasivo: true,
      multiSucursal: true,
      api: true,
      capacitacion: "Premium",
    },
  },
  // ---- Legacy: no se ofrecen en altas nuevas. ------------------------------
  {
    key: "estandar",
    label: "Estándar (legacy)",
    priceUsd: 150,
    maxUsers: null,
    implementationUsd: null,
    description: "Plan anterior a nov-2026. Se mantiene para las cuentas que ya lo tenían.",
    available: false,
  },
  {
    key: "personalizado",
    label: "Personalizado (legacy)",
    priceUsd: null,
    maxUsers: null,
    implementationUsd: null,
    description: "Acuerdo particular anterior a nov-2026. Para cuentas nuevas, usar Corporate.",
    available: false,
  },
  {
    key: "inicial",
    label: "Inicial (legacy)",
    priceUsd: 90,
    maxUsers: null,
    implementationUsd: null,
    description: "Precio del piloto. No se ofrece en altas nuevas.",
    available: false,
  },
];

const BY_KEY = new Map(COMPANY_PLANS.map((p) => [p.key, p]));

export function planDefinition(
  plan: CompanyPlan | null | undefined,
): PlanDefinition | null {
  if (!plan) return null;
  return BY_KEY.get(plan) ?? null;
}

export function planLabel(plan: CompanyPlan | null | undefined): string {
  return planDefinition(plan)?.label ?? "Sin plan";
}

/** "USD 149/mes", "USD 0/mes" o "A medida". */
export function planPriceLabel(plan: CompanyPlan | null | undefined): string {
  const def = planDefinition(plan);
  if (!def) return "—";
  if (def.priceUsd === null) return "A medida";
  return `USD ${def.priceUsd}/mes`;
}

/** "Hasta 8 usuarios" o "Usuarios ilimitados". */
export function planUsersLabel(plan: CompanyPlan | null | undefined): string {
  const def = planDefinition(plan);
  if (!def) return "—";
  if (def.maxUsers === null) return "Usuarios ilimitados";
  return `Hasta ${def.maxUsers} ${def.maxUsers === 1 ? "usuario" : "usuarios"}`;
}

/** "Bonificada", "USD 700" o "Consultar". */
export function implementationLabel(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return "Consultar";
  if (usd === 0) return "Bonificada";
  return `USD ${usd.toLocaleString("es-AR")}`;
}

/** Planes que se pueden elegir en un alta nueva. */
export function selectablePlans(
  current?: CompanyPlan | null,
): PlanDefinition[] {
  // Si la cuenta ya está en un plan discontinuado, se sigue mostrando para no
  // forzar un cambio de precio al guardar cualquier otro campo.
  return COMPANY_PLANS.filter((p) => p.available || p.key === current);
}
