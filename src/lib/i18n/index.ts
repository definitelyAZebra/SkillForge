/**
 * Minimal i18n system — key-based label lookup.
 *
 * All user-visible text uses keys (e.g. "macro.guard_both_exist").
 * No hardcoded natural language in components.
 *
 * GML keywords (if/with/for) stay in English — they're language syntax, not UI labels.
 */

import { zhCN } from "./zh-CN";
import { en } from "./en";

export type Locale = "zh-CN" | "en";

const locales: Record<Locale, Record<string, string>> = {
  "zh-CN": zhCN,
  en,
};

let currentLocale: Locale = "zh-CN";

/** Set the active locale. */
export function setLocale(locale: Locale): void {
  currentLocale = locale;
}

/** Get the active locale. */
export function getLocale(): Locale {
  return currentLocale;
}

/**
 * Translate a key to the current locale's string.
 * Falls back to English, then to the raw key.
 */
export function t(key: string): string {
  return locales[currentLocale]?.[key] ?? locales.en?.[key] ?? key;
}
