import React from "react";
import Link from "next/link";

export default function MentionsLegalesPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold">VeloCanvas</Link>
          <nav className="flex gap-4 text-xs" style={{ color: "var(--vc-text-muted)" }}>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/legal/terms">Terms</Link>
            <Link href="/legal/dpa">DPA</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-12 text-sm leading-relaxed sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Mentions légales / Impressum</h1>
        <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>
          French LCEN (Art. 6-III) &amp; German DDG § 5 Legal Notice
        </p>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">Publisher / Éditeur / Diensteanbieter</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            <strong>VeloCanvas EU</strong><br />
            Contact: <a href="mailto:legal@velocanvas.eu" className="underline" style={{ color: "var(--vc-accent)" }}>legal@velocanvas.eu</a><br />
            Privacy / DPO: <a href="mailto:dpo@velocanvas.eu" className="underline" style={{ color: "var(--vc-accent)" }}>dpo@velocanvas.eu</a><br />
            EU corporate registration, registered office address, and VAT identification number are
            published on every sequential EUR invoice prior to commercial launch.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">Hosting / Hébergement / Hosting-Provider</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            Web &amp; API Edge Compute: <strong>Vercel Inc.</strong> — EU Region (Frankfurt `fra1` / Paris `cdg1`).<br />
            Real-Time Sync, PostgreSQL 16 &amp; Redis: <strong>Railway Corp.</strong> — EU Region (Amsterdam `ams`).<br />
            Transactional Email Relay: <strong>Brevo (Sendinblue SAS)</strong> — Paris, France (EU).
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">EU Consumer Dispute Resolution</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            For consumer inquiries, please contact support@velocanvas.eu first. We aim to resolve
            all disputes amicably within 14 days.
          </p>
        </section>
      </main>
    </div>
  );
}
