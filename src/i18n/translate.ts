import { getCatalogMessage } from './catalogRegistry';
import type { TranslationKey } from './it';
import { getLanguage, type AppLanguage } from './store';

export type TranslationParams = Record<string, string | number>;

const PLACEHOLDER_REGEX = /\{(\w+)\}/g;

export function translate(
  key: TranslationKey,
  params?: TranslationParams,
  lang: AppLanguage = getLanguage(),
): string {
  const template = getCatalogMessage(lang, key);

  if (!params) {
    return template;
  }

  return template.replace(PLACEHOLDER_REGEX, (match, name: string) => {
    if (
      Object.prototype.hasOwnProperty.call(params, name) &&
      params[name] !== undefined
    ) {
      return String(params[name]);
    }
    return match;
  });
}
