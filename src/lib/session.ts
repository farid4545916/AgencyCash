import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { getDb } from "./db";

export interface SessionUser { id: string; name: string; email: string }

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email } = session.user;
  return { id, name, email };
}

/** Autorisation côté serveur : à appeler en tête de chaque page/action protégée. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  await ensureAccountRows(getDb(), user.id);
  return user;
}

/** Crée (idempotent) le profil et l'abonnement FREE d'un utilisateur. */
export async function ensureAccountRows(db: D1Database, userId: string): Promise<void> {
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO profiles (user_id) VALUES (?1)").bind(userId),
    db.prepare("INSERT OR IGNORE INTO subscriptions (user_id) VALUES (?1)").bind(userId),
  ]);
}
