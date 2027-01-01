import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyItemToPokemon } from '../../engine/items';
import { createEmptyBattlefield } from '../../engine/combat';
import { checkEnvChallengeItemUseBlock } from '../../engine/environment';
import {
  DEFAULT_MANUAL_NEW_DAY_OPTIONS,
  type BattlefieldState,
} from '../../types/rules';
import { normalizeTrainer } from '../../engine/trainerNormalize';
import { applyGroupRestInRoomDoc } from './players';
import {
  extractSubcollectionPlayerEntry,
  mergePlayerEntryThreeWay,
} from '../roomClientService';
import { buildFreshRoomDocument } from '../roomMasterService';
import { applyMasterUpdatePlayerTrainerInRoomDoc } from './masterEdit';
import { normalizeRoomPlayerTrainerSheet } from './normalize';
import {
  applyBagItemInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyPokemonCenterHealInRoomDoc,
} from './progression';
import {
  buildSyntheticTrainerFromRoomPlayer,
  extractTrainerSheetFromTrainer,
  type RoomDocument,
  type RoomPlayerTrainerSheet,
} from './shared';
import {
  applyTrainerItemToPokemon,
  useGameStore,
} from '../../store/useGameStore';
import { applyRemotePlayerSnapshotToGameStore } from '../../store/useRoomStore';
import type {
  ItemData,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';

function makeSpecies(id = 'pikachu'): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 6 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['statico'],
    descriptionIt: '',
    learnset: [],
  };
}

function makePokemon(
  instanceId = 'pk-1',
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    abilityId: 'static',
    nature: 'hardy',
    nickname: 'Pikachu',
    rank: 'starter',
    currentHp: 2,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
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
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    knownMoveIds: ['tackle'],
    statuses: [],
    loyalty: 2,
    happiness: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

const POTION_ITEM: ItemData = {
  id: 'pozione',
  nameIt: 'Pozione',
  category: 'healing',
  price: 200,
  descriptionIt: 'Ripristina 2 PS.',
  effectIt: 'Ripristina 2 PS.',
  inBattleUsable: true,
  healHp: 2,
};

function makeRoomWithPlayer(options: {
  battleStatus?: 'idle' | 'active';
  envChallenge?: BattlefieldState['envChallenge'];
  trainerSheet?: RoomPlayerTrainerSheet;
  pokemon?: PokemonInstance;
} = {}): RoomDocument {
  const base = buildFreshRoomDocument({
    roomCode: 'ENV-9001',
    hostId: 'master-1',
    trainerName: 'Master',
    trainerRank: 'rookie',
    defenseMode: 'videogame',
    patchId: 'init-1',
    now: 1000,
  });
  const mon = options.pokemon ?? makePokemon('pk-1', { currentHp: 2 });
  return {
    ...base,
    arena: {
      ...base.arena,
      battleStatus: options.battleStatus ?? 'active',
      battlefield: {
        ...createEmptyBattlefield(),
        ...(base.arena.battlefield ?? {}),
        envChallenge: options.envChallenge ?? 'none',
      },
    },
    players: {
      'player-1': {
        playerId: 'player-1',
        trainerName: 'Ash',
        trainerRank: 'rookie',
        role: 'player',
        team: [mon],
        pcBox: [],
        inventory: { pozione: 2, 'cibo-pokemon': 2 },
        megaCharges: 5,
        ...(options.trainerSheet ? { trainerSheet: options.trainerSheet } : {}),
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'init-p1',
      },
    },
  };
}

describe('Environmental Challenges (Final Destination) & TrainerSheet / zMoveUsedToday Sync', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  describe('Requirement 1: Final Destination blocks Bag items unless Master Override is enabled', () => {
    it('blocks Bag item in applyBagItemInRoomDoc during active final-destination battle and succeeds with warning on allowMasterOverride', () => {
      const species = makeSpecies();
      const room = makeRoomWithPlayer({
        battleStatus: 'active',
        envChallenge: 'final-destination',
      });

      const blocked = applyBagItemInRoomDoc(
        room,
        {
          actorPlayerId: 'player-1',
          targetRefId: 'pk-1',
          item: POTION_ITEM,
          targetSpecies: species,
          defenseMode: 'videogame',
          inBattle: true,
        },
        'patch-block',
        2000,
      );
      expect(blocked.ok).toBe(false);
      expect(blocked.messageIt).toContain('Destinazione Finale');
      expect(blocked.firestoreFields).toBeUndefined();

      const overridden = applyBagItemInRoomDoc(
        room,
        {
          actorPlayerId: 'player-1',
          targetRefId: 'pk-1',
          item: POTION_ITEM,
          targetSpecies: species,
          defenseMode: 'videogame',
          inBattle: true,
          allowMasterOverride: true,
        },
        'patch-override',
        2100,
      );
      expect(overridden.ok).toBe(true);
      expect(overridden.updatedPokemon?.currentHp).toBeGreaterThan(2);
      expect(overridden.warningIt).toContain('Destinazione Finale');
      const combatLog = overridden.firestoreFields?.['arena.combatLog'] as Array<{
        text: string;
      }>;
      expect(combatLog[0]?.text).toContain('Destinazione Finale');
    });

    it('allows Bag item in applyBagItemInRoomDoc when inBattle is false or battleStatus is idle', () => {
      const species = makeSpecies();
      const room = makeRoomWithPlayer({
        battleStatus: 'active',
        envChallenge: 'final-destination',
      });

      const outOfBattle = applyBagItemInRoomDoc(
        room,
        {
          actorPlayerId: 'player-1',
          targetRefId: 'pk-1',
          item: POTION_ITEM,
          targetSpecies: species,
          defenseMode: 'videogame',
          inBattle: false,
        },
        'patch-oob',
        2200,
      );
      expect(outOfBattle.ok).toBe(true);
    });

    it('blocks Bag item in applyTrainerItemToPokemon during active final-destination battle and succeeds with warning on allowMasterOverride', () => {
      const species = makeSpecies();
      const mon = makePokemon('pk-local', { currentHp: 2 });
      const state = useGameStore.getState();
      useGameStore.setState({
        trainer: {
          ...state.trainer,
          inventory: { pozione: 2 },
        },
        team: [mon],
        arena: {
          ...state.arena,
          battleStatus: 'active',
          battlefield: {
            ...createEmptyBattlefield(),
            ...(state.arena.battlefield ?? {}),
            envChallenge: 'final-destination',
          },
        },
      });

      const blocked = applyTrainerItemToPokemon({
        applyItem: applyItemToPokemon,
        checkItemUseBlock: checkEnvChallengeItemUseBlock,
        pokemon: mon,
        species,
        item: POTION_ITEM,
        inBattle: true,
        commitPokemon: true,
      });
      expect(blocked.ok).toBe(false);
      expect(blocked.messageIt).toContain('Destinazione Finale');
      expect(useGameStore.getState().trainer.inventory?.['pozione']).toBe(2);
      expect(useGameStore.getState().team[0]?.currentHp).toBe(2);

      const overridden = applyTrainerItemToPokemon({
        applyItem: applyItemToPokemon,
        checkItemUseBlock: checkEnvChallengeItemUseBlock,
        pokemon: mon,
        species,
        item: POTION_ITEM,
        inBattle: true,
        allowMasterOverride: true,
        commitPokemon: true,
      });
      expect(overridden.ok).toBe(true);
      expect(overridden.warningIt).toContain('Destinazione Finale');
      expect(useGameStore.getState().team[0]?.currentHp).toBeGreaterThan(2);
    });
  });

  describe('Requirements 4 & 5: Pokémon Center trainerSheet persistence and zMoveUsedToday sync', () => {
    it('extracts and reconstructs zMoveUsedToday while keeping trainerSheet <= 32 keys and defaulting absent values to false', () => {
      const baseTrainer = normalizeTrainer({ name: 'Red', rank: 'rookie' });
      const sheetDefault = extractTrainerSheetFromTrainer(baseTrainer);
      expect(sheetDefault.zMoveUsedToday).toBeUndefined();
      expect(Object.keys(sheetDefault).length).toBeLessThanOrEqual(32);

      const sheetUsed = extractTrainerSheetFromTrainer({
        ...baseTrainer,
        zMoveUsedToday: true,
      });
      expect(sheetUsed.zMoveUsedToday).toBe(true);
      expect(Object.keys(sheetUsed).length).toBeLessThanOrEqual(32);

      const room = makeRoomWithPlayer({
        trainerSheet: { zMoveUsedToday: true },
      });
      const entryWithZ = room.players['player-1']!;
      expect(buildSyntheticTrainerFromRoomPlayer(entryWithZ).zMoveUsedToday).toBe(
        true,
      );

      const roomLegacy = makeRoomWithPlayer();
      const entryLegacy = roomLegacy.players['player-1']!;
      expect(
        buildSyntheticTrainerFromRoomPlayer(entryLegacy).zMoveUsedToday,
      ).toBe(false);
    });

    it('persists players.${pid}.trainerSheet with restored Trainer HP, Will, and statuses in applyPokemonCenterHealInRoomDoc', () => {
      const speciesMap = { pikachu: makeSpecies() };
      const room = makeRoomWithPlayer({
        trainerSheet: {
          currentHp: 1,
          currentWill: 1,
          statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
          vitality: 3,
          insight: 3,
          zMoveUsedToday: true,
        },
      });

      const res = applyPokemonCenterHealInRoomDoc(
        room,
        ['player-1'],
        { speciesMap, includePcBox: false, rechargeKeyStone: true },
        'patch-center-1',
        5000,
      );

      const writtenSheet = res.firestoreFields[
        'players.player-1.trainerSheet'
      ] as RoomPlayerTrainerSheet | undefined;
      expect(writtenSheet).toBeDefined();
      expect(writtenSheet?.currentHp).toBeGreaterThan(1);
      expect(writtenSheet?.currentWill).toBeGreaterThan(1);
      expect(writtenSheet?.statuses).toEqual([]);
      expect(Object.keys(writtenSheet ?? {}).length).toBeLessThanOrEqual(32);
    });

    it('clears zMoveUsedToday in applyManualNewDayTickInRoomDoc and writes players.${pid}.trainerSheet even when only zMoveUsedToday changed', () => {
      const speciesMap = { pikachu: makeSpecies() };
      const room = makeRoomWithPlayer({
        trainerSheet: {
          zMoveUsedToday: true,
        },
      });

      const res = applyManualNewDayTickInRoomDoc(
        room,
        {
          targetPlayerIds: ['player-1'],
          options: {
            ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
            days: 1,
            applyLongRest: false,
            rechargeKeyStone: false,
            advanceEggs: false,
            advanceDaycare: false,
            consumeRations: false,
            triggerHoneyGather: false,
            triggerRegenerator: false,
            triggerPickup: false,
          },
          speciesMap,
        },
        'patch-newday-z',
        6000,
      );

      expect(res.applied).toBe(true);
      const writtenSheet = res.firestoreFields[
        'players.player-1.trainerSheet'
      ] as RoomPlayerTrainerSheet | undefined;
      expect(writtenSheet).toBeDefined();
      expect(writtenSheet?.zMoveUsedToday).toBeUndefined();
    });

    it('preserves zMoveUsedToday on 8h camp rest and clears it on 24h full-day rest / nextDay pokecenter rest in applyGroupRestInRoomDoc', () => {
      const speciesMap = { pikachu: makeSpecies() };
      const room = makeRoomWithPlayer({
        trainerSheet: {
          zMoveUsedToday: true,
        },
      });

      const shortCampRest = applyGroupRestInRoomDoc(
        room,
        ['player-1'],
        speciesMap,
        'videogame',
        { mode: 'camp', hours: 8, consumeFood: false },
        () => 'patch-camp-8h',
        7000,
      );
      const shortCampSheet = shortCampRest.firestoreFields[
        'players.player-1.trainerSheet'
      ] as RoomPlayerTrainerSheet | undefined;
      expect(shortCampSheet).toBeDefined();
      expect(shortCampSheet?.zMoveUsedToday).toBe(true);

      const fullDayCampRest = applyGroupRestInRoomDoc(
        room,
        ['player-1'],
        speciesMap,
        'videogame',
        { mode: 'camp', hours: 24, consumeFood: false },
        () => 'patch-camp-24h',
        7500,
      );
      const fullDayCampSheet = fullDayCampRest.firestoreFields[
        'players.player-1.trainerSheet'
      ] as RoomPlayerTrainerSheet | undefined;
      expect(fullDayCampSheet).toBeDefined();
      expect(fullDayCampSheet?.zMoveUsedToday).toBeUndefined();

      const centerNextDayRest = applyGroupRestInRoomDoc(
        room,
        ['player-1'],
        speciesMap,
        'videogame',
        { mode: 'pokecenter', nextDay: true, consumeFood: false },
        () => 'patch-center-nextday',
        8000,
      );
      const centerSheet = centerNextDayRest.firestoreFields[
        'players.player-1.trainerSheet'
      ] as RoomPlayerTrainerSheet | undefined;
      expect(centerSheet).toBeDefined();
      expect(centerSheet?.zMoveUsedToday).toBeUndefined();
    });

    it('hydrates and clears zMoveUsedToday via applyRemotePlayerSnapshotToGameStore without dropping it on unrelated partial patches', () => {
      useGameStore.getState().enterLiveSession({
        team: [],
        pcBox: [],
        trainerName: 'Ash',
        trainerRank: 'rookie',
        trainerSheet: { zMoveUsedToday: true },
      });
      expect(useGameStore.getState().trainer.zMoveUsedToday).toBe(true);

      // Partial snapshot without trainerSheet preserves local zMoveUsedToday
      applyRemotePlayerSnapshotToGameStore({ money: 1234 });
      expect(useGameStore.getState().trainer.zMoveUsedToday).toBe(true);

      // Remote trainerSheet after New Day / full-day Group Rest omits zMoveUsedToday -> clears local flag
      applyRemotePlayerSnapshotToGameStore({
        trainerSheet: { currentHp: 6, currentWill: 5, statuses: [] },
      });
      expect(useGameStore.getState().trainer.zMoveUsedToday).toBe(false);
    });

    it('preserves boolean zMoveUsedToday through normalizeRoomPlayerTrainerSheet and extractSubcollectionPlayerEntry while ignoring non-boolean values', () => {
      const normalizedTrue = normalizeRoomPlayerTrainerSheet({
        currentHp: 5,
        zMoveUsedToday: true,
      });
      expect(normalizedTrue?.zMoveUsedToday).toBe(true);
      expect(Object.keys(normalizedTrue ?? {}).length).toBeLessThanOrEqual(32);

      const normalizedFalse = normalizeRoomPlayerTrainerSheet({
        currentHp: 5,
        zMoveUsedToday: false,
      });
      expect(normalizedFalse?.zMoveUsedToday).toBe(false);

      for (const badValue of ['true', 1, 0, null, {}]) {
        const normalizedInvalid = normalizeRoomPlayerTrainerSheet({
          currentHp: 5,
          zMoveUsedToday: badValue,
        });
        expect(normalizedInvalid).toBeDefined();
        expect('zMoveUsedToday' in (normalizedInvalid ?? {})).toBe(false);
      }

      const room = makeRoomWithPlayer({
        trainerSheet: { currentHp: 5, zMoveUsedToday: true },
      });
      const rawSubcollectionDoc = room.players['player-1']!;
      const hydrated = extractSubcollectionPlayerEntry(
        rawSubcollectionDoc,
        'player-1',
      );
      expect(hydrated).not.toBeNull();
      expect(hydrated?.trainerSheet?.zMoveUsedToday).toBe(true);

      const legacyHydrated = extractSubcollectionPlayerEntry(
        makeRoomWithPlayer({ trainerSheet: { currentHp: 5 } }).players[
          'player-1'
        ]!,
        'player-1',
      );
      expect(legacyHydrated).not.toBeNull();
      expect(
        'zMoveUsedToday' in (legacyHydrated?.trainerSheet ?? {}),
      ).toBe(false);
    });

    it('preserves zMoveUsedToday when the Master edits unrelated trainerSheet fields', () => {
      const room = makeRoomWithPlayer({
        trainerSheet: {
          currentHp: 4,
          currentWill: 3,
          zMoveUsedToday: true,
        },
      });

      const res = applyMasterUpdatePlayerTrainerInRoomDoc(
        room,
        'player-1',
        {
          trainerSheetPatch: {
            currentHp: 6,
          },
        },
        'patch-master-edit-hp',
        9000,
      );

      expect(res.ok).toBe(true);
      expect(res.updatedEntry?.trainerSheet?.currentHp).toBe(6);
      expect(res.updatedEntry?.trainerSheet?.zMoveUsedToday).toBe(true);
      const writtenSheet = res.firestoreFields?.[
        'players.player-1.trainerSheet'
      ] as RoomPlayerTrainerSheet | undefined;
      expect(writtenSheet?.currentHp).toBe(6);
      expect(writtenSheet?.zMoveUsedToday).toBe(true);
    });

    it('prioritizes server resets for zMoveUsedToday in mergePlayerEntryThreeWay while preserving uncontested local usage', () => {
      const makeEntry = (
        trainerSheet: RoomPlayerTrainerSheet,
        updatedAt: number,
        lastPatchId: string,
      ) => ({
        ...makeRoomWithPlayer({ trainerSheet }).players['player-1']!,
        updatedAt,
        lastPatchId,
      });

      // 1) Base had zMoveUsedToday: true, local edits concept without touching zMoveUsedToday,
      //    remote Master New Day omits zMoveUsedToday -> server reset clears it.
      const mergedUnchangedLocal = mergePlayerEntryThreeWay(
        makeEntry({ currentHp: 5, concept: 'Rookie', zMoveUsedToday: true }, 1000, 'base-1'),
        makeEntry({ currentHp: 5, concept: 'Ace', zMoveUsedToday: true }, 2000, 'local-1'),
        makeEntry({ currentHp: 5, concept: 'Rookie' }, 2500, 'remote-1'),
      );
      expect(mergedUnchangedLocal.trainerSheet?.concept).toBe('Ace');
      expect(mergedUnchangedLocal.trainerSheet?.zMoveUsedToday).toBeUndefined();

      // 2) Both sides change zMoveUsedToday: base had false, local sets true,
      //    remote New Day omits it (undefined) -> server reset wins over concurrent local edit.
      const mergedConflictOmitted = mergePlayerEntryThreeWay(
        makeEntry({ currentHp: 5, zMoveUsedToday: false }, 1000, 'base-2'),
        makeEntry({ currentHp: 5, zMoveUsedToday: true }, 2000, 'local-2'),
        makeEntry({ currentHp: 5 }, 2500, 'remote-2'),
      );
      expect(mergedConflictOmitted.trainerSheet?.zMoveUsedToday).toBeUndefined();

      // 3) Both sides change zMoveUsedToday: base omitted it, local sets true,
      //    remote explicitly sets false -> server value wins.
      const mergedConflictFalse = mergePlayerEntryThreeWay(
        makeEntry({ currentHp: 5 }, 1000, 'base-3'),
        makeEntry({ currentHp: 5, zMoveUsedToday: true }, 2000, 'local-3'),
        makeEntry({ currentHp: 5, zMoveUsedToday: false }, 2500, 'remote-3'),
      );
      expect(mergedConflictFalse.trainerSheet?.zMoveUsedToday).toBe(false);

      // 4) Local uses Z-Move while remote edits an unrelated field (currentHp) -> local zMoveUsedToday is preserved.
      const mergedUncontestedLocal = mergePlayerEntryThreeWay(
        makeEntry({ currentHp: 5 }, 1000, 'base-4'),
        makeEntry({ currentHp: 5, zMoveUsedToday: true }, 2000, 'local-4'),
        makeEntry({ currentHp: 4 }, 2500, 'remote-4'),
      );
      expect(mergedUncontestedLocal.trainerSheet?.currentHp).toBe(4);
      expect(mergedUncontestedLocal.trainerSheet?.zMoveUsedToday).toBe(true);
    });
  });
});
