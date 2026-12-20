import { describe, it, expect } from "vitest";
import { parseMoneyToCents, formatMoney, centsToDecimal } from "@/lib/money";
import { isValidIsoDate, daysBetween, addDays } from "@/lib/dates";
import { computeStatus, bucketFor, balanceOf } from "@/lib/status";
import { parseCsv, csvCell, toCsv } from "@/lib/csv";
import { hashPassword, verifyPassword } from "@/lib/password";
import { suggestKind, templateGenerator, REMINDER_KINDS } from "@/lib/reminders";
import { PLANS, withinLimit } from "@/lib/plans";

describe("money", () => {
  it.each([
    ["1234.56", 123456], ["1,234.56", 123456], ["1.234,56", 123456], ["1234,56", 123456], ["1 234.5", 123450],
    ["$99", 9900], ["0.01", 1], ["1,000", 100000], ["12", 1200],
  ])("parses %s -> %i cents", (input, cents) => expect(parseMoneyToCents(input)).toBe(cents));
  it.each(["", "abc", "1.234", "1.2.3,4", "-5", "12.345", "1e5", "99999999999999"])("rejects %s", (s) => expect(parseMoneyToCents(s)).toBeNull());
  it("never loses a cent to floating point (0.1+0.2 style)", () => {
    expect(parseMoneyToCents("0.30")).toBe(30);
    expect(parseMoneyToCents("19.99")! * 3).toBe(5997);
  });
  it("formats", () => { expect(formatMoney(123456, "USD")).toBe("$1,234.56"); expect(centsToDecimal(5)).toBe("0.05"); expect(centsToDecimal(123450)).toBe("1234.50"); });
});

describe("dates", () => {
  it("validates real calendar dates", () => {
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2025-02-29")).toBe(false);
    expect(isValidIsoDate("2025-13-01")).toBe(false);
    expect(isValidIsoDate("01/02/2025")).toBe(false);
  });
  it("computes day differences across month/year boundaries", () => {
    expect(daysBetween("2024-12-31", "2025-01-01")).toBe(1);
    expect(daysBetween("2025-03-31", "2025-03-01")).toBe(-30);
    expect(addDays("2025-01-31", 1)).toBe("2025-02-01");
  });
});

describe("invoice status and aging", () => {
  const base = { amountCents: 10000, paidCents: 0, dueDate: "2025-06-10", voided: false };
  it("derives statuses", () => {
    expect(computeStatus(base, "2025-06-01")).toBe("open");
    expect(computeStatus(base, "2025-06-10")).toBe("open"); // le jour J n'est pas en retard
    expect(computeStatus(base, "2025-06-11")).toBe("overdue");
    expect(computeStatus({ ...base, paidCents: 4000 }, "2025-06-01")).toBe("partial");
    expect(computeStatus({ ...base, paidCents: 4000 }, "2025-07-01")).toBe("overdue");
    expect(computeStatus({ ...base, paidCents: 10000 }, "2025-07-01")).toBe("paid");
    expect(computeStatus({ ...base, voided: true }, "2025-07-01")).toBe("void");
  });
  it("buckets at the exact boundaries", () => {
    const due = "2025-01-01";
    expect(bucketFor(due, "2025-01-01")).toBe("not_due");
    expect(bucketFor(due, "2025-01-02")).toBe("d1_30");
    expect(bucketFor(due, "2025-01-31")).toBe("d1_30");   // 30 j
    expect(bucketFor(due, "2025-02-01")).toBe("d31_60");  // 31 j
    expect(bucketFor(due, "2025-03-02")).toBe("d31_60");  // 60 j
    expect(bucketFor(due, "2025-03-03")).toBe("d61_90");  // 61 j
    expect(bucketFor(due, "2025-04-01")).toBe("d61_90");  // 90 j
    expect(bucketFor(due, "2025-04-02")).toBe("d90_plus"); // 91 j
  });
  it("balance never negative", () => expect(balanceOf(100, 150)).toBe(0));
});

describe("csv", () => {
  it("parses quotes, commas, newlines, BOM and CRLF", () => {
    const rows = parseCsv('\uFEFFa,b\r\n"x, y","line1\nline2"\r\n"he said ""hi""",z\r\n');
    expect(rows).toEqual([["a", "b"], ["x, y", "line1\nline2"], ['he said "hi"', "z"]]);
  });
  it("rejects unterminated quotes", () => expect(() => parseCsv('a,"b')).toThrow());
  it("neutralises formula injection on export but keeps plain numbers", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe('"\'=HYPERLINK(""http://evil"")"');
    expect(csvCell("+1 555")).toBe("'+1 555");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("-12.50")).toBe("-12.50");
    expect(csvCell("Acme, Inc.")).toBe('"Acme, Inc."');
  });
  it("round-trips", () => {
    const rows = [["a,b", 'q"q', "n\nl"]];
    expect(parseCsv(toCsv(["h1", "h2", "h3"], rows))[1]).toEqual(["a,b", 'q"q', "n\nl"]);
  });
});

describe("password hashing", () => {
  it("verifies correct password, rejects wrong/tampered/malformed", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("pbkdf2-sha256$100000$")).toBe(true);
    expect(await verifyPassword({ hash: h, password: "correct horse battery" })).toBe(true);
    expect(await verifyPassword({ hash: h, password: "correct horse batterY" })).toBe(false);
    expect(await verifyPassword({ hash: h.slice(0, -4) + "AAAA", password: "correct horse battery" })).toBe(false);
    expect(await verifyPassword({ hash: "garbage", password: "x" })).toBe(false);
    expect(await verifyPassword({ hash: "pbkdf2-sha256$999999999$AA$AA", password: "x" })).toBe(false);
  });
  it("uses a unique salt each time", async () => expect(await hashPassword("same-password-1")).not.toBe(await hashPassword("same-password-1")));
});

describe("reminders", () => {
  it("suggests the right stage", () => {
    const due = "2025-05-10";
    expect(suggestKind(due, "2025-05-05")).toBe("before_due");
    expect(suggestKind(due, "2025-05-10")).toBe("on_due");
    expect(suggestKind(due, "2025-05-11")).toBe("first");
    expect(suggestKind(due, "2025-05-24")).toBe("first");
    expect(suggestKind(due, "2025-05-25")).toBe("second");
    expect(suggestKind(due, "2025-06-08")).toBe("second");
    expect(suggestKind(due, "2025-06-09")).toBe("final");
  });
  it("fills every placeholder for all five kinds", () => {
    const ctx = { clientName: "Dana Smith", invoiceNumber: "INV-7", totalAmount: "$1,000.00", balanceDue: "$600.00", dueDate: "10 May 2025", daysOverdue: 12, isPartiallyPaid: true, paidAmount: "$400.00", senderName: "Sam", businessName: "Pixel Co" };
    for (const { kind } of REMINDER_KINDS) {
      const d = templateGenerator.generate(kind, ctx);
      expect(d.subject).toContain("INV-7");
      expect(d.body).toContain("Hi Dana,");
      expect(d.body).toContain("$600.00");
      expect(d.body).toContain("$400.00");
      expect(d.body).toContain("Pixel Co");
      expect(`${d.subject}${d.body}`).not.toMatch(/undefined|\{|NaN/);
    }
  });
});

describe("plans", () => {
  it("matches the commercial brief prices and ordering", () => {
    expect([PLANS.free, PLANS.solo, PLANS.agency, PLANS.studio].map((p) => p.priceUsd)).toEqual([0, 19, 39, 79]);
    expect(PLANS.studio.maxClients).toBeNull();
  });
  it("limit check", () => { expect(withinLimit(3, 2)).toBe(true); expect(withinLimit(3, 3)).toBe(false); expect(withinLimit(null, 1e9)).toBe(true); });
});
