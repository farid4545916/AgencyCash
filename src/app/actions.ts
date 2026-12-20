"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APIError } from "better-auth/api";
import { getAuth } from "@/lib/auth";
import { getDb, getEnv } from "@/lib/db";
import { requireUser, ensureAccountRows } from "@/lib/session";
import { guarded, type FormState } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { formToObject, parse } from "@/lib/validation";
import * as clients from "@/services/clients";
import * as invoices from "@/services/invoices";
import * as payments from "@/services/payments";
import * as reminders from "@/services/reminders";
import * as account from "@/services/account";

const EMAIL = z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Enter a valid email address");
const PASSWORD = z.string().min(10, "Use at least 10 characters").max(128, "Use at most 128 characters");
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Limites : par IP (large) et par adresse e-mail (stricte), pour freiner le bourrage d'identifiants. */
async function throttle(scope: string, email: string, perIp = 20, perEmail = 5): Promise<void> {
  const db = getDb();
  const ip = clientIp(await headers());
  await rateLimit(db, `${scope}:ip:${ip}`, perIp, 60_000);
  if (email) await rateLimit(db, `${scope}:email:${email.trim().toLowerCase()}`, perEmail, 60_000);
}

function authError(e: unknown, fallback: string): AppError {
  if (e instanceof APIError) {
    if (e.statusCode === 429) return new AppError("Too many attempts. Wait a minute and try again.", "forbidden");
    if (e.statusCode === 422 || /already exists/i.test(e.message)) return new AppError("An account with this email already exists. Try signing in instead.", "conflict", { email: "Already registered" });
  }
  return new AppError(fallback, "forbidden");
}

// ------------------------------------------------------------------- Auth

export async function signUpAction(_: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async () => {
    const r = z.object({ name: z.string().trim().min(1, "Enter your name").max(80), email: EMAIL, password: PASSWORD }).safeParse(formToObject(fd));
    if (!r.success) throw new AppError("Please fix the highlighted fields.", "validation", Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
    await throttle("signup", r.data.email, 10, 5);
    let userId: string;
    try {
      const res = await getAuth().api.signUpEmail({ body: r.data, headers: await headers() });
      userId = res.user.id;
    } catch (e) { throw authError(e, "We couldn't create your account. Please try again."); }
    await ensureAccountRows(getDb(), userId);
    redirect("/dashboard");
  });
}

export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async () => {
    const email = EMAIL.safeParse(str(fd, "email")), password = str(fd, "password");
    if (!email.success || !password) throw new AppError("Enter your email and password.", "validation");
    await throttle("login", email.data);
    try { await getAuth().api.signInEmail({ body: { email: email.data, password }, headers: await headers() }); }
    catch (e) { throw authError(e, "Incorrect email or password."); }
    redirect("/dashboard");
  });
}

export async function signOutAction(): Promise<void> {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function requestResetAction(_: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async () => {
    const email = EMAIL.safeParse(str(fd, "email"));
    if (!email.success) throw new AppError("Please fix the highlighted fields.", "validation", { email: "Enter a valid email address" });
    await throttle("reset-request", email.data, 10, 3);
    try { await getAuth().api.requestPasswordReset({ body: { email: email.data, redirectTo: `${getEnv().BETTER_AUTH_URL}/reset-password` }, headers: await headers() }); }
    catch (e) { if (e instanceof APIError && e.statusCode === 429) throw authError(e, ""); }
    // Même réponse que le compte existe ou non (pas d'énumération de comptes).
    return { notice: "If an account exists for this email, a reset link has been generated." };
  });
}

export async function resetPasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  return guarded(fd, async () => {
    const pw = PASSWORD.safeParse(str(fd, "newPassword"));
    if (!pw.success) throw new AppError("Please fix the highlighted fields.", "validation", { newPassword: pw.error.issues[0].message });
    await throttle("reset", "", 10);
    try { await getAuth().api.resetPassword({ body: { newPassword: pw.data, token: str(fd, "token") } }); }
    catch (e) { throw authError(e, "This reset link is invalid or has expired. Request a new one."); }
    redirect("/login?notice=reset-done");
  });
}

// ---------------------------------------------------------------- Clients

export async function saveClientAction(id: string | null, _: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  return guarded(fd, async () => {
    const raw = formToObject(fd);
    if (id) { await clients.updateClient(getDb(), u.id, id, raw); redirect(`/clients/${id}?notice=client-saved`); }
    const newId = await clients.createClient(getDb(), u.id, raw);
    redirect(`/clients/${newId}?notice=client-created`);
  });
}

export async function deleteClientAction(id: string): Promise<void> {
  const u = await requireUser();
  await clients.deleteClient(getDb(), u.id, id);
  redirect("/clients?notice=client-deleted");
}

// --------------------------------------------------------------- Invoices

export async function saveInvoiceAction(id: string | null, _: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  return guarded(fd, async () => {
    const raw = formToObject(fd);
    if (id) { await invoices.updateInvoice(getDb(), u.id, id, raw); redirect(`/invoices/${id}?notice=invoice-saved`); }
    const newId = await invoices.createInvoice(getDb(), u.id, raw);
    redirect(`/invoices/${newId}?notice=invoice-created`);
  });
}

export async function setVoidedAction(id: string, voided: boolean): Promise<void> {
  const u = await requireUser();
  await invoices.setVoided(getDb(), u.id, id, voided);
  redirect(`/invoices/${id}?notice=${voided ? "invoice-voided" : "invoice-restored"}`);
}

export async function deleteInvoiceAction(id: string): Promise<void> {
  const u = await requireUser();
  await invoices.deleteInvoice(getDb(), u.id, id);
  redirect("/invoices?notice=invoice-deleted");
}

export async function importInvoicesAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  return guarded(fd, async () => {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("Choose a CSV file to import.", "validation", { file: "No file selected" });
    if (file.size > 300_000) throw new AppError("That file is too large (300 KB maximum).", "validation", { file: "File too large" });
    const report = await invoices.importInvoicesCsv(getDb(), u.id, await file.text(), { commit: true });
    if (report.committed) redirect(`/invoices?imported=${report.createdInvoices}`);
    return { error: `Nothing was imported: ${report.errors.length} row${report.errors.length === 1 ? " has" : "s have"} problems. Fix them and upload the file again.`, report };
  });
}

// --------------------------------------------------------------- Payments

export async function addPaymentAction(invoiceId: string, _: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  return guarded(fd, async () => {
    await payments.addPayment(getDb(), u.id, invoiceId, formToObject(fd));
    redirect(`/invoices/${invoiceId}?notice=payment-added`);
  });
}

export async function deletePaymentAction(paymentId: string): Promise<void> {
  const u = await requireUser();
  const invoiceId = await payments.deletePayment(getDb(), u.id, paymentId);
  redirect(`/invoices/${invoiceId}?notice=payment-deleted`);
}

// -------------------------------------------------------------- Reminders

export async function saveReminderAction(invoiceId: string, _: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  return guarded(fd, async () => {
    const markSent = str(fd, "intent") === "sent";
    await reminders.saveReminder(getDb(), u.id, invoiceId, formToObject(fd), markSent);
    redirect(`/invoices/${invoiceId}/reminders?notice=${markSent ? "reminder-sent" : "reminder-saved"}`);
  });
}

export async function resetReminderAction(invoiceId: string, kind: string): Promise<void> {
  const u = await requireUser();
  await reminders.resetReminder(getDb(), u.id, invoiceId, kind);
  redirect(`/invoices/${invoiceId}/reminders?notice=reminder-reset`);
}

// ---------------------------------------------------------------- Account

export async function updateProfileAction(_: FormState, fd: FormData): Promise<FormState> {
  const u = await requireUser();
  return guarded(fd, async () => {
    await account.updateProfile(getDb(), u.id, formToObject(fd));
    redirect("/settings?notice=profile-saved");
  });
}

/** Changement d'offre de TEST (aucun paiement). Refusé si ALLOW_TEST_PLAN_SWITCH n'est pas "true". */
export async function switchPlanTestAction(plan: string): Promise<void> {
  const u = await requireUser();
  await account.setPlanForTesting(getDb(), u.id, plan, getEnv().ALLOW_TEST_PLAN_SWITCH === "true");
  redirect("/billing?notice=plan-changed");
}

void parse;
