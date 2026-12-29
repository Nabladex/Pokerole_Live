import { getLanguage, type AppLanguage } from './store';

export type AppIntlLocale = 'it-IT' | 'en-US';

const MAX_FORMATTER_CACHE_SIZE = 64;

const DEFAULT_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
};

const COLLATOR_OPTIONS: Intl.CollatorOptions = {
  sensitivity: 'base',
};

const numberFormatCache = new Map<string, Intl.NumberFormat>();
const dateTimeFormatCache = new Map<string, Intl.DateTimeFormat>();
const collatorCache = new Map<AppIntlLocale, Intl.Collator>();

export function getIntlLocale(lang: AppLanguage = getLanguage()): AppIntlLocale {
  return lang === 'en' ? 'en-US' : 'it-IT';
}

function buildFormatterCacheKey(
  locale: AppIntlLocale,
  options?: Intl.NumberFormatOptions | Intl.DateTimeFormatOptions,
): string {
  if (!options) return locale;
  const keys = Object.keys(options);
  if (keys.length === 0) return locale;
  if (keys.length > 1) keys.sort();
  const record = options as Record<string, unknown>;
  let key = locale;
  for (const prop of keys) {
    const val = record[prop];
    if (val !== undefined) {
      key += `|${prop}=${String(val)}`;
    }
  }
  return key;
}

function setBoundedCacheEntry<V>(
  cache: Map<string, V>,
  key: string,
  value: V,
): void {
  if (cache.size >= MAX_FORMATTER_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

function getNumberFormatter(
  locale: AppIntlLocale,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = buildFormatterCacheKey(locale, options);
  const cached = numberFormatCache.get(key);
  if (cached) return cached;
  const formatter = new Intl.NumberFormat(locale, options);
  setBoundedCacheEntry(numberFormatCache, key, formatter);
  return formatter;
}

function getDateTimeFormatter(
  locale: AppIntlLocale,
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = buildFormatterCacheKey(locale, options);
  const cached = dateTimeFormatCache.get(key);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat(locale, options);
  setBoundedCacheEntry(dateTimeFormatCache, key, formatter);
  return formatter;
}

function getCollator(locale: AppIntlLocale): Intl.Collator {
  const cached = collatorCache.get(locale);
  if (cached) return cached;
  const collator = new Intl.Collator(locale, COLLATOR_OPTIONS);
  collatorCache.set(locale, collator);
  return collator;
}

function toDate(value: Date | number | string): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid time value');
  }
  return date;
}

export function resetLocaleCachesForTests(): void {
  numberFormatCache.clear();
  dateTimeFormatCache.clear();
  collatorCache.clear();
}

export function formatLocalizedNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  lang?: AppLanguage,
): string {
  return getNumberFormatter(getIntlLocale(lang), options).format(value);
}

export function formatLocalizedDate(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  lang?: AppLanguage,
): string {
  const date = toDate(value);
  return getDateTimeFormatter(getIntlLocale(lang), options).format(date);
}

export function formatLocalizedTime(
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions,
  lang?: AppLanguage,
): string {
  const date = toDate(value);
  const resolvedOptions = options ?? DEFAULT_TIME_OPTIONS;
  return getDateTimeFormatter(getIntlLocale(lang), resolvedOptions).format(
    date,
  );
}

export function compareLocalizedText(
  a: string,
  b: string,
  lang?: AppLanguage,
): number {
  return getCollator(getIntlLocale(lang)).compare(a, b);
}
