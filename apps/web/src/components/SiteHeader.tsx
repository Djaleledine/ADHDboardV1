"use client";

import React from "react";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

export interface SiteHeaderProps {
  active?: "home" | "pricing" | "trust" | "auth";
}

export function SiteHeader({ active }: SiteHeaderProps) {
  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: "color-mix(in srgb, var(--vc-surface) 92%, transparent)",
        borderColor: "var(--vc-border)",
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-bold text-[16px] shrink-0 whitespace-nowrap"
          style={{ color: "var(--vc-text)" }}
        >
          <span
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>VeloCanvas</span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-[14px] font-medium"
          style={{ color: "var(--vc-text-muted)" }}
        >
          <Link href="/#how-it-works" className="hover:opacity-80 transition-opacity whitespace-nowrap">
            How it works
          </Link>
          <Link href="/#templates" className="hover:opacity-80 transition-opacity whitespace-nowrap">
            Templates
          </Link>
          <Link
            href="/pricing"
            className="hover:opacity-80 transition-opacity whitespace-nowrap"
            style={active === "pricing" ? { color: "var(--vc-text)", fontWeight: 600 } : undefined}
          >
            Pricing
          </Link>
          <Link
            href="/trust"
            className="hover:opacity-80 transition-opacity whitespace-nowrap"
            style={active === "trust" ? { color: "var(--vc-text)", fontWeight: 600 } : undefined}
          >
            Security
          </Link>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <ThemeToggle variant="icon" />
          <Link
            href="/login"
            className="inline-flex items-center px-2 min-h-[44px] text-[14px] font-medium whitespace-nowrap hover:opacity-80 transition-opacity"
            style={{ color: "var(--vc-text)" }}
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center justify-center px-4 min-h-[44px] rounded-xl text-[14px] font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }}
          >
            Start free
          </Link>
        </div>
      </div>
    </header>
  );
}
