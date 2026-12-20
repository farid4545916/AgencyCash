import Link from "next/link";
export default function NotFound() {
  return (
    <main className="lp" style={{ padding: "96px 0", textAlign: "center" }}>
      <h1>Page not found</h1>
      <p className="muted" style={{ margin: "10px 0 22px" }}>The page you're looking for doesn't exist or was moved.</p>
      <Link className="btn primary" href="/dashboard">Go to dashboard</Link>
    </main>
  );
}
