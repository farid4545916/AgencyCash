"use client";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="lp" style={{ padding: "96px 0", textAlign: "center" }}>
      <h1>Something went wrong</h1>
      <p className="muted" style={{ margin: "10px 0 22px" }}>{error.message && !error.digest ? error.message : "An unexpected error occurred. Your data was not changed."}</p>
      <button className="btn primary" onClick={reset}>Try again</button>
    </main>
  );
}
