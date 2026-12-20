import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { formatDate, todayIso, addDays } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import {
  REMINDER_KINDS, suggestKind, templateGenerator, type ReminderContext, type ReminderGenerator, type ReminderKind,
} from "@/lib/reminders";
import { parse, reminderSchema } from "@/lib/validation";
import { assertFeature, getProfile } from "./account";
import { getInvoice, listInvoices, type InvoiceRow } from "./invoices";

type Db = D1Database;

export interface ReminderView {
  kind: ReminderKind; label: string; hint: string; subject: string; body: string; saved: boolean; sentAt: string | null;
}
export interface InvoiceReminders { invoice: InvoiceRow; suggested: ReminderKind; reminders: ReminderView[] }

async function context(db: Db, userId: string, inv: InvoiceRow): Promise<ReminderContext> {
  const p = await getProfile(db, userId);
  return {
    clientName: inv.clientName, invoiceNumber: inv.number,
    totalAmount: formatMoney(inv.amountCents, inv.currency), balanceDue: formatMoney(inv.balanceCents, inv.currency),
    dueDate: formatDate(inv.dueDate), daysOverdue: inv.daysOverdue, isPartiallyPaid: inv.paidCents > 0,
    paidAmount: formatMoney(inv.paidCents, inv.currency), senderName: p.senderName, businessName: p.businessName,
  };
}

/** Brouillons générés par modèles + versions enregistrées (qui priment). Aucun envoi d'e-mail. */
export async function getInvoiceReminders(
  db: Db, userId: string, invoiceId: string, today = todayIso(), generator: ReminderGenerator = templateGenerator,
): Promise<InvoiceReminders> {
  const invoice = await getInvoice(db, userId, invoiceId, today);
  const ctx = await context(db, userId, invoice);
  const saved = await db.prepare("SELECT kind, subject, body, sent_at AS sentAt FROM reminders WHERE invoice_id = ?1 AND user_id = ?2")
    .bind(invoiceId, userId).all<{ kind: ReminderKind; subject: string; body: string; sentAt: string | null }>();
  const byKind = new Map(saved.results.map((r) => [r.kind, r]));
  return {
    invoice, suggested: suggestKind(invoice.dueDate, today),
    reminders: REMINDER_KINDS.map(({ kind, label, hint }) => {
      const s = byKind.get(kind);
      return s
        ? { kind, label, hint, subject: s.subject, body: s.body, saved: true, sentAt: s.sentAt }
        : { kind, label, hint, ...generator.generate(kind, ctx), saved: false, sentAt: null };
    }),
  };
}

export async function saveReminder(db: Db, userId: string, invoiceId: string, raw: unknown, markSent = false): Promise<void> {
  await assertFeature(db, userId, "savedReminders");
  const v = parse(reminderSchema, raw);
  await getInvoice(db, userId, invoiceId); // vérifie l'appartenance
  await db.prepare(`INSERT INTO reminders (id, user_id, invoice_id, kind, subject, body, sent_at)
    VALUES (?1,?2,?3,?4,?5,?6, CASE WHEN ?7 = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END)
    ON CONFLICT (invoice_id, kind) DO UPDATE SET subject = excluded.subject, body = excluded.body,
      sent_at = CASE WHEN ?7 = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE reminders.sent_at END,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
    .bind(newId(), userId, invoiceId, v.kind, v.subject, v.body, markSent ? 1 : 0).run();
}

export async function resetReminder(db: Db, userId: string, invoiceId: string, kind: string): Promise<void> {
  const r = await db.prepare("DELETE FROM reminders WHERE invoice_id = ?1 AND user_id = ?2 AND kind = ?3").bind(invoiceId, userId, kind).run();
  if (!r.meta.changes) throw new AppError("No saved message to reset.", "not_found");
}

export interface QueueRow { invoice: InvoiceRow; suggested: ReminderKind; sentAt: string | null }

/** Factures à relancer maintenant : en retard, ou échues dans les 7 prochains jours. */
export async function reminderQueue(db: Db, userId: string, today = todayIso()): Promise<QueueRow[]> {
  const horizon = addDays(today, 7);
  const all: InvoiceRow[] = [];
  for (const status of ["overdue", "open", "partial"] as const) {
    const { rows } = await listInvoices(db, userId, { status, pageSize: 100, today });
    all.push(...rows.filter((r) => status === "overdue" || r.dueDate <= horizon));
  }
  const sent = await db.prepare("SELECT invoice_id AS id, kind, sent_at AS sentAt FROM reminders WHERE user_id = ?1 AND sent_at IS NOT NULL").bind(userId)
    .all<{ id: string; kind: string; sentAt: string }>();
  const sentMap = new Map(sent.results.map((s) => [`${s.id}:${s.kind}`, s.sentAt]));
  return all
    .map((invoice) => {
      const suggested = suggestKind(invoice.dueDate, today);
      return { invoice, suggested, sentAt: sentMap.get(`${invoice.id}:${suggested}`) ?? null };
    })
    .sort((a, b) => b.invoice.daysOverdue - a.invoice.daysOverdue || a.invoice.dueDate.localeCompare(b.invoice.dueDate));
}
