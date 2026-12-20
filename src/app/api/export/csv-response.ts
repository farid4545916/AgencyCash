import { AppError } from "@/lib/errors";

export async function csvResponse(filename: string, build: () => Promise<string>): Promise<Response> {
  try {
    return new Response(await build(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new Response(e.message, { status: e.code === "limit" ? 403 : 400 });
    throw e;
  }
}
