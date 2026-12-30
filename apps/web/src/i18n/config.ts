export const SUPPORTED_LOCALES = ["en", "fr", "de", "es", "nl"] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "en";

export const LOCALE_COOKIE_NAME = "vc_locale";

export const LOCALE_LABELS: Readonly<Record<AppLocale, string>> = {
  en: "English",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  nl: "Nederlands",
};

export function isSupportedLocale(value: unknown): value is AppLocale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

/**
 * Resolves a preferred locale from explicit input or Accept-Language header.
 */
export function resolveAppLocale(
  input?: string | null,
  acceptLanguage?: string | null
): AppLocale {
  if (input) {
    const short = input.trim().toLowerCase().slice(0, 2);
    if (isSupportedLocale(short)) return short;
  }
  if (acceptLanguage) {
    const candidates = acceptLanguage
      .split(",")
      .map((entry) => {
        const [tag, qPart] = entry.trim().split(";");
        const q = qPart?.startsWith("q=") ? Number(qPart.slice(2)) : 1;
        return {
          tag: (tag ?? "").trim().toLowerCase().slice(0, 2),
          q: Number.isFinite(q) ? q : 0,
        };
      })
      .sort((a, b) => b.q - a.q);
    for (const c of candidates) {
      if (isSupportedLocale(c.tag)) return c.tag;
    }
  }
  return DEFAULT_LOCALE;
}
