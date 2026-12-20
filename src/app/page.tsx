import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { Logo, AgingStrip } from "@/components/ui";
import { ThemeToggle } from "@/components/client-bits";
import { BILLING_LIVE, PLANS, PLAN_ORDER, fmtLimit } from "@/lib/plans";

const demo = [
  { key: "not_due", label: "Not yet due", count: 4, cents: 1_840_000 },
  { key: "d1_30", label: "1–30 days late", count: 3, cents: 720_000 },
  { key: "d31_60", label: "31–60 days late", count: 2, cents: 410_000 },
  { key: "d61_90", label: "61–90 days late", count: 1, cents: 180_000 },
  { key: "d90_plus", label: "Over 90 days late", count: 1, cents: 95_000 },
] as const;

export default async function Landing() {
  if (await getSessionUser()) redirect("/dashboard");
  return (
    <>
      <div className="top">
        <Link href="/" className="brand"><Logo />AgencyCash</Link>
        <div className="actions"><ThemeToggle /><Link className="btn ghost" href="/login">Sign in</Link><Link className="btn primary" href="/signup">Start free</Link></div>
      </div>
      <main className="lp">
        <div className="lp-hero">
          <div>
            <h1>Get paid faster. Stay in control.</h1>
            <p className="lead">AgencyCash shows you who owes you what, how late it is, and writes the right reminder for the moment. Made for web agencies, marketing studios, designers and freelancers.</p>
            <div className="actions"><Link className="btn primary" href="/signup">Create your free account</Link><a className="btn" href="#plans">See plans</a></div>
            <p className="muted small" style={{ marginTop: 14 }}>No card needed. Free plan includes 3 clients and 10 invoices.</p>
          </div>
          <div className="panel" aria-label="Example receivables overview">
            <p className="muted small">Example: outstanding</p>
            <p className="hero-fig">$32,450.00</p>
            <p className="muted small">across 11 open invoices</p>
            <AgingStrip buckets={demo.map((d) => ({ ...d }))} currency="USD" />
          </div>
        </div>
        <section>
          <h2>Everything between “sent” and “paid”</h2>
          <div className="feat">
            <div><h3>See what's late at a glance</h3><p className="muted">Statuses and aging buckets update on their own from due dates and payments. Nothing to maintain by hand.</p></div>
            <div><h3>Record part-payments exactly</h3><p className="muted">Partial or full payments, exact balances to the cent, and a full transaction history per invoice and per client.</p></div>
            <div><h3>Reminders that sound professional</h3><p className="muted">Five stages from a friendly heads-up to a final notice. Generated for each invoice, editable, ready to copy.</p></div>
            <div><h3>Reports your accountant can use</h3><p className="muted">Receivables aged 0, 1–30, 31–60, 61–90 and 90+ days, with CSV export. Import your existing invoices from CSV.</p></div>
            <div><h3>Your data stays yours</h3><p className="muted">Each account is isolated on the server. Passwords are hashed, sessions are HttpOnly, and every input is validated.</p></div>
            <div><h3>Built for several currencies</h3><p className="muted">USD, GBP, EUR, CAD, AUD and CHF. Totals are never mixed across currencies.</p></div>
          </div>
        </section>
        <section id="plans">
          <h2>Simple pricing</h2>
          <p className="muted">{BILLING_LIVE ? "Upgrade or downgrade any time." : "The Free plan is open now. Paid plans open as soon as online billing is connected."}</p>
          <div className="plans" style={{ marginTop: 22 }}>
            {PLAN_ORDER.map((id) => {
              const p = PLANS[id];
              return (
                <div className="plan" key={id}>
                  <div><h3>{p.name}</h3><p className="muted small">{p.blurb}</p></div>
                  <div className="price">{p.priceUsd === 0 ? "$0" : `$${p.priceUsd}`}<small>{p.priceUsd ? " / month" : ""}</small></div>
                  <ul>
                    <li>{fmtLimit(p.maxClients)} clients</li><li>{fmtLimit(p.maxInvoices)} invoices</li>
                    <li>Aging report</li>
                    <li className={p.reportDetail ? "" : "no"}>Invoice-level reports</li>
                    <li className={p.csvImport ? "" : "no"}>CSV import</li><li className={p.csvExport ? "" : "no"}>CSV export</li>
                    <li className={p.savedReminders ? "" : "no"}>Save & track reminders</li>
                  </ul>
                  {id === "free" ? <Link className="btn primary" href="/signup">Start free</Link> : <span className="btn" aria-disabled="true">{BILLING_LIVE ? "Choose plan" : "Available soon"}</span>}
                </div>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="site">© {new Date().getFullYear()} AgencyCash. AgencyCash records and reminds; it does not process payments or send e-mail on your behalf.</footer>
    </>
  );
}

export const dynamic = "force-dynamic";
