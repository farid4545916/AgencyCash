import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { formatMoney } from "@/lib/money";
import { paymentSchema, parse } from "@/lib/validation";
import { getInvoice } from "./invoices";

type Db = D1Database;

export interface PaymentRow {
  id: string; invoiceId: string; amountCents: number; paidOn: string; method: string; reference: string; createdAt: string;
}
export interface PaymentHistoryRow extends PaymentRow { invoiceNumber: string; clientName: string; currency: string }

export async function listInvoicePayments(db: Db, userId: string, invoiceId: string): Promise<PaymentRow[]> {
  const r = await db.prepare(`SELECT id, invoice_id AS invoiceId, amount_cents AS amountCents, paid_on AS paidOn, method, reference, created_at AS createdAt
    FROM payments WHERE invoice_id = ?1 AND user_id = ?2 ORDER BY paid_on DESC, created_at DESC`).bind(invoiceId, userId).all<PaymentRow>();
  return r.results;
}

export async function listPaymentHistory(db: Db, userId: string, limit = 100): Promise<PaymentHistoryRow[]> {
  const r = await db.prepare(`SELECT p.id, p.invoice_id AS invoiceId, p.amount_cents AS amountCents, p.paid_on AS paidOn, p.method, p.reference,
      p.created_at AS createdAt, i.number AS invoiceNumber, c.name AS clientName, i.currency
    FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN clients c ON c.id = i.client_id
    WHERE p.user_id = ?1 ORDER BY p.paid_on DESC, p.created_at DESC LIMIT ?2`).bind(userId, limit).all<PaymentHistoryRow>();
  return r.results;
}

/**
 * Enregistre un paiement complet ou partiel. Le contrôle "pas de sur-paiement"
 * est fait DANS la requête d'insertion (atomique) pour résister aux doubles envois.
 */
export async function addPayment(db: Db, userId: string, invoiceId: string, raw: unknown): Promise<string> {
  const v = parse(paymentSchema, raw);
  const inv = await getInvoice(db, userId, invoiceId);
  if (inv.voided) throw new AppError("This invoice is void. Restore it before recording a payment.", "conflict");
  const id = newId();
  const r = await db.prepare(`INSERT INTO payments (id, user_id, invoice_id, amount_cents, paid_on, method, reference)
    SELECT ?1, ?2, i.id, ?4, ?5, ?6, ?7 FROM invoices i
    WHERE i.id = ?3 AND i.user_id = ?2 AND i.voided = 0
      AND COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0) + ?4 <= i.amount_cents`)
    .bind(id, userId, invoiceId, v.amount, v.paidOn, v.method, v.reference).run();
  if (!r.meta.changes) {
    const fresh = await getInvoice(db, userId, invoiceId);
    throw new AppError("Please fix the highlighted fields.", "validation", {
      amount: `Amount exceeds the balance due (${formatMoney(fresh.balanceCents, fresh.currency)})`,
    });
  }
  return id;
}

export async function deletePayment(db: Db, userId: string, paymentId: string): Promise<string> {
  const row = await db.prepare("SELECT invoice_id AS invoiceId FROM payments WHERE id = ?1 AND user_id = ?2").bind(paymentId, userId).first<{ invoiceId: string }>();
  if (!row) throw new AppError("Payment not found.", "not_found");
  await db.prepare("DELETE FROM payments WHERE id = ?1 AND user_id = ?2").bind(paymentId, userId).run();
  return row.invoiceId;
}
