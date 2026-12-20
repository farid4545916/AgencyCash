import Link from "next/link";
import { AuthShell } from "../shell";
import { ActionForm, Field } from "@/components/forms";
import { resetPasswordAction } from "../../actions";
import { first, type SP } from "@/components/ui";

export const metadata = { title: "Choose a new password" };
export default async function Reset({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const token = first(sp.token);
  if (!token || first(sp.error)) {
    return (
      <AuthShell title="Link not valid" sub="This reset link is invalid or has expired.">
        <Link className="btn primary" href="/forgot-password">Request a new link</Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Choose a new password" sub="Use at least 10 characters.">
      <ActionForm action={resetPasswordAction} submit="Update password" pendingLabel="Updating…">
        <input type="hidden" name="token" value={token} />
        <Field name="newPassword" label="New password" type="password" required autoComplete="new-password" />
      </ActionForm>
    </AuthShell>
  );
}

export const dynamic = "force-dynamic";
