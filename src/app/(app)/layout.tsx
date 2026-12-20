import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDb } from "@/lib/db";
import { getSubscription } from "@/services/account";
import { Logo } from "@/components/ui";
import { Nav, ThemeToggle } from "@/components/client-bits";
import { signOutAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { plan } = await getSubscription(getDb(), user.id);
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/dashboard" className="brand"><Logo />AgencyCash</Link>
        <Nav />
        <div className="side-foot">
          <Link href="/billing" className="plan-chip"><span>{plan.name} plan</span><span className="muted">{plan.id === "studio" ? "" : "Upgrade"}</span></Link>
          <div className="actions" style={{ justifyContent: "space-between" }}>
            <span className="muted small" title={user.email} style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: 130 }}>{user.name}</span>
            <ThemeToggle />
            <form action={signOutAction}><button className="btn sm" type="submit">Sign out</button></form>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
