import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { reminderQueue } from "@/services/reminders";
import { REMINDER_KINDS } from "@/lib/reminders";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Empty, PageHead, StatusBadge } from "@/components/ui";

export const metadata = { title: "Reminders" };
export default async function Reminders() {
  const u = await requireUser(); const rows = await reminderQueue(getDb(), u.id);
  const label = Object.fromEntries(REMINDER_KINDS.map((k) => [k.kind, k.label]));
  return (
    <>
      <PageHead title="Reminders" sub="Overdue invoices and those due within 7 days, with the reminder that fits each one." />
      <div className="alert info">AgencyCash writes the message; you send it from your own e-mail. Mark it as sent to keep track.</div>
      {rows.length === 0 ? <Empty title="Nothing needs a reminder" text="No invoice is overdue or due in the next 7 days." /> : (
        <div className="table-wrap"><table><thead><tr><th>Invoice</th><th>Client</th><th>Due</th><th>Status</th><th>Suggested</th><th className="right">Balance</th><th /></tr></thead>
          <tbody>{rows.map(({ invoice: i, suggested, sentAt }) => (
            <tr key={i.id}><td><Link className="row-link" href={`/invoices/${i.id}`}>{i.number}</Link></td><td>{i.clientName}</td>
              <td className="num">{formatDate(i.dueDate)}{i.daysOverdue > 0 && <div className="small" style={{ color: "var(--bad)" }}>{i.daysOverdue}d late</div>}</td>
              <td><StatusBadge status={i.status} /></td>
              <td>{label[suggested]}{sentAt && <div className="small" style={{ color: "var(--ok)" }}>Sent {formatDate(sentAt.slice(0, 10))}</div>}</td>
              <td className="right num"><b>{formatMoney(i.balanceCents, i.currency)}</b></td>
              <td className="right"><Link className="btn sm primary" href={`/invoices/${i.id}/reminders`}>{sentAt ? "View" : "Write"}</Link></td></tr>))}</tbody></table></div>
      )}
    </>
  );
}
