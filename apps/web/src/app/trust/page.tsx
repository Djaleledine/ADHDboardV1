import React from "react";
import Link from "next/link";
import { Lock, Server, ShieldCheck, Globe } from "lucide-react";

const SUB_PROCESSORS = [
  { name: "Vercel Inc. (EU Region)", role: "Web & API edge compute", region: "Frankfurt (fra1) / Paris (cdg1)", basis: "SCC + EU-US DPF" },
  { name: "Railway Corp. (EU Metal)", role: "Yjs CRDT Sync Server, Postgres 16 & Redis", region: "Amsterdam (ams), EU", basis: "DPA + SCC" },
  { name: "Brevo (Sendinblue SAS)", role: "Transactional auth & OTP emails", region: "Paris, France (EU)", basis: "French entity · GDPR Art. 28" },
  { name: "Stripe Payments Europe Ltd", role: "EUR Billing, SEPA, 3DS2 & VAT OSS", region: "Dublin, Ireland (EU)", basis: "EU entity · GDPR Art. 28" },
  { name: "Mistral AI SAS (opt-in only)", role: "Optional AI Cue Deck synthesis", region: "Paris, France (EU)", basis: "Opt-in Art. 50 · Zero training" },
];

export default function TrustCenterPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold">
            VeloCanvas
          </Link>
          <div className="flex items-center gap-4 text-xs font-medium" style={{ color: "var(--vc-text-muted)" }}>
            <Link href="/legal/dpa">DPA</Link>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/accessibility">Accessibility</Link>
            <Link href="/pricing">Pricing</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
        <section>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--vc-success)" }}>
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            European Trust Center
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            EU Data Residency, Security &amp; Honest Architecture
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
            VeloCanvas is engineered to keep European customer data inside EU/EEA infrastructure
            (`fra1` compute, `ams` real-time sync &amp; Postgres 16) with zero third-party ad
            trackers, zero US runtime CDN pings, and strict opt-in EU AI controls.
          </p>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: Server,
              title: "EU Compute & Storage",
              body: "Web API routes execute in Frankfurt (`fra1`). Real-time Yjs CRDT sync, Postgres 16, and Redis operate in Amsterdam (`ams`).",
            },
            {
              icon: Lock,
              title: "Hardened Auth & Isolation",
              body: "Node scrypt password hashing, FIDO2/WebAuthn Passkeys, AEAD-sealed OIDC cookies with JWKS nonce verification, single-use WS tickets, and per-request nonce CSP.",
            },
            {
              icon: Globe,
              title: "Zero-CDN & Honest E2EE Roadmap",
              body: "All fonts, SVG stencils, soundscapes, and Rust/WASM binaries ship self-hosted. Transport uses TLS 1.3 and secrets use AES-256-GCM at rest. Optional client-held E2EE room keys are on the Enterprise roadmap (not yet enabled for hosted Yjs compaction).",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border p-5"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                }}
              >
                <Icon className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
                <h2 className="mt-3 text-base font-semibold">{card.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
                  {card.body}
                </p>
              </div>
            );
          })}
        </section>

        <section>
          <h2 className="text-xl font-bold">EU Sub-Processors (GDPR Art. 28)</h2>
          <div
            className="mt-4 overflow-x-auto rounded-2xl border"
            style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface)" }}
          >
            <table className="w-full text-left text-xs">
              <thead className="border-b" style={{ borderColor: "var(--vc-border)", color: "var(--vc-text-muted)" }}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Sub-processor</th>
                  <th className="px-4 py-3 font-semibold">Purpose</th>
                  <th className="px-4 py-3 font-semibold">Processing Region</th>
                  <th className="px-4 py-3 font-semibold">Safeguard</th>
                </tr>
              </thead>
              <tbody>
                {SUB_PROCESSORS.map((row) => (
                  <tr key={row.name} className="border-b last:border-b-0" style={{ borderColor: "var(--vc-border)" }}>
                    <td className="px-4 py-3 font-medium">{row.name}</td>
                    <td className="px-4 py-3" style={{ color: "var(--vc-text-muted)" }}>{row.role}</td>
                    <td className="px-4 py-3">{row.region}</td>
                    <td className="px-4 py-3" style={{ color: "var(--vc-text-muted)" }}>{row.basis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-xs">
            <Link
              href="/legal/dpa"
              className="rounded-lg border px-3.5 py-2 font-medium"
              style={{ borderColor: "var(--vc-border-strong)" }}
            >
              Read Data Processing Agreement (DPA)
            </Link>
            <Link
              href="/settings/enterprise"
              className="rounded-lg border px-3.5 py-2 font-medium"
              style={{ borderColor: "var(--vc-border)" }}
            >
              Download Compliance Evidence Pack
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
