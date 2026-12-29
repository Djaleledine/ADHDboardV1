"use client";

import React, { useState } from "react";

export interface BrandHeaderProps {
  /** Custom agency or enterprise workspace display name (defaults to VeloCanvas). */
  brandName?: string;
  /** Optional custom logo URL (`https://...` or same-origin `/...`, never `javascript:`/`data:`). */
  brandLogoUrl?: string;
  /** Optional brand accent hex color (`#rgb` or `#rrggbb`). */
  brandAccentColor?: string;
  className?: string;
}

/**
 * Validates that a custom logo URL is strictly `https:` or a same-origin root-relative path.
 */
export function sanitizeBrandLogoUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates that a custom accent color is a safe CSS hex literal.
 */
export function sanitizeBrandAccentColor(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
  return null;
}

/**
 * Agency White-Label Custom Domain & Branding header with safe fallback to the
 * default VeloCanvas mark.
 */
export function BrandHeader({
  brandName,
  brandLogoUrl,
  brandAccentColor,
  className = "",
}: BrandHeaderProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  const cleanName = brandName?.trim() || "";
  const safeLogo = !logoFailed ? sanitizeBrandLogoUrl(brandLogoUrl) : null;
  const safeAccent = sanitizeBrandAccentColor(brandAccentColor) ?? "var(--vc-accent, #38bdf8)";

  if (!cleanName && !safeLogo) {
    return (
      <span className={`text-sm font-bold tracking-tight os-text-primary select-none ${className}`}>
        Velo<span style={{ color: safeAccent }}>Canvas</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 select-none ${className}`}>
      {safeLogo ? (
        <img
          src={safeLogo}
          alt={cleanName ? `${cleanName} logo` : "Workspace logo"}
          onError={() => setLogoFailed(true)}
          className="h-5 w-auto max-w-[96px] rounded object-contain"
          decoding="async"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-black text-slate-950"
          style={{ backgroundColor: safeAccent }}
        >
          {(cleanName || "V").slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="text-sm font-bold tracking-tight os-text-primary truncate max-w-[160px]">
        {cleanName || "VeloCanvas"}
      </span>
    </span>
  );
}
