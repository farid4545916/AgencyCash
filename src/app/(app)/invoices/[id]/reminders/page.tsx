import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getInvoiceReminders } from "@/services/reminders";
import { getSubscription } from "@/services/account";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Notice, PageHead, StatusBadge, type SP } from "@/components/ui";
import { ActionForm, ConfirmButton, Field } from "@/components/forms";
import { CopyFieldButton } from "@/components/client-bits";
import { noticeText } from "@/lib/notices";
import { resetReminderAction, saveReminderAction } from "@/app/actions";

export const metadata = { title: "Reminders" };
export default async function InvoiceReminders({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(); const { id } = await params; const db = getDb();
  const data = await getInvoiceReminders(db, u.id, id).catch(() => null);
  if (!data) notFound();
  const { plan } = await getSubscription(db, u.id);
  const { invoice: i } = data;
  return (
    <>
      <PageHead title={`Reminders for ${i.number}`} sub={<>{i.clientName} · {formatMoney(i.balanceCents, i.currency)} due {formatDate(i.dueDate)} · <StatusBadge status={i.status} /></>}>
        <Link className="btn" href={`/invoices/${id}`}>Back to invoice</Link>
      </PageHead>
      <Notice text={noticeText((await searchParams).notice)} />
      <div className="alert info">These messages are generated from templates (no AI service involved). Edit freely, copy, and send from your own e-mail.
        {!plan.savedReminders && <> Saving and tracking messages isn't included in the {plan.name} plan. <Link href="/billing">See plans</Link>.</>}</div>
      {data.reminders.map((r) => (
        <section key={r.kind} className={`stage${r.kind === data.suggested ? " suggested" : ""}`}>
          <div className="stage-head">
            <div><h2>{r.label}</h2><p className="muted small">{r.hint}</p></div>
            <div className="actions">{r.kind === data.suggested && <span className="pill gold">Suggested now</span>}{r.saved && <span className="pill">Edited & saved</span>}{r.sentAt && <span className="pill" style={{ color: "var(--ok)" }}>Sent {formatDate(r.sentAt.slice(0, 10))}</span>}</div>
          </div>
          <ActionForm action={saveReminderAction.bind(null, id)} submit="Save" pendingLabel="Saving…"
            secondary={<><button type="submit" name="intent" value="sent" className="btn">Save & mark as sent</button><CopyFieldButton fieldNames={["subject", "body"]} /></>}>
            <input type="hidden" name="kind" value={r.kind} />
            <Field name="subject" label="Subject" required defaultValue={r.subject} />
            <Field name="body" label="Message" as="textarea" rows={9} required defaultValue={r.body} />
          </ActionForm>
          {r.saved && <div style={{ marginTop: 10 }}><ConfirmButton action={resetReminderAction.bind(null, id, r.kind)} label="Reset to generated draft" confirm="Discard your saved version of this message?" className="btn ghost sm" /></div>}
        </section>
      ))}
    </>
  );
}
