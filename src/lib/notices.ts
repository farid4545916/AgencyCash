/** Messages "flash" autorisés via ?notice=clé (liste blanche : jamais de texte libre dans l'URL). */
export const NOTICES: Record<string, string> = {
  "client-created": "Client added.",
  "client-saved": "Client updated.",
  "client-deleted": "Client and their invoices deleted.",
  "invoice-created": "Invoice created.",
  "invoice-saved": "Invoice updated.",
  "invoice-deleted": "Invoice deleted.",
  "invoice-voided": "Invoice voided. It no longer counts toward what you're owed.",
  "invoice-restored": "Invoice restored.",
  "payment-added": "Payment recorded.",
  "payment-deleted": "Payment removed.",
  "reminder-saved": "Message saved.",
  "reminder-sent": "Message saved and marked as sent.",
  "reminder-reset": "Message reset to the generated draft.",
  "profile-saved": "Settings saved.",
  "plan-changed": "Plan changed (test mode, no payment taken).",
  "reset-done": "Password updated. Sign in with your new password.",
};
export const noticeText = (key: string | string[] | undefined) => (typeof key === "string" ? NOTICES[key] : undefined);
