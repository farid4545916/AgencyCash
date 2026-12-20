import { AppError } from "./errors";

/**
 * Limiteur à fenêtre fixe, atomique (une seule requête SQL : pas de course possible).
 * Lève une AppError quand `max` essais sont dépassés dans la fenêtre.
 */
export async function rateLimit(db: D1Database, key: string, max: number, windowMs: number, now = Date.now()): Promise<void> {
  const row = await db
    .prepare(`INSERT INTO app_rate_limit (key, count, window_start) VALUES (?1, 1, ?2)
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN ?2 - window_start >= ?3 THEN 1 ELSE count + 1 END,
        window_start = CASE WHEN ?2 - window_start >= ?3 THEN ?2 ELSE window_start END
      RETURNING count`)
    .bind(key, now, windowMs).first<{ count: number }>();
  if (Math.random() < 0.02) {
    await db.prepare("DELETE FROM app_rate_limit WHERE window_start < ?1").bind(now - 86_400_000).run();
  }
  if ((row?.count ?? 0) > max) throw new AppError("Too many attempts. Wait a minute and try again.", "forbidden");
}

/** IP du client : cf-connecting-ip est posé par Cloudflare et non falsifiable ; x-forwarded-for sert au développement local. */
export function clientIp(h: Headers): string {
  return h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}
