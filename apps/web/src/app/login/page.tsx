import React, { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { AuthCard } from "@/components/auth/AuthCard";
import { SiteHeader } from "@/components/SiteHeader";
import { LOCALE_COOKIE_NAME, resolveAppLocale } from "@/i18n";

export const dynamic = "force-dynamic";

export default async function LoginPage({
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
    <div className="flex min-h-screen w-full flex-col" style={{ backgroundColor: "var(--vc-bg)" }}>
      <SiteHeader active="auth" />
      <main className="relative flex flex-1 items-center justify-center px-4 py-12">
        <Suspense fallback={null}>
          <AuthCard mode="login" redirectTo={redirectTo} initialLocale={initialLocale} />
        </Suspense>
      </main>
    </div>
  );
}
