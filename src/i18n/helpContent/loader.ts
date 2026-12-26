import type { AppLanguage } from '../store';
import type { HelpContentBundle } from './types';

const cache: Partial<Record<AppLanguage, HelpContentBundle>> = {};
const inflight: Partial<Record<AppLanguage, Promise<HelpContentBundle | null>>> =
  {};
let helpContentVersion = 0;
let loaderEpoch = 0;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getLoadedHelpContent(
  lang: AppLanguage,
): HelpContentBundle | null {
  return cache[lang] ?? null;
}

export function getHelpContentVersion(): number {
  return helpContentVersion;
}

export function subscribeHelpContent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadHelpContent(
  lang: AppLanguage,
): Promise<HelpContentBundle | null> {
  const cached = cache[lang];
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inflight[lang];
  if (existing) {
    return existing;
  }

  const requestEpoch = loaderEpoch;
  const modulePromise =
    lang === 'en'
      ? import('./en').then((mod) => mod.enHelpContent)
      : import('./it').then((mod) => mod.itHelpContent);

  const requestPromise = modulePromise
    .then((bundle) => {
      if (loaderEpoch !== requestEpoch) {
        return cache[lang] ?? null;
      }
      cache[lang] = bundle;
      helpContentVersion += 1;
      notifyListeners();
      return bundle;
    })
    .catch(() => null)
    .finally(() => {
      if (inflight[lang] === requestPromise) {
        delete inflight[lang];
      }
    });

  inflight[lang] = requestPromise;
  return requestPromise;
}

export function setHelpContentForTests(
  lang: AppLanguage,
  bundle: HelpContentBundle | null,
): void {
  loaderEpoch += 1;
  delete inflight[lang];
  if (bundle === null) {
    delete cache[lang];
  } else {
    cache[lang] = bundle;
  }
  helpContentVersion += 1;
  notifyListeners();
}

export function resetHelpContentForTests(): void {
  loaderEpoch += 1;
  delete inflight.it;
  delete inflight.en;
  delete cache.it;
  delete cache.en;
  helpContentVersion += 1;
  notifyListeners();
}
