import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { listClients } from "@/services/clients";
import { suggestInvoiceNumber } from "@/services/invoices";
import { getProfile } from "@/services/account";
import { Empty, PageHead, first, type SP } from "@/components/ui";
import { todayIso } from "@/lib/dates";
import { InvoiceForm } from "../invoice-form";

export const metadata = { title: "New invoice" };
export default async function NewInvoice({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(); const db = getDb();
  const [clients, number, profile] = await Promise.all([listClients(db, u.id), suggestInvoiceNumber(db, u.id), getProfile(db, u.id)]);
  if (clients.length === 0) return (<><PageHead title="New invoice" /><Empty title="Add a client first" text="Every invoice belongs to a client." cta={{ href: "/clients/new", label: "Add a client" }} /></>);
  return (<><PageHead title="New invoice" sub={<>Or <Link href="/invoices/import">import many from CSV</Link>.</>} />
    <InvoiceForm clients={clients} suggestedNumber={number} defaultClient={first((await searchParams).client)} defaultCurrency={profile.defaultCurrency} today={todayIso()} /></>);
}
