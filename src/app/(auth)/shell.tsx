import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, AgingStrip } from "@/components/ui";
import { ThemeToggle } from "@/components/client-bits";

const art = [
  { key: "not_due", label: "Not due", count: 0, cents: 48 }, { key: "d1_30", label: "1–30", count: 0, cents: 27 },
  { key: "d31_60", label: "31–60", count: 0, cents: 14 }, { key: "d61_90", label: "61–90", count: 0, cents: 7 }, { key: "d90_plus", label: "90+", count: 0, cents: 4 },
] as const;

export function AuthShell({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-art">
        <Link href="/" className="brand" style={{ color: "#EAF0FF" }}><Logo />AgencyCash</Link>
        <div>
          <h2>Know exactly who owes you, and for how long.</h2>
          <div className="strip" aria-hidden style={{ marginTop: 28 }}>
            {art.map((a, i) => <span key={a.key} style={{ flexGrow: a.cents, background: `var(--b${i})` }} />)}
          </div>
        </div>
        <p style={{ opacity: .7, fontSize: ".9rem" }}>Get Paid Faster. Stay in Control.</p>
      </aside>
      <main className="auth-form">
        <div style={{ position: "absolute", top: 14, right: 14 }}><ThemeToggle /></div>
        <h1>{title}</h1><p className="sub">{sub}</p>
        {children}
      </main>
    </div>
  );
}
void AgingStrip;
