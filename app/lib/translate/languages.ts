/* Languages offered in the portal translator. `code` works with both Google
 * Cloud Translation and MyMemory; `speech` is the BCP 47 tag for browser speech
 * recognition, left out where Chrome has no recogniser for the language. */

export type Language = { code: string; name: string; speech?: string };

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', speech: 'en-US' },
  { code: 'am', name: 'Amharic', speech: 'am-ET' },
  { code: 'om', name: 'Afaan Oromo' },
  { code: 'ti', name: 'Tigrinya' },
  { code: 'so', name: 'Somali', speech: 'so-SO' },
  { code: 'fr', name: 'French', speech: 'fr-FR' },
  { code: 'ar', name: 'Arabic', speech: 'ar-EG' },
  { code: 'pt', name: 'Portuguese', speech: 'pt-PT' },
  { code: 'sw', name: 'Swahili', speech: 'sw-KE' },
  { code: 'es', name: 'Spanish', speech: 'es-ES' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', speech: 'zh-CN' },
  { code: 'de', name: 'German', speech: 'de-DE' },
  { code: 'it', name: 'Italian', speech: 'it-IT' },
  { code: 'ru', name: 'Russian', speech: 'ru-RU' },
  { code: 'hi', name: 'Hindi', speech: 'hi-IN' },
  { code: 'ha', name: 'Hausa' },
  { code: 'yo', name: 'Yoruba' },
  { code: 'zu', name: 'Zulu', speech: 'zu-ZA' },
];

export const LANGUAGE_CODES = new Set(LANGUAGES.map((l) => l.code));

/* MyMemory refuses anything longer, and a spoken turn is rarely near it */
export const MAX_TRANSLATE_CHARS = 500;
