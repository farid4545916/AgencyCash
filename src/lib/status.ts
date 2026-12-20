import { daysBetween } from "./dates";

export type InvoiceStatus = "paid" | "overdue" | "partial" | "open" | "void";

export const STATUS_LABEL: Record<InvoiceStatus, string> = {
  paid: "Paid",
  overdue: "Overdue",
  partial: "Partially paid",
  open: "Open",
  void: "Void",
};

export interface StatusInput {
  amountCents: number;
  paidCents: number;
  dueDate: string;
  voided: boolean;
}

/** Statut calculé automatiquement : jamais saisi à la main, donc jamais obsolète. */
export function computeStatus(i: StatusInput, today: string): InvoiceStatus {
  if (i.voided) return "void";
  if (i.paidCents >= i.amountCents) return "paid";
  if (i.dueDate < today) return "overdue";
  if (i.paidCents > 0) return "partial";
  return "open";
}

export const balanceOf = (amountCents: number, paidCents: number) => Math.max(0, amountCents - paidCents);

export type BucketKeyed = { key: AgingBucket };
export type AgingBucket = "not_due" | "d1_30" | "d31_60" | "d61_90" | "d90_plus";

export const BUCKETS: { key: AgingBucket; label: string }[] = [
  { key: "not_due", label: "Not yet due" },
  { key: "d1_30", label: "1–30 days late" },
  { key: "d31_60", label: "31–60 days late" },
  { key: "d61_90", label: "61–90 days late" },
  { key: "d90_plus", label: "Over 90 days late" },
];

/** Une facture échue le jour J n'est pas encore en retard (retard dès J+1). */
export function bucketFor(dueDate: string, today: string): AgingBucket {
  const late = daysBetween(dueDate, today);
  if (late <= 0) return "not_due";
  if (late <= 30) return "d1_30";
  if (late <= 60) return "d31_60";
  if (late <= 90) return "d61_90";
  return "d90_plus";
}
