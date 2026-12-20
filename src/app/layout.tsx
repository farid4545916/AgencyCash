import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "AgencyCash: Get Paid Faster. Stay in Control.", template: "%s · AgencyCash" },
  description: "Track invoices, spot late payments and send professional reminders. Built for small agencies, studios and freelancers.",
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F3F5F9" }, { media: "(prefers-color-scheme: dark)", color: "#08112A" }] };

// Applique le thème enregistré avant le premier rendu (évite le flash).
const themeScript = `try{var t=localStorage.getItem("ac-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
