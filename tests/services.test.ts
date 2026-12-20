import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { freshDb, makeUser, setPlan, invoiceInput } from "./helpers";
import { createClient, deleteClient, getClient, listClients, updateClient } from "@/services/clients";
import { createInvoice, deleteInvoice, exportInvoicesCsv, getInvoice, importInvoicesCsv, listInvoices, setVoided, suggestInvoiceNumber, updateInvoice } from "@/services/invoices";
import { addPayment, deletePayment, listPaymentHistory } from "@/services/payments";
import { getInvoiceReminders, reminderQueue, resetReminder, saveReminder } from "@/services/reminders";
import { agingReport, dashboard, exportAgingCsv } from "@/services/reports";
import { getSubscription, getUsage, setPlanForTesting, updateProfile } from "@/services/account";
import { AppError } from "@/lib/errors";
import { computeStatus } from "@/lib/status";

let db: D1Database; let dispose: () => Promise<void>;
beforeAll(async () => { ({ db, dispose } = await freshDb()); });
afterAll(async () => { await dispose(); });

const TODAY = "2025-06-15";
const fail = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as AppError; } throw new Error("expected rejection"); };

describe("clients + invoices + payments (happy path)", () => {
  it("creates a client, an invoice, and derives balance/status automatically", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "Acme", email: "bill@acme.example" });
    const id = await createInvoice(db, u, invoiceInput(c, { number: "INV-1", dueDate: "2025-06-01", amount: "1,000.00" }));
    let inv = await getInvoice(db, u, id, TODAY);
    expect(inv).toMatchObject({ amountCents: 100000, paidCents: 0, balanceCents: 100000, status: "overdue", daysOverdue: 14 });
    await addPayment(db, u, id, { amount: "250.50", paidOn: "2025-06-10" });
    inv = await getInvoice(db, u, id, TODAY);
    expect(inv).toMatchObject({ paidCents: 25050, balanceCents: 74950, status: "overdue" });
    await addPayment(db, u, id, { amount: "749.50", paidOn: "2025-06-12", method: "Bank transfer" });
    inv = await getInvoice(db, u, id, TODAY);
    expect(inv).toMatchObject({ balanceCents: 0, status: "paid", daysOverdue: 0 });
    expect((await listPaymentHistory(db, u)).map((p) => p.amountCents)).toEqual([74950, 25050]);
    const cl = (await listClients(db, u))[0];
    expect(cl).toMatchObject({ name: "Acme", invoiceCount: 1, balances: {} });
  });

  it("rejects overpayment, including two concurrent payments (atomic check)", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "Race Co" });
    const id = await createInvoice(db, u, invoiceInput(c, { amount: "100" }));
    const e = await fail(addPayment(db, u, id, { amount: "100.01", paidOn: TODAY }));
    expect(e.fieldErrors.amount).toMatch(/exceeds the balance/);
    const results = await Promise.allSettled([1, 2, 3].map(() => addPayment(db, u, id, { amount: "60", paidOn: TODAY })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getInvoice(db, u, id, TODAY)).paidCents).toBe(6000);
  });

  it("deleting a payment restores the balance; voiding blocks payments and removes from receivables", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "Void Co" });
    const id = await createInvoice(db, u, invoiceInput(c, { amount: "50" }));
    const p = await addPayment(db, u, id, { amount: "50", paidOn: TODAY });
    expect((await getInvoice(db, u, id, TODAY)).status).toBe("paid");
    await deletePayment(db, u, p);
    expect((await getInvoice(db, u, id, TODAY)).balanceCents).toBe(5000);
    await setVoided(db, u, id, true);
    expect((await getInvoice(db, u, id, TODAY)).status).toBe("void");
    expect((await fail(addPayment(db, u, id, { amount: "1", paidOn: TODAY }))).code).toBe("conflict");
    expect((await agingReport(db, u, TODAY)).flatMap((x) => x.rows)).toHaveLength(0);
  });

  it("validates input and returns per-field errors", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "Val" });
    expect((await fail(createClient(db, u, { name: "  ", email: "nope" }))).fieldErrors).toMatchObject({ name: expect.any(String), email: expect.any(String) });
    const e = await fail(createInvoice(db, u, invoiceInput(c, { dueDate: "2025-02-01", amount: "0", currency: "XYZ", number: "" })));
    expect(Object.keys(e.fieldErrors).sort()).toEqual(["amount", "currency", "number"]);
    // la règle croisée (échéance >= émission) s'applique dès que les champs sont valides :
    expect((await fail(createInvoice(db, u, invoiceInput(c, { issueDate: "2025-03-01", dueDate: "2025-02-01" })))).fieldErrors.dueDate).toMatch(/before the issue date/);
    expect((await fail(createInvoice(db, u, invoiceInput(c, { issueDate: "2025-02-30" })))).fieldErrors.issueDate).toBeTruthy();
  });

  it("enforces unique invoice numbers per user, and lowers-amount-below-paid is refused", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "Dup" });
    const id = await createInvoice(db, u, invoiceInput(c, { number: "A-1", amount: "100" }));
    expect((await fail(createInvoice(db, u, invoiceInput(c, { number: "A-1" })))).fieldErrors.number).toMatch(/already/);
    await addPayment(db, u, id, { amount: "80", paidOn: TODAY });
    expect((await fail(updateInvoice(db, u, id, invoiceInput(c, { number: "A-1", amount: "79.99" })))).fieldErrors.amount).toBeTruthy();
    await updateInvoice(db, u, id, invoiceInput(c, { number: "A-1", amount: "120" }));
    expect((await getInvoice(db, u, id, TODAY)).amountCents).toBe(12000);
  });

  it("suggests the next invoice number", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    expect(await suggestInvoiceNumber(db, u)).toBe("INV-0001");
    const c = await createClient(db, u, { name: "N" });
    await createInvoice(db, u, invoiceInput(c, { number: "2025-0099" }));
    expect(await suggestInvoiceNumber(db, u)).toBe("2025-0100");
  });

  it("deleting a client cascades to invoices, payments and reminders", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "Cascade" });
    const id = await createInvoice(db, u, invoiceInput(c));
    await addPayment(db, u, id, { amount: "10", paidOn: TODAY });
    await saveReminder(db, u, id, { kind: "first", subject: "s", body: "b" });
    await deleteClient(db, u, c);
    for (const t of ["invoices", "payments", "reminders"]) expect((await db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE user_id=?1`).bind(u).first<{ n: number }>())!.n).toBe(0);
  });
});

describe("SQL status filter agrees with computeStatus (single source of truth)", () => {
  it("matches for every status across edge cases", async () => {
    const u = await makeUser(db); await setPlan(db, u, "studio");
    const c = await createClient(db, u, { name: "Edge" });
    const specs: [string, string, string, string?][] = [ // number, due, amount, paid
      ["E1", "2025-06-14", "100"], ["E2", "2025-06-15", "100"], ["E3", "2025-06-16", "100"],
      ["E4", "2025-06-14", "100", "40"], ["E5", "2025-06-30", "100", "40"], ["E6", "2025-01-01", "100", "100"], ["E7", "2025-06-30", "100", "100"],
    ];
    for (const [number, due, amount, paid] of specs) {
      const id = await createInvoice(db, u, invoiceInput(c, { number, issueDate: "2024-12-01", dueDate: due, amount }));
      if (paid) await addPayment(db, u, id, { amount: paid, paidOn: "2025-06-01" });
    }
    const v = await createInvoice(db, u, invoiceInput(c, { number: "E8", dueDate: "2025-06-01", issueDate: "2025-05-01" })); await setVoided(db, u, v, true);
    const all = (await listInvoices(db, u, { today: TODAY, pageSize: 100 })).rows;
    expect(all).toHaveLength(8);
    for (const status of ["paid", "overdue", "partial", "open", "void"] as const) {
      const sql = (await listInvoices(db, u, { status, today: TODAY })).rows.map((r) => r.number).sort();
      const js = all.filter((r) => computeStatus({ amountCents: r.amountCents, paidCents: r.paidCents, dueDate: r.dueDate, voided: r.voided }, TODAY) === status).map((r) => r.number).sort();
      expect(sql, status).toEqual(js);
    }
    expect((await listInvoices(db, u, { status: "overdue", today: TODAY })).rows.map((r) => r.number).sort()).toEqual(["E1", "E4"]);
  });
  it("searches safely (LIKE wildcards and SQL metacharacters are literal)", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c = await createClient(db, u, { name: "100% Pure_Co" });
    await createInvoice(db, u, invoiceInput(c, { number: "S-1" }));
    expect((await listClients(db, u, "100%")).length).toBe(1);
    expect((await listClients(db, u, "0%P")).length).toBe(0); // % littéral : "0%P" ne doit pas matcher "0% P"
    expect((await listClients(db, u, "0% P")).length).toBe(1);
    expect((await listClients(db, u, "u_e")).length).toBe(0); // _ littéral, pas un joker
    expect((await listClients(db, u, "e_C")).length).toBe(1);
    expect((await listClients(db, u, "'; DROP TABLE clients;--")).length).toBe(0);
    expect((await listInvoices(db, u, { q: "S-1" })).total).toBe(1);
    expect((await db.prepare("SELECT COUNT(*) n FROM clients WHERE user_id=?1").bind(u).first<{ n: number }>())!.n).toBe(1);
  });
});

describe("tenant isolation: a user can never read or change another user's data", () => {
  it("blocks every cross-user access path", async () => {
    const a = await makeUser(db, "a"); const b = await makeUser(db, "b");
    await setPlan(db, a, "agency"); await setPlan(db, b, "agency");
    const ca = await createClient(db, a, { name: "A's client" });
    const ia = await createInvoice(db, a, invoiceInput(ca, { number: "SECRET-1" }));
    const pa = await addPayment(db, a, ia, { amount: "10", paidOn: TODAY });
    const cb = await createClient(db, b, { name: "B's client" });

    expect((await fail(getClient(db, b, ca))).code).toBe("not_found");
    expect((await fail(updateClient(db, b, ca, { name: "hijack" }))).code).toBe("not_found");
    expect((await fail(deleteClient(db, b, ca))).code).toBe("not_found");
    expect((await fail(getInvoice(db, b, ia))).code).toBe("not_found");
    expect((await fail(updateInvoice(db, b, ia, invoiceInput(cb, { number: "SECRET-1" })))).code).toBe("not_found");
    expect((await fail(deleteInvoice(db, b, ia))).code).toBe("not_found");
    expect((await fail(setVoided(db, b, ia, true))).code).toBe("not_found");
    expect((await fail(addPayment(db, b, ia, { amount: "1", paidOn: TODAY }))).code).toBe("not_found");
    expect((await fail(deletePayment(db, b, pa))).code).toBe("not_found");
    expect((await fail(saveReminder(db, b, ia, { kind: "first", subject: "s", body: "b" }))).code).toBe("not_found");
    expect((await fail(getInvoiceReminders(db, b, ia))).code).toBe("not_found");
    // B tente de rattacher SA facture au client de A, ou de créer une facture pour le client de A :
    expect((await fail(createInvoice(db, b, invoiceInput(ca, { number: "X-1" })))).fieldErrors.clientId).toBeTruthy();
    const ib = await createInvoice(db, b, invoiceInput(cb, { number: "B-1" }));
    expect((await fail(updateInvoice(db, b, ib, invoiceInput(ca, { number: "B-1" })))).fieldErrors.clientId).toBeTruthy();
    // Listes / rapports / exports de B ne contiennent rien de A :
    expect((await listClients(db, b)).map((c) => c.name)).toEqual(["B's client"]);
    expect((await listInvoices(db, b)).rows.map((r) => r.number)).toEqual(["B-1"]);
    expect(await listPaymentHistory(db, b)).toHaveLength(0);
    expect(await exportInvoicesCsv(db, b)).not.toContain("SECRET-1");
    expect(JSON.stringify(await dashboard(db, b, { today: TODAY }))).not.toContain("SECRET-1");
    // Rien de A n'a bougé :
    expect((await getClient(db, a, ca)).name).toBe("A's client");
    expect((await getInvoice(db, a, ia, TODAY)).paidCents).toBe(1000);
    // Même numéro de facture autorisé chez deux utilisateurs distincts :
    await createInvoice(db, b, invoiceInput(cb, { number: "SECRET-1" }));
  });
});

describe("subscription plans and limits (server-side)", () => {
  it("new users start on FREE with 3 clients / 10 invoices", async () => {
    const u = await makeUser(db);
    expect((await getSubscription(db, u)).plan.id).toBe("free");
    for (let i = 1; i <= 3; i++) await createClient(db, u, { name: `C${i}` });
    const e = await fail(createClient(db, u, { name: "C4" }));
    expect(e.code).toBe("limit"); expect(e.message).toMatch(/Free plan allows up to 3 clients/);
    const c = (await listClients(db, u))[0].id;
    for (let i = 1; i <= 10; i++) await createInvoice(db, u, invoiceInput(c, { number: `F-${i}` }));
    expect((await fail(createInvoice(db, u, invoiceInput(c, { number: "F-11" })))).code).toBe("limit");
    expect(await getUsage(db, u)).toEqual({ clients: 3, invoices: 10 });
  });
  it("free plan cannot export, import, or save reminders; paid plans can; upgrade unlocks immediately", async () => {
    const u = await makeUser(db);
    const c = await createClient(db, u, { name: "Gate" });
    const id = await createInvoice(db, u, invoiceInput(c));
    expect((await fail(exportInvoicesCsv(db, u))).code).toBe("limit");
    expect((await fail(exportAgingCsv(db, u))).code).toBe("limit");
    expect((await fail(importInvoicesCsv(db, u, "a,b\n1,2", { commit: false }))).code).toBe("limit");
    expect((await fail(saveReminder(db, u, id, { kind: "first", subject: "s", body: "b" }))).code).toBe("limit");
    await setPlan(db, u, "solo");
    expect(await exportInvoicesCsv(db, u)).toContain("invoice_number");
    await saveReminder(db, u, id, { kind: "first", subject: "s", body: "b" });
  });
  it("studio is unlimited; canceled subscription falls back to free limits; downgrade keeps data", async () => {
    const u = await makeUser(db); await setPlan(db, u, "studio");
    for (let i = 1; i <= 6; i++) await createClient(db, u, { name: `S${i}` });
    await setPlan(db, u, "studio", "canceled");
    expect((await getSubscription(db, u)).plan.id).toBe("free");
    expect(await listClients(db, u)).toHaveLength(6); // données conservées
    expect((await fail(createClient(db, u, { name: "blocked" }))).code).toBe("limit");
  });
  it("test-mode plan switch is refused when disabled (production) and rejects unknown plans", async () => {
    const u = await makeUser(db);
    expect((await fail(setPlanForTesting(db, u, "studio", false))).code).toBe("forbidden");
    expect((await getSubscription(db, u)).plan.id).toBe("free");
    expect((await fail(setPlanForTesting(db, u, "enterprise", true))).code).toBe("validation");
    await setPlanForTesting(db, u, "agency", true);
    expect((await getSubscription(db, u)).plan.id).toBe("agency");
  });
  it("the database itself rejects an invalid plan value", async () => {
    const u = await makeUser(db);
    await expect(db.prepare("UPDATE subscriptions SET plan='enterprise' WHERE user_id=?1").bind(u).run()).rejects.toThrow();
  });
});

describe("CSV import / export", () => {
  const header = "invoice_number,client_name,client_email,issue_date,due_date,currency,amount,notes\n";
  it("imports atomically, creating clients, and reports every row error without writing anything", async () => {
    const u = await makeUser(db); await setPlan(db, u, "solo");
    const bad = header + 'I-1,New Co,new@co.example,2025-01-01,2025-01-31,usd,"1,200.50","Site, v2"\nI-2,,x,2025-01-01,2024-12-01,ZZZ,abc,\nI-1,Dup,,2025-01-01,2025-01-31,USD,5,\n';
    const r = await importInvoicesCsv(db, u, bad, { commit: true });
    expect(r.committed).toBe(false);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4]);
    expect(r.errors[0].messages.join(" ")).toMatch(/client_name is required/);
    expect(r.errors[1].messages.join(" ")).toMatch(/duplicated in this file/);
    expect(await getUsage(db, u)).toEqual({ clients: 0, invoices: 0 });
    const good = header + 'I-1,New Co,new@co.example,2025-01-01,2025-01-31,usd,"1,200.50","Site, v2"\nI-2,new co,,2025-02-01,2025-03-01,USD,99,\n';
    expect((await importInvoicesCsv(db, u, good, { commit: false })).committed).toBe(false); // dry run
    expect(await getUsage(db, u)).toEqual({ clients: 0, invoices: 0 });
    const ok = await importInvoicesCsv(db, u, good, { commit: true });
    expect(ok).toMatchObject({ committed: true, createdInvoices: 2, newClients: 1 });
    expect(await getUsage(db, u)).toEqual({ clients: 1, invoices: 2 });
    expect((await listInvoices(db, u)).rows.find((r) => r.number === "I-1")).toMatchObject({ amountCents: 120050, notes: "Site, v2", currency: "USD" });
    expect((await importInvoicesCsv(db, u, good, { commit: true })).errors[0].messages.join()).toMatch(/already exists/);
  });
  it("respects plan limits and missing columns, row cap", async () => {
    const u = await makeUser(db); await setPlan(db, u, "solo");
    expect((await fail(importInvoicesCsv(db, u, "a,b\n1,2", { commit: false }))).message).toMatch(/Missing required columns/);
    const rows = Array.from({ length: 26 }, (_, i) => `L-${i},Client ${i},,2025-01-01,2025-02-01,USD,10,`).join("\n");
    const e = await fail(importInvoicesCsv(db, u, header + rows, { commit: true }));
    expect(e.code).toBe("limit"); expect(await getUsage(db, u)).toEqual({ clients: 0, invoices: 0 });
    const many = Array.from({ length: 301 }, (_, i) => `M-${i},C,,2025-01-01,2025-02-01,USD,1,`).join("\n");
    expect((await fail(importInvoicesCsv(db, u, header + many, { commit: false }))).message).toMatch(/up to 300 rows/);
  });
  it("exports neutralise spreadsheet formulas", async () => {
    const u = await makeUser(db); await setPlan(db, u, "solo");
    const c = await createClient(db, u, { name: '=cmd|" /C calc"!A0' });
    await createInvoice(db, u, invoiceInput(c, { number: "X-1", notes: "+SUM(1,1)" }));
    const csv = await exportInvoicesCsv(db, u, TODAY);
    expect(csv).toContain("'=cmd"); expect(csv).toContain("'+SUM"); expect(csv).not.toMatch(/(^|,)"?=cmd/m);
  });
});

describe("reminders", () => {
  it("generates all five kinds, suggests the right one, saves edits, marks sent, resets", async () => {
    const u = await makeUser(db); await setPlan(db, u, "solo");
    await updateProfile(db, u, { businessName: "Pixel Co", senderName: "Sam", defaultCurrency: "USD" });
    const c = await createClient(db, u, { name: "Dana Smith" });
    const id = await createInvoice(db, u, invoiceInput(c, { number: "R-1", dueDate: "2025-05-20", amount: "1000" }));
    await addPayment(db, u, id, { amount: "400", paidOn: "2025-05-25" });
    const r = await getInvoiceReminders(db, u, id, TODAY);
    expect(r.suggested).toBe("second");
    expect(r.reminders.map((x) => x.kind)).toEqual(["before_due", "on_due", "first", "second", "final"]);
    const second = r.reminders.find((x) => x.kind === "second")!;
    expect(second.body).toMatch(/\$600\.00/); expect(second.body).toMatch(/26 days overdue/); expect(second.body).toContain("Pixel Co");
    expect(second.saved).toBe(false);
    await saveReminder(db, u, id, { kind: "second", subject: "Custom subject", body: "Custom body" }, true);
    const again = (await getInvoiceReminders(db, u, id, TODAY)).reminders.find((x) => x.kind === "second")!;
    expect(again).toMatchObject({ subject: "Custom subject", body: "Custom body", saved: true });
    expect(again.sentAt).toBeTruthy();
    const q = await reminderQueue(db, u, TODAY);
    expect(q[0]).toMatchObject({ suggested: "second" }); expect(q[0].sentAt).toBeTruthy();
    await resetReminder(db, u, id, "second");
    expect((await getInvoiceReminders(db, u, id, TODAY)).reminders.find((x) => x.kind === "second")!.saved).toBe(false);
  });
  it("rejects invalid reminder kinds and oversized text", async () => {
    const u = await makeUser(db); await setPlan(db, u, "solo");
    const c = await createClient(db, u, { name: "V" }); const id = await createInvoice(db, u, invoiceInput(c));
    expect((await fail(saveReminder(db, u, id, { kind: "hack", subject: "s", body: "b" }))).fieldErrors.kind).toBeTruthy();
    expect((await fail(saveReminder(db, u, id, { kind: "first", subject: "s", body: "x".repeat(5001) }))).fieldErrors.body).toBeTruthy();
  });
});

describe("reports and dashboard use exact arithmetic", () => {
  it("builds aging buckets, totals, multi-currency separation, dashboard figures and CSV", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const c1 = await createClient(db, u, { name: "Alpha" }); const c2 = await createClient(db, u, { name: "Beta" });
    const mk = (n: string, c: string, due: string, amt: string, cur = "USD") => createInvoice(db, u, invoiceInput(c, { number: n, issueDate: "2025-01-01", dueDate: due, amount: amt, currency: cur }));
    await mk("B0", c1, "2025-06-20", "100");                 // pas échue
    const b1 = await mk("B1", c1, "2025-06-01", "200");      // 14 j
    await mk("B2", c2, "2025-05-01", "300");                 // 45 j
    await mk("B3", c2, "2025-04-01", "400");                 // 75 j
    await mk("B4", c1, "2025-01-15", "500");                 // 151 j
    await mk("B5", c1, "2025-06-30", "50", "EUR");
    await addPayment(db, u, b1, { amount: "50.25", paidOn: "2025-06-10" });
    const [usd, eur] = await agingReport(db, u, TODAY);
    expect(usd.currency).toBe("USD"); expect(eur.currency).toBe("EUR");
    expect(usd.buckets.map((b) => [b.key, b.count, b.cents])).toEqual([
      ["not_due", 1, 10000], ["d1_30", 1, 14975], ["d31_60", 1, 30000], ["d61_90", 1, 40000], ["d90_plus", 1, 50000]]);
    expect(usd.totalCents).toBe(144975); expect(eur.totalCents).toBe(5000);
    const d = await dashboard(db, u, { today: TODAY, defaultCurrency: "USD" });
    expect(d).toMatchObject({ currency: "USD", currencies: ["EUR", "USD"], outstandingCents: 144975, outstandingCount: 5, overdueCents: 134975, overdueCount: 4, upcomingCents: 10000, receivedMonthCents: 5025, received30Cents: 5025 });
    expect(d.monthly.at(-1)).toEqual({ month: "2025-06", cents: 5025 });
    expect(d.topOverdue[0].number).toBe("B4");
    expect((await dashboard(db, u, { today: TODAY, currency: "EUR" })).outstandingCents).toBe(5000);
    const csv = await exportAgingCsv(db, u, TODAY);
    expect(csv.split("\r\n")[0]).toBe("aging_bucket,invoice_number,client,currency,due_date,days_late,balance_due");
    expect(csv).toContain("Over 90 days late,B4,Alpha,USD,2025-01-15,151,500.00");
  });
  it("flags clients who habitually pay late (rule-based analysis)", async () => {
    const u = await makeUser(db); await setPlan(db, u, "agency");
    const slow = await createClient(db, u, { name: "Slow Payer" }); const fast = await createClient(db, u, { name: "Fast Payer" });
    for (let i = 1; i <= 3; i++) {
      const a = await createInvoice(db, u, invoiceInput(slow, { number: `S${i}`, issueDate: "2025-01-01", dueDate: "2025-02-01", amount: "10" }));
      await addPayment(db, u, a, { amount: "10", paidOn: "2025-02-13" });
      const b = await createInvoice(db, u, invoiceInput(fast, { number: `F${i}`, issueDate: "2025-01-01", dueDate: "2025-02-01", amount: "10" }));
      await addPayment(db, u, b, { amount: "10", paidOn: "2025-01-30" });
    }
    const w = (await dashboard(db, u, { today: TODAY })).lateWatch;
    expect(w).toHaveLength(1); expect(w[0]).toMatchObject({ clientName: "Slow Payer", avgDelayDays: 12, paidInvoices: 3 });
  });
});
