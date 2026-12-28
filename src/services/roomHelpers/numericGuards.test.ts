import { describe, expect, it } from 'vitest';
import { applyNonStackingStatChange } from '../../engine/combat';
import {
  replaceCombatantOnSwitch,
  sortTurnEntries,
} from '../../engine/turnTracker';
import type {
  ArenaState,
  CombatantTurnEntry,
  MoveData,
  PokemonInstance,
  TurnTrackerState,
} from '../../types';
import {
  applyCombatantSwitchInRoomDoc,
  applyMultiKoReplacementsInArena,
  applyMultiTargetCombatHitInArena,
  resolveCombatHitResolutionState,
} from './combat';
import { applyStatDeltaMapWithAbilities } from './combatAbilities';
import { createPendingReactionBatch } from './combatReactions';
import {
  sanitizePlayerLiveBattlePatch,
  validatePlayerLiveBattlePatchIntent,
} from './combatValidation';
import {
  createEmptyArenaState,
  normalizeArenaState,
  normalizeBattlefieldState,
  normalizeLiveBattleState,
  normalizePendingEntryAbility,
} from './normalize';
import {
  MAX_COMBAT_DAMAGE,
  MAX_ICE_FACE_HP,
  MAX_IGNORED_PAIN_PER_COMBATANT,
  MAX_LIVE_BATTLE_EXTRA_DICE,
  MAX_TAILWIND_ROUNDS,
  MIN_LIVE_BATTLE_EXTRA_DICE,
  clampFiniteInt,
  clampNonNegativeInt,
  clampStatChannelValue,
  clampStatStage,
  isFiniteNumber,
  sanitizeDetailedStatModifiers,
  sanitizeModifierChannelsByRefId,
  sanitizeModifiersByRefId,
  sanitizeRollResultObject,
  sanitizeSceneIgnoredPainMap,
  sanitizeStatModifierChannel,
  sanitizeStatModifiers,
  validateRollResultObject,
  validateSceneIgnoredPainMap,
} from './numericGuards';
import { createPendingReactionPrompt } from './requests';
import {
  createEmptyLiveBattle,
  type RoomDocument,
  type RoomPlayerEntry,
} from './shared';

function makePokemon(
  instanceId: string,
  nickname: string,
  speciesId = 'pikachu',
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'rookie',
    nature: 'hardy',
    abilityId: 'statico',
    currentHp: 6,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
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
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: ['azione'],
    statuses: [],
  };
}

function makePlayer(
  playerId: string,
  team: PokemonInstance[],
  role: 'master' | 'player' = 'player',
): RoomPlayerEntry {
  return {
    playerId,
    authUid: `uid-${playerId}`,
    trainerName: playerId,
    trainerRank: role === 'master' ? 'master' : 'rookie',
    role,
    team,
    money: 500,
    joinedAt: 1000,
    updatedAt: 1000,
    lastPatchId: `init-${playerId}`,
  };
}

function makeActiveRoom(): RoomDocument {
  const p1Mon = makePokemon('mon-1', 'Pikachu', 'pikachu');
  const p1Bench = makePokemon('mon-2', 'Eevee', 'eevee');
  const wildMon = makePokemon('wild-1', 'Eiscue', 'eiscue');
  const arena: ArenaState = {
    ...createEmptyArenaState(),
    battleStatus: 'active',
    attackerId: 'player-1:mon-1',
    defenderId: 'wild:wild-1',
    battlefield: {
      terrain: 'none',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
      battleFormat: '1v1',
      allySideIds: ['player-1:mon-1'],
      foeSideIds: ['wild:wild-1'],
      selectedTargetIds: ['wild:wild-1'],
      activeRedirections: [],
      ballFetchTriggeredByRefIds: [],
    },
  };
  return {
    roomCode: 'GUARD-01',
    hostId: 'master-1',
    createdAt: 1000,
    updatedAt: 1000,
    defenseMode: 'videogame',
    weather: 'none',
    arena,
    wildRoster: [wildMon],
    players: {
      'master-1': makePlayer('master-1', [], 'master'),
      'player-1': makePlayer('player-1', [p1Mon, p1Bench], 'player'),
    },
    liveBattle: createEmptyLiveBattle(1000),
  };
}

const PHYSICAL_MOVE: MoveData = {
  id: 'azione',
  name: 'Tackle',
  nameIt: 'Azione',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  effectIt: '',
};

describe('numericGuards shared helpers', () => {
  it('clamps finite integers, non-negative bounds, stat stages, and channels safely', () => {
    expect(isFiniteNumber(3)).toBe(true);
    expect(isFiniteNumber(NaN)).toBe(false);
    expect(isFiniteNumber(Infinity)).toBe(false);
    expect(isFiniteNumber('3')).toBe(false);

    expect(clampFiniteInt(1e9, -20, 20, 0)).toBe(20);
    expect(clampFiniteInt(-1e9, -20, 20, 0)).toBe(-20);
    expect(clampFiniteInt(NaN, -20, 20, 0)).toBe(0);
    expect(clampFiniteInt(2.9, -20, 20, 0)).toBe(2);

    expect(clampNonNegativeInt(-5, 99, 0)).toBe(0);
    expect(clampNonNegativeInt(Infinity, 99, 0)).toBe(0);
    expect(clampNonNegativeInt(1.5, 99, 0)).toBe(1);
    expect(clampNonNegativeInt(500, 99, 0)).toBe(99);

    expect(clampStatStage(99, 0)).toBe(6);
    expect(clampStatStage(-99, 0)).toBe(-6);
    expect(clampStatStage(NaN, 0)).toBe(0);

    expect(clampStatChannelValue(5, 0)).toBe(3);
    expect(clampStatChannelValue(-2, 0)).toBe(0);
    expect(clampStatChannelValue(Infinity, 0)).toBe(0);
  });

  it('sanitizes stat modifiers, modifier channels, sceneIgnoredPain, and roll objects', () => {
    expect(
      sanitizeStatModifiers({
        strength: 99,
        dexterity: -99,
        special: NaN,
        defense: Infinity,
        unknown: 2,
      }),
    ).toEqual({
      strength: 6,
      dexterity: -6,
    });

    expect(
      sanitizeStatModifierChannel({ buff: Infinity, debuff: -5 }),
    ).toEqual({ buff: 0, debuff: 0 });
    expect(
      sanitizeStatModifierChannel({ buff: NaN, debuff: Infinity }),
    ).toBeNull();
    expect(
      sanitizeDetailedStatModifiers({
        strength: { buff: 7, debuff: -2 },
        dexterity: { buff: NaN, debuff: Infinity },
      }),
    ).toEqual({
      strength: { buff: 3, debuff: 0 },
    });

    expect(
      sanitizeSceneIgnoredPainMap({
        'p1:a': 2.8,
        neg: -5,
        inf: Infinity,
        nan: NaN,
        huge: 100,
      }),
    ).toEqual({
      'p1:a': 2,
      huge: MAX_IGNORED_PAIN_PER_COMBATANT,
    });

    expect(validateSceneIgnoredPainMap({ 'p1:a': -5 }).ok).toBe(false);
    expect(validateSceneIgnoredPainMap({ 'p1:a': NaN }).ok).toBe(false);
    expect(validateSceneIgnoredPainMap({ 'p1:a': 2.9 })).toEqual({
      ok: true,
      value: { 'p1:a': 2 },
    });

    expect(
      validateRollResultObject({
        base: 3,
        die: 4,
        total: NaN,
      }).ok,
    ).toBe(false);
    expect(
      validateRollResultObject({
        diceRoll: { dice: [1, 6], successes: 1, diceCount: 2 },
        finalDamage: Infinity,
      }).ok,
    ).toBe(false);
    expect(
      sanitizeRollResultObject<{
        base: number;
        die: number;
        total: number;
        dice: number[];
      }>({
        base: NaN,
        die: Infinity,
        total: 1e9,
        dice: [1, NaN, 9, -2, 4],
      }),
    ).toEqual({
      base: 0,
      die: 0,
      total: 999,
      dice: [1, 6, 1, 4],
    });
  });
});

describe('liveBattle patch numeric validation and sanitization', () => {
  it('rejects NaN, Infinity, 1e9 in extraDice, negative sceneIgnoredPain, and poisoned roll objects', () => {
    const room = makeActiveRoom();

    for (const badExtraDice of [
      NaN,
      Infinity,
      -Infinity,
      1e9,
      -1e9,
      MAX_LIVE_BATTLE_EXTRA_DICE + 1,
      MIN_LIVE_BATTLE_EXTRA_DICE - 1,
      '3' as unknown as number,
    ]) {
      const res = validatePlayerLiveBattlePatchIntent(room, 'player-1', {
        extraDice: badExtraDice,
      });
      expect(res.ok).toBe(false);
    }

    for (const badPain of [
      { 'player-1:mon-1': -5 },
      { 'player-1:mon-1': NaN },
      { 'player-1:mon-1': Infinity },
      { 'player-1:mon-1': 999 },
      'invalid',
    ]) {
      const res = validatePlayerLiveBattlePatchIntent(room, 'player-1', {
        sceneIgnoredPain: badPain,
      });
      expect(res.ok).toBe(false);
    }

    expect(
      validatePlayerLiveBattlePatchIntent(room, 'player-1', {
        accuracyResult: {
          netSuccesses: NaN,
          diceRoll: { dice: [6], successes: 1, diceCount: 1 },
        },
      }).ok,
    ).toBe(false);

    expect(
      validatePlayerLiveBattlePatchIntent(room, 'player-1', {
        attackerInit: { base: 3, die: 4, total: Infinity },
      }).ok,
    ).toBe(false);

    const validRes = validatePlayerLiveBattlePatchIntent(room, 'player-1', {
      extraDice: 2.9,
      sceneIgnoredPain: { 'player-1:mon-1': 1.8 },
      attackerInit: { base: 3, die: 4, total: 7 },
    });
    expect(validRes).toEqual({
      ok: true,
      patch: {
        extraDice: 2,
        sceneIgnoredPain: { 'player-1:mon-1': 1 },
        attackerInit: { base: 3, die: 4, total: 7 },
      },
    });
  });

  it('rejects poisoned roll objects and wrong types in sanitizePlayerLiveBattlePatch', () => {
    expect(
      sanitizePlayerLiveBattlePatch({
        damageResult: { finalDamage: Infinity },
      }),
    ).toEqual({ ok: false });

    expect(
      sanitizePlayerLiveBattlePatch({
        damageApplied: 'yes' as unknown as boolean,
      }),
    ).toEqual({ ok: false });

    expect(
      sanitizePlayerLiveBattlePatch({
        damageResult: { finalDamage: 3, diceRoll: { dice: [5, 6], successes: 2, diceCount: 2 } },
        damageApplied: true,
      }),
    ).toEqual({
      ok: true,
      liveBattlePatch: {
        damageResult: { finalDamage: 3, diceRoll: { dice: [5, 6], successes: 2, diceCount: 2 } },
        damageApplied: true,
      },
    });
  });
});

describe('combat reducer numeric guards', () => {
  it('guards netDamage, nextIceFaceHp, and setAttackerTailwindRounds in resolveCombatHitResolutionState', () => {
    const room = makeActiveRoom();
    const attacker = room.players['player-1'].team[0];
    const defender: PokemonInstance = {
      ...room.wildRoster[0],
      iceFaceHp: 2,
    };

    const poisoned = resolveCombatHitResolutionState({
      arena: room.arena,
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: defender,
        move: PHYSICAL_MOVE,
        netDamage: Infinity,
        damageResult: {
          nextIceFaceHp: NaN,
        },
        postMoveEffects: {
          setAttackerTailwindRounds: Infinity,
        },
      },
    });
    expect(poisoned.defenderPokemon?.lastDamageTakenThisRound).toBeUndefined();
    expect(poisoned.defenderPokemon?.iceFaceHp).toBe(2);
    expect(poisoned.nextArena.battlefield?.attackerTailwindRounds).toBeUndefined();

    const fractionalAndHuge = resolveCombatHitResolutionState({
      arena: room.arena,
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: defender,
        move: PHYSICAL_MOVE,
        netDamage: 1e9,
        damageResult: {
          nextIceFaceHp: 500,
        },
        postMoveEffects: {
          setAttackerTailwindRounds: 1.5,
        },
      },
    });
    expect(
      fractionalAndHuge.defenderPokemon?.lastDamageTakenThisRound?.amount,
    ).toBe(MAX_COMBAT_DAMAGE);
    expect(fractionalAndHuge.defenderPokemon?.iceFaceHp).toBe(MAX_ICE_FACE_HP);
    expect(fractionalAndHuge.nextArena.battlefield?.attackerTailwindRounds).toBe(1);

    const clampedTailwind = resolveCombatHitResolutionState({
      arena: room.arena,
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: defender,
        move: PHYSICAL_MOVE,
        netDamage: -5,
        damageResult: {
          nextIceFaceHp: -99,
        },
        postMoveEffects: {
          setAttackerTailwindRounds: 999,
        },
      },
    });
    expect(clampedTailwind.defenderPokemon?.iceFaceHp).toBe(0);
    expect(clampedTailwind.nextArena.battlefield?.attackerTailwindRounds).toBe(
      MAX_TAILWIND_ROUNDS,
    );
  });

  it('sanitizes savedModifierChannels and ignores non-finite incomingDexModifierDelta in applyCombatantSwitchInRoomDoc', () => {
    const room = makeActiveRoom();
    const res = applyCombatantSwitchInRoomDoc(
      room,
      {
        side: 'attacker',
        nextRefId: 'player-1:mon-2',
        isPivot: true,
        passesStatBoosts: true,
        savedModifiers: { strength: 2, defense: -2 },
        savedModifierChannels: {
          strength: { buff: Infinity, debuff: -99 },
        },
        incomingDexModifierDelta: -Infinity,
      },
      'patch-1',
      2000,
    );

    expect(res.nextArena.attackerModifierChannels?.strength).toEqual({
      buff: 0,
      debuff: 0,
    });
    expect(res.nextArena.attackerModifierChannels?.defense).toEqual({
      buff: 0,
      debuff: 2,
    });
    expect(res.nextArena.attackerModifiers?.dexterity).toBeUndefined();
  });

  it('guards moxieStacksGained in applyMultiTargetCombatHitInArena', () => {
    const room = makeActiveRoom();
    const attacker = room.players['player-1'].team[0];

    const infRes = applyMultiTargetCombatHitInArena({
      arena: room.arena,
      existingAttacker: attacker,
      payload: {
        attackerRefId: 'player-1:mon-1',
        moxieStacksGained: Infinity,
        targetResolutions: [],
        logEntries: [],
      },
    });
    expect(infRes.nextArena.attackerModifiers?.strength).toBeUndefined();

    const clampedRes = applyMultiTargetCombatHitInArena({
      arena: room.arena,
      existingAttacker: attacker,
      payload: {
        attackerRefId: 'player-1:mon-1',
        moxieStacksGained: 99,
        targetResolutions: [],
        logEntries: [],
      },
    });
    expect(clampedRes.nextArena.attackerModifiers?.strength).toBe(3);
  });

  it('guards replacementBaseInitiative in applyMultiKoReplacementsInArena, replaceCombatantOnSwitch, and sortTurnEntries', () => {
    const baseEntries: CombatantTurnEntry[] = [
      {
        refId: 'player-1:mon-1',
        displayName: 'Pikachu',
        side: 'players',
        baseInitiative: 5,
        initiativeDie: 4,
        initiativeTotal: 9,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
      },
      {
        refId: 'wild:wild-1',
        displayName: 'Eiscue',
        side: 'foes',
        baseInitiative: 3,
        initiativeDie: 2,
        initiativeTotal: 5,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
      },
    ];
    const tracker: TurnTrackerState = {
      active: true,
      freeplayPaused: false,
      round: 1,
      activeTurnRefId: 'player-1:mon-1',
      entries: baseEntries,
    };

    const pivotRes = replaceCombatantOnSwitch(
      tracker,
      'player-1:mon-1',
      {
        refId: 'player-1:mon-2',
        displayName: 'Eevee',
        baseInitiative: NaN,
      },
      { isPivot: true },
    );
    expect(pivotRes.tracker.entries[0].baseInitiative).toBe(0);

    const nonPivotRes = replaceCombatantOnSwitch(
      tracker,
      'player-1:mon-1',
      {
        refId: 'player-1:mon-2',
        displayName: 'Eevee',
        baseInitiative: Infinity,
      },
      { isPivot: false },
    );
    const replaced = nonPivotRes.tracker.entries.find(
      (e) => e.refId === 'player-1:mon-2',
    );
    expect(replaced?.baseInitiative).toBe(0);

    const koRes = applyMultiKoReplacementsInArena(
      { ...makeActiveRoom().arena, turnTracker: tracker },
      {
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'player-1:mon-1',
            replacementRefId: 'player-1:mon-2',
            replacementDisplayName: 'Eevee',
            replacementBaseInitiative: NaN,
          },
        ],
      },
    );
    const koEntry = koRes.nextArena.turnTracker?.entries.find(
      (e) => e.refId === 'player-1:mon-2',
    );
    expect(koEntry?.baseInitiative).toBe(0);

    const sorted = sortTurnEntries([
      { ...baseEntries[0], initiativeTotal: NaN, baseInitiative: Infinity },
      { ...baseEntries[1], initiativeTotal: 5, baseInitiative: 3 },
    ]);
    expect(sorted.map((e) => e.refId)).toEqual(['wild:wild-1', 'player-1:mon-1']);
  });
});

describe('read normalizers and engine stat guards', () => {
  it('sanitizes poisoned modifiers, channels, tailwind rounds, extraDice, sceneIgnoredPain, and roll objects', () => {
    const arena = normalizeArenaState({
      attackerModifiers: { strength: Infinity, dexterity: -99, special: NaN },
      defenderModifiers: { defense: 99 },
      attackerModifierChannels: {
        strength: { buff: Infinity, debuff: -5 },
        dexterity: { buff: NaN, debuff: NaN },
      },
      defenderModifierChannels: {
        defense: { buff: 7, debuff: 2 },
      },
    });
    expect(arena.attackerModifiers).toEqual({ dexterity: -6 });
    expect(arena.defenderModifiers).toEqual({ defense: 6 });
    expect(arena.attackerModifierChannels).toEqual({
      strength: { buff: 0, debuff: 0 },
    });
    expect(arena.defenderModifierChannels).toEqual({
      defense: { buff: 3, debuff: 2 },
    });

    const bf = normalizeBattlefieldState({
      attackerTailwindRounds: Infinity,
      defenderTailwindRounds: 1.5,
    });
    expect(bf?.attackerTailwindRounds).toBeUndefined();
    expect(bf?.defenderTailwindRounds).toBe(1);

    const entryAbility = normalizePendingEntryAbility({
      id: 'ea-1',
      combatantRefId: 'player-1:mon-1',
      pokemonId: 'mon-1',
      pokemonName: 'Pikachu',
      abilityId: 'prepotenza',
      abilityName: 'Prepotenza',
      effectKind: 'intimidate',
      side: 'attacker',
      statBoost: { strength: Infinity, defense: -99 },
      createdAt: 1000,
    });
    expect(entryAbility?.statBoost).toEqual({ defense: -6 });

    const lb = normalizeLiveBattleState({
      extraDice: 1e9,
      sceneIgnoredPain: { 'p1:a': -5, 'p1:b': 2.9, 'p1:c': Infinity },
      attackerInit: { base: NaN, die: Infinity, total: 1e9 },
      damageResult: {
        finalDamage: Infinity,
        diceRoll: { dice: [6, NaN, 9], successes: Infinity, diceCount: -2 },
      } as unknown as NonNullable<RoomDocument['liveBattle']['damageResult']>,
    });
    expect(lb.extraDice).toBe(MAX_LIVE_BATTLE_EXTRA_DICE);
    expect(lb.sceneIgnoredPain).toEqual({ 'p1:b': 2 });
    expect(lb.attackerInit).toEqual({ base: 0, die: 0, total: 999 });
    expect(lb.damageResult?.finalDamage).toBe(0);
    expect(lb.damageResult?.diceRoll.dice).toEqual([6, 6]);
  });

  it('prevents NaN/Infinity propagation in applyNonStackingStatChange, applyStatDeltaMapWithAbilities, and reaction prompts', () => {
    const statRes = applyNonStackingStatChange(
      { strength: { buff: NaN, debuff: Infinity } },
      'strength',
      NaN,
      Infinity,
    );
    expect(statRes.buff).toBe(0);
    expect(statRes.debuff).toBe(0);
    expect(statRes.netValue).toBe(0);

    const nextArena = applyStatDeltaMapWithAbilities({
      arena: createEmptyArenaState(),
      targetSide: 'attacker',
      changes: { strength: Infinity, dexterity: NaN, special: 2 },
      isSelfInflicted: true,
      logs: [],
    });
    expect(nextArena.attackerModifiers).toEqual({ special: 2 });

    const batch = createPendingReactionBatch({
      attackerRefId: 'player-1:mon-1',
      attackerName: 'Pikachu',
      moveId: 'azione',
      moveName: 'Azione',
      accuracySuccesses: Infinity,
      targets: [{ defenderRefId: 'wild:wild-1', defenderName: 'Eiscue' }],
    });
    expect(batch.prompts[0].accuracySuccesses).toBe(0);

    const prompt = createPendingReactionPrompt({
      attackerRefId: 'player-1:mon-1',
      attackerName: 'Pikachu',
      defenderRefId: 'wild:wild-1',
      defenderName: 'Eiscue',
      moveId: 'azione',
      moveName: 'Azione',
      accuracySuccesses: NaN,
    });
    expect(prompt.accuracySuccesses).toBe(0);
  });

  it('sanitizes modifiersByRefId and modifierChannelsByRefId while rejecting forbidden keys', () => {
    const rawMods = JSON.parse(
      '{"__proto__":{"strength":6},"constructor":{"defense":2},"   ":{"special":1},"p1:a":{"strength":99,"defense":-99,"badStat":4},"p1:empty":{"special":null}}',
    ) as unknown;
    const mods = sanitizeModifiersByRefId(rawMods);
    expect(mods).toEqual({
      'p1:a': { strength: 6, defense: -6 },
    });
    expect(Object.prototype.hasOwnProperty.call(mods, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(mods, 'constructor')).toBe(false);

    const rawChannels = JSON.parse(
      '{"__proto__":{"strength":{"buff":3,"debuff":0}},"prototype":{"defense":{"buff":2,"debuff":0}},"p1:a":{"strength":{"buff":10,"debuff":-5},"dexterity":{"buff":2.8,"debuff":1.2},"badStat":{"buff":2,"debuff":0}},"p1:bad":"not-an-object"}',
    ) as unknown;
    const channels = sanitizeModifierChannelsByRefId(rawChannels);
    expect(channels).toEqual({
      'p1:a': {
        strength: { buff: 3, debuff: 0 },
        dexterity: { buff: 2, debuff: 1 },
      },
    });
    expect(Object.prototype.hasOwnProperty.call(channels, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(channels, 'prototype')).toBe(false);

    expect(sanitizeModifiersByRefId(null)).toEqual({});
    expect(sanitizeModifierChannelsByRefId('invalid')).toEqual({});
  });
});
