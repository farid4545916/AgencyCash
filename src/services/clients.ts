import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { clientSchema, parse, type ClientInput } from "@/lib/validation";
import { assertCanAdd } from "./account";

type Db = D1Database;

export interface ClientRow extends ClientInput { id: string; createdAt: string }
export interface ClientListRow extends ClientRow { invoiceCount: number; balances: Record<string, number> }

const COLS = `id, name, company, email, phone, address, country, notes, created_at AS createdAt`;

export async function listClients(db: Db, userId: string, q = ""): Promise<ClientListRow[]> {
  const like = `%${q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const [clients, counts, bal] = await db.batch<any>([
    db.prepare(`SELECT ${COLS} FROM clients WHERE user_id = ?1 AND (?2 = '%%' OR name LIKE ?2 ESCAPE '\\' OR company LIKE ?2 ESCAPE '\\' OR email LIKE ?2 ESCAPE '\\') ORDER BY name COLLATE NOCASE`).bind(userId, like),
    db.prepare("SELECT client_id AS id, COUNT(*) AS n FROM invoices WHERE user_id = ?1 GROUP BY client_id").bind(userId),
    db.prepare(`SELECT i.client_id AS id, i.currency, SUM(i.amount_cents - COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0)) AS due
                FROM invoices i WHERE i.user_id = ?1 AND i.voided = 0 GROUP BY i.client_id, i.currency`).bind(userId),
  ]);
  const n = new Map<string, number>(counts.results.map((r: any) => [r.id, r.n]));
  const balances = new Map<string, Record<string, number>>();
  for (const r of bal.results as any[]) {
    if (r.due > 0) balances.set(r.id, { ...(balances.get(r.id) ?? {}), [r.currency]: r.due });
  }
  return (clients.results as ClientRow[]).map((c) => ({ ...c, invoiceCount: n.get(c.id) ?? 0, balances: balances.get(c.id) ?? {} }));
}

export async function getClient(db: Db, userId: string, id: string): Promise<ClientRow> {
  const r = await db.prepare(`SELECT ${COLS} FROM clients WHERE id = ?1 AND user_id = ?2`).bind(id, userId).first<ClientRow>();
  if (!r) throw new AppError("Client not found.", "not_found");
  return r;
}

export async function createClient(db: Db, userId: string, raw: unknown): Promise<string> {
  const v = parse(clientSchema, raw);
  await assertCanAdd(db, userId, "clients");
  const id = newId();
  await db
    .prepare("INSERT INTO clients (id, user_id, name, company, email, phone, address, country, notes) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)")
    .bind(id, userId, v.name, v.company, v.email, v.phone, v.address, v.country, v.notes).run();
  return id;
}

export async function updateClient(db: Db, userId: string, id: string, raw: unknown): Promise<void> {
  const v = parse(clientSchema, raw);
  const r = await db
    .prepare(`UPDATE clients SET name=?3, company=?4, email=?5, phone=?6, address=?7, country=?8, notes=?9,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1 AND user_id = ?2`)
    .bind(id, userId, v.name, v.company, v.email, v.phone, v.address, v.country, v.notes).run();
  if (!r.meta.changes) throw new AppError("Client not found.", "not_found");
}

/** Supprime le client ET ses factures/paiements/relances (ON DELETE CASCADE). */
export async function deleteClient(db: Db, userId: string, id: string): Promise<void> {
  const r = await db.prepare("DELETE FROM clients WHERE id = ?1 AND user_id = ?2").bind(id, userId).run();
  if (!r.meta.changes) throw new AppError("Client not found.", "not_found");
}
