import React from "react";
import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold">VeloCanvas</Link>
          <nav className="flex gap-4 text-xs" style={{ color: "var(--vc-text-muted)" }}>
            <Link href="/legal/terms">Terms</Link>
            <Link href="/legal/dpa">DPA</Link>
            <Link href="/legal/mentions-legales">Mentions légales</Link>
            <Link href="/trust">Trust Center</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-12 text-sm leading-relaxed sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Privacy Policy (GDPR — EU 2016/679)</h1>
        <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>
          Effective date: December 2026 · Controller contact: privacy@velocanvas.eu
        </p>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">1. Data We Process &amp; Legal Basis</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            We process account identity (name, email, locale, hashed password or WebAuthn public
            key), workspace/board content, session metadata (IP address, user agent), billing records
            (EUR invoices, VAT IDs), and explicit consent records. Legal bases are contract
            performance (Art. 6(1)(b)), legal obligation for EU VAT accounting (Art. 6(1)(c)),
            legitimate security interest (Art. 6(1)(f)), and explicit consent for optional EU AI
            processing (Art. 6(1)(a)).
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">2. EU Data Residency &amp; Zero Tracking</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            Production web compute runs in Frankfurt (`fra1`) and real-time sync/PostgreSQL/Redis
            run in Amsterdam (`ams`). Transactional emails use Brevo EU (Paris). We deploy zero
            third-party advertising cookies or cross-site trackers.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">3. Your GDPR Rights (Art. 15–22)</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            You can exercise your right of access and portability (Art. 15 &amp; 20) via{" "}
            <Link href="/settings/privacy" className="underline" style={{ color: "var(--vc-accent)" }}>
              Privacy Settings → Download JSON export
            </Link>
            , withdraw consent anytime, or erase your account (Art. 17) directly in-app. You also
            have the right to lodge a complaint with your national EU supervisory authority (e.g.,
            CNIL in France, BfDI in Germany, AP in the Netherlands).
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">4. EU AI Act Transparency (Art. 50 &amp; Art. 5)</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            Optional AI Cue Deck synthesis routes exclusively to Mistral AI (Paris, EU) or your
            self-hosted Ollama instance and requires explicit opt-in consent. VeloCanvas never
            performs emotion recognition or biometric profiling.
          </p>
        </section>
      </main>
    </div>
  );
}
