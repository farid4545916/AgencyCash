import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getProfile } from "@/services/account";
import { ActionForm, Field, SelectField } from "@/components/forms";
import { Notice, PageHead, type SP } from "@/components/ui";
import { CURRENCIES } from "@/lib/money";
import { noticeText } from "@/lib/notices";
import { updateProfileAction } from "@/app/actions";

export const metadata = { title: "Settings" };
export default async function Settings({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(); const p = await getProfile(getDb(), u.id);
  return (
    <>
      <PageHead title="Settings" sub="Used to sign your reminders and pre-fill new invoices." />
      <Notice text={noticeText((await searchParams).notice)} />
      <ActionForm action={updateProfileAction} submit="Save settings" className="form-narrow">
        <Field name="businessName" label="Business name" defaultValue={p.businessName} />
        <Field name="senderName" label="Your name (reminder signature)" defaultValue={p.senderName} />
        <SelectField name="defaultCurrency" label="Default currency" defaultValue={p.defaultCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
      </ActionForm>
      <section className="panel form-narrow" style={{ marginTop: 28 }}><h2 style={{ marginBottom: 8 }}>Account</h2><dl className="facts"><dt>Name</dt><dd>{u.name}</dd><dt>Email</dt><dd>{u.email}</dd></dl></section>
    </>
  );
}
