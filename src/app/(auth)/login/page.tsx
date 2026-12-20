import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "../shell";
import { ActionForm, Field } from "@/components/forms";
import { signInAction } from "../../actions";
import { getSessionUser } from "@/lib/session";
import { noticeText } from "@/lib/notices";
import { Notice, first, type SP } from "@/components/ui";

export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: SP }) {
  if (await getSessionUser()) redirect("/dashboard");
  const notice = noticeText(first((await searchParams).notice));
  return (
    <AuthShell title="Welcome back" sub="Sign in to your AgencyCash account.">
      <Notice text={notice} />
      <ActionForm action={signInAction} submit="Sign in" pendingLabel="Signing in…">
        <Field name="email" label="Email" type="email" required autoComplete="email" inputMode="email" />
        <Field name="password" label="Password" type="password" required autoComplete="current-password" />
        <p className="small" style={{ margin: "-6px 0 16px" }}><Link href="/forgot-password">Forgot your password?</Link></p>
      </ActionForm>
      <p className="muted small" style={{ marginTop: 22 }}>New to AgencyCash? <Link href="/signup">Create a free account</Link></p>
    </AuthShell>
  );
}

export const dynamic = "force-dynamic";
