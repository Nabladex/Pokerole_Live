import { getLanguage, type AppLanguage } from './store';

export type AppIntlLocale = 'it-IT' | 'en-US';

export function getIntlLocale(lang: AppLanguage = getLanguage()): AppIntlLocale {
  return lang === 'en' ? 'en-US' : 'it-IT';
}

function toDate(value: Date | number | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatLocalizedNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  lang?: AppLanguage,
): string {
  return new Intl.NumberFormat(getIntlLocale(lang), options).format(value);
}

export function formatLocalizedDate(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  lang?: AppLanguage,
): string {
  return new Intl.DateTimeFormat(getIntlLocale(lang), options).format(
    toDate(value),
  );
}

export function formatLocalizedTime(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  lang?: AppLanguage,
): string {
  const resolvedOptions: Intl.DateTimeFormatOptions = options ?? {
    hour: '2-digit',
    minute: '2-digit',
  };
  return new Intl.DateTimeFormat(getIntlLocale(lang), resolvedOptions).format(
    toDate(value),
  );
}

export function compareLocalizedText(
  a: string,
  b: string,
  lang?: AppLanguage,
): number {
  return a.localeCompare(b, getIntlLocale(lang), { sensitivity: 'base' });
}
