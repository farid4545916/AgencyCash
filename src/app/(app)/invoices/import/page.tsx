import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getSubscription } from "@/services/account";
import { IMPORT_MAX_ROWS } from "@/services/invoices";
import { PageHead } from "@/components/ui";
import { ImportForm } from "./import-form";

export const metadata = { title: "Import invoices" };
export default async function ImportPage() {
  const u = await requireUser(); const { plan } = await getSubscription(getDb(), u.id);
  return (
    <>
      <PageHead title="Import invoices from CSV" sub={`Up to ${IMPORT_MAX_ROWS} rows per file. All rows are checked first; if any row is invalid, nothing is imported.`} />
      {!plan.csvImport ? (
        <div className="alert warn">CSV import isn't included in the {plan.name} plan. <Link href="/billing">See plans</Link></div>
      ) : (
        <div className="split">
          <section className="panel"><ImportForm /></section>
          <section className="panel">
            <h2 style={{ marginBottom: 10 }}>File format</h2>
            <p className="muted small" style={{ marginBottom: 10 }}>First row = column names. Dates as <b>YYYY-MM-DD</b>. Clients are matched by name (case-insensitive) and created if new.</p>
            <p className="small"><b>Required:</b> invoice_number, client_name, issue_date, due_date, currency, amount<br /><b>Optional:</b> client_email, notes</p>
            <p style={{ marginTop: 14 }}><a className="btn sm" href="/api/templates/invoice-import">Download template</a></p>
          </section>
        </div>
      )}
    </>
  );
}
