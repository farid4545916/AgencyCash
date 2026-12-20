import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getClient, listClients } from "@/services/clients";
import { listInvoices } from "@/services/invoices";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Empty, Notice, PageHead, StatusBadge, type SP } from "@/components/ui";
import { ConfirmButton } from "@/components/forms";
import { noticeText } from "@/lib/notices";
import { deleteClientAction } from "@/app/actions";

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(); const { id } = await params; const db = getDb();
  const c = await getClient(db, u.id, id).catch(() => null);
  if (!c) notFound();
  const [{ rows }, listing] = await Promise.all([listInvoices(db, u.id, { clientId: id, pageSize: 100 }), listClients(db, u.id)]);
  const balances = listing.find((x) => x.id === id)?.balances ?? {};
  return (
    <>
      <PageHead title={c.name} sub={c.company}>
        <Link className="btn primary" href={`/invoices/new?client=${id}`}>New invoice</Link><Link className="btn" href={`/clients/${id}/edit`}>Edit</Link>
        <ConfirmButton action={deleteClientAction.bind(null, id)} label="Delete" confirm={`Delete ${c.name} and their ${rows.length} invoice(s), payments and reminders? This can't be undone.`} className="btn danger" />
      </PageHead>
      <Notice text={noticeText((await searchParams).notice)} />
      <div className="split">
        <section className="panel">
          <div className="panel-head"><h2>Invoices</h2></div>
          {rows.length === 0 ? <Empty title="No invoices yet" text="Create the first invoice for this client." cta={{ href: `/invoices/new?client=${id}`, label: "New invoice" }} /> : (
            <div className="table-wrap"><table><thead><tr><th>Number</th><th>Due</th><th>Status</th><th className="right">Balance</th></tr></thead>
              <tbody>{rows.map((i) => <tr key={i.id}><td><Link className="row-link" href={`/invoices/${i.id}`}>{i.number}</Link></td><td className="num">{formatDate(i.dueDate)}</td><td><StatusBadge status={i.status} /></td><td className="right num">{formatMoney(i.balanceCents, i.currency)}</td></tr>)}</tbody></table></div>
          )}
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Balance due</h2></div>
          {Object.keys(balances).length === 0 ? <p className="muted">Nothing owed.</p> : Object.entries(balances).map(([cur, v]) => <p key={cur} className="hero-fig num" style={{ fontSize: "1.8rem" }}>{formatMoney(v, cur)}</p>)}
          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
          <dl className="facts">
            <dt>Email</dt><dd>{c.email || "—"}</dd><dt>Phone</dt><dd>{c.phone || "—"}</dd><dt>Country</dt><dd>{c.country || "—"}</dd>
            <dt>Address</dt><dd style={{ whiteSpace: "pre-line" }}>{c.address || "—"}</dd><dt>Notes</dt><dd style={{ whiteSpace: "pre-line" }}>{c.notes || "—"}</dd>
          </dl>
        </section>
      </div>
    </>
  );
}
