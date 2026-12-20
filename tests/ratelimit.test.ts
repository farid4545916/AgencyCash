import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { freshDb } from "./helpers";
import { rateLimit, clientIp } from "@/lib/ratelimit";

let db: D1Database; let dispose: () => Promise<void>;
beforeAll(async () => { ({ db, dispose } = await freshDb()); });
afterAll(async () => { await dispose(); });

describe("rate limiter", () => {
  it("allows `max` attempts then blocks, per key, and resets after the window", async () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) await rateLimit(db, "login:a", 5, 60_000, t0 + i);
    await expect(rateLimit(db, "login:a", 5, 60_000, t0 + 10)).rejects.toThrow(/Too many attempts/);
    await rateLimit(db, "login:b", 5, 60_000, t0 + 10); // autre clé : non affectée
    await rateLimit(db, "login:a", 5, 60_000, t0 + 60_001); // fenêtre écoulée
  });
  it("is atomic under concurrency: exactly `max` of N parallel attempts pass", async () => {
    const r = await Promise.allSettled(Array.from({ length: 12 }, () => rateLimit(db, "burst", 5, 60_000, 5_000_000)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(5);
  });
  it("prefers the Cloudflare IP header over x-forwarded-for", () => {
    expect(clientIp(new Headers({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 8.8.8.8" }))).toBe("9.9.9.9");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
