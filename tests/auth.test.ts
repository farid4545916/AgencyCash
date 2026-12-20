import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { freshDb } from "./helpers";
import { createAuth, type Auth } from "@/lib/auth";

let db: D1Database; let dispose: () => Promise<void>; let auth: Auth;
const URL_ = "http://localhost:8787";
beforeAll(async () => {
  ({ db, dispose } = await freshDb());
  auth = createAuth({ DB: db, BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234", BETTER_AUTH_URL: URL_, ENABLE_DEV_OUTBOX: "true" }, { withNextCookies: false });
});
afterAll(async () => { await dispose(); });

const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const signUp = (email: string, password = "a-strong-passphrase") =>
  auth.api.signUpEmail({ body: { name: "Test User", email, password }, asResponse: true });
const signIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password }, asResponse: true });

describe("authentication on Cloudflare D1", () => {
  it("signs up, stores a PBKDF2 hash (never the password), and opens a session", async () => {
    const res = await signUp("alice@example.com");
    expect(res.status).toBe(200);
    const cookie = cookieOf(res);
    expect(cookie).toContain("better-auth.session_token");
    const acc = await db.prepare(`SELECT password FROM account WHERE providerId='credential'`).first<{ password: string }>();
    expect(acc!.password.startsWith("pbkdf2-sha256$100000$")).toBe(true);
    expect(acc!.password).not.toContain("a-strong-passphrase");
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session?.user.email).toBe("alice@example.com");
  });
  it("session cookie is HttpOnly and SameSite=Lax", async () => {
    const res = await signIn("alice@example.com", "a-strong-passphrase");
    const raw = res.headers.getSetCookie().find((c) => c.includes("session_token"))!;
    expect(raw).toMatch(/HttpOnly/i); expect(raw).toMatch(/SameSite=Lax/i);
  });
  it("logs in with the right password and refuses wrong / unknown credentials with the same error", async () => {
    expect((await signIn("alice@example.com", "a-strong-passphrase")).status).toBe(200);
    const wrong = await signIn("alice@example.com", "wrong-password-123");
    const unknown = await signIn("nobody@example.com", "wrong-password-123");
    expect(wrong.status).toBe(401); expect(unknown.status).toBe(401);
    expect(((await wrong.json()) as { message: string }).message).toBe(((await unknown.json()) as { message: string }).message);
  });
  it("refuses short passwords and duplicate e-mail addresses", async () => {
    expect((await signUp("short@example.com", "short")).status).toBe(400);
    expect((await signUp("alice@example.com")).status).toBeGreaterThanOrEqual(400);
    expect((await db.prepare(`SELECT COUNT(*) n FROM "user" WHERE email='alice@example.com'`).first<{ n: number }>())!.n).toBe(1);
  });
  it("signs out: the old cookie no longer gives a session", async () => {
    const cookie = cookieOf(await signIn("alice@example.com", "a-strong-passphrase"));
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
    await auth.api.signOut({ headers: new Headers({ cookie }) });
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
  });
  it("rejects a forged / tampered session cookie", async () => {
    const cookie = cookieOf(await signIn("alice@example.com", "a-strong-passphrase"));
    const tampered = cookie.replace(/(session_token=)(.)/, (_m, a, b) => a + (b === "A" ? "B" : "A"));
    expect(await auth.api.getSession({ headers: new Headers({ cookie: tampered }) })).toBeNull();
    expect(await auth.api.getSession({ headers: new Headers({ cookie: "better-auth.session_token=forged.value" }) })).toBeNull();
  });
  it("password reset (SIMULATED e-mail): writes the link to dev_outbox, token works once, old password stops working", async () => {
    await auth.api.requestPasswordReset({ body: { email: "alice@example.com", redirectTo: `${URL_}/reset-password` } });
    await new Promise((r) => setTimeout(r, 300));
    const row = await db.prepare("SELECT to_email, link FROM dev_outbox ORDER BY created_at DESC").first<{ to_email: string; link: string }>();
    expect(row!.to_email).toBe("alice@example.com");
    // Better Auth renvoie un lien /api/auth/reset-password/<token>?callbackURL=... qui redirige vers la page avec ?token=
    const token = row!.link.match(/reset-password\/([^?]+)/)![1];
    const done = await auth.api.resetPassword({ body: { newPassword: "brand-new-passphrase", token }, asResponse: true });
    expect(done.status).toBe(200);
    expect((await signIn("alice@example.com", "a-strong-passphrase")).status).toBe(401);
    expect((await signIn("alice@example.com", "brand-new-passphrase")).status).toBe(200);
    const again = await auth.api.resetPassword({ body: { newPassword: "another-passphrase-1", token }, asResponse: true });
    expect(again.status).toBe(400); // jeton à usage unique
  });
  it("reset request for an unknown address reveals nothing and writes nothing", async () => {
    const before = (await db.prepare("SELECT COUNT(*) n FROM dev_outbox").first<{ n: number }>())!.n;
    const res = await auth.api.requestPasswordReset({ body: { email: "ghost@example.com", redirectTo: `${URL_}/reset-password` }, asResponse: true });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect((await db.prepare("SELECT COUNT(*) n FROM dev_outbox").first<{ n: number }>())!.n).toBe(before);
  });
  it("with ENABLE_DEV_OUTBOX off (production) nothing is written to the outbox", async () => {
    const prod = createAuth({ DB: db, BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234", BETTER_AUTH_URL: URL_, ENABLE_DEV_OUTBOX: "false" }, { withNextCookies: false });
    const before = (await db.prepare("SELECT COUNT(*) n FROM dev_outbox").first<{ n: number }>())!.n;
    await prod.api.requestPasswordReset({ body: { email: "alice@example.com", redirectTo: `${URL_}/reset-password` } });
    await new Promise((r) => setTimeout(r, 300));
    expect((await db.prepare("SELECT COUNT(*) n FROM dev_outbox").first<{ n: number }>())!.n).toBe(before);
  });
});
