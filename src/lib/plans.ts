export type PlanId = "free" | "solo" | "agency" | "studio";

export interface Plan {
  id: PlanId;
  name: string;
  priceUsd: number;
  /** null = illimité */
  maxClients: number | null;
  maxInvoices: number | null;
  csvImport: boolean;
  csvExport: boolean;
  reportDetail: boolean;
  savedReminders: boolean;
  blurb: string;
}

/**
 * Limites PROPOSÉES (le brief fixe les prix, pas les quotas).
 * Source unique de vérité : modifier ici suffit, le serveur les applique partout.
 */
export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free", name: "Free", priceUsd: 0, maxClients: 3, maxInvoices: 10,
    csvImport: false, csvExport: false, reportDetail: false, savedReminders: false,
    blurb: "Try AgencyCash with a handful of clients.",
  },
  solo: {
    id: "solo", name: "Solo", priceUsd: 19, maxClients: 25, maxInvoices: 150,
    csvImport: true, csvExport: true, reportDetail: true, savedReminders: true,
    blurb: "For freelancers who invoice every week.",
  },
  agency: {
    id: "agency", name: "Agency", priceUsd: 39, maxClients: 100, maxInvoices: 1000,
    csvImport: true, csvExport: true, reportDetail: true, savedReminders: true,
    blurb: "For small agencies with a steady client base.",
  },
  studio: {
    id: "studio", name: "Studio", priceUsd: 79, maxClients: null, maxInvoices: null,
    csvImport: true, csvExport: true, reportDetail: true, savedReminders: true,
    blurb: "For studios with no ceiling on clients or invoices.",
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "solo", "agency", "studio"];

export function isPlanId(v: string): v is PlanId {
  return v in PLANS;
}

export function withinLimit(limit: number | null, current: number, adding = 1): boolean {
  return limit === null || current + adding <= limit;
}

export const fmtLimit = (n: number | null) => (n === null ? "Unlimited" : String(n));

/**
 * Faux tant qu'aucun prestataire de paiement n'est branché ET vérifié pour un
 * vendeur basé en Algérie. Tant que c'est faux, l'interface n'affiche aucun
 * bouton de paiement et les offres payantes sont annoncées comme "bientôt".
 */
export const BILLING_LIVE = false;
