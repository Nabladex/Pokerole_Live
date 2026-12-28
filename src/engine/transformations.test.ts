import { describe, expect, it, vi } from 'vitest';
import typeChartData from '../../public/data/typeChart.json';
import masterFightTabRaw from '../components/arena/MasterFightTab.tsx?raw';
import {
  buildDamageApplicationOptions,
  buildReactionOptions,
} from '../components/arena/helpers';
import useArenaCombatResolutionRaw from '../components/arena/useArenaCombatResolution.ts?raw';
import {
  executeArenaEndRound,
  type UseArenaEndRoundParams,
} from '../components/arena/useArenaEndRound';
import useArenaOneTapHitResolutionRaw from '../components/arena/useArenaOneTapHitResolution.ts?raw';
import useArenaReactionsAndSwitchRaw from '../components/arena/useArenaReactionsAndSwitch.ts?raw';
import type { GameData } from '../hooks/useGameData';
import {
  applyCombatantSwitchInRoomDoc,
  createClearedBattlefield,
  createEmptyArenaState,
  createEmptyLiveBattle,
  normalizePendingReaction,
  type EndRoundCommitPayload,
  type RoomDocument,
} from '../services/roomHelpers';
import type {
  ActiveTransformation,
  BattlefieldState,
  MegaBaseSnapshot,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';
import {
  resolveMultiHitAttack,
  resolveReaction,
  rollDamage,
} from './combat';
import { resolveBattleSides } from './multiBattle';
import { calculateDerivedStats } from './ranks';
import {
  activateZMove,
  getMorphosynchroInfo,
  getZMoveDamageBonusDice,
  reconcileTransformationOnFaint,
  reconcileTransformationsOnSwitch,
} from './transformations';
import { createDefaultTurnTracker } from './turnTracker';

const TYPE_CHART = typeChartData as TypeChart;

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['static'],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6,
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    abilityId: 'static',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    currentHp: 7,
    lethalDamage: 0,
    trainingPoints: 0,
    currentWill: 5,
    happiness: 4,
    loyalty: 3,
    knownMoveIds: ['thunderbolt'],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'thunderbolt',
    name: 'Thunderbolt',
    nameIt: 'Fulmine',
    type: 'Electric',
    category: 'Special',
    power: 3,
    damageAttributes: ['special'],
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    target: 'single',
    isLethal: false,
    neverMiss: false,
    costsWillPoint: false,
    isShield: false,
    effectIt: '',
    ...overrides,
  };
}

function makeMegaSnapshot(): MegaBaseSnapshot {
  return {
    currentHp: 7,
    currentWill: 5,
    statuses: [],
    lethalDamage: 0,
    lethalDamageStabilized: false,
  };
}

describe('Transformation lifecycle on switch & faint (Corebook v3.0 ITA pp. 616, 622, 624)', () => {
  const species = makeSpecies();

  it('preserves Mega Evolution (with megaBaseSnapshot) and Terastallization across switches', () => {
    const megaTransform: ActiveTransformation = {
      kind: 'mega',
      megaBaseSnapshot: makeMegaSnapshot(),
    };
    const teraTransform: ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Fire',
      teraFirstMoveUsed: false,
    };

    const outMega = reconcileTransformationsOnSwitch({
      transformsByRefId: { 'p1:mega': megaTransform, 'p1:tera': teraTransform },
      outgoingRefId: 'p1:mega',
      incomingRefId: 'p1:tera',
    });
    expect(outMega.transformsByRefId?.['p1:mega']).toEqual(megaTransform);
    expect(outMega.transformsByRefId?.['p1:mega']?.megaBaseSnapshot).toEqual(
      megaTransform.megaBaseSnapshot,
    );
    expect(outMega.incomingTransform).toEqual(teraTransform);

    // Switching back restores Mega Evolution from transformsByRefId
    const backToMega = reconcileTransformationsOnSwitch({
      transformsByRefId: outMega.transformsByRefId,
      outgoingRefId: 'p1:tera',
      incomingRefId: 'p1:mega',
    });
    expect(backToMega.transformsByRefId?.['p1:tera']).toEqual(teraTransform);
    expect(backToMega.incomingTransform).toEqual(megaTransform);
  });

  it('ends Dynamax and Gigamax on switch-out, clearing dynamaxExtraHp and clamping HP', () => {
    const dmaxMon = makePokemon({
      instanceId: 'dmax-1',
      nickname: 'Raichu',
      currentHp: 11,
      dynamaxExtraHp: 6,
    });
    const maxHp = calculateDerivedStats(dmaxMon, species, 'videogame').maxHp;
    expect(maxHp).toBe(7);

    const dmaxRes = reconcileTransformationsOnSwitch({
      transformsByRefId: {
        'p1:dmax-1': { kind: 'dynamax', roundsRemaining: 2, dynamaxHpBonus: 6 },
      },
      outgoingRefId: 'p1:dmax-1',
      outgoingPokemon: dmaxMon,
      outgoingSpecies: species,
      defenseMode: 'videogame',
      incomingRefId: 'p1:bench',
    });

    expect(dmaxRes.endedMaxKind).toBe('dynamax');
    expect(dmaxRes.transformsByRefId).toBeUndefined();
    expect(dmaxRes.incomingTransform).toBeNull();
    expect(dmaxRes.updatedOutgoingPokemon?.dynamaxExtraHp).toBeUndefined();
    expect(dmaxRes.updatedOutgoingPokemon?.currentHp).toBe(maxHp);
    expect(dmaxRes.eventIt).toContain('Dynamax');

    const gmaxMon = makePokemon({
      instanceId: 'gmax-1',
      nickname: 'GmaxPika',
      currentHp: 15,
      dynamaxExtraHp: 12,
    });
    const gmaxRes = reconcileTransformationsOnSwitch({
      transformsByRefId: {
        'p1:gmax-1': { kind: 'gigamax', roundsRemaining: 3, dynamaxHpBonus: 12 },
      },
      outgoingRefId: 'p1:gmax-1',
      outgoingPokemon: gmaxMon,
      outgoingSpecies: species,
      defenseMode: 'videogame',
      incomingRefId: 'p1:bench',
    });

    expect(gmaxRes.endedMaxKind).toBe('gigamax');
    expect(gmaxRes.transformsByRefId).toBeUndefined();
    expect(gmaxRes.updatedOutgoingPokemon?.dynamaxExtraHp).toBeUndefined();
    expect(gmaxRes.updatedOutgoingPokemon?.currentHp).toBe(maxHp);
    expect(gmaxRes.eventIt).toContain('Gigamax');
  });

  it('Live room switch (applyCombatantSwitchInRoomDoc) preserves Mega/Tera and clears Dynamax/Gigamax', () => {
    const megaTransform: ActiveTransformation = {
      kind: 'mega',
      megaBaseSnapshot: makeMegaSnapshot(),
    };
    const dmaxTransform: ActiveTransformation = {
      kind: 'dynamax',
      roundsRemaining: 2,
      dynamaxHpBonus: 6,
    };

    const monA = makePokemon({ instanceId: 'mon-a', nickname: 'Charizard' });
    const monB = makePokemon({
      instanceId: 'mon-b',
      nickname: 'Pikachu',
      dynamaxExtraHp: 6,
    });

    const roomDoc: RoomDocument = {
      roomCode: 'TEST01',
      hostId: 'master-1',
      masterUid: 'master-1',
      createdAt: 1000,
      updatedAt: 1000,
      defenseMode: 'videogame',
      weather: 'none',
      liveBattle: createEmptyLiveBattle(),
      players: {
        p1: {
          playerId: 'p1',
          trainerName: 'Ash',
          trainerRank: 'starter',
          role: 'player',
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init',
          team: [monA, monB],
        },
      },
      wildRoster: [],
      arena: {
        ...createEmptyArenaState(),
        attackerId: 'p1:mon-a',
        battlefield: {
          ...createClearedBattlefield(),
          attackerTransform: megaTransform,
          transformsByRefId: {
            'p1:mon-a': megaTransform,
            'p1:mon-b': dmaxTransform,
          },
        },
      },
    };

    // Switch Mega mon-a out for Dynamax mon-b -> Mega must stay in transformsByRefId
    const res1 = applyCombatantSwitchInRoomDoc(roomDoc, {
      side: 'attacker',
      outgoingRefId: 'p1:mon-a',
      nextRefId: 'p1:mon-b',
    });
    expect(res1.nextArena.battlefield?.transformsByRefId?.['p1:mon-a']).toEqual(
      megaTransform,
    );
    expect(res1.nextArena.battlefield?.attackerTransform).toEqual(dmaxTransform);

    // Switch Dynamax mon-b out back to Mega mon-a -> Dynamax must be removed, Mega restored
    const roomDocAfterFirst: RoomDocument = {
      ...roomDoc,
      arena: res1.nextArena,
    };
    const res2 = applyCombatantSwitchInRoomDoc(roomDocAfterFirst, {
      side: 'attacker',
      outgoingRefId: 'p1:mon-b',
      nextRefId: 'p1:mon-a',
    });
    expect(
      res2.nextArena.battlefield?.transformsByRefId?.['p1:mon-b'],
    ).toBeUndefined();
    expect(res2.nextArena.battlefield?.attackerTransform).toEqual(megaTransform);
    expect(res2.nextArena.battlefield?.transformsByRefId?.['p1:mon-a']).toEqual(
      megaTransform,
    );
  });

  it('reconcileTransformationOnFaint clears Dynamax/Gigamax and retains Mega/Tera', () => {
    const faintedDmax = makePokemon({
      instanceId: 'faint-dmax',
      currentHp: 0,
      dynamaxExtraHp: 6,
    });
    const dmaxRes = reconcileTransformationOnFaint(
      faintedDmax,
      species,
      'videogame',
      { kind: 'dynamax', roundsRemaining: 2, dynamaxHpBonus: 6 },
    );
    expect(dmaxRes.changed).toBe(true);
    expect(dmaxRes.removeFromMap).toBe(true);
    expect(dmaxRes.transform).toBeNull();
    expect(dmaxRes.updatedPokemon.dynamaxExtraHp).toBeUndefined();

    const megaTransform: ActiveTransformation = {
      kind: 'mega',
      megaBaseSnapshot: makeMegaSnapshot(),
    };
    const faintedMega = makePokemon({ instanceId: 'faint-mega', currentHp: 0 });
    const megaRes = reconcileTransformationOnFaint(
      faintedMega,
      species,
      'videogame',
      megaTransform,
    );
    expect(megaRes.changed).toBe(false);
    expect(megaRes.removeFromMap).toBe(false);
    expect(megaRes.transform).toEqual(megaTransform);

    const teraTransform: ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Water',
    };
    const teraRes = reconcileTransformationOnFaint(
      faintedMega,
      species,
      'videogame',
      teraTransform,
    );
    expect(teraRes.changed).toBe(false);
    expect(teraRes.removeFromMap).toBe(false);
    expect(teraRes.transform).toEqual(teraTransform);
  });

  it('useArenaEndRound clears Dynamax/Gigamax on fainted extra slots while keeping Mega/Tera', async () => {
    const attacker = makePokemon({ instanceId: 'atk', currentHp: 7 });
    const defender = makePokemon({ instanceId: 'def', currentHp: 7 });
    const extraFaintedDmax = makePokemon({
      instanceId: 'extra-dmax',
      nickname: 'ExtraDmax',
      currentHp: 0,
      dynamaxExtraHp: 6,
    });
    const extraFaintedMega = makePokemon({
      instanceId: 'extra-mega',
      nickname: 'ExtraMega',
      currentHp: 0,
    });
    const megaTransform: ActiveTransformation = {
      kind: 'mega',
      megaBaseSnapshot: makeMegaSnapshot(),
    };

    const battlefield: BattlefieldState = {
      ...createClearedBattlefield(),
      allySideIds: ['p1:atk', 'p1:extra-dmax'],
      foeSideIds: ['wild:def', 'wild:extra-mega'],
      transformsByRefId: {
        'p1:extra-dmax': { kind: 'dynamax', roundsRemaining: 2, dynamaxHpBonus: 6 },
        'wild:extra-mega': megaTransform,
      },
    };

    const activeArena = {
      ...createEmptyArenaState(),
      attackerId: 'p1:atk',
      defenderId: 'wild:def',
      battlefield,
    };

    const commitPayloads: EndRoundCommitPayload[] = [];
    const params: UseArenaEndRoundParams = {
      data: {
        speciesMap: { pikachu: species },
        movesMap: {},
        itemsMap: {},
        abilitiesMap: {},
        typeChart: TYPE_CHART,
      } as unknown as GameData,
      activeArena,
      activeBattlefield: battlefield,
      activeWeather: 'none',
      activeDefenseMode: 'videogame',
      activeTurnTracker: createDefaultTurnTracker(),
      activeTurnEntry: null,
      canAdvanceCurrentTurn: false,
      trickRoomActive: false,
      attacker,
      attackerRefId: 'p1:atk',
      attackerSpecies: species,
      attackerMaxHp: 7,
      defender,
      defenderRefId: 'wild:def',
      defenderSpecies: species,
      defenderMaxHp: 7,
      combatantsById: {
        'p1:atk': attacker,
        'wild:def': defender,
        'p1:extra-dmax': extraFaintedDmax,
        'wild:extra-mega': extraFaintedMega,
      },
      battleSides: resolveBattleSides({
        battlefield,
        attackerId: 'p1:atk',
        defenderId: 'wild:def',
      }),
      applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
      commitEndRoundUnified: async (payload) => {
        commitPayloads.push(payload);
        return { ok: true };
      },
      mutateCombatantPokemon: vi.fn(),
      patchBattlefield: vi.fn(),
      patchLiveBattle: vi.fn(),
      buildHpByRefId: () => ({}),
      syncTurnTrackerUpdate: vi.fn(),
      resolveCombatantByRef: () => null,
      logCombatEvent: vi.fn(),
      onResetForNewRound: vi.fn(),
      onResetForTurnAdvance: vi.fn(),
    };

    await executeArenaEndRound(params);

    expect(commitPayloads).toHaveLength(1);
    const payload = commitPayloads[0]!;
    expect(payload.battlefieldPatch?.transformsByRefId?.['p1:extra-dmax']).toBeUndefined();
    expect(payload.battlefieldPatch?.transformsByRefId?.['wild:extra-mega']).toEqual(
      megaTransform,
    );
    const updatedExtraDmax = (payload.updatedPokemons ?? []).find(
      (p) => p.instanceId === 'extra-dmax',
    );
    expect(updatedExtraDmax?.dynamaxExtraHp).toBeUndefined();
  });
});

describe('Z-Move rules enforcement (Corebook v3.0 ITA p. 626)', () => {
  const species = makeSpecies();
  const attacker = makePokemon({ instanceId: 'atk', happiness: 4, loyalty: 5 });
  const defender = makePokemon({ instanceId: 'def', nickname: 'Eevee' });
  const offensiveMove = makeMove({ id: 'thunderbolt', nameIt: 'Fulmine' });
  const lethalMove = makeMove({
    id: 'guillotine',
    nameIt: 'Ghigliottina',
    category: 'Physical',
    isLethal: true,
  });

  it('blocks Evasion and Clash on Z-Moves by default and allows with warning when masterOverride is true', () => {
    const blockedEvasion = resolveReaction(
      'evasion',
      defender,
      species,
      species,
      2,
      offensiveMove,
      'videogame',
      TYPE_CHART,
      { attacker, isZMove: true },
      () => 0.9,
    );
    expect(blockedEvasion.allowed).toBe(false);
    expect(blockedEvasion.blockedReason).toContain('Mossa Z');

    const blockedClash = resolveReaction(
      'clash',
      defender,
      species,
      species,
      2,
      offensiveMove,
      'videogame',
      TYPE_CHART,
      { attacker, clashMove: offensiveMove, isZMove: true },
      () => 0.9,
    );
    expect(blockedClash.allowed).toBe(false);
    expect(blockedClash.blockedReason).toContain('Mossa Z');

    const blockedClashWithZMove = resolveReaction(
      'clash',
      defender,
      species,
      species,
      2,
      offensiveMove,
      'videogame',
      TYPE_CHART,
      { attacker, clashMove: offensiveMove, clashUsesZMove: true },
      () => 0.9,
    );
    expect(blockedClashWithZMove.allowed).toBe(false);
    expect(blockedClashWithZMove.blockedReason).toContain('Mossa Z');

    const overriddenEvasion = resolveReaction(
      'evasion',
      defender,
      species,
      species,
      2,
      offensiveMove,
      'videogame',
      TYPE_CHART,
      { attacker, isZMove: true, masterOverride: true },
      () => 0.9,
    );
    expect(overriddenEvasion.allowed).toBe(true);
    expect(overriddenEvasion.warningIt).toContain('Override Master');

    const overriddenClash = resolveReaction(
      'clash',
      defender,
      species,
      species,
      2,
      offensiveMove,
      'videogame',
      TYPE_CHART,
      { attacker, clashMove: offensiveMove, isZMove: true, masterOverride: true },
      () => 0.9,
    );
    expect(overriddenClash.allowed).toBe(true);
    expect(overriddenClash.warningIt).toContain('Override Master');
  });

  it('normalizes optional isZMove on PendingReactionPrompt and propagates through buildReactionOptions', () => {
    const withZMove = normalizePendingReaction({
      id: 'react_1',
      attackerRefId: 'p1:atk',
      attackerName: 'Pikachu',
      defenderRefId: 'wild:def',
      defenderName: 'Eevee',
      moveId: 'thunderbolt',
      moveName: 'Fulmine',
      accuracySuccesses: 3,
      isZMove: true,
      status: 'pending',
      createdAt: 1000,
    });
    expect(withZMove?.isZMove).toBe(true);

    const legacyWithoutZMove = normalizePendingReaction({
      id: 'react_2',
      attackerRefId: 'p1:atk',
      attackerName: 'Pikachu',
      defenderRefId: 'wild:def',
      defenderName: 'Eevee',
      moveId: 'thunderbolt',
      moveName: 'Fulmine',
      accuracySuccesses: 3,
      status: 'pending',
      createdAt: 1000,
    });
    expect(legacyWithoutZMove).not.toBeNull();
    expect('isZMove' in (legacyWithoutZMove ?? {})).toBe(false);

    const opts = buildReactionOptions({
      attacker,
      battlefield: createClearedBattlefield(),
      isZMove: true,
    });
    expect(opts.isZMove).toBe(true);
  });

  it('suppresses lethal damage for Z-Moves in buildDamageApplicationOptions, rollDamage, and multi-hit unless masterOverride is active', () => {
    const zRoll = rollDamage(
      {
        attacker,
        attackerSpecies: species,
        defender,
        defenderSpecies: species,
        move: lethalMove,
        defenseMode: 'videogame',
        useZMove: true,
      },
      TYPE_CHART,
      () => 0.9,
    );
    expect(zRoll.isZMove).toBe(true);

    const suppressedViaResult = buildDamageApplicationOptions({
      attacker,
      move: lethalMove,
      damageResult: zRoll,
    });
    expect(suppressedViaResult.isLethal).toBe(false);

    const suppressedViaFlag = buildDamageApplicationOptions({
      attacker,
      move: lethalMove,
      isZMove: true,
    });
    expect(suppressedViaFlag.isLethal).toBe(false);

    const overriddenLethal = buildDamageApplicationOptions({
      attacker,
      move: lethalMove,
      isZMove: true,
      masterOverride: true,
    });
    expect(overriddenLethal.isLethal).toBe(true);

    const multiRes = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: species,
        defender,
        move: lethalMove,
        defenseMode: 'videogame',
        actionNumber: 1,
      },
      {
        attacker,
        attackerSpecies: species,
        defender,
        defenderSpecies: species,
        move: lethalMove,
        defenseMode: 'videogame',
        useZMove: true,
      },
      1,
      TYPE_CHART,
      () => 0.9,
    );
    expect(multiRes.updatedDefender?.lethalDamage).toBe(0);
  });

  it('activates Support Z-Moves in both one-tap and manual combat flows', () => {
    const zRes = activateZMove(undefined, {
      pokemon: attacker,
      zMoveUsedToday: false,
      battlefield: createClearedBattlefield(),
      trainerId: 'p1',
    });
    expect(zRes.ok).toBe(true);
    expect(zRes.transform.zMoveUsed).toBe(true);

    // Ensure Support moves are no longer blocked from Z-Move activation in Arena hooks
    expect(useArenaOneTapHitResolutionRaw).not.toContain('!isSupportMove && useZMoveNext');
    expect(useArenaOneTapHitResolutionRaw).toContain('isSupportMove && useZMoveNext');
    expect(useArenaCombatResolutionRaw).toContain(
      "acc.hit && moveToUse.category === 'Support' && useZMoveNext",
    );
    expect(useArenaReactionsAndSwitchRaw).toContain('reconcileTransformationsOnSwitch');
  });

  it('computes dynamic Z-Move bonus dice and enforces Trainer Rank for Morfosintonia in MasterFightTab', () => {
    expect(getZMoveDamageBonusDice(attacker)).toBe(9);

    const disobedientMon = makePokemon({
      rank: 'master',
      happiness: 5,
      loyalty: 5,
    });
    const blockedSynchro = getMorphosynchroInfo(disobedientMon, {
      trainerRank: 'starter',
      allowMasterOverride: false,
    });
    expect(blockedSynchro.level).toBe(0);
    expect(blockedSynchro.blockedByDisobedience).toBe(true);
    expect(blockedSynchro.reasonIt).toContain('disobbediente');

    const overriddenSynchro = getMorphosynchroInfo(disobedientMon, {
      trainerRank: 'starter',
      allowMasterOverride: true,
    });
    expect(overriddenSynchro.level).toBe(4);
    expect(overriddenSynchro.blockedByDisobedience).toBe(false);
    expect(overriddenSynchro.warningIt).toContain('Override Master');

    // Verify MasterFightTab wires dynamic Z-Move dice and Morfosintonia trainerRank
    expect(masterFightTabRaw).not.toContain('+3 dadi');
    expect(masterFightTabRaw).toContain('getZMoveDamageBonusDice(attacker)');
    expect(masterFightTabRaw).toContain('trainerRank: resolvedNormalizedTrainer.rank');
    expect(masterFightTabRaw).toContain('allowMasterOverride:');
  });
});
