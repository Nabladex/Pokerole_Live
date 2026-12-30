import { describe, expect, it } from 'vitest';
import { canOverwriteWeather } from '../../engine/weather';
import type {
  ActiveTransformation,
  ArenaState,
  BattlefieldState,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
  WeatherId,
} from '../../types';
import {
  isAllowedPlayerBattlefieldPatchInRoomDoc as policyIsAllowedBattlefieldPatch,
  isAllowedPlayerSideSwitchIds as policyIsAllowedSideSwitchIds,
} from './arenaIntentPolicy';
import {
  CLEAR_ALL_SCREENS_MOVE_IDS,
  CLEAR_DEFENDER_SCREENS_MOVE_IDS,
  PLAYER_COMBAT_MASTER_ONLY_ERROR,
  PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
  areEntryAbilityPromptsAllowedForPlayerInRoomDoc,
  isActiveArenaCombatantRefInRoomDoc,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
  isAllowedPlayerSideSwitchIds,
  isBallFetchAllowedForPlayerInRoomDoc,
  isBattleActiveInRoomDoc,
  isMoveStatChangeAllowedForPlayerInRoomDoc,
  isPendingReactionPromptAllowedForPlayerInRoomDoc,
  isPlayerActiveBattleParticipantInRoomDoc,
  isPokemonOwnedByPlayerInRoomDoc,
  isPokemonRefAllowedForPlayerInRoomDoc,
  restrictToBattleSafePokemonFields,
  sanitizePlayerCombatBattlefield,
  sanitizePlayerCombatHitPayload,
  sanitizePlayerCombatPokemon,
  sanitizePlayerCombatantSwitchPayload,
  sanitizePlayerLiveBattlePatch,
  sanitizePlayerMultiKoReplacementsPayload,
  sanitizePlayerMultiTargetCombatHitPayload,
  validatePlayerLiveBattlePatchIntent,
  type PlayerCombatValidationContext,
} from './combatValidation';
import {
  applyCombatHitResolutionInRoomDoc,
  resolveCombatHitResolutionState,
} from './combat';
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
    knownMoveIds: ['tuonoshock'],
    statuses: [],
  };
}

function makePlayer(
  playerId: string,
  authUid: string,
  trainerName: string,
  team: PokemonInstance[],
  role: 'master' | 'player' = 'player',
): RoomPlayerEntry {
  return {
    playerId,
    authUid,
    trainerName,
    trainerRank: role === 'master' ? 'master' : 'rookie',
    role,
    team,
    money: 500,
    joinedAt: 1000,
    updatedAt: 1000,
    lastPatchId: `init-${playerId}`,
  };
}

function makeActiveRoom(overrides?: {
  battleStatus?: ArenaState['battleStatus'];
  weather?: WeatherId;
}): RoomDocument {
  const p1MonA = makePokemon('p1-mon-a', 'Pikachu', 'pikachu');
  const p1MonB = makePokemon('p1-mon-b', 'Bulbasaur', 'bulbasaur');
  const p2MonA = makePokemon('p2-mon-a', 'Staryu', 'staryu');
  const p2MonB = makePokemon('p2-mon-b', 'Psyduck', 'psyduck');
  const specMonA = makePokemon('spec-mon-a', 'Eevee', 'eevee');
  const specMonB = makePokemon('spec-mon-b', 'Jigglypuff', 'jigglypuff');

  const p2Transform: ActiveTransformation = {
    kind: 'mega',
    roundsRemaining: 3,
  };

  const battlefield: BattlefieldState = {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    allySideIds: ['player-1:p1-mon-a'],
    foeSideIds: ['player-2:p2-mon-a'],
    defenderCover: 'half',
    attackerCover: 'none',
    battleFormat: '1v1',
    envChallenge: 'none',
    allowFreeTransformations: false,
    dynamaxSpotActive: false,
    hideMoveEffectiveness: false,
    freePokeballs: false,
    lockManualPokedexAdd: false,
    transformsByRefId: {
      'player-2:p2-mon-a': p2Transform,
    },
    mustRechargeByRefId: {
      'player-2:p2-mon-a': false,
    },
  };

  const arena: ArenaState = {
    battleStatus: overrides?.battleStatus ?? 'active',
    round: 1,
    attackerId: 'player-1:p1-mon-a',
    defenderId: 'player-2:p2-mon-a',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    combatLog: [],
    battlefield,
  };

  return {
    roomCode: 'CV-TEST-1',
    hostId: 'master-host',
    masterUid: 'uid-master',
    defenseMode: 'videogame',
    weather: overrides?.weather ?? 'none',
    players: {
      'master-host': makePlayer(
        'master-host',
        'uid-master',
        'Master',
        [],
        'master',
      ),
      'player-1': makePlayer('player-1', 'uid-player-1', 'Ash', [
        p1MonA,
        p1MonB,
      ]),
      'player-2': makePlayer('player-2', 'uid-player-2', 'Misty', [
        p2MonA,
        p2MonB,
      ]),
      spectator: makePlayer('spectator', 'uid-spectator', 'Brock', [
        specMonA,
        specMonB,
      ]),
    },
    wildRoster: [],
    npcRoster: [],
    arena,
    liveBattle: createEmptyLiveBattle(),
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function makeCtx(
  roomDoc: RoomDocument | null,
  playerId: string,
  role: 'master' | 'player' = 'player',
): PlayerCombatValidationContext {
  return { roomDoc, playerId, role };
}

function makeReactionPrompt(
  overrides: Partial<PendingReactionPrompt> = {},
): PendingReactionPrompt {
  return {
    id: 'rx-1',
    attackerRefId: 'player-1:p1-mon-a',
    attackerName: 'Pikachu',
    defenderRefId: 'player-2:p2-mon-a',
    defenderName: 'Staryu',
    moveId: 'tuonoshock',
    moveName: 'Tuonoshock',
    accuracySuccesses: 2,
    status: 'pending',
    createdAt: 1000,
    ...overrides,
  };
}

function makeEntryAbilityPrompt(
  overrides: Partial<PendingEntryAbilityPrompt> = {},
): PendingEntryAbilityPrompt {
  return {
    id: 'ea-1',
    combatantRefId: 'player-1:p1-mon-b',
    pokemonId: 'p1-mon-b',
    pokemonName: 'Bulbasaur',
    side: 'attacker',
    abilityId: 'prepotenza',
    abilityNameIt: 'Prepotenza',
    effectKind: 'intimidate',
    summaryIt: 'Riduce Forza avversaria',
    targetRefId: 'player-2:p2-mon-a',
    ...overrides,
  };
}

describe('combatValidation.ts direct unit tests', () => {
  describe('isBattleActiveInRoomDoc', () => {
    it('returns true only when arena.battleStatus is active', () => {
      expect(isBattleActiveInRoomDoc(makeActiveRoom())).toBe(true);
      expect(
        isBattleActiveInRoomDoc(makeActiveRoom({ battleStatus: 'idle' })),
      ).toBe(false);
      expect(isBattleActiveInRoomDoc(null)).toBe(false);
      expect(isBattleActiveInRoomDoc(undefined)).toBe(false);
    });
  });

  describe('isPokemonOwnedByPlayerInRoomDoc', () => {
    it('matches prefixed playerId:instanceId and bare instanceId on own team, and rejects bare instanceId when requirePrefix is true', () => {
      const room = makeActiveRoom();
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'player-1:p1-mon-a'),
      ).toBe(true);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'p1-mon-b'),
      ).toBe(true);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'p1-mon-b', {
          requirePrefix: true,
        }),
      ).toBe(false);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'player-1:p1-mon-b', {
          requirePrefix: true,
        }),
      ).toBe(true);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'player-2:p2-mon-a'),
      ).toBe(false);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'p2-mon-a'),
      ).toBe(false);
      expect(
        isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', 'player-1:'),
      ).toBe(false);
      expect(isPokemonOwnedByPlayerInRoomDoc(room, null, 'p1-mon-a')).toBe(
        false,
      );
      expect(isPokemonOwnedByPlayerInRoomDoc(room, 'player-1', null)).toBe(
        false,
      );
    });
  });

  describe('isPlayerActiveBattleParticipantInRoomDoc', () => {
    it('returns true for active combatants and false for spectators or idle battles', () => {
      const room = makeActiveRoom();
      expect(isPlayerActiveBattleParticipantInRoomDoc(room, 'player-1')).toBe(
        true,
      );
      expect(isPlayerActiveBattleParticipantInRoomDoc(room, 'player-2')).toBe(
        true,
      );
      expect(isPlayerActiveBattleParticipantInRoomDoc(room, 'spectator')).toBe(
        false,
      );
      expect(isPlayerActiveBattleParticipantInRoomDoc(room, null)).toBe(false);

      const idleRoom = makeActiveRoom({ battleStatus: 'idle' });
      expect(
        isPlayerActiveBattleParticipantInRoomDoc(idleRoom, 'player-1'),
      ).toBe(false);
    });
  });

  describe('isActiveArenaCombatantRefInRoomDoc', () => {
    it('recognizes attacker, defender, side arrays, extra arrays, turnTracker, and pendingReactions', () => {
      const room = makeActiveRoom();
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'player-1:p1-mon-a'),
      ).toBe(true);
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'player-2:p2-mon-a'),
      ).toBe(true);
      // Benched Pokemon are NOT active combatants
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'player-1:p1-mon-b'),
      ).toBe(false);
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'spectator:spec-mon-a'),
      ).toBe(false);
      expect(isActiveArenaCombatantRefInRoomDoc(room, null)).toBe(false);
      expect(isActiveArenaCombatantRefInRoomDoc(null, 'player-1:p1-mon-a')).toBe(
        false,
      );

      // Extra battlefield / turnTracker / pendingReaction refs
      room.arena.battlefield!.selectedTargetIds = ['player-2:p2-mon-b'];
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'player-2:p2-mon-b'),
      ).toBe(true);

      room.arena.pendingReaction = makeReactionPrompt({
        defenderRefId: 'spectator:spec-mon-a',
      });
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'spectator:spec-mon-a'),
      ).toBe(true);

      room.arena.turnTracker = {
        active: true,
        freeplayPaused: false,
        round: 1,
        activeTurnRefId: 'spectator:spec-mon-b',
        entries: [
          {
            refId: 'spectator:spec-mon-b',
            displayName: 'Jigglypuff',
            side: 'foes',
            baseInitiative: 3,
            initiativeDie: 2,
            initiativeTotal: 5,
            actionsUsed: 0,
            turnCompleted: false,
          },
        ],
      };
      expect(
        isActiveArenaCombatantRefInRoomDoc(room, 'spectator:spec-mon-b'),
      ).toBe(true);
    });
  });

  describe('isPokemonRefAllowedForPlayerInRoomDoc', () => {
    it('allows master, own bench/active pokemon, and active opponents, but rejects opponent bench', () => {
      const room = makeActiveRoom();
      const p1Ctx = makeCtx(room, 'player-1');
      expect(
        isPokemonRefAllowedForPlayerInRoomDoc(p1Ctx, 'player-1:p1-mon-b'),
      ).toBe(true);
      expect(
        isPokemonRefAllowedForPlayerInRoomDoc(p1Ctx, 'player-2:p2-mon-a'),
      ).toBe(true);
      expect(
        isPokemonRefAllowedForPlayerInRoomDoc(p1Ctx, 'player-2:p2-mon-b'),
      ).toBe(false);
      expect(
        isPokemonRefAllowedForPlayerInRoomDoc(
          makeCtx(room, 'master-host', 'master'),
          'player-2:p2-mon-b',
        ),
      ).toBe(true);
    });
  });

  describe('isPendingReactionPromptAllowedForPlayerInRoomDoc', () => {
    it('allows master and active participants involved in the prompt, rejecting spectators and idle battles', () => {
      const room = makeActiveRoom();
      const prompt = makeReactionPrompt();

      expect(
        isPendingReactionPromptAllowedForPlayerInRoomDoc(
          makeCtx(room, 'master-host', 'master'),
          null,
        ),
      ).toBe(true);
      expect(
        isPendingReactionPromptAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          prompt,
        ),
      ).toBe(true);
      expect(
        isPendingReactionPromptAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-2'),
          prompt,
        ),
      ).toBe(true);
      expect(
        isPendingReactionPromptAllowedForPlayerInRoomDoc(
          makeCtx(room, 'spectator'),
          prompt,
        ),
      ).toBe(false);
      expect(
        isPendingReactionPromptAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          makeReactionPrompt({ defenderRefId: 'player-2:p2-mon-b' }),
        ),
      ).toBe(false);
      expect(
        isPendingReactionPromptAllowedForPlayerInRoomDoc(
          makeCtx(makeActiveRoom({ battleStatus: 'idle' }), 'player-1'),
          prompt,
        ),
      ).toBe(false);
    });
  });

  describe('isMoveStatChangeAllowedForPlayerInRoomDoc', () => {
    it('allows master and active attacker/defender owners, rejecting spectators and idle battles', () => {
      const room = makeActiveRoom();
      expect(
        isMoveStatChangeAllowedForPlayerInRoomDoc(
          makeCtx(room, 'master-host', 'master'),
          'attacker',
        ),
      ).toBe(true);
      expect(
        isMoveStatChangeAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          'attacker',
        ),
      ).toBe(true);
      expect(
        isMoveStatChangeAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          'defender',
        ),
      ).toBe(true);
      expect(
        isMoveStatChangeAllowedForPlayerInRoomDoc(
          makeCtx(room, 'spectator'),
          'attacker',
        ),
      ).toBe(false);
      expect(
        isMoveStatChangeAllowedForPlayerInRoomDoc(
          makeCtx(makeActiveRoom({ battleStatus: 'idle' }), 'player-1'),
          'attacker',
        ),
      ).toBe(false);
    });
  });

  describe('isBallFetchAllowedForPlayerInRoomDoc', () => {
    it('allows master or owner of an active combatant only', () => {
      const room = makeActiveRoom();
      expect(
        isBallFetchAllowedForPlayerInRoomDoc(
          makeCtx(room, 'master-host', 'master'),
          'player-2:p2-mon-b',
        ),
      ).toBe(true);
      expect(
        isBallFetchAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          'player-1:p1-mon-a',
        ),
      ).toBe(true);
      // Owned but on bench
      expect(
        isBallFetchAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          'player-1:p1-mon-b',
        ),
      ).toBe(false);
      // Active but owned by another player
      expect(
        isBallFetchAllowedForPlayerInRoomDoc(
          makeCtx(room, 'player-1'),
          'player-2:p2-mon-a',
        ),
      ).toBe(false);
      expect(
        isBallFetchAllowedForPlayerInRoomDoc(
          makeCtx(makeActiveRoom({ battleStatus: 'idle' }), 'player-1'),
          'player-1:p1-mon-a',
        ),
      ).toBe(false);
    });
  });

  describe('validatePlayerLiveBattlePatchIntent', () => {
    it('accepts allowed keys for active participants and rejects spectators, idle battles, forbidden keys, and master-only keys', () => {
      const room = makeActiveRoom();
      const ok = validatePlayerLiveBattlePatchIntent(room, 'player-1', {
        selectedMoveId: 'tuonoshock',
        extraDice: 1,
        lastActorName: 'Ash',
      });
      expect(ok.ok).toBe(true);

      // Idle battle
      expect(
        validatePlayerLiveBattlePatchIntent(
          makeActiveRoom({ battleStatus: 'idle' }),
          'player-1',
          { selectedMoveId: 'tuonoshock' },
        ).ok,
      ).toBe(false);

      // Spectator
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'spectator', {
          selectedMoveId: 'tuonoshock',
        }).ok,
      ).toBe(false);

      // Non-plain object
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'player-1', ['invalid']).ok,
      ).toBe(false);

      // Dotted key / prototype pollution key
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'player-1', {
          'nested.key': 1,
        }).ok,
      ).toBe(false);
      const protoPatch = JSON.parse('{"__proto__": {}}') as Record<
        string,
        unknown
      >;
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'player-1', protoPatch).ok,
      ).toBe(false);

      // Disallowed liveBattle field (e.g. hitResolved is not in PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS)
      expect(
        validatePlayerLiveBattlePatchIntent(room, 'player-1', {
          hitResolved: true,
        }).ok,
      ).toBe(false);
    });
  });

  describe('restrictToBattleSafePokemonFields', () => {
    it('keeps only battle-safe fields and clamps vitals while preserving non-combat fields', () => {
      const prev = makePokemon('p2-mon-a', 'Staryu', 'staryu');
      const candidate: PokemonInstance = {
        ...prev,
        nickname: 'Hacked',
        speciesId: 'mewtwo',
        currentHp: 3,
        flinched: true,
        tauntedRounds: 2,
      };
      const restricted = restrictToBattleSafePokemonFields(prev, candidate);
      expect(restricted.nickname).toBe('Staryu');
      expect(restricted.speciesId).toBe('staryu');
      expect(restricted.currentHp).toBe(3);
      expect(restricted.flinched).toBe(true);
      expect(restricted.tauntedRounds).toBe(2);
    });
  });

  describe('sanitizePlayerLiveBattlePatch', () => {
    it('allows combat-hit liveBattle keys, strips undefined, and rejects non-objects or disallowed keys', () => {
      const ok = sanitizePlayerLiveBattlePatch({
        damageApplied: true,
        hitResolved: true,
        lastActorName: 'Ash',
        effectsApplied: undefined,
      });
      expect(ok).toEqual({
        ok: true,
        liveBattlePatch: {
          damageApplied: true,
          hitResolved: true,
          lastActorName: 'Ash',
        },
      });

      expect(sanitizePlayerLiveBattlePatch(null)).toEqual({ ok: false });
      expect(sanitizePlayerLiveBattlePatch([])).toEqual({ ok: false });
      expect(
        sanitizePlayerLiveBattlePatch({ selectedMoveId: 'tuonoshock' }),
      ).toEqual({ ok: false });
    });
  });

  describe('sanitizePlayerCombatPokemon', () => {
    it('handles master normalization, owned clamping, active opponent field restriction, and rejects bench opponents', () => {
      const room = makeActiveRoom();
      const p1Mon = room.players['player-1'].team[0];
      const p2Active = room.players['player-2'].team[0];
      const p2Bench = room.players['player-2'].team[1];

      const masterRes = sanitizePlayerCombatPokemon(
        makeCtx(room, 'master-host', 'master'),
        p2Bench,
        'player-2:p2-mon-b',
      );
      expect(masterRes.ok).toBe(true);
      if (masterRes.ok) {
        expect(masterRes.owned).toBe(true);
      }

      const ownRes = sanitizePlayerCombatPokemon(
        makeCtx(room, 'player-1'),
        { ...p1Mon, currentHp: 4 },
        'player-1:p1-mon-a',
      );
      expect(ownRes.ok).toBe(true);
      if (ownRes.ok) {
        expect(ownRes.owned).toBe(true);
        expect(ownRes.pokemon.currentHp).toBe(4);
      }

      const oppActiveRes = sanitizePlayerCombatPokemon(
        makeCtx(room, 'player-1'),
        { ...p2Active, nickname: 'Tampered', currentHp: 2 },
        'player-2:p2-mon-a',
      );
      expect(oppActiveRes.ok).toBe(true);
      if (oppActiveRes.ok) {
        expect(oppActiveRes.owned).toBe(false);
        expect(oppActiveRes.pokemon.nickname).toBe('Staryu');
        expect(oppActiveRes.pokemon.currentHp).toBe(2);
      }

      const oppBenchRes = sanitizePlayerCombatPokemon(
        makeCtx(room, 'player-1'),
        p2Bench,
        'player-2:p2-mon-b',
      );
      expect(oppBenchRes.ok).toBe(false);
    });
  });

  describe('consolidated switch-battlefield policy helpers', () => {
    it('re-exports the exact same implementations from arenaIntentPolicy.ts', () => {
      expect(policyIsAllowedSideSwitchIds).toBe(isAllowedPlayerSideSwitchIds);
      expect(policyIsAllowedBattlefieldPatch).toBe(
        isAllowedPlayerBattlefieldPatchInRoomDoc,
      );
    });

    it('isAllowedPlayerSideSwitchIds validates same-length own-pokemon replacements only', () => {
      const room = makeActiveRoom();
      expect(
        isAllowedPlayerSideSwitchIds(
          room,
          'player-1',
          ['player-1:p1-mon-a'],
          ['player-1:p1-mon-b'],
        ),
      ).toBe(true);
      // Wrong length
      expect(
        isAllowedPlayerSideSwitchIds(
          room,
          'player-1',
          ['player-1:p1-mon-a'],
          ['player-1:p1-mon-a', 'player-1:p1-mon-b'],
        ),
      ).toBe(false);
      // Replacing opponent slot
      expect(
        isAllowedPlayerSideSwitchIds(
          room,
          'player-1',
          ['player-2:p2-mon-a'],
          ['player-1:p1-mon-b'],
        ),
      ).toBe(false);
      // Non-string entry
      expect(
        isAllowedPlayerSideSwitchIds(
          room,
          'player-1',
          ['player-1:p1-mon-a'],
          [123],
        ),
      ).toBe(false);
    });

    it('isAllowedPlayerBattlefieldPatchInRoomDoc validates self switches, own attackerTransform, and rejects forbidden keys', () => {
      const room = makeActiveRoom();
      const p1Ctx = makeCtx(room, 'player-1');

      expect(
        isAllowedPlayerBattlefieldPatchInRoomDoc(
          makeCtx(room, 'master-host', 'master'),
          { terrain: 'electric' },
        ),
      ).toBe(true);
      expect(isAllowedPlayerBattlefieldPatchInRoomDoc(p1Ctx, {})).toBe(false);
      expect(
        isAllowedPlayerBattlefieldPatchInRoomDoc(p1Ctx, {
          allySideIds: ['player-1:p1-mon-b'],
        }),
      ).toBe(true);
      expect(
        isAllowedPlayerBattlefieldPatchInRoomDoc(p1Ctx, {
          attackerTransform: { kind: 'mega', roundsRemaining: 3 },
          transformsByRefId: {
            'player-2:p2-mon-a': { kind: 'mega', roundsRemaining: 3 },
            'player-1:p1-mon-a': { kind: 'mega', roundsRemaining: 3 },
          },
        }),
      ).toBe(true);
      const protoPatch = JSON.parse(
        '{"__proto__": {}, "allySideIds": ["player-1:p1-mon-b"]}',
      ) as Partial<BattlefieldState>;
      expect(isAllowedPlayerBattlefieldPatchInRoomDoc(p1Ctx, protoPatch)).toBe(
        false,
      );
    });
  });

  describe('sanitizePlayerCombatBattlefield', () => {
    it('allows combat-hit battlefield keys, skips unchanged keys, and rejects master-only keys', () => {
      const room = makeActiveRoom();
      const p1Ctx = makeCtx(room, 'player-1');
      const ok = sanitizePlayerCombatBattlefield(p1Ctx, {
        ...room.arena.battlefield!,
        terrain: 'electric',
        terrainRoundsLeft: 4,
      });
      expect(ok.ok).toBe(true);
      if (ok.ok) {
        expect(ok.battlefield).toEqual({
          terrain: 'electric',
          terrainRoundsLeft: 4,
        });
      }

      expect(
        sanitizePlayerCombatBattlefield(p1Ctx, {
          allowFreeTransformations: true,
        }).ok,
      ).toBe(false);
    });
  });

  describe('sanitizePlayerCombatHitPayload (including postMoveEffects.nextWeather fix)', () => {
    it('accepts valid hit payloads with valid weather or valid postMoveEffects.nextWeather and strips masterOverride', () => {
      const room = makeActiveRoom({ weather: 'none' });
      const p1Ctx = makeCtx(room, 'player-1');

      const withDirectWeather = sanitizePlayerCombatHitPayload(p1Ctx, {
        weather: 'rain',
        masterOverride: true,
      });
      expect(withDirectWeather.ok).toBe(true);
      if (withDirectWeather.ok) {
        expect(withDirectWeather.payload.weather).toBe('rain');
        expect(withDirectWeather.payload.masterOverride).toBeUndefined();
      }

      const withFallbackWeather = sanitizePlayerCombatHitPayload(p1Ctx, {
        postMoveEffects: {
          nextWeather: 'sunny',
          weatherRounds: 4,
        },
      });
      expect(withFallbackWeather.ok).toBe(true);
      if (withFallbackWeather.ok) {
        expect(withFallbackWeather.payload.postMoveEffects?.nextWeather).toBe(
          'sunny',
        );
      }

      const withNullFallbackWeather = sanitizePlayerCombatHitPayload(p1Ctx, {
        postMoveEffects: {
          nextWeather: null,
        },
      });
      expect(withNullFallbackWeather.ok).toBe(true);
    });

    it('accepts clearAllScreens for canonical scatenatoro and legacy aliases while rejecting non-screen-clearing moves', () => {
      for (const moveId of ['scatenatoro', 'ira-funesta', 'raging-bull']) {
        expect(CLEAR_ALL_SCREENS_MOVE_IDS.has(moveId)).toBe(true);
        const room = makeActiveRoom();
        room.liveBattle.selectedMoveId = moveId;
        const res = sanitizePlayerCombatHitPayload(makeCtx(room, 'player-1'), {
          postMoveEffects: { clearAllScreens: true },
        });
        expect(res.ok, `expected clearAllScreens to be accepted for ${moveId}`).toBe(
          true,
        );
        if (res.ok) {
          expect(res.payload.postMoveEffects?.clearAllScreens).toBe(true);
        }
      }

      const rejectedRoom = makeActiveRoom();
      rejectedRoom.liveBattle.selectedMoveId = 'tuonoshock';
      const rejected = sanitizePlayerCombatHitPayload(
        makeCtx(rejectedRoom, 'player-1'),
        {
          postMoveEffects: { clearAllScreens: true },
        },
      );
      expect(rejected).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });
    });

    it('rejects invalid or disallowed postMoveEffects.nextWeather even when payload.weather is omitted', () => {
      const roomNone = makeActiveRoom({ weather: 'none' });
      const p1None = makeCtx(roomNone, 'player-1');

      const invalidFallback = sanitizePlayerCombatHitPayload(p1None, {
        postMoveEffects: {
          nextWeather: 'invalid-weather' as WeatherId,
        },
      });
      expect(invalidFallback).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });

      const roomStrongWinds = makeActiveRoom({ weather: 'strong-winds' });
      const p1StrongWinds = makeCtx(roomStrongWinds, 'player-1');

      const disallowedFallback = sanitizePlayerCombatHitPayload(p1StrongWinds, {
        postMoveEffects: {
          nextWeather: 'rain',
        },
      });
      expect(disallowedFallback).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });

      // Also rejects when payload.weather is valid but postMoveEffects.nextWeather is invalid
      const mixedWeather = sanitizePlayerCombatHitPayload(p1None, {
        weather: 'rain',
        postMoveEffects: {
          nextWeather: 'bogus' as WeatherId,
        },
      });
      expect(mixedWeather).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });
    });

    it('rejects spectators, idle battles, and invalid payload.weather', () => {
      const room = makeActiveRoom();
      expect(
        sanitizePlayerCombatHitPayload(makeCtx(room, 'spectator'), {}),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });
      expect(
        sanitizePlayerCombatHitPayload(
          makeCtx(makeActiveRoom({ battleStatus: 'idle' }), 'player-1'),
          {},
        ),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });
      expect(
        sanitizePlayerCombatHitPayload(makeCtx(room, 'player-1'), {
          weather: 'not-a-weather' as WeatherId,
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });
    });

    it('rejects consumeDefenderWeaknessPolicy and forged itemsMap + popDefenderAirBalloon on non-owned defender holding avanzi', () => {
      const room = makeActiveRoom();
      const victimMon: PokemonInstance = {
        ...room.players['player-2'].team[0],
        heldItem: 'avanzi',
      };
      room.players['player-2'].team[0] = victimMon;
      const p1Ctx = makeCtx(room, 'player-1');

      const resA = sanitizePlayerCombatHitPayload(p1Ctx, {
        defenderPokemon: victimMon,
        damageResult: { consumeDefenderWeaknessPolicy: true },
      });
      expect(resA).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });

      const resB = sanitizePlayerCombatHitPayload(p1Ctx, {
        defenderPokemon: victimMon,
        damageResult: { popDefenderAirBalloon: true },
        itemsMap: {
          avanzi: {
            id: 'avanzi',
            nameIt: 'Avanzi',
            category: 'held',
            price: 1000,
            effectIt: 'Forged Air Balloon',
            heldEffect: { airBalloon: true },
          },
        },
      });
      expect(resB).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });

      // Spoofing defenderPokemon.heldItem on a non-owned defender must still be rejected
      const resSpoofed = sanitizePlayerCombatHitPayload(p1Ctx, {
        defenderPokemon: { ...victimMon, heldItem: 'vulneropolizza' },
        damageResult: { consumeDefenderWeaknessPolicy: true },
      });
      expect(resSpoofed).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });

      // Even if defenderPokemon is omitted, roomDoc authoritative defender holds avanzi -> rejected
      const resOmitted = sanitizePlayerCombatHitPayload(p1Ctx, {
        damageResult: { consumeDefenderWeaknessPolicy: true },
      });
      expect(resOmitted).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });
    });

    it('strips client-supplied itemsMap and allows legitimate vulneropolizza and palloncino triggers', () => {
      const roomWp = makeActiveRoom();
      const wpMon: PokemonInstance = {
        ...roomWp.players['player-2'].team[0],
        heldItem: 'vulneropolizza',
      };
      roomWp.players['player-2'].team[0] = wpMon;

      const resWp = sanitizePlayerCombatHitPayload(makeCtx(roomWp, 'player-1'), {
        defenderPokemon: wpMon,
        damageResult: {
          consumeDefenderWeaknessPolicy: true,
          popDefenderAirBalloon: false,
        },
        itemsMap: {
          vulneropolizza: {
            id: 'vulneropolizza',
            nameIt: 'Vulneropolizza',
            category: 'held',
            price: 1000,
            effectIt: '+1 Forza e +1 Speciale se colpito da mossa superefficace.',
            heldEffect: { weaknessPolicy: true },
          },
        },
      });
      expect(resWp.ok).toBe(true);
      if (resWp.ok) {
        expect(resWp.payload.damageResult?.consumeDefenderWeaknessPolicy).toBe(
          true,
        );
        expect(resWp.payload.damageResult?.popDefenderAirBalloon).toBeUndefined();
        expect(resWp.payload.itemsMap).toBeUndefined();
      }

      const roomBalloon = makeActiveRoom();
      const balloonMon: PokemonInstance = {
        ...roomBalloon.players['player-2'].team[0],
        heldItem: 'palloncino',
      };
      roomBalloon.players['player-2'].team[0] = balloonMon;

      const resBalloon = sanitizePlayerCombatHitPayload(
        makeCtx(roomBalloon, 'player-1'),
        {
          defenderPokemon: balloonMon,
          damageResult: { popDefenderAirBalloon: true },
          itemsMap: {
            palloncino: {
              id: 'palloncino',
              nameIt: 'Palloncino',
              category: 'held',
              price: 1000,
              effectIt: 'Immunità a Terra finché non subisce danni.',
              heldEffect: { airBalloon: true },
            },
          },
        },
      );
      expect(resBalloon.ok).toBe(true);
      if (resBalloon.ok) {
        expect(resBalloon.payload.damageResult?.popDefenderAirBalloon).toBe(
          true,
        );
        expect(resBalloon.payload.itemsMap).toBeUndefined();
      }
    });
  });

  describe('canOverwriteWeather unknown weather guard', () => {
    it('rejects unknown weather IDs even when current weather is none or undefined', () => {
      expect(
        canOverwriteWeather('none', 'not-a-weather' as WeatherId).allowed,
      ).toBe(false);
      expect(
        canOverwriteWeather(undefined, 'not-a-weather' as WeatherId).allowed,
      ).toBe(false);
      expect(
        canOverwriteWeather('none', 'toString' as WeatherId).allowed,
      ).toBe(false);
      expect(
        canOverwriteWeather('none', 'not-a-weather' as WeatherId, {
          masterOverride: true,
        }).allowed,
      ).toBe(false);
      expect(canOverwriteWeather('none', 'rain').allowed).toBe(true);
    });
  });

  describe('sanitizePlayerCombatantSwitchPayload', () => {
    it('accepts valid self-owned switch and rejects switching another player slot or invalid battlefieldPatch', () => {
      const room = makeActiveRoom();
      const ok = sanitizePlayerCombatantSwitchPayload(
        makeCtx(room, 'player-1'),
        {
          side: 'attacker',
          outgoingRefId: 'player-1:p1-mon-a',
          nextRefId: 'player-1:p1-mon-b',
          battlefieldPatch: { allySideIds: ['player-1:p1-mon-b'] },
        },
      );
      expect(ok.ok).toBe(true);

      // Trying to switch defender slot owned by player-2
      expect(
        sanitizePlayerCombatantSwitchPayload(makeCtx(room, 'player-1'), {
          side: 'defender',
          nextRefId: 'player-1:p1-mon-b',
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });

      // Spectator
      expect(
        sanitizePlayerCombatantSwitchPayload(makeCtx(room, 'spectator'), {
          side: 'attacker',
          nextRefId: 'spectator:spec-mon-a',
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });
    });
  });

  describe('sanitizePlayerMultiTargetCombatHitPayload', () => {
    it('accepts active participant attacking active target and rejects spectators, bench attackers, and disallowed weather', () => {
      const room = makeActiveRoom();
      const p2Active = room.players['player-2'].team[0];

      const ok = sanitizePlayerMultiTargetCombatHitPayload(
        makeCtx(room, 'player-1'),
        {
          attackerRefId: 'player-1:p1-mon-a',
          targetResolutions: [
            {
              targetRefId: 'player-2:p2-mon-a',
              damageDealt: 2,
              koTriggered: false,
              updatedPokemon: {
                ...p2Active,
                nickname: 'Tampered',
                currentHp: 4,
              },
            },
          ],
          weather: 'rain',
          logEntries: [],
        },
      );
      expect(ok.ok).toBe(true);
      if (ok.ok) {
        expect(ok.payload.targetResolutions[0].updatedPokemon?.nickname).toBe(
          'Staryu',
        );
        expect(ok.payload.targetResolutions[0].updatedPokemon?.currentHp).toBe(
          4,
        );
      }

      // Bench attacker owned by player-1 is rejected
      expect(
        sanitizePlayerMultiTargetCombatHitPayload(makeCtx(room, 'player-1'), {
          attackerRefId: 'player-1:p1-mon-b',
          targetResolutions: [],
          logEntries: [],
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });

      // Spectator rejected
      expect(
        sanitizePlayerMultiTargetCombatHitPayload(makeCtx(room, 'spectator'), {
          attackerRefId: 'spectator:spec-mon-a',
          targetResolutions: [],
          logEntries: [],
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });

      // Disallowed weather overwrite rejected
      const roomStrongWinds = makeActiveRoom({ weather: 'strong-winds' });
      expect(
        sanitizePlayerMultiTargetCombatHitPayload(
          makeCtx(roomStrongWinds, 'player-1'),
          {
            attackerRefId: 'player-1:p1-mon-a',
            targetResolutions: [],
            weather: 'sunny',
            logEntries: [],
          },
        ),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });
    });
  });

  describe('areEntryAbilityPromptsAllowedForPlayerInRoomDoc', () => {
    it('allows prompts owned by player targeting active combatants and rejects foreign owners or bench targets', () => {
      const room = makeActiveRoom();
      const p1Ctx = makeCtx(room, 'player-1');

      expect(
        areEntryAbilityPromptsAllowedForPlayerInRoomDoc(p1Ctx, [
          makeEntryAbilityPrompt(),
        ]),
      ).toBe(true);

      // Foreign combatantRefId
      expect(
        areEntryAbilityPromptsAllowedForPlayerInRoomDoc(p1Ctx, [
          makeEntryAbilityPrompt({ combatantRefId: 'player-2:p2-mon-a' }),
        ]),
      ).toBe(false);

      // Bench opponent targetRefId
      expect(
        areEntryAbilityPromptsAllowedForPlayerInRoomDoc(p1Ctx, [
          makeEntryAbilityPrompt({ targetRefId: 'player-2:p2-mon-b' }),
        ]),
      ).toBe(false);

      // Bench opponent inside targetRefIds
      expect(
        areEntryAbilityPromptsAllowedForPlayerInRoomDoc(p1Ctx, [
          makeEntryAbilityPrompt({
            targetRefId: undefined,
            targetRefIds: ['player-2:p2-mon-a', 'player-2:p2-mon-b'],
          }),
        ]),
      ).toBe(false);
    });
  });

  describe('sanitizePlayerMultiKoReplacementsPayload (spectator & active-combatant fixes)', () => {
    it('accepts valid active participant replacing active fainted combatant with owned bench pokemon and valid entryAbilityPrompts', () => {
      const room = makeActiveRoom();
      const res = sanitizePlayerMultiKoReplacementsPayload(
        makeCtx(room, 'player-1'),
        {
          replacements: [
            {
              side: 'ally',
              replacedRefId: 'player-1:p1-mon-a',
              replacementRefId: 'player-1:p1-mon-b',
              replacementDisplayName: 'Bulbasaur',
              replacementBaseInitiative: 3,
            },
          ],
          entryAbilityPrompts: [makeEntryAbilityPrompt()],
        },
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.payload.replacements).toHaveLength(1);
        expect(res.payload.replacements[0].replacementRefId).toBe(
          'player-1:p1-mon-b',
        );
      }
    });

    it('rejects spectators attempting to submit multi-KO replacements', () => {
      const room = makeActiveRoom();
      const res = sanitizePlayerMultiKoReplacementsPayload(
        makeCtx(room, 'spectator'),
        {
          replacements: [
            {
              side: 'ally',
              replacedRefId: 'spectator:spec-mon-a',
              replacementRefId: 'spectator:spec-mon-b',
              replacementDisplayName: 'Jigglypuff',
              replacementBaseInitiative: 3,
            },
          ],
          entryAbilityPrompts: [
            makeEntryAbilityPrompt({
              combatantRefId: 'spectator:spec-mon-b',
              targetRefId: 'player-2:p2-mon-a',
            }),
          ],
        },
      );
      expect(res).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });
    });

    it('rejects active participant trying to replace a benched (non-active) pokemon', () => {
      const room = makeActiveRoom();
      const res = sanitizePlayerMultiKoReplacementsPayload(
        makeCtx(room, 'player-1'),
        {
          replacements: [
            {
              side: 'ally',
              replacedRefId: 'player-1:p1-mon-b',
              replacementRefId: 'player-1:p1-mon-a',
              replacementDisplayName: 'Pikachu',
              replacementBaseInitiative: 4,
            },
          ],
        },
      );
      expect(res).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });
    });

    it('rejects idle battles, empty replacements, and unauthorized entryAbilityPrompts', () => {
      const room = makeActiveRoom();
      expect(
        sanitizePlayerMultiKoReplacementsPayload(
          makeCtx(makeActiveRoom({ battleStatus: 'idle' }), 'player-1'),
          {
            replacements: [
              {
                side: 'ally',
                replacedRefId: 'player-1:p1-mon-a',
                replacementRefId: 'player-1:p1-mon-b',
                replacementDisplayName: 'Bulbasaur',
                replacementBaseInitiative: 3,
              },
            ],
          },
        ),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR,
      });

      expect(
        sanitizePlayerMultiKoReplacementsPayload(makeCtx(room, 'player-1'), {
          replacements: [],
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });

      expect(
        sanitizePlayerMultiKoReplacementsPayload(makeCtx(room, 'player-1'), {
          replacements: [
            {
              side: 'ally',
              replacedRefId: 'player-1:p1-mon-a',
              replacementRefId: 'player-1:p1-mon-b',
              replacementDisplayName: 'Bulbasaur',
              replacementBaseInitiative: 3,
            },
          ],
          entryAbilityPrompts: [
            makeEntryAbilityPrompt({ targetRefId: 'player-2:p2-mon-b' }),
          ],
        }),
      ).toEqual({
        ok: false,
        errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR,
      });
    });

    it('authorizes clearDefenderScreens, pulizie, glitturbine, ferrorullo, vortighiaccio, and fintoattacco and clears only defender screens on clearDefenderScreens', () => {
      for (const moveId of ['breccia', 'psicozanna', 'brick-break', 'psychic-fangs']) {
        expect(CLEAR_DEFENDER_SCREENS_MOVE_IDS.has(moveId)).toBe(true);
        const room = makeActiveRoom();
        room.liveBattle.selectedMoveId = moveId;
        const res = sanitizePlayerCombatHitPayload(makeCtx(room, 'player-1'), {
          postMoveEffects: { clearDefenderScreens: true },
        });
        expect(res.ok, `${moveId} clearDefenderScreens`).toBe(true);
        if (res.ok) {
          expect(res.payload.postMoveEffects?.clearDefenderScreens).toBe(true);
        }
      }

      const rejectedRoom = makeActiveRoom();
      rejectedRoom.liveBattle.selectedMoveId = 'azione';
      expect(
        sanitizePlayerCombatHitPayload(makeCtx(rejectedRoom, 'player-1'), {
          postMoveEffects: { clearDefenderScreens: true },
        }),
      ).toEqual({ ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR });

      const moveFlagChecks: Array<{
        moveId: string;
        postMoveEffects: Record<string, boolean>;
      }> = [
        {
          moveId: 'glitturbine',
          postMoveEffects: {
            clearAttackerHazards: true,
            clearTerrain: true,
            clearAttackerTrapped: true,
            clearAttackerLeechSeed: true,
          },
        },
        {
          moveId: 'pulizie',
          postMoveEffects: {
            clearAllHazards: true,
            clearAllSubstitutes: true,
          },
        },
        {
          moveId: 'ferrorullo',
          postMoveEffects: { clearTerrain: true },
        },
        {
          moveId: 'vortighiaccio',
          postMoveEffects: {
            clearTerrain: true,
            clearAllHazards: true,
            clearAllScreens: true,
          },
        },
        {
          moveId: 'fintoattacco',
          postMoveEffects: { clearDefenderShield: true },
        },
      ];

      for (const item of moveFlagChecks) {
        const room = makeActiveRoom();
        room.liveBattle.selectedMoveId = item.moveId;
        const res = sanitizePlayerCombatHitPayload(makeCtx(room, 'player-1'), {
          postMoveEffects: item.postMoveEffects,
        });
        expect(res.ok, `${item.moveId} postMoveEffects`).toBe(true);
      }

      const room = makeActiveRoom();
      const baseBattlefield = {
        ...room.arena.battlefield!,
        attackerScreens: ['reflect' as const],
        defenderScreens: ['light-screen' as const],
        screenRoundsLeft: {
          attacker: { reflect: 3 },
          defender: { 'light-screen': 4 },
        },
      };
      const resolved = resolveCombatHitResolutionState({
        arena: { ...room.arena, battlefield: baseBattlefield },
        weather: 'none',
        payload: {
          attackerSide: 'attacker',
          postMoveEffects: { clearDefenderScreens: true },
        },
      });
      expect(resolved.nextArena.battlefield?.attackerScreens).toEqual(['reflect']);
      expect(resolved.nextArena.battlefield?.defenderScreens).toEqual([]);
      expect(resolved.nextArena.battlefield?.screenRoundsLeft?.attacker).toEqual({
        reflect: 3,
      });
      expect(resolved.nextArena.battlefield?.screenRoundsLeft?.defender).toEqual({});

      const roomWithShield = makeActiveRoom();
      roomWithShield.liveBattle.shieldActive = true;
      const feintRoomRes = applyCombatHitResolutionInRoomDoc(
        roomWithShield,
        {
          postMoveEffects: { clearDefenderShield: true },
        },
        'patch-feint-1',
        123456,
      );
      expect(feintRoomRes.firestoreFields['liveBattle.shieldActive']).toBe(false);
    });
  });
});
