import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/session";
import { ClientForm } from "../client-form";
export const metadata = { title: "Add client" };
export default async function NewClient() { await requireUser(); return (<><PageHead title="Add client" /><ClientForm /></>); }
