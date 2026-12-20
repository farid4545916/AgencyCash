import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { D1Dialect } from "kysely-d1";
import { newId } from "./ids";
import { hashPassword, verifyPassword } from "./password";
import { getEnv } from "./db";

interface AuthEnv {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  ENABLE_DEV_OUTBOX?: string;
}

/** Fabrique l'instance d'authentification pour un environnement donné (réutilisable dans les tests). */
export function createAuth(env: AuthEnv, opts: { withNextCookies?: boolean } = {}) {
  return betterAuth({
    appName: "AgencyCash",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [env.BETTER_AUTH_URL],
    database: { dialect: new D1Dialect({ database: env.DB }), type: "sqlite" },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      requireEmailVerification: false,
      password: { hash: hashPassword, verify: verifyPassword },
      resetPasswordTokenExpiresIn: 60 * 60,
      // MVP : AUCUN e-mail n'est envoyé. Le lien est écrit dans la boîte simulée.
      sendResetPassword: async ({ user, url }) => {
        if (env.ENABLE_DEV_OUTBOX !== "true") {
          console.warn("Password reset requested but e-mail delivery is not configured.");
          return;
        }
        await env.DB.prepare("INSERT INTO dev_outbox (id, to_email, subject, link) VALUES (?1, ?2, ?3, ?4)")
          .bind(newId(), user.email, "Reset your AgencyCash password", url)
          .run();
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
      database: { generateId: () => newId() },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    plugins: opts.withNextCookies === false ? [] : [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let cached: { db: D1Database; auth: Auth } | null = null;

/** Instance liée à l'environnement Cloudflare de la requête courante. */
export function getAuth(): Auth {
  const env = getEnv();
  if (!cached || cached.db !== env.DB) cached = { db: env.DB, auth: createAuth(env) };
  return cached.auth;
}
