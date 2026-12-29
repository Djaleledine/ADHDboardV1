"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, LogIn, LogOut, Settings } from "lucide-react";

export interface AccountMenuButtonProps {
  compact?: boolean;
  className?: string;
}

interface SessionUser {
  id: string;
  email: string;
  name: string;
  orgId: string | null;
  role: string;
}

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function hasLoggedInHintCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((part) => part.trim() === "vc_logged_in=1");
}

function clearLoggedInHintCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = "vc_logged_in=; Path=/; Max-Age=0; SameSite=Lax";
}

export function AccountMenuButton({ compact = false, className = "" }: AccountMenuButtonProps) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hasLoggedInHintCookie()) {
      setUser(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function loadSession() {
      try {
        const res = await fetch("/api/auth/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (cancelled) return;
        if (res.status === 401) {
          clearLoggedInHintCookie();
          setUser(null);
          return;
        }
        if (!res.ok) {
          setUser(null);
          return;
        }
        const data = (await res.json()) as { user?: SessionUser };
        if (!cancelled && data.user) {
          setUser(data.user);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
        }
      }
    }

    void loadSession();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // Clear local hint cookie even if the network call fails
    } finally {
      clearLoggedInHintCookie();
      setUser(null);
      setOpen(false);
      setSigningOut(false);
      router.push("/");
      router.refresh();
    }
  };

  if (!user) {
    const loginHref = `/login?redirectTo=${encodeURIComponent(pathname)}`;
    return (
      <div className={`inline-flex items-center gap-1.5 ${className}`}>
        {!compact && (
          <Link
            href="/dashboard"
            aria-label="Open dashboard"
            title="Dashboard"
            className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors focus:outline-none focus-visible:ring-2"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text-muted)",
            }}
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
        <Link
          href={loginHref}
          aria-label="Sign in"
          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border font-semibold transition-colors focus:outline-none focus-visible:ring-2 ${
            compact
              ? "h-10 px-2.5 text-xs"
              : "h-9 px-3 text-xs"
          }`}
          style={{
            backgroundColor: "var(--vc-accent)",
            borderColor: "transparent",
            color: "var(--vc-accent-contrast)",
          }}
        >
          <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Sign In</span>
        </Link>
      </div>
    );
  }

  const initials = getInitials(user.name, user.email);

  return (
    <div ref={containerRef} className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.name || user.email}`}
        title={user.name || user.email}
        className={`inline-flex shrink-0 items-center justify-center rounded-full border font-semibold transition-colors focus:outline-none focus-visible:ring-2 ${
          compact ? "h-10 w-10 text-xs" : "h-9 w-9 text-xs"
        }`}
        style={{
          backgroundColor: "var(--vc-accent)",
          borderColor: "var(--vc-border-strong)",
          color: "var(--vc-accent-contrast)",
        }}
      >
        {initials}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account options"
          className="absolute right-0 top-full mt-2 w-56 rounded-xl border p-1.5 shadow-xl"
          style={{
            zIndex: "var(--vc-z-popover)",
            backgroundColor: "var(--vc-surface-popover)",
            borderColor: "var(--vc-border)",
            color: "var(--vc-text)",
            boxShadow: "var(--vc-shadow-popover)",
          }}
        >
          <div
            className="mb-1 border-b px-2.5 py-2"
            style={{ borderColor: "var(--vc-border)" }}
          >
            <div className="truncate text-xs font-semibold">{user.name || user.email}</div>
            <div className="truncate text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
              {user.email}
            </div>
          </div>

          <Link
            href="/dashboard"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:opacity-85"
            style={{ color: "var(--vc-text)" }}
          >
            <LayoutDashboard className="h-3.5 w-3.5" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
            Dashboard
          </Link>

          <Link
            href="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:opacity-85"
            style={{ color: "var(--vc-text)" }}
          >
            <Settings className="h-3.5 w-3.5" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
            Settings
          </Link>

          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-2.5 pt-2.5 pb-2 text-left text-xs font-medium transition-colors hover:opacity-85 disabled:opacity-50"
            style={{
              borderColor: "var(--vc-border)",
              color: "var(--vc-danger)",
            }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {signingOut ? "Signing out…" : "Sign Out"}
          </button>
        </div>
      )}
    </div>
  );
}
