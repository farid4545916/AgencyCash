import { centsToDecimal } from "@/lib/money";
import { toCsv } from "@/lib/csv";
import { addDays, daysBetween, todayIso } from "@/lib/dates";
import { BUCKETS, bucketFor, type AgingBucket } from "@/lib/status";
import { assertFeature } from "./account";
import { listInvoices, type InvoiceRow } from "./invoices";

type Db = D1Database;

/** Toutes les factures avec solde à encaisser (non annulées), pour agrégation. */
export async function receivables(db: Db, userId: string, today = todayIso()): Promise<InvoiceRow[]> {
  const out: InvoiceRow[] = [];
  for (const status of ["overdue", "open", "partial"] as const) {
    const first = await listInvoices(db, userId, { status, pageSize: 100, today });
    out.push(...first.rows);
    for (let p = 2; (p - 1) * 100 < first.total; p++) out.push(...(await listInvoices(db, userId, { status, pageSize: 100, page: p, today })).rows);
  }
  return out;
}

export interface BucketTotal { key: AgingBucket; label: string; count: number; cents: number }
export interface CurrencyAging { currency: string; totalCents: number; buckets: BucketTotal[]; rows: (InvoiceRow & { bucket: AgingBucket })[] }

export function buildAging(rows: InvoiceRow[], today: string): CurrencyAging[] {
  const by = new Map<string, CurrencyAging>();
  for (const r of rows) {
    if (r.balanceCents <= 0) continue;
    let c = by.get(r.currency);
    if (!c) by.set(r.currency, (c = { currency: r.currency, totalCents: 0, buckets: BUCKETS.map((b) => ({ ...b, count: 0, cents: 0 })), rows: [] }));
    const key = bucketFor(r.dueDate, today);
    const b = c.buckets.find((x) => x.key === key)!;
    b.count++; b.cents += r.balanceCents; c.totalCents += r.balanceCents;
    c.rows.push({ ...r, bucket: key });
  }
  for (const c of by.values()) c.rows.sort((a, b) => b.daysOverdue - a.daysOverdue || a.dueDate.localeCompare(b.dueDate));
  return [...by.values()].sort((a, b) => b.totalCents - a.totalCents);
}

export async function agingReport(db: Db, userId: string, today = todayIso()): Promise<CurrencyAging[]> {
  return buildAging(await receivables(db, userId, today), today);
}

export async function exportAgingCsv(db: Db, userId: string, today = todayIso()): Promise<string> {
  await assertFeature(db, userId, "csvExport");
  const label = Object.fromEntries(BUCKETS.map((b) => [b.key, b.label]));
  const rows = (await agingReport(db, userId, today)).flatMap((c) =>
    c.rows.map((r) => [label[r.bucket], r.number, r.clientName, r.currency, r.dueDate, r.daysOverdue, centsToDecimal(r.balanceCents)]));
  return toCsv(["aging_bucket", "invoice_number", "client", "currency", "due_date", "days_late", "balance_due"], rows);
}

// ------------------------------------------------------------------ Dashboard

export interface DashboardData {
  currencies: string[];
  currency: string;
  outstandingCents: number; outstandingCount: number;
  overdueCents: number; overdueCount: number;
  upcomingCents: number; upcomingCount: number; // à échoir dans les 30 jours
  receivedMonthCents: number; received30Cents: number;
  aging: BucketTotal[];
  monthly: { month: string; cents: number }[];
  topOverdue: InvoiceRow[];
  recentPayments: { id: string; invoiceId: string; invoiceNumber: string; clientName: string; amountCents: number; paidOn: string }[];
  lateWatch: { clientId: string; clientName: string; avgDelayDays: number; paidInvoices: number; overdueNow: number }[];
}

export async function dashboard(db: Db, userId: string, opts: { currency?: string; defaultCurrency?: string; today?: string } = {}): Promise<DashboardData> {
  const today = opts.today ?? todayIso();
  const open = await receivables(db, userId, today);
  const pay = await db.prepare(`SELECT p.id, p.invoice_id AS invoiceId, p.amount_cents AS amountCents, p.paid_on AS paidOn, i.currency, i.number AS invoiceNumber, c.name AS clientName
    FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN clients c ON c.id = i.client_id
    WHERE p.user_id = ?1 AND i.voided = 0 ORDER BY p.paid_on DESC, p.created_at DESC`).bind(userId).all<any>();

  const currencies = [...new Set([...open.map((o) => o.currency), ...pay.results.map((p: any) => p.currency)])].sort();
  const currency = opts.currency && currencies.includes(opts.currency) ? opts.currency
    : opts.defaultCurrency && currencies.includes(opts.defaultCurrency) ? opts.defaultCurrency : (currencies[0] ?? opts.defaultCurrency ?? "USD");

  const mine = open.filter((o) => o.currency === currency);
  const overdue = mine.filter((o) => o.status === "overdue");
  const horizon = addDays(today, 30);
  const upcoming = mine.filter((o) => o.status !== "overdue" && o.dueDate <= horizon);
  const sum = (xs: InvoiceRow[]) => xs.reduce((s, x) => s + x.balanceCents, 0);
  const myPay = pay.results.filter((p: any) => p.currency === currency);
  const monthStart = `${today.slice(0, 7)}-01`;
  const since30 = addDays(today, -30);

  const months: string[] = [];
  { const [y, m] = today.split("-").map(Number); for (let k = 5; k >= 0; k--) { const d = new Date(Date.UTC(y, m - 1 - k, 1)); months.push(d.toISOString().slice(0, 7)); } }
  const monthly = months.map((month) => ({ month, cents: myPay.filter((p: any) => p.paidOn.startsWith(month)).reduce((s: number, p: any) => s + p.amountCents, 0) }));

  const behaviour = await db.prepare(`SELECT c.id AS clientId, c.name AS clientName, COUNT(*) AS paidInvoices,
      AVG(julianday(lp.lastPaid) - julianday(i.due_date)) AS avgDelayDays
    FROM invoices i JOIN clients c ON c.id = i.client_id
    JOIN (SELECT invoice_id, MAX(paid_on) AS lastPaid, SUM(amount_cents) AS tot FROM payments WHERE user_id = ?1 GROUP BY invoice_id) lp
      ON lp.invoice_id = i.id AND lp.tot >= i.amount_cents
    WHERE i.user_id = ?1 AND i.voided = 0 GROUP BY c.id HAVING COUNT(*) >= 2 AND AVG(julianday(lp.lastPaid) - julianday(i.due_date)) > 3
    ORDER BY avgDelayDays DESC LIMIT 5`).bind(userId).all<any>();
  const overdueByClient = new Map<string, number>();
  for (const o of open.filter((x) => x.status === "overdue")) overdueByClient.set(o.clientId, (overdueByClient.get(o.clientId) ?? 0) + 1);

  return {
    currencies, currency,
    outstandingCents: sum(mine), outstandingCount: mine.length,
    overdueCents: sum(overdue), overdueCount: overdue.length,
    upcomingCents: sum(upcoming), upcomingCount: upcoming.length,
    receivedMonthCents: myPay.filter((p: any) => p.paidOn >= monthStart).reduce((s: number, p: any) => s + p.amountCents, 0),
    received30Cents: myPay.filter((p: any) => p.paidOn >= since30 && p.paidOn <= today).reduce((s: number, p: any) => s + p.amountCents, 0),
    aging: buildAging(mine, today)[0]?.buckets ?? BUCKETS.map((b) => ({ ...b, count: 0, cents: 0 })),
    monthly,
    topOverdue: [...overdue].sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 5),
    recentPayments: myPay.slice(0, 6),
    lateWatch: behaviour.results.map((b: any) => ({ ...b, avgDelayDays: Math.round(b.avgDelayDays), overdueNow: overdueByClient.get(b.clientId) ?? 0 })),
  };
}

export { daysBetween };
