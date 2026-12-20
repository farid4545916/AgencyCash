import { getSessionUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { exportAgingCsv } from "@/services/reports";
import { csvResponse } from "../csv-response";

export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  return csvResponse("agencycash-aging.csv", () => exportAgingCsv(getDb(), user.id));
}
