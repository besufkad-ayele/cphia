/* The visitor's language, chosen on the landing page or in registration and remembered for both. */
const KEY = 'ev.locale';

export function savedLocale<T extends string>(allowed: readonly T[]): T | null {
  try {
    const value = localStorage.getItem(KEY);
    return allowed.find((locale) => locale === value) ?? null;
  } catch {
    return null;
  }
}

export function saveLocale(locale: string) {
  try {
    localStorage.setItem(KEY, locale);
  } catch {}
}
