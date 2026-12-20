import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getProfile, getUsage, getSubscription } from "@/services/account";
import { dashboard } from "@/services/reports";
import { AgingStrip, Empty, MonthlyBars, PageHead, StatusBadge, first, type SP } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const user = await requireUser(); const db = getDb();
  const [profile, usage, sub] = await Promise.all([getProfile(db, user.id), getUsage(db, user.id), getSubscription(db, user.id)]);
  const d = await dashboard(db, user.id, { currency: first((await searchParams).cur), defaultCurrency: profile.defaultCurrency });
  const m = (c: number) => formatMoney(c, d.currency);

  if (usage.invoices === 0) {
    return (
      <>
        <PageHead title={`Welcome, ${user.name.split(" ")[0]}`} sub="Add your first client and invoice to see what you're owed." />
        <Empty title="Nothing to track yet" text="Start with a client, then add an invoice, or import several from a CSV file." cta={{ href: usage.clients ? "/invoices/new" : "/clients/new", label: usage.clients ? "Add an invoice" : "Add a client" }} />
      </>
    );
  }
  return (
    <>
      <PageHead title="Dashboard" sub="What you're owed, how late it is, and what came in.">
        <Link className="btn" href="/reminders">Reminders due</Link><Link className="btn primary" href="/invoices/new">New invoice</Link>
      </PageHead>
      {d.currencies.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Currency">
          {d.currencies.map((c) => <Link key={c} className="tab" href={`/dashboard?cur=${c}`} aria-current={c === d.currency}>{c}</Link>)}
        </div>
      )}
      <section className="panel hero" aria-label="Outstanding receivables">
        <p className="muted">Outstanding · {d.outstandingCount} open invoice{d.outstandingCount === 1 ? "" : "s"}</p>
        <p className="hero-fig num">{m(d.outstandingCents)}</p>
        <AgingStrip buckets={d.aging} currency={d.currency} />
      </section>
      <section className="kpis" aria-label="Key figures">
        <div><span className="muted small">Overdue</span><div className="v num" style={{ color: d.overdueCents ? "var(--bad)" : undefined }}>{m(d.overdueCents)}</div><span className="muted small">{d.overdueCount} invoice{d.overdueCount === 1 ? "" : "s"}</span></div>
        <div><span className="muted small">Due in the next 30 days</span><div className="v num">{m(d.upcomingCents)}</div><span className="muted small">{d.upcomingCount} invoice{d.upcomingCount === 1 ? "" : "s"}</span></div>
        <div><span className="muted small">Received this month</span><div className="v num" style={{ color: "var(--ok)" }}>{m(d.receivedMonthCents)}</div></div>
        <div><span className="muted small">Received, last 30 days</span><div className="v num">{m(d.received30Cents)}</div></div>
      </section>
      <div className="split">
        <div>
          <section className="panel">
            <div className="panel-head"><h2>Most overdue</h2><Link className="small" href="/invoices?status=overdue">View all</Link></div>
            {d.topOverdue.length === 0 ? <p className="muted">Nothing is overdue. Nicely done.</p> : (
              <ul className="list">{d.topOverdue.map((i) => (
                <li key={i.id}><span><Link className="row-link" href={`/invoices/${i.id}`}><b>{i.number}</b></Link> · {i.clientName}<br /><span className="muted small">Due {formatDate(i.dueDate)} · {i.daysOverdue} days late</span></span>
                  <span className="right"><b className="num">{m(i.balanceCents)}</b><br /><Link className="small" href={`/invoices/${i.id}/reminders`}>Write reminder</Link></span></li>
              ))}</ul>
            )}
          </section>
          <section className="panel"><div className="panel-head"><h2>Payments received</h2><span className="muted small">Last 6 months</span></div><MonthlyBars data={d.monthly} currency={d.currency} /></section>
        </div>
        <div>
          <section className="panel">
            <div className="panel-head"><h2>Late-payment watch</h2></div>
            {d.lateWatch.length === 0 ? <p className="muted small">Once clients have two or more paid invoices, those who usually pay late show up here.</p> : (
              <ul className="list">{d.lateWatch.map((w) => (
                <li key={w.clientId}><span><Link className="row-link" href={`/clients/${w.clientId}`}>{w.clientName}</Link><br /><span className="muted small">Pays about {w.avgDelayDays} days late on average ({w.paidInvoices} paid invoices)</span></span>{w.overdueNow > 0 && <span className="badge overdue">{w.overdueNow} overdue</span>}</li>
              ))}</ul>
            )}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Recent payments</h2><Link className="small" href="/payments">History</Link></div>
            {d.recentPayments.length === 0 ? <p className="muted small">No payments recorded yet.</p> : (
              <ul className="list">{d.recentPayments.map((p) => (
                <li key={p.id}><span><Link className="row-link" href={`/invoices/${p.invoiceId}`}>{p.invoiceNumber}</Link> · {p.clientName}<br /><span className="muted small">{formatDate(p.paidOn)}</span></span><b className="num" style={{ color: "var(--ok)" }}>{m(p.amountCents)}</b></li>
              ))}</ul>
            )}
          </section>
          {sub.plan.maxInvoices !== null && usage.invoices >= sub.plan.maxInvoices * 0.8 && (
            <div className="alert warn">You've used {usage.invoices} of {sub.plan.maxInvoices} invoices on the {sub.plan.name} plan. <Link href="/billing">See plans</Link></div>
          )}
        </div>
      </div>
    </>
  );
}
