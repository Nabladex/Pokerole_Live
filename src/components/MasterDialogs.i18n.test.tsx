import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
    ) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import type { GameData } from '../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { itMessages, type TranslationKey } from '../i18n/it';
import type { RoomPlayerEntry } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  AbilityData,
  ItemData,
  MasterItemOrRestRequest,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';
import { MasterItemRestDialog } from './MasterItemRestDialog';
import masterItemRestDialogSource from './MasterItemRestDialog.tsx?raw';
import { MasterPlayerInspectorDialog } from './MasterPlayerInspectorDialog';
import masterPlayerInspectorDialogSource from './MasterPlayerInspectorDialog.tsx?raw';

const PIKACHU_SPECIES = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 3 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['Static'],
  recommendedRank: 'starter',
  learnset: [{ moveId: 'thunderbolt', rank: 'starter' }],
} as unknown as PokemonSpecies;

const THUNDERBOLT_MOVE = {
  id: 'thunderbolt',
  name: 'Thunderbolt',
  nameIt: 'Fulmine',
  type: 'Electric',
  category: 'Special',
  power: 3,
  accuracy: 'Dexterity + Channel',
  damagePool: 'Special',
  target: '1 Foe',
  effect: 'May paralyze the target.',
  effectIt: 'Può paralizzare il bersaglio.',
  priority: 0,
  addedEffects: [],
} as unknown as MoveData;

const STATIC_ABILITY = {
  id: 'Static',
  name: 'Static',
  nameIt: 'Statico',
  effect: 'Contact may paralyze.',
  effectIt: 'Il contatto può paralizzare.',
} as unknown as AbilityData;

const POTION_ITEM: ItemData = {
  id: 'potion',
  nameIt: 'Pozione',
  category: 'healing',
  effectIt: 'Ripristina 2 PS.',
  healHp: 2,
  price: 200,
};

const ANTIDOTE_ITEM: ItemData = {
  id: 'antidote',
  nameIt: 'Antidoto',
  category: 'healing',
  effectIt: 'Cura il veleno.',
  curesStatuses: ['poison'],
  price: 100,
};

const ORAN_BERRY_ITEM: ItemData = {
  id: 'oran_berry',
  nameIt: 'Baccarancia',
  category: 'held',
  effectIt: 'Ripristina 1 PS quando bassa.',
  price: 150,
};

const GAME_DATA: GameData = {
  pokedex: [PIKACHU_SPECIES],
  speciesMap: { pikachu: PIKACHU_SPECIES },
  moves: [THUNDERBOLT_MOVE],
  movesMap: { thunderbolt: THUNDERBOLT_MOVE },
  typeChart: {} as TypeChart,
  abilities: [STATIC_ABILITY],
  abilitiesMap: { Static: STATIC_ABILITY },
  items: [POTION_ITEM, ANTIDOTE_ITEM, ORAN_BERRY_ITEM],
  itemsMap: {
    potion: POTION_ITEM,
    antidote: ANTIDOTE_ITEM,
    oran_berry: ORAN_BERRY_ITEM,
  },
};

const SAMPLE_POKEMON: PokemonInstance = {
  instanceId: 'pkmn-1',
  speciesId: 'pikachu',
  nickname: 'Sparky',
  rank: 'starter',
  nature: 'jolly',
  attributes: {
    strength: 2,
    dexterity: 3,
    vitality: 2,
    special: 3,
    insight: 2,
  },
  socialAttributes: {
    tough: 1,
    cool: 2,
    beauty: 1,
    cute: 2,
    clever: 1,
  },
  skills: {
    brawl: 1,
    channel: 2,
    clash: 1,
    evasion: 2,
    alert: 1,
    athletic: 1,
    nature: 0,
    stealth: 1,
    etiquette: 0,
    intimidate: 0,
    perform: 1,
  },
  currentHp: 3,
  currentWill: 2,
  trainingPoints: 0,
  abilityId: 'Static',
  heldItem: 'oran_berry',
  knownMoveIds: ['thunderbolt'],
  statuses: [
    {
      id: 'burn1',
      roundsElapsed: 0,
      treatmentSuccesses: 0,
    },
  ],
  happiness: 2,
  loyalty: 3,
  notes: '',
};

const SAMPLE_ROOM_PLAYER: RoomPlayerEntry = {
  playerId: 'player-1',
  role: 'player',
  trainerName: 'Red',
  trainerRank: 'starter',
  money: 1500,
  inventory: {
    potion: 3,
    antidote: 2,
  },
  team: [SAMPLE_POKEMON],
  pcBox: [],
  eggs: [],
  joinedAt: 1000,
  updatedAt: 1000,
  lastPatchId: 'patch-1',
};

const REST_REQUEST: MasterItemOrRestRequest = {
  id: 'req-rest-1',
  kind: 'item_or_rest',
  action: 'rest',
  targetPlayerIds: ['player-1'],
  subject: 'pokemon',
  reason: 'Camp rest',
  createdAt: 1000,
  completedBy: [],
};

const ITEM_REQUEST: MasterItemOrRestRequest = {
  id: 'req-item-1',
  kind: 'item_or_rest',
  action: 'item',
  targetPlayerIds: ['player-1'],
  subject: 'pokemon',
  reason: 'Heal up',
  createdAt: 1000,
  completedBy: [],
};

const initialGameState = useGameStore.getState();

function extractRootOpenTag(html: string): string {
  const withoutPreloads = html.replace(/^(?:<link\b[^>]*\/?>)+/i, '');
  const match = withoutPreloads.match(/^<[a-z]+[^>]*>/i);
  return match ? match[0] : '';
}

describe('MasterItemRestDialog and MasterPlayerInspectorDialog i18n migration', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {},
      abilities: {
        Static: { name: 'Static', effect: 'Contact may paralyze.' },
      },
      items: {
        potion: { name: 'Potion', effect: 'Restores 2 HP.' },
        antidote: { name: 'Antidote', effect: 'Cures poison.' },
        oran_berry: { name: 'Oran Berry', effect: 'Restores 1 HP when low.' },
      },
    });
    useGameStore.setState(
      {
        ...initialGameState,
        trainer: {
          ...initialGameState.trainer,
          name: 'Red',
          inventory: {
            potion: 3,
            antidote: 2,
          },
        },
        team: [SAMPLE_POKEMON],
      },
      true,
    );
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST',
      role: 'master',
      playerId: 'master-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: true,
      errorMessage: null,
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    useGameStore.setState(initialGameState, true);
  });

  it('maintains 1:1 IT/EN parity and WCAG Label-in-Name for master.itemRest.* and master.inspector.*', () => {
    const itDialogKeys = (Object.keys(itMessages) as TranslationKey[])
      .filter(
        (key) =>
          key.startsWith('master.itemRest.') ||
          key.startsWith('master.inspector.'),
      )
      .sort();
    const enDialogKeys = (Object.keys(enMessages) as TranslationKey[])
      .filter(
        (key) =>
          key.startsWith('master.itemRest.') ||
          key.startsWith('master.inspector.'),
      )
      .sort();

    expect(enDialogKeys).toEqual(itDialogKeys);
    expect(itDialogKeys.length).toBeGreaterThanOrEqual(120);

    for (const key of itDialogKeys) {
      expect(itMessages[key].trim().length).toBeGreaterThan(0);
      expect(enMessages[key].trim().length).toBeGreaterThan(0);
    }

    // WCAG 2.5.3 Label in Name: visible button label is "Full", so aria-label must start with "Full:"
    expect(itMessages['master.inspector.fullHpAria']).toMatch(/^Full:/);
    expect(enMessages['master.inspector.fullHpAria']).toMatch(/^Full:/);
    expect(itMessages['master.inspector.fullWillAria']).toMatch(/^Full:/);
    expect(enMessages['master.inspector.fullWillAria']).toMatch(/^Full:/);
  });

  it('removes Italian fallback lang hook, hardcoded IT status map, it-IT locale calls, and raw .nameIt/.effectIt reads', () => {
    for (const source of [
      masterItemRestDialogSource,
      masterPlayerInspectorDialogSource,
    ]) {
      expect(source).toContain('useI18n');
      expect(source).not.toContain('useItalianFallbackLangProps');
      expect(source).not.toContain('STATUS_LABELS_IT');
      expect(source).not.toContain("toLocaleString('it-IT')");
      expect(source).not.toContain('localeCompare(');
      expect(source).not.toMatch(/\.\s*nameIt\b/);
      expect(source).not.toMatch(/\.\s*effectIt\b/);
    }
  });

  it('renders MasterItemRestDialog (rest mode) localized in IT and EN without lang="it"', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: REST_REQUEST,
        data: GAME_DATA,
        isLive: true,
        isRoomMaster: true,
        activeDefenseMode: 'tabletop',
        onClose: () => {},
        onComplete: () => {},
      }),
    );

    expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
    expect(itHtml).toContain('Riposo richiesto dal Master');
    expect(itHtml).toContain('Centro Pokémon');
    expect(itHtml).toContain('Riposo al Campo');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: REST_REQUEST,
        data: GAME_DATA,
        isLive: true,
        isRoomMaster: true,
        activeDefenseMode: 'tabletop',
        onClose: () => {},
        onComplete: () => {},
      }),
    );

    expect(extractRootOpenTag(enHtml)).not.toMatch(/\blang=/);
    expect(enHtml).toContain('Rest Requested by Master');
    expect(enHtml).toContain('Pokémon Center');
    expect(enHtml).toContain('Camp Rest');
  });

  it('renders MasterItemRestDialog (item mode) with localized items, stock, and Master override in IT and EN', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: ITEM_REQUEST,
        data: GAME_DATA,
        isLive: true,
        isRoomMaster: true,
        activeDefenseMode: 'tabletop',
        onClose: () => {},
        onComplete: () => {},
      }),
    );

    expect(itHtml).toContain('Uso Oggetto richiesto dal Master');
    expect(itHtml).toContain('Override Master (ignora limiti consumabili)');
    expect(itHtml).toContain('Pozione');
    expect(itHtml).toContain('Antidoto');
    expect(itHtml).toContain('Usa Antidoto su Sparky');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: ITEM_REQUEST,
        data: GAME_DATA,
        isLive: true,
        isRoomMaster: true,
        activeDefenseMode: 'tabletop',
        onClose: () => {},
        onComplete: () => {},
      }),
    );

    expect(extractRootOpenTag(enHtml)).not.toMatch(/\blang=/);
    expect(enHtml).toContain('Item Use Requested by Master');
    expect(enHtml).toContain('Master Override (ignore consumable limits)');
    expect(enHtml).toContain('Potion');
    expect(enHtml).toContain('Antidote');
    expect(enHtml).toContain('Use Antidote on Sparky');
    // EN alphabetical sorting: Antidote before Potion
    expect(enHtml.indexOf('Antidote')).toBeLessThan(enHtml.indexOf('Potion'));
  });

  it('renders MasterPlayerInspectorDialog localized in IT and EN without lang="it"', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(MasterPlayerInspectorDialog, {
        open: true,
        onClose: () => {},
        player: SAMPLE_ROOM_PLAYER,
        data: GAME_DATA,
        defenseMode: 'tabletop',
      }),
    );

    expect(extractRootOpenTag(itHtml)).not.toMatch(/\blang=/);
    expect(itHtml).toContain('Ispezione Master — Red');
    expect(itHtml).toContain('Scheda &amp; Zaino');
    expect(itHtml).toContain('Bruciatura 1°');
    expect(itHtml).toContain('Statico');
    expect(itHtml).toContain('Baccarancia');
    expect(itHtml).toContain('Fulmine');
    expect(itHtml).toContain('Note Rapide Master');
    expect(itHtml).toContain('Nessun Pokémon depositato nel Box PC.');
    expect(itHtml).toContain('FOR');
    expect(itHtml).toContain('DES');
    expect(itHtml).toContain('PER');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(MasterPlayerInspectorDialog, {
        open: true,
        onClose: () => {},
        player: SAMPLE_ROOM_PLAYER,
        data: GAME_DATA,
        defenseMode: 'tabletop',
      }),
    );

    expect(extractRootOpenTag(enHtml)).not.toMatch(/\blang=/);
    expect(enHtml).toContain('Master Inspector — Red');
    expect(enHtml).toContain('Sheet &amp; Bag');
    expect(enHtml).toContain('Burn 1');
    expect(enHtml).toContain('Static');
    expect(enHtml).toContain('Oran Berry');
    expect(enHtml).toContain('Thunderbolt');
    expect(enHtml).toContain('Master Quick Notes');
    expect(enHtml).toContain('No Pokémon deposited in PC Box.');
    expect(enHtml).toContain('STR');
    expect(enHtml).toContain('DEX');
    expect(enHtml).toContain('INS');
  });
});
