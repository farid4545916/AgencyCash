import { getCloudflareContext } from "@opennextjs/cloudflare";

export const getEnv = (): CloudflareEnv => getCloudflareContext().env;
export const getDb = (): D1Database => getEnv().DB;
