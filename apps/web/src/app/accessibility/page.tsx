import React from "react";
import Link from "next/link";
import { Accessibility, CheckCircle2 } from "lucide-react";

export default function AccessibilityStatementPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold">
            VeloCanvas
          </Link>
          <Link href="/trust" className="text-xs font-medium" style={{ color: "var(--vc-text-muted)" }}>
            EU Trust Center
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6">
        <div className="flex items-center gap-2" style={{ color: "var(--vc-accent)" }}>
          <Accessibility className="h-6 w-6" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-wider">
            EAA 2025 · EN 301 549 · WCAG 2.1 AA
          </span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight">Accessibility Statement</h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          VeloCanvas is committed to ensuring digital accessibility for people with disabilities and
          neurodivergent users in alignment with the European Accessibility Act (Directive (EU)
          2019/882) and WCAG 2.1 Level AA.
        </p>

        <section
          className="rounded-2xl border p-6"
          style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
        >
          <h2 className="text-lg font-semibold">Measures Implemented</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {[
              "Skip-to-main-content link, semantic landmarks, and labeled form controls across authentication, dashboard, billing, and privacy settings.",
              "High-contrast semantic color tokens (--vc-*) across Corporate Dark, Corporate Light, and AMOLED Mobile themes.",
              "Full respect for prefers-reduced-motion and Low-Power visual modes (zero forced parallax or flashing elements).",
              "Minimum 44×44 px touch targets on mobile PWA controls and keyboard-accessible dialogs with ARIA roles.",
              "Focus Mode specifically designed to reduce cognitive load and visual clutter for ADHD users.",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="rounded-2xl border p-6 text-sm"
          style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
        >
          <h2 className="text-lg font-semibold">Known Limitations &amp; Feedback</h2>
          <p className="mt-2 leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
            Freehand canvas drawing gestures inherently benefit from pointer input; we pair canvas
            views with keyboard shortcuts, structured text lists, and screen-reader labels. If you
            encounter an accessibility barrier, contact{" "}
            <a href="mailto:accessibility@velocanvas.eu" className="underline" style={{ color: "var(--vc-accent)" }}>
              accessibility@velocanvas.eu
            </a>
            . We respond within 5 business days.
          </p>
        </section>
      </main>
    </div>
  );
}
