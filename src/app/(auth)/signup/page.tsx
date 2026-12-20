import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "../shell";
import { ActionForm, Field } from "@/components/forms";
import { signUpAction } from "../../actions";
import { getSessionUser } from "@/lib/session";

export const metadata = { title: "Create account" };
export default async function SignUp() {
  if (await getSessionUser()) redirect("/dashboard");
  return (
    <AuthShell title="Create your account" sub="Free plan: 3 clients and 10 invoices. No card needed.">
      <ActionForm action={signUpAction} submit="Create account" pendingLabel="Creating account…">
        <Field name="name" label="Your name" required autoComplete="name" />
        <Field name="email" label="Work email" type="email" required autoComplete="email" inputMode="email" />
        <Field name="password" label="Password" type="password" required autoComplete="new-password" hint="At least 10 characters. A passphrase works well." />
      </ActionForm>
      <p className="muted small" style={{ marginTop: 22 }}>Already have an account? <Link href="/login">Sign in</Link></p>
    </AuthShell>
  );
}

export const dynamic = "force-dynamic";
