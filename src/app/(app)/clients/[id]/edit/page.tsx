import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getClient } from "@/services/clients";
import { ClientForm } from "../../client-form";
export const metadata = { title: "Edit client" };
export default async function EditClient({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser(); const { id } = await params;
  const c = await getClient(getDb(), u.id, id).catch(() => null);
  if (!c) notFound();
  return (<><PageHead title={`Edit ${c.name}`} /><ClientForm client={c} /></>);
}
