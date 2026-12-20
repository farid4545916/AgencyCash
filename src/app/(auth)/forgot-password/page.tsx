import Link from "next/link";
import { AuthShell } from "../shell";
import { ActionForm, Field } from "@/components/forms";
import { requestResetAction } from "../../actions";
import { getEnv } from "@/lib/db";

export const metadata = { title: "Reset password" };
export default function Forgot() {
  const devOutbox = getEnv().ENABLE_DEV_OUTBOX === "true";
  return (
    <AuthShell title="Reset your password" sub="Enter your email and we'll generate a reset link.">
      <div className="alert warn" role="note">
        <strong>E-mail delivery isn't operational yet.</strong>{" "}
        {devOutbox ? <>In this test environment the reset link appears in the <Link href="/dev/outbox">simulated outbox</Link> instead of your inbox.</>
          : <>Password reset links can't be e-mailed yet. Contact support to recover access to your account.</>}
      </div>
      <ActionForm action={requestResetAction} submit="Generate reset link" pendingLabel="Working…">
        <Field name="email" label="Email" type="email" required autoComplete="email" inputMode="email" />
      </ActionForm>
      <p className="muted small" style={{ marginTop: 22 }}><Link href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}

export const dynamic = "force-dynamic";
