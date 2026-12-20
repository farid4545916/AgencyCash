import { notFound } from "next/navigation";
import { getDb, getEnv } from "@/lib/db";

export const metadata = { title: "Simulated outbox" };
export const dynamic = "force-dynamic";

/** Boîte d'envoi SIMULÉE. Aucun e-mail réel n'est envoyé. Désactivée si ENABLE_DEV_OUTBOX != "true". */
export default async function Outbox() {
  if (getEnv().ENABLE_DEV_OUTBOX !== "true") notFound();
  const rows = (await getDb().prepare("SELECT id, to_email, subject, link, created_at FROM dev_outbox ORDER BY created_at DESC LIMIT 20").all<{ id: string; to_email: string; subject: string; link: string; created_at: string }>()).results;
  return (
    <main className="lp" style={{ padding: "48px 0" }}>
      <h1>Simulated outbox</h1>
      <p className="alert warn" style={{ margin: "14px 0 22px" }}>Test environment only. No e-mail is actually sent; password reset links are listed here instead.</p>
      {rows.length === 0 ? <p className="muted">Nothing yet.</p> : (
        <div className="table-wrap"><table><thead><tr><th>To</th><th>Subject</th><th>Link</th><th>Created</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.to_email}</td><td>{r.subject}</td><td><a href={r.link}>Open reset link</a></td><td className="num">{r.created_at}</td></tr>)}</tbody></table></div>
      )}
    </main>
  );
}
