"use client";
import { useActionState } from "react";
import { importInvoicesAction } from "@/app/actions";
import { Field } from "@/components/forms";
import type { FormState } from "@/lib/action";

type Report = { errors: { line: number; messages: string[] }[] };

export function ImportForm() {
  const [state, action, pending] = useActionState(importInvoicesAction, {} as FormState);
  const report = state.report as Report | undefined;
  return (
    <form action={action} noValidate>
      {state.error && <div role="alert" className="alert error">{state.error}</div>}
      <div className="field"><label htmlFor="file">CSV file</label>
        <input id="file" name="file" type="file" accept=".csv,text/csv" className="input" aria-invalid={state.fieldErrors?.file ? true : undefined} />
        {state.fieldErrors?.file && <span className="err">{state.fieldErrors.file}</span>}</div>
      {report?.errors?.length ? (
        <div className="table-wrap" style={{ marginBottom: 16, maxHeight: 280, overflow: "auto" }}><table><thead><tr><th>Line</th><th>Problem</th></tr></thead>
          <tbody>{report.errors.slice(0, 50).map((e) => <tr key={e.line}><td className="num">{e.line}</td><td>{e.messages.join("; ")}</td></tr>)}</tbody></table></div>
      ) : null}
      <button className="btn primary" disabled={pending}>{pending ? "Importing…" : "Import invoices"}</button>
    </form>
  );
}
void Field;
