import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { centsToDecimal } from "@/lib/money";
import { computeStatus, balanceOf, type InvoiceStatus } from "@/lib/status";
import { daysBetween, todayIso } from "@/lib/dates";
import { invoiceSchema, parse } from "@/lib/validation";
import { parseCsv, toCsv } from "@/lib/csv";
import { assertCanAdd, assertFeature } from "./account";

type Db = D1Database;

export interface InvoiceRow {
  id: string; clientId: string; clientName: string; clientEmail: string; number: string;
  issueDate: string; dueDate: string; currency: string; amountCents: number; notes: string;
  voided: boolean; paidCents: number; balanceCents: number; status: InvoiceStatus; daysOverdue: number;
}

const PAID = "COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id), 0)";
const SELECT = `SELECT i.id, i.client_id AS clientId, c.name AS clientName, c.email AS clientEmail, i.number,
  i.issue_date AS issueDate, i.due_date AS dueDate, i.currency, i.amount_cents AS amountCents, i.notes,
  i.voided, ${PAID} AS paidCents
  FROM invoices i JOIN clients c ON c.id = i.client_id AND c.user_id = i.user_id`;

function mapRow(r: any, today: string): InvoiceRow {
  const voided = !!r.voided;
  const status = computeStatus({ amountCents: r.amountCents, paidCents: r.paidCents, dueDate: r.dueDate, voided }, today);
  return {
    ...r, voided, balanceCents: voided ? 0 : balanceOf(r.amountCents, r.paidCents), status,
    daysOverdue: status === "overdue" ? daysBetween(r.dueDate, today) : 0,
  };
}

/** Fragment SQL équivalent à computeStatus (le test d'intégration vérifie la cohérence). */
function statusWhere(status: InvoiceStatus): string {
  switch (status) {
    case "void": return "i.voided = 1";
    case "paid": return `i.voided = 0 AND ${PAID} >= i.amount_cents`;
    case "overdue": return `i.voided = 0 AND ${PAID} < i.amount_cents AND i.due_date < ?TODAY`;
    case "partial": return `i.voided = 0 AND ${PAID} > 0 AND ${PAID} < i.amount_cents AND i.due_date >= ?TODAY`;
    case "open": return `i.voided = 0 AND ${PAID} = 0 AND i.due_date >= ?TODAY`;
  }
}

export interface InvoiceFilter { status?: InvoiceStatus; clientId?: string; q?: string; page?: number; pageSize?: number; today?: string }

export async function listInvoices(db: Db, userId: string, f: InvoiceFilter = {}): Promise<{ rows: InvoiceRow[]; total: number; page: number; pageSize: number }> {
  const today = f.today ?? todayIso();
  const pageSize = Math.min(Math.max(f.pageSize ?? 25, 1), 100);
  const page = Math.max(f.page ?? 1, 1);
  const where = ["i.user_id = ?"]; const params: unknown[] = [userId];
  if (f.clientId) { where.push("i.client_id = ?"); params.push(f.clientId); }
  if (f.q?.trim()) {
    const like = `%${f.q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    where.push("(i.number LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')"); params.push(like, like);
  }
  const sw = f.status ? statusWhere(f.status) : null;
  if (sw) { where.push(`(${sw.replaceAll("?TODAY", "?")})`); for (let k = 0; k < (sw.match(/\?TODAY/g)?.length ?? 0); k++) params.push(today); }
  const w = where.join(" AND ");
  const [list, count] = await db.batch<any>([
    db.prepare(`${SELECT} WHERE ${w} ORDER BY i.due_date DESC, i.number DESC LIMIT ? OFFSET ?`).bind(...params, pageSize, (page - 1) * pageSize),
    db.prepare(`SELECT COUNT(*) AS n FROM invoices i JOIN clients c ON c.id = i.client_id WHERE ${w}`).bind(...params),
  ]);
  return { rows: (list.results as any[]).map((r) => mapRow(r, today)), total: count.results[0]?.n ?? 0, page, pageSize };
}

export async function getInvoice(db: Db, userId: string, id: string, today = todayIso()): Promise<InvoiceRow> {
  const r = await db.prepare(`${SELECT} WHERE i.id = ?1 AND i.user_id = ?2`).bind(id, userId).first<any>();
  if (!r) throw new AppError("Invoice not found.", "not_found");
  return mapRow(r, today);
}

async function assertOwnsClient(db: Db, userId: string, clientId: string) {
  const ok = await db.prepare("SELECT 1 AS ok FROM clients WHERE id = ?1 AND user_id = ?2").bind(clientId, userId).first();
  if (!ok) throw new AppError("Please fix the highlighted fields.", "validation", { clientId: "Choose one of your clients" });
}

const isUnique = (e: unknown) => String((e as Error)?.message ?? e).includes("UNIQUE constraint failed");

export async function createInvoice(db: Db, userId: string, raw: unknown): Promise<string> {
  const v = parse(invoiceSchema, raw);
  await assertOwnsClient(db, userId, v.clientId);
  await assertCanAdd(db, userId, "invoices");
  const id = newId();
  try {
    await db.prepare(`INSERT INTO invoices (id, user_id, client_id, number, issue_date, due_date, currency, amount_cents, notes)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`).bind(id, userId, v.clientId, v.number, v.issueDate, v.dueDate, v.currency, v.amount, v.notes).run();
  } catch (e) {
    if (isUnique(e)) throw new AppError("Please fix the highlighted fields.", "conflict", { number: "You already have an invoice with this number" });
    throw e;
  }
  return id;
}

export async function updateInvoice(db: Db, userId: string, id: string, raw: unknown): Promise<void> {
  const v = parse(invoiceSchema, raw);
  const cur = await getInvoice(db, userId, id);
  await assertOwnsClient(db, userId, v.clientId);
  if (v.amount < cur.paidCents) {
    throw new AppError("Please fix the highlighted fields.", "validation", { amount: "Amount can't be lower than the payments already recorded" });
  }
  try {
    await db.prepare(`UPDATE invoices SET client_id=?3, number=?4, issue_date=?5, due_date=?6, currency=?7, amount_cents=?8, notes=?9,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1 AND user_id=?2`)
      .bind(id, userId, v.clientId, v.number, v.issueDate, v.dueDate, v.currency, v.amount, v.notes).run();
  } catch (e) {
    if (isUnique(e)) throw new AppError("Please fix the highlighted fields.", "conflict", { number: "You already have an invoice with this number" });
    throw e;
  }
}

export async function setVoided(db: Db, userId: string, id: string, voided: boolean): Promise<void> {
  const r = await db.prepare("UPDATE invoices SET voided = ?3, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1 AND user_id = ?2")
    .bind(id, userId, voided ? 1 : 0).run();
  if (!r.meta.changes) throw new AppError("Invoice not found.", "not_found");
}

export async function deleteInvoice(db: Db, userId: string, id: string): Promise<void> {
  const r = await db.prepare("DELETE FROM invoices WHERE id = ?1 AND user_id = ?2").bind(id, userId).run();
  if (!r.meta.changes) throw new AppError("Invoice not found.", "not_found");
}

/** Propose le prochain numéro en incrémentant le dernier (INV-0009 → INV-0010). */
export async function suggestInvoiceNumber(db: Db, userId: string): Promise<string> {
  const last = await db.prepare("SELECT number FROM invoices WHERE user_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT 1").bind(userId).first<{ number: string }>();
  const m = last && /^(.*?)(\d+)$/.exec(last.number);
  if (!m) return "INV-0001";
  return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0");
}

// ---------------------------------------------------------------- CSV export

export async function exportInvoicesCsv(db: Db, userId: string, today = todayIso()): Promise<string> {
  await assertFeature(db, userId, "csvExport");
  const { rows } = await listInvoices(db, userId, { pageSize: 100, today }).then(async (first) => {
    const all = [...first.rows];
    for (let p = 2; (p - 1) * 100 < first.total; p++) all.push(...(await listInvoices(db, userId, { pageSize: 100, page: p, today })).rows);
    return { rows: all };
  });
  return toCsv(
    ["invoice_number", "client_name", "client_email", "issue_date", "due_date", "currency", "amount", "paid", "balance", "status", "notes"],
    rows.map((r) => [r.number, r.clientName, r.clientEmail, r.issueDate, r.dueDate, r.currency, centsToDecimal(r.amountCents), centsToDecimal(r.paidCents), centsToDecimal(r.balanceCents), r.status, r.notes]),
  );
}

// ---------------------------------------------------------------- CSV import

export const IMPORT_MAX_ROWS = 300;
export const IMPORT_TEMPLATE =
  "invoice_number,client_name,client_email,issue_date,due_date,currency,amount,notes\r\nINV-0001,Acme Studio,billing@acme.example,2025-01-05,2025-02-04,USD,1200.00,Website redesign\r\n";
const REQUIRED = ["invoice_number", "client_name", "issue_date", "due_date", "currency", "amount"];

export interface ImportReport {
  totalRows: number;
  errors: { line: number; messages: string[] }[];
  newClients: number;
  committed: boolean;
  createdInvoices: number;
}

/** Import atomique : si UNE ligne est invalide, rien n'est écrit. `commit:false` = simple vérification. */
export async function importInvoicesCsv(db: Db, userId: string, text: string, opts: { commit: boolean }): Promise<ImportReport> {
  await assertFeature(db, userId, "csvImport");
  let table: string[][];
  try { table = parseCsv(text); } catch (e) { throw new AppError((e as Error).message, "validation"); }
  if (table.length < 2) throw new AppError("The file has no data rows.", "validation");
  const header = table[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) throw new AppError(`Missing required column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`, "validation");
  const data = table.slice(1);
  if (data.length > IMPORT_MAX_ROWS) throw new AppError(`Import up to ${IMPORT_MAX_ROWS} rows at a time (this file has ${data.length}).`, "validation");
  const col = (row: string[], name: string) => (row[header.indexOf(name)] ?? "").trim();

  const [cl, inv] = await db.batch<any>([
    db.prepare("SELECT id, name FROM clients WHERE user_id = ?1").bind(userId),
    db.prepare("SELECT number FROM invoices WHERE user_id = ?1").bind(userId),
  ]);
  const clientIds = new Map<string, string>(cl.results.map((c: any) => [c.name.trim().toLowerCase(), c.id]));
  const existingNumbers = new Set<string>(inv.results.map((r: any) => r.number));
  const seen = new Set<string>();
  const newClientNames = new Map<string, { id: string; name: string; email: string }>();
  const toInsert: { clientKey: string; v: ReturnType<typeof invoiceSchema.parse> }[] = [];
  const errors: ImportReport["errors"] = [];

  data.forEach((row, idx) => {
    const line = idx + 2;
    const messages: string[] = [];
    const name = col(row, "client_name");
    if (!name) messages.push("client_name is required");
    const r = invoiceSchema.safeParse({
      clientId: "import", number: col(row, "invoice_number"), issueDate: col(row, "issue_date"), dueDate: col(row, "due_date"),
      currency: col(row, "currency").toUpperCase(), amount: col(row, "amount"), notes: col(row, "notes"),
    });
    if (!r.success) for (const i of r.error.issues) messages.push(`${String(i.path[0])}: ${i.message}`);
    const email = col(row, "client_email");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) messages.push("client_email: Enter a valid email address");
    if (r.success) {
      if (existingNumbers.has(r.data.number)) messages.push(`number ${r.data.number} already exists`);
      if (seen.has(r.data.number)) messages.push(`number ${r.data.number} is duplicated in this file`);
      seen.add(r.data.number);
    }
    if (messages.length) { errors.push({ line, messages }); return; }
    const key = name.toLowerCase();
    if (!clientIds.has(key) && !newClientNames.has(key)) newClientNames.set(key, { id: newId(), name, email });
    toInsert.push({ clientKey: key, v: (r as any).data });
  });

  const report: ImportReport = { totalRows: data.length, errors, newClients: newClientNames.size, committed: false, createdInvoices: 0 };
  if (errors.length || !opts.commit) return report;

  await assertCanAdd(db, userId, "clients", newClientNames.size);
  await assertCanAdd(db, userId, "invoices", toInsert.length);
  const stmts: D1PreparedStatement[] = [];
  for (const c of newClientNames.values())
    stmts.push(db.prepare("INSERT INTO clients (id, user_id, name, email) VALUES (?1,?2,?3,?4)").bind(c.id, userId, c.name, c.email));
  for (const { clientKey, v } of toInsert) {
    const clientId = clientIds.get(clientKey) ?? newClientNames.get(clientKey)!.id;
    stmts.push(db.prepare(`INSERT INTO invoices (id, user_id, client_id, number, issue_date, due_date, currency, amount_cents, notes)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`).bind(newId(), userId, clientId, v.number, v.issueDate, v.dueDate, v.currency, v.amount, v.notes));
  }
  await db.batch(stmts); // transaction implicite : tout ou rien
  return { ...report, committed: true, createdInvoices: toInsert.length };
}
