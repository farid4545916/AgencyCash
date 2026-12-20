// Test de bout en bout : parle HTTP au vrai worker (wrangler/workerd + D1 locale).
// Usage : BASE=http://localhost:8787 node tests/e2e.mjs
const BASE = process.env.BASE ?? "http://localhost:8787";
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  → " + extra}`); };

class Session {
  jar = new Map();
  ip;
  constructor(ip = "203.0.113." + Math.floor(Math.random() * 200 + 1)) { this.ip = ip; }
  cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "); }
  store(res) { for (const c of res.headers.getSetCookie?.() ?? []) { const [kv, ...attrs] = c.split(";"); const i = kv.indexOf("="); const k = kv.slice(0, i), v = kv.slice(i + 1); /max-age=0|expires=thu, 01 jan 1970/i.test(attrs.join(";")) || v === "" ? this.jar.delete(k) : this.jar.set(k, v); } }
  async req(path, init = {}) {
    const res = await fetch(BASE + path, { redirect: "manual", ...init, headers: { cookie: this.cookie(), origin: BASE, "x-forwarded-for": this.ip, ...(init.headers ?? {}) } });
    this.store(res); return res;
  }
  get(path) { return this.req(path); }
  async text(path) { const r = await this.get(path); return { r, t: await r.text() }; }
  /** Rejoue un vrai formulaire (champs cachés d'action serveur inclus), comme un navigateur sans JavaScript. */
  async submit(path, marker, fields = {}, files = {}) {
    const { t } = await this.text(path);
    const forms = [...t.matchAll(/<form\b[\s\S]*?<\/form>/g)].map((m) => m[0]);
    const form = forms.find((f) => f.includes(`name="${marker}"`));
    if (!form) throw new Error(`form with field ${marker} not found on ${path}`);
    const fd = new FormData();
    const dec = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    for (const m of form.matchAll(/<input\b[^>]*>/g)) {
      const tag = m[0]; const type = /type="([^"]*)"/.exec(tag)?.[1]; const name = /name="([^"]*)"/.exec(tag)?.[1];
      if (type === "hidden" && name) fd.set(dec(name), dec(/value="([^"]*)"/.exec(tag)?.[1] ?? ""));
    }
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    for (const [k, [name, content]] of Object.entries(files)) fd.set(k, new Blob([content], { type: "text/csv" }), name);
    const res = await this.req(path, { method: "POST", body: fd });
    return { res, text: res.status < 300 ? await res.text() : "", loc: res.headers.get("location") ?? "" };
  }
}
const unesc = (s) => s.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
const stamp = Date.now();

const anon = new Session();
{ // --- public & protection
  const { r, t } = await anon.text("/");
  ok(r.status === 200 && t.includes("Get paid faster. Stay in control."), "landing page renders with the slogan");
  ok(r.headers.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(r.headers.get("content-security-policy") ?? ""), "security headers (CSP, X-Frame-Options) present");
  ok(!r.headers.has("x-powered-by"), "x-powered-by header removed");
  for (const p of ["/dashboard", "/clients", "/invoices", "/invoices/new", "/payments", "/reports", "/billing", "/settings", "/reminders"]) {
    const x = await anon.get(p); ok([302, 303, 307].includes(x.status) && (x.headers.get("location") ?? "").includes("/login"), `anonymous ${p} redirects to /login`, `${x.status} ${x.headers.get("location")}`);
  }
  ok((await anon.get("/api/export/invoices")).status === 401 && (await anon.get("/api/export/aging")).status === 401, "CSV exports refuse anonymous users (401)");
  ok((await anon.get("/dev/outbox")).status === 200, "dev outbox reachable in test mode");
}

const A = new Session(), B = new Session();
const emailA = `alice+${stamp}@example.com`, emailB = `bob+${stamp}@example.com`;
{ // --- signup validation + signup
  let s = await new Session().submit("/signup", "email", { name: "X", email: "not-an-email", password: "short" });
  ok(s.res.status === 200 && /Enter a valid email address/.test(s.text) && /at least 10 characters/.test(s.text), "signup shows field errors for bad email/short password");
  s = await A.submit("/signup", "email", { name: "Alice Martin", email: emailA, password: "correct-horse-battery" });
  ok(s.res.status === 303 && s.loc.includes("/dashboard") && A.jar.size > 0, "signup succeeds, sets session cookie, redirects to dashboard", `${s.res.status} ${s.loc}`);
  s = await new Session().submit("/signup", "email", { name: "Dup", email: emailA, password: "correct-horse-battery" });
  ok(/already exists/.test(s.text), "duplicate e-mail refused");
  s = await B.submit("/signup", "email", { name: "Bob Stone", email: emailB, password: "another-long-passphrase" });
  ok(s.res.status === 303, "second user signs up");
  const { r, t } = await A.text("/dashboard");
  ok(r.status === 200 && /Welcome, Alice/.test(t), "dashboard shows empty-state welcome");
}

let clientId, invoiceId;
{ // --- clients
  let s = await A.submit("/clients/new", "name", { name: "", email: "bad" });
  ok(/Name is required/.test(s.text) && /valid email/.test(s.text), "client form shows validation errors");
  s = await A.submit("/clients/new", "name", { name: "Acme Studio", company: "Acme Inc.", email: "billing@acme.example", country: "US" });
  clientId = /\/clients\/([0-9a-f-]{36})/.exec(s.loc)?.[1];
  ok(s.res.status === 303 && clientId, "client created", s.loc);
  const { t } = await A.text("/clients");
  ok(t.includes("Acme Studio"), "client appears in list");
}
{ // --- invoices + payments
  const { t } = await A.text("/invoices/new");
  ok(/value="INV-0001"/.test(t), "invoice number auto-suggested (INV-0001)");
  let s = await A.submit("/invoices/new", "number", { clientId, number: "INV-0001", issueDate: "2025-01-01", dueDate: "2025-01-31", currency: "USD", amount: "1,200.00", notes: "Website redesign" });
  invoiceId = /\/invoices\/([0-9a-f-]{36})/.exec(s.loc)?.[1];
  ok(s.res.status === 303 && invoiceId, "invoice created", s.loc);
  s = await A.submit("/invoices/new", "number", { clientId, number: "INV-0001", issueDate: "2025-01-01", dueDate: "2025-01-31", currency: "USD", amount: "5" });
  ok(/already have an invoice with this number/.test(s.text), "duplicate invoice number refused with field error");
  s = await A.submit("/invoices/new", "number", { clientId, number: "INV-0002", issueDate: "2025-03-01", dueDate: "2025-02-01", currency: "USD", amount: "abc" });
  ok(/positive amount/.test(s.text), "invalid amount refused");
  let { t: page } = await A.text(`/invoices/${invoiceId}`);
  ok(/Overdue/.test(page) && /\$1,200\.00/.test(page), "invoice is automatically Overdue with balance $1,200.00");
  s = await A.submit(`/invoices/${invoiceId}`, "paidOn", { amount: "2,000", paidOn: "2025-02-10" });
  ok(/exceeds the balance due/.test(s.text), "overpayment refused");
  s = await A.submit(`/invoices/${invoiceId}`, "paidOn", { amount: "450.50", paidOn: "2025-02-10", method: "Bank transfer" });
  ok(s.res.status === 303 && /payment-added/.test(s.loc), "partial payment recorded");
  ({ t: page } = await A.text(`/invoices/${invoiceId}`));
  ok(/\$749\.50/.test(page) && /\$450\.50/.test(page) && /Bank transfer/.test(page), "balance now $749.50, payment listed");
  const dash = (await A.text("/dashboard")).t;
  ok(/\$749\.50/.test(dash) && /Most overdue/.test(dash) && /INV-0001/.test(dash), "dashboard reflects outstanding amount and overdue invoice");
  const rep = (await A.text("/reports")).t;
  ok(/Over 90 days late/.test(rep) && /\$749\.50/.test(rep), "aging report puts it in the 90+ bucket");
  const pay = (await A.text("/payments")).t;
  ok(/INV-0001/.test(pay) && /\$450\.50/.test(pay), "payment history lists the transaction");
}
{ // --- reminders (free plan)
  const { t } = await A.text(`/invoices/${invoiceId}/reminders`);
  ok(/Final notice/.test(t) && /Suggested now/.test(t) && /\$749\.50/.test(t) && /Hi Acme,/.test(unesc(t)), "five reminder stages generated; final notice suggested; amounts & greeting filled");
  ok(/isn.t included in the Free plan/.test(unesc(t)), "free plan notes saving reminders is not included");
  const s = await A.submit(`/invoices/${invoiceId}/reminders`, "subject", { kind: "final", subject: "Hello", body: "Body" });
  ok(/isn.t included in the Free plan/.test(unesc(s.text)), "server refuses saving reminder on free plan");
  ok((await A.text("/reminders")).t.includes("INV-0001"), "reminder queue lists the overdue invoice");
}
{ // --- plan limits
  for (const n of ["Client Two", "Client Three"]) await A.submit("/clients/new", "name", { name: n });
  const s = await A.submit("/clients/new", "name", { name: "Client Four" });
  ok(/Free plan allows up to 3 clients/.test(unesc(s.text)), "4th client blocked by the Free plan limit");
  const x = await A.get("/api/export/invoices"); ok(x.status === 403, "CSV export forbidden on Free plan (403)", String(x.status));
  const imp = await A.text("/invoices/import"); ok(/isn.t included in the Free plan/.test(unesc(imp.t)), "import page explains Free plan restriction");
  const sw = await A.submit("/billing", "x-none-never", {}).catch(() => null); void sw;
}
{ // --- tenant isolation over HTTP
  for (const p of [`/clients/${clientId}`, `/clients/${clientId}/edit`, `/invoices/${invoiceId}`, `/invoices/${invoiceId}/edit`, `/invoices/${invoiceId}/reminders`]) {
    const r = await B.get(p); ok(r.status === 404, `other user gets 404 on ${p.replace(/[0-9a-f-]{36}/g, ":id")}`, String(r.status));
  }
  ok(!(await B.text("/clients")).t.includes("Acme Studio") && !(await B.text("/invoices")).t.includes("INV-0001"), "other user's lists contain none of Alice's data");
}
{ // --- plan switch (test mode) unlocks features; CSV import/export
  const { t } = await A.text("/billing");
  ok(/Online billing isn.t connected yet/.test(t) && /Payment not available yet/.test(t), "billing page states payments are not connected (no fake checkout)");
  const f = [...t.matchAll(/<form\b[\s\S]*?<\/form>/g)].map((m) => m[0]).find((x) => x.includes("Solo"));
  ok(!!f, "test-mode switch button present");
  const fd = new FormData(); for (const m of f.matchAll(/<input\b[^>]*type="hidden"[^>]*>/g)) fd.set(/name="([^"]*)"/.exec(m[0])[1].replace(/&amp;/g, "&"), (/value="([^"]*)"/.exec(m[0])?.[1] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  const r = await A.req("/billing", { method: "POST", body: fd });
  ok(r.status === 303 && /plan-changed/.test(r.headers.get("location") ?? ""), "plan switched to Solo in test mode", `${r.status}`);
  const csv = await A.get("/api/export/invoices"); const body = await csv.text();
  ok(csv.status === 200 && /text\/csv/.test(csv.headers.get("content-type")) && body.startsWith("invoice_number,client_name") && body.includes("INV-0001") && body.includes("749.50"), "invoice CSV export works after upgrade");
  ok((await (await A.get("/api/export/aging")).text()).includes("Over 90 days late,INV-0001,Acme Studio,USD,2025-01-31"), "aging CSV export works");
  const tpl = await anon.get("/api/templates/invoice-import"); ok(tpl.status === 200, "import template downloadable");
  const bad = "invoice_number,client_name,client_email,issue_date,due_date,currency,amount,notes\nC-1,Zeta Ltd,,2025-01-01,2025-01-31,GBP,100,\nC-2,Zeta Ltd,,2025-13-01,2025-01-31,GBP,100,\n";
  let s = await A.submit("/invoices/import", "file", {}, { file: ["bad.csv", bad] });
  ok(/Nothing was imported/.test(s.text) && /valid date/.test(s.text), "import with a bad row imports nothing and shows the problem");
  const good = bad.split("\n").filter((l, i) => i < 2).join("\n") + "\nC-3,Zeta Ltd,,2025-02-01,2025-03-01,GBP,250.25,\n";
  s = await A.submit("/invoices/import", "file", {}, { file: ["good.csv", good] });
  ok(s.res.status === 303 && /imported=2/.test(s.loc), "valid CSV imported (2 invoices)", `${s.res.status} ${s.loc}`);
  const dash = (await A.text("/dashboard")).t; ok(/GBP/.test(dash), "dashboard offers a GBP tab (currencies are kept separate)");
  s = await A.submit(`/invoices/${invoiceId}/reminders`, "subject", { kind: "final", subject: "Final notice custom", body: "Please pay.", intent: "sent" });
  ok(s.res.status === 303 && /reminder-sent/.test(s.loc), "reminder saved and marked as sent on Solo");
  ok(/Final notice custom/.test((await A.text(`/invoices/${invoiceId}/reminders`)).t), "saved reminder text is reloaded");
}
{ // --- login, logout, brute-force protection
  const L = new Session("198.51.100.77");
  let s = await L.submit("/login", "password", { email: emailA, password: "wrong-password-xx" });
  ok(/Incorrect email or password/.test(s.text), "wrong password gives a generic error");
  s = await L.submit("/login", "password", { email: `ghost+${stamp}@example.com`, password: "wrong-password-xx" });
  ok(/Incorrect email or password/.test(s.text), "unknown e-mail gives the same generic error");
  let limited = false; for (let i = 0; i < 8 && !limited; i++) { s = await L.submit("/login", "password", { email: `victim+${stamp}@example.com`, password: "wrong-password-xx" }); limited = /Too many attempts/.test(s.text); }
  ok(limited, "repeated failed logins are rate-limited");
  const G = new Session("198.51.100.78");
  s = await G.submit("/login", "password", { email: emailA, password: "correct-horse-battery" });
  ok(s.res.status === 303 && G.jar.size > 0, "login with correct password succeeds");
  const out = await G.submit("/dashboard", "x-none").catch(() => null); void out;
  const so = (await G.text("/dashboard")).t; const f = [...so.matchAll(/<form\b[\s\S]*?<\/form>/g)].map((m) => m[0]).find((x) => x.includes("Sign out"));
  const fd = new FormData(); for (const m of f.matchAll(/<input\b[^>]*type="hidden"[^>]*>/g)) fd.set(/name="([^"]*)"/.exec(m[0])[1].replace(/&amp;/g, "&"), (/value="([^"]*)"/.exec(m[0])?.[1] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  const r = await G.req("/dashboard", { method: "POST", body: fd });
  ok(r.status === 303 && /login/.test(r.headers.get("location") ?? ""), "sign out redirects to /login");
  const after = await G.get("/dashboard"); ok([302, 303, 307].includes(after.status), "after sign-out the dashboard is protected again");
}
{ // --- password reset with simulated e-mail
  const R = new Session("198.51.100.90");
  const forgot = (await R.text("/forgot-password")).t;
  ok(/E-mail delivery isn.t operational yet/.test(unesc(forgot).replace(/&#x27;/g, "'")), "forgot-password page clearly states e-mail is not operational");
  let s = await R.submit("/forgot-password", "email", { email: emailB });
  ok(/If an account exists/.test(s.text), "reset request gives a neutral message");
  s = await R.submit("/forgot-password", "email", { email: `ghost2+${stamp}@example.com` });
  ok(/If an account exists/.test(s.text), "unknown address gets the identical message");
  await new Promise((r) => setTimeout(r, 800));
  const out = (await R.text("/dev/outbox")).t;
  const link = unesc([...out.matchAll(/href="([^"]*reset-password[^"]*)"/g)].map((m) => m[1])[0] ?? "");
  ok(!!link, "reset link appears in the SIMULATED outbox");
  const hop = await R.get(new URL(link).pathname + new URL(link).search);
  const loc = hop.headers.get("location") ?? ""; ok(/reset-password\?token=/.test(loc), "reset link validates and redirects with a token", `${hop.status} ${loc}`);
  s = await R.submit(new URL(loc, BASE).pathname + new URL(loc, BASE).search, "newPassword", { newPassword: "brand-new-passphrase" });
  ok(s.res.status === 303 && /reset-done/.test(s.loc), "new password accepted");
  const old = await new Session("198.51.100.91").submit("/login", "password", { email: emailB, password: "another-long-passphrase" });
  ok(/Incorrect email or password/.test(old.text), "old password no longer works");
  const nw = new Session("198.51.100.92"); s = await nw.submit("/login", "password", { email: emailB, password: "brand-new-passphrase" });
  ok(s.res.status === 303, "new password works");
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
