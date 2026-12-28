import React, { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { AuthCard } from "@/components/auth/AuthCard";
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
    <main
      className="flex min-h-screen w-full items-center justify-center px-4 py-12"
      style={{ backgroundColor: "var(--vc-bg)" }}
    >
      <Suspense fallback={null}>
        <AuthCard mode="signup" redirectTo={redirectTo} initialLocale={initialLocale} />
      </Suspense>
    </main>
  );
}
