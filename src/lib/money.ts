export const CURRENCIES = ["USD", "GBP", "EUR", "CAD", "AUD", "CHF"] as const;
export type Currency = (typeof CURRENCIES)[number];

export function isCurrency(v: string): v is Currency {
  return (CURRENCIES as readonly string[]).includes(v);
}

/**
 * Convertit une saisie ("1,234.56", "1234,56", "1 234.5") en centimes entiers,
 * sans jamais passer par un nombre flottant. Retourne null si invalide OU ambiguë :
 * "12.345" est refusé (12,345 ou 12 345 ?), "1,000" est lu comme mille.
 */
export function parseMoneyToCents(input: string): number | null {
  const s = input.trim().replace(/[\s\u00a0']/g, "").replace(/^[$£€]/, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const GROUPED = /^\d{1,3}([.,]\d{3})+$/; // regroupement par milliers cohérent
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let intPart: string;
  let frac = "";
  if (lastDot >= 0 && lastComma >= 0) {
    const sep = lastDot > lastComma ? "." : ",";
    const idx = s.lastIndexOf(sep);
    intPart = s.slice(0, idx);
    frac = s.slice(idx + 1);
    if (!GROUPED.test(intPart) || intPart.includes(sep)) return null;
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? "," : ".";
    const parts = s.split(sep);
    const after = parts[parts.length - 1];
    if (parts.length === 2 && after.length >= 1 && after.length <= 2) {
      intPart = parts[0]; frac = after; // séparateur décimal
    } else if (sep === "," && GROUPED.test(s)) {
      intPart = s; // 1,000 ou 1,000,000
    } else if (sep === "." && parts.length > 2 && GROUPED.test(s)) {
      intPart = s; // 1.000.000 (style européen)
    } else return null; // ex. 12.345 : ambigu
  } else intPart = s;
  const digits = intPart.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits) || digits.length > 11) return null;
  const cents = Number(digits) * 100 + Number(frac.padEnd(2, "0") || "0");
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/** Montant décimal brut pour les exports CSV (ex: "1234.50"). */
export function centsToDecimal(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
