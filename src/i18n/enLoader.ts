import type { TranslationKey } from './it';

export type EnMessagesDict = Partial<Record<TranslationKey, string>>;

let loadedEnMessages: EnMessagesDict | null = null;
let enMessagesVersion = 0;
let loaderEpoch = 0;
let inflightPromise: Promise<EnMessagesDict> | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getLoadedEnMessages(): EnMessagesDict | null {
  return loadedEnMessages;
}

export function getEnMessagesVersion(): number {
  return enMessagesVersion;
}

export function subscribeEnMessages(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ensureEnMessagesLoaded(): Promise<EnMessagesDict> {
  if (loadedEnMessages !== null) {
    return Promise.resolve(loadedEnMessages);
  }
  if (inflightPromise !== null) {
    return inflightPromise;
  }

  const requestEpoch = loaderEpoch;

  const requestPromise = import('./en')
    .then((mod) => {
      if (loaderEpoch !== requestEpoch) {
        return loadedEnMessages ?? {};
      }
      loadedEnMessages = mod.enMessages;
      enMessagesVersion += 1;
      notifyListeners();
      return loadedEnMessages;
    })
    .catch(() => {
      return {};
    })
    .finally(() => {
      if (inflightPromise === requestPromise) {
        inflightPromise = null;
      }
    });

  inflightPromise = requestPromise;
  return requestPromise;
}

export function setEnMessagesForTests(messages: EnMessagesDict | null): void {
  loaderEpoch += 1;
  inflightPromise = null;
  loadedEnMessages = messages;
  enMessagesVersion += 1;
  notifyListeners();
}

export function resetEnMessagesForTests(): void {
  loaderEpoch += 1;
  inflightPromise = null;
  loadedEnMessages = null;
  enMessagesVersion += 1;
  notifyListeners();
}
