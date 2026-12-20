import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getInvoice } from "@/services/invoices";
import { listInvoicePayments } from "@/services/payments";
import { formatMoney, centsToDecimal } from "@/lib/money";
import { formatDate, todayIso } from "@/lib/dates";
import { Notice, PageHead, StatusBadge, type SP } from "@/components/ui";
import { ActionForm, ConfirmButton, Field } from "@/components/forms";
import { noticeText } from "@/lib/notices";
import { addPaymentAction, deleteInvoiceAction, deletePaymentAction, setVoidedAction } from "@/app/actions";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(); const { id } = await params; const db = getDb();
  const i = await getInvoice(db, u.id, id).catch(() => null);
  if (!i) notFound();
  const pays = await listInvoicePayments(db, u.id, id);
  const m = (c: number) => formatMoney(c, i.currency);
  return (
    <>
      <PageHead title={`Invoice ${i.number}`} sub={<><Link href={`/clients/${i.clientId}`}>{i.clientName}</Link> · <StatusBadge status={i.status} /></>}>
        {!i.voided && i.balanceCents > 0 && <Link className="btn primary" href={`/invoices/${id}/reminders`}>Write reminder</Link>}
        <Link className="btn" href={`/invoices/${id}/edit`}>Edit</Link>
        <ConfirmButton action={setVoidedAction.bind(null, id, !i.voided)} label={i.voided ? "Restore" : "Void"} confirm={i.voided ? "Restore this invoice?" : "Void this invoice? It will no longer count toward what you're owed."} className="btn" />
        <ConfirmButton action={deleteInvoiceAction.bind(null, id)} label="Delete" confirm="Delete this invoice and its payments? This can't be undone." className="btn danger" />
      </PageHead>
      <Notice text={noticeText((await searchParams).notice)} />
      <div className="split">
        <div>
          <section className="panel">
            <div className="panel-head"><h2>Payments</h2><span className="muted small">{pays.length} recorded</span></div>
            {pays.length === 0 ? <p className="muted">No payments yet.</p> : (
              <div className="table-wrap"><table><thead><tr><th>Date</th><th>Method</th><th>Reference</th><th className="right">Amount</th><th /></tr></thead>
                <tbody>{pays.map((p) => <tr key={p.id}><td className="num">{formatDate(p.paidOn)}</td><td>{p.method || "—"}</td><td className="muted">{p.reference || "—"}</td><td className="right num">{m(p.amountCents)}</td>
                  <td className="right"><ConfirmButton action={deletePaymentAction.bind(null, p.id)} label="Remove" confirm="Remove this payment? The balance will increase." className="btn ghost sm" /></td></tr>)}</tbody></table></div>
            )}
          </section>
          {!i.voided && i.balanceCents > 0 && (
            <section className="panel">
              <div className="panel-head"><h2>Record a payment</h2><span className="muted small">Balance {m(i.balanceCents)}</span></div>
              <ActionForm action={addPaymentAction.bind(null, id)} submit="Record payment" className="form-narrow">
                <div className="grid2"><Field name="amount" label={`Amount (${i.currency})`} required inputMode="decimal" defaultValue={centsToDecimal(i.balanceCents)} hint="Leave the full balance, or enter a partial amount." /><Field name="paidOn" label="Date received" type="date" required defaultValue={todayIso()} /></div>
                <div className="grid2"><Field name="method" label="Method" placeholder="Bank transfer, card…" /><Field name="reference" label="Reference" /></div>
              </ActionForm>
            </section>
          )}
        </div>
        <section className="panel">
          <div className="panel-head"><h2>Summary</h2></div>
          <p className="muted small">Balance due</p><p className="hero-fig num" style={{ fontSize: "2rem", color: i.status === "overdue" ? "var(--bad)" : undefined }}>{m(i.balanceCents)}</p>
          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "16px 0" }} />
          <dl className="facts">
            <dt>Amount</dt><dd className="num">{m(i.amountCents)}</dd><dt>Paid</dt><dd className="num">{m(i.paidCents)}</dd>
            <dt>Issued</dt><dd>{formatDate(i.issueDate)}</dd><dt>Due</dt><dd>{formatDate(i.dueDate)}{i.daysOverdue > 0 && <span style={{ color: "var(--bad)" }}> · {i.daysOverdue} days late</span>}</dd>
            <dt>Notes</dt><dd style={{ whiteSpace: "pre-line" }}>{i.notes || "—"}</dd>
          </dl>
        </section>
      </div>
    </>
  );
}
