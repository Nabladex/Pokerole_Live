import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import {
  ensureI18nNamespacesLoaded,
  type I18nNamespace,
} from './catalogRegistry';
import { getLanguage } from './store';

export async function loadWithI18n<T>(
  namespaces: readonly I18nNamespace[],
  factory: () => Promise<T>,
): Promise<T> {
  const [mod] = await Promise.all([
    factory(),
    ensureI18nNamespacesLoaded(namespaces, getLanguage()),
  ]);
  return mod;
}

export function lazyWithI18n<T extends ComponentType<any>>(
  namespaces: readonly I18nNamespace[],
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() => loadWithI18n(namespaces, factory));
}
