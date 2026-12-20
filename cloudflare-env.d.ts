// Types des bindings Cloudflare (équivalent simplifié de `wrangler types`).
interface CloudflareEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  WORKER_SELF_REFERENCE: Fetcher;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  APP_ENV?: string;
  ENABLE_DEV_OUTBOX?: string;
  ALLOW_TEST_PLAN_SWITCH?: string;
}
