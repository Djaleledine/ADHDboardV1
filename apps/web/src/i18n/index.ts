import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  LOCALE_COOKIE_NAME,
  LOCALE_LABELS,
  resolveAppLocale,
  SUPPORTED_LOCALES,
  type AppLocale,
} from "./config.js";
import { de } from "./messages/de.js";
import { en, type Messages } from "./messages/en.js";
import { es } from "./messages/es.js";
import { fr } from "./messages/fr.js";
import { nl } from "./messages/nl.js";

export {
  DEFAULT_LOCALE,
  isSupportedLocale,
  LOCALE_COOKIE_NAME,
  LOCALE_LABELS,
  resolveAppLocale,
  SUPPORTED_LOCALES,
};
export type { AppLocale, Messages };

const DICTIONARIES: Readonly<Record<AppLocale, Messages>> = {
  en,
  fr,
  de,
  es,
  nl,
};

/**
 * Returns the complete typed message dictionary for the given locale.
 */
export function getMessages(locale?: string | null): Messages {
  const resolved = resolveAppLocale(locale);
  return DICTIONARIES[resolved];
}

/**
 * Looks up a dot-separated translation key with safe fallback to English.
 */
export function t(locale: AppLocale | string | null | undefined, key: string): string {
  const parts = key.split(".");
  const readPath = (obj: unknown): string | null => {
    let cursor: unknown = obj;
    for (const part of parts) {
      if (!cursor || typeof cursor !== "object") return null;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return typeof cursor === "string" ? cursor : null;
  };
  return readPath(getMessages(locale)) ?? readPath(en) ?? key;
}
