import { z } from "zod";
import { AppError, type FieldErrors } from "./errors";
import { CURRENCIES, parseMoneyToCents } from "./money";
import { isValidIsoDate } from "./dates";
import { REMINDER_KINDS } from "./reminders";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`).default("");
const isoDate = (label: string) =>
  z.string().trim().refine(isValidIsoDate, `${label} must be a valid date`);
const money = (label: string) =>
  z.string().trim().transform((v, ctx) => {
    const cents = parseMoneyToCents(v);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: "custom", message: `${label} must be a positive amount with at most 2 decimals` });
      return z.NEVER;
    }
    return cents;
  });

export const clientSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Keep this under 120 characters"),
  company: text(120),
  email: z.string().trim().max(254).default("").refine((v) => v === "" || EMAIL.test(v), "Enter a valid email address"),
  phone: text(40),
  address: text(300),
  country: text(80),
  notes: text(2000),
});
export type ClientInput = z.infer<typeof clientSchema>;

export const invoiceSchema = z
  .object({
    clientId: z.string().trim().min(1, "Choose a client"),
    number: z.string().trim().min(1, "Invoice number is required").max(40, "Keep this under 40 characters"),
    issueDate: isoDate("Issue date"),
    dueDate: isoDate("Due date"),
    currency: z.enum(CURRENCIES, "Choose a supported currency"),
    amount: money("Amount"),
    notes: text(2000),
  })
  .refine((v) => v.dueDate >= v.issueDate, { path: ["dueDate"], message: "Due date can't be before the issue date" });
export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const paymentSchema = z.object({
  amount: money("Amount"),
  paidOn: isoDate("Payment date"),
  method: text(40),
  reference: text(120),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const profileSchema = z.object({
  businessName: text(120),
  senderName: text(80),
  defaultCurrency: z.enum(CURRENCIES, "Choose a supported currency"),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const reminderSchema = z.object({
  kind: z.enum(REMINDER_KINDS.map((k) => k.kind) as [string, ...string[]], "Unknown reminder type"),
  subject: z.string().trim().min(1, "Subject is required").max(200, "Keep this under 200 characters"),
  body: z.string().trim().min(1, "Message is required").max(5000, "Keep this under 5,000 characters"),
});

/** Valide des données brutes ; lève une AppError avec les erreurs par champ. */
export function parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fieldErrors: FieldErrors = {};
  for (const issue of r.error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  throw new AppError("Please fix the highlighted fields.", "validation", fieldErrors);
}

/** Extrait un objet de chaînes depuis un FormData (ignore les champs non-texte). */
export function formToObject(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") out[k] = v;
  return out;
}
