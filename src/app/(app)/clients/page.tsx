import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { listClients } from "@/services/clients";
import { formatMoney } from "@/lib/money";
import { Empty, Notice, PageHead, first, type SP } from "@/components/ui";
import { noticeText } from "@/lib/notices";

export const metadata = { title: "Clients" };
export default async function Clients({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(); const sp = await searchParams; const q = first(sp.q) ?? "";
  const rows = await listClients(getDb(), u.id, q);
  return (
    <>
      <PageHead title="Clients" sub="Who you invoice, and what each one still owes."><Link className="btn primary" href="/clients/new">Add client</Link></PageHead>
      <Notice text={noticeText(sp.notice)} />
      <form className="filters" role="search"><input className="input" style={{ maxWidth: 320 }} name="q" defaultValue={q} placeholder="Search name, company or email" aria-label="Search clients" /><button className="btn">Search</button></form>
      {rows.length === 0 ? <Empty title={q ? "No clients match" : "No clients yet"} text={q ? "Try a different search." : "Add the clients you invoice to start tracking payments."} cta={q ? undefined : { href: "/clients/new", label: "Add your first client" }} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Client</th><th>Email</th><th className="right">Invoices</th><th className="right">Balance due</th></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id}>
              <td><Link className="row-link" href={`/clients/${c.id}`}>{c.name}</Link>{c.company && <div className="muted small">{c.company}</div>}</td>
              <td className="muted">{c.email || "—"}</td><td className="right num">{c.invoiceCount}</td>
              <td className="right num">{Object.keys(c.balances).length === 0 ? <span className="muted">—</span> : Object.entries(c.balances).map(([cur, v]) => <div key={cur}>{formatMoney(v, cur)}</div>)}</td>
            </tr>))}</tbody>
        </table></div>
      )}
    </>
  );
}
