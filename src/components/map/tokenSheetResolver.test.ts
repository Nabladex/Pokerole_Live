import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ensureEnMessagesLoaded,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setLanguage,
} from '../../i18n';
import type {
  ActiveStatus,
  MapToken,
  NpcTrainer,
  PokemonInstance,
  StatusAilmentId,
  Trainer,
} from '../../types';
import * as tokenSheetResolverModule from './tokenSheetResolver';
import {
  activeStatusesToTokenCodes,
  buildTokenSheetResolveIndex,
  getLocalizedTokenStatusBadge,
  getLocalizedTokenStatusName,
  resolveTokenLiveSheet,
  resolveTokenSheetTarget,
  toggleActiveStatusByTokenCode,
  type TokenSheetResolveContext,
} from './tokenSheetResolver';

function makeTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return {
    name: 'Ash',
    ageGroup: 'teen',
    rank: 'starter',
    nature: 'Audace',
    concept: 'Allenatore',
    dexterity: 2,
    strength: 2,
    vitality: 2,
    insight: 2,
    throwSkill: 2,
    money: 500,
    badges: 0,
    currentHp: 4,
    currentWill: 3,
    statuses: [],
    ...overrides,
  };
}

function makePokemon(
  instanceId: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    nature: 'Audace',
    abilityId: 'static',
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 2, beauty: 1, cute: 3, clever: 2 },
    skills: {},
    knownMoveIds: [],
    currentHp: 4,
    currentWill: 3,
    statuses: [],
    trainingPoints: 0,
    ...overrides,
  };
}

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_1',
    kind: 'pokemon',
    name: 'Token',
    affiliation: 'ally',
    x: 50,
    y: 50,
    size: 1,
    currentHp: 6,
    maxHp: 6,
    currentWill: 4,
    maxWill: 4,
    movementCells: 4,
    initiative: 8,
    statuses: [],
    ...overrides,
  };
}

function makeContext(
  overrides: Partial<TokenSheetResolveContext> = {},
): TokenSheetResolveContext {
  return {
    isRoomLive: false,
    localPlayerId: 'local',
    localTrainer: makeTrainer(),
    localTeam: [],
    players: {},
    wildRoster: [],
    npcRoster: [],
    speciesMap: {},
    defenseMode: 'videogame',
    ...overrides,
  };
}

describe('tokenSheetResolver status helpers', () => {
  it('maps all 11 StatusAilmentId values to the 8 token codes and deduplicates tiers', () => {
    expect(activeStatusesToTokenCodes(undefined)).toEqual([]);
    expect(activeStatusesToTokenCodes([])).toEqual([]);

    const allStatuses: ActiveStatus[] = (
      [
        'paralysis',
        'burn1',
        'burn2',
        'burn3',
        'poison',
        'badlyPoisoned',
        'sleep',
        'confusion',
        'frozen',
        'infatuation',
        'disabled',
      ] satisfies StatusAilmentId[]
    ).map((id) => ({ id, roundsElapsed: 0, treatmentSuccesses: 0 }));

    expect(activeStatusesToTokenCodes(allStatuses)).toEqual([
      'PAR',
      'BRU',
      'VEL',
      'SON',
      'CON',
      'GEL',
      'INN',
      'DIS',
    ]);
  });

  it('round-trips all 8 token status codes including GEL, INN, and DIS', () => {
    const expectedIdByCode: Record<string, StatusAilmentId> = {
      PAR: 'paralysis',
      BRU: 'burn1',
      VEL: 'poison',
      SON: 'sleep',
      CON: 'confusion',
      GEL: 'frozen',
      INN: 'infatuation',
      DIS: 'disabled',
    };

    for (const [code, expectedId] of Object.entries(expectedIdByCode)) {
      const added = toggleActiveStatusByTokenCode(undefined, code);
      expect(added).toHaveLength(1);
      expect(added[0].id).toBe(expectedId);
      expect(activeStatusesToTokenCodes(added)).toEqual([code]);

      const removed = toggleActiveStatusByTokenCode(added, code);
      expect(removed).toEqual([]);
      expect(activeStatusesToTokenCodes(removed)).toEqual([]);
    }
  });

  it('removes higher-tier burn and poison statuses when toggling BRU or VEL', () => {
    const input: ActiveStatus[] = [
      { id: 'burn3', roundsElapsed: 1, treatmentSuccesses: 0 },
      { id: 'badlyPoisoned', roundsElapsed: 2, treatmentSuccesses: 0 },
      { id: 'frozen', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];

    const afterBurnToggle = toggleActiveStatusByTokenCode(input, 'BRU');
    expect(afterBurnToggle.map((s) => s.id)).toEqual([
      'badlyPoisoned',
      'frozen',
    ]);

    const afterPoisonToggle = toggleActiveStatusByTokenCode(
      afterBurnToggle,
      'VEL',
    );
    expect(afterPoisonToggle.map((s) => s.id)).toEqual(['frozen']);

    const afterFreezeToggle = toggleActiveStatusByTokenCode(
      afterPoisonToggle,
      'GEL',
    );
    expect(afterFreezeToggle).toEqual([]);
  });

  it('ignores unknown codes and Object.prototype keys without mutating the input array', () => {
    const initial: ActiveStatus[] = [
      { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
    ];
    const unknownRes = toggleActiveStatusByTokenCode(initial, 'UNKNOWN');
    expect(unknownRes).toEqual(initial);
    expect(unknownRes).not.toBe(initial);

    const protoRes = toggleActiveStatusByTokenCode(initial, 'toString');
    expect(protoRes).toEqual(initial);
  });

  it('maps canonical 3-letter codes to localized short badge labels in IT and EN with raw fallback', () => {
    const expectedBadges: Record<string, { it: string; en: string }> = {
      PAR: { it: 'PAR', en: 'PAR' },
      BRU: { it: 'BRU', en: 'BRN' },
      VEL: { it: 'VEL', en: 'PSN' },
      SON: { it: 'SON', en: 'SLP' },
      CON: { it: 'CON', en: 'CNF' },
      GEL: { it: 'GEL', en: 'FRZ' },
      INN: { it: 'INN', en: 'INF' },
      DIS: { it: 'DIS', en: 'DIS' },
    };

    for (const [code, labels] of Object.entries(expectedBadges)) {
      expect(getLocalizedTokenStatusBadge(code, 'it')).toBe(labels.it);
      expect(getLocalizedTokenStatusBadge(code, 'en')).toBe(labels.en);
    }

    expect(getLocalizedTokenStatusBadge('CUSTOM', 'it')).toBe('CUSTOM');
    expect(getLocalizedTokenStatusBadge('CUSTOM', 'en')).toBe('CUSTOM');
    expect(getLocalizedTokenStatusBadge('toString', 'en')).toBe('toString');
    expect(getLocalizedTokenStatusBadge('constructor', 'it')).toBe('constructor');
  });

  it('expands canonical 3-letter codes to full localized status names in IT and EN with raw fallback', () => {
    const expectedNames: Record<string, { it: string; en: string }> = {
      PAR: { it: 'Paralisi', en: 'Paralysis' },
      BRU: { it: 'Bruciatura 1°', en: 'Burn 1' },
      VEL: { it: 'Avvelenamento', en: 'Poison' },
      SON: { it: 'Sonno', en: 'Sleep' },
      CON: { it: 'Confusione', en: 'Confusion' },
      GEL: { it: 'Congelamento', en: 'Frozen' },
      INN: { it: 'Infatuazione', en: 'Infatuation' },
      DIS: { it: 'Inibizione', en: 'Disabled' },
    };

    for (const [code, labels] of Object.entries(expectedNames)) {
      expect(getLocalizedTokenStatusName(code, 'it')).toBe(labels.it);
      expect(getLocalizedTokenStatusName(code, 'en')).toBe(labels.en);
    }

    expect(getLocalizedTokenStatusName('Scudo', 'it')).toBe('Scudo');
    expect(getLocalizedTokenStatusName('Shield', 'en')).toBe('Shield');
    expect(getLocalizedTokenStatusName('toString', 'en')).toBe('toString');
  });
});

describe('resolveTokenLiveSheet English display labels', () => {
  beforeEach(() => {
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('localizes display labels to English while preserving canonical status codes', async () => {
    await ensureEnMessagesLoaded();
    const burnedMon = makePokemon('pk_en_1', {
      nickname: 'Charmander',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const npc: NpcTrainer = {
      id: 'npc_en_1',
      name: 'Lance',
      title: '',
      rank: 'champion',
      team: [],
    };
    const ctx = makeContext({
      lang: 'en',
      localTrainer: makeTrainer({
        name: 'Ash',
        rank: 'ace',
        statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      }),
      wildRoster: [burnedMon],
      npcRoster: [npc],
    });

    const trainerView = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'local' }),
      ctx,
    );
    expect(trainerView.linkLabel).toBe('Trainer Sheet (Ash)');
    expect(trainerView.statuses).toEqual(['PAR']);
    expect(trainerView.statsSummary).toContainEqual({ label: 'STR', value: '2' });
    expect(trainerView.statsSummary).toContainEqual({ label: 'Rank', value: 'Ace' });

    const wildView = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'wild:pk_en_1' }),
      ctx,
    );
    expect(wildView.linkLabel).toBe('Pokémon Sheet (Charmander)');
    expect(wildView.ownerName).toBe('Wild');
    expect(wildView.statuses).toEqual(['BRU']);
    expect(wildView.statsSummary).toContainEqual({ label: 'DEF/SP.D', value: '—' });

    const npcView = resolveTokenLiveSheet(
      makeToken({ kind: 'npc', linkedNpcId: 'npc_en_1' }),
      ctx,
    );
    expect(npcView.linkLabel).toBe('NPC (Lance)');
    expect(npcView.ownerName).toBe('Master (NPC)');
    expect(npcView.statsSummary).toContainEqual({ label: 'Role', value: 'NPC' });

    const freeView = resolveTokenLiveSheet(makeToken(), ctx);
    expect(freeView.linkLabel).toBe('Free token');
  });
});

describe('resolveTokenLiveSheet offline & live lookups', () => {
  it('resolves wild:<id>, local:<id>, <playerId>:<id>, and unprefixed refs when isRoomLive is false', () => {
    const localMon = makePokemon('pk_local_1', {
      nickname: 'Sparky',
      currentHp: 5,
      currentWill: 2,
    });
    const wildMon = makePokemon('wild_1', {
      nickname: 'Zubat Selvatico',
      speciesId: 'zubat',
      currentHp: 3,
      currentWill: 1,
    });
    const ctx = makeContext({
      isRoomLive: false,
      localPlayerId: 'local',
      localTrainer: makeTrainer({ name: 'Misty' }),
      localTeam: [localMon],
      wildRoster: [wildMon],
    });

    const wildPrefixed = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'wild:wild_1' }),
      ctx,
    );
    expect(wildPrefixed.isLinked).toBe(true);
    expect(wildPrefixed.linkType).toBe('pokemon');
    expect(wildPrefixed.name).toBe('Zubat Selvatico');
    expect(wildPrefixed.ownerName).toBe('Selvatico');
    expect(wildPrefixed.linkedPlayerId).toBeUndefined();

    const localPrefixed = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'local:pk_local_1' }),
      ctx,
    );
    expect(localPrefixed.isLinked).toBe(true);
    expect(localPrefixed.name).toBe('Sparky');
    expect(localPrefixed.ownerName).toBe('Misty');
    expect(localPrefixed.linkedPlayerId).toBe('local');

    const liveCreatedPrefixed = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'player_42:pk_local_1' }),
      ctx,
    );
    expect(liveCreatedPrefixed.isLinked).toBe(true);
    expect(liveCreatedPrefixed.name).toBe('Sparky');
    expect(liveCreatedPrefixed.ownerName).toBe('Misty');
    expect(liveCreatedPrefixed.linkedPlayerId).toBe('local');

    const unprefixedWild = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'wild_1' }),
      ctx,
    );
    expect(unprefixedWild.isLinked).toBe(true);
    expect(unprefixedWild.name).toBe('Zubat Selvatico');
    expect(unprefixedWild.ownerName).toBe('Selvatico');
  });

  it('resolves live room player trainer, player pokemon, and wild pokemon refs', () => {
    const p1Mon = makePokemon('pk_p1', {
      nickname: 'Charizard',
      currentHp: 4,
      currentWill: 2,
    });
    const wildMon = makePokemon('wild_9', {
      nickname: 'Snorlax',
      currentHp: 6,
      currentWill: 3,
    });
    const ctx = makeContext({
      isRoomLive: true,
      players: {
        p1: {
          playerId: 'p1',
          trainerName: 'Red',
          trainerRank: 'ace',
          role: 'player',
          joinedAt: 50,
          lastPatchId: 'patch_1',
          team: [p1Mon],
          trainerSheet: {
            ...makeTrainer({ name: 'Red', rank: 'ace', currentHp: 5, currentWill: 3 }),
            avatarUrl: undefined,
          },
          updatedAt: 100,
        },
      },
      wildRoster: [wildMon],
    });

    const trainerView = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'p1' }),
      ctx,
    );
    expect(trainerView.isLinked).toBe(true);
    expect(trainerView.linkType).toBe('trainer');
    expect(trainerView.name).toBe('Red');
    expect(trainerView.linkedPlayerId).toBe('p1');

    const pkmnView = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'p1:pk_p1' }),
      ctx,
    );
    expect(pkmnView.isLinked).toBe(true);
    expect(pkmnView.name).toBe('Charizard');
    expect(pkmnView.ownerName).toBe('Red');
    expect(pkmnView.linkedPlayerId).toBe('p1');

    const wildView = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'wild:wild_9' }),
      ctx,
    );
    expect(wildView.isLinked).toBe(true);
    expect(wildView.name).toBe('Snorlax');
    expect(wildView.ownerName).toBe('Selvatico');
  });
});

describe('resolveTokenLiveSheet defensive guards', () => {
  it('returns finite stats when trainer or pokemon HP/Will are NaN or Infinity', () => {
    const trainerCtx = makeContext({
      isRoomLive: false,
      localPlayerId: 'local',
      localTrainer: makeTrainer({
        currentHp: Number.NaN,
        currentWill: Number.POSITIVE_INFINITY,
      }),
      localTeam: [
        makePokemon('pk_nan', {
          currentHp: Number.NaN,
          currentWill: Number.NEGATIVE_INFINITY,
        }),
      ],
    });

    const trainerView = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'local' }),
      trainerCtx,
    );
    expect(Number.isFinite(trainerView.currentHp)).toBe(true);
    expect(Number.isFinite(trainerView.maxHp)).toBe(true);
    expect(Number.isFinite(trainerView.currentWill)).toBe(true);
    expect(Number.isFinite(trainerView.maxWill)).toBe(true);
    expect(trainerView.currentHp).toBe(trainerView.maxHp);
    expect(trainerView.currentWill).toBe(trainerView.maxWill);

    const pkmnView = resolveTokenLiveSheet(
      makeToken({
        linkedPokemonRefId: 'pk_nan',
        maxHp: Number.NaN,
        maxWill: Number.POSITIVE_INFINITY,
      }),
      trainerCtx,
    );
    expect(Number.isFinite(pkmnView.currentHp)).toBe(true);
    expect(Number.isFinite(pkmnView.maxHp)).toBe(true);
    expect(Number.isFinite(pkmnView.currentWill)).toBe(true);
    expect(Number.isFinite(pkmnView.maxWill)).toBe(true);
    expect(pkmnView.maxHp).toBe(6);
    expect(pkmnView.maxWill).toBe(4);
    expect(pkmnView.currentHp).toBe(6);
    expect(pkmnView.currentWill).toBe(4);
  });

  it('clamps finite out-of-range HP/Will into [0, max]', () => {
    const ctx = makeContext({
      isRoomLive: false,
      localPlayerId: 'local',
      localTrainer: makeTrainer({ currentHp: -10, currentWill: 999 }),
    });

    const view = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'local' }),
      ctx,
    );
    expect(view.currentHp).toBe(0);
    expect(view.currentWill).toBe(view.maxWill);
  });

  it('handles an NPC with undefined team without throwing and displays 0 Pkmn', () => {
    const malformedNpc = {
      id: 'npc_legacy',
      name: 'Giovanni',
      title: 'Boss',
      rank: 'master',
      team: undefined,
    } as unknown as NpcTrainer;

    const ctx = makeContext({
      npcRoster: [malformedNpc],
    });

    const view = resolveTokenLiveSheet(
      makeToken({ kind: 'npc', linkedNpcId: 'npc_legacy' }),
      ctx,
    );
    expect(view.isLinked).toBe(true);
    expect(view.linkType).toBe('npc');
    expect(view.statsSummary).toContainEqual({ label: 'Team', value: '0 Pkmn' });
  });

  it('does not export internal-only runtime helpers TOKEN_STATUS_CODE_TO_ID or statusIdToTokenCode', () => {
    expect('TOKEN_STATUS_CODE_TO_ID' in tokenSheetResolverModule).toBe(false);
    expect('statusIdToTokenCode' in tokenSheetResolverModule).toBe(false);
  });
});

describe('buildTokenSheetResolveIndex parity and indexed lookups', () => {
  it('resolves NPC, NPC team, wild, and live player tokens identically with and without rosterIndex', () => {
    const npcMon = makePokemon('npc_pk_1', {
      nickname: 'Persian',
      speciesId: 'persian',
      currentHp: 5,
      currentWill: 2,
    });
    const npc: NpcTrainer = {
      id: 'npc_boss',
      name: 'Giovanni',
      title: 'Capo Rocket',
      rank: 'master',
      team: [npcMon],
    };
    const malformedNpc = {
      id: 'npc_empty',
      name: 'Recluta',
      title: 'PNG',
      rank: 'starter',
      team: undefined,
    } as unknown as NpcTrainer;
    const wildMon = makePokemon('wild_7', {
      nickname: 'Mewtwo',
      speciesId: 'mewtwo',
      currentHp: 8,
      currentWill: 5,
    });
    const p1Mon = makePokemon('p1_pk_1', {
      nickname: 'Blastoise',
      speciesId: 'blastoise',
      currentHp: 6,
      currentWill: 3,
    });
    const p2Mon = makePokemon('p2_pk_1', {
      nickname: 'Venusaur',
      speciesId: 'venusaur',
      currentHp: 7,
      currentWill: 4,
    });

    const plainCtx = makeContext({
      isRoomLive: true,
      npcRoster: [npc, malformedNpc],
      wildRoster: [wildMon],
      players: {
        p1: {
          playerId: 'p1',
          trainerName: 'Blue',
          trainerRank: 'ace',
          role: 'player',
          joinedAt: 10,
          lastPatchId: '1',
          team: [p1Mon],
          updatedAt: 20,
        },
        p2: {
          playerId: 'p2',
          trainerName: 'Leaf',
          trainerRank: 'ace',
          role: 'player',
          joinedAt: 11,
          lastPatchId: '2',
          team: [p2Mon],
          updatedAt: 21,
        },
      },
    });
    const indexedCtx: TokenSheetResolveContext = {
      ...plainCtx,
      rosterIndex: buildTokenSheetResolveIndex(plainCtx),
    };

    const tokens: MapToken[] = [
      makeToken({ id: 't_npc', kind: 'npc', linkedNpcId: 'npc_boss' }),
      makeToken({ id: 't_npc_empty', kind: 'npc', linkedNpcId: 'npc_empty' }),
      makeToken({
        id: 't_npc_pkmn',
        linkedPokemonRefId: 'npc:npc_boss:npc_pk_1',
      }),
      makeToken({ id: 't_wild_pref', linkedPokemonRefId: 'wild:wild_7' }),
      makeToken({ id: 't_wild_raw', linkedPokemonRefId: 'wild_7' }),
      makeToken({ id: 't_p1_pref', linkedPokemonRefId: 'p1:p1_pk_1' }),
      makeToken({ id: 't_p2_raw', linkedPokemonRefId: 'p2_pk_1' }),
      makeToken({ id: 't_missing', linkedPokemonRefId: 'npc:unknown:nope' }),
    ];

    for (const token of tokens) {
      const plainView = resolveTokenLiveSheet(token, plainCtx);
      const indexedView = resolveTokenLiveSheet(token, indexedCtx);
      expect(indexedView).toEqual(plainView);
    }

    expect(
      resolveTokenLiveSheet(tokens[2], indexedCtx).ownerName,
    ).toBe('Giovanni');
    expect(
      resolveTokenLiveSheet(tokens[2], indexedCtx).linkedPlayerId,
    ).toBeUndefined();
    expect(
      resolveTokenLiveSheet(tokens[5], indexedCtx).linkedPlayerId,
    ).toBe('p1');
    expect(
      resolveTokenLiveSheet(tokens[6], indexedCtx).ownerName,
    ).toBe('Leaf');
    expect(
      resolveTokenLiveSheet(tokens[6], indexedCtx).linkedPlayerId,
    ).toBe('p2');
    expect(
      resolveTokenLiveSheet(tokens[7], indexedCtx).isLinked,
    ).toBe(false);
  });

  it('resolves offline localTeam and wildRoster tokens identically with and without rosterIndex', () => {
    const localMon = makePokemon('local_pk_1', { nickname: 'Eevee' });
    const wildMon = makePokemon('wild_2', { nickname: 'Pidgey' });
    const plainCtx = makeContext({
      isRoomLive: false,
      localPlayerId: 'local',
      localTrainer: makeTrainer({ name: 'Brock' }),
      localTeam: [localMon],
      wildRoster: [wildMon],
    });
    const indexedCtx: TokenSheetResolveContext = {
      ...plainCtx,
      rosterIndex: buildTokenSheetResolveIndex(plainCtx),
    };

    const tokens = [
      makeToken({ id: 'o1', linkedPokemonRefId: 'local:local_pk_1' }),
      makeToken({ id: 'o2', linkedPokemonRefId: 'p99:local_pk_1' }),
      makeToken({ id: 'o3', linkedPokemonRefId: 'local_pk_1' }),
      makeToken({ id: 'o4', linkedPokemonRefId: 'wild:wild_2' }),
      makeToken({ id: 'o5', linkedPokemonRefId: 'wild_2' }),
    ];

    for (const token of tokens) {
      expect(resolveTokenLiveSheet(token, indexedCtx)).toEqual(
        resolveTokenLiveSheet(token, plainCtx),
      );
    }
  });

  it('populates species (including transformedState.copiedSpeciesId) for linked and unlinked tokens', () => {
    const pikachuSpecies = {
      id: 'pikachu',
      name: 'Pikachu',
      dexNumber: 25,
      types: ['Electric'],
      baseHp: 3,
      strength: { min: 1, max: 3 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 3 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    } as unknown as TokenSheetResolveContext['speciesMap'][string];
    const gengarSpecies = {
      ...pikachuSpecies,
      id: 'gengar',
      name: 'Gengar',
      dexNumber: 94,
      types: ['Ghost', 'Poison'],
    } as unknown as TokenSheetResolveContext['speciesMap'][string];

    const linkedMon = makePokemon('pk_pika', { speciesId: 'pikachu' });
    const transformedMon = makePokemon('pk_ditto', {
      speciesId: 'pikachu',
      transformedState: {
        copiedSpeciesId: 'gengar',
        copiedName: 'Gengar',
        copiedTypes: ['Ghost', 'Poison'],
        copiedAbilityId: 'cursed-body',
        originalSpeciesId: 'pikachu',
        originalAbilityId: 'static',
        originalMoves: [],
        originalAttributes: {
          strength: 2,
          dexterity: 3,
          vitality: 2,
          special: 3,
          insight: 2,
        },
      },
    });

    const ctx = makeContext({
      isRoomLive: false,
      localPlayerId: 'local',
      localTeam: [linkedMon, transformedMon],
      speciesMap: {
        pikachu: pikachuSpecies,
        gengar: gengarSpecies,
      },
    });

    const linkedResolved = resolveTokenLiveSheet(
      makeToken({ id: 't_linked', linkedPokemonRefId: 'pk_pika', speciesId: 'pikachu' }),
      ctx,
    );
    expect(linkedResolved.species).toBe(pikachuSpecies);

    const transformedResolved = resolveTokenLiveSheet(
      makeToken({ id: 't_transformed', linkedPokemonRefId: 'pk_ditto', speciesId: 'pikachu' }),
      ctx,
    );
    expect(transformedResolved.species).toBe(gengarSpecies);

    const unlinkedResolved = resolveTokenLiveSheet(
      makeToken({ id: 't_unlinked', speciesId: 'pikachu' }),
      ctx,
    );
    expect(unlinkedResolved.species).toBe(pikachuSpecies);
  });
});

describe('resolveTokenSheetTarget', () => {
  const npcMon = makePokemon('npc_pk_1', { nickname: 'Persian' });
  const npc: NpcTrainer = {
    id: 'npc_1',
    name: 'Giovanni',
    title: 'Boss',
    rank: 'master',
    team: [npcMon],
  };
  const wildMon = makePokemon('wild_1', { nickname: 'Zubat' });
  const localMon = makePokemon('local_pk_1', { nickname: 'Pikachu' });
  const p1Mon = makePokemon('p1_pk_1', { nickname: 'Charizard' });
  const p2Mon = makePokemon('p2_pk_1', { nickname: 'Starmie' });

  const offlineCtx = makeContext({
    isRoomLive: false,
    localPlayerId: 'local',
    localTrainer: makeTrainer({ name: 'Ash' }),
    localTeam: [localMon],
    wildRoster: [wildMon],
    npcRoster: [npc],
  });

  const liveCtx = makeContext({
    isRoomLive: true,
    localPlayerId: 'p1',
    wildRoster: [wildMon],
    npcRoster: [npc],
    players: {
      p1: {
        playerId: 'p1',
        trainerName: 'Red',
        trainerRank: 'ace',
        role: 'player',
        joinedAt: 10,
        lastPatchId: '1',
        team: [p1Mon],
        trainerSheet: makeTrainer({ name: 'Red' }),
        updatedAt: 20,
      },
      p2: {
        playerId: 'p2',
        trainerName: 'Misty',
        trainerRank: 'ace',
        role: 'player',
        joinedAt: 11,
        lastPatchId: '2',
        team: [p2Mon],
        trainerSheet: makeTrainer({ name: 'Misty' }),
        updatedAt: 21,
      },
    },
  });

  it('returns none for null, undefined, or unlinked tokens', () => {
    const freeView = resolveTokenLiveSheet(makeToken(), offlineCtx);
    const viewer = {
      isRoomLive: false,
      isMaster: true,
      currentPlayerId: 'local',
      hasRoomPlayer: false,
    };
    expect(resolveTokenSheetTarget(null, viewer)).toBe('none');
    expect(resolveTokenSheetTarget(undefined, viewer)).toBe('none');
    expect(resolveTokenSheetTarget(freeView, viewer)).toBe('none');
  });

  it('omits synthetic npc:<npcId> from linkedPlayerId for NPC team Pokemon both offline and live', () => {
    const token = makeToken({ linkedPokemonRefId: 'npc:npc_1:npc_pk_1' });
    const offlineResolved = resolveTokenLiveSheet(token, offlineCtx);
    const liveResolved = resolveTokenLiveSheet(token, liveCtx);

    expect(offlineResolved.isLinked).toBe(true);
    expect(offlineResolved.linkType).toBe('pokemon');
    expect(offlineResolved.ownerName).toBe('Giovanni');
    expect(offlineResolved.linkedPlayerId).toBeUndefined();

    expect(liveResolved.isLinked).toBe(true);
    expect(liveResolved.linkType).toBe('pokemon');
    expect(liveResolved.ownerName).toBe('Giovanni');
    expect(liveResolved.linkedPlayerId).toBeUndefined();
  });

  it('routes NPC, NPC team Pokemon, and wild Pokemon to master for Masters and none for players', () => {
    const npcView = resolveTokenLiveSheet(
      makeToken({ kind: 'npc', linkedNpcId: 'npc_1' }),
      liveCtx,
    );
    const npcPkmnView = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'npc:npc_1:npc_pk_1' }),
      liveCtx,
    );
    const wildView = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'wild:wild_1' }),
      liveCtx,
    );

    for (const view of [npcView, npcPkmnView, wildView]) {
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: true,
          isMaster: true,
          currentPlayerId: 'host',
          hasRoomPlayer: false,
        }),
      ).toBe('master');
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: false,
          isMaster: true,
          currentPlayerId: 'local',
          hasRoomPlayer: false,
        }),
      ).toBe('master');
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: true,
          isMaster: false,
          currentPlayerId: 'p1',
          hasRoomPlayer: false,
        }),
      ).toBe('none');
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: false,
          isMaster: false,
          currentPlayerId: 'local',
          hasRoomPlayer: false,
        }),
      ).toBe('none');
    }
  });

  it('routes Live Room player tokens to inspector for Master when connected, team for self, and none for other players', () => {
    const p1Trainer = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'p1' }),
      liveCtx,
    );
    const p1Pokemon = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'p1:p1_pk_1' }),
      liveCtx,
    );
    const p2Trainer = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'p2' }),
      liveCtx,
    );
    const p2Pokemon = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'p2:p2_pk_1' }),
      liveCtx,
    );

    // Master with connected room player -> inspector
    for (const view of [p1Trainer, p1Pokemon, p2Trainer, p2Pokemon]) {
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: true,
          isMaster: true,
          currentPlayerId: 'host',
          hasRoomPlayer: true,
        }),
      ).toBe('inspector');
      // Master when roomPlayers entry is missing -> none
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: true,
          isMaster: true,
          currentPlayerId: 'host',
          hasRoomPlayer: false,
        }),
      ).toBe('none');
    }

    // Player p1 viewing own tokens -> team
    expect(
      resolveTokenSheetTarget(p1Trainer, {
        isRoomLive: true,
        isMaster: false,
        currentPlayerId: 'p1',
        hasRoomPlayer: true,
      }),
    ).toBe('team');
    expect(
      resolveTokenSheetTarget(p1Pokemon, {
        isRoomLive: true,
        isMaster: false,
        currentPlayerId: 'p1',
        hasRoomPlayer: true,
      }),
    ).toBe('team');

    // Player p1 viewing p2 tokens -> none
    expect(
      resolveTokenSheetTarget(p2Trainer, {
        isRoomLive: true,
        isMaster: false,
        currentPlayerId: 'p1',
        hasRoomPlayer: true,
      }),
    ).toBe('none');
    expect(
      resolveTokenSheetTarget(p2Pokemon, {
        isRoomLive: true,
        isMaster: false,
        currentPlayerId: 'p1',
        hasRoomPlayer: true,
      }),
    ).toBe('none');
  });

  it('routes offline local trainer and Pokemon tokens to team for both Master and player', () => {
    const localTrainer = resolveTokenLiveSheet(
      makeToken({ kind: 'trainer', linkedTrainerPlayerId: 'local' }),
      offlineCtx,
    );
    const localPokemon = resolveTokenLiveSheet(
      makeToken({ linkedPokemonRefId: 'local:local_pk_1' }),
      offlineCtx,
    );

    for (const view of [localTrainer, localPokemon]) {
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: false,
          isMaster: false,
          currentPlayerId: 'local',
          hasRoomPlayer: false,
        }),
      ).toBe('team');
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: false,
          isMaster: true,
          currentPlayerId: 'local',
          hasRoomPlayer: false,
        }),
      ).toBe('team');
      // Also works when currentPlayerId is a persisted player id while offline token uses 'local'
      expect(
        resolveTokenSheetTarget(view, {
          isRoomLive: false,
          isMaster: false,
          currentPlayerId: 'player_persisted',
          hasRoomPlayer: false,
        }),
      ).toBe('team');
    }
  });
});
