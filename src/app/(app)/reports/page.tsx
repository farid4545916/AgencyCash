import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { agingReport } from "@/services/reports";
import { getSubscription } from "@/services/account";
import { BUCKETS } from "@/lib/status";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { AgingStrip, Empty, PageHead } from "@/components/ui";

export const metadata = { title: "Reports" };
export default async function Reports() {
  const u = await requireUser(); const db = getDb();
  const [report, { plan }] = await Promise.all([agingReport(db, u.id), getSubscription(db, u.id)]);
  return (
    <>
      <PageHead title="Receivables aging" sub="Open balances grouped by how late they are. Currencies are never added together.">
        {plan.csvExport ? <a className="btn primary" href="/api/export/aging">Export CSV</a> : <Link className="btn" href="/billing">Unlock CSV export</Link>}
      </PageHead>
      {!plan.reportDetail && <div className="alert info">Invoice-level detail is part of paid plans. <Link href="/billing">See plans</Link></div>}
      {report.length === 0 ? <Empty title="No open balances" text="Everything is paid, or you haven't added invoices yet." cta={{ href: "/invoices/new", label: "New invoice" }} /> : report.map((c) => (
        <section className="panel" key={c.currency}>
          <div className="panel-head"><h2>{c.currency}</h2><b className="num">{formatMoney(c.totalCents, c.currency)} outstanding</b></div>
          <AgingStrip buckets={c.buckets} currency={c.currency} />
          {plan.reportDetail && BUCKETS.map((b) => {
            const rows = c.rows.filter((r) => r.bucket === b.key);
            return rows.length === 0 ? null : (
              <div key={b.key} style={{ marginTop: 22 }}><h3 style={{ marginBottom: 8 }}>{b.label}</h3>
                <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Client</th><th>Due</th><th className="right">Days late</th><th className="right">Balance</th></tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.id}><td><Link className="row-link" href={`/invoices/${r.id}`}>{r.number}</Link></td><td>{r.clientName}</td><td className="num">{formatDate(r.dueDate)}</td><td className="right num">{r.daysOverdue || "—"}</td><td className="right num">{formatMoney(r.balanceCents, c.currency)}</td></tr>)}</tbody></table></div></div>
            );
          })}
        </section>
      ))}
    </>
  );
}
