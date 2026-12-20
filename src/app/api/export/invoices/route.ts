import { getSessionUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { exportInvoicesCsv } from "@/services/invoices";
import { csvResponse } from "../csv-response";

export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  return csvResponse("agencycash-invoices.csv", () => exportInvoicesCsv(getDb(), user.id));
}
void AppError;
