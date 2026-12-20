import { daysBetween } from "./dates";

export type ReminderKind = "before_due" | "on_due" | "first" | "second" | "final";

export const REMINDER_KINDS: { kind: ReminderKind; label: string; hint: string }[] = [
  { kind: "before_due", label: "Before due date", hint: "A friendly heads-up a few days ahead." },
  { kind: "on_due", label: "Due today", hint: "Sent on the due date." },
  { kind: "first", label: "First reminder", hint: "1–14 days late. Polite and assuming an oversight." },
  { kind: "second", label: "Second reminder", hint: "15–29 days late. Direct and asks for a date." },
  { kind: "final", label: "Final notice", hint: "30+ days late. Formal, sets a clear deadline." },
];

export const isReminderKind = (v: string): v is ReminderKind => REMINDER_KINDS.some((k) => k.kind === v);

export interface ReminderContext {
  clientName: string;
  invoiceNumber: string;
  totalAmount: string; // déjà formaté, ex. "$1,200.00"
  balanceDue: string;
  dueDate: string; // déjà formaté
  daysOverdue: number; // > 0 si en retard
  isPartiallyPaid: boolean;
  paidAmount: string;
  senderName: string;
  businessName: string;
}

export interface ReminderDraft { subject: string; body: string }

/**
 * Interface du générateur. Le MVP utilise des modèles à règles (ci-dessous),
 * SANS aucune IA connectée. Pour brancher plus tard un vrai modèle, il suffit
 * d'implémenter cette interface (génération côté serveur) sans toucher à l'UI.
 */
export interface ReminderGenerator {
  generate(kind: ReminderKind, ctx: ReminderContext): ReminderDraft;
}

const firstName = (full: string) => full.trim().split(/\s+/)[0] || "there";
const signoff = (c: ReminderContext) =>
  `Best regards,\n${c.senderName || c.businessName || "Accounts team"}${c.senderName && c.businessName ? `\n${c.businessName}` : ""}`;
const partial = (c: ReminderContext) =>
  c.isPartiallyPaid ? ` Thank you for the ${c.paidAmount} already received; the remaining balance is ${c.balanceDue}.` : "";

export const templateGenerator: ReminderGenerator = {
  generate(kind, c) {
    const hi = `Hi ${firstName(c.clientName)},`;
    const ref = `invoice ${c.invoiceNumber}`;
    switch (kind) {
      case "before_due":
        return {
          subject: `Upcoming payment: ${ref} due ${c.dueDate}`,
          body: `${hi}\n\nA quick note that ${ref} for ${c.balanceDue} is due on ${c.dueDate}.${partial(c)}\n\nIf it has already been scheduled, please ignore this message. Otherwise, let me know if you need anything from our side to process it.\n\n${signoff(c)}`,
        };
      case "on_due":
        return {
          subject: `${ref} is due today`,
          body: `${hi}\n\nThis is a reminder that ${ref} for ${c.balanceDue} is due today (${c.dueDate}).${partial(c)}\n\nThe payment details are on the invoice. Please reply if there is anything holding it up.\n\n${signoff(c)}`,
        };
      case "first":
        return {
          subject: `Reminder: ${ref} was due ${c.dueDate}`,
          body: `${hi}\n\nOur records show that ${ref} for ${c.balanceDue} was due on ${c.dueDate} and is now ${c.daysOverdue} day${c.daysOverdue === 1 ? "" : "s"} past due.${partial(c)}\n\nIt may simply have slipped through. Could you confirm when we can expect payment? If it has already been sent, thank you, and please disregard this message.\n\n${signoff(c)}`,
        };
      case "second":
        return {
          subject: `Second reminder: ${ref} is ${c.daysOverdue} days overdue`,
          body: `${hi}\n\nI'm following up on ${ref}, which was due on ${c.dueDate}. The outstanding balance of ${c.balanceDue} is now ${c.daysOverdue} days overdue.${partial(c)}\n\nPlease let me know today when payment will be made, or tell me if there is a problem with the invoice so we can resolve it quickly.\n\n${signoff(c)}`,
        };
      case "final":
        return {
          subject: `Final notice: ${ref} is ${c.daysOverdue} days overdue`,
          body: `${hi}\n\nDespite our earlier reminders, ${ref} (due ${c.dueDate}) remains unpaid. The outstanding balance is ${c.balanceDue}, now ${c.daysOverdue} days overdue.${partial(c)}\n\nPlease arrange full payment within 7 days of this message. If you cannot, contact me immediately so we can agree on a payment plan. Without a response, we will need to review how we proceed with this account.\n\n${signoff(c)}`,
        };
    }
  },
};

/** Propose le type de relance adapté à la situation de la facture. */
export function suggestKind(dueDate: string, today: string): ReminderKind {
  const late = daysBetween(dueDate, today);
  if (late < 0) return "before_due";
  if (late === 0) return "on_due";
  if (late < 15) return "first";
  if (late < 30) return "second";
  return "final";
}
