import { getPlatformProxy } from "wrangler";
import fs from "node:fs";
import path from "node:path";
import { ensureAccountRows } from "@/lib/session";

/** Base D1 locale vierge (en mémoire) avec TOUTES les migrations du dossier /migrations appliquées. */
export async function freshDb() {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: path.resolve("wrangler.jsonc"), persist: false });
  const db = proxy.env.DB;
  const dir = path.resolve("migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    const stmts = sql.split(";").map((s) => s.trim()).filter(Boolean);
    await db.batch(stmts.map((s) => db.prepare(s)));
  }
  return { db, dispose: () => proxy.dispose() };
}

let n = 0;
export async function makeUser(db: D1Database, label = "u") {
  const id = `${label}-${++n}-${crypto.randomUUID().slice(0, 8)}`;
  await db.prepare(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?1, ?2, ?3, 0, ?4, ?4)`)
    .bind(id, `User ${label}`, `${id}@test.example`, new Date().toISOString()).run();
  await ensureAccountRows(db, id);
  return id;
}

export const setPlan = (db: D1Database, userId: string, plan: string, status = "active") =>
  db.prepare("UPDATE subscriptions SET plan = ?2, status = ?3 WHERE user_id = ?1").bind(userId, plan, status).run();

export const invoiceInput = (clientId: string, over: Record<string, string> = {}) => ({
  clientId, number: "INV-1", issueDate: "2025-03-01", dueDate: "2025-03-31", currency: "USD", amount: "1000.00", notes: "", ...over,
});
