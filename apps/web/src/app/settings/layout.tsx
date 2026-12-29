"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  CreditCard,
  Plug,
  Shield,
  ShieldCheck,
  User,
  Users,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

const SETTINGS_NAV = [
  { href: "/settings", label: "Profile & Sessions", icon: User },
  { href: "/settings/team", label: "Team & Shares", icon: Users },
  { href: "/settings/billing", label: "Billing & EU VAT", icon: CreditCard },
  { href: "/settings/privacy", label: "Privacy & GDPR", icon: Shield },
  { href: "/settings/integrations", label: "Integrations", icon: Plug },
  { href: "/settings/enterprise", label: "Enterprise & SSO", icon: ShieldCheck },
] as const;

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Boards
            </Link>
            <h1 className="text-base font-bold">Settings</h1>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="hidden items-center gap-1.5 text-xs font-medium sm:inline-flex"
              style={{ color: "var(--vc-success)" }}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              EU Hosted (`fra1` / `ams`)
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-[220px_1fr]">
        <nav aria-label="Settings navigation" className="flex gap-1.5 overflow-x-auto md:flex-col md:overflow-visible">
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/settings"
                ? pathname === "/settings"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="flex min-h-[42px] shrink-0 items-center gap-2.5 rounded-lg border px-3 text-xs font-medium transition"
                style={
                  active
                    ? {
                        backgroundColor: "var(--vc-accent)",
                        borderColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }
                    : {
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text)",
                      }
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <main className="min-w-0 space-y-6">{children}</main>
      </div>
    </div>
  );
}
