import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { listInvoices } from "@/services/invoices";
import { getSubscription } from "@/services/account";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Empty, Notice, PageHead, StatusBadge, first, type SP } from "@/components/ui";
import { noticeText } from "@/lib/notices";
import { STATUS_LABEL, type InvoiceStatus } from "@/lib/status";

export const metadata = { title: "Invoices" };
const STATUSES = Object.keys(STATUS_LABEL) as InvoiceStatus[];

export default async function Invoices({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(); const sp = await searchParams; const db = getDb();
  const status = STATUSES.find((s) => s === first(sp.status)); const q = first(sp.q) ?? ""; const page = Math.max(Number(first(sp.page)) || 1, 1);
  const [{ rows, total, pageSize }, { plan }] = await Promise.all([listInvoices(db, u.id, { status, q, page }), getSubscription(db, u.id)]);
  const qs = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ status, q: q || undefined, ...o })) if (v) p.set(k, v); const s = p.toString(); return `/invoices${s ? `?${s}` : ""}`; };
  const imported = first(sp.imported);
  return (
    <>
      <PageHead title="Invoices" sub="Statuses update automatically from due dates and payments.">
        {plan.csvExport ? <a className="btn" href="/api/export/invoices">Export CSV</a> : null}
        <Link className="btn" href="/invoices/import">Import CSV</Link><Link className="btn primary" href="/invoices/new">New invoice</Link>
      </PageHead>
      <Notice text={noticeText(sp.notice) ?? (imported && /^\d+$/.test(imported) ? `Imported ${imported} invoice${imported === "1" ? "" : "s"}.` : undefined)} />
      <div className="filters">
        <div className="chips" role="group" aria-label="Filter by status">
          <Link className="chip" href={qs({ status: undefined })} aria-current={!status}>All</Link>
          {STATUSES.map((s) => <Link key={s} className="chip" href={qs({ status: s })} aria-current={status === s}>{STATUS_LABEL[s]}</Link>)}
        </div>
        <form role="search" className="actions">{status && <input type="hidden" name="status" value={status} />}<input className="input" style={{ width: 240 }} name="q" defaultValue={q} placeholder="Search number or client" aria-label="Search invoices" /><button className="btn">Search</button></form>
      </div>
      {rows.length === 0 ? <Empty title={status || q ? "No invoices match" : "No invoices yet"} text={status || q ? "Try another filter." : "Create an invoice or import several from CSV."} cta={status || q ? undefined : { href: "/invoices/new", label: "Create an invoice" }} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Number</th><th>Client</th><th>Issued</th><th>Due</th><th>Status</th><th className="right">Amount</th><th className="right">Balance</th></tr></thead>
          <tbody>{rows.map((i) => (
            <tr key={i.id}>
              <td><Link className="row-link" href={`/invoices/${i.id}`}>{i.number}</Link></td><td>{i.clientName}</td>
              <td className="num muted">{formatDate(i.issueDate)}</td><td className="num">{formatDate(i.dueDate)}{i.daysOverdue > 0 && <div className="small" style={{ color: "var(--bad)" }}>{i.daysOverdue}d late</div>}</td>
              <td><StatusBadge status={i.status} /></td><td className="right num">{formatMoney(i.amountCents, i.currency)}</td><td className="right num"><b>{formatMoney(i.balanceCents, i.currency)}</b></td>
            </tr>))}</tbody>
        </table></div>
      )}
      {total > pageSize && (
        <div className="pager"><span className="muted small">Page {page} of {Math.ceil(total / pageSize)} · {total} invoices</span>
          <span className="actions">{page > 1 && <Link className="btn sm" href={qs({ page: String(page - 1) })}>Previous</Link>}{page * pageSize < total && <Link className="btn sm" href={qs({ page: String(page + 1) })}>Next</Link>}</span></div>
      )}
    </>
  );
}
