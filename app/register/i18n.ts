import { type ReactNode } from 'react';
import en from '../../messages/en.json';
import am from '../../messages/am.json';
import om from '../../messages/om.json';
import ti from '../../messages/ti.json';

export const appLocales = ['en', 'am', 'om', 'ti'] as const;
export type AppLocale = (typeof appLocales)[number];

export const localeLabels: Record<AppLocale, string> = {
  en: 'English',
  am: 'አማርኛ',
  om: 'Afaan Oromoo',
  ti: 'ትግርኛ',
};

export const localeShortLabels: Record<AppLocale, string> = {
  en: 'EN',
  am: 'AM',
  om: 'OM',
  ti: 'TI',
};

const localeMessages = { en, am, om, ti } as const;

function getPathValue(messages: object, path: string): string {
  const keys = path.split('.');
  let current: unknown = messages;

  for (const key of keys) {
    if (typeof current !== 'object' || current === null || !(key in current)) {
      return path;
    }
    current = (current as Record<string, unknown>)[key];
  }

  return typeof current === 'string' ? current : path;
}

export function getRegisterTranslations(locale: AppLocale = 'en') {
  const messages = localeMessages[locale]?.register ?? localeMessages.en.register;
  // a string not yet translated shows in English, not as its key
  return (key: string) => {
    const value = getPathValue(messages, key);
    return value === key ? getPathValue(localeMessages.en.register, key) : value;
  };
}

export function RegisterIntlProvider({ children }: { locale: AppLocale; children: ReactNode }) {
  return children;
}
