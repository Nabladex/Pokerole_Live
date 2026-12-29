import { itMessages as allItMessagesForTest, type TranslationKey } from './it';
import { shellItMessages } from './namespaces/it/shell';
import type { AppLanguage } from './store';

export type I18nNamespace =
  | 'shell'
  | 'shared'
  | 'arena'
  | 'playerArena'
  | 'masterArena'
  | 'map'
  | 'contest'
  | 'master'
  | 'team'
  | 'skillCheck'
  | 'privacy'
  | 'trainer'
  | 'pokedex'
  | 'journal'
  | 'shopBag'
  | 'help';

export type LazyI18nNamespace = Exclude<I18nNamespace, 'shell'>;

export type MessagesDict = Partial<Record<TranslationKey, string>>;

export type NamespaceLoader = (
  lang: AppLanguage,
  namespace: I18nNamespace,
) => Promise<MessagesDict>;

const ALL_NAMESPACES: readonly I18nNamespace[] = [
  'shell',
  'shared',
  'arena',
  'playerArena',
  'masterArena',
  'map',
  'contest',
  'master',
  'team',
  'skillCheck',
  'privacy',
  'trainer',
  'pokedex',
  'journal',
  'shopBag',
  'help',
];

const IT_NAMESPACE_LOADERS: Record<
  LazyI18nNamespace,
  () => Promise<MessagesDict>
> = {
  shared: () => import('./namespaces/it/shared').then((m) => m.sharedItMessages),
  arena: () => import('./namespaces/it/arena').then((m) => m.arenaItMessages),
  playerArena: () =>
    import('./namespaces/it/playerArena').then((m) => m.playerArenaItMessages),
  masterArena: () =>
    import('./namespaces/it/masterArena').then((m) => m.masterArenaItMessages),
  map: () => import('./namespaces/it/map').then((m) => m.mapItMessages),
  contest: () =>
    import('./namespaces/it/contest').then((m) => m.contestItMessages),
  master: () => import('./namespaces/it/master').then((m) => m.masterItMessages),
  team: () => import('./namespaces/it/team').then((m) => m.teamItMessages),
  skillCheck: () =>
    import('./namespaces/it/skillCheck').then((m) => m.skillCheckItMessages),
  privacy: () =>
    import('./namespaces/it/privacy').then((m) => m.privacyItMessages),
  trainer: () =>
    import('./namespaces/it/trainer').then((m) => m.trainerItMessages),
  pokedex: () =>
    import('./namespaces/it/pokedex').then((m) => m.pokedexItMessages),
  journal: () =>
    import('./namespaces/it/journal').then((m) => m.journalItMessages),
  shopBag: () =>
    import('./namespaces/it/shopBag').then((m) => m.shopBagItMessages),
  help: () => import('./namespaces/it/help').then((m) => m.helpItMessages),
};

const EN_NAMESPACE_LOADERS: Record<I18nNamespace, () => Promise<MessagesDict>> = {
  shell: () => import('./namespaces/en/shell').then((m) => m.shellEnMessages),
  shared: () => import('./namespaces/en/shared').then((m) => m.sharedEnMessages),
  arena: () => import('./namespaces/en/arena').then((m) => m.arenaEnMessages),
  playerArena: () =>
    import('./namespaces/en/playerArena').then((m) => m.playerArenaEnMessages),
  masterArena: () =>
    import('./namespaces/en/masterArena').then((m) => m.masterArenaEnMessages),
  map: () => import('./namespaces/en/map').then((m) => m.mapEnMessages),
  contest: () =>
    import('./namespaces/en/contest').then((m) => m.contestEnMessages),
  master: () => import('./namespaces/en/master').then((m) => m.masterEnMessages),
  team: () => import('./namespaces/en/team').then((m) => m.teamEnMessages),
  skillCheck: () =>
    import('./namespaces/en/skillCheck').then((m) => m.skillCheckEnMessages),
  privacy: () =>
    import('./namespaces/en/privacy').then((m) => m.privacyEnMessages),
  trainer: () =>
    import('./namespaces/en/trainer').then((m) => m.trainerEnMessages),
  pokedex: () =>
    import('./namespaces/en/pokedex').then((m) => m.pokedexEnMessages),
  journal: () =>
    import('./namespaces/en/journal').then((m) => m.journalEnMessages),
  shopBag: () =>
    import('./namespaces/en/shopBag').then((m) => m.shopBagEnMessages),
  help: () => import('./namespaces/en/help').then((m) => m.helpEnMessages),
};

const IS_TEST_MODE = import.meta.env.MODE === 'test';

let itCatalog: MessagesDict = IS_TEST_MODE
  ? { ...allItMessagesForTest }
  : { ...shellItMessages };
let enCatalog: MessagesDict | null = null;

const requestedNamespaces = new Set<I18nNamespace>(['shell']);
const loadedItNamespaces = new Set<I18nNamespace>(
  IS_TEST_MODE ? ALL_NAMESPACES : ['shell'],
);
const loadedEnNamespaces = new Set<I18nNamespace>();
const inflight = new Map<string, Promise<boolean>>();

let catalogVersion = 0;
let loaderEpoch = 0;
const listeners = new Set<() => void>();
let customNamespaceLoader: NamespaceLoader | null = null;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function defaultLoadNamespace(
  lang: AppLanguage,
  namespace: I18nNamespace,
): Promise<MessagesDict> {
  if (lang === 'it') {
    if (namespace === 'shell') {
      return Promise.resolve(shellItMessages);
    }
    return IT_NAMESPACE_LOADERS[namespace]();
  }
  return EN_NAMESPACE_LOADERS[namespace]();
}

function loadSingleNamespace(
  lang: AppLanguage,
  namespace: I18nNamespace,
): Promise<boolean> {
  const loadedSet = lang === 'it' ? loadedItNamespaces : loadedEnNamespaces;
  if (loadedSet.has(namespace)) {
    return Promise.resolve(false);
  }

  const inflightKey = `${lang}:${namespace}`;
  const existing = inflight.get(inflightKey);
  if (existing) {
    return existing;
  }

  const requestEpoch = loaderEpoch;
  const loader = customNamespaceLoader ?? defaultLoadNamespace;

  const requestPromise = loader(lang, namespace)
    .then((messages) => {
      if (loaderEpoch !== requestEpoch) {
        return false;
      }
      if (lang === 'it') {
        itCatalog = { ...itCatalog, ...messages };
        loadedItNamespaces.add(namespace);
      } else {
        enCatalog = enCatalog ? { ...enCatalog, ...messages } : { ...messages };
        loadedEnNamespaces.add(namespace);
      }
      return true;
    })
    .catch(() => false)
    .finally(() => {
      if (inflight.get(inflightKey) === requestPromise) {
        inflight.delete(inflightKey);
      }
    });

  inflight.set(inflightKey, requestPromise);
  return requestPromise;
}

export function getCatalogMessage(
  lang: AppLanguage,
  key: TranslationKey,
): string {
  if (lang === 'en') {
    const enEntry = enCatalog?.[key];
    if (enEntry) {
      return enEntry;
    }
  }
  const itEntry = itCatalog[key];
  return itEntry !== undefined ? itEntry : key;
}

export function getLoadedEnCatalog(): MessagesDict | null {
  return enCatalog;
}

export function getCatalogVersion(): number {
  return catalogVersion;
}

export function subscribeCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRequestedNamespaces(): readonly I18nNamespace[] {
  return [...requestedNamespaces];
}

export async function ensureI18nNamespacesLoaded(
  namespaces: readonly I18nNamespace[],
  lang: AppLanguage,
): Promise<void> {
  const tasks: Array<Promise<boolean>> = [];

  for (const ns of namespaces) {
    requestedNamespaces.add(ns);
    if (ns !== 'shell' && !loadedItNamespaces.has(ns)) {
      tasks.push(loadSingleNamespace('it', ns));
    }
    if (lang === 'en' && !loadedEnNamespaces.has(ns)) {
      tasks.push(loadSingleNamespace('en', ns));
    }
  }

  if (tasks.length === 0) {
    return;
  }

  const results = await Promise.all(tasks);
  if (results.some(Boolean)) {
    catalogVersion += 1;
    notifyListeners();
  }
}

export async function ensureActiveEnNamespacesLoaded(): Promise<MessagesDict> {
  await ensureI18nNamespacesLoaded([...requestedNamespaces], 'en');
  return enCatalog ?? {};
}

export async function ensureAllEnNamespacesLoaded(): Promise<MessagesDict> {
  await ensureI18nNamespacesLoaded(ALL_NAMESPACES, 'en');
  return enCatalog ?? {};
}

export function setEnCatalogForTests(messages: MessagesDict | null): void {
  loaderEpoch += 1;
  for (const key of [...inflight.keys()]) {
    if (key.startsWith('en:')) {
      inflight.delete(key);
    }
  }
  enCatalog = messages ? { ...messages } : null;
  loadedEnNamespaces.clear();
  if (messages !== null) {
    for (const ns of ALL_NAMESPACES) {
      loadedEnNamespaces.add(ns);
    }
  }
  catalogVersion += 1;
  notifyListeners();
}

export function resetEnCatalogForTests(): void {
  loaderEpoch += 1;
  for (const key of [...inflight.keys()]) {
    if (key.startsWith('en:')) {
      inflight.delete(key);
    }
  }
  enCatalog = null;
  loadedEnNamespaces.clear();
  catalogVersion += 1;
  notifyListeners();
}

export function resetCatalogRegistryForTests(options?: {
  preloadAllIt?: boolean;
}): void {
  const preloadAllIt = options?.preloadAllIt ?? IS_TEST_MODE;
  loaderEpoch += 1;
  inflight.clear();
  customNamespaceLoader = null;
  requestedNamespaces.clear();
  requestedNamespaces.add('shell');
  loadedItNamespaces.clear();
  loadedEnNamespaces.clear();
  if (preloadAllIt) {
    itCatalog = { ...allItMessagesForTest };
    for (const ns of ALL_NAMESPACES) {
      loadedItNamespaces.add(ns);
    }
  } else {
    itCatalog = { ...shellItMessages };
    loadedItNamespaces.add('shell');
  }
  enCatalog = null;
  catalogVersion += 1;
  notifyListeners();
}

export function setNamespaceLoaderForTests(
  loader: NamespaceLoader | null,
): void {
  customNamespaceLoader = loader;
}
