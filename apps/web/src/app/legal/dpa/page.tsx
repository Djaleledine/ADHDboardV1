import React from "react";
import Link from "next/link";

const SUBPROCESSORS = [
  ["Vercel Inc. (fra1/cdg1)", "Web & API edge compute", "EU (Frankfurt/Paris)"],
  ["Railway Corp. (ams)", "Yjs Sync, PostgreSQL 16, Redis", "EU (Amsterdam)"],
  ["Brevo (Sendinblue SAS)", "Transactional auth & OTP emails", "EU (Paris, France)"],
  ["Stripe Payments Europe Ltd", "EUR billing, SEPA, VAT OSS", "EU (Dublin, Ireland)"],
  ["Mistral AI SAS (opt-in)", "Optional AI Cue Deck synthesis", "EU (Paris, France)"],
] as const;

export default function DpaPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold">VeloCanvas</Link>
          <nav className="flex gap-4 text-xs" style={{ color: "var(--vc-text-muted)" }}>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/legal/terms">Terms</Link>
            <Link href="/trust">Trust Center</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-12 text-sm leading-relaxed sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight">Data Processing Agreement (GDPR Art. 28)</h1>
        <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>
          Version 1.0 · Effective December 2026 · DPO / Security: dpo@velocanvas.eu
        </p>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">1. Scope &amp; Roles</h2>
          <p style={{ color: "var(--vc-text-muted)" }}>
            For workspace and board content uploaded by an Organization, the Customer acts as Data
            Controller and VeloCanvas acts as Data Processor under Article 28 of Regulation (EU)
            2016/679 (GDPR). Processing occurs solely on documented instructions to provide, secure,
            and maintain the service.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">2. Technical &amp; Organizational Measures (Art. 32)</h2>
          <ul className="list-disc space-y-1 pl-5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
            <li>TLS 1.3 encryption in transit and AES-256-GCM encryption for stored secrets &amp; integration tokens.</li>
            <li>Node scrypt password hashing (N=16384, r=8, p=1), WebAuthn Passkeys, and single-use signed WS tickets.</li>
            <li>Per-request cryptographic nonce CSP and strict SSRF protections on webhooks and AI proxy routes.</li>
            <li>Automated DSAR export (Art. 15/20) and transactional erasure with immediate session revocation (Art. 17).</li>
          </ul>
        </section>

        <section className="space-y-3 rounded-2xl border p-6" style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}>
          <h2 className="text-lg font-semibold">3. Authorized Sub-Processors</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b" style={{ borderColor: "var(--vc-border)", color: "var(--vc-text-muted)" }}>
                <tr>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2 pr-4">Service</th>
                  <th className="py-2">Location</th>
                </tr>
              </thead>
              <tbody>
                {SUBPROCESSORS.map(([entity, service, loc]) => (
                  <tr key={entity} className="border-b last:border-b-0" style={{ borderColor: "var(--vc-border)" }}>
                    <td className="py-2 pr-4 font-medium">{entity}</td>
                    <td className="py-2 pr-4" style={{ color: "var(--vc-text-muted)" }}>{service}</td>
                    <td className="py-2">{loc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>
            Customers receive 30 days&apos; prior notice before any new sub-processor is authorized.
            Enterprise customers may request a countersigned PDF copy via dpo@velocanvas.eu.
          </p>
        </section>
      </main>
    </div>
  );
}
