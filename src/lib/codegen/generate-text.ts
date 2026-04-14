/**
 * Generate text entries for skill_name_text and skill_info_text.
 * Matches the format in datamine: { key: { lang: string } }
 */

export interface TextEntry {
  key: string;
  translations: Record<string, string>;
}

/**
 * Generate a skill_name_text entry.
 * At minimum needs "en" — other languages default to empty string.
 */
export function generateNameEntry(
  skillKey: string,
  displayName: string,
  translations?: Partial<Record<string, string>>,
): TextEntry {
  return {
    key: skillKey,
    translations: {
      ru: "",
      en: displayName,
      zh: "",
      de: "",
      es: "",
      fr: "",
      it: "",
      pt: "",
      pl: "",
      tr: "",
      ko: "",
      ja: "",
      uk: "",
      ...translations,
    },
  };
}

/**
 * Generate a skill_info_text entry.
 */
export function generateInfoEntry(
  skillKey: string,
  description: string,
  translations?: Partial<Record<string, string>>,
): TextEntry {
  return {
    key: skillKey,
    translations: {
      ru: "",
      en: description,
      zh: "",
      de: "",
      es: "",
      fr: "",
      it: "",
      pt: "",
      pl: "",
      tr: "",
      ko: "",
      ja: "",
      uk: "",
      ...translations,
    },
  };
}
