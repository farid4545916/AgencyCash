import Link from "next/link";
import type { ReactNode } from "react";
import { STATUS_LABEL, type InvoiceStatus, type BucketKeyed } from "@/lib/status";
import { formatMoney } from "@/lib/money";

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#12295C" />
      <rect x="6" y="17" width="5" height="9" rx="1.5" fill="#6F8BC9" /><rect x="13.5" y="12" width="5" height="14" rx="1.5" fill="#D9B25F" />
      <rect x="21" y="6" width="5" height="20" rx="1.5" fill="#EAF0FF" />
    </svg>
  );
}

export const StatusBadge = ({ status }: { status: InvoiceStatus }) => <span className={`badge ${status}`}>{STATUS_LABEL[status]}</span>;

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </header>
  );
}

export function Empty({ title, text, cta }: { title: string; text: string; cta?: { href: string; label: string } }) {
  return (
    <div className="empty">
      <h3>{title}</h3><p>{text}</p>
      {cta && <Link className="btn primary" href={cta.href}>{cta.label}</Link>}
    </div>
  );
}

export const Money = ({ cents, currency }: { cents: number; currency: string }) => <span className="num">{formatMoney(cents, currency)}</span>;

export function Notice({ text, kind = "ok" }: { text?: string; kind?: "ok" | "info" | "warn" | "error" }) {
  return text ? <div role="status" className={`alert ${kind}`}>{text}</div> : null;
}

const COLORS = ["var(--b0)", "var(--b1)", "var(--b2)", "var(--b3)", "var(--b4)"];

/** Bande d'ancienneté : la part de chaque tranche d'âge dans les sommes à recevoir. */
export function AgingStrip({ buckets, currency }: { buckets: (BucketKeyed & { label: string; count: number; cents: number })[]; currency: string }) {
  const total = buckets.reduce((s, b) => s + b.cents, 0);
  return (
    <>
      <div className="strip" role="img" aria-label={`Receivables by age: ${buckets.map((b) => `${b.label} ${formatMoney(b.cents, currency)}`).join(", ")}`}>
        {total === 0 ? <span style={{ flexGrow: 1 }} /> : buckets.map((b, i) => b.cents > 0 && <span key={b.key} style={{ flexGrow: b.cents, background: COLORS[i] }} />)}
      </div>
      <div className="strip-legend">
        {buckets.map((b, i) => (
          <div key={b.key} style={{ ["--c" as string]: COLORS[i] }}>
            <small>{b.label}</small><b className="num">{formatMoney(b.cents, currency)}</b>
            <small>{b.count} invoice{b.count === 1 ? "" : "s"}</small>
          </div>
        ))}
      </div>
    </>
  );
}

export function MonthlyBars({ data, currency }: { data: { month: string; cents: number }[]; currency: string }) {
  const max = Math.max(...data.map((d) => d.cents), 1);
  return (
    <div className="bars" role="img" aria-label={`Payments received per month: ${data.map((d) => `${d.month} ${formatMoney(d.cents, currency)}`).join(", ")}`}>
      {data.map((d) => (
        <div key={d.month} title={`${d.month}: ${formatMoney(d.cents, currency)}`}>
          <span className="num">{d.cents > 0 ? formatMoney(d.cents, currency).replace(/\.00$/, "") : ""}</span>
          <i style={{ height: `${Math.max((d.cents / max) * 100, 1.5)}%` }} />
          <span>{new Date(`${d.month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</span>
        </div>
      ))}
    </div>
  );
}

export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
export type SP = Promise<Record<string, string | string[] | undefined>>;
