import { requireUser } from "@/lib/session";
import { getDb, getEnv } from "@/lib/db";
import { getSubscription, getUsage } from "@/services/account";
import { BILLING_LIVE, PLANS, PLAN_ORDER, fmtLimit } from "@/lib/plans";
import { ConfirmButton } from "@/components/forms";
import { Notice, PageHead, type SP } from "@/components/ui";
import { noticeText } from "@/lib/notices";
import { switchPlanTestAction } from "@/app/actions";

export const metadata = { title: "Plans & usage" };
export default async function Billing({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(); const db = getDb();
  const [sub, usage] = await Promise.all([getSubscription(db, u.id), getUsage(db, u.id)]);
  const testSwitch = getEnv().ALLOW_TEST_PLAN_SWITCH === "true";
  const meter = (used: number, max: number | null) => max === null ? null : <div className="meter" role="progressbar" aria-valuenow={used} aria-valuemax={max}><i style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></div>;
  return (
    <>
      <PageHead title="Plans & usage" sub={`You're on the ${sub.plan.name} plan.`} />
      <Notice text={noticeText((await searchParams).notice)} />
      {!BILLING_LIVE && <div className="alert warn"><strong>Online billing isn't connected yet.</strong> You can't pay for a plan from AgencyCash today. Limits below are enforced by the server.{testSwitch && " This test environment lets you switch plans without payment to try each tier."}</div>}
      <section className="panel" style={{ marginBottom: 22 }}>
        <div className="grid2">
          <div><p className="muted small">Clients</p><p><b className="num">{usage.clients}</b> of {fmtLimit(sub.plan.maxClients)}</p>{meter(usage.clients, sub.plan.maxClients)}</div>
          <div><p className="muted small">Invoices</p><p><b className="num">{usage.invoices}</b> of {fmtLimit(sub.plan.maxInvoices)}</p>{meter(usage.invoices, sub.plan.maxInvoices)}</div>
        </div>
      </section>
      <div className="plans">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id]; const current = p.id === sub.plan.id;
          return (
            <div key={id} className={`plan${current ? " current" : ""}`}>
              <div><h3>{p.name}{current && <span className="pill gold" style={{ marginLeft: 8 }}>Current</span>}</h3><p className="muted small">{p.blurb}</p></div>
              <div className="price">${p.priceUsd}<small>{p.priceUsd ? " / month" : ""}</small></div>
              <ul><li>{fmtLimit(p.maxClients)} clients</li><li>{fmtLimit(p.maxInvoices)} invoices</li><li className={p.reportDetail ? "" : "no"}>Invoice-level reports</li><li className={p.csvImport ? "" : "no"}>CSV import</li><li className={p.csvExport ? "" : "no"}>CSV export</li><li className={p.savedReminders ? "" : "no"}>Save & track reminders</li></ul>
              {current ? <span className="btn" aria-disabled="true">Your plan</span> : BILLING_LIVE ? <span className="btn primary">Choose {p.name}</span> : <span className="btn" aria-disabled="true">Payment not available yet</span>}
              {testSwitch && !current && <ConfirmButton action={switchPlanTestAction.bind(null, id)} label={`Switch to ${p.name} (test mode)`} confirm={`Switch to ${p.name} in test mode? No payment is taken.`} className="btn ghost sm" />}
            </div>
          );
        })}
      </div>
    </>
  );
}
