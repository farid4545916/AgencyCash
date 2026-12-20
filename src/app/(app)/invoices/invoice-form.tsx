import Link from "next/link";
import { ActionForm, Field, SelectField } from "@/components/forms";
import { saveInvoiceAction } from "@/app/actions";
import { CURRENCIES, centsToDecimal } from "@/lib/money";
import type { InvoiceRow } from "@/services/invoices";

export function InvoiceForm({ invoice, clients, suggestedNumber, defaultClient, defaultCurrency, today }: {
  invoice?: InvoiceRow; clients: { id: string; name: string }[]; suggestedNumber?: string; defaultClient?: string; defaultCurrency: string; today: string;
}) {
  const i = invoice;
  return (
    <ActionForm action={saveInvoiceAction.bind(null, i?.id ?? null)} submit={i ? "Save changes" : "Create invoice"} className="form-narrow" secondary={<Link className="btn ghost" href={i ? `/invoices/${i.id}` : "/invoices"}>Cancel</Link>}>
      <div className="grid2">
        <SelectField name="clientId" label="Client" defaultValue={i?.clientId ?? defaultClient ?? ""} placeholder="Choose a client…" options={clients.map((c) => ({ value: c.id, label: c.name }))} />
        <Field name="number" label="Invoice number" required defaultValue={i?.number ?? suggestedNumber} />
      </div>
      <div className="grid2"><Field name="issueDate" label="Issue date" type="date" required defaultValue={i?.issueDate ?? today} /><Field name="dueDate" label="Due date" type="date" required defaultValue={i?.dueDate} /></div>
      <div className="grid2">
        <Field name="amount" label="Amount" required inputMode="decimal" defaultValue={i ? centsToDecimal(i.amountCents) : ""} placeholder="0.00" hint="Up to 2 decimals. Example: 1,250.00" />
        <SelectField name="currency" label="Currency" defaultValue={i?.currency ?? defaultCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
      </div>
      <Field name="notes" label="Notes" as="textarea" rows={3} defaultValue={i?.notes} hint="Only you can see these." />
    </ActionForm>
  );
}
