import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyTerrainActivationEffects,
  applyTerrainActivationToCombatants,
  calculateAccuracyPool,
  checkEnvChallengeItemUseBlock,
  checkEnvChallengeSwitchBlock,
  checkPsychicTerrainMoveBlock,
  getEnvChallengeLowAccuracyPenalty,
  isPokemonGrounded,
  isPokemonGroundedForEnv,
  resolveArenaSwitchInHazards,
  resolveGrassyTerrainAppliesToSide,
  rollEnvChallengeEndOfRound,
} from './index';
import {
  CLEARABLE_BATTLEFIELD_KEYS,
} from '../services/roomHelpers/arenaIntentPolicy';
import {
  applyEndOfRoundTickInArena,
  resolveCombatHitResolutionState,
} from '../services/roomHelpers/combat';
import {
  applyEntryAbilityPromptInArena,
  applyEntryAbilityPromptInRoomDoc,
} from '../services/roomHelpers/combatAbilities';
import {
  PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS,
} from '../services/roomHelpers/combatValidation';
import { normalizeBattlefieldState } from '../services/roomHelpers/normalize';
import { applyMedicineTreatmentInRoomDoc } from '../services/roomHelpers/progression';
import {
  createClearedBattlefield,
  type RoomDocument,
} from '../services/roomHelpers/shared';
import { applyLocalMedicineTreatment } from '../store/actions/progressionActions';
import { useGameStore } from '../store/useGameStore';
import type {
  ArenaState,
  MoveData,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: overrides.instanceId ?? 'mon-1',
    speciesId: overrides.speciesId ?? 'pikachu',
    nickname: overrides.nickname ?? 'Pikachu',
    rank: 'starter',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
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
      nature: 1,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 6,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    statuses: [],
    knownMoveIds: ['tackle'],
    abilityId: 'statico',
    nature: 'Audace',
    ...overrides,
  };
}

function makeSpecies(
  id: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
    name: id,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 4 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['statico'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttribute: 'strength',
    target: 'single',
    effect: '',
    effectIt: '',
    ...overrides,
  } as unknown as MoveData;
}

const EMPTY_TYPE_CHART = {} as TypeChart;

function makeArena(overrides: Partial<ArenaState> = {}): ArenaState {
  return {
    battleStatus: 'active',
    attackerId: 'atk-1',
    defenderId: 'def-1',
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    battlefield: createClearedBattlefield(),
    combatLog: [],
    ...overrides,
  };
}

function makeRoomDoc(arenaOverrides: Partial<ArenaState> = {}): RoomDocument {
  const atk = makePokemon({
    instanceId: 'atk-1',
    nickname: 'Pikachu',
    currentHp: 3,
    statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
  });
  return {
    roomCode: 'TEST-1234',
    hostPlayerId: 'host-1',
    hostUid: 'uid-host-1',
    weather: 'none',
    defenseMode: 'videogame',
    arena: makeArena({
      attackerId: 'p:p1:atk-1',
      defenderId: 'w:def-1',
      ...arenaOverrides,
    }),
    players: {
      p1: {
        name: 'Ash',
        role: 'player',
        rank: 'starter',
        money: 500,
        inventory: { potion: 2 },
        team: [atk],
        box: [],
        updatedAt: 1000,
      } as unknown as RoomDocument['players'][string],
    },
    wildPool: [
      makePokemon({
        instanceId: 'def-1',
        speciesId: 'pidgey',
        nickname: 'Pidgey',
        currentHp: 4,
        statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
      }),
    ],
    npcRoster: [],
    createdAt: 1000,
    updatedAt: 1000,
  } as unknown as RoomDocument;
}

describe('Unified Arena field-effect & terrain lifecycle', () => {
  describe('Requirement 9: Groundedness unification (Gas Reagente & Iron Ball)', () => {
    const normalSp = makeSpecies('pikachu', ['Normal']);
    const flyingSp = makeSpecies('pidgey', ['Normal', 'Flying']);
    const weezingGas = makePokemon({
      instanceId: 'weezing',
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
    });

    it('suppresses Levitate under opposing Gas Reagente in both isPokemonGrounded and isPokemonGroundedForEnv', () => {
      const levitator = makePokemon({ abilityId: 'levitate' });
      expect(isPokemonGrounded(levitator, normalSp)).toBe(false);
      expect(isPokemonGroundedForEnv(normalSp.types, levitator)).toBe(false);

      const fieldContext = { opponents: [weezingGas] };
      expect(
        isPokemonGrounded(levitator, normalSp, { fieldContext }),
      ).toBe(true);
      expect(
        isPokemonGroundedForEnv(normalSp.types, levitator, undefined, fieldContext),
      ).toBe(true);
    });

    it('grounds Flying and Levitate holders carrying Iron Ball in both helpers', () => {
      const ironBallFlying = makePokemon({ heldItem: 'ferropalla' });
      const ironBallLevitate = makePokemon({
        abilityId: 'levitazione',
        heldItem: 'ferropalla',
      });

      expect(isPokemonGrounded(ironBallFlying, flyingSp)).toBe(true);
      expect(isPokemonGroundedForEnv(flyingSp.types, ironBallFlying)).toBe(true);

      expect(isPokemonGrounded(ironBallLevitate, normalSp)).toBe(true);
      expect(isPokemonGroundedForEnv(normalSp.types, ironBallLevitate)).toBe(true);
    });
  });

  describe('Requirement 10: Environmental hazard escalation and ability immunity context', () => {
    const normalSp = makeSpecies('rattata', ['Normal']);
    const alwaysSix = () => 0.99;

    it('escalates burn2 -> burn3 under Al Fuoco! and stops at burn3', () => {
      const burned2 = makePokemon({
        nickname: 'Rattata',
        statuses: [{ id: 'burn2', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const res = rollEnvChallengeEndOfRound(burned2, normalSp, 'on-fire', alwaysSix);
      expect(res.triggered).toBe(true);
      expect(res.statusToApply).toBe('burn3');
      expect(res.summaryIt).toContain('3° Grado');

      const burned3 = makePokemon({
        nickname: 'Rattata',
        statuses: [{ id: 'burn3', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      expect(
        rollEnvChallengeEndOfRound(burned3, normalSp, 'on-fire', alwaysSix).triggered,
      ).toBe(false);
    });

    it('escalates poison -> badlyPoisoned under Fogna/Discarica and stops at badlyPoisoned', () => {
      const poisoned = makePokemon({
        nickname: 'Rattata',
        statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const res = rollEnvChallengeEndOfRound(poisoned, normalSp, 'sewer', alwaysSix);
      expect(res.triggered).toBe(true);
      expect(res.statusToApply).toBe('badlyPoisoned');
      expect(res.summaryIt).toContain('Veleno Grave');

      const badlyPoisoned = makePokemon({
        nickname: 'Rattata',
        statuses: [
          { id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 },
        ],
      });
      expect(
        rollEnvChallengeEndOfRound(badlyPoisoned, normalSp, 'sewer', alwaysSix).triggered,
      ).toBe(false);
    });

    it('passes weather and fieldContext to checkStatusImmunityByAbility (Fogliamanto & Gas Reagente)', () => {
      const leafGuardMon = makePokemon({ abilityId: 'fogliamanto' });
      // Under sunny weather, Fogliamanto grants immunity
      expect(
        rollEnvChallengeEndOfRound(leafGuardMon, normalSp, 'sewer', alwaysSix, {
          weather: 'sunny',
        }).triggered,
      ).toBe(false);

      // Under opposing Gas Reagente, Fogliamanto is suppressed
      const weezingGas = makePokemon({ abilityId: 'gas-reagente' });
      expect(
        rollEnvChallengeEndOfRound(leafGuardMon, normalSp, 'sewer', alwaysSix, {
          weather: 'sunny',
          fieldContext: { opponents: [weezingGas] },
        }).triggered,
      ).toBe(true);
    });
  });

  describe('Requirement 11: Nebbia / Oscurità Low Accuracy 1 target filtering', () => {
    const attacker = makePokemon({ nickname: 'Pikachu' });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Eevee' });
    const sp = makeSpecies('pikachu', ['Electric']);

    it('applies Low Accuracy 1 only to single, allFoes, and area moves', () => {
      for (const target of ['single', 'allFoes', 'area'] as const) {
        expect(
          getEnvChallengeLowAccuracyPenalty('fog-darkness', { moveTarget: target }),
        ).toBe(1);
        const pool = calculateAccuracyPool({
          attacker,
          attackerSpecies: sp,
          defender,
          move: makeMove({ target }),
          defenseMode: 'videogame',
          actionNumber: 1,
          envChallenge: 'fog-darkness',
        });
        expect(pool.lowAccuracyPenalty).toBe(1);
      }

      for (const target of ['self', 'ally', 'allies', 'battlefield'] as const) {
        expect(
          getEnvChallengeLowAccuracyPenalty('fog-darkness', { moveTarget: target }),
        ).toBe(0);
        const pool = calculateAccuracyPool({
          attacker,
          attackerSpecies: sp,
          defender,
          move: makeMove({ target }),
          defenseMode: 'videogame',
          actionNumber: 1,
          envChallenge: 'fog-darkness',
        });
        expect(pool.lowAccuracyPenalty).toBe(0);
      }
    });
  });

  describe('Requirements 1, 2, 3: Grassy Terrain owner side persistence, normalization & side-scoped healing', () => {
    const sp = makeSpecies('bulbasaur', ['Grass']);

    it('normalizes, validates, and clears grassyTerrainOwnerSide without leaking undefined', () => {
      expect(PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS.has('grassyTerrainOwnerSide')).toBe(true);
      expect(CLEARABLE_BATTLEFIELD_KEYS.has('grassyTerrainOwnerSide')).toBe(true);

      const grassyBf = normalizeBattlefieldState({
        terrain: 'grassy',
        grassyTerrainOwnerSide: 'attacker',
      });
      expect(grassyBf?.grassyTerrainOwnerSide).toBe('attacker');

      const nonGrassyBf = normalizeBattlefieldState({
        terrain: 'electric',
        grassyTerrainOwnerSide: 'attacker',
      });
      expect(nonGrassyBf && 'grassyTerrainOwnerSide' in nonGrassyBf).toBe(false);

      const cleared = createClearedBattlefield(grassyBf);
      expect('grassyTerrainOwnerSide' in cleared).toBe(false);
    });

    it('heals only the owner side at round end and defaults to both sides when legacy state omits owner', () => {
      const atk = makePokemon({ instanceId: 'atk-1', nickname: 'Bulbasaur', currentHp: 3 });
      const def = makePokemon({ instanceId: 'def-1', nickname: 'Charmander', currentHp: 3 });

      const scopedArena = makeArena({
        battlefield: {
          ...createClearedBattlefield(),
          terrain: 'grassy',
          terrainRoundsLeft: 4,
          grassyTerrainOwnerSide: 'attacker',
        },
      });
      const scopedTick = applyEndOfRoundTickInArena({
        arena: scopedArena,
        weather: 'none',
        attacker: atk,
        attackerSpecies: sp,
        defender: def,
        defenderSpecies: sp,
        defenseMode: 'videogame',
      });
      expect(scopedTick.updatedAttacker?.currentHp).toBe(4);
      expect(scopedTick.updatedDefender?.currentHp).toBe(3);

      // Legacy battlefield omitting grassyTerrainOwnerSide heals both sides
      const legacyArena = makeArena({
        battlefield: {
          ...createClearedBattlefield(),
          terrain: 'grassy',
          terrainRoundsLeft: 4,
        },
      });
      const legacyTick = applyEndOfRoundTickInArena({
        arena: legacyArena,
        weather: 'none',
        attacker: atk,
        attackerSpecies: sp,
        defender: def,
        defenderSpecies: sp,
        defenseMode: 'videogame',
      });
      expect(legacyTick.updatedAttacker?.currentHp).toBe(4);
      expect(legacyTick.updatedDefender?.currentHp).toBe(4);
      expect(resolveGrassyTerrainAppliesToSide(legacyArena.battlefield, 'defender')).toBe(true);
    });
  });

  describe('Requirement 4: Terrain activation cures across moves and entry abilities', () => {
    const groundedSp = makeSpecies('pikachu', ['Electric']);
    const flyingSp = makeSpecies('pidgey', ['Normal', 'Flying']);

    it('Campo Nebbioso cures all statuses on both grounded and airborne Pokémon', () => {
      const grounded = makePokemon({
        instanceId: 'g1',
        nickname: 'Pikachu',
        statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const flying = makePokemon({
        instanceId: 'f1',
        nickname: 'Pidgey',
        speciesId: 'pidgey',
        statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });

      const batch = applyTerrainActivationToCombatants('misty', [
        { refId: 'g1', pokemon: grounded, species: groundedSp },
        { refId: 'f1', pokemon: flying, species: flyingSp },
      ]);
      expect(batch.updatedByRefId.g1?.statuses).toEqual([]);
      expect(batch.updatedByRefId.f1?.statuses).toEqual([]);
      expect(batch.summariesIt.length).toBe(2);
    });

    it('Campo Elettrico wakes grounded sleeping Pokémon and leaves airborne sleeping Pokémon asleep', () => {
      const grounded = makePokemon({
        instanceId: 'g1',
        nickname: 'Pikachu',
        statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const flying = makePokemon({
        instanceId: 'f1',
        nickname: 'Pidgey',
        speciesId: 'pidgey',
        statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });

      const resG = applyTerrainActivationEffects('electric', grounded, groundedSp);
      const resF = applyTerrainActivationEffects('electric', flying, flyingSp);
      expect(resG.curedStatuses).toEqual(['sleep']);
      expect(resG.updatedPokemon.statuses).toEqual([]);
      expect(resF.curedStatuses).toEqual([]);
      expect(resF.updatedPokemon.statuses).toHaveLength(1);
    });

    it('wires terrain activation cures and grassyTerrainOwnerSide in applyCombatHitInArena and entry abilities', () => {
      const atk = makePokemon({
        instanceId: 'atk-1',
        nickname: 'Pikachu',
        statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const def = makePokemon({
        instanceId: 'def-1',
        speciesId: 'pidgey',
        nickname: 'Pidgey',
        statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });

      const hitRes = resolveCombatHitResolutionState({
        arena: makeArena(),
        weather: 'none',
        payload: {
          attackerPokemon: atk,
          defenderPokemon: def,
          attackerSide: 'attacker',
          attackerSpecies: groundedSp,
          defenderSpecies: flyingSp,
          nextTerrain: 'electric',
          terrainRoundsLeft: 4,
          logEntries: [
            {
              id: 'log-1',
              round: 1,
              timestamp: '1000',
              kind: 'attack',
              text: 'Pikachu usa Campo Elettrico.',
            },
          ],
        },
      });
      expect(hitRes.nextArena.battlefield?.terrain).toBe('electric');
      expect(hitRes.attackerPokemon?.statuses).toEqual([]);
      expect(hitRes.defenderPokemon?.statuses).toHaveLength(1);

      const prompt: PendingEntryAbilityPrompt = {
        id: 'entry-1',
        combatantRefId: 'p:p1:atk-1',
        pokemonId: 'atk-1',
        pokemonName: 'Pikachu',
        abilityId: 'elettrogenesi',
        abilityNameIt: 'Elettrogenesi',
        effectKind: 'terrain',
        terrain: 'electric',
        terrainRounds: 4,
        side: 'attacker',
        summaryIt: 'Attiva Campo Elettrico',
      };
      const entryArenaRes = applyEntryAbilityPromptInArena({
        arena: makeArena({
          attackerId: 'p:p1:atk-1',
          defenderId: 'w:def-1',
          pendingEntryAbilities: [prompt],
        }),
        weather: 'none',
        promptId: 'entry-1',
        options: {
          actorPokemon: atk,
          opponentPokemon: def,
          speciesMap: { pikachu: groundedSp, pidgey: flyingSp },
        },
      });
      expect(entryArenaRes.nextArena.battlefield?.terrain).toBe('electric');
      expect(entryArenaRes.updatedActorPokemon?.statuses).toEqual([]);
      expect(entryArenaRes.updatedOpponentPokemon?.statuses).toHaveLength(1);

      // Room-doc entry ability also syncs cured combatants and sets grassyTerrainOwnerSide for Erbogenesi
      const grassyPrompt: PendingEntryAbilityPrompt = {
        id: 'entry-grass',
        combatantRefId: 'p:p1:atk-1',
        pokemonId: 'atk-1',
        pokemonName: 'Rillaboom',
        abilityId: 'erbogenesi',
        abilityNameIt: 'Erbogenesi',
        effectKind: 'terrain',
        terrain: 'grassy',
        terrainRounds: 4,
        side: 'attacker',
        summaryIt: 'Attiva Campo Erboso',
      };
      const roomRes = applyEntryAbilityPromptInRoomDoc(
        makeRoomDoc({ pendingEntryAbilities: [grassyPrompt] }),
        'entry-grass',
        { speciesMap: { pikachu: groundedSp, pidgey: flyingSp } },
      );
      expect(roomRes.nextArena.battlefield?.terrain).toBe('grassy');
      expect(roomRes.nextArena.battlefield?.grassyTerrainOwnerSide).toBe('attacker');
    });
  });

  describe('Requirements 5, 6, 7, 8: Psychic Terrain, Minefield, Mud, and Final Destination guards', () => {
    const groundedSp = makeSpecies('pikachu', ['Electric']);
    const flyingSp = makeSpecies('pidgey', ['Normal', 'Flying']);

    it('blocks grounded Reaction/Late-Reaction moves under Psychic Terrain unless airborne or Master override', () => {
      const grounded = makePokemon({ nickname: 'Pikachu' });
      const flying = makePokemon({ nickname: 'Pidgey', speciesId: 'pidgey' });
      const reactionMove = makeMove({ id: 'quick-attack', reaction: 1 });
      const lateReactionMove = makeMove({ id: 'vital-throw', lateReaction: 1 });

      expect(
        checkPsychicTerrainMoveBlock('psychic', grounded, groundedSp, reactionMove).blocked,
      ).toBe(true);
      expect(
        checkPsychicTerrainMoveBlock('psychic', grounded, groundedSp, lateReactionMove).blocked,
      ).toBe(true);
      expect(
        checkPsychicTerrainMoveBlock('psychic', flying, flyingSp, reactionMove).blocked,
      ).toBe(false);
      expect(
        checkPsychicTerrainMoveBlock('psychic', grounded, groundedSp, reactionMove, {
          masterOverride: true,
        }).blocked,
      ).toBe(false);
    });

    it('Campo Minato deals 1 Neutral Damage on switch-in even when sideHazards is empty', () => {
      const grounded = makePokemon({ nickname: 'Pikachu', currentHp: 5 });
      const { triggered, result } = resolveArenaSwitchInHazards({
        pokemon: grounded,
        species: groundedSp,
        sideHazards: [],
        typeChart: EMPTY_TYPE_CHART,
        defenseMode: 'videogame',
        envChallenge: 'minefield',
      });
      expect(triggered).toBe(true);
      expect(result.totalDamage).toBe(1);
      expect(result.updatedPokemon.currentHp).toBe(4);

      const overridden = resolveArenaSwitchInHazards({
        pokemon: grounded,
        species: groundedSp,
        sideHazards: [],
        typeChart: EMPTY_TYPE_CHART,
        defenseMode: 'videogame',
        envChallenge: 'minefield',
        masterOverride: true,
      });
      expect(overridden.result.totalDamage).toBe(0);
    });

    it('Fango warns and blocks grounded switch-out unless airborne or Master override', () => {
      const grounded = makePokemon({ nickname: 'Pikachu' });
      const flying = makePokemon({ nickname: 'Pidgey', speciesId: 'pidgey' });

      const blocked = checkEnvChallengeSwitchBlock('mud', groundedSp.types, {
        pokemon: grounded,
      });
      expect(blocked.blocked).toBe(true);
      expect(blocked.blockedReason).toContain('Fango');

      expect(
        checkEnvChallengeSwitchBlock('mud', flyingSp.types, { pokemon: flying }).blocked,
      ).toBe(false);
      expect(
        checkEnvChallengeSwitchBlock('mud', groundedSp.types, {
          pokemon: grounded,
          masterOverride: true,
        }).blocked,
      ).toBe(false);
    });

    describe('Destinazione Finale medicine item use block (local & Live Room)', () => {
      beforeEach(() => {
        const mon = makePokemon({ instanceId: 'local-1', currentHp: 2 });
        useGameStore.setState({
          team: [mon],
          trainer: {
            ...useGameStore.getState().trainer,
            inventory: { potion: 2 },
          },
          arena: makeArena({
            battleStatus: 'active',
            battlefield: {
              ...createClearedBattlefield(),
              envChallenge: 'final-destination',
            },
          }),
        });
      });

      it('blocks item-based medicine during active Destinazione Finale unless allowMasterOverride is true', () => {
        expect(checkEnvChallengeItemUseBlock('final-destination').blocked).toBe(true);

        const localBlocked = applyLocalMedicineTreatment({
          pokemonId: 'local-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
          consumedItemId: 'potion',
        });
        expect(localBlocked.ok).toBe(false);
        expect(localBlocked.summaryIt).toContain('Destinazione Finale');
        expect(useGameStore.getState().trainer.inventory?.potion).toBe(2);

        // Master override bypasses
        const localOverride = applyLocalMedicineTreatment({
          pokemonId: 'local-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
          consumedItemId: 'potion',
          allowMasterOverride: true,
        });
        expect(localOverride.ok).toBe(true);

        // Non-item medicine check is NOT blocked (reset injured mon to avoid daily/HP cap from prior call)
        useGameStore.setState({
          team: [makePokemon({ instanceId: 'local-1', currentHp: 2 })],
        });
        const localNoItem = applyLocalMedicineTreatment({
          pokemonId: 'local-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
        });
        expect(localNoItem.ok).toBe(true);

        // Out-of-combat (battleStatus !== 'active') is NOT blocked
        useGameStore.setState({
          team: [makePokemon({ instanceId: 'local-1', currentHp: 2 })],
          arena: makeArena({
            battleStatus: 'idle',
            battlefield: {
              ...createClearedBattlefield(),
              envChallenge: 'final-destination',
            },
          }),
        });
        const localIdle = applyLocalMedicineTreatment({
          pokemonId: 'local-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
          consumedItemId: 'potion',
        });
        expect(localIdle.ok).toBe(true);
      });

      it('blocks item-based medicine in Live Room during active Destinazione Finale unless allowMasterOverride is true', () => {
        const roomDoc = makeRoomDoc({
          battleStatus: 'active',
          battlefield: {
            ...createClearedBattlefield(),
            envChallenge: 'final-destination',
          },
        });

        const blocked = applyMedicineTreatmentInRoomDoc(roomDoc, {
          actorPlayerId: 'p1',
          targetPlayerId: 'p1',
          pokemonId: 'atk-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
          consumedItemId: 'potion',
        });
        expect(blocked.ok).toBe(false);
        expect(blocked.summaryIt).toContain('Destinazione Finale');

        const allowedWithOverride = applyMedicineTreatmentInRoomDoc(roomDoc, {
          actorPlayerId: 'p1',
          targetPlayerId: 'p1',
          pokemonId: 'atk-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
          consumedItemId: 'potion',
          allowMasterOverride: true,
        });
        expect(allowedWithOverride.ok).toBe(true);

        const idleRoomDoc = makeRoomDoc({
          battleStatus: 'idle',
          battlefield: {
            ...createClearedBattlefield(),
            envChallenge: 'final-destination',
          },
        });
        const allowedWhenIdle = applyMedicineTreatmentInRoomDoc(idleRoomDoc, {
          actorPlayerId: 'p1',
          targetPlayerId: 'p1',
          pokemonId: 'atk-1',
          targetMaxHp: 6,
          successes: 2,
          mode: 'hp',
          consumedItemId: 'potion',
        });
        expect(allowedWhenIdle.ok).toBe(true);
      });
    });
  });
});
