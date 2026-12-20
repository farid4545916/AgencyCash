import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { listPaymentHistory } from "@/services/payments";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Empty, PageHead } from "@/components/ui";

export const metadata = { title: "Payments" };
export default async function Payments() {
  const u = await requireUser(); const rows = await listPaymentHistory(getDb(), u.id, 200);
  return (
    <>
      <PageHead title="Payments" sub="Every payment you've recorded, newest first. Record new ones from an invoice." />
      {rows.length === 0 ? <Empty title="No payments yet" text="Open an invoice and record a full or partial payment." cta={{ href: "/invoices", label: "Go to invoices" }} /> : (
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>Invoice</th><th>Client</th><th>Method</th><th>Reference</th><th className="right">Amount</th></tr></thead>
          <tbody>{rows.map((p) => <tr key={p.id}><td className="num">{formatDate(p.paidOn)}</td><td><Link className="row-link" href={`/invoices/${p.invoiceId}`}>{p.invoiceNumber}</Link></td><td>{p.clientName}</td><td>{p.method || "—"}</td><td className="muted">{p.reference || "—"}</td><td className="right num"><b>{formatMoney(p.amountCents, p.currency)}</b></td></tr>)}</tbody></table></div>
      )}
    </>
  );
}
