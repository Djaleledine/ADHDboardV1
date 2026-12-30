import React from "react";
import Link from "next/link";

export default function TermsPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold">VeloCanvas</Link>
          <nav className="flex gap-4 text-xs" style={{ color: "var(--vc-text-muted)" }}>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/legal/dpa">DPA</Link>
            <Link href="/legal/mentions-legales">Mentions légales</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-12 text-sm leading-relaxed sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Terms of Service (EU)</h1>
        <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>
          Effective date: December 2026 · Pricing currency: EUR (€)
        </p>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">1. Service &amp; Accounts</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            VeloCanvas provides collaborative spatial boards, focus tools, mobile PWA companion
            workflows, and real-time Yjs CRDT synchronization hosted in the European Union. You are
            responsible for safeguarding credentials and authorized team seats.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">2. EU Billing, VAT &amp; Right of Withdrawal</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            Subscriptions are billed in EUR via Stripe Payments Europe Ltd (Dublin). Cross-border EU
            B2B buyers with a valid VIES VAT ID benefit from 0% reverse charge; domestic buyers and
            consumers pay applicable EU VAT. For consumer orders requesting immediate digital access,
            an explicit waiver of the 14-day withdrawal right (Consumer Rights Directive Art. 16(m))
            is captured before checkout.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">3. 3-Click Cancellation Guarantee</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            In compliance with French Loi Pouvoir d&apos;Achat and German § 312k BGB, paid plans can
            be canceled anytime in ≤ 3 clicks under{" "}
            <Link href="/settings/billing" className="underline" style={{ color: "var(--vc-accent)" }}>
              Settings → Billing
            </Link>
            . Paid access continues through the end of the current billing period.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">4. Customer Ownership &amp; Acceptable Use</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            You retain 100% ownership of all boards, notes, imports, and media stored in VeloCanvas.
            Abusive traffic, unauthorized probing, unlawful content, or bypassing authentication and
            rate-limiting controls are prohibited.
          </p>
        </section>
      </main>
    </div>
  );
}
