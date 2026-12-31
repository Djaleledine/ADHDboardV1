"use client";

import React from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroLiveBoard } from "@/components/marketing/HeroLiveBoard";

export default function MobileDemoPage() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <SiteHeader />
      <main className="mx-auto max-w-lg px-4 py-6 space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight">
            Drag Licences and watch the quote.
          </h1>
          <p className="text-[14px]" style={{ color: "var(--vc-text-muted)" }}>
            Every card updates live. Tap any slider or checkbox below to try it.
          </p>
        </div>

        <HeroLiveBoard compact />

        <Link
          href="/room/sandbox-deal?template=connected-live-workflow"
          className="flex min-h-[48px] w-full items-center justify-center rounded-xl border text-[14px] font-semibold"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-border-strong)",
            color: "var(--vc-text)",
          }}
        >
          Open this board
        </Link>
      </main>
    </div>
  );
}
