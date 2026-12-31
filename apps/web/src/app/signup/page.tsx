import React, { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { AuthCard } from "@/components/auth/AuthCard";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroLiveBoard } from "@/components/marketing/HeroLiveBoard";
import { LOCALE_COOKIE_NAME, resolveAppLocale } from "@/i18n";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const hdrs = await headers();
  const initialLocale = resolveAppLocale(
    cookieStore.get(LOCALE_COOKIE_NAME)?.value,
    hdrs.get("accept-language")
  );
  const redirectTo = params.redirectTo ?? "/dashboard";

  return (
    <div className="min-h-screen w-full" style={{ backgroundColor: "var(--vc-bg)" }}>
      <SiteHeader active="auth" />
      <main className="mx-auto grid max-w-6xl grid-cols-1 lg:grid-cols-[440px_1fr] items-center gap-10 px-4 py-10 sm:px-6">
        <Suspense fallback={null}>
          <AuthCard mode="signup" redirectTo={redirectTo} initialLocale={initialLocale} />
        </Suspense>
        <div className="hidden lg:block space-y-3">
          <HeroLiveBoard compact />
          <p className="text-[13px] text-center" style={{ color: "var(--vc-text-muted)" }}>
            Try the live board here — your new workspace starts ready to edit and save.
          </p>
        </div>
      </main>
    </div>
  );
}
