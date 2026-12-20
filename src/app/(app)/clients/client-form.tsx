import Link from "next/link";
import { ActionForm, Field } from "@/components/forms";
import { saveClientAction } from "@/app/actions";
import type { ClientRow } from "@/services/clients";

export function ClientForm({ client }: { client?: ClientRow }) {
  const c = client;
  return (
    <ActionForm action={saveClientAction.bind(null, c?.id ?? null)} submit={c ? "Save changes" : "Add client"} className="form-narrow" secondary={<Link className="btn ghost" href={c ? `/clients/${c.id}` : "/clients"}>Cancel</Link>}>
      <Field name="name" label="Contact name" required defaultValue={c?.name} autoComplete="off" />
      <div className="grid2"><Field name="company" label="Company" defaultValue={c?.company} /><Field name="country" label="Country" defaultValue={c?.country} /></div>
      <div className="grid2"><Field name="email" label="Email" type="email" inputMode="email" defaultValue={c?.email} hint="Used in reminder greetings and copied messages." /><Field name="phone" label="Phone" type="tel" inputMode="tel" defaultValue={c?.phone} /></div>
      <Field name="address" label="Billing address" as="textarea" rows={3} defaultValue={c?.address} />
      <Field name="notes" label="Private notes" as="textarea" rows={3} defaultValue={c?.notes} hint="Only you can see these." />
    </ActionForm>
  );
}
