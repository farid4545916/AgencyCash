import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { listClients } from "@/services/clients";
import { getInvoice } from "@/services/invoices";
import { PageHead } from "@/components/ui";
import { todayIso } from "@/lib/dates";
import { InvoiceForm } from "../../invoice-form";

export const metadata = { title: "Edit invoice" };
export default async function EditInvoice({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(); const { id } = await params; const db = getDb();
  const inv = await getInvoice(db, u.id, id).catch(() => null);
  if (!inv) notFound();
  return (<><PageHead title={`Edit ${inv.number}`} /><InvoiceForm invoice={inv} clients={await listClients(db, u.id)} defaultCurrency={inv.currency} today={todayIso()} /></>);
}
