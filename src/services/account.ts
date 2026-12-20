import { AppError } from "@/lib/errors";
import { PLANS, isPlanId, withinLimit, type Plan, type PlanId } from "@/lib/plans";
import { parse, profileSchema, type ProfileInput } from "@/lib/validation";

type Db = D1Database;

export interface Profile { businessName: string; senderName: string; defaultCurrency: string }
export interface SubscriptionInfo { plan: Plan; rawPlan: PlanId; status: string; currentPeriodEnd: string | null }

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const r = await db
    .prepare("SELECT business_name AS businessName, sender_name AS senderName, default_currency AS defaultCurrency FROM profiles WHERE user_id = ?1")
    .bind(userId).first<Profile>();
  return r ?? { businessName: "", senderName: "", defaultCurrency: "USD" };
}

export async function updateProfile(db: Db, userId: string, raw: unknown): Promise<ProfileInput> {
  const v = parse(profileSchema, raw);
  await db
    .prepare("UPDATE profiles SET business_name = ?2, sender_name = ?3, default_currency = ?4 WHERE user_id = ?1")
    .bind(userId, v.businessName, v.senderName, v.defaultCurrency).run();
  return v;
}

/** Offre effective : un abonnement annulé retombe sur les limites FREE. */
export async function getSubscription(db: Db, userId: string): Promise<SubscriptionInfo> {
  const r = await db
    .prepare("SELECT plan, status, current_period_end AS currentPeriodEnd FROM subscriptions WHERE user_id = ?1")
    .bind(userId).first<{ plan: string; status: string; currentPeriodEnd: string | null }>();
  const raw: PlanId = r && isPlanId(r.plan) ? r.plan : "free";
  const status = r?.status ?? "active";
  return { plan: status === "canceled" ? PLANS.free : PLANS[raw], rawPlan: raw, status, currentPeriodEnd: r?.currentPeriodEnd ?? null };
}

export async function getUsage(db: Db, userId: string): Promise<{ clients: number; invoices: number }> {
  const [c, i] = await db.batch<{ n: number }>([
    db.prepare("SELECT COUNT(*) AS n FROM clients WHERE user_id = ?1").bind(userId),
    db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE user_id = ?1").bind(userId),
  ]);
  return { clients: c.results[0]?.n ?? 0, invoices: i.results[0]?.n ?? 0 };
}

export async function assertCanAdd(db: Db, userId: string, what: "clients" | "invoices", count = 1): Promise<void> {
  const [{ plan }, usage] = await Promise.all([getSubscription(db, userId), getUsage(db, userId)]);
  const limit = what === "clients" ? plan.maxClients : plan.maxInvoices;
  if (!withinLimit(limit, usage[what], count)) {
    throw new AppError(
      `Your ${plan.name} plan allows up to ${limit} ${what}. Upgrade your plan to add more.`,
      "limit",
    );
  }
}

export async function assertFeature(
  db: Db, userId: string, feature: "csvImport" | "csvExport" | "reportDetail" | "savedReminders",
): Promise<void> {
  const { plan } = await getSubscription(db, userId);
  if (!plan[feature]) {
    throw new AppError(`This feature isn't included in the ${plan.name} plan. Upgrade to unlock it.`, "limit");
  }
}

/**
 * Changement d'offre DE TEST uniquement (aucun paiement). Désactivé hors
 * environnement de test via ALLOW_TEST_PLAN_SWITCH. Un vrai changement d'offre
 * passera par le webhook d'un prestataire de paiement (non connecté).
 */
export async function setPlanForTesting(db: Db, userId: string, plan: string, enabled: boolean): Promise<void> {
  if (!enabled) throw new AppError("Plan switching is disabled: no payment provider is connected.", "forbidden");
  if (!isPlanId(plan)) throw new AppError("Unknown plan.", "validation");
  await db
    .prepare("UPDATE subscriptions SET plan = ?2, status = 'active', provider = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ?1")
    .bind(userId, plan).run();
}
