import {
  ensureAllEnNamespacesLoaded,
  getCatalogVersion,
  getLoadedEnCatalog,
  resetEnCatalogForTests,
  setEnCatalogForTests,
  subscribeCatalog,
  type MessagesDict,
} from './catalogRegistry';

export type EnMessagesDict = MessagesDict;

export function getLoadedEnMessages(): EnMessagesDict | null {
  return getLoadedEnCatalog();
}

export function getEnMessagesVersion(): number {
  return getCatalogVersion();
}

export function subscribeEnMessages(listener: () => void): () => void {
  return subscribeCatalog(listener);
}

export function ensureEnMessagesLoaded(): Promise<EnMessagesDict> {
  return ensureAllEnNamespacesLoaded();
}

export function setEnMessagesForTests(messages: EnMessagesDict | null): void {
  setEnCatalogForTests(messages);
}

export function resetEnMessagesForTests(): void {
  resetEnCatalogForTests();
}
