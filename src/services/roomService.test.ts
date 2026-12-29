import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyLocalBatonPassSwitch,
  commitCombatHitResolution,
  commitMultiTargetCombatHit,
  completeBattleWithRewards,
  enqueueEntryAbilityPrompts,
  setArenaAttacker,
  setArenaDefender,
} from '../store/actions/arenaActions';
import {
  addCaughtOrObtainedPokemon,
  depositPokemonToPcBox,
  swapTeamAndPcBox,
  withdrawPokemonFromPcBox,
} from '../store/actions/pcBoxActions';
import {
  applyLocalGroupReward,
  applyLocalPartyRest,
  applyVitaminOnPokemon,
  runLocalManualNewDayTick,
  startLocalExtendedCheck,
} from '../store/actions/progressionActions';
import firestoreRulesText from '../../firestore.rules?raw';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: { currentUser: { uid: 'test-anon-uid' } as { uid: string } | null },
  signInAnonymously: vi.fn(async () => ({ user: { uid: 'test-anon-uid' } })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    setDoc: firestoreMocks.setDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    initializeAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});
import pokedexData from '../../public/data/pokedex.json';
import {
  DEFAULT_SCENE_CLOCK,
  POKEBALL_CONFIGS,
  advanceTurn,
  applyItemToPokemon,
  createContestState,
  createDefaultTurnTracker,
  getAliveNpcTeamPokemon,
  sortTurnEntries,
  startNextRoundInTracker,
} from '../engine';
import { applyStatDeltaMapWithAbilities } from './roomHelpers/combatAbilities';
import {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  DEFAULT_ROOM_PLAYER_MONEY,
  addCaughtOrObtainedPokemonToLists,
  updatePokemonInPcBox,
  applyAddEggInRoomDoc,
  applyAddEggToPlayersInRoomDoc,
  applyAdjustEggDaysInRoomDoc,
  applyAwardBadgeInRoomDoc,
  applyAwardBadgeToPlayersInRoomDoc,
  applyAwardContestRibbonInRoomDoc,
  applyAwardRibbonInRoomDoc,
  applyAwardRibbonToPlayersInRoomDoc,
  applyBagItemInRoomDoc,
  applyBatonPassSwitchInArena,
  applyBattleFormationInRoomDoc,
  applyCaughtPokemonInRoomDoc,
  applyCombatHitResolutionInRoomDoc,
  applyContestAppealInRoomDoc,
  applyContestIntroInRoomDoc,
  applyContestStateInRoomDoc,
  applyDepositPokemonInRoomDoc,
  applyDismissEntryAbilityPromptInRoomDoc,
  applyEndOfRoundTickInArena,
  applyEndRoundCommitInRoomDoc,
  applyEnqueueEntryAbilityPromptsInRoomDoc,
  applyEntryAbilityPromptInArena,
  applyEntryAbilityPromptInRoomDoc,
  applyEvolutionInRoomDoc,
  applyExtendedCheckContributionInRoomDoc,
  applyGroupRestInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyHatchEggInRoomDoc,
  applyItemTransferInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyMedicineTreatmentInRoomDoc,
  applyMoneyTransferInRoomDoc,
  applyMultiKoReplacementsInArena,
  applyMultiTargetCombatHitInArena,
  applyMultiTargetCombatHitInRoomDoc,
  applyPokedexMarkInRoomDoc,
  applyPokemonPatchInRoomDoc,
  applyRemoveEggInRoomDoc,
  applyPokemonTradeInRoomDoc,
  applyRemovePcBoxPokemonInRoomDoc,
  applyResolvePendingReactionByIdInRoomDoc,
  applySetPendingReactionsInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
  applySwapTeamPcBoxInRoomDoc,
  applyUpdatePcBoxPokemonInRoomDoc,
  applyVitaminInRoomDoc,
  applyWithdrawPokemonInRoomDoc,
  buildRoomCombatants,
  cleanPokemonOnSwitchOut,
  completeBattleWithRewardsInRoomDoc,
  completeMasterActionRequest,
  createClearedBattlefield,
  createEmptyArenaState,
  createMasterActionRequest,
  createPendingReactionBatch,
  createPendingReactionPrompt,
  deployMultiKoReplacementsInRoomDoc,
  deployNpcReplacementInRoomDoc,
  exportLiveRoomSnapshotJson,
  formatPendingReactionPromptLog,
  formatPendingReactionResolutionLog,
  formatTurnTrackerLog,
  isMasterRequestPendingFor,
  mergeSnapshotIntoRoomDoc,
  normalizeArenaState,
  normalizeBattlefieldState,
  normalizeMasterBattleOptions,
  normalizeMasterRequest,
  normalizeNpcRoster,
  normalizePendingEntryAbilities,
  normalizePendingReaction,
  normalizePendingReactions,
  normalizePokemonInstance,
  normalizeRoomDocument,
  normalizeRoomPlayerEntry,
  normalizeTurnTracker,
  parseLiveRoomSnapshotJson,
  recordBallFetchInArena,
  resolveCombatHitResolutionState,
  resolvePendingReactionByIdInArena,
  resolvePendingReactionPrompt,
  createEmptyLiveBattle,
  generatePatchId,
  generatePlayerId,
  generateRoomCode,
  isValidRoomCode,
  makeCombatantRef,
  normalizeRoomCode,
  parseCombatantRef,
  applyGiftPokemonInRoomDoc,
  applyGuardedPlayerPingMutation,
  applyMapPing,
  applyMoveMapToken,
  applyUpsertMapToken,
  applyMasterMovePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerTrainerInRoomDoc,
  applyPokemonCenterHealInRoomDoc,
  buildSyntheticTrainerFromRoomPlayer,
  createDefaultRoomMapState,
  findRoomNameConflict,
  isPlaceholderTrainerName,
  resolveRoomCombatant,
  stripUndefined,
  validateAndApplyPlayerTokenMutation,
  type RoomDocument,
  ARENA_DEPLOYED_GUARD_ERROR,
  MAX_ROOM_PLAYER_MONEY,
  NPC_ROSTER_BOUNDS,
  isPokemonDeployedInArena,
  mergeWildRosterBatch,
} from './roomHelpers';
import {
  ANONYMOUS_AUTH_UNAVAILABLE_ERROR,
  HOST_AUTH_MISMATCH_WARNING,
  MASTER_AUTH_MISMATCH_ERROR,
  MASTER_NAME_RESERVED_ERROR,
  PLAYER_AUTH_MISMATCH_ERROR,
  addRoomEggTransaction,
  addRoomEggsTransaction,
  adjustRoomEggDaysTransaction,
  advanceRoomRoundTransaction,
  applyRoomMedicineTransaction,
  assertRoomDocumentWithinLimit,
  awardRoomContestRibbonTransaction,
  awardRoomPlayersBadgeTransaction,
  awardRoomPlayersRibbonTransaction,
  buildFreshRoomDocument,
  clearRoomExtendedCheckTransaction,
  commitRoomEndRoundTransaction,
  createLiveRoom,
  deriveAuthoritativeRoomRole,
  hasHostAuthUidMismatch,
  hatchRoomEggTransaction,
  rollRoomContestAppealTransaction,
  setRoomActiveContestTransaction,
  swapRoomCombatantsTransaction,
  buildMasterBattleOptionsFirestoreFields,
  buildPlayerSyncFirestoreFields,
  findExistingPlayerEntry,
  joinLiveRoom,
  syncPlayerEntry,
  markRoomPokedexTransaction,
  mutateRoomMapStateTransaction,
  patchRoomMapTokenWithSheetTransaction,
  saveRoomNpcTrainerTransaction,
  RoomDocumentSizeLimitError,
  RoomImageBudgetLimitError,
  patchRoomPokemonTransaction,
  masterMoveRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerTrainerTransaction,
  releaseRoomPlayerSeatTransaction,
  resolveRoomPendingReactionByIdTransaction,
  restoreRoomFromSnapshotTransaction,
  sendWildToRoomArenaTransaction,
  setRoomBattleFormationTransaction,
  updateRoomFieldsTransaction,
  updateRoomFieldsWithBattlefieldTransaction,
} from './roomService';
import {
  runClearActivePendingReaction,
  runResolveActivePendingReaction,
} from '../components/arena/useArenaDerivedState';
import { syncArenaAutoSeenPokedex } from '../components/arena/useArenaFieldAndSession';
import { selectPersistedState, useGameStore } from '../store/useGameStore';
import {
  applyRemotePlayerSnapshotToGameStore,
  selectPersistedRoomState,
  useRoomStore,
} from '../store/useRoomStore';
import type {
  ItemData,
  MoveData,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
  RoomMapSecretsDocument,
} from '../types';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
) as Record<string, PokemonSpecies>;

function makeDummyPokemon(
  instanceId: string,
  nickname: string,
  currentHp = 6,
  isWild = false,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'bulbasaur',
    nickname,
    rank: 'rookie',
    abilityId: 'overgrow',
    nature: 'Calma',
    isWild,
    attributes: {
      strength: 2,
      dexterity: 2,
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
    },
    currentHp,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['tackle', 'vine-whip'],
    statuses: [],
  };
}

function makeTestRoomDoc(): RoomDocument {
  return {
    roomCode: 'PIKA-4821',
    hostId: 'plr_master',
    createdAt: 1000,
    updatedAt: 1000,
    defenseMode: 'videogame',
    weather: 'none',
    arena: {
      attackerId: 'plr_alice:starter-bulbasaur',
      defenderId: 'wild:wild-rattata',
      round: 1,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      combatLog: [],
    },
    wildRoster: [makeDummyPokemon('wild-rattata', 'Rattata Selvatico', 4, true)],
    players: {
      plr_bob: {
        playerId: 'plr_bob',
        trainerName: 'Bob',
        trainerRank: 'rookie',
        role: 'player',
        team: [makeDummyPokemon('starter-bulbasaur', 'Bulba Bob', 5)],
        joinedAt: 1001,
        updatedAt: 1001,
        lastPatchId: 'patch_bob_1',
      },
      plr_master: {
        playerId: 'plr_master',
        trainerName: 'Master Oak',
        trainerRank: 'master',
        role: 'master',
        team: [makeDummyPokemon('master-mew', 'Mew', 8)],
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'patch_master_1',
      },
      plr_alice: {
        playerId: 'plr_alice',
        trainerName: 'Alice',
        trainerRank: 'rookie',
        role: 'player',
        team: [makeDummyPokemon('starter-bulbasaur', 'Bulba Alice', 6)],
        joinedAt: 1002,
        updatedAt: 1002,
        lastPatchId: 'patch_alice_1',
      },
    },
    liveBattle: createEmptyLiveBattle(1000),
  };
}

describe('Live Room Helpers & Conflict-Free Sync', () => {
  it('generates valid readable room codes and safe player IDs', () => {
    const code = generateRoomCode(() => 0);
    expect(code).toBe('PIKA-0000-0000-0000');
    expect(isValidRoomCode(code)).toBe(true);

    const highCode = generateRoomCode(() => 0.99999);
    expect(highCode).toMatch(
      /^[A-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/,
    );
    expect(isValidRoomCode(highCode)).toBe(true);

    expect(normalizeRoomCode('  pika-4821! ')).toBe('PIKA-4821');
    expect(normalizeRoomCode('  pika-7k9m-2x4q-8n3v! ')).toBe(
      'PIKA-7K9M-2X4Q-8N3V',
    );
    expect(isValidRoomCode('PIKA-4821')).toBe(true);
    expect(isValidRoomCode('PIKA-7K9M-2X4Q-8N3V')).toBe(true);
    expect(isValidRoomCode('bad')).toBe(false);
    expect(isValidRoomCode('PIKA--4821')).toBe(false);
    expect(isValidRoomCode('-PIKA-4821')).toBe(false);
    expect(isValidRoomCode('PIKA-4821-')).toBe(false);
    expect(isValidRoomCode('PIKA-AAAA-BBBB-CCCC-DDDD1')).toBe(false);

    const pid = generatePlayerId();
    expect(pid).toMatch(/^plr_[a-z0-9]+$/);
    expect(pid).not.toContain('.');
    expect(pid).not.toContain('/');
  });

  it('uses CSPRNG (crypto.getRandomValues) with high entropy and zero collisions for room codes and IDs', () => {
    const mathRandomSpy = vi.spyOn(Math, 'random');
    const cryptoSpy = vi.spyOn(globalThis.crypto, 'getRandomValues');

    try {
      const sampleRoom = generateRoomCode();
      expect(sampleRoom).toMatch(
        /^[A-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/,
      );
      expect(isValidRoomCode(sampleRoom)).toBe(true);
      const randomPart = sampleRoom.slice(5).replace(/-/g, '');
      expect(randomPart).toHaveLength(12);
      // 4-bit prefix (16 prefixes) + 12 * 5-bit Crockford base32 chars = 64 bits >= 60 bits
      const roomEntropyBits = Math.log2(16) + randomPart.length * Math.log2(32);
      expect(roomEntropyBits).toBeGreaterThanOrEqual(60);
      expect(randomPart).not.toMatch(/[ILOU]/);

      const samplePlayerId = generatePlayerId();
      expect(samplePlayerId).toMatch(/^plr_[a-z0-9]+$/);
      // Timestamp base36 (~8 chars) + 13 base32 chars (65 bits >= 64 bits)
      expect(samplePlayerId.length).toBeGreaterThanOrEqual(4 + 13);

      const samplePatchId = generatePatchId();
      expect(samplePatchId).toMatch(/^patch_[a-z0-9]+_[0-9a-hjkmnp-tv-z]{13}$/);
      const patchRandomPart = samplePatchId.split('_')[2];
      expect(patchRandomPart.length * Math.log2(32)).toBeGreaterThanOrEqual(64);

      expect(mathRandomSpy).not.toHaveBeenCalled();
      expect(cryptoSpy).toHaveBeenCalled();
    } finally {
      mathRandomSpy.mockRestore();
      cryptoSpy.mockRestore();
    }

    const seen = new Set<string>();
    const draws = 20_000;
    for (let i = 0; i < draws; i += 1) {
      const code = generateRoomCode();
      expect(isValidRoomCode(code)).toBe(true);
      seen.add(code);
    }
    expect(seen.size).toBe(draws);
  });

  it('recursively removes undefined keys while preserving null, zero, false, and nested arrays', () => {
    const raw = {
      a: 0,
      b: false,
      c: null,
      d: undefined,
      nested: {
        ok: 'hello',
        dropMe: undefined,
        arr: [1, undefined, { x: 2, y: undefined }],
      },
    };
    const cleaned = stripUndefined(raw);
    expect(cleaned).toEqual({
      a: 0,
      b: false,
      c: null,
      nested: {
        ok: 'hello',
        arr: [1, { x: 2 }],
      },
    });
    expect('d' in cleaned).toBe(false);
    expect('dropMe' in cleaned.nested).toBe(false);
  });

  it('scopes combatant refs to ownerId so identical starter instanceIds never collide', () => {
    const doc = makeTestRoomDoc();
    const combatants = buildRoomCombatants(doc, 'plr_alice');

    // Ordering: local player Alice first, then Master, then other player Bob, then wild
    expect(combatants.map((c) => c.refId)).toEqual([
      'plr_alice:starter-bulbasaur',
      'plr_master:master-mew',
      'plr_bob:starter-bulbasaur',
      'wild:wild-rattata',
    ]);

    const aliceMon = resolveRoomCombatant(
      combatants,
      makeCombatantRef('plr_alice', 'starter-bulbasaur'),
    );
    const bobMon = resolveRoomCombatant(
      combatants,
      makeCombatantRef('plr_bob', 'starter-bulbasaur'),
    );
    expect(aliceMon?.pokemon.nickname).toBe('Bulba Alice');
    expect(bobMon?.pokemon.nickname).toBe('Bulba Bob');

    expect(parseCombatantRef('plr_alice:starter-bulbasaur')).toEqual({
      ownerId: 'plr_alice',
      instanceId: 'starter-bulbasaur',
    });
    expect(parseCombatantRef('wild:wild-rattata')).toEqual({
      ownerId: 'wild',
      instanceId: 'wild-rattata',
    });
    expect(parseCombatantRef('no-separator')).toBeNull();
  });

  it('applies partial Pokemon updates strictly to target player or wild roster without touching others', () => {
    const doc = makeTestRoomDoc();

    const patchAlice = applyPokemonPatchInRoomDoc(
      doc,
      'plr_alice:starter-bulbasaur',
      (p) => ({ ...p, currentHp: Math.max(0, p.currentHp - 2) }),
      'patch_new_1',
      2000,
    );
    expect(patchAlice?.target).toBe('player');
    if (patchAlice?.target === 'player') {
      expect(patchAlice.playerId).toBe('plr_alice');
      expect(patchAlice.updatedEntry.lastPatchId).toBe('patch_new_1');
      expect(patchAlice.updatedPokemon.currentHp).toBe(4);
      // Bob's Bulbasaur remains completely untouched
      expect(doc.players.plr_bob.team[0].currentHp).toBe(5);
    }

    const patchWild = applyPokemonPatchInRoomDoc(
      doc,
      'wild:wild-rattata',
      (w) => ({ ...w, currentHp: 1 }),
      'patch_new_2',
      2001,
    );
    expect(patchWild?.target).toBe('wild');
    if (patchWild?.target === 'wild') {
      expect(patchWild.updatedWildRoster[0].currentHp).toBe(1);
    }
  });

  it('keeps offline local game store functional when disconnected from Live Room', () => {
    expect(useRoomStore.getState().status).toBe('disconnected');
    useGameStore.getState().resetToDefaults();
    const initialTeam = useGameStore.getState().team;
    expect(initialTeam.length).toBeGreaterThanOrEqual(2);

    useGameStore.getState().updatePokemon(initialTeam[0].instanceId, (p) => ({
      ...p,
      currentHp: Math.max(0, p.currentHp - 1),
    }));
    const updatedTeam = useGameStore.getState().team;
    expect(updatedTeam[0].currentHp).toBe(initialTeam[0].currentHp - 1);

    useGameStore.getState().resetToDefaults();
  });

  it('createRoom builds a clean room: no team, wilds, arena combatants or log inherited', () => {
    const doc = buildFreshRoomDocument({
      roomCode: 'PIKA-4821',
      hostId: 'host-1',
      trainerName: 'Oak',
      trainerRank: 'rookie',
      defenseMode: 'videogame',
      patchId: 'p1',
      now: 1000,
    });
    expect(doc.wildRoster).toEqual([]);
    expect(doc.players['host-1'].team).toEqual([]);
    expect(doc.players['host-1'].role).toBe('master');
    expect(doc.arena.attackerId).toBeNull();
    expect(doc.arena.defenderId).toBeNull();
    expect(doc.arena.combatLog).toEqual([]);
    expect(doc.weather).toBe('none');
    expect(Object.keys(doc.players)).toEqual(['host-1']);
  });

  it('joinRoom reuses the saved player entry (by id or same name) without replacing its team', () => {
    const saved = makeDummyPokemon('saved-1', 'Saved', 4);
    const doc = buildFreshRoomDocument({
      roomCode: 'PIKA-4821',
      hostId: 'host-1',
      trainerName: 'Oak',
      trainerRank: 'rookie',
      defenseMode: 'videogame',
      patchId: 'p1',
      now: 1000,
    });
    doc.players['p-old'] = {
      playerId: 'p-old',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [saved],
      joinedAt: 1,
      updatedAt: 1,
      lastPatchId: 'x',
    };
    expect(findExistingPlayerEntry(doc, 'p-old', 'qualunque')?.team).toEqual([saved]);
    const byName = findExistingPlayerEntry(doc, 'p-new', '  ash ');
    expect(byName?.playerId).toBe('p-old');
    expect(byName?.team[0].instanceId).toBe('saved-1');
    expect(findExistingPlayerEntry(doc, 'p-new', 'Misty')).toBeNull();
  });

  it('live session swaps team/trainer in memory but localStorage keeps the local session', () => {
    const game = useGameStore.getState();
    game.resetToDefaults();
    const localTeam = useGameStore.getState().team;
    const localName = useGameStore.getState().trainer.name;
    const roomMon = makeDummyPokemon('room-1', 'RoomMon');

    useGameStore.getState().enterLiveSession({
      team: [roomMon],
      trainerName: 'Nome Stanza',
      trainerRank: 'rookie',
    });
    let s = useGameStore.getState();
    expect(s.team).toEqual([roomMon]);
    expect(s.trainer.name).toBe('Nome Stanza');

    const persisted = selectPersistedState(s);
    expect(persisted.team).toEqual(localTeam);
    expect(persisted.trainer.name).toBe(localName);

    useGameStore.getState().exitLiveSession();
    s = useGameStore.getState();
    expect(s.team).toEqual(localTeam);
    expect(s.trainer.name).toBe(localName);
    expect(s.liveBackup).toBeNull();
  });

  it('resetLocalSession clears local data and returns to role selection', () => {
    useGameStore.getState().setUiRole('player');
    useGameStore.getState().resetLocalSession();
    const s = useGameStore.getState();
    expect(s.team).toEqual([]);
    expect(s.wildRoster).toEqual([]);
    expect(s.arena.combatLog).toEqual([]);
    expect(s.arena.attackerId).toBeNull();
    expect(s.uiRole).toBeNull();
    s.resetToDefaults();
  });

  it('automatically transfers 7th captured Pokémon to Box / PC and supports deposit/withdraw', () => {
    const store = useGameStore.getState();
    store.resetToDefaults();
    // Fill team to 6
    for (let i = store.team.length; i < 6; i++) {
      store.addPokemonToTeam(makeDummyPokemon(`team-fill-${i}`, `Mon ${i}`));
    }
    expect(useGameStore.getState().team.length).toBe(6);

    // 7th captured Pokémon goes to Box automatically
    const seventh = makeDummyPokemon('caught-7', 'Eevee');
    const res = addCaughtOrObtainedPokemon(seventh);
    expect(res.destination).toBe('sent_to_pc');
    expect(useGameStore.getState().box.some((p) => p.instanceId === 'caught-7')).toBe(true);

    // Deposit one from team, withdraw 7th from Box
    const firstId = useGameStore.getState().team[0].instanceId;
    depositPokemonToPcBox(firstId);
    expect(useGameStore.getState().team.length).toBe(5);
    const withdrawn = withdrawPokemonFromPcBox('caught-7');
    expect(withdrawn.ok).toBe(true);
    expect(useGameStore.getState().team.some((p) => p.instanceId === 'caught-7')).toBe(true);

    useGameStore.getState().resetToDefaults();
  });

  it('persists Arena battlefield terrain/screens/hazards updates cleanly', () => {
    useGameStore.getState().resetToDefaults();
    useGameStore.getState().updateArenaBattlefield({
      terrain: 'grassy',
      defenderScreens: ['reflect'],
      defenderHazards: ['stealth-rock'],
    });
    const bf = useGameStore.getState().arena.battlefield;
    expect(bf?.terrain).toBe('grassy');
    expect(bf?.defenderScreens).toEqual(['reflect']);
    expect(bf?.defenderHazards).toEqual(['stealth-rock']);
    useGameStore.getState().resetToDefaults();
  });

  it('distributes Master group rewards/expenses (₽, +PA, N× item) to selected Live Room players cleanly', () => {
    const doc = makeTestRoomDoc();
    doc.players.plr_alice.money = 1200;
    doc.players.plr_alice.inventory = { 'poke-ball': 2 };
    doc.players.plr_bob.money = 300;

    let seq = 0;
    const rewardPatch = applyGroupRewardInRoomDoc(
      doc,
      ['plr_alice', 'plr_bob'],
      { moneyDelta: 500, tpDelta: 2, itemId: 'poke-ball', itemQty: 3 },
      () => `patch_grp_${++seq}`,
      3000,
    );

    expect(rewardPatch.affectedCount).toBe(2);
    expect(rewardPatch.affectedNames).toEqual(['Alice', 'Bob']);
    expect(rewardPatch.updatedEntries.plr_alice.money).toBe(1700);
    expect(rewardPatch.updatedEntries.plr_alice.inventory?.['poke-ball']).toBe(5);
    expect(rewardPatch.updatedEntries.plr_alice.team[0].trainingPoints).toBe(2);
    expect(rewardPatch.updatedEntries.plr_bob.money).toBe(800);
    expect(rewardPatch.updatedEntries.plr_bob.inventory?.['poke-ball']).toBe(3);
    expect(rewardPatch.updatedEntries.plr_bob.team[0].trainingPoints).toBe(2);
    // Master was not selected -> untouched
    expect(rewardPatch.updatedEntries.plr_master).toBeUndefined();

    // Negative group expense (e.g. ferry/inn fee) clamps at 0
    const expensePatch = applyGroupRewardInRoomDoc(
      doc,
      ['plr_bob'],
      { moneyDelta: -600 },
      () => 'patch_exp_1',
      3005,
    );
    expect(expensePatch.updatedEntries.plr_bob.money).toBe(0);
  });

  it('validates and builds Live Room Pokédollar and multi-quantity item transfer patches', () => {
    const doc = makeTestRoomDoc();
    doc.players.plr_alice.money = 900;
    doc.players.plr_alice.inventory = { pozione: 4 };
    doc.players.plr_bob.money = 100;
    doc.players.plr_bob.inventory = { pozione: 1 };

    const moneyOk = applyMoneyTransferInRoomDoc(
      doc,
      'plr_alice',
      'plr_bob',
      250,
      'patch_m1',
      4000,
    );
    expect(moneyOk.ok).toBe(true);
    expect(moneyOk.fromNextMoney).toBe(650);
    expect(moneyOk.toNextMoney).toBe(350);
    expect(moneyOk.firestoreFields?.['players.plr_alice.money']).toBe(650);
    expect(moneyOk.firestoreFields?.['players.plr_bob.money']).toBe(350);

    const moneyTooMuch = applyMoneyTransferInRoomDoc(
      doc,
      'plr_bob',
      'plr_alice',
      500,
    );
    expect(moneyTooMuch.ok).toBe(false);

    const itemOk = applyItemTransferInRoomDoc(
      doc,
      'plr_alice',
      'plr_bob',
      'pozione',
      4,
      'patch_i1',
      4001,
    );
    expect(itemOk.ok).toBe(true);
    expect(itemOk.fromNextInv?.pozione).toBeUndefined();
    expect(itemOk.toNextInv?.pozione).toBe(5);

    const itemFail = applyItemTransferInRoomDoc(
      doc,
      'plr_alice',
      'plr_bob',
      'pozione',
      10,
    );
    expect(itemFail.ok).toBe(false);
  });

  it('applies Master group rewards/expenses in offline local mode via useGameStore', () => {
    useGameStore.getState().resetToDefaults();
    const beforeMoney = useGameStore.getState().trainer.money;
    const beforeTp = useGameStore.getState().team[0].trainingPoints;

    applyLocalGroupReward({
      moneyDelta: 400,
      tpDelta: 2,
      itemId: 'superpozione',
      itemQty: 3,
    });

    const after = useGameStore.getState();
    expect(after.trainer.money).toBe(beforeMoney + 400);
    expect(after.trainer.inventory?.superpozione).toBe(3);
    expect(after.team[0].trainingPoints).toBe(beforeTp + 2);
    useGameStore.getState().resetToDefaults();
  });

  it('initializes and persists SceneClock in RoomDocument and local export/import JSON', () => {
    const freshRoom = buildFreshRoomDocument({
      roomCode: 'PIKA-9911',
      hostId: 'host-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'p1',
      now: 5000,
    });
    expect(freshRoom.sceneClock).toEqual(DEFAULT_SCENE_CLOCK);

    useGameStore.getState().resetToDefaults();
    useGameStore.getState().updateSceneClock({
      day: 4,
      timeOfDay: 'night',
      environment: 'cave',
      sceneCount: 9,
    });
    expect(useGameStore.getState().sceneClock).toEqual({
      day: 4,
      timeOfDay: 'night',
      environment: 'cave',
      sceneCount: 9,
    });

    const exported = useGameStore.getState().exportStateJson();
    useGameStore.getState().resetToDefaults();
    expect(useGameStore.getState().sceneClock).toEqual(DEFAULT_SCENE_CLOCK);

    const imported = useGameStore.getState().importStateJson(exported);
    expect(imported.ok).toBe(true);
    expect(useGameStore.getState().sceneClock).toEqual({
      day: 4,
      timeOfDay: 'night',
      environment: 'cave',
      sceneCount: 9,
    });
    useGameStore.getState().resetToDefaults();
  });

  it('applies Master Group Rest (Camp with optional rations & Pokémon Center) across Live Room and local store', () => {
    const doc = makeTestRoomDoc();
    doc.players.plr_alice.megaCharges = 2;
    doc.players.plr_alice.inventory = { 'cibo-pokemon': 2 };
    doc.players.plr_alice.team[0] = {
      ...doc.players.plr_alice.team[0],
      currentHp: 1,
      currentWill: 1,
      lethalDamage: 3,
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    };
    doc.players.plr_bob.megaCharges = 4;
    doc.players.plr_bob.team[0] = {
      ...doc.players.plr_bob.team[0],
      currentHp: 2,
      lethalDamage: 4,
    };

    // 1) Camp rest with ration consumption on Alice & Bob
    let seq = 0;
    const campPatch = applyGroupRestInRoomDoc(
      doc,
      ['plr_alice', 'plr_bob'],
      speciesMap,
      'videogame',
      { mode: 'camp', consumeFood: true },
      () => `patch_rest_${++seq}`,
      6000,
    );
    expect(campPatch.affectedCount).toBe(2);
    expect(campPatch.totalFoodConsumed).toBe(1);
    expect(campPatch.updatedEntries.plr_alice.inventory?.['cibo-pokemon']).toBe(1);
    // Corebook 3.0 p. 622: 8h camp rest preserves Key Stone charges (recharges on >= 24h rest)
    expect(campPatch.updatedEntries.plr_alice.megaCharges).toBe(2);
    // Corebook 3.0 natural rest (8h): +1 HP, chronic statuses preserved, unstabilized lethal damage unhealed
    expect(campPatch.updatedEntries.plr_alice.team[0].currentHp).toBe(2);
    expect(campPatch.updatedEntries.plr_alice.team[0].statuses).toEqual([
      { id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 },
    ]);
    expect(campPatch.updatedEntries.plr_alice.team[0].lethalDamage).toBe(3);
    expect(campPatch.updatedEntries.plr_bob.team[0].lethalDamage).toBe(4);
    expect(campPatch.updatedEntries.plr_master).toBeUndefined();

    // 2) Pokémon Center full medical heal clears all lethalDamage without consuming rations
    const pcPatch = applyGroupRestInRoomDoc(
      doc,
      ['plr_alice', 'plr_bob'],
      speciesMap,
      'videogame',
      { mode: 'pokecenter' },
      () => `patch_pc_${++seq}`,
      6005,
    );
    expect(pcPatch.totalFoodConsumed).toBe(0);
    expect(pcPatch.updatedEntries.plr_alice.inventory?.['cibo-pokemon']).toBe(2);
    expect(pcPatch.updatedEntries.plr_alice.team[0].lethalDamage).toBe(0);
    expect(pcPatch.updatedEntries.plr_bob.team[0].lethalDamage).toBe(0);

    // 3) Local mode Group Rest via useGameStore.applyLocalPartyRest
    useGameStore.getState().resetToDefaults();
    const firstId = useGameStore.getState().team[0].instanceId;
    useGameStore.getState().updatePokemon(firstId, (p) => ({
      ...p,
      currentHp: 1,
      lethalDamage: 3,
    }));
    const localRes = applyLocalPartyRest(speciesMap, { mode: 'pokecenter' });
    expect(localRes.foodConsumed).toBe(0);
    expect(useGameStore.getState().team[0].lethalDamage).toBe(0);
    expect(useGameStore.getState().team[0].currentHp).toBeGreaterThan(1);
    useGameStore.getState().resetToDefaults();
  });
});




describe('Master action requests', () => {
  const input = {
    kind: 'skill_check' as const,
    targetPlayerIds: ['p1', 'p2'],
    subject: 'trainer' as const,
    reason: 'Scalare la parete',
    attribute: 'strength' as const,
    skill: 'athletic' as const,
    modifier: -1,
  };

  it('creates a request with id, timestamp and empty completedBy', () => {
    const r = createMasterActionRequest(input, 1000);
    expect(r.id).toMatch(/^mreq_/);
    expect(r.createdAt).toBe(1000);
    expect(r.completedBy).toEqual([]);
    expect(r.kind).toBe('skill_check');
  });

  it('local store: send logs, complete tracks player and logs, clear closes', () => {
    useGameStore.setState({ activeMasterRequest: null });
    useGameStore.getState().clearCombatLog();
    const r = useGameStore.getState().sendMasterRequest(input);
    expect(useGameStore.getState().activeMasterRequest?.id).toBe(r.id);
    expect(useGameStore.getState().arena.combatLog[0].text).toContain('Scalare la parete');

    useGameStore.getState().completeMasterRequest('p1', 'Ash', '3 successi');
    useGameStore.getState().completeMasterRequest('p1', 'Ash', 'doppione');
    const s = useGameStore.getState();
    expect(s.activeMasterRequest?.completedBy).toEqual(['p1']);
    expect(s.arena.combatLog.filter((l) => l.text.includes('Ash')).length).toBe(1);
    expect(isMasterRequestPendingFor(s.activeMasterRequest, 'p1')).toBe(false);
    expect(isMasterRequestPendingFor(s.activeMasterRequest, 'p2')).toBe(true);
    expect(isMasterRequestPendingFor(s.activeMasterRequest, 'p3')).toBe(false);

    s.clearMasterRequest();
    expect(useGameStore.getState().activeMasterRequest).toBeNull();
  });

  it("supports 'all' targets and idempotent completion", () => {
    const r = createMasterActionRequest(
      { kind: 'switch_pokemon', action: 'switch', targetPlayerIds: 'all', subject: 'pokemon', reason: '' },
      1,
    );
    expect(isMasterRequestPendingFor(r, 'anyone')).toBe(true);
    const done = completeMasterActionRequest(r, 'x');
    expect(completeMasterActionRequest(done, 'x')).toBe(done);
  });

  it('is backward compatible with rooms lacking masterRequest', () => {
    expect(normalizeMasterRequest(undefined)).toBeNull();
    expect(normalizeMasterRequest(null)).toBeNull();
    expect(normalizeMasterRequest({ foo: 1 })).toBeNull();
    const legacy = normalizeMasterRequest({ id: 'a', kind: 'arena_reaction', subject: 'pokemon' });
    expect(legacy?.completedBy).toEqual([]);
    expect(legacy?.targetPlayerIds).toBe('all');
  });
});

describe('PC Box & MasterBattleOptions (Blocco 2.0-C)', () => {
  it('is backward compatible with legacy rooms and JSON saves lacking pcBox and MasterBattleOptions', () => {
    const legacyDoc = makeTestRoomDoc();
    delete legacyDoc.players.plr_alice.pcBox;
    delete legacyDoc.arena.allowFreeTransformations;
    delete legacyDoc.arena.dynamaxSpotActive;
    delete legacyDoc.arena.hideMoveEffectiveness;
    delete legacyDoc.arena.freePokeballs;

    const normalized = normalizeRoomDocument(legacyDoc);
    expect(normalized.players.plr_alice.pcBox).toEqual([]);
    expect(normalized.players.plr_bob.pcBox).toEqual([]);
    expect(normalized.arena.allowFreeTransformations).toBe(false);
    expect(normalized.arena.dynamaxSpotActive).toBe(false);
    expect(normalized.arena.hideMoveEffectiveness).toBe(false);
    expect(normalized.arena.freePokeballs).toBe(false);

    const normalizedArena = normalizeArenaState(undefined);
    expect(normalizedArena).toMatchObject(DEFAULT_MASTER_BATTLE_OPTIONS);
    expect(normalizeMasterBattleOptions(null)).toEqual(
      DEFAULT_MASTER_BATTLE_OPTIONS,
    );

    // Fresh room initializes pcBox: [] and MasterBattleOptions: false
    const fresh = buildFreshRoomDocument({
      roomCode: 'PIKA-1234',
      hostId: 'host-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'p_init',
      now: 1000,
    });
    expect(fresh.players['host-1'].pcBox).toEqual([]);
    expect(fresh.arena).toMatchObject(DEFAULT_MASTER_BATTLE_OPTIONS);

    // Legacy JSON import without box / pcBox
    useGameStore.getState().resetToDefaults();
    const legacyJson = JSON.stringify({
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      defenseMode: 'videogame',
      trainer: {
        name: 'Red',
        ageGroup: 'teen',
        rank: 'rookie',
        nature: 'Audace',
        concept: 'Allenatore',
        dexterity: 2,
        strength: 2,
        vitality: 2,
        insight: 2,
        throwSkill: 2,
        money: 1000,
        badges: 0,
      },
      team: [makeDummyPokemon('red-1', 'Charmander')],
      wildRoster: [],
    });
    const res = useGameStore.getState().importStateJson(legacyJson);
    expect(res.ok).toBe(true);
    expect(useGameStore.getState().box).toEqual([]);
    expect(useGameStore.getState().trainer.pcBox).toEqual([]);
    expect(useGameStore.getState().arena).toMatchObject(
      DEFAULT_MASTER_BATTLE_OPTIONS,
    );
    useGameStore.getState().resetToDefaults();
  });

  it('isolates local pcBox from Live Session via liveBackup and selectPersistedState', () => {
    useGameStore.getState().resetToDefaults();
    const localBoxMon = makeDummyPokemon('local-box-1', 'Abra');
    useGameStore.getState().addPokemonToBox(localBoxMon);

    const roomBoxMon = makeDummyPokemon('room-box-1', 'Gastly');
    const roomTeamMon = makeDummyPokemon('room-team-1', 'Haunter');

    useGameStore.getState().enterLiveSession({
      team: [roomTeamMon],
      pcBox: [roomBoxMon],
      trainerName: 'LiveAsh',
      trainerRank: 'standard',
    });

    const inLive = useGameStore.getState();
    expect(inLive.team).toEqual([roomTeamMon]);
    expect(inLive.box).toEqual([normalizePokemonInstance(roomBoxMon)]);
    expect(inLive.trainer.pcBox).toEqual([normalizePokemonInstance(roomBoxMon)]);

    const persisted = selectPersistedState(inLive);
    expect(persisted.box).toEqual([localBoxMon]);

    useGameStore.getState().exitLiveSession();
    const afterExit = useGameStore.getState();
    expect(afterExit.box).toEqual([localBoxMon]);
    expect(afterExit.liveBackup).toBeNull();
    useGameStore.getState().resetToDefaults();
  });

  it('routes caught/obtained Pokémon to team (< 6) or pcBox (>= 6) in helpers, RoomDoc, and store', () => {
    const fiveTeam = Array.from({ length: 5 }, (_, i) =>
      makeDummyPokemon(`t-${i}`, `Mon ${i}`),
    );
    const sixth = makeDummyPokemon('t-5', 'Mon 5');
    const seventh = makeDummyPokemon('t-6', 'Mon 6');

    const resTeam = addCaughtOrObtainedPokemonToLists(fiveTeam, [], sixth);
    expect(resTeam.destination).toBe('added_to_team');
    expect(resTeam.team).toHaveLength(6);
    expect(resTeam.pcBox).toHaveLength(0);

    const resPc = addCaughtOrObtainedPokemonToLists(resTeam.team, [], seventh);
    expect(resPc.destination).toBe('sent_to_pc');
    expect(resPc.team).toHaveLength(6);
    expect(resPc.pcBox.map((p) => p.instanceId)).toEqual(['t-6']);

    // RoomDocument helper
    const doc = makeTestRoomDoc();
    doc.players.plr_alice.team = resTeam.team;
    const roomRes = applyCaughtPokemonInRoomDoc(
      doc,
      'plr_alice',
      seventh,
      'patch_catch_1',
      5000,
    );
    expect(roomRes.ok).toBe(true);
    expect(roomRes.destination).toBe('sent_to_pc');
    expect(roomRes.updatedEntry?.pcBox?.map((p) => p.instanceId)).toEqual([
      't-6',
    ]);

    // Local store action
    useGameStore.getState().resetToDefaults();
    const storeRes1 = addCaughtOrObtainedPokemon(
      makeDummyPokemon('store-3', 'Pichu'),
    );
    expect(storeRes1.destination).toBe('added_to_team');
    while (useGameStore.getState().team.length < 6) {
      addCaughtOrObtainedPokemon(
        makeDummyPokemon(
          `fill-${useGameStore.getState().team.length}`,
          'Fill',
        ),
      );
    }
    const storeRes7 = addCaughtOrObtainedPokemon(
      makeDummyPokemon('store-7', 'Vulpix'),
    );
    expect(storeRes7.destination).toBe('sent_to_pc');
    expect(
      useGameStore.getState().box.some((p) => p.instanceId === 'store-7'),
    ).toBe(true);
    useGameStore.getState().resetToDefaults();
  });

  it('supports deposit (with team.length === 1 guard), withdraw, swap, update and remove in store and RoomDoc', () => {
    useGameStore.getState().resetToDefaults();
    const store = useGameStore.getState();
    const firstId = store.team[0].instanceId;
    const secondId = store.team[1].instanceId;

    // Deposit second Pokémon -> succeeds (team drops from 2 to 1)
    const depOk = depositPokemonToPcBox(secondId);
    expect(depOk.ok).toBe(true);
    expect(useGameStore.getState().team).toHaveLength(1);
    expect(useGameStore.getState().box.map((p) => p.instanceId)).toEqual([
      secondId,
    ]);

    // Guard: cannot deposit the last active Pokémon (team.length === 1)
    const depBlocked = depositPokemonToPcBox(firstId);
    expect(depBlocked.ok).toBe(false);
    expect(depBlocked.reason).toBeTruthy();
    expect(useGameStore.getState().team).toHaveLength(1);

    // Swap team[0] <-> box[0] atomically
    const swapRes = swapTeamAndPcBox(firstId, secondId);
    expect(swapRes.ok).toBe(true);
    expect(useGameStore.getState().team.map((p) => p.instanceId)).toEqual([
      secondId,
    ]);
    expect(useGameStore.getState().box.map((p) => p.instanceId)).toEqual([
      firstId,
    ]);

    // Update & remove in Box
    useGameStore.setState((state) => {
      const nextBox = updatePokemonInPcBox(state.box, firstId, {
        nickname: 'Bulba Box',
      });
      return {
        box: nextBox,
        trainer: { ...state.trainer, pcBox: nextBox },
      };
    });
    expect(useGameStore.getState().box[0].nickname).toBe('Bulba Box');

    // Withdraw back to team
    const wdOk = withdrawPokemonFromPcBox(firstId);
    expect(wdOk.ok).toBe(true);
    expect(useGameStore.getState().team).toHaveLength(2);
    expect(useGameStore.getState().box).toHaveLength(0);

    // RoomDoc helpers: deposit guard, swap, update, remove, withdraw
    const doc = makeTestRoomDoc();
    const roomDepBlocked = applyDepositPokemonInRoomDoc(
      doc,
      'plr_alice',
      'starter-bulbasaur',
    );
    expect(roomDepBlocked.ok).toBe(false);

    doc.players.plr_alice.pcBox = [makeDummyPokemon('pc-1', 'Eevee')];
    const roomSwap = applySwapTeamPcBoxInRoomDoc(
      doc,
      'plr_alice',
      'starter-bulbasaur',
      'pc-1',
      'patch_sw',
      2000,
    );
    expect(roomSwap.ok).toBe(true);
    expect(roomSwap.updatedEntry?.team.map((p) => p.instanceId)).toEqual([
      'pc-1',
    ]);
    expect(roomSwap.updatedEntry?.pcBox?.map((p) => p.instanceId)).toEqual([
      'starter-bulbasaur',
    ]);

    doc.players.plr_alice = roomSwap.updatedEntry!;
    const roomUpd = applyUpdatePcBoxPokemonInRoomDoc(
      doc,
      'plr_alice',
      'starter-bulbasaur',
      { nickname: 'Renamed' },
    );
    expect(roomUpd.ok).toBe(true);
    expect(roomUpd.updatedEntry?.pcBox?.[0].nickname).toBe('Renamed');

    const roomWd = applyWithdrawPokemonInRoomDoc(
      doc,
      'plr_alice',
      'starter-bulbasaur',
    );
    expect(roomWd.ok).toBe(true);
    expect(roomWd.updatedEntry?.team).toHaveLength(2);
    expect(roomWd.updatedEntry?.pcBox).toHaveLength(0);

    const roomRem = applyRemovePcBoxPokemonInRoomDoc(
      doc,
      'plr_alice',
      'starter-bulbasaur',
    );
    expect(roomRem.ok).toBe(true);
    expect(roomRem.updatedEntry?.pcBox).toEqual([]);

    useGameStore.getState().resetToDefaults();
  });

  it('updates MasterBattleOptions in local store and preserves false while stripping undefined for Firestore', () => {
    useGameStore.getState().resetToDefaults();
    expect(useGameStore.getState().arena).toMatchObject(
      DEFAULT_MASTER_BATTLE_OPTIONS,
    );

    useGameStore.getState().patchMasterBattleOptions({
      allowFreeTransformations: true,
      freePokeballs: true,
    });
    expect(useGameStore.getState().arena.allowFreeTransformations).toBe(true);
    expect(useGameStore.getState().arena.dynamaxSpotActive).toBe(false);
    expect(useGameStore.getState().arena.hideMoveEffectiveness).toBe(false);
    expect(useGameStore.getState().arena.freePokeballs).toBe(true);

    const fields = buildMasterBattleOptionsFirestoreFields({
      allowFreeTransformations: false,
      dynamaxSpotActive: true,
      hideMoveEffectiveness: undefined,
      freePokeballs: undefined,
    });
    expect(fields).toEqual({
      'arena.allowFreeTransformations': false,
      'arena.dynamaxSpotActive': true,
    });
    expect('arena.hideMoveEffectiveness' in fields).toBe(false);
    expect('arena.freePokeballs' in fields).toBe(false);

    const doc = makeTestRoomDoc();
    doc.players.plr_alice.team.push(makeDummyPokemon('extra-1', 'Charmander'));
    const dep = applyDepositPokemonInRoomDoc(doc, 'plr_alice', 'extra-1');
    const sanitized = stripUndefined(dep.firestoreFields);
    expect(sanitized).toBeDefined();
    const pcBox = sanitized?.['players.plr_alice.pcBox'] as
      | PokemonInstance[]
      | undefined;
    expect(pcBox?.[0]?.instanceId).toBe('extra-1');

    useGameStore.getState().resetToDefaults();
  });
});

describe('TurnTracker & PendingReaction (Blocco 2.1-B)', () => {
  it('is backward compatible with legacy RoomDocument and ArenaState lacking turnTracker and pendingReaction', () => {
    const legacyDoc = makeTestRoomDoc();
    delete legacyDoc.arena.turnTracker;
    delete legacyDoc.arena.pendingReaction;
    legacyDoc.arena.round = 3;

    const normalizedDoc = normalizeRoomDocument(legacyDoc);
    expect(normalizedDoc.arena.turnTracker).toEqual({
      active: false,
      freeplayPaused: false,
      round: 3,
      activeTurnRefId: null,
      entries: [],
    });
    expect(normalizedDoc.arena.pendingReaction).toBeNull();

    const normalizedArena = normalizeArenaState({ round: 2 });
    expect(normalizedArena.turnTracker).toEqual(createDefaultTurnTracker(2));
    expect(normalizedArena.pendingReaction).toBeNull();

    const fresh = buildFreshRoomDocument({
      roomCode: 'PIKA-2100',
      hostId: 'host-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'p_init',
      now: 1000,
    });
    expect(fresh.arena.turnTracker).toEqual(createDefaultTurnTracker(1));
    expect(fresh.arena.pendingReaction).toBeNull();

    expect(normalizeTurnTracker(null, 4)).toEqual(createDefaultTurnTracker(4));
    expect(normalizePendingReaction(undefined)).toBeNull();
    expect(normalizePendingReaction({ id: 'only-id' })).toBeNull();
  });

  it('keeps TurnTrackerState and PendingReactionPrompt free of undefined fields under stripUndefined', () => {
    const tracker = normalizeTurnTracker({
      active: true,
      freeplayPaused: false,
      round: 2,
      activeTurnRefId: 'plr_alice:starter-bulbasaur',
      entries: [
        {
          refId: 'plr_alice:starter-bulbasaur',
          ownerId: undefined,
          displayName: 'Bulba Alice',
          side: 'players',
          baseInitiative: 4,
          initiativeDie: 3,
          initiativeTotal: 7,
          actionsUsed: 1,
          switchesUsedThisRound: undefined,
          turnCompleted: false,
          delayed: undefined,
        },
      ],
    });

    expect('ownerId' in tracker.entries[0]).toBe(false);
    const cleanedTracker = stripUndefined(tracker);
    expect(cleanedTracker).toEqual(tracker);
    expect(JSON.stringify(cleanedTracker)).not.toContain('undefined');

    const prompt = createPendingReactionPrompt(
      {
        attackerRefId: 'plr_alice:starter-bulbasaur',
        attackerName: 'Bulba Alice',
        defenderRefId: 'wild:wild-rattata',
        defenderName: 'Rattata',
        moveId: 'vine-whip',
        moveName: 'Frustata',
        accuracySuccesses: 2,
      },
      5000,
    );
    expect('defenderOwnerId' in prompt).toBe(false);
    expect('resolvedChoice' in prompt).toBe(false);
    expect('resolvedSummary' in prompt).toBe(false);
    expect(stripUndefined(prompt)).toEqual(prompt);
  });

  it('isolates local turnTracker and pendingReaction from Live Session via liveBackup and selectPersistedState', () => {
    useGameStore.getState().resetToDefaults();
    const localTracker = {
      active: true,
      freeplayPaused: true,
      round: 3,
      activeTurnRefId: 'starter-bulbasaur',
      entries: [
        {
          refId: 'starter-bulbasaur',
          displayName: 'Bulbasaur',
          side: 'players' as const,
          baseInitiative: 3,
          initiativeDie: 4,
          initiativeTotal: 7,
          actionsUsed: 2,
          switchesUsedThisRound: 0,
          turnCompleted: false,
          delayed: false,
        },
      ],
    };
    const localPrompt = createPendingReactionPrompt(
      {
        attackerRefId: 'starter-bulbasaur',
        attackerName: 'Bulbasaur',
        defenderRefId: 'wild-pidgey-initial',
        defenderName: 'Pidgey',
        moveId: 'tackle',
        moveName: 'Azione',
        accuracySuccesses: 2,
      },
      1000,
    );

    useGameStore.getState().setArenaTurnTracker(localTracker);
    useGameStore.getState().setArenaPendingReaction(localPrompt);

    useGameStore.getState().enterLiveSession({
      team: [makeDummyPokemon('live-1', 'Pikachu')],
      trainerName: 'LiveAsh',
      trainerRank: 'standard',
    });

    const inLive = useGameStore.getState();
    expect(inLive.arena.turnTracker).toEqual(createDefaultTurnTracker(1));
    expect(inLive.arena.pendingReaction).toBeNull();

    const persisted = selectPersistedState(inLive);
    expect(persisted.arena.turnTracker).toEqual(
      normalizeTurnTracker(localTracker, localTracker.round),
    );
    expect(persisted.arena.pendingReaction).toEqual(localPrompt);

    // Mutate live state, then exitLiveSession -> local state is restored
    useGameStore.getState().toggleArenaFreeplayPause(true);
    expect(useGameStore.getState().arena.turnTracker?.freeplayPaused).toBe(true);

    useGameStore.getState().exitLiveSession();
    const afterExit = useGameStore.getState();
    expect(afterExit.arena.turnTracker).toEqual(
      normalizeTurnTracker(localTracker, localTracker.round),
    );
    expect(afterExit.arena.pendingReaction).toEqual(localPrompt);
    expect(afterExit.liveBackup).toBeNull();

    // Atomic selection + resetArenaEncounter
    useGameStore.getState().applyTurnSelectionToArena({
      tracker: localTracker,
      round: 4,
      attackerId: 'starter-pikachu',
      defenderId: 'wild-pidgey-initial',
      attackerActionNumber: 3,
      defenderActionNumber: 2,
      clearPendingReaction: true,
    });
    const afterApply = useGameStore.getState().arena;
    expect(afterApply.round).toBe(4);
    expect(afterApply.attackerId).toBe('starter-pikachu');
    expect(afterApply.attackerActionNumber).toBe(3);
    expect(afterApply.defenderActionNumber).toBe(2);
    expect(afterApply.pendingReaction).toBeNull();

    useGameStore.getState().resetArenaEncounter();
    expect(useGameStore.getState().arena.turnTracker).toEqual(
      createDefaultTurnTracker(1),
    );
    expect(useGameStore.getState().arena.pendingReaction).toBeNull();
    useGameStore.getState().resetToDefaults();
  });

  it('creates and idempotently resolves PendingReactionPrompt with combat log formatting', () => {
    const prompt = createPendingReactionPrompt(
      {
        attackerRefId: 'plr_alice:starter-bulbasaur',
        attackerName: 'Bulba Alice',
        defenderRefId: 'plr_bob:starter-pikachu',
        defenderOwnerId: 'plr_bob',
        defenderName: 'Sparky',
        moveId: 'vine-whip',
        moveName: 'Frustata',
        accuracySuccesses: 3,
      },
      7000,
    );
    expect(prompt.id).toMatch(/^react_/);
    expect(prompt.status).toBe('pending');
    expect(formatPendingReactionPromptLog(prompt)).toContain('Frustata');

    const resolved = resolvePendingReactionPrompt(prompt, {
      choice: 'dodge',
      summary: 'Schivato con 4 successi',
    });
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolvedChoice).toBe('dodge');
    expect(resolved.resolvedSummary).toBe('Schivato con 4 successi');
    expect(formatPendingReactionResolutionLog(resolved)).toContain('Schivata');

    // Second resolution is a no-op (idempotent)
    const second = resolvePendingReactionPrompt(resolved, {
      status: 'dismissed',
      choice: 'take_hit',
      summary: 'Altro esito',
    });
    expect(second).toBe(resolved);

    expect(formatTurnTrackerLog({ event: 'roll', round: 2, actorName: 'Sparky' })).toContain('Round 2');
    expect(formatTurnTrackerLog({ event: 'freeplay', paused: true })).toContain('Gioco libero');
  });
});

describe('Blocco 2.2-B: normalizzazione, transazioni atomiche e store locale', () => {
  function makeNpcFixture(): NpcTrainer {
    return {
      id: 'npc_ross',
      name: 'Capopalestra Ross',
      title: 'Esperto Fuoco',
      rank: 'standard',
      team: [
        makeDummyPokemon('npc-mon-1', 'Growlithe', 6, true),
        {
          ...makeDummyPokemon('npc-mon-2', 'Vulpix', 5, true),
          abilityId: 'siccita',
          flinched: true,
          trappedRounds: 2,
          chargingMove: {
            moveId: 'solar-beam',
            moveNameIt: 'Solarraggio',
            startedRound: 1,
          },
          outOfRange: {
            moveId: 'dig',
            moveNameIt: 'Fossa',
            zone: 'underground',
            startedRound: 2,
          },
        },
      ],
    };
  }

  function makeEntryPrompt(
    overrides: Partial<PendingEntryAbilityPrompt> = {},
  ): PendingEntryAbilityPrompt {
    return {
      id: 'entry-siccita-npc-mon-2',
      combatantRefId: 'wild:npc-mon-2',
      pokemonId: 'npc-mon-2',
      pokemonName: 'Vulpix',
      side: 'defender',
      abilityId: 'siccita',
      abilityNameIt: 'Siccità',
      effectKind: 'weather',
      weather: 'sunny',
      weatherRounds: 5,
      summaryIt: 'Attiva Sole per 5 round.',
      ...overrides,
    };
  }

  it('normalizes legacy PokemonInstance, TurnTracker trainer slots, ArenaState fields and strips undefined', () => {
    const legacyMon = makeDummyPokemon('leg-1', 'Legacy');
    const normMon = normalizePokemonInstance(legacyMon);
    expect(normMon.chargingMove).toBeNull();
    expect(normMon.outOfRange).toBeNull();

    const invalidMon = normalizePokemonInstance({
      ...legacyMon,
      chargingMove: { moveId: '', moveNameIt: 'Bad', startedRound: 1 },
      outOfRange: {
        moveId: 'fly',
        moveNameIt: 'Volo',
        zone: 'invalid-zone' as 'sky',
        startedRound: 1,
      },
    });
    expect(invalidMon.chargingMove).toBeNull();
    expect(invalidMon.outOfRange).toBeNull();

    const tracker = normalizeTurnTracker(
      {
        active: true,
        round: 2,
        entries: [
          { refId: 'plr_alice:starter-bulbasaur', displayName: 'Bulba' },
          {
            refId: 'trainer:plr_alice',
            displayName: 'Alice',
            entityKind: 'trainer',
            trainerId: 'plr_alice',
            side: 'players',
          },
        ],
      },
      2,
    );
    expect(tracker.entries[0].entityKind).toBe('pokemon');
    expect(tracker.entries[0].trainerId).toBeUndefined();
    expect(tracker.entries[1].entityKind).toBe('trainer');
    expect(tracker.entries[1].trainerId).toBe('plr_alice');

    const arena = normalizeArenaState({ round: 1 });
    expect(arena.activeNpcTrainerId).toBeNull();
    expect(arena.pendingEntryAbilities).toEqual([]);

    const stripped = stripUndefined({
      arena,
      pokemon: normMon,
      tracker,
    });
    expect(JSON.stringify(stripped)).not.toContain('undefined');

    // LiveSessionBackup isolation for activeNpcTrainerId & pendingEntryAbilities
    useGameStore.getState().resetToDefaults();
    const prompt = makeEntryPrompt();
    enqueueEntryAbilityPrompts([prompt, prompt]);
    expect(useGameStore.getState().arena.pendingEntryAbilities).toHaveLength(1);
    useGameStore.getState().enterLiveSession({
      team: [makeDummyPokemon('live-mon', 'Pikachu')],
      trainerName: 'LiveUser',
      trainerRank: 'rookie',
    });
    expect(useGameStore.getState().arena.pendingEntryAbilities).toEqual([]);
    expect(useGameStore.getState().arena.activeNpcTrainerId).toBeNull();
    const persisted = selectPersistedState(useGameStore.getState());
    expect(persisted.arena.pendingEntryAbilities).toHaveLength(1);
    useGameStore.getState().exitLiveSession();
    expect(useGameStore.getState().arena.pendingEntryAbilities).toHaveLength(1);
    useGameStore.getState().resetToDefaults();
  });

  it('commits combat hit resolution atomically across players, wildRoster, and npcRoster and clears pendingReaction', () => {
    const npc = makeNpcFixture();
    const roomDoc = makeTestRoomDoc();
    roomDoc.npcRoster = [npc];
    roomDoc.wildRoster = [makeDummyPokemon('npc-mon-1', 'Growlithe', 6, true)];
    roomDoc.arena.pendingReaction = createPendingReactionPrompt(
      {
        attackerRefId: 'plr_alice:starter-bulbasaur',
        attackerName: 'Bulba',
        defenderRefId: 'wild:npc-mon-1',
        defenderName: 'Growlithe',
        moveId: 'giga-drain',
        moveName: 'Gigassorbimento',
        accuracySuccesses: 2,
      },
      1000,
    );

    const updatedAttacker: PokemonInstance = {
      ...roomDoc.players.plr_alice.team[0],
      currentHp: 5, // healed / recoil adjusted
      chargingMove: null,
    };
    const updatedDefender: PokemonInstance = {
      ...npc.team[0],
      currentHp: 0, // KO
    };

    const res = applyCombatHitResolutionInRoomDoc(
      roomDoc,
      {
        attackerPokemon: updatedAttacker,
        defenderPokemon: updatedDefender,
        clearPendingReaction: true,
        logEntries: [
          {
            id: 'log-1',
            timestamp: '10:00:00',
            round: 1,
            kind: 'damage',
            text: 'Growlithe va KO!',
          },
        ],
      },
      'patch_hit_1',
      2000,
    );

    expect(res.nextArena.pendingReaction).toBeNull();
    expect(res.nextArena.combatLog[0].text).toBe('Growlithe va KO!');
    expect(
      (res.firestoreFields['players.plr_alice.team'] as PokemonInstance[])[0]
        .currentHp,
    ).toBe(5);
    expect(
      (res.firestoreFields.wildRoster as PokemonInstance[])[0].currentHp,
    ).toBe(0);
    const updatedNpc = (res.firestoreFields.npcRoster as NpcTrainer[])[0];
    expect(updatedNpc.team[0].currentHp).toBe(0);
    expect(getAliveNpcTeamPokemon(updatedNpc).map((p) => p.instanceId)).toEqual([
      'npc-mon-2',
    ]);
    expect(() => stripUndefined(res.firestoreFields)).not.toThrow();
  });

  it('manages pendingEntryAbilities queue: enqueue dedupe, dismiss, weather/terrain/intimidate apply', () => {
    const roomDoc = makeTestRoomDoc();
    const weatherPrompt = makeEntryPrompt();
    const terrainPrompt = makeEntryPrompt({
      id: 'entry-erbogenesi-1',
      combatantRefId: 'plr_alice:starter-bulbasaur',
      pokemonId: 'starter-bulbasaur',
      pokemonName: 'Bulbasaur',
      side: 'attacker',
      abilityId: 'erbogenesi',
      abilityNameIt: 'Erbogenesi',
      effectKind: 'terrain',
      terrain: 'grassy',
      terrainRounds: 5,
      weather: undefined,
      weatherRounds: undefined,
    });
    const intimidatePrompt = makeEntryPrompt({
      id: 'entry-prepotenza-1',
      combatantRefId: 'wild:wild-rattata',
      pokemonId: 'wild-rattata',
      pokemonName: 'Rattata',
      side: 'defender',
      abilityId: 'prepotenza',
      abilityNameIt: 'Prepotenza',
      effectKind: 'intimidate',
      weather: undefined,
      weatherRounds: undefined,
    });

    const enq = applyEnqueueEntryAbilityPromptsInRoomDoc(roomDoc, [
      weatherPrompt,
      weatherPrompt, // duplicate ignored
      terrainPrompt,
      intimidatePrompt,
    ]);
    expect(enq.nextQueue).toHaveLength(3);
    expect(normalizePendingEntryAbilities(enq.nextQueue)).toHaveLength(3);

    roomDoc.arena.pendingEntryAbilities = enq.nextQueue;

    // Apply weather
    const weatherRes = applyEntryAbilityPromptInRoomDoc(
      roomDoc,
      weatherPrompt.id,
      undefined,
      3000,
    );
    expect(weatherRes.applied).toBe(true);
    expect(weatherRes.nextWeather).toBe('sunny');
    expect(weatherRes.nextArena.pendingEntryAbilities).toHaveLength(2);
    roomDoc.arena = weatherRes.nextArena;
    roomDoc.weather = weatherRes.nextWeather;

    // Apply terrain
    const terrainRes = applyEntryAbilityPromptInRoomDoc(
      roomDoc,
      terrainPrompt.id,
      undefined,
      3100,
    );
    expect(terrainRes.applied).toBe(true);
    expect(terrainRes.nextArena.battlefield?.terrain).toBe('grassy');
    roomDoc.arena = terrainRes.nextArena;

    // Apply intimidate (non-stacking -1 Forza on attacker)
    const intRes = applyEntryAbilityPromptInRoomDoc(
      roomDoc,
      intimidatePrompt.id,
      { isTargetImmuneToIntimidate: false },
      3200,
    );
    expect(intRes.applied).toBe(true);
    expect(intRes.nextArena.attackerModifiers.strength).toBe(-1);
    expect(intRes.nextArena.pendingEntryAbilities).toHaveLength(0);

    // Dismiss removes target prompt cleanly
    roomDoc.arena.pendingEntryAbilities = [weatherPrompt, terrainPrompt];
    const dismissRes = applyDismissEntryAbilityPromptInRoomDoc(
      roomDoc,
      weatherPrompt.id,
    );
    expect(dismissRes.nextQueue.map((p) => p.id)).toEqual([terrainPrompt.id]);
  });

  it('deploys NPC replacement atomically and completes battle preserving HP and persistent statuses', () => {
    const npc = makeNpcFixture();
    const roomDoc = makeTestRoomDoc();
    roomDoc.npcRoster = [npc];
    roomDoc.wildRoster = [makeDummyPokemon('npc-mon-1', 'Growlithe', 0, true)];
    roomDoc.arena.defenderId = 'wild:npc-mon-1';
    roomDoc.arena.defenderModifiers = { strength: 2, defense: -1 };
    roomDoc.arena.turnTracker = {
      active: true,
      freeplayPaused: false,
      round: 2,
      activeTurnRefId: 'wild:npc-mon-1',
      entries: [
        {
          refId: 'wild:npc-mon-1',
          displayName: 'Growlithe',
          side: 'foes',
          baseInitiative: 4,
          initiativeDie: 3,
          initiativeTotal: 7,
          actionsUsed: 1,
          turnCompleted: false,
          entityKind: 'pokemon',
        },
      ],
    };

    const deployRes = deployNpcReplacementInRoomDoc(
      roomDoc,
      {
        npcTrainerId: npc.id,
        nextPokemonId: 'npc-mon-2',
        slot: 'defender',
        replacedCombatantRefId: 'wild:npc-mon-1',
        entryAbilityPrompt: makeEntryPrompt(),
      },
      'patch_deploy_1',
      4000,
    );

    expect(deployRes.ok).toBe(true);
    expect(deployRes.nextArena?.activeNpcTrainerId).toBe(npc.id);
    expect(deployRes.nextArena?.defenderId).toBe('wild:npc-mon-2');
    expect(deployRes.nextArena?.defenderModifiers).toEqual({});
    expect(deployRes.nextArena?.turnTracker?.activeTurnRefId).toBe(
      'wild:npc-mon-2',
    );
    expect(deployRes.nextArena?.pendingEntryAbilities).toHaveLength(1);
    expect(deployRes.nextPokemon?.chargingMove).toBeNull();
    expect(deployRes.nextPokemon?.outOfRange).toBeNull();
    expect(deployRes.nextPokemon?.flinched).toBe(false);

    // Prepare battle end state with persistent status, lethalDamage, reduced HP/Will
    const battleDoc = normalizeRoomDocument({
      ...roomDoc,
      weather: 'sandstorm',
      arena: {
        ...deployRes.nextArena!,
        battlefield: {
          terrain: 'electric',
          attackerHazards: ['stealth-rock'],
          defenderHazards: ['spikes'],
          attackerScreens: ['reflect'],
          defenderScreens: ['light-screen'],
        },
      },
    });
    battleDoc.players.plr_alice.money = 1000;
    battleDoc.players.plr_alice.team[0] = {
      ...battleDoc.players.plr_alice.team[0],
      currentHp: 2,
      currentWill: 1,
      lethalDamage: 1,
      trainingPoints: 1,
      flinched: true,
      trappedRounds: 3,
      choiceLockedMoveId: 'tackle',
      chargingMove: {
        moveId: 'solar-beam',
        moveNameIt: 'Solarraggio',
        startedRound: 2,
      },
      statuses: [{ id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 }],
    };

    const endRes = completeBattleWithRewardsInRoomDoc(
      battleDoc,
      {
        grantRewards: true,
        moneyDelta: 500,
        trainingPointsDelta: 2,
        grantVictory: true,
        targetPlayerIds: ['plr_alice'],
        participantPokemonIds: ['starter-bulbasaur'],
        cleanArena: true,
      },
      () => 'patch_end_1',
      5000,
    );

    expect(endRes.nextWeather).toBe('none');
    expect(endRes.nextArena.turnTracker).toEqual(createDefaultTurnTracker(1));
    expect(endRes.nextArena.pendingReaction).toBeNull();
    expect(endRes.nextArena.pendingEntryAbilities).toEqual([]);
    expect(endRes.nextArena.activeNpcTrainerId).toBeNull();
    expect(endRes.nextArena.battlefield?.terrain).toBe('none');
    expect(endRes.nextArena.battlefield?.attackerScreens).toEqual([]);
    expect(endRes.nextArena.battlefield?.defenderHazards).toEqual([]);
    expect(endRes.firestoreFields['players.plr_alice.money']).toBe(1500);

    const afterMon = (
      endRes.firestoreFields['players.plr_alice.team'] as PokemonInstance[]
    )[0];
    expect(afterMon.trainingPoints).toBe(3);
    // Transient flags cleared via delete (P2-M15 Firestore-safe)
    expect(afterMon.flinched).toBeUndefined();
    expect(afterMon.trappedRounds).toBeUndefined();
    expect(afterMon.choiceLockedMoveId).toBeUndefined();
    expect(afterMon.chargingMove).toBeUndefined();
    expect(afterMon.outOfRange).toBeUndefined();
    // Persistent HP, Will, lethalDamage, statuses preserved!
    expect(afterMon.currentHp).toBe(2);
    expect(afterMon.currentWill).toBe(1);
    expect(afterMon.lethalDamage).toBe(1);
    expect(afterMon.statuses).toEqual([
      { id: 'burn1', roundsElapsed: 2, treatmentSuccesses: 0 },
    ]);
  });
});

function hasUndefinedDeep(value: unknown): boolean {
  if (value === undefined) return true;
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((v) => hasUndefinedDeep(v));
  return Object.values(value as Record<string, unknown>).some((v) =>
    hasUndefinedDeep(v),
  );
}

describe('alpha-2.3.S Blocco D - Store & Transazioni Live Mosse, Abilità e Oggetti', () => {
  const mkMon = (overrides: Partial<PokemonInstance> = {}): PokemonInstance =>
    normalizePokemonInstance({
      instanceId: 'mon-a',
      speciesId: 'bulbasaur',
      nickname: 'Bulba',
      rank: 'starter',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      skills: {
        brawl: 1,
        channel: 1,
        clash: 1,
        evasion: 1,
        alert: 1,
        athletic: 1,
        nature: 1,
        stealth: 1,
      },
      currentHp: 6,
      currentWill: 3,
      lethalDamage: 0,
      statuses: [],
      knownMoveIds: ['tackle'],
      abilityId: 'overgrow',
      trainingPoints: 0,
      loyalty: 2,
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      nature: 'Docile',
      happiness: 2,
      ...overrides,
    });

  const mkDoc = (
    attacker: PokemonInstance,
    defender: PokemonInstance,
    inventory: Record<string, number> = {},
  ): RoomDocument => {
    const base = buildFreshRoomDocument({
      roomCode: 'BLCKD1',
      hostId: 'plr_master',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init_master',
      now: 1000,
    });
    return normalizeRoomDocument({
      ...base,
      wildRoster: [defender],
      players: {
        ...base.players,
        plr_alice: {
          playerId: 'plr_alice',
          trainerName: 'Alice',
          trainerRank: 'starter',
          role: 'player',
          team: [attacker],
          pcBox: [],
          money: 500,
          inventory,
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init_alice',
        },
      },
      arena: {
        ...base.arena,
        attackerId: makeCombatantRef('plr_alice', attacker.instanceId),
        defenderId: makeCombatantRef('wild', defender.instanceId),
      },
    });
  };

  it('applica Privazione senza rimuovere heldItem e consuma Palloncino / Vulneropolizza / Erbachiara senza chiavi undefined', () => {
    const knockOffMove = {
      id: 'privazione',
      nameIt: 'Privazione',
      type: 'Dark',
      category: 'Physical',
      power: 2,
      accuracyAttr: 'dexterity',
      accuracySkill: 'brawl',
      damageAttr: 'strength',
      effectIt: '',
      target: 'foe',
    } as unknown as MoveData;

    const atk = mkMon({
      instanceId: 'atk-1',
      nickname: 'Weavile',
      heldItem: 'erbachiara',
      currentHp: 8,
    });
    const defKnock = mkMon({
      instanceId: 'def-knock',
      nickname: 'Snorlax',
      heldItem: 'avanzi',
      currentHp: 7,
    });

    const doc1 = mkDoc(atk, defKnock);
    const res1 = applyCombatHitResolutionInRoomDoc(
      doc1,
      {
        attackerPokemon: atk,
        defenderPokemon: defKnock,
        move: knockOffMove,
        netDamage: 3,
        damageResult: { knockOffDefenderItem: true },
        postMoveEffects: { attackerStatChanges: { defense: -1 } },
      },
      'patch_knock',
      2000,
    );

    const updatedAtk1 = (
      res1.firestoreFields['players.plr_alice.team'] as PokemonInstance[]
    )[0];
    const updatedDef1 = (res1.firestoreFields.wildRoster as PokemonInstance[])[0];

    expect(updatedDef1.itemKnockedOff).toBe(true);
    expect(updatedDef1.heldItem).toBe('avanzi');
    expect(updatedDef1.lastDamageTakenThisRound).toEqual({
      amount: 3,
      category: 'physical',
      attackerId: 'atk-1',
    });
    // Gettaguscio / self-debuff + Erbachiara sull'attaccante
    expect(updatedAtk1.heldItem).toBeUndefined();
    expect(updatedAtk1.itemConsumedInBattle).toBe(true);
    expect(res1.nextArena.attackerModifiers.defense ?? 0).toBe(0);
    expect(hasUndefinedDeep(res1.firestoreFields)).toBe(false);

    // Palloncino + Vulneropolizza sul difensore
    const defBalloon = mkMon({
      instanceId: 'def-bal',
      nickname: 'Heatran',
      heldItem: 'palloncino',
      currentHp: 8,
    });
    const resBal = applyCombatHitResolutionInRoomDoc(
      mkDoc(atk, defBalloon),
      {
        attackerPokemon: atk,
        defenderPokemon: defBalloon,
        netDamage: 2,
        damageResult: { popDefenderAirBalloon: true },
      },
      'patch_bal',
      2100,
    );
    const afterBal = (resBal.firestoreFields.wildRoster as PokemonInstance[])[0];
    expect(afterBal.heldItem).toBeUndefined();
    expect(afterBal.itemConsumedInBattle).toBe(true);
    expect(hasUndefinedDeep(resBal.firestoreFields)).toBe(false);

    const defWp = mkMon({
      instanceId: 'def-wp',
      nickname: 'Tyranitar',
      heldItem: 'vulneropolizza',
      currentHp: 8,
    });
    const resWp = applyCombatHitResolutionInRoomDoc(
      mkDoc(atk, defWp),
      {
        attackerPokemon: atk,
        defenderPokemon: defWp,
        netDamage: 2,
        damageResult: { consumeDefenderWeaknessPolicy: true },
      },
      'patch_wp',
      2200,
    );
    const afterWp = (resWp.firestoreFields.wildRoster as PokemonInstance[])[0];
    expect(afterWp.heldItem).toBeUndefined();
    expect(afterWp.itemConsumedInBattle).toBe(true);
    expect(resWp.nextArena.defenderModifiers.strength).toBe(1);
    expect(resWp.nextArena.defenderModifiers.special).toBe(1);
    expect(hasUndefinedDeep(resWp.firestoreFields)).toBe(false);
  });

  it('gestisce Blindospecchio, Rapigiro, Ventoincoda (+Vento Propizio), Parassiseme e segnale Fuggifuggi', () => {
    const atk = mkMon({
      instanceId: 'atk-bird',
      nickname: 'Kilowattrel',
      abilityId: 'vento-propizio',
      trappedRounds: 3,
      isSeeded: true,
      currentHp: 8,
    });
    const def = mkMon({
      instanceId: 'def-mirror',
      nickname: 'Corviknight',
      abilityId: 'blindospecchio',
      currentHp: 4,
    });
    const doc = mkDoc(atk, def);
    doc.arena.battlefield = {
      terrain: 'none',
      attackerHazards: ['stealth-rock'],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
    };

    const res = applyCombatHitResolutionInRoomDoc(
      doc,
      {
        attackerPokemon: atk,
        defenderPokemon: def,
        defenderStatChanges: { defense: -1 },
        postMoveEffects: {
          clearAttackerHazards: true,
          clearAttackerTrapped: true,
          clearAttackerLeechSeed: true,
          setAttackerTailwindRounds: 4,
          applyLeechSeedToDefender: true,
        },
        defenderHpBeforeHit: 8,
        defenderMaxHp: 10,
      },
      'patch_pipe',
      2300,
    );

    // Blindospecchio riflette -1 Difesa sull'attaccante
    expect(res.nextArena.defenderModifiers.defense ?? 0).toBe(0);
    expect(res.nextArena.attackerModifiers.defense).toBe(-1);
    // Rapigiro + Ventoincoda + Vento Propizio
    expect(res.nextArena.battlefield?.attackerHazards).toEqual([]);
    expect(res.nextArena.battlefield?.attackerTailwindRounds).toBe(4);
    expect(res.nextArena.attackerModifiers.strength).toBe(1);
    const updatedAtk = (
      res.firestoreFields['players.plr_alice.team'] as PokemonInstance[]
    )[0];
    const updatedDef = (res.firestoreFields.wildRoster as PokemonInstance[])[0];
    expect(updatedAtk.trappedRounds).toBe(0);
    expect(updatedAtk.isSeeded).toBe(false);
    expect(updatedDef.isSeeded).toBe(true);

    // Segnale Fuggifuggi
    const wimpod = mkMon({
      instanceId: 'def-wimpod',
      nickname: 'Wimpod',
      abilityId: 'fuggifuggi',
      currentHp: 4,
      emergencyExitTriggered: false,
    });
    const exitRes = applyCombatHitResolutionInRoomDoc(
      mkDoc(atk, wimpod),
      {
        attackerPokemon: atk,
        defenderPokemon: wimpod,
        defenderHpBeforeHit: 8,
        defenderMaxHp: 10,
      },
      'patch_exit',
      2400,
    );
    expect(exitRes.defenderEmergencyPivotPokemonId).toBe('def-wimpod');
    const afterWimpod = (exitRes.firestoreFields.wildRoster as PokemonInstance[])[0];
    expect(afterWimpod.emergencyExitTriggered).toBe(true);
  });

  it('risolve i toast abilità d’ingresso per download, trace (volatileAbilityId) e orichalcum-pulse', () => {
    const atk = mkMon({
      instanceId: 'atk-entry',
      nickname: 'Porygon2',
      abilityId: 'download',
    });
    const def = mkMon({
      instanceId: 'def-entry',
      nickname: 'Gyarados',
      abilityId: 'prepotenza',
    });

    const prompts: PendingEntryAbilityPrompt[] = [
      {
        id: 'p-dl',
        side: 'attacker',
        combatantRefId: makeCombatantRef('plr_alice', atk.instanceId),
        pokemonId: atk.instanceId,
        pokemonName: atk.nickname,
        abilityId: 'download',
        abilityNameIt: 'Download',
        effectKind: 'download',
        statBoost: { special: 1 },
        summaryIt: '+1 Speciale',
      },
      {
        id: 'p-tr',
        side: 'attacker',
        combatantRefId: makeCombatantRef('plr_alice', atk.instanceId),
        pokemonId: atk.instanceId,
        pokemonName: atk.nickname,
        abilityId: 'traccia',
        abilityNameIt: 'Traccia',
        effectKind: 'trace',
        copiedAbilityId: 'prepotenza',
        summaryIt: 'Copia Prepotenza',
      },
      {
        id: 'p-op',
        side: 'attacker',
        combatantRefId: makeCombatantRef('plr_alice', atk.instanceId),
        pokemonId: atk.instanceId,
        pokemonName: atk.nickname,
        abilityId: 'ritmo-doricalco',
        abilityNameIt: 'Ritmo d’Oricalco',
        effectKind: 'orichalcum-pulse',
        weather: 'sunny',
        weatherRounds: 5,
        summaryIt: 'Attiva Sole',
      },
    ];

    const doc = mkDoc(atk, def);
    doc.arena.pendingEntryAbilities = prompts;

    const dlRes = applyEntryAbilityPromptInRoomDoc(doc, 'p-dl', undefined, 3000);
    expect(dlRes.applied).toBe(true);
    expect(dlRes.nextArena.attackerModifiers.special).toBe(1);

    const trRes = applyEntryAbilityPromptInRoomDoc(
      { ...doc, arena: dlRes.nextArena },
      'p-tr',
      undefined,
      3001,
    );
    expect(trRes.applied).toBe(true);
    expect(trRes.updatedActorPokemon?.volatileAbilityId).toBe('prepotenza');
    expect(hasUndefinedDeep(trRes.firestoreFields)).toBe(false);

    const opRes = applyEntryAbilityPromptInRoomDoc(
      { ...doc, arena: trRes.nextArena },
      'p-op',
      undefined,
      3002,
    );
    expect(opRes.applied).toBe(true);
    expect(opRes.nextWeather).toBe('sunny');
  });

  it('pulisce i soli volatili da campo allo switch-out e applica tick di fine round', () => {
    const mon = mkMon({
      statuses: [
        { id: 'confusion', roundsElapsed: 1, treatmentSuccesses: 0 },
        { id: 'disabled', roundsElapsed: 1, treatmentSuccesses: 0 },
        { id: 'infatuation', roundsElapsed: 1, treatmentSuccesses: 0 },
        { id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 },
      ],
      isSeeded: true,
      isCursed: true,
      isInfatuated: true,
      tauntedRounds: 2,
      encoreRounds: 2,
      volatileAbilityId: 'prepotenza',
      bladeFormeActive: true,
      lastDamageTakenThisRound: { amount: 2, category: 'physical' },
      emergencyExitTriggered: true,
      itemKnockedOff: true,
      itemConsumedInBattle: true,
      disguiseBroken: true,
      iceFaceBroken: true,
    });
    const switched = cleanPokemonOnSwitchOut(mon);
    expect(switched.statuses.map((s) => s.id)).toEqual(['poison']);
    expect(switched.isSeeded).toBe(false);
    // Corebook 3.0 p. 532: Maledizione (Ghost) persiste allo switch-out
    expect(switched.isCursed).toBe(true);
    expect(switched.isInfatuated).toBe(false);
    expect(switched.tauntedRounds).toBe(0);
    expect(switched.encoreRounds).toBe(0);
    expect(switched.volatileAbilityId).toBeUndefined();
    expect(switched.bladeFormeActive).toBeUndefined();
    expect(switched.lastDamageTakenThisRound).toBeUndefined();
    expect(switched.emergencyExitTriggered).toBe(false);
    // Preservati fino a fine lotta
    expect(switched.itemKnockedOff).toBe(true);
    expect(switched.itemConsumedInBattle).toBe(true);
    expect(switched.disguiseBroken).toBe(true);
    expect(switched.iceFaceBroken).toBe(true);

    const atk = mkMon({
      instanceId: 'atk-eor',
      abilityId: 'acceleratore',
      currentHp: 5,
      lastDamageTakenThisRound: { amount: 3, category: 'special' },
    });
    const def = mkMon({
      instanceId: 'def-eor',
      isSeeded: true,
      currentHp: 6,
      lastDamageTakenThisRound: { amount: 2, category: 'physical' },
    });
    const eor = applyEndOfRoundTickInArena({
      arena: {
        ...normalizeArenaState(undefined),
        round: 1,
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          attackerTailwindRounds: 2,
          defenderTailwindRounds: 1,
        },
      },
      weather: 'none',
      attacker: atk,
      defender: def,
      attackerMaxHp: 10,
      defenderMaxHp: 10,
      rng: () => 0.9, // 2 successi su Parassiseme
      now: 4000,
    });
    expect(eor.nextArena.round).toBe(2);
    expect(eor.nextArena.battlefield?.attackerTailwindRounds).toBe(1);
    expect(eor.nextArena.battlefield?.defenderTailwindRounds).toBe(0);
    expect(eor.nextArena.attackerModifiers.dexterity).toBe(1);
    expect(eor.updatedAttacker?.lastDamageTakenThisRound).toBeUndefined();
    expect(eor.updatedDefender?.lastDamageTakenThisRound).toBeUndefined();
    expect(eor.updatedDefender?.currentHp).toBe(4);
    expect(eor.updatedAttacker?.currentHp).toBe(7);
  });

  it('applica Vitamine (locale e Live) e consuma Metalcoperta atomicamente durante l’evoluzione', () => {
    const bulba = speciesMap.bulbasaur;
    const ivy = speciesMap.ivysaur;
    const proteina = {
      id: 'proteina',
      nameIt: 'Proteina',
      category: 'vitamin',
      price: 500,
      vitaminAttribute: 'strength',
    } as unknown as ItemData;

    const mon = mkMon({
      instanceId: 'evo-1',
      speciesId: 'bulbasaur',
      nickname: 'Scyther',
      heldItem: 'metalcoperta',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    });

    // Live vitamin
    const vitDoc = mkDoc(mon, mkMon({ instanceId: 'dummy' }), { proteina: 2 });
    const vitRes = applyVitaminInRoomDoc(
      vitDoc,
      {
        targetPlayerId: 'plr_alice',
        pokemonId: 'evo-1',
        item: proteina,
        species: bulba,
        defenseMode: 'videogame',
      },
      'patch_vit',
      5000,
    );
    expect(vitRes.ok).toBe(true);
    expect(vitRes.updatedPokemon?.attributes.strength).toBe(3);
    expect(vitRes.updatedPokemon?.vitaminBoosts?.strength).toBe(1);
    expect(vitRes.updatedInventory?.proteina).toBe(1);
    expect(hasUndefinedDeep(vitRes.firestoreFields)).toBe(false);

    // Live evolution consuming held Metalcoperta
    const evoHeldRes = applyEvolutionInRoomDoc(
      vitDoc,
      {
        targetPlayerId: 'plr_alice',
        pokemonId: 'evo-1',
        oldSpecies: bulba,
        newSpecies: ivy,
        defenseMode: 'videogame',
        consumeHeldItem: true,
      },
      'patch_evo_held',
      5100,
    );
    expect(evoHeldRes.ok).toBe(true);
    expect(evoHeldRes.updatedPokemon?.speciesId).toBe(ivy.id);
    expect(evoHeldRes.updatedPokemon?.heldItem).toBeUndefined();
    expect(hasUndefinedDeep(evoHeldRes.firestoreFields)).toBe(false);

    // Live evolution consuming Metalcoperta from inventory
    const monNoHeld = mkMon({
      instanceId: 'evo-2',
      speciesId: 'bulbasaur',
      nickname: 'Onix',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    });
    const evoBagDoc = mkDoc(monNoHeld, mkMon({ instanceId: 'dummy2' }), {
      metalcoperta: 1,
    });
    const evoBagRes = applyEvolutionInRoomDoc(
      evoBagDoc,
      {
        targetPlayerId: 'plr_alice',
        pokemonId: 'evo-2',
        oldSpecies: bulba,
        newSpecies: ivy,
        defenseMode: 'videogame',
        consumeInventoryItemId: 'metalcoperta',
      },
      'patch_evo_bag',
      5200,
    );
    expect(evoBagRes.ok).toBe(true);
    expect(evoBagRes.updatedInventory?.metalcoperta).toBeUndefined();
    expect(hasUndefinedDeep(evoBagRes.firestoreFields)).toBe(false);

    // Local store parity: applyVitaminOnPokemon
    const prevState = useGameStore.getState();
    useGameStore.setState({
      team: [mon],
      trainer: { ...prevState.trainer, inventory: { proteina: 1 } },
    });
    const localVit = applyVitaminOnPokemon({
      pokemonId: 'evo-1',
      item: proteina,
      species: bulba,
    });
    expect(localVit.ok).toBe(true);
    expect(useGameStore.getState().team[0].attributes.strength).toBe(3);
    expect(useGameStore.getState().trainer.inventory?.proteina ?? 0).toBe(0);
    // restore store state
    useGameStore.setState({
      team: prevState.team,
      trainer: prevState.trainer,
    });
  });
});

describe('alpha-2.4.S Blocco 2.4-B - Coda pendingReactions parallela, 2v2/Orde e subentro multi-KO', () => {
  const hasUndefinedDeep = (val: unknown): boolean => {
    if (val === undefined) return true;
    if (Array.isArray(val)) return val.some(hasUndefinedDeep);
    if (val && typeof val === 'object') {
      return Object.values(val as Record<string, unknown>).some(hasUndefinedDeep);
    }
    return false;
  };

  const mkMon = (
    id: string,
    nickname: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance =>
    normalizePokemonInstance({
      instanceId: id,
      speciesId: 'bulbasaur',
      nickname,
      rank: 'starter',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      skills: {
        brawl: 1,
        channel: 1,
        clash: 1,
        evasion: 1,
        alert: 1,
        athletic: 1,
        nature: 1,
        stealth: 1,
      },
      currentHp: 6,
      currentWill: 3,
      lethalDamage: 0,
      statuses: [],
      knownMoveIds: ['tackle', 'surf'],
      abilityId: 'overgrow',
      trainingPoints: 0,
      loyalty: 2,
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      nature: 'Docile',
      happiness: 2,
      ...overrides,
    });

  it('1. Retrocompatibilità & stripUndefined: documenti legacy si normalizzano senza undefined', () => {
    const legacyPrompt = createPendingReactionPrompt(
      {
        attackerRefId: 'player:plr_1:mon-1',
        attackerName: 'Bulba',
        defenderRefId: 'wild:foe-1',
        defenderName: 'Pidgey',
        moveId: 'tackle',
        moveName: 'Azione',
        accuracySuccesses: 2,
      },
      1000,
    );

    const normalizedArena = normalizeArenaState({
      attackerId: 'player:plr_1:mon-1',
      defenderId: 'wild:foe-1',
      round: 1,
      pendingReaction: legacyPrompt,
      // pendingReactions assente (documento legacy)
      battlefield: {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
      },
    });

    expect(normalizedArena.pendingReaction?.id).toBe(legacyPrompt.id);
    expect(normalizedArena.pendingReactions).toHaveLength(1);
    expect(normalizedArena.pendingReactions?.[0].id).toBe(legacyPrompt.id);
    expect(normalizedArena.battlefield?.battleFormat).toBe('1v1');
    expect(normalizedArena.battlefield?.allySideIds).toEqual([]);
    expect(normalizedArena.battlefield?.foeSideIds).toEqual([]);
    expect(normalizedArena.battlefield?.selectedTargetIds).toEqual([]);
    expect(normalizedArena.battlefield?.activeRedirections).toEqual([]);
    expect(hasUndefinedDeep(stripUndefined(normalizedArena))).toBe(false);

    // normalizePendingReactions filters malformed items
    const filtered = normalizePendingReactions([null, {}, { id: 'x' }, legacyPrompt]);
    expect(filtered).toHaveLength(1);
    expect(normalizeBattlefieldState(null)).toBeUndefined();
  });

  it('2. Concorrenza pendingReactions[]: due difensori risolvono in chiamate separate senza sovrascriversi', () => {
    const batch = createPendingReactionBatch(
      {
        batchId: 'batch-2v2-1',
        attackerRefId: 'atk-1',
        attackerName: 'Blastoise',
        moveId: 'surf',
        moveName: 'Surf',
        moveTarget: 'allFoes',
        accuracySuccesses: 3,
        targets: [
          { defenderRefId: 'def-1', defenderOwnerId: 'plr_1', defenderName: 'Charmeleon' },
          { defenderRefId: 'def-2', defenderOwnerId: 'plr_2', defenderName: 'Graveler' },
        ],
      },
      2000,
    );

    const baseDoc = buildFreshRoomDocument({
      roomCode: 'CONC22',
      hostId: 'plr_master',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init_1',
      now: 2000,
    });

    const tracker = {
      ...createDefaultTurnTracker(1),
      entries: [
        { refId: 'atk-1', displayName: 'Blastoise', side: 'players' as const, baseInitiative: 3, initiativeDie: 4, initiativeTotal: 7, actionsUsed: 0, turnCompleted: false },
        { refId: 'def-1', displayName: 'Charmeleon', side: 'foes' as const, baseInitiative: 4, initiativeDie: 3, initiativeTotal: 7, actionsUsed: 0, turnCompleted: false },
        { refId: 'def-2', displayName: 'Graveler', side: 'foes' as const, baseInitiative: 2, initiativeDie: 2, initiativeTotal: 4, actionsUsed: 0, turnCompleted: false },
      ],
    };

    const withBatch = applySetPendingReactionsInRoomDoc(
      { ...baseDoc, arena: { ...baseDoc.arena, turnTracker: tracker } },
      batch.prompts,
      undefined,
      2001,
    );

    expect(withBatch.nextArena.pendingReactions).toHaveLength(2);
    expect(withBatch.nextArena.pendingReaction?.id).toBe(batch.prompts[0].id);

    // Giocatore 1 schiva (consuma azione)
    const afterP1 = applyResolvePendingReactionByIdInRoomDoc(
      { ...baseDoc, arena: withBatch.nextArena },
      {
        promptId: batch.prompts[0].id,
        choice: 'dodge',
        reactionSuccesses: 3,
        reactionNegatedHit: true,
        summary: 'Schiva l’onda',
        incrementActionOnReaction: true,
      },
      2002,
    );

    expect(afterP1.updated).toBe(true);
    expect(afterP1.actionIncremented).toBe(true);
    expect(hasUndefinedDeep(afterP1.firestoreFields)).toBe(false);

    // Giocatore 2 incassa il colpo (NON consuma azione)
    const afterP2 = applyResolvePendingReactionByIdInRoomDoc(
      { ...baseDoc, arena: afterP1.nextArena },
      {
        promptId: batch.prompts[1].id,
        choice: 'take_hit',
        summary: 'Incassa in pieno',
        incrementActionOnReaction: true,
      },
      2003,
    );

    expect(afterP2.updated).toBe(true);
    expect(afterP2.actionIncremented).toBe(false);

    const resolvedQueue = afterP2.nextArena.pendingReactions ?? [];
    expect(resolvedQueue[0].status).toBe('resolved');
    expect(resolvedQueue[0].reactionChoice).toBe('dodge');
    expect(resolvedQueue[0].reactionNegatedHit).toBe(true);
    expect(resolvedQueue[1].status).toBe('resolved');
    expect(resolvedQueue[1].reactionChoice).toBe('take_hit');
    expect(afterP2.nextArena.pendingReaction).toBeNull();

    const def1Entry = afterP2.nextArena.turnTracker?.entries.find((e) => e.refId === 'def-1');
    const def2Entry = afterP2.nextArena.turnTracker?.entries.find((e) => e.refId === 'def-2');
    expect(def1Entry?.actionsUsed).toBe(1);
    expect(def2Entry?.actionsUsed).toBe(0);

    // Idempotenza: ri-risolvere lo stesso prompt non altera stato
    const idempotent = resolvePendingReactionByIdInArena({
      arena: afterP2.nextArena,
      resolution: { promptId: batch.prompts[0].id, choice: 'take_hit' },
    });
    expect(idempotent.updated).toBe(false);
  });

  it('3. Prepotenza 2v2 multi-bersaglio: colpisce foe1 e rispetta immunità Corpochiaro su foe2', () => {
    const actor = mkMon('growlithe-1', 'Growlithe', { abilityId: 'intimidate' });
    const foe1 = mkMon('foe-1', 'Machop', { abilityId: 'guts' });
    const foe2 = mkMon('foe-2', 'Beldum', { abilityId: 'clear-body' });

    const prompt: PendingEntryAbilityPrompt = {
      id: 'entry-intimidate-2v2',
      combatantRefId: 'player:growlithe-1',
      pokemonId: 'growlithe-1',
      pokemonName: 'Growlithe',
      side: 'attacker',
      abilityId: 'intimidate',
      abilityNameIt: 'Prepotenza',
      effectKind: 'intimidate',
      summaryIt: 'Riduce la Forza dei nemici',
      targetRefIds: ['wild:foe-1', 'wild:foe-2'],
    };

    const arena = normalizeArenaState({
      attackerId: 'player:growlithe-1',
      defenderId: 'wild:foe-1',
      round: 1,
      pendingEntryAbilities: [prompt],
      battlefield: {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        battleFormat: '2v2',
        allySideIds: ['player:growlithe-1'],
        foeSideIds: ['wild:foe-1', 'wild:foe-2'],
      },
    });

    const res = applyEntryAbilityPromptInArena({
      arena,
      weather: 'none',
      promptId: prompt.id,
      options: {
        actorPokemon: actor,
        opponentPokemonsByRef: {
          'wild:foe-1': foe1,
          'wild:foe-2': foe2,
        },
        targetAbilityIdsByRef: {
          'wild:foe-1': ['guts'],
          'wild:foe-2': ['clear-body'],
        },
      },
      now: 3000,
    });

    expect(res.applied).toBe(true);
    expect(res.affectedTargetRefIds).toEqual(['wild:foe-1']);
    expect(res.immuneTargetRefIds).toEqual(['wild:foe-2']);
    expect(res.nextArena.defenderModifiers.strength).toBe(-1);
    expect(res.nextArena.pendingEntryAbilities).toHaveLength(0);
    expect(res.logEntry?.text).toContain('Machop');
    expect(res.logEntry?.text).toContain('Beldum');
  });

  it('4. Risoluzione atomica multi-bersaglio: 3 nemici cross-roster, 1 schivata, 2 KO, Arroganza x2, 1 azione', () => {
    const atk = mkMon('atk-moxie', 'Krookodile', { abilityId: 'moxie', currentHp: 8 });
    const wild1 = mkMon('wild-1', 'Zubat', { currentHp: 4 });
    const wild2 = mkMon('wild-2', 'Rattata', { currentHp: 4 });
    const npcMon = mkMon('npc-1', 'Geodude', { currentHp: 5 });

    const baseDoc = buildFreshRoomDocument({
      roomCode: 'AOE3X1',
      hostId: 'plr_master',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init_aoe',
      now: 4000,
    });

    const batch = createPendingReactionBatch(
      {
        batchId: 'batch-eq',
        attackerRefId: 'plr_1:atk-moxie',
        attackerName: 'Krookodile',
        moveId: 'earthquake',
        moveName: 'Terremoto',
        moveTarget: 'allFoes',
        accuracySuccesses: 3,
        targets: [
          { defenderRefId: 'wild:wild-1', defenderName: 'Zubat' },
          { defenderRefId: 'wild:wild-2', defenderName: 'Rattata' },
          { defenderRefId: 'npc:npc-1', defenderName: 'Geodude' },
        ],
      },
      4000,
    );

    const doc: RoomDocument = normalizeRoomDocument({
      ...baseDoc,
      wildRoster: [wild1, wild2],
      npcRoster: [
        {
          id: 'npc_rock',
          name: 'Brock',
          title: 'Capopalestra',
          rank: 'rookie',
          team: [npcMon],
        },
      ],
      players: {
        ...baseDoc.players,
        plr_1: {
          playerId: 'plr_1',
          trainerName: 'Alice',
          trainerRank: 'starter',
          role: 'player',
          team: [atk],
          pcBox: [],
          joinedAt: 4000,
          updatedAt: 4000,
          lastPatchId: 'init_p1',
        },
      },
      arena: {
        ...baseDoc.arena,
        attackerId: 'plr_1:atk-moxie',
        defenderId: 'wild:wild-1',
        pendingReaction: batch.primaryPrompt,
        pendingReactions: batch.prompts,
        turnTracker: {
          ...createDefaultTurnTracker(1),
          entries: [
            {
              refId: 'plr_1:atk-moxie',
              displayName: 'Krookodile',
              side: 'players',
              baseInitiative: 4,
              initiativeDie: 5,
              initiativeTotal: 9,
              actionsUsed: 0,
              turnCompleted: false,
            },
          ],
        },
      },
    });

    const hitRes = applyMultiTargetCombatHitInRoomDoc(
      doc,
      {
        attackerRefId: 'plr_1:atk-moxie',
        attackerOwnerId: 'plr_1',
        attackerPatch: { currentWill: atk.currentWill - 1 },
        moxieStacksGained: 2,
        targetResolutions: [
          {
            targetRefId: 'wild:wild-1',
            damageDealt: 0,
            koTriggered: false,
            dodgedOrBlocked: true,
          },
          {
            targetRefId: 'wild:wild-2',
            updatedPokemon: { ...wild2, currentHp: 0 },
            damageDealt: 4,
            koTriggered: true,
          },
          {
            targetRefId: 'npc:npc-1',
            updatedPokemon: { ...npcMon, currentHp: 0 },
            damageDealt: 5,
            koTriggered: true,
          },
        ],
        clearReactionBatchId: 'batch-eq',
        incrementAttackerActions: 1,
        logEntries: [
          {
            id: 'log-eq-1',
            timestamp: '12:00',
            round: 1,
            kind: 'damage',
            text: 'Terremoto colpisce 2/3 bersagli (2 KO, Arroganza +2 Forza)!',
          },
        ],
      },
      'patch_eq_1',
      4005,
    );

    expect(hitRes.nextArena.attackerModifiers.strength).toBe(2);
    expect(hitRes.nextArena.pendingReactions).toHaveLength(0);
    expect(hitRes.nextArena.pendingReaction).toBeNull();
    expect(hitRes.nextArena.turnTracker?.entries[0].actionsUsed).toBe(1);
    expect(hitRes.updatedAttacker?.currentWill).toBe(atk.currentWill - 1);
    expect(hasUndefinedDeep(hitRes.firestoreFields)).toBe(false);

    const nextWildRoster = hitRes.firestoreFields.wildRoster as PokemonInstance[];
    const nextNpcRoster = hitRes.firestoreFields.npcRoster as NpcTrainer[];
    expect(nextWildRoster.find((p) => p.instanceId === 'wild-1')?.currentHp).toBe(4);
    expect(nextWildRoster.find((p) => p.instanceId === 'wild-2')?.currentHp).toBe(0);
    expect(nextNpcRoster[0].team[0].currentHp).toBe(0);

    // Local store parity: commitMultiTargetCombatHit updates team/wildRoster/npcRoster
    const prev = useGameStore.getState();
    useGameStore.setState({
      team: [atk],
      wildRoster: [wild1, wild2],
      npcRoster: [
        { id: 'npc_rock', name: 'Brock', title: 'Capopalestra', rank: 'rookie', team: [npcMon] },
      ],
      arena: doc.arena,
    });
    commitMultiTargetCombatHit({
      attackerRefId: 'atk-moxie',
      attackerPatch: { currentWill: 1 },
      moxieStacksGained: 2,
      targetResolutions: [
        { targetRefId: 'wild-2', updatedPokemon: { ...wild2, currentHp: 0 }, damageDealt: 4, koTriggered: true },
        { targetRefId: 'npc-1', updatedPokemon: { ...npcMon, currentHp: 0 }, damageDealt: 5, koTriggered: true },
      ],
      clearReactionBatchId: 'batch-eq',
      incrementAttackerActions: 1,
      logEntries: [],
    });
    const after = useGameStore.getState();
    expect(after.team[0].currentWill).toBe(1);
    expect(after.wildRoster.find((p) => p.instanceId === 'wild-2')?.currentHp).toBe(0);
    expect(after.npcRoster[0].team[0].currentHp).toBe(0);
    expect(after.arena.pendingReactions).toHaveLength(0);
    useGameStore.setState({
      team: prev.team,
      wildRoster: prev.wildRoster,
      npcRoster: prev.npcRoster,
      arena: prev.arena,
    });
  });

  it('5. Subentro coordinato multi-KO: sostituisce 2 KO in un solo passaggio e aggiorna fianchi e turnTracker', () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'MKO2V2',
      hostId: 'plr_master',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init_mko',
      now: 5000,
    });

    const rep1 = mkMon('wild-3', 'Pidgeotto', { currentHp: 6 });
    const rep2 = mkMon('wild-4', 'Vulpix', { currentHp: 5 });

    const doc: RoomDocument = normalizeRoomDocument({
      ...baseDoc,
      wildRoster: [
        mkMon('wild-1', 'Zubat', { currentHp: 0 }),
        mkMon('wild-2', 'Rattata', { currentHp: 0 }),
        rep1,
        rep2,
      ],
      arena: {
        ...baseDoc.arena,
        attackerId: 'ally-1',
        defenderId: 'wild:wild-1',
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: ['stealth-rock'],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '2v2',
          allySideIds: ['ally-1', 'ally-2'],
          foeSideIds: ['wild:wild-1', 'wild:wild-2'],
          activeRedirections: [
            {
              refId: 'ally-1',
              side: 'ally',
              kind: 'follow_me',
              sourceLabel: 'Sonoqui',
              round: 1,
            },
          ],
        },
        turnTracker: {
          ...createDefaultTurnTracker(1),
          entries: [
            { refId: 'ally-1', displayName: 'Ally1', side: 'players', baseInitiative: 4, initiativeDie: 4, initiativeTotal: 8, actionsUsed: 1, turnCompleted: false },
            { refId: 'wild:wild-1', displayName: 'Zubat', side: 'foes', baseInitiative: 3, initiativeDie: 2, initiativeTotal: 5, actionsUsed: 0, turnCompleted: false },
            { refId: 'wild:wild-2', displayName: 'Rattata', side: 'foes', baseInitiative: 2, initiativeDie: 3, initiativeTotal: 5, actionsUsed: 0, turnCompleted: false },
          ],
        },
      },
    });

    const res = deployMultiKoReplacementsInRoomDoc(
      doc,
      {
        replacements: [
          {
            side: 'foe',
            replacedRefId: 'wild:wild-1',
            replacementRefId: 'wild:wild-3',
            replacementDisplayName: 'Pidgeotto',
            replacementBaseInitiative: 4,
            updatedReplacementPokemon: { ...rep1, currentHp: 4 },
          },
          {
            side: 'foe',
            replacedRefId: 'wild:wild-2',
            replacementRefId: 'wild:wild-4',
            replacementDisplayName: 'Vulpix',
            replacementBaseInitiative: 3,
            updatedReplacementPokemon: { ...rep2, currentHp: 3 },
          },
        ],
      },
      'patch_mko_1',
      5010,
    );

    expect(res.nextArena.battlefield?.foeSideIds).toEqual(['wild:wild-3', 'wild:wild-4']);
    expect(res.nextArena.defenderId).toBe('wild:wild-3');
    expect(res.nextArena.battlefield?.extraDefenderIds).toEqual(['wild:wild-4']);
    const trackerRefs = res.nextArena.turnTracker?.entries.map((e) => e.refId) ?? [];
    expect(trackerRefs).toContain('wild:wild-3');
    expect(trackerRefs).toContain('wild:wild-4');
    expect(trackerRefs).not.toContain('wild:wild-1');
    expect(trackerRefs).not.toContain('wild:wild-2');
    expect(hasUndefinedDeep(res.firestoreFields)).toBe(false);

    const nextWild = res.firestoreFields.wildRoster as PokemonInstance[];
    expect(nextWild.find((p) => p.instanceId === 'wild-3')?.currentHp).toBe(4);
    expect(nextWild.find((p) => p.instanceId === 'wild-4')?.currentHp).toBe(3);

    // Bonus check: pruneExpiredRedirections removes round 1 redirections on round 2 tick
    const eor = applyEndOfRoundTickInArena({
      arena: res.nextArena,
      weather: 'none',
      advanceRound: true,
      now: 5020,
    });
    expect(eor.nextArena.round).toBe(2);
    expect(eor.nextArena.battlefield?.activeRedirections).toEqual([]);
  });
});

describe('v3.0.0 Blocco 3.0-C - Sync Live, Campagna, Gare & Snapshot', () => {
  const sampleSpecies = pokedexData[0] as unknown as PokemonSpecies;
  const speciesMap: Record<string, PokemonSpecies> = {
    [sampleSpecies.id]: sampleSpecies,
  };

  function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
    return normalizePokemonInstance({
      instanceId: 'p-1',
      speciesId: sampleSpecies.id,
      nickname: 'Bulba',
      rank: 'starter',
      abilityId: 'overgrow',
      nature: 'Audace',
      attributes: { strength: 2, dexterity: 2, vitality: 3, special: 2, insight: 2 },
      socialAttributes: { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 },
      skills: { brawl: 1, alert: 1, perform: 2 },
      currentHp: 6,
      currentWill: 4,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle'],
      statuses: [],
      ...overrides,
    });
  }

  function makePreV3Room(): RoomDocument {
    return {
      roomCode: 'PRE300',
      hostId: 'host-1',
      createdAt: 1000,
      updatedAt: 1000,
      defenseMode: 'videogame',
      weather: 'none',
      sceneClock: { ...DEFAULT_SCENE_CLOCK },
      arena: createEmptyArenaState(),
      wildRoster: [],
      players: {
        'host-1': {
          playerId: 'host-1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          role: 'master',
          team: [makePokemon({ instanceId: 'p-ash', speciesId: sampleSpecies.id })],
          pcBox: [],
          money: 500,
          inventory: { 'poke-ball': 3 },
          megaCharges: 5,
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init',
        },
        'p-2': {
          playerId: 'p-2',
          trainerName: 'Misty',
          trainerRank: 'rookie',
          role: 'player',
          team: [makePokemon({ instanceId: 'p-misty', nickname: 'Psyduck', abilityId: 'honey-gather' })],
          pcBox: [],
          money: 200,
          inventory: { rations: 2 },
          megaCharges: 4,
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init',
        },
      },
      liveBattle: createEmptyLiveBattle(1000),
    };
  }

  it('1. normalizza stanze pre-v3.0.0 e produce campi privi di undefined', () => {
    const raw = makePreV3Room();
    const norm = normalizeRoomDocument(raw);

    expect(norm.extendedCheck).toBeNull();
    expect(norm.campaignJournal).toEqual({
      pinnedSummary: '',
      objectives: [],
      entries: [],
      updatedAt: 0,
    });
    expect(norm.activeContest).toBeNull();
    expect(norm.lastNewDayReport).toBeNull();
    expect(norm.players['host-1'].pokedex).toEqual({
      seenSpeciesIds: [],
      caughtSpeciesIds: [],
    });
    expect(norm.players['host-1'].eggs).toEqual([]);
    expect(norm.players['host-1'].ribbons).toEqual([]);
    expect(norm.players['host-1'].badges).toBe(0);
    expect(norm.players['host-1'].badgeList).toEqual([]);
    expect(hasUndefinedDeep(norm)).toBe(false);
  });

  it('2. Arena 3.0-A: Sostituto, Staffetta, Ultimocanto, Sosia e pulizia allo switch normale', () => {
    const attacker = makePokemon({ instanceId: 'atk', currentHp: 6 });
    const defender = makePokemon({ instanceId: 'def', currentHp: 6, knownMoveIds: ['vine-whip'] });

    // Sostituto
    const subRes = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: defender,
        attackerMaxHp: 6,
        postMoveEffects: { createsSubstitute: true },
      },
      now: 100,
    });
    expect(subRes.attackerPokemon?.currentHp).toBe(4);
    expect(subRes.attackerPokemon?.substituteHp).toBe(2);

    // Ultimocanto + tick fino a KO
    const psRes = resolveCombatHitResolutionState({
      arena: subRes.nextArena,
      weather: 'none',
      payload: {
        attackerPokemon: subRes.attackerPokemon,
        defenderPokemon: defender,
        postMoveEffects: { triggersPerishSong: true },
      },
      now: 110,
    });
    expect(psRes.attackerPokemon?.perishSongRounds).toBe(3);
    expect(psRes.defenderPokemon?.perishSongRounds).toBe(3);

    // Staffetta trasferisce solo incrementi positivi di attributi (non Sostituto né Ultimocanto) e imposta il vincolo
    const incoming = makePokemon({ instanceId: 'sub-in', nickname: 'Eevee' });
    const bp = applyBatonPassSwitchInArena({
      arena: { ...psRes.nextArena, attackerModifiers: { strength: 2 } },
      side: 'attacker',
      outgoingPokemon: psRes.attackerPokemon!,
      incomingPokemon: incoming,
      incomingRefId: 'player:host-1:sub-in',
      now: 120,
    });
    expect(bp.updatedIncoming.substituteHp).toBeUndefined();
    expect(bp.updatedIncoming.perishSongRounds).toBeUndefined();
    expect(bp.nextArena.attackerModifiers.strength).toBe(2);
    expect(bp.updatedOutgoing.substituteHp).toBeUndefined();
    expect(bp.updatedOutgoing.perishSongRounds).toBeUndefined();
    expect(bp.updatedOutgoing.batonPassBoostLockRecipientId).toBe('sub-in');

    // Tick Fine Round decrementa Ultimocanto fino a KO
    let psPoke = { ...defender, perishSongRounds: 1, currentHp: 6 };
    const tickKo = applyEndOfRoundTickInArena({
      arena: createEmptyArenaState(),
      weather: 'none',
      attacker: psPoke,
      attackerSpecies: sampleSpecies,
      now: 130,
    });
    expect(tickKo.updatedAttacker?.currentHp).toBe(0);

    // Sosia (Imposter) con applyTransformToPokemon
    const ditto = makePokemon({
      instanceId: 'ditto',
      nickname: 'Ditto',
      abilityId: 'imposter',
      knownMoveIds: ['transform'],
    });
    const imposterPrompt = {
      id: 'ea-1',
      side: 'attacker' as const,
      combatantRefId: 'player:host-1:ditto',
      pokemonId: 'ditto',
      pokemonName: 'Ditto',
      abilityId: 'imposter',
      abilityNameIt: 'Sosia',
      effectKind: 'imposter' as const,
      summaryIt: 'Si trasforma',
      createdAt: 135,
    };
    const impRes = applyEntryAbilityPromptInArena({
      arena: { ...createEmptyArenaState(), pendingEntryAbilities: [imposterPrompt] },
      weather: 'none',
      promptId: 'ea-1',
      options: {
        actorPokemon: ditto,
        opponentPokemon: defender,
        opponentSpecies: sampleSpecies,
      },
      now: 140,
    });
    expect(impRes.applied).toBe(true);
    expect(impRes.updatedActorPokemon?.transformedState?.copiedSpeciesId).toBe(sampleSpecies.id);
    expect(impRes.updatedActorPokemon?.knownMoveIds).toContain('vine-whip');

    // Switch normale pulisce Trasformazione, Sostituto e Ultimocanto
    const cleaned = cleanPokemonOnSwitchOut({
      ...impRes.updatedActorPokemon!,
      substituteHp: 2,
      perishSongRounds: 2,
    });
    expect(cleaned.transformedState).toBeUndefined();
    expect(cleaned.substituteHp).toBeUndefined();
    expect(cleaned.perishSongRounds).toBeUndefined();

    // Record Ball Fetch
    const bfArena = recordBallFetchInArena(createEmptyArenaState(), 'player:host-1:atk');
    expect(bfArena.battlefield?.ballFetchTriggeredByRefIds).toEqual(['player:host-1:atk']);
  });

  it('3. Pokédex auto-sync, Medaglie/Fiocchi senza duplicati e isolamento LiveSessionBackup', async () => {
    const room = makePreV3Room();

    // Mark seen su tutti
    const seenRes = applyPokedexMarkInRoomDoc(room, 'all', { seenSpeciesIds: ['pikachu'] }, 'p-1', 200);
    expect(seenRes.updatedPlayerIds).toEqual(['host-1', 'p-2']);
    expect(hasUndefinedDeep(seenRes.firestoreFields)).toBe(false);

    // Cattura auto-synca Pokédex
    const caught = makePokemon({ instanceId: 'c-1', speciesId: 'charmander' });
    const catchRes = applyCaughtPokemonInRoomDoc(room, 'host-1', caught, 'p-2', 210);
    expect(catchRes.updatedEntry?.pokedex?.caughtSpeciesIds).toContain('charmander');
    expect(catchRes.updatedEntry?.pokedex?.seenSpeciesIds).toContain('charmander');

    // Schiusa Uovo auto-synca Pokédex
    const addEgg = applyAddEggInRoomDoc(room, 'host-1', { label: 'Uovo Misterioso', totalDays: 1 }, 'p-3', 220);
    expect(addEgg.ok).toBe(true);
    const roomWithEgg = {
      ...room,
      players: {
        ...room.players,
        'host-1': { ...room.players['host-1'], eggs: [addEgg.egg!] },
      },
    };
    const hatchRes = applyHatchEggInRoomDoc(roomWithEgg, 'host-1', addEgg.egg!.id, sampleSpecies, {}, 'p-4', 230);
    expect(hatchRes.ok).toBe(true);
    expect(
      (
        hatchRes.firestoreFields?.['players.host-1.pokedex'] as
          | { caughtSpeciesIds: string[] }
          | undefined
      )?.caughtSpeciesIds,
    ).toContain(sampleSpecies.id);

    // Medaglie & Fiocchi senza duplicati
    const b1 = applyAwardBadgeInRoomDoc(room, 'host-1', 'Medaglia Sasso', 'p-5', 240);
    expect(b1.added).toBe(true);
    const roomWithBadge: RoomDocument = {
      ...room,
      players: {
        ...room.players,
        'host-1': {
          ...room.players['host-1'],
          badges: b1.totalBadges,
          badgeList: b1.firestoreFields?.['players.host-1.badgeList'] as RoomDocument['players'][string]['badgeList'],
        },
      },
    };
    const b2 = applyAwardBadgeInRoomDoc(roomWithBadge, 'host-1', 'medaglia sasso', 'p-6', 250);
    expect(b2.added).toBe(false);
    expect(b2.totalBadges).toBe(1);

    const r1 = applyAwardRibbonInRoomDoc(room, 'host-1', 'Fiocco Grazia', 'p-7', 260);
    expect(r1.added).toBe(true);
    expect(r1.totalRibbons).toBe(1);

    // Isolamento enterLiveSession / exitLiveSession in useGameStore
    const { useGameStore } = await import('../store/useGameStore');
    const store = useGameStore.getState();
    store.resetToDefaults();
    store.saveLocalCampaignJournal({
      pinnedSummary: 'Diario Locale',
      objectives: [{ id: 'obj-1', text: 'Trova la palestra', completed: false }],
      entries: [],
      updatedAt: 10,
    });
    startLocalExtendedCheck({ title: 'Prova Locale', targetSuccesses: 4 });
    store.enterLiveSession({
      team: [],
      pcBox: [],
      trainerName: 'LiveUser',
      trainerRank: 'rookie',
    });
    expect(useGameStore.getState().campaignJournal.pinnedSummary).toBe('');
    expect(useGameStore.getState().extendedCheck).toBeNull();
    store.exitLiveSession();
    expect(useGameStore.getState().campaignJournal.pinnedSummary).toBe('Diario Locale');
    expect(useGameStore.getState().extendedCheck?.title).toBe('Prova Locale');
  });

  it('4. Prove Estese, Tick Nuovo Giorno selettivo e Gara Pokémon in stanza', () => {
    const room = makePreV3Room();

    // Prova Estesa: 2 contributi -> succeeded
    const startRes = applyStartExtendedCheckInRoomDoc(room, {
      title: 'Attraversare il ponte',
      targetSuccesses: 5,
    }, 300);
    const r1Doc: RoomDocument = { ...room, extendedCheck: startRes.extendedCheck };
    const c1 = applyExtendedCheckContributionInRoomDoc(r1Doc, {
      playerId: 'host-1',
      playerName: 'Ash',
      actorName: 'Bulba',
      successes: 3,
      diceRolled: 5,
    }, 310);
    expect(c1.extendedCheck?.status).toBe('active');
    const r2Doc: RoomDocument = { ...room, extendedCheck: c1.extendedCheck };
    const c2 = applyExtendedCheckContributionInRoomDoc(r2Doc, {
      playerId: 'p-2',
      playerName: 'Misty',
      actorName: 'Psyduck',
      successes: 2,
      diceRolled: 4,
    }, 320);
    expect(c2.extendedCheck?.status).toBe('succeeded');
    expect(hasUndefinedDeep(c2.firestoreFields)).toBe(false);

    // Tick Nuovo Giorno con tutte le spunte FALSE non modifica soldi/razioni/uova
    const eggRes = applyAddEggInRoomDoc(room, 'p-2', { label: 'Uovo Acqua', totalDays: 3 }, 'e-1', 330);
    const roomWithEgg: RoomDocument = {
      ...room,
      players: {
        ...room.players,
        'p-2': { ...room.players['p-2'], eggs: [eggRes.egg!] },
      },
    };
    const dryTick = applyManualNewDayTickInRoomDoc(
      roomWithEgg,
      {
        targetPlayerIds: ['p-2'],
        speciesMap,
        options: {
          days: 1,
          applyLongRest: false,
          rechargeKeyStone: false,
          advanceDaycare: false,
          healLethalDamage: false,
          consumeRations: false,
          advanceEggs: false,
          triggerHoneyGather: false,
          triggerRegenerator: false,
          triggerPickup: false,
        },
      },
      't-1',
      340,
    );
    expect(dryTick.nextSceneClock.day).toBe(2);
    expect(dryTick.firestoreFields['players.p-2.money']).toBe(200);
    expect((dryTick.firestoreFields['players.p-2.eggs'] as { daysRemaining: number }[])[0].daysRemaining).toBe(3);

    // Tick con advanceEggs + triggerHoneyGather attivi
    const activeTick = applyManualNewDayTickInRoomDoc(
      roomWithEgg,
      {
        targetPlayerIds: ['p-2'],
        speciesMap,
        options: {
          days: 1,
          applyLongRest: false,
          rechargeKeyStone: false,
          advanceDaycare: false,
          healLethalDamage: false,
          consumeRations: false,
          advanceEggs: true,
          triggerHoneyGather: true,
          triggerRegenerator: false,
          triggerPickup: false,
        },
        rng: () => 0.9,
      },
      't-2',
      350,
    );
    expect((activeTick.firestoreFields['players.p-2.eggs'] as { daysRemaining: number }[])[0].daysRemaining).toBe(2);
    expect(activeTick.report.honeyGatherPokedollars).toBeGreaterThanOrEqual(0);

    // Gara Pokémon: setup -> intro -> esibizione -> fiocco
    const contest = createContestState({
      title: 'Coppa Luce',
      category: 'cool',
      rank: 'rookie',
      maxRounds: 1,
      participants: [
        {
          id: 'c-1',
          refId: 'player:host-1:p-ash',
          name: 'Bulba',
          speciesId: sampleSpecies.id,
          ownerPlayerId: 'host-1',
          ownerName: 'Ash',
          socialStats: { tough: 2, cool: 3, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
      ],
    });
    const setC = applyContestStateInRoomDoc(room, contest, 360);
    const introC = applyContestIntroInRoomDoc(
      { ...room, activeContest: setC.activeContest },
      'c-1',
      { advancePhaseWhenAllDone: true, rng: () => 0.9 },
      370,
    );
    expect(introC.activeContest?.phase).toBe('appeal');
    const appC = applyContestAppealInRoomDoc(
      { ...room, activeContest: introC.activeContest },
      {
        participantId: 'c-1',
        move: { id: 'tackle', name: 'Tackle', nameIt: 'Azione', type: 'Normal', category: 'Physical' },
        rng: () => 0.9,
      },
      380,
    );
    expect(appC.finished).toBe(true);
    const ribC = applyAwardContestRibbonInRoomDoc(
      { ...room, activeContest: appC.activeContest },
      'host-1',
      'rib-1',
      390,
    );
    expect(ribC.ok).toBe(true);
    expect(ribC.ribbonName).toContain('Coppa Luce');
  });

  it('5. Snapshot JSON Stanza Live: round-trip completo e rifiuto JSON corrotti', () => {
    const source = normalizeRoomDocument({
      ...makePreV3Room(),
      campaignJournal: {
        pinnedSummary: 'Campagna attiva',
        objectives: [{ id: 'o1', text: 'Salva il villaggio', completed: true }],
        entries: [],
        updatedAt: 500,
      },
    });
    const json = exportLiveRoomSnapshotJson(source);
    const parsed = parseLiveRoomSnapshotJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const dest = normalizeRoomDocument({
      ...makePreV3Room(),
      roomCode: 'DEST99',
      hostId: 'new-host',
      createdAt: 9999,
    });
    const merged = mergeSnapshotIntoRoomDoc(dest, parsed.snapshot, 10000);
    expect(merged.roomCode).toBe('DEST99');
    expect(merged.hostId).toBe('new-host');
    expect(merged.createdAt).toBe(9999);
    expect(merged.campaignJournal?.pinnedSummary).toBe('Campagna attiva');

    expect(parseLiveRoomSnapshotJson('{corrupted').ok).toBe(false);
    expect(parseLiveRoomSnapshotJson('{"format":"other"}').ok).toBe(false);
  });
});

describe('Blocco 3.1-A: lockManualPokedexAdd, regalo Pokemon, edit Master giocatori, sync NPC e anti-duplicati', () => {
  function makeLocalPkmn(instanceId: string, speciesId: string): PokemonInstance {
    return normalizePokemonInstance({
      instanceId,
      speciesId,
      nickname: speciesId,
      rank: 'starter',
      abilityId: 'none',
      nature: 'Ardita',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {
        brawl: 0,
        channel: 0,
        clash: 0,
        evasion: 0,
        alert: 0,
        athletic: 0,
        nature: 0,
        stealth: 0,
        charm: 0,
        etiquette: 0,
        intimidate: 0,
        perform: 0,
      },
      currentHp: 6,
      currentWill: 4,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle'],
      statuses: [],
    });
  }

  function makeLocalRoom(): RoomDocument {
    return normalizeRoomDocument({
      roomCode: 'TEST31',
      hostId: 'host-1',
      createdAt: 1,
      updatedAt: 1,
      defenseMode: 'videogame',
      weather: 'none',
      players: {},
      wildRoster: [],
      npcRoster: [],
      arena: createEmptyArenaState(),
      liveBattle: createEmptyLiveBattle(),
    });
  }

  it('normalizza e persiste lockManualPokedexAdd a false di default', () => {
    expect(DEFAULT_MASTER_BATTLE_OPTIONS.lockManualPokedexAdd).toBe(false);
    expect(normalizeMasterBattleOptions(undefined).lockManualPokedexAdd).toBe(false);
    expect(normalizeMasterBattleOptions({ lockManualPokedexAdd: true }).lockManualPokedexAdd).toBe(true);
    expect(buildMasterBattleOptionsFirestoreFields({ lockManualPokedexAdd: true })).toEqual({
      'arena.lockManualPokedexAdd': true,
    });
  });

  it('consegna un Pokemon regalo in Squadra (< 6) o nel Box PC (>= 6) e aggiorna Pokedex e log', () => {
    const baseRoom = makeLocalRoom();
    const playerId = 'p-gift';
    const roomWithPlayer: RoomDocument = {
      ...baseRoom,
      players: {
        ...baseRoom.players,
        [playerId]: {
          playerId,
          trainerName: 'Misty',
          trainerRank: 'rookie',
          role: 'player',
          team: [makeLocalPkmn('star-1', 'staryu')],
          pcBox: [],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'init',
        },
      },
    };

    const giftRes = applyGiftPokemonInRoomDoc(
      roomWithPlayer,
      playerId,
      { ...makeLocalPkmn('gift-1', 'psyduck'), isWild: true },
      { sourceLabel: 'Ricompensa palestra' },
      'patch-gift-1',
      5000,
    );
    expect(giftRes.ok).toBe(true);
    expect(giftRes.destination).toBe('added_to_team');
    expect(giftRes.updatedEntry?.team).toHaveLength(2);
    expect(giftRes.updatedEntry?.pokedex?.caughtSpeciesIds).toContain('psyduck');
    expect(giftRes.logEntry?.text).toContain('Misty');
    expect(giftRes.logEntry?.text).toContain('in Squadra');

    // Con squadra piena (6) va nel Box PC
    const fullRoom: RoomDocument = {
      ...roomWithPlayer,
      players: {
        ...roomWithPlayer.players,
        [playerId]: {
          ...roomWithPlayer.players[playerId],
          team: Array.from({ length: 6 }, (_, i) => makeLocalPkmn(`t-${i}`, 'staryu')),
        },
      },
    };
    const giftToPc = applyGiftPokemonInRoomDoc(
      fullRoom,
      playerId,
      makeLocalPkmn('gift-2', 'horsea'),
      undefined,
      'patch-gift-2',
      6000,
    );
    expect(giftToPc.ok).toBe(true);
    expect(giftToPc.destination).toBe('sent_to_pc');
    expect(giftToPc.updatedEntry?.pcBox).toHaveLength(1);
    expect(giftToPc.logEntry?.text).toContain('nel Box PC');
  });

  it('consente al Master di modificare Pokemon, spostarli tra Squadra/Box PC e modificare la scheda Allenatore', () => {
    const baseRoom = makeLocalRoom();
    const playerId = 'p-edit';
    const room: RoomDocument = {
      ...baseRoom,
      players: {
        ...baseRoom.players,
        [playerId]: {
          playerId,
          trainerName: 'Brock',
          trainerRank: 'standard',
          role: 'player',
          money: 200,
          team: [makeLocalPkmn('b-1', 'onix'), makeLocalPkmn('b-2', 'geodude')],
          pcBox: [makeLocalPkmn('b-pc', 'zubat')],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'init',
        },
      },
    };

    const upd = applyMasterUpdatePlayerPokemonInRoomDoc(
      room,
      playerId,
      'b-1',
      { currentHp: 2, notes: 'Stanco' },
      'team',
      'p-upd-1',
      7000,
    );
    expect(upd.ok).toBe(true);
    expect(upd.updatedPokemon?.currentHp).toBe(2);
    expect(upd.updatedEntry?.lastPatchId).toBe('p-upd-1');

    const moveToPc = applyMasterMovePlayerPokemonInRoomDoc(
      room,
      playerId,
      'b-2',
      'to_pc',
      'p-move-1',
      7100,
    );
    expect(moveToPc.ok).toBe(true);
    expect(moveToPc.updatedEntry?.team).toHaveLength(1);
    expect(moveToPc.updatedEntry?.pcBox).toHaveLength(2);

    const trainerUpd = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      playerId,
      { money: 500, badges: 2 },
      'p-tr-1',
      7200,
    );
    expect(trainerUpd.ok).toBe(true);
    expect(trainerUpd.updatedEntry?.money).toBe(500);
    expect(trainerUpd.updatedEntry?.badges).toBe(2);
    expect(trainerUpd.firestoreFields?.[`players.${playerId}.money`]).toBe(500);
  });

  it('deployNpcReplacementInRoomDoc inserisce il Pokemon PNG in wildRoster e applyPokemonPatchInRoomDoc risolve il fallback NPC', () => {
    const npcPkmn = makeLocalPkmn('npc-pkmn-1', 'vulpix');
    const npc: NpcTrainer = {
      id: 'npc-1',
      name: 'Capopalestra Blaine',
      title: 'Capopalestra',
      rank: 'standard',
      team: [npcPkmn],
    };
    const room: RoomDocument = {
      ...makeLocalRoom(),
      wildRoster: [],
      npcRoster: [npc],
    };

    const deploy = deployNpcReplacementInRoomDoc(
      room,
      {
        npcTrainerId: 'npc-1',
        nextPokemonId: 'npc-pkmn-1',
        slot: 'defender',
      },
      'p-npc-1',
      8000,
    );
    expect(deploy.ok).toBe(true);
    expect(deploy.nextArena?.defenderId).toBe(makeCombatantRef('wild', 'npc-pkmn-1'));
    const nextWild = deploy.firestoreFields?.wildRoster as PokemonInstance[];
    expect(nextWild.some((w) => w.instanceId === 'npc-pkmn-1')).toBe(true);

    // Fallback per stanze legacy senza copia in wildRoster
    const legacyPatch = applyPokemonPatchInRoomDoc(
      room,
      makeCombatantRef('wild', 'npc-pkmn-1'),
      (p) => ({ ...p, currentHp: 1 }),
      'p-npc-legacy',
      8100,
    );
    expect(legacyPatch).not.toBeNull();
    expect(legacyPatch?.target).toBe('wild');
    expect(legacyPatch?.updatedPokemon.currentHp).toBe(1);
  });

  it('rileva nomi placeholder e conflitti di nome tra playerId diversi', () => {
    expect(isPlaceholderTrainerName('')).toBe(true);
    expect(isPlaceholderTrainerName('A')).toBe(true);
    expect(isPlaceholderTrainerName('Alex')).toBe(true);
    expect(isPlaceholderTrainerName('allenatore')).toBe(true);
    expect(isPlaceholderTrainerName('GIOCATORE')).toBe(true);
    expect(isPlaceholderTrainerName('Serena')).toBe(false);

    const room: RoomDocument = {
      ...makeLocalRoom(),
      players: {
        'id-1': {
          playerId: 'id-1',
          trainerName: 'Serena',
          trainerRank: 'rookie',
          role: 'player',
          team: [makeLocalPkmn('s-1', 'fennekin')],
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'init',
        },
      },
    };

    expect(findRoomNameConflict(room, 'serena', 'id-1')).toBeNull();
    expect(findRoomNameConflict(room, '  SERENA ', 'id-2')).toEqual({
      existingPlayerId: 'id-1',
      existingName: 'Serena',
      teamCount: 1,
      role: 'player',
    });
    expect(findRoomNameConflict(room, 'Calem', 'id-2')).toBeNull();
  });

  it('applyPokemonCenterHealInRoomDoc rigenera lastPatchId, cura PS/stati/Box PC e megaCharges, e applyRemotePlayerSnapshotToGameStore riallinea useGameStore senza sporcare liveBackup', () => {
    const speciesMap = {
      pikachu: {
        id: 'pikachu',
        dexNumber: 25,
        name: 'Pikachu',
        types: ['Electric'],
        baseHp: 4,
        attributes: {
          strength: { base: 2, max: 5 },
          dexterity: { base: 3, max: 6 },
          vitality: { base: 2, max: 5 },
          special: { base: 2, max: 5 },
          insight: { base: 2, max: 5 },
        },
        skills: {},
        abilities: [],
        movesByRank: {},
      } as unknown as PokemonSpecies,
    };

    const injuredTeamMon = makeLocalPkmn('p-team-1', 'pikachu');
    injuredTeamMon.currentHp = 1;
    injuredTeamMon.statuses = [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }];

    const injuredBoxMon = makeLocalPkmn('p-box-1', 'pikachu');
    injuredBoxMon.currentHp = 2;
    injuredBoxMon.statuses = [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }];

    const room: RoomDocument = {
      ...buildFreshRoomDocument({
        roomCode: 'PKMN-9901',
        hostId: 'master-1',
        trainerName: 'Master',
        trainerRank: 'rookie',
        defenseMode: 'videogame',
        patchId: 'init-1',
        now: 1,
      }),
      players: {
        'player-1': {
          playerId: 'player-1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          role: 'player',
          team: [injuredTeamMon],
          pcBox: [injuredBoxMon],
          megaCharges: 2,
          joinedAt: 1,
          updatedAt: 1,
          lastPatchId: 'old-patch-1',
        },
      },
    };

    // Passiamo volutamente lo stesso lastPatchId precedente per verificare la rigenerazione
    const res = applyPokemonCenterHealInRoomDoc(
      room,
      ['player-1'],
      {
        speciesMap,
        includePcBox: true,
        rechargeKeyStone: true,
      },
      'old-patch-1',
      5000,
    );

    expect(res.healedPlayerIds).toEqual(['player-1']);
    expect(res.totalHealedCount).toBe(2);

    const nextPatchId = res.firestoreFields['players.player-1.lastPatchId'] as string;
    expect(typeof nextPatchId).toBe('string');
    expect(nextPatchId).not.toBe('old-patch-1');
    expect(res.firestoreFields['players.player-1.updatedAt']).toBe(5000);
    expect(res.firestoreFields['players.player-1.megaCharges']).toBe(10);

    const healedTeam = res.firestoreFields['players.player-1.team'] as PokemonInstance[];
    const healedBox = res.firestoreFields['players.player-1.pcBox'] as PokemonInstance[];
    expect(healedTeam[0].currentHp).toBeGreaterThan(1);
    expect(healedTeam[0].statuses).toEqual([]);
    expect(healedBox[0].currentHp).toBeGreaterThan(2);
    expect(healedBox[0].statuses).toEqual([]);

    // Verifica riallineamento snapshot -> useGameStore senza sporcare liveBackup
    const originalState = useGameStore.getState();
    const backupTeam = [makeLocalPkmn('backup-1', 'pikachu')];
    const backupSnapshot = {
      trainer: originalState.trainer,
      team: backupTeam,
      box: [],
      selectedTeamId: 'backup-1',
      battlefield: originalState.arena.battlefield,
      turnTracker: originalState.arena.turnTracker,
      pendingReaction: null,
      pendingReactions: [],
      activeNpcTrainerId: null,
      pendingEntryAbilities: [],
      extendedCheck: null,
      campaignJournal: originalState.campaignJournal,
      activeContest: null,
      lastNewDayReport: null,
    };

    try {
      useGameStore.setState({
        liveBackup: backupSnapshot,
        team: [injuredTeamMon],
        box: [injuredBoxMon],
        selectedTeamId: injuredTeamMon.instanceId,
        trainer: {
          ...originalState.trainer,
          megaCharges: 2,
          pcBox: [injuredBoxMon],
        },
      });

      applyRemotePlayerSnapshotToGameStore({
        team: healedTeam,
        pcBox: healedBox,
        megaCharges: 10,
      });

      const after = useGameStore.getState();
      expect(after.team[0].currentHp).toBe(healedTeam[0].currentHp);
      expect(after.team[0].statuses).toEqual([]);
      expect(after.box[0].currentHp).toBe(healedBox[0].currentHp);
      expect(after.box[0].statuses).toEqual([]);
      expect(after.trainer.megaCharges).toBe(10);
      expect(after.trainer.pcBox?.[0].currentHp).toBe(healedBox[0].currentHp);
      // liveBackup e stato persistito restano intatti
      expect(after.liveBackup?.team[0].instanceId).toBe('backup-1');
      expect(selectPersistedState(after).team[0].instanceId).toBe('backup-1');
    } finally {
      useGameStore.setState({
        liveBackup: originalState.liveBackup,
        team: originalState.team,
        box: originalState.box,
        selectedTeamId: originalState.selectedTeamId,
        trainer: originalState.trainer,
      });
    }
  });
});

describe('Wave 1 — Blocco 1A: Sicurezza ruoli, anti-hijack e guardie', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
  });

  function mockFirestoreDocTransaction(docData: RoomDocument | null) {
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => docData !== null,
            data: () => docData,
          })),
          update: txUpdate,
          set: txSet,
        };
        return cb(tx);
      },
    );
    return { txUpdate, txSet };
  }

  it('P4-C01: un Giocatore con playerId !== hostId che usa il nome del Master non può fare reclaim né ottenere role master (nemmeno con confirmReclaimExistingName: true)', async () => {
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-1101',
      hostId: 'host-master-1',
      trainerName: 'Prof. Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-1',
      now: 1000,
    });
    room.players['player-ash'] = {
      playerId: 'player-ash',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      pcBox: [],
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'p-1',
    };

    // findExistingPlayerEntry non restituisce mai l'host/master per nome
    expect(
      findExistingPlayerEntry(room, 'attacker-99', '  prof. oak  '),
    ).toBeNull();
    expect(
      findExistingPlayerEntry(room, 'attacker-99', 'PROF. OAK', {
        allowNameReclaim: true,
        preferNameReclaim: true,
      }),
    ).toBeNull();

    // joinLiveRoom blocca anche con confirmReclaimExistingName: true e senza offrire reclaim
    const { txUpdate } = mockFirestoreDocTransaction(room);
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-1101',
        playerId: 'attacker-99',
        trainerName: '  prof. oak ',
        trainerRank: 'rookie',
        confirmReclaimExistingName: true,
      }),
    ).rejects.toThrow(MASTER_NAME_RESERVED_ERROR);
    expect(txUpdate).not.toHaveBeenCalled();

    // Reclaim su un altro Giocatore bloccato se confirmReclaimExistingName !== true
    const conflictRes = await joinLiveRoom({
      roomCode: 'PIKA-1101',
      playerId: 'attacker-99',
      trainerName: 'ash',
      trainerRank: 'rookie',
    });
    expect(conflictRes.ok).toBe(false);
    if (!conflictRes.ok) {
      expect(conflictRes.nameConflict.existingPlayerId).toBe('player-ash');
      expect(conflictRes.nameConflict.role).toBe('player');
    }
    expect(txUpdate).not.toHaveBeenCalled();

    // P4-M04 edge case: client con players[playerId] già presente che conferma reclaim di un altro Giocatore non-Master
    room.players['player-red'] = {
      playerId: 'player-red',
      trainerName: 'Red',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      pcBox: [],
      joinedAt: 1002,
      updatedAt: 1002,
      lastPatchId: 'p-2',
    };
    const confirmedRes = await joinLiveRoom({
      roomCode: 'PIKA-1101',
      playerId: 'player-red',
      trainerName: '  ASH ',
      trainerRank: 'rookie',
      confirmReclaimExistingName: true,
    });
    expect(confirmedRes.ok).toBe(true);
    if (confirmedRes.ok) {
      expect(confirmedRes.playerId).toBe('player-ash');
      expect(confirmedRes.role).toBe('player');
    }
  });

  it('P4-C02: syncPlayerEntry e buildPlayerSyncFirestoreFields non includono mai role, playerId o joinedAt', async () => {
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    const entry = {
      playerId: 'player-1',
      trainerName: 'Lucia',
      trainerRank: 'rookie' as const,
      role: 'master' as const,
      team: [],
      pcBox: [],
      money: 500,
      inventory: { potion: 2 },
      megaCharges: 1,
      pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
      eggs: [],
      ribbons: [],
      badges: 0,
      badgeList: [],
      joinedAt: 123456,
      updatedAt: 200000,
      lastPatchId: 'patch-sync-1',
    };

    const fields = buildPlayerSyncFirestoreFields(entry, 300000);
    const keys = Object.keys(fields);
    expect(keys).not.toContain('players.player-1.role');
    expect(keys).not.toContain('players.player-1.playerId');
    expect(keys).not.toContain('players.player-1.joinedAt');
    expect(keys).not.toContain('role');
    expect(keys).not.toContain('playerId');
    expect(keys).not.toContain('joinedAt');

    await syncPlayerEntry('PIKA-1101', entry);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const sentPayload = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(Object.keys(sentPayload)).not.toContain('players.player-1.role');
    expect(Object.keys(sentPayload)).not.toContain('players.player-1.playerId');
    expect(Object.keys(sentPayload)).not.toContain('players.player-1.joinedAt');
  });

  it('P4-C02: le guardie di useRoomStore bloccano azioni Master-only e mutazioni su altri playerId quando role === player', async () => {
    const original = useRoomStore.getState();
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-2202',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-2',
      now: 1000,
    });
    const ownMon = makeDummyPokemon('own-1', 'Pikachu');
    const otherMon = makeDummyPokemon('other-1', 'Bulbasaur');
    room.players['player-1'] = {
      playerId: 'player-1',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [ownMon],
      pcBox: [],
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'p1',
    };
    room.players['player-2'] = {
      playerId: 'player-2',
      trainerName: 'Misty',
      trainerRank: 'rookie',
      role: 'player',
      team: [otherMon],
      pcBox: [],
      joinedAt: 1002,
      updatedAt: 1002,
      lastPatchId: 'p2',
    };

    try {
      useRoomStore.setState({
        roomCode: 'PIKA-2202',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      // Azioni Master-only rifiutate senza chiamare Firestore
      await useRoomStore.getState().setRoomDefenseMode('videogame');
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await useRoomStore.getState().setRoomHideEnemyDetails(true);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      const rewardRes = await useRoomStore
        .getState()
        .grantRoomGroupReward(['player-1'], { moneyDelta: 500 });
      expect(rewardRes.affectedCount).toBe(0);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      const snapRes = await useRoomStore
        .getState()
        .restoreRoomFromSnapshot('{}');
      expect(snapRes.ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      const npc: NpcTrainer = {
        id: 'npc-1',
        name: 'Team Rocket',
        title: 'Recluta',
        rank: 'rookie',
        team: [],
      };
      await useRoomStore.getState().saveRoomNpcTrainer(npc);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      // Operazioni PC Box / trade / ownership su altro playerId bloccate
      useRoomStore.setState({ errorMessage: null });
      const pcDepositRes = await useRoomStore
        .getState()
        .depositRoomPokemonToPcBox('other-1', 'player-2');
      expect(pcDepositRes.ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      useRoomStore.setState({ errorMessage: null });
      const tradeRes = await useRoomStore
        .getState()
        .tradeRoomMoney('player-2', 'player-1', 100);
      expect(tradeRes.ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      useRoomStore.setState({ errorMessage: null });
      const healOtherRes = await useRoomStore
        .getState()
        .applyRoomPokemonCenterHeal(['player-1', 'player-2'], { speciesMap });
      expect(healOtherRes).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      // updateRoomPokemon su Pokémon in panchina di un altro giocatore (fuori Arena) bloccato
      useRoomStore.setState({ errorMessage: null });
      await useRoomStore
        .getState()
        .updateRoomPokemon('player-2:other-1', { currentHp: 0 });
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });

  it('P4-M08, P4-N02 & P4-M03: removeRoomPcBoxPokemon/updateRoomPcBoxPokemon propagano { ok: false }, puliscono errorMessage al successo e advanceRoomRoundTransaction sincronizza turnTracker.round', async () => {
    const original = useRoomStore.getState();
    const boxMon = makeDummyPokemon('box-1', 'Eevee');
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-3303',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-3',
      now: 1000,
    });
    room.players['player-1'] = {
      playerId: 'player-1',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      pcBox: [boxMon],
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'p1',
    };
    room.arena.round = 2;
    room.arena.turnTracker = createDefaultTurnTracker(2);

    try {
      useRoomStore.setState({
        roomCode: 'PIKA-3303',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      // Fallimento rimozione Box PC (stanza assente su Firestore) -> propaga { ok: false } e imposta errorMessage
      mockFirestoreDocTransaction(null);
      const failRemove = await useRoomStore
        .getState()
        .removeRoomPcBoxPokemon('box-1');
      expect(failRemove.ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();

      // Fallimento aggiornamento Pokémon inesistente nel Box PC -> propaga { ok: false } e imposta errorMessage
      useRoomStore.setState({ errorMessage: null });
      mockFirestoreDocTransaction(room);
      const failUpdate = await useRoomStore
        .getState()
        .updateRoomPcBoxPokemon('non-existent', { nickname: 'Vaporeon' });
      expect(failUpdate.ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();

      // Mutazione riuscita pulisce errorMessage residuo
      mockFirestoreDocTransaction(room);
      const okUpdate = await useRoomStore
        .getState()
        .updateRoomPcBoxPokemon('box-1', { nickname: 'Jolteon' });
      expect(okUpdate.ok).toBe(true);
      expect(useRoomStore.getState().errorMessage).toBeNull();

      // Anche applyRoomMoveStatChange riuscito (in battaglia attiva con proprio Pokémon) pulisce errorMessage residuo
      const activeMon = makeDummyPokemon('team-1', 'Pikachu');
      room.players['player-1'].team = [activeMon];
      room.arena.battleStatus = 'active';
      room.arena.attackerId = 'player-1:team-1';
      useRoomStore.setState({ roomDoc: room, errorMessage: 'Errore precedente' });
      mockFirestoreDocTransaction(room);
      await useRoomStore.getState().applyRoomMoveStatChange('attacker', 'strength', 1);
      expect(useRoomStore.getState().errorMessage).toBeNull();

      // advanceRoomRoundTransaction aggiorna arena.round e sincronizza arena.turnTracker.round
      const { txUpdate } = mockFirestoreDocTransaction(room);
      await advanceRoomRoundTransaction('PIKA-3303');
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const roundPayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(roundPayload['arena.round']).toBe(3);
      expect(
        (roundPayload['arena.turnTracker'] as { round: number }).round,
      ).toBe(3);
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });
});

describe('Wave 1 — Blocco 1B: Resilienza offline, diff sync e connectionSeq', () => {
  type MockSnapCallback = (snap: {
    exists: () => boolean;
    data: () => RoomDocument | undefined;
    metadata: { fromCache: boolean; hasPendingWrites: boolean };
  }) => void;
  type MockErrCallback = (err: unknown) => void;

  function installSnapshotCapture() {
    const subscriptions: Array<{
      onNext: MockSnapCallback;
      onError: MockErrCallback;
      unsubscribe: ReturnType<typeof vi.fn>;
    }> = [];

    firestoreMocks.onSnapshot.mockImplementation(
      (
        ref: unknown,
        _opts: unknown,
        onNext: MockSnapCallback,
        onError: MockErrCallback,
      ) => {
        const unsubscribe = vi.fn();
        if ((ref as { type?: string } | null)?.type === 'collection') {
          return unsubscribe;
        }
        subscriptions.push({ onNext, onError, unsubscribe });
        return unsubscribe;
      },
    );

    return {
      subscriptions,
      latest: () => subscriptions[subscriptions.length - 1],
    };
  }

  function mockJoinTransaction(roomDoc: RoomDocument | null) {
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => roomDoc !== null,
            data: () => roomDoc,
          })),
          update: txUpdate,
          set: txSet,
        };
        return cb(tx);
      },
    );
    return { txUpdate, txSet };
  }

  beforeEach(async () => {
    vi.useRealTimers();
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetToDefaults();
    useRoomStore.setState({
      isOnline: true,
      errorMessage: null,
      pendingNameConflict: null,
    });
  });

  it('P4-C03: snapshot { exists: false, fromCache: true } non disconnette la stanza; snapshot server { exists: false, fromCache: false } online chiude e pulisce la sessione', async () => {
    const capture = installSnapshotCapture();
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-5101',
      hostId: 'master-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-5101',
      now: 1000,
    });
    room.players['player-ash'] = {
      playerId: 'player-ash',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [makeDummyPokemon('ash-mon-1', 'Pikachu', 6)],
      pcBox: [],
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'patch-ash-1',
    };

    useRoomStore.setState({ playerId: 'player-ash', isOnline: true });
    mockJoinTransaction(room);

    const joined = await useRoomStore.getState().joinRoom('PIKA-5101', 'Ash');
    expect(joined).toBe(true);
    expect(capture.subscriptions).toHaveLength(1);
    const sub = capture.latest();

    // 1) Snapshot da cache con exists: false -> resta in stanza in 'reconnecting', non cancella savedRoomCode
    sub.onNext({
      exists: () => false,
      data: () => undefined,
      metadata: { fromCache: true, hasPendingWrites: false },
    });

    const afterCacheMiss = useRoomStore.getState();
    expect(afterCacheMiss.status).toBe('reconnecting');
    expect(afterCacheMiss.isFromCache).toBe(true);
    expect(afterCacheMiss.roomCode).toBe('PIKA-5101');
    expect(afterCacheMiss.savedRoomCode).toBe('PIKA-5101');
    expect(afterCacheMiss.savedRole).toBe('player');
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(useGameStore.getState().liveBackup).not.toBeNull();

    // 2) Snapshot confermato dal server (!fromCache) con exists: false e online -> chiude e pulisce
    sub.onNext({
      exists: () => false,
      data: () => undefined,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    const afterServerDelete = useRoomStore.getState();
    expect(afterServerDelete.status).toBe('error');
    expect(afterServerDelete.roomCode).toBeNull();
    expect(afterServerDelete.savedRoomCode).toBeNull();
    expect(afterServerDelete.savedRole).toBeNull();
    expect(afterServerDelete.roomDoc).toBeNull();
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
    expect(useGameStore.getState().liveBackup).toBeNull();
  });

  it('P4-C04: onError pulisce il listener e setOnlineStatus(true) non forza mai connected con listener morto o isFromCache: true, ma riattacca la sottoscrizione', async () => {
    const capture = installSnapshotCapture();
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-5202',
      hostId: 'master-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-5202',
      now: 1000,
    });
    room.players['player-ash'] = {
      playerId: 'player-ash',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [makeDummyPokemon('ash-mon-2', 'Charmander', 6)],
      pcBox: [],
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'patch-ash-2',
    };

    useRoomStore.setState({ playerId: 'player-ash', isOnline: true });
    mockJoinTransaction(room);
    await useRoomStore.getState().joinRoom('PIKA-5202', 'Ash');
    const firstSub = capture.latest();

    // 1) Snapshot fromCache -> stato 'reconnecting' e setOnlineStatus(true) NON forza 'connected'
    firstSub.onNext({
      exists: () => true,
      data: () => room,
      metadata: { fromCache: true, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().isFromCache).toBe(true);

    useRoomStore.getState().setOnlineStatus(true);
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(capture.subscriptions).toHaveLength(1);

    // 2) onError transitorio -> teardown del listener vecchio, preserva roomCode/savedRoomCode, stato 'reconnecting'
    firstSub.onError({ code: 'unavailable', message: 'Network lost' });
    expect(firstSub.unsubscribe).toHaveBeenCalledTimes(1);
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(useRoomStore.getState().roomCode).toBe('PIKA-5202');
    expect(useRoomStore.getState().savedRoomCode).toBe('PIKA-5202');

    // 3) Torna online -> NON forza 'connected' col listener morto, ma riattacca onSnapshot
    useRoomStore.getState().setOnlineStatus(true);
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(capture.subscriptions).toHaveLength(2);

    // 4) Il nuovo listener riceve uno snapshot confermato dal server -> ora passa a 'connected'
    const secondSub = capture.latest();
    secondSub.onNext({
      exists: () => true,
      data: () => room,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().status).toBe('connected');
    expect(useRoomStore.getState().isFromCache).toBe(false);

    // 5) Errore permission-denied -> teardown, uscita dalla sessione live e stato 'error'
    secondSub.onError({ code: 'permission-denied', message: 'Denied' });
    expect(secondSub.unsubscribe).toHaveBeenCalledTimes(1);
    expect(useRoomStore.getState().status).toBe('error');
    expect(useRoomStore.getState().roomCode).toBeNull();
    expect(useGameStore.getState().liveBackup).toBeNull();
  });

  it('P4-C06: buildPlayerSyncFirestoreFields emette SOLO i sotto-campi modificati, esclude role/playerId/joinedAt, salta scritture vuote e fa merge/flush anti-race', async () => {
    firestoreMocks.updateDoc.mockResolvedValue(undefined);

    const prevEntry = {
      playerId: 'player-1',
      trainerName: 'Lucia',
      trainerRank: 'rookie' as const,
      role: 'player' as const,
      team: [makeDummyPokemon('mon-1', 'Piplup', 6)],
      pcBox: [],
      money: 500,
      inventory: { potion: 2 },
      megaCharges: 1,
      pokedex: { seenSpeciesIds: ['bulbasaur'], caughtSpeciesIds: [] },
      eggs: [],
      ribbons: ['Fiocco Bellezza'],
      badges: 1,
      badgeList: [],
      joinedAt: 1000,
      updatedAt: 2000,
      lastPatchId: 'patch-prev',
    };

    // Solo money cambia -> gli altri sotto-campi NON devono essere nel payload
    const nextEntry = {
      ...prevEntry,
      role: 'master' as const,
      money: 750,
      updatedAt: 3000,
      lastPatchId: 'patch-next',
    };

    const diffFields = buildPlayerSyncFirestoreFields(nextEntry, 4000, prevEntry);
    const keys = Object.keys(diffFields);
    expect(keys).toEqual([
      'players.player-1.money',
      'players.player-1.updatedAt',
      'players.player-1.lastPatchId',
      'updatedAt',
    ]);
    expect(diffFields['players.player-1.money']).toBe(750);
    expect(keys).not.toContain('players.player-1.team');
    expect(keys).not.toContain('players.player-1.inventory');
    expect(keys).not.toContain('players.player-1.badges');
    expect(keys).not.toContain('players.player-1.role');
    expect(keys).not.toContain('players.player-1.playerId');
    expect(keys).not.toContain('players.player-1.joinedAt');

    // Nessun campo modificato -> payload vuoto e syncPlayerEntry non chiama updateDoc
    const noChangeFields = buildPlayerSyncFirestoreFields(
      { ...prevEntry, updatedAt: 5000, lastPatchId: 'patch-noop' },
      5000,
      prevEntry,
    );
    expect(noChangeFields).toEqual({});
    await syncPlayerEntry(
      'PIKA-5303',
      { ...prevEntry, updatedAt: 5000, lastPatchId: 'patch-noop' },
      prevEntry,
    );
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // Merge per campo su snapshot remoto con edit locale sul timer debounced + flush prima di transazione
    vi.useFakeTimers();
    const capture = installSnapshotCapture();
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-5303',
      hostId: 'master-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-5303',
      now: 1000,
    });
    room.players['player-1'] = prevEntry;

    useRoomStore.setState({ playerId: 'player-1', isOnline: true });
    mockJoinTransaction(room);
    await useRoomStore.getState().joinRoom('PIKA-5303', 'Lucia');
    const sub = capture.latest();

    // Utente modifica localmente trainerName (timer debounced attivo, non ancora scaduto)
    useGameStore.setState((s) => ({
      trainer: { ...s.trainer, name: 'Lucia Campione' },
    }));

    // Arriva uno snapshot remoto dal Master che aumenta money a 900
    const remoteRewardDoc: RoomDocument = {
      ...room,
      players: {
        ...room.players,
        'player-1': {
          ...prevEntry,
          money: 900,
          lastPatchId: 'patch-master-reward',
        },
      },
    };
    sub.onNext({
      exists: () => true,
      data: () => remoteRewardDoc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    // Merge per campo: money remoto (900) applicato, trainerName locale sporco ('Lucia Campione') preservato
    expect(useGameStore.getState().trainer.money).toBe(900);
    expect(useGameStore.getState().trainer.name).toBe('Lucia Campione');

    // Parte una transazione server-side prima che scada il debounce -> flush invia SOLO trainerName
    mockJoinTransaction(remoteRewardDoc);
    await useRoomStore.getState().markRoomPokedexSeen('pikachu', 'player-1');
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const flushedPayload = firestoreMocks.updateDoc.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(flushedPayload['trainerName']).toBe('Lucia Campione');
    expect('money' in flushedPayload).toBe(false);
    vi.useRealTimers();
  });

  it('P4-M08 + P4-M09: snapshot legacy senza lastPatchId idrata comunque useGameStore al primo snapshot', async () => {
    const capture = installSnapshotCapture();
    const legacyMon = makeDummyPokemon('legacy-eevee', 'Eevee Legacy', 5);
    const legacyRoom = buildFreshRoomDocument({
      roomCode: 'PIKA-5404',
      hostId: 'master-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-5404',
      now: 1000,
    });
    legacyRoom.players['player-legacy'] = {
      playerId: 'player-legacy',
      trainerName: 'Red Legacy',
      trainerRank: 'standard',
      role: 'player',
      team: [legacyMon],
      pcBox: [],
      money: 1234,
      joinedAt: 1000,
      updatedAt: 1000,
      lastPatchId: '',
    };

    useRoomStore.setState({
      playerId: 'player-legacy',
      savedRoomCode: 'PIKA-5404',
      savedRole: 'player',
      status: 'disconnected',
      isOnline: false,
    });

    await useRoomStore.getState().reconnectSavedRoom();
    expect(capture.subscriptions).toHaveLength(1);
    expect(useGameStore.getState().team).toEqual([]);

    // Primo snapshot legacy privo di lastPatchId -> deve comunque idratare useGameStore
    capture.latest().onNext({
      exists: () => true,
      data: () => legacyRoom,
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    const hydrated = useGameStore.getState();
    expect(hydrated.team.map((p) => p.instanceId)).toEqual(['legacy-eevee']);
    expect(hydrated.trainer.name).toBe('Red Legacy');
    expect(hydrated.trainer.money).toBe(1234);
  });

  it('P4-M01 + P4-M02 + P4-N03 + P4-N04 + clearRoomLog: reconnectSavedRoom no-op se reconnecting attivo, clearRoomLog solo Master, connectionSeq, errore flush e fallback Arena NPC in leaveRoom', async () => {
    const capture = installSnapshotCapture();
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-5505',
      hostId: 'master-1',
      trainerName: 'Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-5505',
      now: 1000,
    });
    room.players['player-1'] = {
      playerId: 'player-1',
      trainerName: 'Brock',
      trainerRank: 'rookie',
      role: 'player',
      team: [makeDummyPokemon('onix-1', 'Onix', 6)],
      pcBox: [],
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'patch-brock-1',
    };

    // 1) P4-N04: reconnectSavedRoom offline con listener già attivo è no-op
    useRoomStore.setState({
      playerId: 'player-1',
      savedRoomCode: 'PIKA-5505',
      savedRole: 'player',
      status: 'disconnected',
      isOnline: false,
    });
    await useRoomStore.getState().reconnectSavedRoom();
    expect(useRoomStore.getState().status).toBe('reconnecting');
    expect(capture.subscriptions).toHaveLength(1);

    await useRoomStore.getState().reconnectSavedRoom();
    expect(capture.subscriptions).toHaveLength(1);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // 2) Micro-rifinitura 1A (P4-C02): clearRoomLog blocca i Giocatori con MASTER_ONLY_ERROR
    useRoomStore.setState({
      roomCode: 'PIKA-5505',
      role: 'player',
      status: 'connected',
      roomDoc: room,
      hasHydratedRemoteSelf: true,
      errorMessage: null,
    });
    await useRoomStore.getState().clearRoomLog();
    expect(useRoomStore.getState().errorMessage).toContain('Master');
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // 3) P4-M02 + P4-N03: leaveRoom segnala errore flush mantenendo status disconnected e preserva NPC locale in Arena
    const npcMon = makeDummyPokemon('local-npc-mon', 'Geodude PNG', 5, true);
    const localState = useGameStore.getState();
    const localTeamMonId =
      localState.liveBackup?.team[0]?.instanceId ?? localState.team[0]?.instanceId;
    const localNpcRoster = [
      {
        id: 'npc-local-1',
        name: 'Capopalestra',
        title: 'Roccia',
        rank: 'rookie' as const,
        team: [npcMon],
      },
    ];
    const localArenaWithInvalidAttacker = {
      ...(localState.liveBackup?.arena ?? localState.arena),
      attackerId: 'remote-invalid-id',
      defenderId: 'local-npc-mon',
    };
    useGameStore.setState({
      npcRoster: localNpcRoster,
      arena: localArenaWithInvalidAttacker,
      ...(localState.liveBackup
        ? {
            liveBackup: {
              ...localState.liveBackup,
              npcRoster: localNpcRoster,
              arena: localArenaWithInvalidAttacker,
            },
          }
        : {}),
    });
    useGameStore.setState((s) => ({
      trainer: { ...s.trainer, name: 'Brock Modificato' },
    }));
    firestoreMocks.updateDoc.mockRejectedValueOnce({
      code: 'unavailable',
      message: 'Offline during leave',
    });

    await useRoomStore.getState().leaveRoom();
    expect(useRoomStore.getState().status).toBe('disconnected');
    expect(useRoomStore.getState().roomCode).toBeNull();
    expect(useRoomStore.getState().errorMessage).toBeTruthy();
    // Solo attackerId invalido viene sostituito; defenderId (NPC locale) viene preservato
    expect(useGameStore.getState().arena.attackerId).toBe(localTeamMonId ?? null);
    expect(useGameStore.getState().arena.defenderId).toBe('local-npc-mon');

    // 4) P4-M01: connectionSeq scarta una joinRoom asincrona obsoleta superata da leaveRoom
    let resolveTx!: (val: unknown) => void;
    firestoreMocks.runTransaction.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveTx = resolve;
        }),
    );
    const pendingJoin = useRoomStore.getState().joinRoom('PIKA-5505', 'Brock');
    await useRoomStore.getState().leaveRoom();
    resolveTx({
      ok: true,
      roomCode: 'PIKA-5505',
      role: 'player',
      playerId: 'player-1',
      roomDoc: room,
    });
    const joinOutcome = await pendingJoin;
    expect(joinOutcome).toBe(false);
    expect(useRoomStore.getState().status).toBe('disconnected');
    expect(useRoomStore.getState().roomCode).toBeNull();
  });
});

describe('Wave 1 — Blocco 1C: Isolamento Locale ↔ Live, JSON & npcRoster', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
  });

  function mockFirestoreDocTransaction1C(docData: RoomDocument | null) {
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => docData !== null,
            data: () => docData,
          })),
          update: txUpdate,
          set: txSet,
        };
        return cb(tx);
      },
    );
    return { txUpdate, txSet };
  }

  it('P4-C05: buildFreshRoomDocument, joinLiveRoom e enterLiveSession (1ª e 2ª chiamata) non contaminano la Stanza Live con dati locali', async () => {
    const freshRoom = buildFreshRoomDocument({
      roomCode: 'PIKA-1005',
      hostId: 'host-1c',
      trainerName: 'Master Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'patch-init-1c',
      now: 1000,
    });
    expect(freshRoom.players['host-1c'].money).toBe(DEFAULT_ROOM_PLAYER_MONEY);
    expect(freshRoom.players['host-1c'].inventory).toEqual({});
    expect(freshRoom.players['host-1c'].megaCharges).toBe(10);

    mockFirestoreDocTransaction1C(freshRoom);
    const joinRes = await joinLiveRoom({
      roomCode: 'PIKA-1005',
      playerId: 'plr-new-1c',
      trainerName: 'Serena',
      trainerRank: 'rookie',
    });
    expect(joinRes.ok).toBe(true);
    if (joinRes.ok) {
      expect(joinRes.playerId).toBe('plr_test-anon-uid');
      const joinedEntry = joinRes.roomDoc.players[joinRes.playerId];
      expect(joinedEntry.money).toBe(DEFAULT_ROOM_PLAYER_MONEY);
      expect(joinedEntry.inventory).toEqual({});
      expect(joinedEntry.megaCharges).toBe(10);
    }

    try {
      useGameStore.getState().resetToDefaults();
      useGameStore.getState().updateTrainer({
        name: 'LocaleRicco',
        money: 9999,
        inventory: { 'master-ball': 7 },
        megaCharges: 2,
        pokedex: { seenSpeciesIds: ['mew'], caughtSpeciesIds: ['mew'] },
        eggs: [
          {
            id: 'egg-local-1',
            label: 'Uovo Locale',
            daysRemaining: 3,
            totalDays: 5,
            createdAt: 100,
          },
        ],
        ribbons: ['Fiocco Locale'],
        badges: 4,
        badgeList: [{ id: 'b-1', name: 'Medaglia Sasso' }],
      });

      // 1ª chiamata enterLiveSession senza campi economici/collezioni -> default puliti
      useGameStore.getState().enterLiveSession({
        team: [makeDummyPokemon('live-mon-1', 'Eevee Live')],
        trainerName: 'LivePlayer1',
        trainerRank: 'standard',
      });
      const firstLive = useGameStore.getState().trainer;
      expect(firstLive.name).toBe('LivePlayer1');
      expect(firstLive.money).toBe(DEFAULT_ROOM_PLAYER_MONEY);
      expect(firstLive.inventory).toEqual({});
      expect(firstLive.megaCharges).toBe(10);
      expect(firstLive.pokedex).toEqual({
        seenSpeciesIds: [],
        caughtSpeciesIds: [],
      });
      expect(firstLive.eggs).toEqual([]);
      expect(firstLive.ribbons).toEqual([]);
      expect(firstLive.badges).toBe(0);
      expect(firstLive.badgeList).toEqual([]);

      // 2ª chiamata enterLiveSession con liveBackup già attivo -> nessuna fuga né dal backup locale né dalla 1ª sessione
      useGameStore.getState().updateTrainer({
        money: 123,
        inventory: { pozione: 5 },
        megaCharges: 1,
      });
      useGameStore.getState().enterLiveSession({
        team: [makeDummyPokemon('live-mon-2', 'Vulpix Live')],
        trainerName: 'LivePlayer2',
        trainerRank: 'rookie',
      });
      const secondLive = useGameStore.getState().trainer;
      expect(secondLive.name).toBe('LivePlayer2');
      expect(secondLive.money).toBe(DEFAULT_ROOM_PLAYER_MONEY);
      expect(secondLive.inventory).toEqual({});
      expect(secondLive.megaCharges).toBe(10);
      expect(secondLive.pokedex).toEqual({
        seenSpeciesIds: [],
        caughtSpeciesIds: [],
      });
      expect(secondLive.eggs).toEqual([]);
      expect(secondLive.ribbons).toEqual([]);
      expect(secondLive.badges).toBe(0);
      expect(secondLive.badgeList).toEqual([]);

      // Il backup locale è intatto all'uscita
      useGameStore.getState().exitLiveSession();
      const restored = useGameStore.getState().trainer;
      expect(restored.name).toBe('LocaleRicco');
      expect(restored.money).toBe(9999);
      expect(restored.inventory).toEqual({ 'master-ball': 7 });
      expect(restored.megaCharges).toBe(2);
      expect(restored.badges).toBe(4);
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });

  it('P4-C07: importStateJson è bloccato in Stanza Live e resetToDefaults azzera tutti i campi di sessione', () => {
    try {
      useGameStore.getState().resetToDefaults();
      const exportedJson = useGameStore.getState().exportStateJson();

      const npc: NpcTrainer = {
        id: 'npc-c07',
        name: 'Brock',
        title: 'Capopalestra',
        rank: 'rookie',
        team: [makeDummyPokemon('npc-onix', 'Onix', 6, true)],
      };
      useGameStore.getState().saveNpcTrainer(npc);
      useGameStore.getState().setUiRole('master');
      startLocalExtendedCheck({
        title: 'Prova C07',
        targetSuccesses: 3,
      });
      useGameStore.getState().saveLocalCampaignJournal({
        pinnedSummary: 'Appunti C07',
        objectives: [],
        entries: [],
        updatedAt: 50,
      });

      const liveMon = makeDummyPokemon('live-c07', 'LiveMon');
      const liveBoxMon = makeDummyPokemon('live-box-c07', 'LiveBoxMon');
      useGameStore.getState().enterLiveSession({
        team: [liveMon],
        pcBox: [liveBoxMon],
        trainerName: 'LiveC07',
        trainerRank: 'rookie',
      });
      useGameStore.getState().sendMasterRequest({
        kind: 'skill_check',
        targetPlayerIds: 'all',
        subject: 'trainer',
        reason: 'Richiesta attiva in stanza',
        attribute: 'strength',
        skill: 'athletic',
      });

      const beforeImport = useGameStore.getState();
      const importRes = useGameStore.getState().importStateJson(exportedJson);
      expect(importRes.ok).toBe(false);
      if (!importRes.ok) {
        expect(importRes.error).toContain('Stanza Live');
      }
      const afterBlockedImport = useGameStore.getState();
      expect(afterBlockedImport.team).toEqual(beforeImport.team);
      expect(afterBlockedImport.box).toEqual(beforeImport.box);
      expect(afterBlockedImport.trainer).toEqual(beforeImport.trainer);
      expect(afterBlockedImport.liveBackup).toEqual(beforeImport.liveBackup);

      // resetToDefaults pulisce anche liveBackup, npcRoster, uiRole, activeMasterRequest e stato v3.0
      useGameStore.getState().saveNpcTrainer(npc);
      useGameStore.getState().resetToDefaults();
      const afterReset = useGameStore.getState();
      expect(afterReset.liveBackup).toBeNull();
      expect(afterReset.npcRoster).toEqual([]);
      expect(afterReset.uiRole).toBeNull();
      expect(afterReset.activeMasterRequest).toBeNull();
      expect(afterReset.extendedCheck).toBeNull();
      expect(afterReset.campaignJournal.pinnedSummary).toBe('');
      expect(afterReset.activeContest).toBeNull();
      expect(afterReset.lastNewDayReport).toBeNull();
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });

  it('P4-M06: enterLiveSession, selectPersistedState ed exitLiveSession isolano integralmente arena, meteo, orologio, defenseMode, roster e azzerano activeMasterRequest', () => {
    try {
      useGameStore.getState().resetToDefaults();
      const localWild = makeDummyPokemon('wild-local-m06', 'Zubat Locale', 4, true);
      const localNpc: NpcTrainer = {
        id: 'npc-local-m06',
        name: 'Misty',
        title: 'Capopalestra',
        rank: 'standard',
        team: [makeDummyPokemon('npc-staryu', 'Staryu', 5, true)],
      };

      useGameStore.getState().setDefenseMode('tabletop');
      useGameStore.getState().setWeather('rain');
      useGameStore.getState().updateSceneClock({
        day: 5,
        timeOfDay: 'night',
        environment: 'cave',
        sceneCount: 8,
      });
      useGameStore.getState().addWildPokemon(localWild);
      useGameStore.getState().saveNpcTrainer(localNpc);
      useGameStore.getState().updateArenaBattlefield({
        terrain: 'grassy',
        attackerHazards: ['spikes'],
        defenderScreens: ['reflect'],
      });
      setArenaAttacker('starter-bulbasaur');
      useGameStore.getState().setArenaModifier('attacker', 'strength', 2);
      useGameStore.getState().advanceArenaRound();
      useGameStore.getState().advanceArenaRound();
      useGameStore.getState().advanceArenaRound();
      expect(useGameStore.getState().arena.round).toBe(4);

      useGameStore.getState().enterLiveSession({
        team: [makeDummyPokemon('live-m06', 'LivePika')],
        trainerName: 'LiveM06',
        trainerRank: 'rookie',
      });

      const rightAfterEnter = useGameStore.getState();
      expect(rightAfterEnter.arena.round).toBe(1);
      expect(rightAfterEnter.arena.attackerId).toBeNull();
      expect(rightAfterEnter.arena.battlefield).toBeUndefined();
      expect(rightAfterEnter.activeMasterRequest).toBeNull();

      // Mutazioni pesanti durante la sessione Live
      useGameStore.getState().setDefenseMode('videogame');
      useGameStore.getState().setWeather('sandstorm');
      useGameStore.getState().updateSceneClock({ day: 99, timeOfDay: 'day' });
      useGameStore
        .getState()
        .addWildPokemon(makeDummyPokemon('wild-live-m06', 'LiveWild', 3, true));
      useGameStore.getState().saveNpcTrainer({
        id: 'npc-live-m06',
        name: 'Team Rocket Live',
        title: 'Recluta',
        rank: 'starter',
        team: [],
      });
      useGameStore.getState().updateArenaBattlefield({ terrain: 'electric' });
      setArenaAttacker('live-m06');
      useGameStore.getState().advanceArenaRound();
      useGameStore.getState().sendMasterRequest({
        kind: 'skill_check',
        targetPlayerIds: 'all',
        subject: 'trainer',
        reason: 'Richiesta Master Live',
        attribute: 'insight',
        skill: 'alert',
      });
      expect(useGameStore.getState().activeMasterRequest).not.toBeNull();

      // selectPersistedState conserva integralmente i valori locali originali (incluso round 4)
      const persisted = selectPersistedState(useGameStore.getState());
      expect(persisted.defenseMode).toBe('tabletop');
      expect(persisted.weather).toBe('rain');
      expect(persisted.sceneClock).toEqual({
        day: 5,
        timeOfDay: 'night',
        environment: 'cave',
        sceneCount: 8,
      });
      expect(persisted.wildRoster.some((w) => w.instanceId === 'wild-local-m06')).toBe(true);
      expect(persisted.wildRoster.some((w) => w.instanceId === 'wild-live-m06')).toBe(false);
      expect(persisted.npcRoster.map((n) => n.id)).toEqual(['npc-local-m06']);
      expect(persisted.arena.round).toBe(4);
      expect(persisted.arena.attackerId).toBe('starter-bulbasaur');
      expect(persisted.arena.attackerModifiers.strength).toBe(2);
      expect(persisted.arena.battlefield?.terrain).toBe('grassy');

      // exitLiveSession ripristina tutto e azzera activeMasterRequest
      useGameStore.getState().exitLiveSession();
      const restored = useGameStore.getState();
      expect(restored.liveBackup).toBeNull();
      expect(restored.activeMasterRequest).toBeNull();
      expect(restored.defenseMode).toBe('tabletop');
      expect(restored.weather).toBe('rain');
      expect(restored.sceneClock).toEqual({
        day: 5,
        timeOfDay: 'night',
        environment: 'cave',
        sceneCount: 8,
      });
      expect(restored.wildRoster.some((w) => w.instanceId === 'wild-local-m06')).toBe(true);
      expect(restored.wildRoster.some((w) => w.instanceId === 'wild-live-m06')).toBe(false);
      expect(restored.npcRoster.map((n) => n.id)).toEqual(['npc-local-m06']);
      expect(restored.arena.round).toBe(4);
      expect(restored.arena.attackerId).toBe('starter-bulbasaur');
      expect(restored.arena.attackerModifiers.strength).toBe(2);
      expect(restored.arena.battlefield?.terrain).toBe('grassy');
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });

  it('P4-M07: exportStateJson include npcRoster/weather, importStateJson valida e sanitizza difensivamente, resetLocalSession azzera tutti i campi v3.0', () => {
    try {
      useGameStore.getState().resetToDefaults();
      const npc: NpcTrainer = {
        id: 'npc-m07',
        name: 'Lt. Surge',
        title: 'Capopalestra',
        rank: 'standard',
        team: [makeDummyPokemon('npc-raichu', 'Raichu', 7, true)],
      };
      useGameStore.getState().saveNpcTrainer(npc);
      useGameStore.getState().setWeather('hail');

      const exported = JSON.parse(useGameStore.getState().exportStateJson()) as {
        weather?: string;
        npcRoster?: NpcTrainer[];
      };
      expect(exported.weather).toBe('hail');
      expect(exported.npcRoster).toHaveLength(1);
      expect(exported.npcRoster?.[0].id).toBe('npc-m07');

      // Rifiuta trainer non oggetto piano (stringa o array)
      const badStringTrainer = useGameStore.getState().importStateJson(
        JSON.stringify({
          version: 1,
          trainer: 'bad',
          team: [makeDummyPokemon('t-1', 'Bulba')],
        }),
      );
      expect(badStringTrainer.ok).toBe(false);

      const badArrayTrainer = useGameStore.getState().importStateJson(
        JSON.stringify({
          version: 1,
          trainer: [],
          team: [makeDummyPokemon('t-1', 'Bulba')],
        }),
      );
      expect(badArrayTrainer.ok).toBe(false);

      // Ignora elementi null/corrotti in box, wildRoster e npcRoster senza crashare e allinea trainer.pcBox
      const dirtyJson = JSON.stringify({
        version: 1,
        exportedAt: '2026-01-01T00:00:00.000Z',
        defenseMode: 'videogame',
        weather: 'sunny',
        trainer: { name: 'RedClean', money: 1500 },
        team: [makeDummyPokemon('clean-team-1', 'Charmander')],
        box: [null, 'corrupt', makeDummyPokemon('clean-box-1', 'Squirtle')],
        wildRoster: [null, 42, makeDummyPokemon('clean-wild-1', 'Rattata', 4, true)],
        npcRoster: [
          null,
          { bad: true },
          {
            id: 'npc-clean',
            name: 'Erika',
            title: 'Capopalestra',
            rank: 'standard',
            team: [null, makeDummyPokemon('npc-gloom', 'Gloom', 5, true)],
          },
        ],
      });
      const dirtyRes = useGameStore.getState().importStateJson(dirtyJson);
      expect(dirtyRes.ok).toBe(true);
      const afterDirty = useGameStore.getState();
      expect(afterDirty.weather).toBe('sunny');
      expect(afterDirty.box.map((p) => p.instanceId)).toEqual(['clean-box-1']);
      expect(afterDirty.trainer.pcBox?.map((p) => p.instanceId)).toEqual([
        'clean-box-1',
      ]);
      expect(afterDirty.wildRoster.map((p) => p.instanceId)).toEqual([
        'clean-wild-1',
      ]);
      expect(afterDirty.npcRoster).toHaveLength(1);
      expect(afterDirty.npcRoster[0].team.map((p) => p.instanceId)).toEqual([
        'npc-gloom',
      ]);

      // Se wildRoster e npcRoster sono omessi nel JSON, vengono azzerati a [] (non preservati dalla sessione precedente)
      const minimalJson = JSON.stringify({
        version: 1,
        exportedAt: '2026-01-01T00:00:00.000Z',
        defenseMode: 'videogame',
        trainer: { name: 'BlueMinimal' },
        team: [makeDummyPokemon('min-1', 'Eevee')],
      });
      const minRes = useGameStore.getState().importStateJson(minimalJson);
      expect(minRes.ok).toBe(true);
      expect(useGameStore.getState().wildRoster).toEqual([]);
      expect(useGameStore.getState().npcRoster).toEqual([]);

      // resetLocalSession azzera tutti i campi v3.0 residui + activeMasterRequest
      useGameStore.getState().saveNpcTrainer(npc);
      startLocalExtendedCheck({
        title: 'Prova Reset',
        targetSuccesses: 3,
      });
      useGameStore.getState().saveLocalCampaignJournal({
        pinnedSummary: 'Diario Reset',
        objectives: [{ id: 'o-r', text: 'Obiettivo', completed: false }],
        entries: [],
        updatedAt: 100,
      });
      useGameStore.getState().setLocalActiveContest(
        createContestState({
          title: 'Gara Reset',
          category: 'cool',
          rank: 'rookie',
          maxRounds: 1,
          participants: [],
        }),
      );
      runLocalManualNewDayTick({
        options: {
          days: 1,
          applyLongRest: false,
          rechargeKeyStone: false,
          advanceDaycare: false,
          healLethalDamage: false,
          consumeRations: false,
          advanceEggs: false,
          triggerHoneyGather: false,
          triggerRegenerator: false,
          triggerPickup: false,
        },
        speciesMap,
      });
      useGameStore.getState().sendMasterRequest({
        kind: 'skill_check',
        targetPlayerIds: 'all',
        subject: 'trainer',
        reason: 'Richiesta da azzerare',
        attribute: 'strength',
        skill: 'athletic',
      });

      useGameStore.getState().resetLocalSession();
      const afterResetLocal = useGameStore.getState();
      expect(afterResetLocal.npcRoster).toEqual([]);
      expect(afterResetLocal.extendedCheck).toBeNull();
      expect(afterResetLocal.campaignJournal).toEqual({
        pinnedSummary: '',
        objectives: [],
        entries: [],
        updatedAt: 0,
      });
      expect(afterResetLocal.activeContest).toBeNull();
      expect(afterResetLocal.lastNewDayReport).toBeNull();
      expect(afterResetLocal.activeMasterRequest).toBeNull();
      expect(afterResetLocal.sceneClock).toEqual(DEFAULT_SCENE_CLOCK);
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });

  it('P4-N01: updatePokemon e applyLocalBatonPassSwitch trovano e aggiornano correttamente i Pokémon in npcRoster', () => {
    try {
      useGameStore.getState().resetToDefaults();
      const npcMon1 = makeDummyPokemon('npc-bp-1', 'Eevee PNG', 6, true);
      const npcMon2 = makeDummyPokemon('npc-bp-2', 'Umbreon PNG', 6, true);
      const npc: NpcTrainer = {
        id: 'npc-n01',
        name: 'Rivale PNG',
        title: 'Allenatore',
        rank: 'standard',
        team: [npcMon1, npcMon2],
      };
      useGameStore.getState().saveNpcTrainer(npc);

      // updatePokemon aggiorna un Pokémon dentro npcRoster
      useGameStore
        .getState()
        .updatePokemon('npc-bp-1', { currentHp: 2, substituteHp: 3 });
      const afterUpdate = useGameStore.getState().npcRoster[0].team[0];
      expect(afterUpdate.currentHp).toBe(2);
      expect(afterUpdate.substituteHp).toBe(3);

      // applyLocalBatonPassSwitch trasferisce modificatori e Sostituto tra Pokémon dello stesso PNG
      setArenaDefender('npc-bp-1');
      useGameStore.getState().setArenaModifier('defender', 'strength', 2);
      const switched = applyLocalBatonPassSwitch({
        side: 'defender',
        outgoingPokemonId: 'npc-bp-1',
        incomingPokemonId: 'npc-bp-2',
        incomingRefId: 'npc-bp-2',
      });
      expect(switched).toBe(true);
      const afterSwitch = useGameStore.getState();
      expect(afterSwitch.arena.defenderId).toBe('npc-bp-2');
      expect(afterSwitch.arena.defenderModifiers.strength).toBe(2);
      expect(afterSwitch.npcRoster[0].team[0].substituteHp).toBeUndefined();
      expect(afterSwitch.npcRoster[0].team[0].batonPassBoostLockRecipientId).toBe('npc-bp-2');
      expect(afterSwitch.npcRoster[0].team[1].substituteHp).toBeUndefined();
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });
});

describe('Wave 1 — Blocco 1D: Arena, Reazioni, Abilità, Switch & Fine Round (roomHelpers)', () => {
  function mk1dSpecies(id: string, name: string, baseHp: number): PokemonSpecies {
    return {
      id,
      dexNumber: 900,
      name,
      types: ['Normal'],
      baseHp,
      attributes: {
        strength: { base: 2, max: 5 },
        dexterity: { base: 2, max: 5 },
        vitality: { base: 2, max: 5 },
        special: { base: 2, max: 5 },
        insight: { base: 2, max: 5 },
      },
      skills: {},
      abilities: [],
      movesByRank: {},
    } as unknown as PokemonSpecies;
  }

  function mk1dMon(
    instanceId: string,
    nickname: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance {
    return normalizePokemonInstance({
      ...makeDummyPokemon(instanceId, nickname, 6, false),
      ...overrides,
    });
  }

  function mk1dRoom(code: string): RoomDocument {
    return normalizeRoomDocument(
      buildFreshRoomDocument({
        roomCode: code,
        hostId: 'master-1',
        trainerName: 'Master',
        trainerRank: 'master',
        defenseMode: 'videogame',
        patchId: `init_${code}`,
        now: 1000,
      }),
    );
  }

  it('P3-C01: normalizePendingReactions, normalizeArenaState e resolvePendingReactionByIdInArena recuperano, risolvono e chiudono una reazione 1v1 legacy su arena.pendingReaction', () => {
    const legacyPrompt = createPendingReactionPrompt(
      {
        attackerRefId: 'plr_1:atk-1',
        attackerName: 'Pikachu',
        defenderRefId: 'wild:def-1',
        defenderName: 'Rattata',
        moveId: 'quick-attack',
        moveName: 'Attacco Rapido',
        accuracySuccesses: 2,
      },
      1000,
    );

    expect(normalizePendingReactions([], legacyPrompt)).toHaveLength(1);
    expect(normalizePendingReactions([], legacyPrompt)[0].id).toBe(legacyPrompt.id);

    const normalizedArena = normalizeArenaState({
      ...createEmptyArenaState(),
      pendingReaction: legacyPrompt,
      pendingReactions: [],
    });
    expect(normalizedArena.pendingReaction?.id).toBe(legacyPrompt.id);
    expect(normalizedArena.pendingReactions).toHaveLength(1);

    const resolvedRes = resolvePendingReactionByIdInArena({
      arena: {
        ...createEmptyArenaState(),
        pendingReaction: legacyPrompt,
        pendingReactions: [],
      },
      resolution: {
        promptId: legacyPrompt.id,
        choice: 'dodge',
        summary: 'Schivato in extremis',
      },
      now: 1010,
    });
    expect(resolvedRes.updated).toBe(true);
    expect(resolvedRes.prompt?.status).toBe('resolved');
    expect(resolvedRes.nextArena.pendingReaction).toBeNull();

    const dismissedRes = resolvePendingReactionByIdInArena({
      arena: {
        ...createEmptyArenaState(),
        pendingReaction: legacyPrompt,
        pendingReactions: [],
      },
      resolution: {
        promptId: legacyPrompt.id,
        status: 'dismissed',
        summary: 'Chiusa dal Master',
      },
      now: 1020,
    });
    expect(dismissedRes.updated).toBe(true);
    expect(dismissedRes.prompt?.status).toBe('dismissed');
    expect(dismissedRes.nextArena.pendingReaction).toBeNull();
    expect(dismissedRes.nextArena.pendingReactions).toEqual([]);
  });

  it('P3-C02 & P3-M03: Sosia su slot secondario preserva vitality e copia modifierChannels (con e senza opponentSpecies); Prepotenza multi-bersaglio valuta ogni bersaglio singolarmente', () => {
    const targetSpecies =
      speciesMap.charmander ?? Object.values(speciesMap)[0];
    const allyPrimary = mk1dMon('ally-1', 'Bulbasaur');
    const dittoSlot2 = mk1dMon('ditto-2', 'Ditto', {
      speciesId: 'ditto',
      abilityId: 'sosia',
      attributes: {
        strength: 1,
        dexterity: 2,
        vitality: 2,
        special: 1,
        insight: 2,
      },
      currentHp: 5,
      knownMoveIds: ['transform'],
    });
    const foePrimary = mk1dMon('foe-1', 'Zubat', { isWild: true });
    const foeSlot2 = mk1dMon('foe-2', 'Charmander', {
      speciesId: targetSpecies.id,
      isWild: true,
      abilityId: 'blaze',
      attributes: {
        strength: 4,
        dexterity: 4,
        vitality: 5,
        special: 3,
        insight: 3,
      },
      knownMoveIds: ['ember', 'scratch'],
    });

    const imposterPrompt: PendingEntryAbilityPrompt = {
      id: 'ea-imposter-2v2',
      combatantRefId: 'plr_1:ditto-2',
      targetRefId: 'wild:foe-2',
      pokemonId: 'ditto-2',
      pokemonName: 'Ditto',
      side: 'attacker',
      abilityId: 'sosia',
      abilityNameIt: 'Sosia',
      effectKind: 'imposter',
      summaryIt: 'Copia statistiche e mosse del bersaglio',
    };

    const baseRoom = mk1dRoom('SOSIA2');
    const room: RoomDocument = normalizeRoomDocument({
      ...baseRoom,
      players: {
        ...baseRoom.players,
        plr_1: {
          playerId: 'plr_1',
          trainerName: 'Red',
          trainerRank: 'rookie',
          role: 'player',
          team: [allyPrimary, dittoSlot2],
          pcBox: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init_p1',
        },
      },
      wildRoster: [foePrimary, foeSlot2],
      arena: {
        ...baseRoom.arena,
        attackerId: 'plr_1:ally-1',
        defenderId: 'wild:foe-1',
        defenderModifiers: { strength: 2, defense: -1 },
        defenderModifierChannels: {
          strength: { buff: 2, debuff: 0 },
          defense: { buff: 0, debuff: 1 },
        },
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '2v2',
          allySideIds: ['plr_1:ally-1', 'plr_1:ditto-2'],
          foeSideIds: ['wild:foe-1', 'wild:foe-2'],
        },
        pendingEntryAbilities: [imposterPrompt],
      },
    });

    // Senza opponentSpecies né speciesMap: salva comunque transformedState reversibile preservando vitality e copia modifierChannels
    const noSpeciesRes = applyEntryAbilityPromptInRoomDoc(
      room,
      'ea-imposter-2v2',
      undefined,
      2005,
    );
    expect(noSpeciesRes.applied).toBe(true);
    expect(noSpeciesRes.updatedActorPokemon?.transformedState?.copiedSpeciesId).toBe(
      targetSpecies.id,
    );
    expect(
      noSpeciesRes.updatedActorPokemon?.transformedState?.originalAttributes.vitality,
    ).toBe(2);
    expect(noSpeciesRes.updatedActorPokemon?.attributes.vitality).toBe(2);
    expect(noSpeciesRes.updatedActorPokemon?.attributes.strength).toBe(4);
    expect(noSpeciesRes.updatedActorPokemon?.knownMoveIds).toContain('ember');
    expect(noSpeciesRes.nextArena.attackerModifiers.strength).toBe(2);
    expect(noSpeciesRes.nextArena.attackerModifierChannels?.strength).toEqual({
      buff: 2,
      debuff: 0,
    });
    expect(noSpeciesRes.nextArena.attackerModifierChannels?.defense).toEqual({
      buff: 0,
      debuff: 1,
    });
    expect(hasUndefinedDeep(noSpeciesRes.firestoreFields)).toBe(false);

    // Con speciesMap: risolve opponentSpecies automaticamente e copia anche i tipi
    const withSpeciesRes = applyEntryAbilityPromptInRoomDoc(
      room,
      'ea-imposter-2v2',
      { speciesMap },
      2010,
    );
    expect(withSpeciesRes.applied).toBe(true);
    expect(withSpeciesRes.updatedActorPokemon?.transformedState?.copiedTypes).toEqual(
      targetSpecies.types,
    );
    expect(withSpeciesRes.updatedActorPokemon?.attributes.vitality).toBe(5);
    expect(
      withSpeciesRes.updatedActorPokemon?.transformedState?.originalAttributes.vitality,
    ).toBe(2);
    expect(withSpeciesRes.nextArena.attackerModifierChannels?.strength).toEqual({
      buff: 2,
      debuff: 0,
    });

    // P3-M03: Prepotenza multi-bersaglio su 3 bersagli eterogenei (Inversione, Corpochiaro, standard)
    const intimActor = mk1dMon('gyara-1', 'Gyarados', { abilityId: 'prepotenza' });
    const foeContrary = mk1dMon('foe-a', 'Malamar', {
      abilityId: 'inversione',
      isWild: true,
    });
    const foeImmune = mk1dMon('foe-b', 'Metang', {
      abilityId: 'corpochiaro',
      isWild: true,
    });
    const foeNormal = mk1dMon('foe-c', 'Machoke', {
      abilityId: 'overgrow',
      isWild: true,
    });

    const intimPrompt: PendingEntryAbilityPrompt = {
      id: 'ea-intim-multi',
      combatantRefId: 'plr_1:gyara-1',
      targetRefIds: ['wild:foe-a', 'wild:foe-b', 'wild:foe-c'],
      pokemonId: 'gyara-1',
      pokemonName: 'Gyarados',
      side: 'attacker',
      abilityId: 'prepotenza',
      abilityNameIt: 'Prepotenza',
      effectKind: 'intimidate',
      summaryIt: 'Riduce la Forza degli avversari',
    };

    const intimRes = applyEntryAbilityPromptInArena({
      arena: {
        ...createEmptyArenaState(),
        attackerId: 'plr_1:gyara-1',
        defenderId: 'wild:foe-a',
        pendingEntryAbilities: [intimPrompt],
      },
      weather: 'none',
      promptId: 'ea-intim-multi',
      options: {
        actorPokemon: intimActor,
        opponentPokemonsByRef: {
          'wild:foe-a': foeContrary,
          'wild:foe-b': foeImmune,
          'wild:foe-c': foeNormal,
        },
      },
      now: 2025,
    });

    expect(intimRes.applied).toBe(true);
    expect(intimRes.immuneTargetRefIds).toEqual(['wild:foe-b']);
    expect(intimRes.affectedTargetRefIds).toEqual(['wild:foe-a', 'wild:foe-c']);
    expect(intimRes.nextArena.defenderModifierChannels?.strength).toEqual({
      buff: 1,
      debuff: 1,
    });
    expect(intimRes.nextArena.defenderModifiers.strength).toBe(0);
    expect(intimRes.logEntry?.text).toContain('Inversione');
    expect(intimRes.logEntry?.text).toContain('Metang: immune');
    expect(intimRes.logEntry?.text).toContain('Machoke: -1 Forza');
  });

  it('P3-C05 & P3-M05: subentro Multi-KO pulisce uscenti, resetta slot primari e sincronizza wildRoster; deployNpcReplacementInRoomDoc preserva flag di scena e aggiorna battlefield', () => {
    const allyOut = mk1dMon('ally-out', 'Pikachu', {
      currentHp: 0,
      isSeeded: true,
      flinched: true,
      substituteHp: 2,
    });
    const allyIn = mk1dMon('ally-in', 'Eevee', { currentHp: 6 });
    const allyKeep = mk1dMon('ally-keep', 'Squirtle', { currentHp: 5 });

    const foeOut = mk1dMon('foe-out', 'Zubat', {
      currentHp: 0,
      isWild: true,
      flinched: true,
      perishSongRounds: 2,
    });
    const foeKeep = mk1dMon('foe-keep', 'Geodude', { currentHp: 5, isWild: true });
    const npcSub = mk1dMon('npc-sub', 'Arcanine', {
      currentHp: 7,
      isWild: true,
      itemKnockedOff: true,
      disguiseBroken: true,
      flinched: true,
    });

    const npcTrainer: NpcTrainer = {
      id: 'npc-gym',
      name: 'Blaine',
      title: 'Capopalestra',
      rank: 'standard',
      team: [npcSub],
    };

    const baseRoom = mk1dRoom('MKO1D1');
    const room: RoomDocument = normalizeRoomDocument({
      ...baseRoom,
      players: {
        ...baseRoom.players,
        plr_1: {
          playerId: 'plr_1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          role: 'player',
          team: [allyOut, allyIn, allyKeep],
          pcBox: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init_ash',
        },
      },
      wildRoster: [foeOut, foeKeep],
      npcRoster: [npcTrainer],
      arena: {
        ...baseRoom.arena,
        attackerId: 'plr_1:ally-out',
        defenderId: 'wild:foe-out',
        attackerActionNumber: 3,
        defenderActionNumber: 2,
        attackerModifiers: { strength: 2 },
        attackerModifierChannels: { strength: { buff: 2, debuff: 0 } },
        defenderModifiers: { defense: 1 },
        defenderModifierChannels: { defense: { buff: 1, debuff: 0 } },
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '2v2',
          allySideIds: ['plr_1:ally-out', 'plr_1:ally-keep'],
          foeSideIds: ['wild:foe-out', 'wild:foe-keep'],
          extraAttackerIds: ['plr_1:ally-keep'],
          extraDefenderIds: ['wild:foe-keep'],
        },
        turnTracker: {
          ...createDefaultTurnTracker(1),
          active: true,
          activeTurnRefId: 'plr_1:ally-out',
          entries: [
            {
              refId: 'plr_1:ally-out',
              displayName: 'Pikachu',
              side: 'players',
              baseInitiative: 4,
              initiativeDie: 3,
              initiativeTotal: 7,
              actionsUsed: 1,
              turnCompleted: false,
            },
            {
              refId: 'wild:foe-out',
              displayName: 'Zubat',
              side: 'foes',
              baseInitiative: 3,
              initiativeDie: 2,
              initiativeTotal: 5,
              actionsUsed: 0,
              turnCompleted: false,
            },
          ],
        },
      },
    });

    const mkoRes = deployMultiKoReplacementsInRoomDoc(
      room,
      {
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'plr_1:ally-out',
            replacementRefId: 'plr_1:ally-in',
            replacementDisplayName: 'Eevee',
            replacementBaseInitiative: 3,
            replacementOwnerId: 'plr_1',
          },
          {
            side: 'foe',
            replacedRefId: 'wild:foe-out',
            replacementRefId: 'wild:npc-sub',
            replacementDisplayName: 'Arcanine',
            replacementBaseInitiative: 4,
          },
        ],
      },
      'patch_mko_1d',
      3000,
    );

    expect(mkoRes.nextArena.attackerId).toBe('plr_1:ally-in');
    expect(mkoRes.nextArena.defenderId).toBe('wild:npc-sub');
    expect(mkoRes.nextArena.attackerModifiers).toEqual({});
    expect(mkoRes.nextArena.attackerModifierChannels).toEqual({});
    expect(mkoRes.nextArena.attackerActionNumber).toBe(1);
    expect(mkoRes.nextArena.defenderModifiers).toEqual({});
    expect(mkoRes.nextArena.defenderModifierChannels).toEqual({});
    expect(mkoRes.nextArena.defenderActionNumber).toBe(1);
    expect(mkoRes.nextArena.battlefield?.allySideIds).toEqual([
      'plr_1:ally-in',
      'plr_1:ally-keep',
    ]);
    expect(mkoRes.nextArena.battlefield?.foeSideIds).toEqual([
      'wild:npc-sub',
      'wild:foe-keep',
    ]);
    expect(
      mkoRes.nextArena.turnTracker?.entries.map((e) => e.refId),
    ).not.toContain('plr_1:ally-out');
    expect(
      mkoRes.nextArena.turnTracker?.entries.map((e) => e.refId),
    ).not.toContain('wild:foe-out');

    const syncedAshTeam = mkoRes.firestoreFields[
      'players.plr_1.team'
    ] as PokemonInstance[];
    const cleanedAllyOut = syncedAshTeam.find((p) => p.instanceId === 'ally-out');
    expect(cleanedAllyOut?.isSeeded).toBe(false);
    expect(cleanedAllyOut?.flinched).toBe(false);
    expect(cleanedAllyOut?.substituteHp).toBeUndefined();

    const syncedWild = mkoRes.firestoreFields.wildRoster as PokemonInstance[];
    expect(syncedWild.some((p) => p.instanceId === 'npc-sub')).toBe(true);
    const cleanedFoeOut = syncedWild.find((p) => p.instanceId === 'foe-out');
    expect(cleanedFoeOut?.flinched).toBe(false);
    expect(cleanedFoeOut?.perishSongRounds).toBeUndefined();
    expect(hasUndefinedDeep(mkoRes.firestoreFields)).toBe(false);

    // P3-M05: deployNpcReplacementInRoomDoc preserva i flag di scena sul rientrante e aggiorna i lati battlefield
    const npcDeploy = deployNpcReplacementInRoomDoc(
      room,
      {
        npcTrainerId: 'npc-gym',
        nextPokemonId: 'npc-sub',
        slot: 'defender',
        replacedCombatantRefId: 'wild:foe-out',
      },
      'patch_npc_1d',
      3050,
    );
    expect(npcDeploy.ok).toBe(true);
    expect(npcDeploy.nextPokemon?.itemKnockedOff).toBe(true);
    expect(npcDeploy.nextPokemon?.disguiseBroken).toBe(true);
    expect(npcDeploy.nextPokemon?.flinched).toBe(false);
    expect(npcDeploy.nextArena?.battlefield?.foeSideIds).toContain(
      makeCombatantRef('wild', 'npc-sub'),
    );
    expect(npcDeploy.nextArena?.battlefield?.foeSideIds).not.toContain(
      'wild:foe-out',
    );
    expect(hasUndefinedDeep(npcDeploy.firestoreFields)).toBe(false);
  });

  it('P3-M01 & P3-M02: Privazione blocca Vulneropolizza, Sostituto blocca debuff secondari, Uscita d’Emergenza scatta prima di Baccacedro senza doppio trigger ed Erbachiara preserva i buff positivi', () => {
    const attacker = mk1dMon('atk-m01', 'Weavile');
    const wpDefender = mk1dMon('def-wp', 'Dragonite', {
      heldItem: 'vulneropolizza',
      currentHp: 5,
    });

    // Privazione rimuove Vulneropolizza sullo stesso colpo -> Vulneropolizza NON deve attivarsi
    const knockRes = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: wpDefender,
        netDamage: 3,
        damageResult: {
          knockOffDefenderItem: true,
          consumeDefenderWeaknessPolicy: true,
        },
      },
      now: 4000,
    });
    expect(knockRes.defenderPokemon?.itemKnockedOff).toBe(true);
    expect(knockRes.defenderPokemon?.itemConsumedInBattle).toBeFalsy();
    expect(knockRes.nextArena.defenderModifiers.strength).toBeUndefined();
    expect(knockRes.nextArena.defenderModifiers.special).toBeUndefined();

    // Sostituto blocca debuff statistici secondari su mossa non sonora
    const subDefender = mk1dMon('def-sub', 'Snorlax', {
      substituteHp: 2,
      currentHp: 6,
    });
    const tackleMove = {
      id: 'tackle',
      name: 'Tackle',
      nameIt: 'Azione',
      type: 'Normal',
      category: 'Physical',
      power: 2,
    } as unknown as MoveData;
    const subRes = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: subDefender,
        move: tackleMove,
        defenderStatChanges: { defense: -1 },
        postMoveEffects: {
          defenderStatBoosts: { strength: -1 },
          applyLeechSeedToDefender: true,
        },
      },
      now: 4010,
    });
    expect(subRes.nextArena.defenderModifiers.defense).toBeUndefined();
    expect(subRes.nextArena.defenderModifiers.strength).toBeUndefined();
    expect(subRes.defenderPokemon?.isSeeded).toBeFalsy();

    // Uscita d'Emergenza scatta PRIMA che Baccacedro riporti i PS sopra metà
    const wimpSpecies = mk1dSpecies('golisopod-test', 'Golisopod', 5);
    const wimpDefender = mk1dMon('def-wimp', 'Golisopod', {
      speciesId: wimpSpecies.id,
      abilityId: 'passoindietro',
      heldItem: 'baccacedro',
      attributes: {
        strength: 3,
        dexterity: 2,
        vitality: 3,
        special: 2,
        insight: 2,
      },
      currentHp: 3,
    });
    const wimpRes = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: wimpDefender,
        defenderSpecies: wimpSpecies,
        defenderHpBeforeHit: 6,
        defenderMaxHp: 8,
        netDamage: 3,
      },
      now: 4020,
    });
    expect(wimpRes.defenderEmergencyPivotPokemonId).toBe('def-wimp');
    expect(wimpRes.defenderPokemon?.emergencyExitTriggered).toBe(true);
    expect(wimpRes.defenderPokemon?.currentHp).toBe(6);
    expect(wimpRes.defenderPokemon?.itemConsumedInBattle).toBe(true);

    // Se il Pokémon era già <= 50% PS prima del colpo, NON deve scattare Uscita d'Emergenza
    const alreadyLowRes = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: { ...wimpDefender, currentHp: 2, heldItem: undefined },
        defenderSpecies: wimpSpecies,
        defenderHpBeforeHit: 4,
        defenderMaxHp: 8,
        damageResult: { triggerDefenderPivot: true },
      },
      now: 4025,
    });
    expect(alreadyLowRes.defenderEmergencyPivotPokemonId).toBeUndefined();

    // Se il Pokémon (già attivato in precedenza con emergencyExitTriggered: true) si cura sopra il 50%
    // e scende di nuovo <= 50% PS (> 0), Uscita d'Emergenza deve riattivarsi (Corebook v3.0 p. 565, 577)
    const repeatWimpRes = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: {
          ...wimpDefender,
          heldItem: undefined,
          currentHp: 4,
          emergencyExitTriggered: true,
        },
        defenderSpecies: wimpSpecies,
        defenderHpBeforeHit: 6,
        defenderMaxHp: 8,
        netDamage: 2,
      },
      now: 4030,
    });
    expect(repeatWimpRes.defenderEmergencyPivotPokemonId).toBe('def-wimp');
    expect(repeatWimpRes.defenderPokemon?.emergencyExitTriggered).toBe(true);

    // P3-M02: Erbachiara (clearNegativeModifiers) azzera debuff preservando buff positivi
    const herbAttacker = mk1dMon('atk-herb', 'Cloyster', {
      heldItem: 'erbachiara',
      currentHp: 6,
    });
    const herbRes = resolveCombatHitResolutionState({
      arena: {
        ...createEmptyArenaState(),
        attackerModifiers: { strength: 1 },
        attackerModifierChannels: { strength: { buff: 1, debuff: 0 } },
      },
      weather: 'none',
      payload: {
        attackerPokemon: herbAttacker,
        attackerStatChanges: { strength: -2 },
      },
      now: 4030,
    });
    expect(herbRes.attackerPokemon?.itemConsumedInBattle).toBe(true);
    expect(herbRes.nextArena.attackerModifiers.strength).toBe(1);
    expect(herbRes.nextArena.attackerModifierChannels?.strength).toEqual({
      buff: 1,
      debuff: 0,
    });
  });

  it('P3-M04 & P3-M06: applyMultiTargetCombatHitInArena usa il lato reale e canali [-3,+3]; applyBatonPassSwitchInArena aggiorna turnTracker (isPivot), battlefield e resetta ActionNumber', () => {
    const bossMoxie = mk1dMon('boss-moxie', 'Salamence', {
      isWild: true,
      abilityId: 'arroganza',
    });
    const hitRes = applyMultiTargetCombatHitInArena({
      arena: {
        ...createEmptyArenaState(),
        attackerId: 'plr_1:ally-1',
        defenderId: 'wild:boss-moxie',
        defenderModifiers: { strength: 2 },
        defenderModifierChannels: { strength: { buff: 2, debuff: 0 } },
      },
      existingAttacker: bossMoxie,
      payload: {
        attackerRefId: 'wild:boss-moxie',
        moxieStacksGained: 3,
        targetResolutions: [
          { targetRefId: 'plr_1:ally-1', damageDealt: 5, koTriggered: true },
        ],
        logEntries: [],
      },
      now: 5000,
    });
    expect(hitRes.nextArena.attackerModifiers.strength).toBeUndefined();
    expect(hitRes.nextArena.defenderModifiers.strength).toBe(3);
    expect(hitRes.nextArena.defenderModifierChannels?.strength).toEqual({
      buff: 3,
      debuff: 0,
    });

    // P3-M06: Staffetta aggiorna turnTracker con isPivot, aggiorna battlefield e resetta ActionNumber a 1
    const bpOut = mk1dMon('bp-out', 'Ninjask', { substituteHp: 2 });
    const bpIn = mk1dMon('bp-in', 'Scizor');
    const bpRes = applyBatonPassSwitchInArena({
      arena: {
        ...createEmptyArenaState(),
        attackerId: 'plr_1:bp-out',
        defenderId: 'wild:foe-1',
        attackerActionNumber: 3,
        attackerModifiers: { strength: 2 },
        attackerModifierChannels: { strength: { buff: 2, debuff: 0 } },
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '2v2',
          allySideIds: ['plr_1:bp-out', 'plr_1:ally-2'],
          foeSideIds: ['wild:foe-1', 'wild:foe-2'],
        },
        turnTracker: {
          ...createDefaultTurnTracker(1),
          active: true,
          activeTurnRefId: 'plr_1:bp-out',
          entries: [
            {
              refId: 'plr_1:bp-out',
              displayName: 'Ninjask',
              side: 'players',
              baseInitiative: 6,
              initiativeDie: 5,
              initiativeTotal: 11,
              actionsUsed: 1,
              turnCompleted: false,
            },
          ],
        },
      },
      side: 'attacker',
      outgoingPokemon: bpOut,
      incomingPokemon: bpIn,
      incomingRefId: 'plr_1:bp-in',
      now: 5010,
    });

    expect(bpRes.nextArena.attackerId).toBe('plr_1:bp-in');
    expect(bpRes.nextArena.attackerActionNumber).toBe(1);
    expect(bpRes.nextArena.attackerModifiers.strength).toBe(2);
    expect(bpRes.nextArena.battlefield?.allySideIds).toEqual([
      'plr_1:bp-in',
      'plr_1:ally-2',
    ]);
    const switchedEntry = bpRes.nextArena.turnTracker?.entries.find(
      (e) => e.refId === 'plr_1:bp-in',
    );
    expect(switchedEntry).toBeDefined();
    expect(switchedEntry?.turnCompleted).toBe(false);
    expect(
      bpRes.nextArena.turnTracker?.entries.some((e) => e.refId === 'plr_1:bp-out'),
    ).toBe(false);
  });

  it('P3-M07 & P3-M11: applyPokemonPatchInRoomDoc gestisce team mancante e sincronizza npcRoster; applyEndOfRoundTickInArena evita overheal da Parassiseme e logga sul round in chiusura', () => {
    const npcMon = mk1dMon('npc-sync-1', 'Ninetales', {
      isWild: true,
      currentHp: 6,
    });
    const baseRoom = mk1dRoom('SYNC1D');
    const partialRoom: RoomDocument = {
      ...baseRoom,
      players: {
        ...baseRoom.players,
        broken_plr: {
          playerId: 'broken_plr',
          trainerName: 'Parziale',
          trainerRank: 'rookie',
          role: 'player',
          team: undefined as unknown as PokemonInstance[],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init_b',
        },
      },
      wildRoster: [npcMon],
      npcRoster: [
        {
          id: 'npc-sync',
          name: 'Lorelei',
          title: 'Superquattro',
          rank: 'ace',
          team: [npcMon],
        },
      ],
    };

    // Bare instanceId attraversa anche i players parziali senza crashare e sincronizza wildRoster + npcRoster
    const patchRes = applyPokemonPatchInRoomDoc(
      partialRoom,
      'npc-sync-1',
      (p) => ({ ...p, currentHp: 2 }),
      'patch_npc_sync',
      6000,
    );
    expect(patchRes).not.toBeNull();
    expect(patchRes?.target).toBe('wild');
    if (patchRes?.target === 'wild') {
      expect(patchRes.updatedWildRoster[0].currentHp).toBe(2);
      expect(patchRes.updatedNpcRoster?.[0].team[0].currentHp).toBe(2);
      expect(
        (patchRes.firestoreFields?.npcRoster as NpcTrainer[] | undefined)?.[0]?.team[0]?.currentHp,
      ).toBe(2);
      expect(hasUndefinedDeep(patchRes.firestoreFields)).toBe(false);
    }

    // P3-M11: Parassiseme non fa overheal (con species e senza maxHp/species) e log etichettati sul round in chiusura
    const normalSpecies = mk1dSpecies('norm-test', 'Eevee', 3);
    const seededAttacker = mk1dMon('atk-seed', 'Eevee', {
      speciesId: normalSpecies.id,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 3,
        special: 2,
        insight: 2,
      },
      currentHp: 5,
      isSeeded: true,
    });
    const fullHpDefender = mk1dMon('def-leech', 'Snorlax', {
      speciesId: normalSpecies.id,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 3,
        special: 2,
        insight: 2,
      },
      currentHp: 6, // maxHp derivato = baseHp(3) + vitality(3) = 6
    });

    const eorWithSpecies = applyEndOfRoundTickInArena({
      arena: { ...createEmptyArenaState(), round: 3 },
      weather: 'none',
      attacker: seededAttacker,
      defender: fullHpDefender,
      attackerSpecies: normalSpecies,
      defenderSpecies: normalSpecies,
      advanceRound: true,
      rng: () => 0.99,
      now: 6010,
    });
    expect(eorWithSpecies.nextArena.round).toBe(4);
    expect(eorWithSpecies.updatedAttacker?.currentHp).toBe(3);
    expect(eorWithSpecies.updatedDefender?.currentHp).toBe(6);
    expect(eorWithSpecies.nextArena.combatLog.length).toBeGreaterThan(0);
    for (const entry of eorWithSpecies.nextArena.combatLog) {
      expect(entry.round).toBe(3);
    }

    // Beneficiario ferito (5/6 PS) con defenderSpecies recupera solo fino al maxHp derivato (6, non 7)
    const eorCappedHeal = applyEndOfRoundTickInArena({
      arena: { ...createEmptyArenaState(), round: 4 },
      weather: 'none',
      attacker: seededAttacker,
      defender: { ...fullHpDefender, currentHp: 5 },
      attackerSpecies: normalSpecies,
      defenderSpecies: normalSpecies,
      advanceRound: true,
      rng: () => 0.99,
      now: 6015,
    });
    expect(eorCappedHeal.updatedDefender?.currentHp).toBe(6);
    expect(eorCappedHeal.nextArena.combatLog[0]?.round).toBe(4);

    // Senza defenderSpecies né defenderMaxHp: nessun overheal rispetto ai PS correnti
    const eorNoSpecies = applyEndOfRoundTickInArena({
      arena: { ...createEmptyArenaState(), round: 5 },
      weather: 'none',
      attacker: seededAttacker,
      defender: { ...fullHpDefender, currentHp: 5 },
      attackerSpecies: normalSpecies,
      advanceRound: true,
      rng: () => 0.99,
      now: 6020,
    });
    expect(eorNoSpecies.nextArena.round).toBe(6);
    expect(eorNoSpecies.updatedDefender?.currentHp).toBe(5);
    expect(eorNoSpecies.nextArena.combatLog[0]?.round).toBe(5);
  });
});

describe('Wave 1 — Blocco 1E: Normalizzatori, Snapshot, Economia, Master Edit & Integrità Firestore (roomHelpers)', () => {
  function hasUndefinedValue(val: unknown): boolean {
    if (val === undefined) return true;
    if (val === null || typeof val !== 'object') return false;
    if (Array.isArray(val)) return val.some(hasUndefinedValue);
    return Object.values(val as Record<string, unknown>).some(hasUndefinedValue);
  }

  function make1ePokemon(
    instanceId: string,
    nickname: string,
    overrides: Partial<PokemonInstance> = {},
  ): PokemonInstance {
    return {
      instanceId,
      speciesId: 'bulbasaur',
      nickname,
      rank: 'rookie',
      abilityId: 'overgrow',
      nature: 'Calma',
      isWild: false,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 3,
        special: 3,
        insight: 2,
      },
      socialAttributes: {
        tough: 2,
        cool: 2,
        beauty: 2,
        cute: 2,
        clever: 2,
      },
      skills: { brawl: 1, channel: 1, alert: 1 },
      currentHp: 6,
      currentWill: 4,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle'],
      statuses: [],
      ...overrides,
    };
  }

  function make1eRoom(overrides: Partial<RoomDocument> = {}): RoomDocument {
    const monA = make1ePokemon('mon-a', 'Bulba');
    const monB = make1ePokemon('mon-b', 'Ivysaur');
    return {
      roomCode: 'PIKA-1234',
      hostId: 'host-1',
      createdAt: 1000,
      updatedAt: 1000,
      defenseMode: 'videogame',
      weather: 'none',
      sceneClock: { ...DEFAULT_SCENE_CLOCK },
      arena: createEmptyArenaState(),
      wildRoster: [],
      npcRoster: [],
      players: {
        'host-1': {
          playerId: 'host-1',
          trainerName: 'Master',
          trainerRank: 'starter',
          role: 'master',
          team: [],
          pcBox: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init-host',
        },
        p1: {
          playerId: 'p1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          role: 'player',
          team: [monA],
          pcBox: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init-p1',
        },
        p2: {
          playerId: 'p2',
          trainerName: 'Misty',
          trainerRank: 'rookie',
          role: 'player',
          team: [monB],
          pcBox: [],
          money: 1500,
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init-p2',
        },
      },
      liveBattle: createEmptyLiveBattle(1000),
      ...overrides,
    };
  }

  it('1E.1 (P3-C03 + P3-M09): default ₽2000 nel Tick Nuovo Giorno, no-op su days<=0, deduplica player e trainerOutcomesByPlayer', () => {
    const room = make1eRoom();
    const baseOpts = {
      days: 0,
      applyLongRest: true,
      rechargeKeyStone: true,
      advanceDaycare: false,
      healLethalDamage: false,
      consumeRations: false,
      advanceEggs: false,
      triggerHoneyGather: false,
      triggerRegenerator: false,
      triggerPickup: false,
    };

    for (const invalidDays of [0, -2, Number.NaN]) {
      const noopRes = applyManualNewDayTickInRoomDoc(
        room,
        {
          targetPlayerIds: ['p1', 'p2'],
          options: { ...baseOpts, days: invalidDays },
          speciesMap,
        },
        'patch-noop',
        5000,
      );
      expect(noopRes.applied).toBe(false);
      expect(noopRes.updatedPlayerIds).toEqual([]);
      expect(noopRes.nextSceneClock.day).toBe(1);
      expect(Object.keys(noopRes.firestoreFields)).toEqual([]);
    }

    const tickRes = applyManualNewDayTickInRoomDoc(
      room,
      {
        targetPlayerIds: ['p1', 'p1', 'p2', 'p2'],
        options: { ...baseOpts, days: 1 },
        speciesMap,
      },
      'patch-day1',
      5100,
    );
    expect(tickRes.applied).toBe(true);
    expect(tickRes.updatedPlayerIds).toEqual(['p1', 'p2']);
    expect(tickRes.firestoreFields['players.p1.money']).toBe(
      DEFAULT_ROOM_PLAYER_MONEY,
    );
    expect(tickRes.firestoreFields['players.p2.money']).toBe(1500);
    expect(tickRes.report.trainerOutcomesByPlayer?.p1?.trainerName).toBe('Ash');
    expect(tickRes.report.trainerOutcomesByPlayer?.p2?.trainerName).toBe('Misty');
    expect(hasUndefinedValue(tickRes.firestoreFields)).toBe(false);

    const healRes = applyPokemonCenterHealInRoomDoc(
      room,
      ['p1', 'p1', 'p2'],
      { speciesMap },
      'patch-heal',
      5200,
    );
    expect(healRes.healedPlayerIds).toEqual(['p1', 'p2']);
    expect(healRes.firestoreFields.updatedAt).toBe(5200);
  });

  it('1E.2 (P3-C04): snapshot round-trip metadati stanza, anti-lockout host e pulizia completa battlefield/residui', () => {
    const sourceNpc: NpcTrainer = {
      id: 'npc-1',
      name: 'Brock',
      title: 'Capopalestra',
      rank: 'rookie',
      team: [make1ePokemon('npc-onix', 'Onix')],
    };
    const sourceRoom = make1eRoom({
      hostId: 'old-host',
      defenseMode: 'tabletop',
      weather: 'rain',
      hideEnemyDetails: true,
      npcRoster: [sourceNpc],
      sceneClock: { day: 4, timeOfDay: 'night', environment: 'cave', sceneCount: 3 },
      lastNewDayReport: {
        daysAdvanced: 1,
        summaryLinesIt: ['Giorno 4 completato'],
        readyToHatchEggIds: [],
        pickupFinds: [],
        honeyGatherPokedollars: 0,
        daycarePaByPokemonId: {},
        rationsConsumed: 0,
        warningsIt: [],
        trainerOutcome: {
          trainerName: 'Ash',
          restApplied: true,
          keyStoneRecharged: true,
          rationsConsumed: 0,
          lethalHealedCount: 0,
          honeyGatherPokedollars: 0,
          pickupFinds: [],
          daycarePaByPokemonId: {},
          readyToHatchEggIds: [],
          regeneratorHealedByPokemonId: {},
          warningsIt: [],
        },
      },
      arena: {
        ...createEmptyArenaState(),
        allowFreeTransformations: true,
        freePokeballs: true,
        lockManualPokedexAdd: true,
      },
      players: {
        'old-host': {
          playerId: 'old-host',
          trainerName: 'Old Master',
          trainerRank: 'starter',
          role: 'master',
          team: [],
          pcBox: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'old-h',
        },
        p1: {
          playerId: 'p1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          role: 'player',
          team: [make1ePokemon('mon-a', 'Bulba')],
          pcBox: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'old-p1',
        },
      },
    });

    const exportedJson = exportLiveRoomSnapshotJson(sourceRoom);
    const parsed = parseLiveRoomSnapshotJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.snapshot.roomData.defenseMode).toBe('tabletop');
    expect(parsed.snapshot.roomData.weather).toBe('rain');
    expect(parsed.snapshot.roomData.hideEnemyDetails).toBe(true);
    expect(parsed.snapshot.roomData.masterBattleOptions?.freePokeballs).toBe(true);
    expect(parsed.snapshot.roomData.lastNewDayReport?.daysAdvanced).toBe(1);

    const legacySnapshot = {
      ...parsed.snapshot,
      roomData: {
        ...parsed.snapshot.roomData,
      },
    };
    delete legacySnapshot.roomData.npcRoster;
    delete legacySnapshot.roomData.sceneClock;

    const dirtyTargetRoom = make1eRoom({
      roomCode: 'CHAR-9999',
      hostId: 'new-host',
      npcRoster: [sourceNpc],
      sceneClock: { day: 9, timeOfDay: 'night', environment: 'water', sceneCount: 7 },
      masterRequest: {
        id: 'req-old',
        createdAt: 900,
        targetPlayerIds: 'all',
        subject: 'trainer',
        kind: 'skill_check',
        reason: 'Vecchia richiesta',
        completedBy: [],
      },
      initiativeOrder: [
        {
          refId: 'p1:mon-a',
          name: 'Bulba',
          ownerName: 'Ash',
          initiative: 5,
          isWild: false,
        },
      ],
      activeTurnIndex: 2,
      arena: {
        ...createEmptyArenaState(),
        battlefield: {
          terrain: 'grassy',
          attackerHazards: ['stealth-rock'],
          defenderHazards: ['spikes'],
          attackerScreens: ['reflect'],
          defenderScreens: ['light-screen'],
          battleFormat: '2v2',
          allySideIds: ['p1:mon-a', 'p2:mon-b'],
          foeSideIds: ['wild:w1'],
          extraAttackerIds: ['p2:mon-b'],
          extraDefenderIds: ['wild:w2'],
          attackerTransform: { kind: 'mega' },
          defenderTransform: { kind: 'dynamax', roundsRemaining: 2 },
          attackerCover: 'half',
          defenderCover: 'full',
          envChallenge: 'sewer',
          attackerTailwindRounds: 3,
          defenderTailwindRounds: 2,
          selectedTargetIds: ['wild:w1'],
          activeRedirections: [
            {
              refId: 'p1:mon-a',
              side: 'ally',
              kind: 'follow_me',
              sourceLabel: 'Sonoqui',
              round: 1,
            },
          ],
          ballFetchTriggeredByRefIds: ['p1:mon-a'],
        },
      },
    });

    const merged = mergeSnapshotIntoRoomDoc(dirtyTargetRoom, legacySnapshot, 8000);
    expect(merged.players['new-host']?.role).toBe('master');
    expect(merged.players['old-host']).toBeUndefined();
    expect(merged.npcRoster).toEqual([]);
    expect(merged.sceneClock).toEqual(DEFAULT_SCENE_CLOCK);
    expect(merged.masterRequest).toBeNull();
    expect(merged.initiativeOrder).toBeUndefined();
    expect(merged.activeTurnIndex).toBeUndefined();
    expect(merged.defenseMode).toBe('tabletop');
    expect(merged.weather).toBe('rain');
    expect(merged.hideEnemyDetails).toBe(true);
    expect(merged.arena.freePokeballs).toBe(true);
    expect(merged.arena.lockManualPokedexAdd).toBe(true);

    const bf = merged.arena.battlefield;
    expect(bf?.battleFormat).toBe('1v1');
    expect(bf?.allySideIds).toEqual([]);
    expect(bf?.foeSideIds).toEqual([]);
    expect(bf?.extraAttackerIds).toEqual([]);
    expect(bf?.extraDefenderIds).toEqual([]);
    expect(bf?.selectedTargetIds).toEqual([]);
    expect(bf?.activeRedirections).toEqual([]);
    expect(bf?.ballFetchTriggeredByRefIds).toEqual([]);
    expect(bf && 'attackerTransform' in bf).toBe(false);
    expect(bf && 'defenderTransform' in bf).toBe(false);
    expect(bf && 'attackerCover' in bf).toBe(false);
    expect(bf && 'defenderCover' in bf).toBe(false);
    expect(bf && 'envChallenge' in bf).toBe(false);
    expect(bf && 'attackerTailwindRounds' in bf).toBe(false);
    expect(bf && 'defenderTailwindRounds' in bf).toBe(false);
  });

  it('mergeSnapshotIntoRoomDoc resets omitted mapState to default preset maps instead of inheriting pre-restore custom maps', () => {
    const preRestoreCustomMap = {
      id: 'custom-campaign-scene',
      name: 'Vecchio Dungeon',
      mode: 'exploration' as const,
      backgroundKind: 'image' as const,
      imageAssetId: 'asset-pre-restore-1',
      aspectRatio: 1.5,
      showGrid: true,
      snapToGrid: true,
      gridCols: 12,
      gridRows: 8,
      metersPerCell: 1.5,
      terrain: {},
      fogEnabled: false,
      fogCells: [],
      tokens: [
        {
          id: 'tok-old-1',
          kind: 'pokemon' as const,
          name: 'Vecchio Boss',
          affiliation: 'enemy' as const,
          x: 2,
          y: 3,
          size: 1,
          currentHp: 10,
          maxHp: 10,
          movementCells: 4,
          initiative: 6,
          statuses: [],
        },
      ],
      hotspots: [
        {
          id: 'hs-old-1',
          label: 'Trappola Vecchia',
          kind: 'info' as const,
          x: 4,
          y: 4,
        },
      ],
      updatedAt: 5000,
    };

    const dirtyTargetRoom = make1eRoom({
      roomCode: 'CHAR-9999',
      hostId: 'new-host',
      mapState: {
        activeMapId: preRestoreCustomMap.id,
        round: 4,
        updatedAt: 5000,
        maps: [preRestoreCustomMap],
      },
    });

    const exportedJson = exportLiveRoomSnapshotJson(make1eRoom({ roomCode: 'OLD-1111' }));
    const rawSnapshot = JSON.parse(exportedJson) as {
      roomData: Record<string, unknown>;
    };
    delete rawSnapshot.roomData.mapState;
    const parsedLegacy = parseLiveRoomSnapshotJson(JSON.stringify(rawSnapshot));
    expect(parsedLegacy.ok).toBe(true);
    if (!parsedLegacy.ok) return;
    expect(parsedLegacy.snapshot.roomData.mapState).toBeUndefined();

    const mergedLegacy = mergeSnapshotIntoRoomDoc(
      dirtyTargetRoom,
      parsedLegacy.snapshot,
      8500,
    );
    const expectedDefault = createDefaultRoomMapState(8500);
    expect(mergedLegacy.mapState).toEqual(expectedDefault);
    expect(mergedLegacy.mapState?.maps.some((m) => m.id === preRestoreCustomMap.id)).toBe(false);
    expect(mergedLegacy.mapState?.maps.every((m) => m.tokens.length === 0)).toBe(true);
    expect(mergedLegacy.mapState?.maps.every((m) => !m.hotspots.some((h) => h.id === 'hs-old-1'))).toBe(true);
    expect(mergedLegacy.mapState?.maps.every((m) => m.imageAssetId === undefined)).toBe(true);

    // Explicit mapState in snapshot continues to be normalized and applied
    const explicitSnapshot = {
      ...parsedLegacy.snapshot,
      roomData: {
        ...parsedLegacy.snapshot.roomData,
        mapState: {
          activeMapId: 'snapshot-custom-scene',
          round: 2,
          updatedAt: 7000,
          maps: [
            {
              ...preRestoreCustomMap,
              id: 'snapshot-custom-scene',
              name: 'Nuova Mappa Snapshot',
            },
          ],
        },
      },
    };
    const mergedExplicit = mergeSnapshotIntoRoomDoc(
      dirtyTargetRoom,
      explicitSnapshot,
      8600,
    );
    expect(mergedExplicit.mapState?.activeMapId).toBe('snapshot-custom-scene');
    expect(mergedExplicit.mapState?.maps).toHaveLength(1);
    expect(mergedExplicit.mapState?.maps[0]?.name).toBe('Nuova Mappa Snapshot');
  });

  it('1E.3 (P3-C06 + P3-N04): sanitizzazione NaN/Infinity, fallback trainingPoints ?? 0 e log narrativo grantVictory', () => {
    const legacyMon = make1ePokemon('legacy-1', 'LegacyBulba');
    delete (legacyMon as unknown as Record<string, unknown>).trainingPoints;
    const room = make1eRoom({
      players: {
        ...make1eRoom().players,
        p1: {
          ...make1eRoom().players.p1,
          team: [legacyMon],
        },
      },
    });

    const nanReward = applyGroupRewardInRoomDoc(
      room,
      ['p1'],
      {
        moneyDelta: Number.NaN,
        tpDelta: Number.POSITIVE_INFINITY,
        itemId: 'potion',
        itemQty: Number.NaN,
      },
      () => 'p-nan',
      6000,
    );
    expect(nanReward.affectedCount).toBe(0);

    const validReward = applyGroupRewardInRoomDoc(
      room,
      ['p1'],
      { moneyDelta: 250, tpDelta: 3 },
      () => 'p-ok',
      6010,
    );
    expect(validReward.updatedEntries.p1?.team[0]?.trainingPoints).toBe(3);
    expect(validReward.firestoreFields.updatedAt).toBe(6010);

    const battleEnd = completeBattleWithRewardsInRoomDoc(
      room,
      {
        grantRewards: true,
        moneyDelta: Number.NaN,
        trainingPointsDelta: 2,
        grantVictory: true,
        targetPlayerIds: ['p1'],
        cleanArena: false,
      },
      () => 'p-battle',
      6020,
    );
    const updatedTeam = battleEnd.firestoreFields['players.p1.team'] as
      | PokemonInstance[]
      | undefined;
    expect(updatedTeam?.[0]?.trainingPoints).toBe(2);
    expect(battleEnd.nextArena.combatLog[0]?.text).toContain(
      'Vittoria registrata nel diario/log di lotta',
    );

    const started = applyStartExtendedCheckInRoomDoc(
      room,
      { title: 'Scala la rupe', targetSuccesses: 5 },
      6030,
    );
    const contrib = applyExtendedCheckContributionInRoomDoc(
      { ...room, extendedCheck: started.extendedCheck },
      {
        playerId: 'p1',
        playerName: 'Ash',
        actorName: 'Bulba',
        successes: Number.NaN,
        diceRolled: Number.POSITIVE_INFINITY,
      },
      6040,
    );
    expect(contrib.ok).toBe(true);
    expect(contrib.extendedCheck?.currentSuccesses).toBe(0);
    expect(
      Number.isFinite(contrib.extendedCheck?.contributions[0]?.diceRolled ?? Number.NaN),
    ).toBe(true);
  });

  it('1E.4 (P3-M08 + P3-M13): normalizzatori resilienti, Gare con try/catch e guardia Prova Estesa conclusa', () => {
    const safePlayer = normalizeRoomPlayerEntry(
      null as unknown as RoomDocument['players'][string],
    );
    expect(safePlayer.trainerName).toBe('Allenatore');
    expect(safePlayer.team).toEqual([]);

    const safeMon = normalizePokemonInstance({
      ...make1ePokemon('m-corrupt', 'Corrupt'),
      chargingMove: 'invalid' as unknown as PokemonInstance['chargingMove'],
    });
    expect(safeMon.chargingMove).toBeNull();

    const safeNpcs = normalizeNpcRoster([
      null,
      'corrupt',
      {
        id: 'npc-ok',
        name: 'Brock',
        title: 'Capopalestra',
        rank: 'rookie',
        team: [null, make1ePokemon('np-1', 'Geodude')],
      },
    ]);
    expect(safeNpcs).toHaveLength(1);
    expect(safeNpcs[0]?.team).toHaveLength(1);

    expect(
      normalizeMasterRequest({ id: 'r1', kind: 'unknown_kind', reason: 123 }),
    ).toBeNull();
    const validReq = normalizeMasterRequest({
      id: 'r2',
      kind: 'skill_check',
      reason: null,
      targetPlayerIds: 'all',
      subject: 'trainer',
      createdAt: 100,
      completedBy: [],
    });
    expect(validReq?.reason).toBe('');

    const arrayPlayersSnapshot = parseLiveRoomSnapshotJson(
      JSON.stringify({
        format: 'pokerole-live-room-snapshot',
        version: '3.0',
        roomData: { players: [] },
      }),
    );
    expect(arrayPlayersSnapshot.ok).toBe(false);

    const baseRoom = make1eRoom();
    const normCorruptDoc = normalizeRoomDocument({
      ...baseRoom,
      extendedCheck: 'corrupt' as unknown as RoomDocument['extendedCheck'],
      activeContest: {
        id: 'c-bad',
        title: 'Gara',
        category: 'cool',
        rank: 'rookie',
        phase: 'introduction',
        currentRound: 1,
        maxRounds: 2,
        crowdHype: 0,
        participants: 'not-an-array',
        activeTurnIndex: 0,
        appeals: 'not-an-array',
        updatedAt: 100,
      } as unknown as RoomDocument['activeContest'],
    });
    expect(normCorruptDoc.extendedCheck).toBeNull();
    expect(Array.isArray(normCorruptDoc.activeContest?.participants)).toBe(true);
    expect(normCorruptDoc.activeContest?.participants).toEqual([]);

    const contest = createContestState({
      title: 'Coppa Grazia',
      category: 'cute',
      rank: 'rookie',
      maxRounds: 1,
      participants: [
        {
          id: 'cp-1',
          refId: 'p1:mon-a',
          name: 'Bulba',
          speciesId: 'bulbasaur',
          ownerPlayerId: 'p1',
          ownerName: 'Ash',
          socialStats: { tough: 2, cool: 2, beauty: 2, cute: 3, clever: 2 },
          performSkill: 2,
        },
      ],
    });
    const contestRoom: RoomDocument = { ...baseRoom, activeContest: contest };
    const badIntro = applyContestIntroInRoomDoc(contestRoom, 'missing-id', {}, 7000);
    expect(badIntro.ok).toBe(false);
    expect(typeof badIntro.reason).toBe('string');

    const badAppeal = applyContestAppealInRoomDoc(
      contestRoom,
      {
        participantId: 'missing-id',
        move: { id: 'tackle', name: 'Tackle', nameIt: 'Azione', type: 'Normal', category: 'Physical' },
      },
      7010,
    );
    expect(badAppeal.ok).toBe(false);
    expect(typeof badAppeal.reason).toBe('string');

    const badRibbon = applyAwardContestRibbonInRoomDoc(normCorruptDoc, undefined, 'rib-x', 7020);
    expect(badRibbon.ok).toBe(false);

    const closedExtRes = applyExtendedCheckContributionInRoomDoc(
      {
        ...baseRoom,
        extendedCheck: {
          id: 'ec-done',
          title: 'Già completata',
          targetSuccesses: 3,
          currentSuccesses: 3,
          currentRound: 1,
          status: 'succeeded',
          contributions: [],
          createdAt: 100,
          closedAt: 200,
        },
      },
      {
        playerId: 'p1',
        playerName: 'Ash',
        actorName: 'Bulba',
        successes: 2,
        diceRolled: 4,
      },
      7030,
    );
    expect(closedExtRes.ok).toBe(false);
    expect(closedExtRes.reason).toContain('già conclusa');
  });

  it('1E.5 (P3-M10): blocco deposito/scambio su Pokémon in Arena e switch-out/riallineamento su swap e Master move', () => {
    const monA = make1ePokemon('mon-a', 'Bulba', {
      flinched: true,
      isSeeded: true,
      trappedRounds: 2,
    });
    const monB = make1ePokemon('mon-b', 'Squirtle');
    const monC = make1ePokemon('mon-c', 'Charmander');
    const monD = make1ePokemon('mon-d', 'Psyduck');
    const refA = makeCombatantRef('p1', 'mon-a');
    const tracker = createDefaultTurnTracker(1);
    tracker.active = true;
    tracker.activeTurnRefId = refA;
    tracker.entries = [
      {
        refId: refA,
        ownerId: 'p1',
        displayName: 'Bulba',
        side: 'players',
        baseInitiative: 3,
        initiativeDie: 4,
        initiativeTotal: 7,
        actionsUsed: 0,
        turnCompleted: false,
      },
    ];

    const room = make1eRoom({
      arena: {
        ...createEmptyArenaState(),
        attackerId: refA,
        attackerModifiers: { strength: 2 },
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '1v1',
          allySideIds: [refA],
          foeSideIds: [],
        },
        turnTracker: tracker,
      },
      players: {
        ...make1eRoom().players,
        p1: {
          ...make1eRoom().players.p1,
          team: [monA, monB],
          pcBox: [monC],
        },
        p2: {
          ...make1eRoom().players.p2,
          team: [monD],
        },
      },
    });

    const depositBlocked = applyDepositPokemonInRoomDoc(room, 'p1', 'mon-a', 'dep-1', 8000);
    expect(depositBlocked.ok).toBe(false);

    const tradeBlocked = applyPokemonTradeInRoomDoc(
      room,
      'p1',
      'mon-a',
      'p2',
      'mon-d',
      speciesMap,
      () => 'trd-1',
      8010,
    );
    expect(tradeBlocked.ok).toBe(false);

    const swapRes = applySwapTeamPcBoxInRoomDoc(room, 'p1', 'mon-a', 'mon-c', 'swp-1', 8020);
    expect(swapRes.ok).toBe(true);
    const boxedAfterSwap = swapRes.updatedEntry?.pcBox?.find((p) => p.instanceId === 'mon-a');
    expect(boxedAfterSwap?.flinched).toBe(false);
    expect(boxedAfterSwap?.isSeeded).toBe(false);
    expect(boxedAfterSwap?.trappedRounds).toBe(0);
    expect(swapRes.nextArena?.attackerId).toBe(makeCombatantRef('p1', 'mon-c'));
    expect(swapRes.firestoreFields?.arena).toBeDefined();
    expect(swapRes.firestoreFields?.updatedAt).toBe(8020);

    const masterMoveRes = applyMasterMovePlayerPokemonInRoomDoc(
      room,
      'p1',
      'mon-a',
      'to_pc',
      'mm-1',
      8030,
    );
    expect(masterMoveRes.ok).toBe(true);
    expect(masterMoveRes.updatedPokemon?.flinched).toBe(false);
    expect(masterMoveRes.updatedPokemon?.isSeeded).toBe(false);
    const realignedArena = masterMoveRes.firestoreFields?.arena as RoomDocument['arena'] | undefined;
    expect(realignedArena).toBeDefined();
    expect(realignedArena?.attackerId).toBeNull();
    expect(realignedArena?.battlefield?.allySideIds).toEqual([]);
    expect(realignedArena?.turnTracker?.entries).toEqual([]);
  });

  it('1E.6 (P3-M12 + P3-M14): evoluzione con check inventario/heldItem e sanitizzazione Master Edit', () => {
    const oldSpecies = speciesMap.bulbasaur as PokemonSpecies;
    const newSpecies = speciesMap.ivysaur as PokemonSpecies;
    const room = make1eRoom();

    const missingItemEvo = applyEvolutionInRoomDoc(
      room,
      {
        targetPlayerId: 'p1',
        pokemonId: 'mon-a',
        oldSpecies,
        newSpecies,
        defenseMode: 'videogame',
        consumeInventoryItemId: 'leaf-stone',
      },
      'evo-fail',
      9000,
    );
    expect(missingItemEvo.ok).toBe(false);

    const noHeldEvo = applyEvolutionInRoomDoc(
      room,
      {
        targetPlayerId: 'p1',
        pokemonId: 'mon-a',
        oldSpecies,
        newSpecies,
        defenseMode: 'videogame',
        consumeHeldItem: true,
      },
      'evo-no-held',
      9010,
    );
    expect(noHeldEvo.ok).toBe(true);
    expect(noHeldEvo.messageIt).not.toContain('strumento tenuto consumato');

    const roomWithHeld = make1eRoom({
      players: {
        ...room.players,
        p1: {
          ...room.players.p1,
          team: [make1ePokemon('mon-a', 'Bulba', { heldItem: 'everstone' })],
        },
      },
    });
    const heldEvo = applyEvolutionInRoomDoc(
      roomWithHeld,
      {
        targetPlayerId: 'p1',
        pokemonId: 'mon-a',
        oldSpecies,
        newSpecies,
        defenseMode: 'videogame',
        consumeHeldItem: true,
      },
      'evo-held',
      9020,
    );
    expect(heldEvo.ok).toBe(true);
    expect(heldEvo.messageIt).toContain('strumento tenuto consumato');
    expect(heldEvo.updatedPokemon && 'heldItem' in heldEvo.updatedPokemon).toBe(false);
    expect(hasUndefinedValue(heldEvo.firestoreFields)).toBe(false);

    const masterPkmnEdit = applyMasterUpdatePlayerPokemonInRoomDoc(
      roomWithHeld,
      'p1',
      'mon-a',
      { nickname: undefined, heldItem: '' } as unknown as Partial<PokemonInstance>,
      'team',
      'me-1',
      9030,
    );
    expect(masterPkmnEdit.ok).toBe(true);
    expect(masterPkmnEdit.updatedPokemon?.nickname).toBe('Bulba');
    expect(
      masterPkmnEdit.updatedPokemon && 'heldItem' in masterPkmnEdit.updatedPokemon,
    ).toBe(false);
    expect(masterPkmnEdit.firestoreFields?.updatedAt).toBe(9030);

    const emptyNameOnly = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'p1',
      { trainerName: '   ' },
      'mt-0',
      9040,
    );
    expect(emptyNameOnly.ok).toBe(false);

    const masterTrainerEdit = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'p1',
      {
        trainerName: '   ',
        money: -500,
        megaCharges: Number.NaN,
        badges: 0,
        badgeList: [{ id: 'b1', name: 'Medaglia Sasso', gym: 'Plumbeopoli' }],
      },
      'mt-1',
      9050,
    );
    expect(masterTrainerEdit.ok).toBe(true);
    expect(masterTrainerEdit.updatedEntry?.trainerName).toBe('Ash');
    expect(masterTrainerEdit.updatedEntry?.money).toBe(0);
    expect(masterTrainerEdit.updatedEntry?.megaCharges).toBe(0);
    expect(masterTrainerEdit.updatedEntry?.badges).toBe(1);
    expect(masterTrainerEdit.firestoreFields?.updatedAt).toBe(9050);
    expect(hasUndefinedValue(masterTrainerEdit.firestoreFields)).toBe(false);
  });

  it('1E.7 (P3-N01/N02/N03/N05/N06 + P3-M07): rigenerazione instanceId duplicati, rimozioni inesistenti e persistenza npcRoster in patchRoomPokemonTransaction', async () => {
    const room = make1eRoom();
    const collidingWild = make1ePokemon('mon-a', 'WildBulba', { isWild: true });

    const caughtRes = applyCaughtPokemonInRoomDoc(room, 'p1', collidingWild, 'cat-1', 9500);
    expect(caughtRes.ok).toBe(true);
    const addedCatch = caughtRes.updatedEntry?.team[1];
    expect(addedCatch?.isWild).toBe(false);
    expect(addedCatch?.instanceId).not.toBe('mon-a');
    expect(caughtRes.firestoreFields?.updatedAt).toBe(9500);

    const giftRes = applyGiftPokemonInRoomDoc(room, 'p1', collidingWild, {}, 'gft-1', 9510);
    expect(giftRes.ok).toBe(true);
    const addedGift = giftRes.updatedEntry?.team[1];
    expect(addedGift?.isWild).toBe(false);
    expect(addedGift?.instanceId).not.toBe('mon-a');
    expect(giftRes.firestoreFields?.updatedAt).toBe(9510);

    const removePcMissing = applyRemovePcBoxPokemonInRoomDoc(room, 'p1', 'nonexistent', 'rm-1', 9520);
    expect(removePcMissing.ok).toBe(false);
    expect(removePcMissing.firestoreFields).toBeUndefined();

    const removeEggMissing = applyRemoveEggInRoomDoc(room, 'p1', 'egg-missing', 'rm-2', 9530);
    expect(removeEggMissing.ok).toBe(false);
    expect(removeEggMissing.firestoreFields).toBeUndefined();

    // P3-M07: patchRoomPokemonTransaction scrive tutto res.firestoreFields incluso npcRoster
    const npcMon = make1ePokemon('npc-mon-1', 'Onix', { currentHp: 8, isWild: true });
    const npcRoom = make1eRoom({
      wildRoster: [npcMon],
      npcRoster: [
        {
          id: 'npc-brock',
          name: 'Brock',
          title: 'Capopalestra',
          rank: 'rookie',
          team: [npcMon],
        },
      ],
    });
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => npcRoom,
        }),
        update: txUpdate,
      }),
    );

    await patchRoomPokemonTransaction(
      'PIKA-1234',
      makeCombatantRef('wild', 'npc-mon-1'),
      (p) => ({ ...p, currentHp: 2 }),
      'patch-1e-npc',
    );

    expect(txUpdate).toHaveBeenCalledTimes(1);
    const writtenFields = (txUpdate.mock.calls[0]?.[1] ?? {}) as Record<string, unknown>;
    const writtenWild = writtenFields.wildRoster as PokemonInstance[] | undefined;
    const writtenNpc = writtenFields.npcRoster as NpcTrainer[] | undefined;
    expect(writtenWild?.[0]?.currentHp).toBe(2);
    expect(writtenNpc?.[0]?.team?.[0]?.currentHp).toBe(2);
    expect(typeof writtenFields.updatedAt).toBe('number');
    expect(hasUndefinedValue(writtenFields)).toBe(false);
  });
});

describe('Wave 3 — Blocco 3B: P9-M03 Medicina atomica in Stanza Live', () => {
  function hasUndefinedValueDeep(value: unknown): boolean {
    if (value === undefined) return true;
    if (Array.isArray(value)) {
      return value.some((item) => hasUndefinedValueDeep(item));
    }
    if (value && typeof value === 'object') {
      return Object.values(value as Record<string, unknown>).some((v) =>
        hasUndefinedValueDeep(v),
      );
    }
    return false;
  }

  function makeMedicineRoom(): RoomDocument {
    const hurtMon = makeDummyPokemon('mon-med-1', 'Bulba', 3, false);
    const allyMon = makeDummyPokemon('mon-med-2', 'Charm', 4, false);
    const doc = buildFreshRoomDocument({
      roomCode: 'MED-1001',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'rookie',
      defenseMode: 'videogame',
      patchId: 'init-m1',
      now: 1000,
    });
    doc.players['master-1'] = {
      ...doc.players['master-1'],
      team: [hurtMon],
      inventory: { pozione: 2 },
    };
    doc.players['player-2'] = {
      playerId: 'player-2',
      trainerName: 'Misty',
      trainerRank: 'rookie',
      role: 'player',
      team: [allyMon],
      pcBox: [],
      money: DEFAULT_ROOM_PLAYER_MONEY,
      inventory: { antidoto: 1 },
      joinedAt: 1000,
      updatedAt: 1000,
      lastPatchId: 'init-p2',
    };
    return doc;
  }

  it('aggiorna atomicamente Pokémon bersaglio, inventario attore e log arena (anche Master su altro giocatore)', async () => {
    const room = makeMedicineRoom();

    const helperRes = applyMedicineTreatmentInRoomDoc(
      room,
      {
        actorPlayerId: 'master-1',
        targetPlayerId: 'player-2',
        pokemonId: 'mon-med-2',
        targetMaxHp: 8,
        successes: 2,
        mode: 'hp',
        consumedItemId: 'pozione',
      },
      'med-patch-1',
      12345,
    );

    expect(helperRes.ok).toBe(true);
    expect(helperRes.updatedPokemon?.currentHp).toBe(8);
    expect(helperRes.updatedInventory).toEqual({ pozione: 1 });
    expect(helperRes.firestoreFields).toBeDefined();
    expect(hasUndefinedValueDeep(helperRes.firestoreFields)).toBe(false);
    expect(helperRes.firestoreFields?.['players.player-2.team']).toBeDefined();
    expect(helperRes.firestoreFields?.['players.master-1.inventory']).toEqual({
      pozione: 1,
    });
    expect(helperRes.firestoreFields?.['players.master-1.lastPatchId']).toBe(
      'med-patch-1',
    );
    expect(helperRes.firestoreFields?.updatedAt).toBe(12345);

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => room,
        }),
        update: txUpdate,
      }),
    );

    const txRes = await applyRoomMedicineTransaction(
      'MED-1001',
      {
        actorPlayerId: 'master-1',
        targetPlayerId: 'master-1',
        pokemonId: 'mon-med-1',
        targetMaxHp: 8,
        successes: 2,
        mode: 'hp',
        consumedItemId: 'pozione',
      },
      'med-patch-2',
    );

    expect(txRes.ok).toBe(true);
    expect(txRes.updatedPokemon?.currentHp).toBe(7);
    expect(txRes.updatedInventory).toEqual({ pozione: 1 });
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const written = (txUpdate.mock.calls[0]?.[1] ?? {}) as Record<string, unknown>;
    expect(written['players.master-1.inventory']).toEqual({ pozione: 1 });
    expect(hasUndefinedValueDeep(written)).toBe(false);
  });

  it('non esegue scritture Firestore quando applyMedicineTreatment restituisce ok: false', async () => {
    const room = makeMedicineRoom();

    const failedHelper = applyMedicineTreatmentInRoomDoc(
      room,
      {
        actorPlayerId: 'player-2',
        targetPlayerId: 'player-2',
        pokemonId: 'mon-med-2',
        targetMaxHp: 8,
        successes: 2,
        mode: 'hp',
        consumedItemId: 'pozione-inesistente',
      },
      'med-fail-1',
      12399,
    );

    expect(failedHelper.ok).toBe(false);
    expect(failedHelper.firestoreFields).toBeUndefined();

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => room,
        }),
        update: txUpdate,
      }),
    );

    const failedTx = await applyRoomMedicineTransaction(
      'MED-1001',
      {
        actorPlayerId: 'player-2',
        targetPlayerId: 'player-2',
        pokemonId: 'mon-med-2',
        targetMaxHp: 8,
        successes: 0,
        mode: 'hp',
        consumedItemId: 'antidoto',
      },
      'med-fail-2',
    );

    expect(failedTx.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });
});

describe('Wave 3 — Blocco 3C-1: P8-C09 Uova atomiche & Riposo al Campo self-only in Live', () => {
  function hasUndefinedValueDeep(value: unknown): boolean {
    if (value === undefined) return true;
    if (Array.isArray(value)) {
      return value.some((item) => hasUndefinedValueDeep(item));
    }
    if (value && typeof value === 'object') {
      return Object.values(value as Record<string, unknown>).some((v) =>
        hasUndefinedValueDeep(v),
      );
    }
    return false;
  }

  function makeEggAndCampRoom(): RoomDocument {
    const masterMon = makeDummyPokemon('mon-egg-m1', 'Bulba', 4, false);
    const playerMon = makeDummyPokemon('mon-egg-p2', 'Squirtle', 3, false);
    const doc = buildFreshRoomDocument({
      roomCode: 'EGG-1001',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'rookie',
      defenseMode: 'videogame',
      patchId: 'init-egg-m1',
      now: 1000,
    });
    doc.players['master-1'].team = [masterMon];
    doc.players['player-2'] = {
      playerId: 'player-2',
      trainerName: 'Misty',
      trainerRank: 'rookie',
      role: 'player',
      team: [playerMon],
      pcBox: [],
      money: DEFAULT_ROOM_PLAYER_MONEY,
      inventory: { 'cibo-pokemon': 2 },
      eggs: [
        {
          id: 'egg-1',
          speciesId: 'bulbasaur',
          label: 'Uovo di Bulbasaur',
          totalDays: 5,
          daysRemaining: 3,
          createdAt: 1000,
        },
      ],
      joinedAt: 1000,
      updatedAt: 1000,
      lastPatchId: 'init-p2',
    };
    return doc;
  }

  it('aggiorna atomicamente i giorni di un Uovo con clamping 0..60 e senza scritture su errore', async () => {
    const room = makeEggAndCampRoom();

    const helperRes = applyAdjustEggDaysInRoomDoc(
      room,
      'player-2',
      'egg-1',
      -5,
      'egg-patch-1',
      22000,
    );
    expect(helperRes.ok).toBe(true);
    expect(helperRes.egg?.daysRemaining).toBe(0);
    expect(helperRes.egg?.totalDays).toBe(5);
    expect(helperRes.firestoreFields).toBeDefined();
    expect(hasUndefinedValueDeep(helperRes.firestoreFields)).toBe(false);
    expect(helperRes.firestoreFields?.['players.player-2.eggs']).toBeDefined();
    expect(helperRes.firestoreFields?.['players.player-2.lastPatchId']).toBe(
      'egg-patch-1',
    );
    expect(helperRes.firestoreFields?.updatedAt).toBe(22000);

    const invalidDelta = applyAdjustEggDaysInRoomDoc(
      room,
      'player-2',
      'egg-1',
      Number.NaN,
      'egg-patch-nan',
      22001,
    );
    expect(invalidDelta.ok).toBe(false);
    expect(invalidDelta.firestoreFields).toBeUndefined();

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => room,
        }),
        update: txUpdate,
      }),
    );

    const txRes = await adjustRoomEggDaysTransaction(
      'EGG-1001',
      'player-2',
      'egg-1',
      -1,
      'egg-patch-2',
    );
    expect(txRes.ok).toBe(true);
    expect(txRes.egg?.daysRemaining).toBe(2);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const written = (txUpdate.mock.calls[0]?.[1] ?? {}) as Record<string, unknown>;
    expect(hasUndefinedValueDeep(written)).toBe(false);

    const txUpdateMissing = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => room,
        }),
        update: txUpdateMissing,
      }),
    );
    const missingRes = await adjustRoomEggDaysTransaction(
      'EGG-1001',
      'player-2',
      'egg-missing',
      -1,
      'egg-patch-3',
    );
    expect(missingRes.ok).toBe(false);
    expect(txUpdateMissing).not.toHaveBeenCalled();
  });

  it('consente a un Giocatore non-Master il Riposo al Campo solo sulla propria squadra in Live', async () => {
    const room = makeEggAndCampRoom();
    firestoreMocks.runTransaction.mockClear();

    useRoomStore.setState({
      roomCode: 'EGG-1001',
      status: 'connected',
      role: 'player',
      playerId: 'player-2',
      roomDoc: room,
      errorMessage: null,
    });

    try {
      const blockedOther = await useRoomStore.getState().runRoomGroupRest(
        ['master-1'],
        speciesMap,
        { mode: 'camp', consumeFood: true },
      );
      expect(blockedOther.affectedCount).toBe(0);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      const blockedMixed = await useRoomStore.getState().runRoomGroupRest(
        ['player-2', 'master-1'],
        speciesMap,
        { mode: 'camp', consumeFood: true },
      );
      expect(blockedMixed.affectedCount).toBe(0);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
        callback({
          get: async () => ({
            exists: () => true,
            data: () => room,
          }),
          update: txUpdate,
        }),
      );

      const allowedSelf = await useRoomStore.getState().runRoomGroupRest(
        ['player-2'],
        speciesMap,
        { mode: 'camp', consumeFood: true },
      );
      expect(allowedSelf.affectedCount).toBe(1);
      expect(allowedSelf.affectedNames).toContain('Misty');
      expect(txUpdate).toHaveBeenCalledTimes(1);
    } finally {
      useRoomStore.setState({
        roomCode: null,
        status: 'disconnected',
        role: 'player',
        playerId: '',
        roomDoc: null,
        errorMessage: null,
      });
    }
  });
});

describe('Wave 3 — Blocco 3C-2: Gare Live difensive, turni per round, premio PNG e return strutturati', () => {
  function hasUndefinedValueDeep(value: unknown): boolean {
    if (value === undefined) return true;
    if (Array.isArray(value)) {
      return value.some((item) => hasUndefinedValueDeep(item));
    }
    if (value && typeof value === 'object') {
      return Object.values(value as Record<string, unknown>).some((v) =>
        hasUndefinedValueDeep(v),
      );
    }
    return false;
  }

  function makeContestRoom(): RoomDocument {
    const doc = buildFreshRoomDocument({
      roomCode: 'CNT-3C20',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'rookie',
      defenseMode: 'videogame',
      patchId: 'init-master',
      now: 1000,
    });
    doc.players['master-1'].team = [makeDummyPokemon('mon-m1', 'Bulba', 6, false)];
    doc.players['player-2'] = {
      playerId: 'player-2',
      trainerName: 'Lucinda',
      trainerRank: 'rookie',
      role: 'player',
      team: [makeDummyPokemon('mon-p2', 'Piplup', 6, false)],
      pcBox: [],
      money: DEFAULT_ROOM_PLAYER_MONEY,
      inventory: {},
      ribbons: [],
      joinedAt: 1000,
      updatedAt: 1000,
      lastPatchId: 'init-p2',
    };
    return doc;
  }

  it('valida stato Gara, impedisce esibizioni duplicate nel round, riconcilia turni fuori ordine e protegge il Fiocco (P8-C10, P8-C11, P8-C13)', async () => {
    const room = makeContestRoom();
    const emptyContest = createContestState({
      title: 'Gara Vuota',
      category: 'beauty',
      rank: 'rookie',
      maxRounds: 1,
      participants: [],
    });
    const rejectedEmpty = applyContestStateInRoomDoc(room, emptyContest, 2000);
    expect(rejectedEmpty.ok).toBe(false);
    expect(rejectedEmpty.firestoreFields).toBeUndefined();

    const contest = createContestState({
      id: 'contest-3c2',
      title: 'Coppa Smeraldo',
      category: 'beauty',
      rank: 'rookie',
      maxRounds: 1,
      initialPhase: 'appeal',
      participants: [
        {
          id: 'p-lucinda',
          refId: 'mon-p2',
          name: 'Piplup',
          speciesId: 'bulbasaur',
          ownerPlayerId: 'player-2',
          ownerName: 'Lucinda',
          socialStats: { tough: 2, cool: 2, beauty: 4, cute: 3, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p-npc',
          refId: 'rival-1',
          name: 'Milotic PNG',
          speciesId: 'bulbasaur',
          ownerName: 'Rivale PNG',
          socialStats: { tough: 2, cool: 2, beauty: 5, cute: 2, clever: 2 },
          performSkill: 3,
        },
      ],
    });
    contest.activeTurnIndex = 1;
    const roomWithContest: RoomDocument = { ...room, activeContest: contest };

    const introWrongPhase = applyContestIntroInRoomDoc(
      roomWithContest,
      'p-lucinda',
      {},
      2050,
    );
    expect(introWrongPhase.ok).toBe(false);
    expect(introWrongPhase.firestoreFields).toBeUndefined();

    const beautyMove = {
      id: 'bubble-beam',
      name: 'Bubble Beam',
      nameIt: 'Bollaraggio',
      type: 'Water' as const,
      category: 'Special' as const,
    };

    const appeal1 = applyContestAppealInRoomDoc(
      roomWithContest,
      { participantId: 'p-npc', move: beautyMove, rng: () => 0.9 },
      2100,
    );
    expect(appeal1.ok).toBe(true);
    expect(appeal1.finished).toBe(false);
    expect(appeal1.activeContest?.phase).toBe('appeal');
    expect(appeal1.activeContest?.activeTurnIndex).toBe(0);
    expect(hasUndefinedValueDeep(appeal1.firestoreFields)).toBe(false);

    const dupRoom: RoomDocument = { ...room, activeContest: appeal1.activeContest };
    const duplicateRes = applyContestAppealInRoomDoc(
      dupRoom,
      { participantId: 'p-npc', move: beautyMove, rng: () => 0.9 },
      2150,
    );
    expect(duplicateRes.ok).toBe(false);
    expect(duplicateRes.firestoreFields).toBeUndefined();

    const appeal2 = applyContestAppealInRoomDoc(
      dupRoom,
      { participantId: 'p-lucinda', move: beautyMove, rng: () => 0.1 },
      2200,
    );
    expect(appeal2.ok).toBe(true);
    expect(appeal2.finished).toBe(true);
    expect(appeal2.activeContest?.phase).toBe('results');
    expect(appeal2.activeContest?.winnerParticipantId).toBe('p-npc');
    expect(hasUndefinedValueDeep(appeal2.firestoreFields)).toBe(false);

    const resultsRoom: RoomDocument = { ...room, activeContest: appeal2.activeContest };
    const npcNoTarget = applyAwardContestRibbonInRoomDoc(
      resultsRoom,
      undefined,
      'rib-npc-1',
      2300,
    );
    expect(npcNoTarget.ok).toBe(false);
    expect(npcNoTarget.firestoreFields).toBeUndefined();

    const playerWinContest = {
      ...appeal2.activeContest!,
      winnerParticipantId: 'p-lucinda',
    };
    const priorityAward = applyAwardContestRibbonInRoomDoc(
      { ...room, activeContest: playerWinContest },
      'master-1',
      'rib-prio-1',
      2350,
    );
    expect(priorityAward.ok).toBe(true);
    expect(priorityAward.firestoreFields?.['players.player-2.ribbons']).toBeDefined();
    expect(priorityAward.firestoreFields?.['players.master-1.ribbons']).toBeUndefined();
    expect(hasUndefinedValueDeep(priorityAward.firestoreFields)).toBe(false);

    const txUpdateDouble = vi.fn();
    const awardedRoom: RoomDocument = {
      ...room,
      activeContest: { ...playerWinContest, ribbonAwarded: true },
    };
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => awardedRoom }),
        update: txUpdateDouble,
      }),
    );
    const doubleTx = await awardRoomContestRibbonTransaction('CNT-3C20', 'player-2');
    expect(doubleTx.ok).toBe(false);
    expect(doubleTx.errorIt).toBeTruthy();
    expect(txUpdateDouble).not.toHaveBeenCalled();

    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => false, data: () => undefined }),
        update: vi.fn(),
      }),
    );
    const missingAppeal = await rollRoomContestAppealTransaction('CNT-3C20', {
      participantId: 'p-lucinda',
      move: beautyMove,
    });
    expect(missingAppeal.ok).toBe(false);
    expect(missingAppeal.errorIt).toBeTruthy();
  });

  it('restituisce { ok, contest, errorIt } nelle azioni Gara dello store e applica guardie Master/proprietario (P8-M02, P8-C12)', async () => {
    const room = makeContestRoom();
    const activeContest = createContestState({
      id: 'contest-store-3c2',
      title: 'Coppa Diamante',
      category: 'cool',
      rank: 'rookie',
      maxRounds: 2,
      initialPhase: 'introduction',
      participants: [
        {
          id: 'p-master',
          refId: 'mon-m1',
          name: 'Bulba',
          speciesId: 'bulbasaur',
          ownerPlayerId: 'master-1',
          ownerName: 'Master',
          socialStats: { tough: 2, cool: 3, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
        {
          id: 'p-lucinda',
          refId: 'mon-p2',
          name: 'Piplup',
          speciesId: 'bulbasaur',
          ownerPlayerId: 'player-2',
          ownerName: 'Lucinda',
          socialStats: { tough: 2, cool: 3, beauty: 2, cute: 2, clever: 2 },
          performSkill: 2,
        },
      ],
    });
    room.activeContest = activeContest;
    firestoreMocks.runTransaction.mockClear();

    try {
      useRoomStore.setState({
        roomCode: 'CNT-3C20',
        status: 'connected',
        role: 'player',
        playerId: 'player-2',
        roomDoc: room,
        errorMessage: null,
      });

      const blockedClose = await useRoomStore.getState().setRoomActiveContest(null);
      expect(blockedClose.ok).toBe(false);
      expect(blockedClose.errorIt).toBeTruthy();

      const blockedAward = await useRoomStore
        .getState()
        .awardRoomContestRibbon('player-2');
      expect(blockedAward.ok).toBe(false);
      expect(blockedAward.errorIt).toBeTruthy();

      const blockedOtherIntro = await useRoomStore
        .getState()
        .rollRoomContestIntro('p-master', 0, true);
      expect(blockedOtherIntro.ok).toBe(false);
      expect(blockedOtherIntro.errorIt).toBeTruthy();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      useRoomStore.setState({
        roomCode: 'CNT-3C20',
        status: 'connected',
        role: 'master',
        playerId: 'master-1',
        roomDoc: room,
        errorMessage: null,
      });

      firestoreMocks.runTransaction.mockRejectedValueOnce(new Error('network-down'));
      const failedClose = await useRoomStore.getState().setRoomActiveContest(null);
      expect(failedClose.ok).toBe(false);
      expect(failedClose.contest).toBeNull();
      expect(failedClose.errorIt).toContain('network-down');

      const txUpdateClose = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
        callback({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdateClose,
        }),
      );
      const okClose = await setRoomActiveContestTransaction('CNT-3C20', null);
      expect(okClose.ok).toBe(true);
      expect(okClose.activeContest).toBeNull();
      expect(txUpdateClose).toHaveBeenCalledTimes(1);

      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
        callback({
          get: async () => ({ exists: () => true, data: () => room }),
          update: vi.fn(),
        }),
      );
      const storeClose = await useRoomStore.getState().setRoomActiveContest(null);
      expect(storeClose.ok).toBe(true);
      expect(storeClose.contest).toBeNull();
    } finally {
      useRoomStore.setState({
        roomCode: null,
        status: 'disconnected',
        role: 'player',
        playerId: '',
        roomDoc: null,
        errorMessage: null,
      });
    }
  });
});

describe('Wave 4 — Blocco 4A-1: Inspector Master, Medaglie Legacy & Transazioni Atomiche', () => {
  function hasUndefinedValueDeep(value: unknown): boolean {
    if (value === undefined) return true;
    if (Array.isArray(value)) {
      return value.some((item) => hasUndefinedValueDeep(item));
    }
    if (value && typeof value === 'object') {
      return Object.values(value as Record<string, unknown>).some((v) =>
        hasUndefinedValueDeep(v),
      );
    }
    return false;
  }

  function makeWave4InspectorRoom(roomCode: string, now: number): RoomDocument {
    const doc = buildFreshRoomDocument({
      roomCode,
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: `init-${roomCode}`,
      now,
    });
    const monA: PokemonInstance = {
      ...makeDummyPokemon('mon-w4-a', 'Staryu', 4, false),
      currentWill: 3,
      trainingPoints: 2,
      statuses: [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }],
      heldItem: 'oran-berry',
      notes: 'Nota iniziale',
    };
    const monB = makeDummyPokemon('mon-w4-b', 'Psyduck', 6, false);
    doc.players['player-2'] = {
      playerId: 'player-2',
      trainerName: 'Misty',
      trainerRank: 'rookie',
      role: 'player',
      team: [monA, monB],
      pcBox: [],
      money: 1500,
      inventory: { potion: 2, 'poke-ball': 3 },
      megaCharges: 8,
      pokedex: { seenSpeciesIds: ['bulbasaur'], caughtSpeciesIds: ['bulbasaur'] },
      badges: 5,
      badgeList: [
        { id: 'b-1', name: 'Medaglia Cascata' },
        { id: 'b-2', name: 'Medaglia Tuono' },
      ],
      ribbons: ['Fiocco Bellezza', 'Fiocco Classe'],
      eggs: [
        {
          id: 'egg-a',
          speciesId: 'bulbasaur',
          label: 'Uovo A',
          totalDays: 5,
          daysRemaining: 3,
          createdAt: now,
        },
        {
          id: 'egg-b',
          speciesId: 'bulbasaur',
          label: 'Uovo B',
          totalDays: 4,
          daysRemaining: 2,
          createdAt: now + 1,
        },
      ],
      joinedAt: now,
      updatedAt: now,
      lastPatchId: 'init-p2',
    };
    return doc;
  }

  it('preserva medaglie legacy, valida Pokédollari/Zaino e applica operazioni atomiche su collezioni e Pokémon (P7-C06, P7-C07, P7-M10)', async () => {
    const room = makeWave4InspectorRoom('W4A1-1001', 1000);

    // P7-C06: rimozione medaglia nominale preserva le 3 medaglie numeriche legacy (5 -> 4, non 1)
    const badgeRes = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'player-2',
      { removeBadgeId: 'b-1' },
      'w4-badge-1',
      1100,
    );
    expect(badgeRes.ok).toBe(true);
    expect(badgeRes.updatedEntry?.badgeList).toEqual([
      { id: 'b-2', name: 'Medaglia Tuono' },
    ]);
    expect(badgeRes.updatedEntry?.badges).toBe(4);
    expect(hasUndefinedValueDeep(badgeRes.firestoreFields)).toBe(false);

    // P7-C07: clamp sicuro Pokédollari (Infinity -> 0, overflow -> MAX_ROOM_PLAYER_MONEY, delta atomico)
    const infMoney = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'player-2',
      { money: Number.POSITIVE_INFINITY },
      'w4-money-inf',
      1110,
    );
    expect(infMoney.ok).toBe(true);
    expect(infMoney.updatedEntry?.money).toBe(0);

    const overflowMoney = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'player-2',
      { money: 2_500_000_000 },
      'w4-money-max',
      1120,
    );
    expect(overflowMoney.ok).toBe(true);
    expect(overflowMoney.updatedEntry?.money).toBe(MAX_ROOM_PLAYER_MONEY);

    const deltaMoney = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'player-2',
      { moneyDelta: 500, megaChargesDelta: 5 },
      'w4-money-delta',
      1130,
    );
    expect(deltaMoney.ok).toBe(true);
    expect(deltaMoney.updatedEntry?.money).toBe(2000);
    expect(deltaMoney.updatedEntry?.megaCharges).toBe(10);

    // P7-C07 + P7-M10: inventario atomico (tronca decimali, preserva altri item, rimuove target)
    const invRes = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'player-2',
      {
        inventoryDeltas: { potion: 1.9, antidote: 2.7 },
        removeInventoryItemIds: ['poke-ball'],
        addRibbon: 'Fiocco Grazia',
        removeEggId: 'egg-a',
      },
      'w4-inv-1',
      1140,
    );
    expect(invRes.ok).toBe(true);
    expect(invRes.updatedEntry?.inventory).toEqual({ potion: 3, antidote: 2 });
    expect(invRes.updatedEntry?.ribbons).toEqual([
      'Fiocco Bellezza',
      'Fiocco Classe',
      'Fiocco Grazia',
    ]);
    expect(invRes.updatedEntry?.eggs?.map((e) => e.id)).toEqual(['egg-b']);
    expect(hasUndefinedValueDeep(invRes.firestoreFields)).toBe(false);

    const remRibbon = applyMasterUpdatePlayerTrainerInRoomDoc(
      room,
      'player-2',
      { removeRibbon: { name: 'Fiocco Classe', index: 1 } },
      'w4-rib-1',
      1145,
    );
    expect(remRibbon.ok).toBe(true);
    expect(remRibbon.updatedEntry?.ribbons).toEqual(['Fiocco Bellezza']);

    // P7-M10: operazioni atomiche sul Pokémon senza overwrite di stati concorrenti né : undefined
    const pkmnRes = applyMasterUpdatePlayerPokemonInRoomDoc(
      room,
      'player-2',
      'mon-w4-a',
      {
        atomicOps: {
          toggleStatusId: 'paralysis',
          hpDelta: 5,
          maxHp: 6,
          willDelta: -1,
          maxWill: 5,
          tpDelta: 3,
          clearHeldItem: true,
          clearNotes: true,
        },
      },
      'team',
      'w4-pkmn-1',
      1150,
    );
    expect(pkmnRes.ok).toBe(true);
    expect(pkmnRes.updatedPokemon?.statuses.map((s) => s.id)).toEqual([
      'burn1',
      'paralysis',
    ]);
    expect(pkmnRes.updatedPokemon?.currentHp).toBe(6);
    expect(pkmnRes.updatedPokemon?.currentWill).toBe(2);
    expect(pkmnRes.updatedPokemon?.trainingPoints).toBe(5);
    expect(pkmnRes.updatedPokemon?.heldItem).toBeUndefined();
    expect(pkmnRes.updatedPokemon?.notes).toBeUndefined();
    expect(hasUndefinedValueDeep(pkmnRes.firestoreFields)).toBe(false);

    // Transazioni Firestore reali via mock
    const txUpdateTrainer = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => room }),
        update: txUpdateTrainer,
      }),
    );
    const txTrainerRes = await masterUpdateRoomPlayerTrainerTransaction(
      'W4A1-1001',
      'player-2',
      { removeBadgeId: 'b-1', inventoryDeltas: { potion: 1.5 } },
    );
    expect(txTrainerRes.ok).toBe(true);
    expect(txUpdateTrainer).toHaveBeenCalledTimes(1);
    expect(
      hasUndefinedValueDeep(txUpdateTrainer.mock.calls[0]?.[1]),
    ).toBe(false);

    const txUpdatePkmn = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => room }),
        update: txUpdatePkmn,
      }),
    );
    const txPkmnRes = await masterUpdateRoomPlayerPokemonTransaction(
      'W4A1-1001',
      'player-2',
      'mon-w4-a',
      { atomicOps: { toggleStatusId: 'burn1', clearNotes: true } },
      'team',
    );
    expect(txPkmnRes.ok).toBe(true);
    expect(txPkmnRes.updatedPokemon?.statuses).toEqual([]);
    expect(txUpdatePkmn).toHaveBeenCalledTimes(1);
    expect(hasUndefinedValueDeep(txUpdatePkmn.mock.calls[0]?.[1])).toBe(false);
  });

  it('blocca lo spostamento nel Box PC di Pokémon schierati in Arena (P7-M11) preservando retrocompatibilità 1E.5 e guardie Master (P4-C02)', async () => {
    const room = makeWave4InspectorRoom('W4A1-2002', 2000);
    const deployedRef = makeCombatantRef('player-2', 'mon-w4-a');
    const tracker = createDefaultTurnTracker(1);
    tracker.active = true;
    tracker.activeTurnRefId = deployedRef;
    tracker.entries = [
      {
        refId: deployedRef,
        ownerId: 'player-2',
        displayName: 'Staryu',
        side: 'players',
        baseInitiative: 3,
        initiativeDie: 4,
        initiativeTotal: 7,
        actionsUsed: 0,
        turnCompleted: false,
      },
    ];
    room.arena = {
      ...createEmptyArenaState(),
      attackerId: deployedRef,
      battlefield: {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        battleFormat: '1v1',
        allySideIds: [deployedRef],
        foeSideIds: [],
      },
      turnTracker: tracker,
    };

    expect(isPokemonDeployedInArena(room.arena, 'player-2', 'mon-w4-a')).toBe(
      true,
    );
    expect(isPokemonDeployedInArena(room.arena, 'player-2', 'mon-w4-b')).toBe(
      false,
    );

    // P7-M11: con blockIfDeployedInArena: true blocca esplicitamente senza scritture
    const blockedRes = applyMasterMovePlayerPokemonInRoomDoc(
      room,
      'player-2',
      'mon-w4-a',
      'to_pc',
      'w4-block-1',
      2100,
      { blockIfDeployedInArena: true },
    );
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.reason).toBe(ARENA_DEPLOYED_GUARD_ERROR);
    expect(blockedRes.firestoreFields).toBeUndefined();

    // Retrocompatibilità 1E.5: senza options riallinea l'Arena come prima
    const compatRes = applyMasterMovePlayerPokemonInRoomDoc(
      room,
      'player-2',
      'mon-w4-a',
      'to_pc',
      'w4-compat-1',
      2105,
    );
    expect(compatRes.ok).toBe(true);
    const realignedArena = compatRes.firestoreFields?.arena as
      | RoomDocument['arena']
      | undefined;
    expect(realignedArena?.attackerId).toBeNull();

    // Transazione: non esegue update se bloccata
    const txUpdateBlocked = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => room }),
        update: txUpdateBlocked,
      }),
    );
    const txBlocked = await masterMoveRoomPlayerPokemonTransaction(
      'W4A1-2002',
      'player-2',
      'mon-w4-a',
      'to_pc',
      { blockIfDeployedInArena: true },
    );
    expect(txBlocked.ok).toBe(false);
    expect(txBlocked.reason).toBe(ARENA_DEPLOYED_GUARD_ERROR);
    expect(txUpdateBlocked).not.toHaveBeenCalled();

    // Guardie store P4-C02 + P7-M11
    firestoreMocks.runTransaction.mockClear();
    try {
      useRoomStore.setState({
        roomCode: 'W4A1-2002',
        status: 'connected',
        role: 'player',
        playerId: 'player-2',
        roomDoc: room,
        errorMessage: null,
      });
      const nonMasterMove = await useRoomStore
        .getState()
        .masterMoveRoomPlayerPokemon('player-2', 'mon-w4-b', 'to_pc', {
          blockIfDeployedInArena: true,
        });
      expect(nonMasterMove.ok).toBe(false);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      useRoomStore.setState({
        roomCode: 'W4A1-2002',
        status: 'connected',
        role: 'master',
        playerId: 'master-1',
        roomDoc: room,
        errorMessage: null,
      });
      const txUpdateStore = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db, callback) =>
          callback({
            get: async () => ({ exists: () => true, data: () => room }),
            update: txUpdateStore,
          }),
      );
      const masterBlocked = await useRoomStore
        .getState()
        .masterMoveRoomPlayerPokemon('player-2', 'mon-w4-a', 'to_pc', {
          blockIfDeployedInArena: true,
        });
      expect(masterBlocked.ok).toBe(false);
      expect(masterBlocked.reason).toBe(ARENA_DEPLOYED_GUARD_ERROR);
      expect(txUpdateStore).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState({
        roomCode: null,
        status: 'disconnected',
        role: 'player',
        playerId: '',
        roomDoc: null,
        errorMessage: null,
      });
    }
  });
});

describe('Wave 4 — Blocco 4A-2a: MasterTab, Guardie Ruolo, Wild Batch & Formazioni Atomiche', () => {
  function hasUndefinedValueDeep(value: unknown): boolean {
    if (value === undefined) return true;
    if (Array.isArray(value)) {
      return value.some((item) => hasUndefinedValueDeep(item));
    }
    if (value !== null && typeof value === 'object') {
      return Object.values(value as Record<string, unknown>).some((v) =>
        hasUndefinedValueDeep(v),
      );
    }
    return false;
  }

  it('blocca mutazioni Master-only in stato player/reconnecting e deduplica wildRoster batch (P7-C01, P7-C04)', async () => {
    const room = buildFreshRoomDocument({
      roomCode: 'W4A2-1001',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'w4a2-init-1',
      now: 1000,
    });

    const wildA = makeDummyPokemon('wild-a', 'Zubat A', 6, true);
    const wildB = makeDummyPokemon('wild-b', 'Zubat B', 6, true);
    const wildADup = makeDummyPokemon('wild-a', 'Zubat A Nuovo', 6, true);
    const wildC = makeDummyPokemon('wild-c', 'Geodude C', 6, true);

    const merged = mergeWildRosterBatch([wildA, wildB], [wildADup, wildC, wildADup]);
    expect(merged.map((w) => w.instanceId)).toEqual(['wild-a', 'wild-c', 'wild-b']);
    expect(merged[0]?.nickname).toBe('Zubat A Nuovo');

    firestoreMocks.runTransaction.mockClear();
    firestoreMocks.updateDoc.mockClear();

    try {
      for (const connStatus of ['connected', 'reconnecting'] as const) {
        useRoomStore.setState({
          roomCode: 'W4A2-1001',
          status: connStatus,
          role: 'player',
          playerId: 'player-2',
          roomDoc: room,
          errorMessage: null,
        });

        const state = useRoomStore.getState();
        expect(
          await state.setRoomBattleFormation({
            attackerId: 'wild-a',
            defenderId: null,
            allySideIds: [],
            foeSideIds: ['wild-a'],
            battleFormat: '1v1',
          }),
        ).toBeNull();
        expect(await state.saveRoomWildBatch([wildA, wildC])).toBe(false);
        expect(await state.resetRoomEncounter()).toBe(false);
        expect(
          await state.setRoomInitiativeOrder([
            {
              refId: 'wild-a',
              name: 'Zubat A',
              ownerName: 'Selvatico',
              initiative: 7,
              isWild: true,
            },
          ]),
        ).toBeUndefined();
        expect(await state.addRoomWild(wildC)).toBe(false);
        expect(await state.sendRoomWildToArena(wildC)).toBe(false);
        expect(
          await state.runRoomManualNewDayTick({
            targetPlayerIds: ['player-2'],
            options: {
              days: 1,
              applyLongRest: false,
              healLethalDamage: false,
              advanceEggs: false,
              triggerPickup: false,
              triggerHoneyGather: false,
              advanceDaycare: true,
              consumeRations: false,
              rechargeKeyStone: false,
              triggerRegenerator: false,
            },
            speciesMap,
          }),
        ).toBeNull();
      }

      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState({
        roomCode: null,
        status: 'disconnected',
        role: 'player',
        playerId: '',
        roomDoc: null,
        errorMessage: null,
      });
    }
  });

  it('azzera activeNpcTrainerId atomico in formazione e applica PA Pensione con un solo log (P7-C05, P7-C03, P7-M03)', () => {
    const baseRoom = buildFreshRoomDocument({
      roomCode: 'W4A2-2002',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'w4a2-init-2',
      now: 2000,
    });
    const teamMon = makeDummyPokemon('mon-team-dc', 'Bulba Team', 6, false);
    const boxMon = makeDummyPokemon('mon-box-dc', 'Bulba Box', 6, false);
    const room: RoomDocument = {
      ...baseRoom,
      players: {
        ...baseRoom.players,
        'player-2': {
          playerId: 'player-2',
          trainerName: 'Giulia',
          trainerRank: 'starter',
          role: 'player',
          team: [teamMon],
          pcBox: [boxMon],
          money: 1000,
          inventory: {},
          megaCharges: 8,
          pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
          badges: 0,
          badgeList: [],
          ribbons: [],
          eggs: [],
          joinedAt: 2000,
          updatedAt: 2000,
          lastPatchId: 'init-p2',
        },
      },
      wildRoster: [makeDummyPokemon('wild-horde-1', 'Rattata', 5, true)],
    };

    // P7-C05: imposta activeNpcTrainerId, poi lo azzera a null, poi lo preserva se omesso
    const setNpcRes = applyBattleFormationInRoomDoc(
      room,
      {
        attackerId: 'player-2::mon-team-dc',
        defenderId: 'wild-horde-1',
        allySideIds: ['player-2::mon-team-dc'],
        foeSideIds: ['wild-horde-1'],
        battleFormat: '1v1',
        activeNpcTrainerId: 'npc-1',
      },
      2100,
    );
    expect(setNpcRes.nextArena.activeNpcTrainerId).toBe('npc-1');
    expect(hasUndefinedValueDeep(setNpcRes.firestoreFields)).toBe(false);

    const roomWithNpc: RoomDocument = { ...room, arena: setNpcRes.nextArena };
    const preserveRes = applyBattleFormationInRoomDoc(
      roomWithNpc,
      {
        attackerId: 'player-2::mon-team-dc',
        defenderId: 'wild-horde-1',
        allySideIds: ['player-2::mon-team-dc'],
        foeSideIds: ['wild-horde-1'],
        battleFormat: '1v1',
      },
      2110,
    );
    expect(preserveRes.nextArena.activeNpcTrainerId).toBe('npc-1');
    expect(hasUndefinedValueDeep(preserveRes.firestoreFields)).toBe(false);

    const clearNpcRes = applyBattleFormationInRoomDoc(
      roomWithNpc,
      {
        attackerId: 'player-2::mon-team-dc',
        defenderId: 'wild-horde-1',
        allySideIds: ['player-2::mon-team-dc'],
        foeSideIds: ['wild-horde-1'],
        battleFormat: 'horde',
        activeNpcTrainerId: null,
      },
      2120,
    );
    expect(clearNpcRes.nextArena.activeNpcTrainerId).toBeNull();
    expect(hasUndefinedValueDeep(clearNpcRes.firestoreFields)).toBe(false);

    // P7-C03 + P7-M03: tick nuovo giorno assegna PA Pensione a team e box e aggiunge 1 solo log
    const prevLogLen = room.arena.combatLog.length;
    const tickRes = applyManualNewDayTickInRoomDoc(
      room,
      {
        targetPlayerIds: ['player-2'],
        options: {
          days: 1,
          applyLongRest: false,
          healLethalDamage: false,
          advanceEggs: false,
          triggerPickup: false,
          triggerHoneyGather: false,
          advanceDaycare: true,
          consumeRations: false,
          rechargeKeyStone: false,
          triggerRegenerator: false,
        },
        speciesMap,
        daycareIdsByPlayer: {
          'player-2': ['mon-team-dc', 'mon-box-dc'],
        },
        rng: () => 0.5,
      },
      'w4a2-tick-1',
      2200,
    );
    expect(tickRes.applied).toBe(true);
    expect(tickRes.report.daycarePaByPokemonId['mon-team-dc']).toBeGreaterThan(0);
    expect(tickRes.report.daycarePaByPokemonId['mon-box-dc']).toBeGreaterThan(0);
    const updatedArena = tickRes.firestoreFields.arena as
      | RoomDocument['arena']
      | undefined;
    expect(updatedArena?.combatLog.length).toBe(prevLogLen + 1);
    expect(hasUndefinedValueDeep(tickRes.firestoreFields)).toBe(false);
  });
});

describe('Wave 6 & 7 — Bag Item Atomico, Victory Guard & Auth UID (P5A-C02, P5B-C05, P9-C02)', () => {
  const baseSpecies = pokedexData[0] as unknown as PokemonSpecies;

  it('applyBagItemInRoomDoc decrementa inventario e cura il bersaglio atomicamente (P5A-C02)', () => {
    const mon: PokemonInstance = {
      instanceId: 'pika-bag-1',
      speciesId: baseSpecies.id,
      nickname: 'PikaBag',
      rank: 'starter',
      abilityId: baseSpecies.abilities?.[0] ?? 'static',
      nature: 'Hardy',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {},
      currentHp: 1,
      currentWill: 3,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: [],
      statuses: [],
    };
    const doc = buildFreshRoomDocument({
      roomCode: 'PIKA-7777',
      hostId: 'host-1',
      masterUid: 'uid-host',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p0',
      now: 1000,
    });
    doc.players['host-1'].team = [mon];
    doc.players['host-1'].inventory = { pozione: 2 };

    const potionItem = {
      id: 'pozione',
      nameIt: 'Pozione',
      nameEn: 'Potion',
      category: 'healing' as const,
      price: 200,
      effectIt: 'Cura 2 PS',
      healHp: 2,
    };

    const res = applyBagItemInRoomDoc(
      doc,
      {
        actorPlayerId: 'host-1',
        targetRefId: mon.instanceId,
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
      },
      'patch-bag-1',
      2000,
    );
    expect(res.ok).toBe(true);
    expect(res.updatedPokemon?.currentHp).toBe(3);
    expect(res.updatedInventory?.pozione).toBe(1);
    expect(res.firestoreFields?.['players.host-1.inventory']).toEqual({ pozione: 1 });
    expect(Object.values(res.firestoreFields ?? {}).includes(undefined)).toBe(false);

    // Fails cleanly when item is out of stock
    const emptyDoc: RoomDocument = {
      ...doc,
      players: {
        ...doc.players,
        'host-1': { ...doc.players['host-1'], inventory: {} },
      },
    };
    const failRes = applyBagItemInRoomDoc(
      emptyDoc,
      {
        actorPlayerId: 'host-1',
        targetRefId: mon.instanceId,
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
      },
      'patch-bag-2',
      2100,
    );
    expect(failRes.ok).toBe(false);
  });

  it('applyBagItemInRoomDoc enforces restrictToActorTeam scope while preserving Master access across rosters', () => {
    const makeMon = (instanceId: string, nickname: string): PokemonInstance => ({
      instanceId,
      speciesId: baseSpecies.id,
      nickname,
      rank: 'starter',
      abilityId: baseSpecies.abilities?.[0] ?? 'static',
      nature: 'Hardy',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {},
      currentHp: 1,
      currentWill: 3,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: [],
      statuses: [],
    });

    const doc = buildFreshRoomDocument({
      roomCode: 'SCOPE-7777',
      hostId: 'host-1',
      masterUid: 'uid-host',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p0',
      now: 1000,
    });
    doc.players['host-1'].inventory = { pozione: 5 };
    doc.players['plr_a'] = {
      ...doc.players['host-1'],
      playerId: 'plr_a',
      authUid: 'uid-a',
      trainerName: 'Alice',
      role: 'player',
      team: [makeMon('pkmn_a1', 'AliceMon')],
      inventory: { pozione: 3 },
    };
    doc.players['plr_b'] = {
      ...doc.players['host-1'],
      playerId: 'plr_b',
      authUid: 'uid-b',
      trainerName: 'Bob',
      role: 'player',
      team: [makeMon('pkmn_b1', 'BobMon')],
      inventory: {},
    };
    doc.wildRoster = [makeMon('wild_1', 'WildMon')];
    doc.npcRoster = [
      {
        id: 'npc_1',
        name: 'Rival',
        title: 'Rivale',
        rank: 'starter',
        team: [makeMon('npc_pkmn_1', 'NpcMon')],
      },
    ];

    const potionItem = {
      id: 'pozione',
      nameIt: 'Pozione',
      nameEn: 'Potion',
      category: 'healing' as const,
      price: 200,
      effectIt: 'Cura 2 PS',
      healHp: 2,
    };

    // Restricted non-Master caller cannot target another player's Pokemon, wildRoster, or npcRoster
    for (const foreignTargetId of ['pkmn_b1', 'wild_1', 'npc_pkmn_1']) {
      const blocked = applyBagItemInRoomDoc(
        doc,
        {
          actorPlayerId: 'plr_a',
          targetRefId: foreignTargetId,
          item: potionItem,
          targetSpecies: baseSpecies,
          defenseMode: 'videogame',
          restrictToActorTeam: true,
        },
        `patch-block-${foreignTargetId}`,
        2000,
      );
      expect(blocked.ok).toBe(false);
      expect(blocked.firestoreFields).toBeUndefined();
      expect(blocked.updatedPokemon).toBeUndefined();
      expect(blocked.updatedInventory).toBeUndefined();
    }

    // Restricted non-Master caller CAN still target their own team
    const ownRes = applyBagItemInRoomDoc(
      doc,
      {
        actorPlayerId: 'plr_a',
        targetRefId: 'pkmn_a1',
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
        restrictToActorTeam: true,
      },
      'patch-own-ok',
      2100,
    );
    expect(ownRes.ok).toBe(true);
    expect(ownRes.updatedPokemon?.currentHp).toBe(3);
    expect(ownRes.updatedInventory?.pozione).toBe(2);
    expect(ownRes.firestoreFields?.['players.plr_a.team']).toBeDefined();
    expect(ownRes.firestoreFields?.['players.plr_b.team']).toBeUndefined();

    // Unrestricted (Master) caller retains full access across foreign players, wildRoster, and npcRoster
    const masterForeignRes = applyBagItemInRoomDoc(
      doc,
      {
        actorPlayerId: 'host-1',
        targetRefId: 'pkmn_b1',
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
        restrictToActorTeam: false,
      },
      'patch-master-player',
      2200,
    );
    expect(masterForeignRes.ok).toBe(true);
    expect(masterForeignRes.updatedPokemon?.currentHp).toBe(3);
    expect(masterForeignRes.firestoreFields?.['players.plr_b.team']).toBeDefined();

    const masterWildRes = applyBagItemInRoomDoc(
      doc,
      {
        actorPlayerId: 'host-1',
        targetRefId: 'wild_1',
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
        restrictToActorTeam: false,
      },
      'patch-master-wild',
      2300,
    );
    expect(masterWildRes.ok).toBe(true);
    expect(masterWildRes.updatedPokemon?.currentHp).toBe(3);
    expect(masterWildRes.firestoreFields?.wildRoster).toBeDefined();

    const masterNpcRes = applyBagItemInRoomDoc(
      doc,
      {
        actorPlayerId: 'host-1',
        targetRefId: 'npc_pkmn_1',
        item: potionItem,
        targetSpecies: baseSpecies,
        defenseMode: 'videogame',
        restrictToActorTeam: false,
      },
      'patch-master-npc',
      2400,
    );
    expect(masterNpcRes.ok).toBe(true);
    expect(masterNpcRes.updatedPokemon?.currentHp).toBe(3);
    expect(masterNpcRes.firestoreFields?.npcRoster).toBeDefined();
  });

  it('completeBattleWithRewardsInRoomDoc non premia tutti se targetPlayerIds è esplicitamente [] (P5B-C05)', () => {
    const doc = buildFreshRoomDocument({
      roomCode: 'PIKA-8888',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p0',
      now: 1000,
    });
    const res = completeBattleWithRewardsInRoomDoc(
      doc,
      {
        grantRewards: true,
        moneyDelta: 500,
        trainingPointsDelta: 2,
        grantVictory: false,
        targetPlayerIds: [],
        cleanArena: false,
      },
      () => 'patch-vic',
      2000,
    );
    expect(res.affectedPlayerIds).toEqual([]);
    expect(res.firestoreFields['players.host-1.money']).toBeUndefined();
  });

  it('buildFreshRoomDocument e normalizeRoomDocument preservano masterUid e authUid (P9-C02)', () => {
    const doc = buildFreshRoomDocument({
      roomCode: 'PIKA-9999',
      hostId: 'host-auth',
      masterUid: 'uid-master-123',
      trainerName: 'MasterAuth',
      trainerRank: 'standard',
      defenseMode: 'videogame',
      patchId: 'p-auth',
      now: 1000,
    });
    expect(doc.masterUid).toBe('uid-master-123');
    expect(doc.players['host-auth'].authUid).toBe('uid-master-123');

    const normalized = normalizeRoomDocument(doc);
    expect(normalized.masterUid).toBe('uid-master-123');
    expect(normalized.players['host-auth'].authUid).toBe('uid-master-123');
  });
});

describe('Arena lifecycle (idle <-> active) & liveBattle.hitResolved sync', () => {
  it('createEmptyLiveBattle e normalizeRoomDocument normalizzano hitResolved con fallback legacy', () => {
    const emptyBattle = createEmptyLiveBattle(1000);
    expect(emptyBattle.hitResolved).toBe(false);

    const doc = buildFreshRoomDocument({
      roomCode: 'LIFE-1001',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-life-1',
      now: 1000,
    });

    // Legacy room without hitResolved, but damageApplied && effectsApplied both true
    const legacyResolved = {
      ...doc,
      liveBattle: {
        ...emptyBattle,
        damageApplied: true,
        effectsApplied: true,
      },
    };
    delete legacyResolved.liveBattle.hitResolved;
    expect(normalizeRoomDocument(legacyResolved).liveBattle.hitResolved).toBe(
      true,
    );

    // Legacy room without hitResolved and only damageApplied true -> still false
    const legacyPartial = {
      ...doc,
      liveBattle: {
        ...emptyBattle,
        damageApplied: true,
        effectsApplied: false,
      },
    };
    delete legacyPartial.liveBattle.hitResolved;
    expect(normalizeRoomDocument(legacyPartial).liveBattle.hitResolved).toBe(
      false,
    );

    // Explicit hitResolved: false overrides damageApplied && effectsApplied (Riapplica / Sblocca)
    const explicitUnlocked = {
      ...doc,
      liveBattle: {
        ...emptyBattle,
        damageApplied: true,
        effectsApplied: true,
        hitResolved: false,
      },
    };
    expect(normalizeRoomDocument(explicitUnlocked).liveBattle.hitResolved).toBe(
      false,
    );
  });

  it('ciclo completo idle -> active (manuale & auto-avvio) -> idle (reset & fine lotta)', () => {
    const freshArena = createEmptyArenaState();
    expect(freshArena.battleStatus).toBe('idle');

    // Local store: startArenaBattle
    useGameStore.getState().resetArenaEncounter();
    expect(useGameStore.getState().arena.battleStatus).toBe('idle');

    useGameStore.getState().startArenaBattle('2v2');
    expect(useGameStore.getState().arena.battleStatus).toBe('active');
    expect(useGameStore.getState().arena.battlefield?.battleFormat).toBe('2v2');

    useGameStore.getState().resetArenaEncounter();
    expect(useGameStore.getState().arena.battleStatus).toBe('idle');
    expect(useGameStore.getState().arena.attackerId).toBeNull();
    expect(useGameStore.getState().arena.defenderId).toBeNull();

    // Auto-start from sendWildToArenaAsDefender & sendPokemonToArenaAsAttacker
    const wildMon = {
      ...makeDummyPokemon('wild-life-1', 'Pidgey', 5),
      speciesId: 'pidgey',
    };
    const playerMon = {
      ...makeDummyPokemon('ally-life-1', 'Pikachu', 6),
      speciesId: 'pikachu',
    };
    useGameStore.setState({ team: [playerMon], wildRoster: [wildMon] });

    useGameStore.getState().sendWildToArenaAsDefender(wildMon);
    expect(useGameStore.getState().arena.battleStatus).toBe('active');
    expect(useGameStore.getState().arena.defenderId).toBe('wild-life-1');

    useGameStore.getState().resetArenaEncounter();
    expect(useGameStore.getState().arena.battleStatus).toBe('idle');

    useGameStore.getState().sendPokemonToArenaAsAttacker('ally-life-1');
    expect(useGameStore.getState().arena.battleStatus).toBe('active');
    expect(useGameStore.getState().arena.attackerId).toBe('ally-life-1');

    // Clean closure via completeBattleWithRewards({ cleanArena: true })
    completeBattleWithRewards({
      grantRewards: false,
      cleanArena: true,
    });
    expect(useGameStore.getState().arena.battleStatus).toBe('idle');
    expect(useGameStore.getState().arena.attackerId).toBeNull();
    expect(useGameStore.getState().arena.defenderId).toBeNull();

    // Live room helpers: formation & NPC auto-start + clean battle close
    const roomDoc = buildFreshRoomDocument({
      roomCode: 'LIFE-2002',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-life-2',
      now: 1000,
    });
    expect(roomDoc.arena.battleStatus).toBe('idle');

    const formed = applyBattleFormationInRoomDoc(
      roomDoc,
      {
        allySideIds: ['host-1:ally-life-1'],
        foeSideIds: ['wild:wild-life-1'],
        battleFormat: 'horde',
      },
      2000,
    );
    expect(formed.nextArena.battleStatus).toBe('active');
    expect(formed.nextArena.battlefield?.battleFormat).toBe('horde');

    const docWithNpc: RoomDocument = {
      ...roomDoc,
      npcRoster: [
        {
          id: 'npc-life-1',
          name: 'Rivale',
          title: 'Allenatore',
          rank: 'rookie',
          team: [wildMon],
        },
      ],
    };
    const npcDeployed = deployNpcReplacementInRoomDoc(
      docWithNpc,
      {
        npcTrainerId: 'npc-life-1',
        nextPokemonId: wildMon.instanceId,
        slot: 'defender',
        updatedNextPokemon: wildMon,
      },
      'patch-npc-deploy',
      2500,
    );
    expect(npcDeployed.ok).toBe(true);
    if (npcDeployed.ok && npcDeployed.nextArena) {
      expect(npcDeployed.nextArena.battleStatus).toBe('active');
    }

    const activeRoom: RoomDocument = {
      ...roomDoc,
      arena: formed.nextArena,
      liveBattle: {
        ...createEmptyLiveBattle(2000),
        damageApplied: true,
        effectsApplied: true,
        hitResolved: true,
      },
    };
    const closed = completeBattleWithRewardsInRoomDoc(
      activeRoom,
      {
        grantRewards: false,
        cleanArena: true,
      },
      () => 'patch-life-close',
      3000,
    );
    expect(closed.nextArena.battleStatus).toBe('idle');
    expect(closed.nextArena.attackerId).toBeNull();
    expect(closed.nextArena.defenderId).toBeNull();
    expect(
      (closed.firestoreFields.liveBattle as { hitResolved?: boolean })
        ?.hitResolved,
    ).toBe(false);
  });

  it('fallback retrocompatibile per Arena e Snapshot legacy senza battleStatus', () => {
    // 1. Vuota -> idle
    expect(normalizeArenaState({ round: 1 }).battleStatus).toBe('idle');

    // 2. Solo attaccante (no difensore, no tracker, no reazione) -> idle
    expect(normalizeArenaState({ attackerId: 'p1:m1' }).battleStatus).toBe(
      'idle',
    );

    // 3. Sia attaccante sia difensore -> active
    expect(
      normalizeArenaState({ attackerId: 'p1:m1', defenderId: 'wild:w1' })
        .battleStatus,
    ).toBe('active');

    // 4. turnTracker.active === true -> active
    expect(
      normalizeArenaState({
        turnTracker: {
          active: true,
          freeplayPaused: false,
          round: 2,
          activeTurnRefId: 'p1:m1',
          entries: [],
        },
      }).battleStatus,
    ).toBe('active');

    // 5. Reazione pendente -> active
    const pending = createPendingReactionPrompt(
      {
        attackerRefId: 'p1:m1',
        attackerName: 'Pikachu',
        defenderRefId: 'wild:w1',
        defenderName: 'Pidgey',
        moveId: 'thunder-shock',
        moveName: 'Tuonoshock',
        accuracySuccesses: 2,
      },
      5000,
    );
    expect(normalizeArenaState({ pendingReaction: pending }).battleStatus).toBe(
      'active',
    );

    // 6. mergeSnapshotIntoRoomDoc non eredita battleStatus='active' sporco dalla stanza di destinazione
    const dirtyActiveRoom = buildFreshRoomDocument({
      roomCode: 'LIFE-3003',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-dirty',
      now: 1000,
    });
    dirtyActiveRoom.arena.battleStatus = 'active';
    dirtyActiveRoom.arena.attackerId = 'host-1:atk-snap';
    dirtyActiveRoom.arena.defenderId = 'wild:def-snap';

    const emptySnap = parseLiveRoomSnapshotJson(
      exportLiveRoomSnapshotJson(
        buildFreshRoomDocument({
          roomCode: 'LIFE-SNAP',
          hostId: 'host-1',
          trainerName: 'Master',
          trainerRank: 'starter',
          defenseMode: 'videogame',
          patchId: 'p-snap',
          now: 1000,
        }),
      ),
    );
    expect(emptySnap.ok).toBe(true);
    if (emptySnap.ok) {
      const mergedIdle = mergeSnapshotIntoRoomDoc(
        dirtyActiveRoom,
        emptySnap.snapshot,
        4000,
      );
      expect(mergedIdle.arena.attackerId).toBeNull();
      expect(mergedIdle.arena.defenderId).toBeNull();
      expect(mergedIdle.arena.battleStatus).toBe('idle');
    }

    const activeSource = buildFreshRoomDocument({
      roomCode: 'LIFE-SRC2',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-src2',
      now: 1000,
    });
    const atkMon = {
      ...makeDummyPokemon('atk-snap', 'Pikachu', 6),
      speciesId: 'pikachu',
    };
    const defMon = {
      ...makeDummyPokemon('def-snap', 'Pidgey', 5),
      speciesId: 'pidgey',
    };
    activeSource.players['host-1'].team = [atkMon];
    activeSource.wildRoster = [defMon];
    const activeSnap = parseLiveRoomSnapshotJson(
      exportLiveRoomSnapshotJson(activeSource),
    );
    expect(activeSnap.ok).toBe(true);
    if (activeSnap.ok) {
      const mergedActive = mergeSnapshotIntoRoomDoc(
        dirtyActiveRoom,
        activeSnap.snapshot,
        5000,
      );
      expect(mergedActive.arena.attackerId).toBeNull();
      expect(mergedActive.arena.defenderId).toBeNull();
      expect(mergedActive.arena.battleStatus).toBe('idle');
    }
  });
});

describe('Weather allowlist, host/role lock, fail-fast auth, and host UID mismatch', () => {
  const NON_MASTER_ALLOWED_TOP_KEYS = new Set([
    'players',
    'arena',
    'weather',
    'liveBattle',
    'wildRoster',
    'npcRoster',
    'extendedCheck',
    'activeContest',
    'masterRequest',
    'updatedAt',
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockImplementation(async () => ({
      user: { uid: 'test-anon-uid' },
    }));
  });

  it('produces allowlisted top-level fields with string weather for combat hit resolution and entry abilities', () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'WTHR-1001',
      hostId: 'host-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });
    const playerMon = {
      ...makeDummyPokemon('p-vulpix', 'Vulpix', 6),
      speciesId: 'vulpix',
      ability: 'Siccità',
    };
    const wildMon = {
      ...makeDummyPokemon('w-pidgey', 'Pidgey', 5),
      speciesId: 'pidgey',
    };
    baseDoc.players['player-2'] = {
      ...baseDoc.players['host-1'],
      playerId: 'player-2',
      authUid: 'player-uid-2',
      trainerName: 'Ash',
      role: 'player',
      team: [playerMon],
    };
    baseDoc.wildRoster = [wildMon];
    baseDoc.arena.attackerId = 'player-2:p-vulpix';
    baseDoc.arena.defenderId = 'wild:w-pidgey';

    const hitRes = applyCombatHitResolutionInRoomDoc(
      baseDoc,
      {
        attackerPokemon: playerMon,
        defenderPokemon: wildMon,
        weather: 'sunny',
      },
      'patch-weather-hit',
      2000,
    );
    expect(hitRes.nextWeather).toBe('sunny');
    expect(hitRes.firestoreFields.weather).toBe('sunny');
    expect(typeof hitRes.firestoreFields.weather).toBe('string');
    for (const key of Object.keys(hitRes.firestoreFields)) {
      const topLevelKey = key.split('.')[0];
      expect(NON_MASTER_ALLOWED_TOP_KEYS.has(topLevelKey)).toBe(true);
    }

    const prompt: PendingEntryAbilityPrompt = {
      id: 'ea-drought-1',
      combatantRefId: 'player-2:p-vulpix',
      pokemonId: 'p-vulpix',
      pokemonName: 'Vulpix',
      side: 'attacker',
      abilityId: 'siccita',
      abilityNameIt: 'Siccità',
      effectKind: 'weather',
      weather: 'sunny',
      weatherRounds: 5,
      summaryIt: 'Evoca Sole Intenso.',
    };
    baseDoc.arena.pendingEntryAbilities = [prompt];
    const abilityRes = applyEntryAbilityPromptInRoomDoc(
      baseDoc,
      prompt.id,
      undefined,
      2200,
    );
    expect(abilityRes.applied).toBe(true);
    expect(abilityRes.nextWeather).toBe('sunny');
    expect(abilityRes.firestoreFields.weather).toBe('sunny');
    expect(typeof abilityRes.firestoreFields.weather).toBe('string');
    for (const key of Object.keys(abilityRes.firestoreFields)) {
      const topLevelKey = key.split('.')[0];
      expect(NON_MASTER_ALLOWED_TOP_KEYS.has(topLevelKey)).toBe(true);
    }
  });

  it('derives authoritativeRole strictly from hostId, ignoring tampered non-host role: master', async () => {
    const doc = buildFreshRoomDocument({
      roomCode: 'ROLE-2002',
      hostId: 'host-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });
    doc.players['player-2'] = {
      ...doc.players['host-1'],
      playerId: 'player-2',
      authUid: 'test-anon-uid',
      trainerName: 'Sneaky',
      role: 'master', // tampered remote entry
    };

    expect(deriveAuthoritativeRoomRole(doc, 'host-1')).toBe('master');
    expect(deriveAuthoritativeRoomRole(doc, 'player-2')).toBe('player');

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    const joinRes = await joinLiveRoom({
      roomCode: 'ROLE-2002',
      playerId: 'player-2',
      trainerName: 'Sneaky',
      trainerRank: 'starter',
    });
    expect(joinRes.ok).toBe(true);
    if (joinRes.ok) {
      expect(joinRes.role).toBe('player');
    }

    // Verify useRoomStore snapshot handler ignores remoteSelf.role === 'master' for non-host
    let snapshotCallback: ((snap: unknown) => void) | null = null;
    firestoreMocks.onSnapshot.mockImplementationOnce(
      (_ref: unknown, _opts: unknown, onNext: (snap: unknown) => void) => {
        snapshotCallback = onNext;
        return () => {};
      },
    );
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => doc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    useRoomStore.setState({ playerId: 'player-2' });
    const joined = await useRoomStore.getState().joinRoom('ROLE-2002', 'Sneaky');
    expect(joined).toBe(true);
    expect(useRoomStore.getState().role).toBe('player');
    expect(snapshotCallback).not.toBeNull();
    snapshotCallback!({
      exists: () => true,
      data: () => doc,
      metadata: { fromCache: false, hasPendingWrites: false },
    });
    expect(useRoomStore.getState().role).toBe('player');
    expect(useRoomStore.getState().hostAuthMismatch).toBe(false);

    await useRoomStore.getState().leaveRoom();
  });

  it('fails fast in createLiveRoom and joinLiveRoom when anonymous auth is unavailable without calling runTransaction', async () => {
    authMocks.authInstance.currentUser = null;
    authMocks.signInAnonymously.mockRejectedValueOnce(
      new Error('auth/operation-not-allowed'),
    );

    await expect(
      createLiveRoom({
        hostId: 'host-1',
        trainerName: 'Master',
        trainerRank: 'starter',
        defenseMode: 'videogame',
      }),
    ).rejects.toThrow(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    authMocks.signInAnonymously.mockRejectedValueOnce(
      new Error('auth/operation-not-allowed'),
    );
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-1234',
        playerId: 'player-2',
        trainerName: 'Ash',
        trainerRank: 'starter',
      }),
    ).rejects.toThrow(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    // Store action surfaces the localized error message cleanly
    authMocks.signInAnonymously.mockRejectedValueOnce(
      new Error('auth/operation-not-allowed'),
    );
    const created = await useRoomStore.getState().createRoom('Master');
    expect(created).toBe(false);
    expect(useRoomStore.getState().status).toBe('error');
    expect(useRoomStore.getState().errorMessage).toBe(
      ANONYMOUS_AUTH_UNAVAILABLE_ERROR,
    );
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
  });

  it('detects host authUid mismatch on rejoin/snapshot and does not bind authUid on legacy host entries', async () => {
    const boundDoc = buildFreshRoomDocument({
      roomCode: 'HOST-3003',
      hostId: 'host-1',
      masterUid: 'original-master-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });

    expect(
      hasHostAuthUidMismatch(boundDoc, 'host-1', 'new-session-uid'),
    ).toBe(true);
    expect(
      hasHostAuthUidMismatch(boundDoc, 'host-1', 'original-master-uid'),
    ).toBe(false);
    expect(
      hasHostAuthUidMismatch(boundDoc, 'player-2', 'new-session-uid'),
    ).toBe(false);
    expect(hasHostAuthUidMismatch(boundDoc, 'host-1', null)).toBe(false);
    expect(HOST_AUTH_MISMATCH_WARNING).toContain('Snapshot JSON');

    // Legacy room without masterUid does not trigger mismatch and joinLiveRoom does not write host authUid
    const legacyDoc = buildFreshRoomDocument({
      roomCode: 'LEGC-4004',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });
    expect(
      hasHostAuthUidMismatch(legacyDoc, 'host-1', 'new-session-uid'),
    ).toBe(false);

    const legacyUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => legacyDoc }),
          update: legacyUpdate,
          set: vi.fn(),
        }),
    );
    const legacyJoin = await joinLiveRoom({
      roomCode: 'LEGC-4004',
      playerId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
    });
    expect(legacyJoin.ok).toBe(true);
    expect(legacyUpdate).toHaveBeenCalledTimes(1);
    const updatedFields = legacyUpdate.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(updatedFields['players.host-1.authUid']).toBeUndefined();

    // Store rejects host join when anonymous UID does not match room masterUid
    authMocks.authInstance.currentUser = { uid: 'different-session-uid' };
    const mismatchTxUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => boundDoc }),
          update: mismatchTxUpdate,
          set: vi.fn(),
        }),
    );
    useRoomStore.setState({ playerId: 'host-1' });
    const rejoined = await useRoomStore
      .getState()
      .joinRoom('HOST-3003', 'Master');
    expect(rejoined).toBe(false);
    expect(useRoomStore.getState().role).toBeNull();
    expect(useRoomStore.getState().errorMessage).toBe(MASTER_AUTH_MISMATCH_ERROR);
    expect(mismatchTxUpdate).not.toHaveBeenCalled();

    // Same-UID host rejoin succeeds without mismatch
    authMocks.authInstance.currentUser = { uid: 'original-master-uid' };
    firestoreMocks.onSnapshot.mockImplementationOnce(() => () => {});
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => boundDoc }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    const sameUidRejoin = await useRoomStore
      .getState()
      .joinRoom('HOST-3003', 'Master');
    expect(sameUidRejoin).toBe(true);
    expect(useRoomStore.getState().role).toBe('master');
    expect(useRoomStore.getState().hostAuthMismatch).toBe(false);

    await useRoomStore.getState().leaveRoom();
    expect(useRoomStore.getState().hostAuthMismatch).toBe(false);
  });

  it('enforces Master-only root updates, isolated player subcollection UID/role guards, and scoped intent rules in firestore.rules', () => {
    expect(firestoreRulesText).toContain('isRoomMaster()');
    expect(firestoreRulesText).toContain('!isLegacyUnboundRoom()');
    expect(firestoreRulesText).toContain('masterUidUnchanged()');
    expect(firestoreRulesText).toContain('hostEntryUnchanged()');
    expect(firestoreRulesText).toContain(
      'request.resource.data.players[hostId] == resource.data.players[hostId]',
    );
    expect(firestoreRulesText).toContain('nonHostRolesValid()');
    expect(firestoreRulesText).toContain("players[keys[idx]].role != 'master'");
    // Root /rooms/{roomCode} update must be strictly Master-only (no broad non-master affectedKeys branch)
    expect(firestoreRulesText).not.toContain('validPlayerMapStateUpdate()');
    expect(firestoreRulesText).not.toContain("'weather'");
    // Isolated /rooms/{roomCode}/players/{playerId} subcollection rules
    expect(firestoreRulesText).toContain('match /players/{playerId}');
    expect(firestoreRulesText).toContain('isParentRoomMaster()');
    expect(firestoreRulesText).toContain('!isParentRoomLegacyUnbound()');
    expect(firestoreRulesText).toContain(
      'request.resource.data.authUid == request.auth.uid',
    );
    expect(firestoreRulesText).toContain(
      'resource.data.authUid == request.auth.uid',
    );
    expect(firestoreRulesText).toContain("request.resource.data.role == 'player'");
    // Mediated /rooms/{roomCode}/intents/{intentId} subcollection rules
    expect(firestoreRulesText).toContain('match /intents/{intentId}');
    expect(firestoreRulesText).toContain("request.resource.data.status == 'pending'");
    expect(firestoreRulesText).toContain('allow update, delete: if isParentRoomMaster();');
    // Deny-by-default fallback preserved
    expect(firestoreRulesText).toContain('match /{document=**}');
    expect(firestoreRulesText).toContain('allow read, write: if false;');
  });
});

describe('trainerSheet sync, legacy fallback, snapshot export, and live reset isolation', () => {
  it('normalizes trainerSheet, falls back cleanly on legacy entries, and merges into buildSyntheticTrainerFromRoomPlayer', () => {
    const legacyEntry = normalizeRoomPlayerEntry({
      playerId: 'legacy-1',
      trainerName: 'LegacyRed',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      joinedAt: 100,
      updatedAt: 200,
      lastPatchId: 'p-1',
    });
    expect(legacyEntry.trainerSheet).toBeUndefined();
    const legacyTrainer = buildSyntheticTrainerFromRoomPlayer(legacyEntry);
    expect(legacyTrainer.name).toBe('LegacyRed');
    expect(legacyTrainer.ageGroup).toBe('teen');
    expect(legacyTrainer.concept).toBe('Allenatore Esploratore');
    expect(legacyTrainer.strength).toBe(2);
    expect(legacyTrainer.milestones?.length).toBeGreaterThan(0);

    const richEntry = normalizeRoomPlayerEntry({
      playerId: 'rich-1',
      trainerName: 'Cynthia',
      trainerRank: 'master',
      role: 'player',
      team: [],
      trainerSheet: {
        concept: 'Archeologa di Sinnoh',
        ageGroup: 'adult',
        nature: 'Seria',
        currentHp: 8,
        currentWill: 7,
        statuses: [{ id: 'paralysis', roundsElapsed: 2, treatmentSuccesses: 1 }],
        strength: 3,
        dexterity: 4,
        vitality: 4,
        insight: 5,
        socialAttributes: { tough: 3, cool: 5, beauty: 4, cute: 2, clever: 5 },
        skills: { lore: 5, alert: 4, throw: 3 },
        throwSkill: 3,
        extraSkills: [{ id: 'es-1', name: 'Mitologia', value: 5 }],
        milestones: [{ id: 'm-1', label: 'Campione della Lega', completed: true }],
      },
      joinedAt: 100,
      updatedAt: 300,
      lastPatchId: 'p-2',
    });
    expect(richEntry.trainerSheet?.concept).toBe('Archeologa di Sinnoh');
    expect(richEntry.trainerSheet?.skills).toEqual({ lore: 5, alert: 4, throw: 3 });

    const synth = buildSyntheticTrainerFromRoomPlayer(richEntry);
    expect(synth.concept).toBe('Archeologa di Sinnoh');
    expect(synth.ageGroup).toBe('adult');
    expect(synth.nature).toBe('Seria');
    expect(synth.currentHp).toBe(8);
    expect(synth.currentWill).toBe(7);
    expect(synth.statuses).toEqual([
      { id: 'paralysis', roundsElapsed: 2, treatmentSuccesses: 1 },
    ]);
    expect(synth.strength).toBe(3);
    expect(synth.dexterity).toBe(4);
    expect(synth.vitality).toBe(4);
    expect(synth.insight).toBe(5);
    expect(synth.socialAttributes).toEqual({
      tough: 3,
      cool: 5,
      beauty: 4,
      cute: 2,
      clever: 5,
    });
    expect(synth.skills).toEqual({ lore: 5, alert: 4, throw: 3 });
    expect(synth.throwSkill).toBe(3);
    expect(synth.extraSkills).toEqual([
      { id: 'es-1', name: 'Mitologia', value: 5 },
    ]);
    expect(synth.milestones).toEqual([
      { id: 'm-1', label: 'Campione della Lega', completed: true },
    ]);
  });

  it('diffs trainerSheet in buildPlayerSyncFirestoreFields and preserves it in exportLiveRoomSnapshotJson / parseLiveRoomSnapshotJson', () => {
    const baseEntry = normalizeRoomPlayerEntry({
      playerId: 'p-snap',
      trainerName: 'Dawn',
      trainerRank: 'standard',
      role: 'player',
      team: [],
      trainerSheet: {
        concept: 'Coordinatrice',
        ageGroup: 'teen',
        nature: 'Allegra',
        currentHp: 6,
        currentWill: 5,
        statuses: [],
        strength: 2,
        dexterity: 3,
        vitality: 2,
        insight: 3,
        socialAttributes: { tough: 1, cool: 3, beauty: 4, cute: 4, clever: 2 },
        skills: { perform: 4, throw: 2 },
        throwSkill: 2,
        extraSkills: [{ id: 'ex-coord', name: 'Coreografia', value: 3 }],
        milestones: [{ id: 'm-ribbon', label: 'Primo Fiocco', completed: true }],
      },
      joinedAt: 100,
      updatedAt: 200,
      lastPatchId: 'p-1',
    });

    const unchanged = buildPlayerSyncFirestoreFields(baseEntry, 300, baseEntry);
    expect(unchanged).toEqual({});

    const updatedEntry = {
      ...baseEntry,
      updatedAt: 400,
      lastPatchId: 'p-2',
      trainerSheet: {
        ...baseEntry.trainerSheet,
        currentWill: 3,
      },
    };
    const diffFields = buildPlayerSyncFirestoreFields(updatedEntry, 400, baseEntry);
    expect(diffFields['players.p-snap.trainerSheet']).toEqual(
      updatedEntry.trainerSheet,
    );
    expect(diffFields).not.toHaveProperty('players.p-snap.trainerName');

    const roomDoc = buildFreshRoomDocument({
      roomCode: 'SNAP-9001',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 100,
    });
    roomDoc.players['p-snap'] = updatedEntry;

    const json = exportLiveRoomSnapshotJson(roomDoc);
    const parsed = parseLiveRoomSnapshotJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.snapshot.roomData.players['p-snap']?.trainerSheet).toEqual(
      updatedEntry.trainerSheet,
    );

    const restoredRoom = mergeSnapshotIntoRoomDoc(roomDoc, parsed.snapshot, 500);
    expect(restoredRoom.players['p-snap']?.trainerSheet).toEqual(
      updatedEntry.trainerSheet,
    );
  });

  it('hydrates trainerSheet in enterLiveSession and applyRemotePlayerSnapshotToGameStore while isolating selectPersistedState', () => {
    try {
      useGameStore.getState().resetToDefaults();
      useGameStore.getState().updateTrainer({
        name: 'OfflineTrainer',
        concept: 'Offline Concept',
        strength: 5,
      });
      const offlineTrainer = useGameStore.getState().trainer;

      useGameStore.getState().enterLiveSession({
        team: [],
        pcBox: [],
        trainerName: 'LiveTrainer',
        trainerRank: 'advanced',
        trainerSheet: {
          concept: 'Cacciatore di Tesori',
          ageGroup: 'adult',
          nature: 'Audace',
          currentHp: 7,
          currentWill: 6,
          statuses: [],
          strength: 4,
          dexterity: 3,
          vitality: 3,
          insight: 3,
          socialAttributes: { tough: 3, cool: 2, beauty: 2, cute: 2, clever: 3 },
          skills: { alert: 4, stealth: 3, throw: 3 },
          throwSkill: 3,
          extraSkills: [{ id: 'ex-1', name: 'Cartografia', value: 2 }],
          milestones: [{ id: 'ms-1', label: 'Trova la Reliquia', completed: false }],
        },
      });

      const liveTrainer = useGameStore.getState().trainer;
      expect(liveTrainer.concept).toBe('Cacciatore di Tesori');
      expect(liveTrainer.ageGroup).toBe('adult');
      expect(liveTrainer.strength).toBe(4);
      expect(liveTrainer.skills).toEqual({ alert: 4, stealth: 3, throw: 3 });

      // selectPersistedState must still persist the offline liveBackup trainer
      const persisted = selectPersistedState(useGameStore.getState());
      expect(persisted.trainer).toEqual(offlineTrainer);

      // Remote snapshot updates trainerSheet when not skipped, and skips when dirty locally
      applyRemotePlayerSnapshotToGameStore(
        {
          trainerSheet: { concept: 'Should Be Skipped' },
        },
        new Set(['trainerSheet']),
      );
      expect(useGameStore.getState().trainer.concept).toBe('Cacciatore di Tesori');

      applyRemotePlayerSnapshotToGameStore({
        trainerSheet: { concept: 'Aggiornato dal Master', currentHp: 4 },
      });
      expect(useGameStore.getState().trainer.concept).toBe(
        'Aggiornato dal Master',
      );
      expect(useGameStore.getState().trainer.currentHp).toBe(4);

      // Legacy enterLiveSession without trainerSheet falls back to defaults
      useGameStore.getState().enterLiveSession({
        team: [],
        pcBox: [],
        trainerName: 'LegacyLive',
        trainerRank: 'rookie',
      });
      expect(useGameStore.getState().trainer.concept).toBe(
        'Allenatore Esploratore',
      );
      expect(useGameStore.getState().trainer.ageGroup).toBe('teen');
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });

  it('clears trainer.avatarUrl when applied remote trainerSheet omits it while respecting skipFields and selectPersistedState isolation', () => {
    try {
      useGameStore.getState().resetToDefaults();
      useGameStore.getState().updateTrainer({
        name: 'OfflineTrainer',
        avatarUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      });
      const offlineTrainer = useGameStore.getState().trainer;

      useGameStore.getState().enterLiveSession({
        team: [],
        pcBox: [],
        trainerName: 'LiveTrainer',
        trainerRank: 'advanced',
        trainerSheet: {
          concept: 'Cacciatore di Tesori',
          avatarUrl: 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
        },
      });
      expect(useGameStore.getState().trainer.avatarUrl).toBe(
        'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
      );

      // Skipping trainerSheet preserves a dirty local avatarUrl
      applyRemotePlayerSnapshotToGameStore(
        {
          trainerSheet: { concept: 'Master Cleared While Dirty' },
        },
        new Set(['trainerSheet']),
      );
      expect(useGameStore.getState().trainer.avatarUrl).toBe(
        'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
      );

      // Snapshot without trainerSheet leaves local avatarUrl untouched
      applyRemotePlayerSnapshotToGameStore({
        trainerName: 'RenamedLiveTrainer',
      });
      expect(useGameStore.getState().trainer.name).toBe('RenamedLiveTrainer');
      expect(useGameStore.getState().trainer.avatarUrl).toBe(
        'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
      );

      // Applying a remote trainerSheet that omits avatarUrl clears it without leaving an own undefined key
      applyRemotePlayerSnapshotToGameStore({
        trainerSheet: { concept: 'Master Cleared Avatar' },
      });
      const updatedTrainer = useGameStore.getState().trainer;
      expect(updatedTrainer.concept).toBe('Master Cleared Avatar');
      expect(updatedTrainer.avatarUrl).toBeUndefined();
      expect(Object.prototype.hasOwnProperty.call(updatedTrainer, 'avatarUrl')).toBe(
        false,
      );

      // Offline backup trainer in selectPersistedState remains isolated
      const persisted = selectPersistedState(useGameStore.getState());
      expect(persisted.trainer).toEqual(offlineTrainer);
      expect(persisted.trainer.avatarUrl).toBe(
        'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      );
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });
});

describe('Pre-write RoomDocument UTF-8 size guards', () => {
  it('aborts mutateRoomMapStateTransaction, saveRoomNpcTrainerTransaction, masterUpdateRoomPlayerTrainerTransaction, and syncPlayerEntry before writing over-limit documents', async () => {
    const oversizedDataUrl = `data:image/webp;base64,${'A'.repeat(320_000)}`;
    const baseRoom = buildFreshRoomDocument({
      roomCode: 'PIKA-9090',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-patch',
      now: 1000,
    });
    // Pre-populate room with ~700 KB of map images so adding another ~320 KB exceeds 950,000 bytes
    const nearLimitRoom = {
      ...baseRoom,
      mapState: {
        activeMapId: 'map-1',
        round: 1,
        updatedAt: 1000,
        maps: [
          {
            id: 'map-1',
            name: 'Map 1',
            mode: 'exploration' as const,
            backgroundKind: 'image' as const,
            imageUrl: `data:image/webp;base64,${'B'.repeat(350_000)}`,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: 1000,
          },
          {
            id: 'map-2',
            name: 'Map 2',
            mode: 'exploration' as const,
            backgroundKind: 'image' as const,
            imageUrl: `data:image/webp;base64,${'C'.repeat(350_000)}`,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: 1000,
          },
        ],
      },
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        fn: (tx: {
          get: () => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: typeof txUpdate;
        }) => Promise<unknown>,
      ) =>
        fn({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(nearLimitRoom),
          }),
          update: txUpdate,
        }),
    );

    // 1) mutateRoomMapStateTransaction aborts cleanly before tx.update
    await expect(
      mutateRoomMapStateTransaction('PIKA-9090', (prev) => ({
        ...prev,
        maps: [
          ...prev.maps,
          {
            ...prev.maps[0],
            id: 'map-3',
            name: 'Map 3',
            imageUrl: oversizedDataUrl,
          },
        ],
      })),
    ).rejects.toBeInstanceOf(RoomDocumentSizeLimitError);
    expect(txUpdate).not.toHaveBeenCalled();

    // 2) saveRoomNpcTrainerTransaction aborts cleanly before tx.update
    await expect(
      saveRoomNpcTrainerTransaction('PIKA-9090', {
        id: 'npc-big',
        name: 'N'.repeat(320_000),
        title: 'Capopalestra',
        rank: 'rookie',
        team: [],
      }),
    ).rejects.toBeInstanceOf(RoomDocumentSizeLimitError);
    expect(txUpdate).not.toHaveBeenCalled();

    // 3) masterUpdateRoomPlayerTrainerTransaction returns ok: false before tx.update
    const masterRes = await masterUpdateRoomPlayerTrainerTransaction(
      'PIKA-9090',
      'master-1',
      {
        ribbons: ['R'.repeat(320_000)],
      },
    );
    expect(masterRes.ok).toBe(false);
    expect(masterRes.reason).toContain('Limite spazio della Stanza Live');
    expect(txUpdate).not.toHaveBeenCalled();

    // 4) syncPlayerEntry aborts cleanly before updateDoc when isolated player subcollection doc exceeds limit
    firestoreMocks.updateDoc.mockClear();
    const oversizedEntry = {
      ...nearLimitRoom.players['master-1'],
      ribbons: ['R'.repeat(960_000)],
      updatedAt: 2000,
      lastPatchId: 'patch-oversized',
    };
    await expect(
      syncPlayerEntry(
        'PIKA-9090',
        oversizedEntry,
        nearLimitRoom.players['master-1'],
        nearLimitRoom,
      ),
    ).rejects.toBeInstanceOf(RoomDocumentSizeLimitError);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('enforces MAX_ROOM_IMAGES_BYTES across image-mutating transactions and syncPlayerEntry while doc is under 950 KB', async () => {
    const baseRoom = buildFreshRoomDocument({
      roomCode: 'IMG-5501',
      hostId: 'master-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-img-init',
      now: 1000,
    });
    const mapImageA = `data:image/webp;base64,${'A'.repeat(270_000)}`;
    const mapImageB = `data:image/webp;base64,${'B'.repeat(270_000)}`;
    const extraImage15k = `data:image/webp;base64,${'C'.repeat(15_000)}`;
    const nearImageBudgetRoom: RoomDocument = {
      ...baseRoom,
      mapState: {
        activeMapId: 'map-1',
        round: 1,
        updatedAt: 1000,
        maps: [
          {
            id: 'map-1',
            name: 'Map 1',
            mode: 'exploration',
            backgroundKind: 'image',
            imageUrl: mapImageA,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: 1000,
          },
          {
            id: 'map-2',
            name: 'Map 2',
            mode: 'exploration',
            backgroundKind: 'image',
            imageUrl: mapImageB,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: 1000,
          },
        ],
      },
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        fn: (tx: {
          get: () => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: typeof txUpdate;
        }) => Promise<unknown>,
      ) =>
        fn({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(nearImageBudgetRoom),
          }),
          update: txUpdate,
        }),
    );

    // 1) mutateRoomMapStateTransaction rejects with RoomImageBudgetLimitError before tx.update
    await expect(
      mutateRoomMapStateTransaction('IMG-5501', (prev) => ({
        ...prev,
        maps: [
          ...prev.maps,
          {
            ...prev.maps[0],
            id: 'map-3',
            name: 'Map 3',
            imageUrl: extraImage15k,
          },
        ],
      })),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);
    expect(txUpdate).not.toHaveBeenCalled();

    // 2) saveRoomNpcTrainerTransaction rejects with RoomImageBudgetLimitError before tx.update
    await expect(
      saveRoomNpcTrainerTransaction('IMG-5501', {
        id: 'npc-avatar-overflow',
        name: 'Capopalestra',
        title: 'Capopalestra',
        rank: 'rookie',
        team: [],
        avatarUrl: extraImage15k,
      }),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);
    expect(txUpdate).not.toHaveBeenCalled();

    // 3) masterUpdateRoomPlayerTrainerTransaction returns ok: false with formatted image budget error
    const masterRes = await masterUpdateRoomPlayerTrainerTransaction(
      'IMG-5501',
      'master-1',
      {
        trainerSheetPatch: { avatarUrl: extraImage15k },
      },
    );
    expect(masterRes.ok).toBe(false);
    expect(masterRes.reason).toContain('Spazio immagini stanza insufficiente');
    expect(txUpdate).not.toHaveBeenCalled();

    // 4) syncPlayerEntry rejects with RoomImageBudgetLimitError before updateDoc when player image exceeds limit
    firestoreMocks.updateDoc.mockClear();
    const oversizedPlayerAvatar = `data:image/webp;base64,${'E'.repeat(560_000)}`;
    const avatarEntry = {
      ...nearImageBudgetRoom.players['master-1'],
      trainerSheet: {
        ...nearImageBudgetRoom.players['master-1'].trainerSheet,
        avatarUrl: oversizedPlayerAvatar,
      },
      updatedAt: 2000,
      lastPatchId: 'patch-img-overflow',
    };
    await expect(
      syncPlayerEntry(
        'IMG-5501',
        avatarEntry,
        nearImageBudgetRoom.players['master-1'],
        nearImageBudgetRoom,
      ),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('uses merged previous mapState for image budget checks when hidden tokens carry customImageUrl data URLs above MAX_ROOM_IMAGES_BYTES', async () => {
    const baseRoom = buildFreshRoomDocument({
      roomCode: 'IMG-5502',
      hostId: 'master-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-img-secrets',
      now: 1000,
    });
    const publicMapImageA = `data:image/webp;base64,${'A'.repeat(270_000)}`;
    const publicMapImageB = `data:image/webp;base64,${'B'.repeat(270_000)}`;
    const hiddenAvatarA = `data:image/webp;base64,${'H'.repeat(15_000)}`;
    const hiddenAvatarB = `data:image/webp;base64,${'J'.repeat(15_000)}`;
    const extraAvatar10k = `data:image/webp;base64,${'E'.repeat(10_000)}`;

    const publicRoom: RoomDocument = {
      ...baseRoom,
      mapState: {
        activeMapId: 'map-1',
        round: 1,
        updatedAt: 1000,
        maps: [
          {
            id: 'map-1',
            name: 'Map 1',
            mode: 'exploration',
            backgroundKind: 'image',
            imageUrl: publicMapImageA,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [
              {
                id: 'tok-public-1',
                kind: 'pokemon',
                name: 'Pikachu',
                affiliation: 'ally',
                ownerPlayerId: 'master-1',
                x: 20,
                y: 20,
                size: 1,
                currentHp: 6,
                maxHp: 6,
                movementCells: 4,
                initiative: 10,
                statuses: [],
              },
            ],
            hotspots: [],
            updatedAt: 1000,
          },
          {
            id: 'map-2',
            name: 'Map 2',
            mode: 'exploration',
            backgroundKind: 'image',
            imageUrl: publicMapImageB,
            aspectRatio: 1.5,
            showGrid: false,
            snapToGrid: false,
            gridCols: 12,
            gridRows: 8,
            metersPerCell: 1.5,
            terrain: {},
            fogEnabled: false,
            fogCells: [],
            tokens: [],
            hotspots: [],
            updatedAt: 1000,
          },
        ],
      },
    };

    const existingSecrets: RoomMapSecretsDocument = {
      version: 1,
      scenes: {
        'map-1': {
          hiddenTokens: {
            'tok-hidden-avatar-1': {
              id: 'tok-hidden-avatar-1',
              kind: 'pokemon',
              name: 'Secret Boss A',
              affiliation: 'enemy',
              x: 50,
              y: 50,
              size: 1,
              currentHp: 12,
              maxHp: 12,
              movementCells: 4,
              initiative: 14,
              statuses: [],
              hiddenFromPlayers: true,
              customImageUrl: hiddenAvatarA,
            },
            'tok-hidden-avatar-2': {
              id: 'tok-hidden-avatar-2',
              kind: 'pokemon',
              name: 'Secret Boss B',
              affiliation: 'enemy',
              x: 60,
              y: 60,
              size: 1,
              currentHp: 12,
              maxHp: 12,
              movementCells: 4,
              initiative: 14,
              statuses: [],
              hiddenFromPlayers: true,
              customImageUrl: hiddenAvatarB,
            },
          },
        },
      },
      updatedAt: 1000,
    };

    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        fn: (tx: {
          get: (ref: { path?: string }) => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: typeof txUpdate;
          set: typeof txSet;
        }) => Promise<unknown>,
      ) =>
        fn({
          get: async (ref) => {
            if (String(ref?.path ?? '').includes('masterPrivate/mapSecrets')) {
              return {
                exists: () => true,
                data: () => structuredClone(existingSecrets),
              };
            }
            return {
              exists: () => true,
              data: () => structuredClone(publicRoom),
            };
          },
          update: txUpdate,
          set: txSet,
        }),
    );

    // 1) Non-increasing Master map edit (moving token & enabling fog) succeeds even though combined image bytes > MAX_ROOM_IMAGES_BYTES
    const edited = await mutateRoomMapStateTransaction('IMG-5502', (prev) => ({
      ...prev,
      maps: prev.maps.map((m) =>
        m.id !== 'map-1'
          ? m
          : {
              ...m,
              fogEnabled: true,
              fogCells: ['0_0'],
              tokens: m.tokens.map((t) =>
                t.id === 'tok-public-1' ? { ...t, x: 40, y: 45 } : t,
              ),
            },
      ),
    }));
    expect(edited).not.toBeNull();
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(txSet).toHaveBeenCalledTimes(1);

    // 2) Master map edit that increases image bytes above MAX_ROOM_IMAGES_BYTES still throws RoomImageBudgetLimitError
    txUpdate.mockClear();
    txSet.mockClear();
    await expect(
      mutateRoomMapStateTransaction('IMG-5502', (prev) => ({
        ...prev,
        maps: prev.maps.map((m) =>
          m.id !== 'map-1'
            ? m
            : {
                ...m,
                tokens: m.tokens.map((t) =>
                  t.id === 'tok-public-1'
                    ? { ...t, customImageUrl: extraAvatar10k }
                    : t,
                ),
              },
        ),
      })),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);
    expect(txUpdate).not.toHaveBeenCalled();
    expect(txSet).not.toHaveBeenCalled();
  });
});

describe('playerId-first lookup, host reclaim guard, and savedRoomTrainerName persistence', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
  });

  function makeReconnectRoom(): RoomDocument {
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-7711',
      hostId: 'host-oak',
      masterUid: 'host-uid',
      trainerName: 'Alex',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'patch-host-1',
      now: 1000,
    });
    room.players['player-ash'] = {
      ...room.players['host-oak'],
      playerId: 'player-ash',
      authUid: 'player-uid',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      lastPatchId: 'patch-ash-1',
    };
    return room;
  }

  it('reconnects a returning player directly by playerId even when stale offline trainerName matches the Master', async () => {
    authMocks.authInstance.currentUser = { uid: 'player-uid' };
    const room = makeReconnectRoom();
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: txSet,
        }),
    );

    const res = await joinLiveRoom({
      roomCode: 'PIKA-7711',
      playerId: 'player-ash',
      trainerName: 'Alex', // stale offline default matching Master's room name
      trainerRank: 'rookie',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.playerId).toBe('player-ash');
      expect(res.role).toBe('player');
      expect(res.roomDoc.players['player-ash'].trainerName).toBe('Ash');
    }
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const [, rootUpdateFields] = txUpdate.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
    ];
    expect(Object.keys(rootUpdateFields).sort()).toEqual([
      'playerIds',
      'updatedAt',
    ]);
    expect(rootUpdateFields.playerIds).toEqual(['player-ash']);
    expect(txSet).toHaveBeenCalledTimes(1);
  });

  it('reconnects a returning Master directly by playerId even when stale offline trainerName matches another player', async () => {
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    const room = makeReconnectRoom();
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    const res = await joinLiveRoom({
      roomCode: 'PIKA-7711',
      playerId: 'host-oak',
      trainerName: 'Ash', // stale offline name colliding with another player
      trainerRank: 'master',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.playerId).toBe('host-oak');
      expect(res.role).toBe('master');
      expect(res.roomDoc.players['host-oak'].trainerName).toBe('Alex');
    }
    expect(txUpdate).toHaveBeenCalledTimes(1);
  });

  it('never switches effectiveId or demotes role when hostId passes confirmReclaimExistingName or preferNameReclaim', async () => {
    authMocks.authInstance.currentUser = { uid: 'host-uid' };
    const room = makeReconnectRoom();
    const found = findExistingPlayerEntry(room, 'host-oak', 'Ash', {
      allowNameReclaim: true,
      preferNameReclaim: true,
      authUid: 'host-uid',
    });
    expect(found?.playerId).toBe('host-oak');
    expect(found?.role).toBe('master');

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    const res = await joinLiveRoom({
      roomCode: 'PIKA-7711',
      playerId: 'host-oak',
      trainerName: 'Ash',
      trainerRank: 'master',
      confirmReclaimExistingName: true,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.playerId).toBe('host-oak');
      expect(res.role).toBe('master');
    }
    expect(txUpdate).toHaveBeenCalledTimes(1);
  });

  it('still rejects Master name and rejects bound non-Master name until Master releases seat', async () => {
    const room = makeReconnectRoom();
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-7711',
        playerId: 'new-client-1',
        trainerName: 'alex',
        trainerRank: 'rookie',
      }),
    ).rejects.toThrow(MASTER_NAME_RESERVED_ERROR);

    // Bound player seat cannot be reclaimed by another UID
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-7711',
        playerId: 'new-client-1',
        trainerName: 'ash',
        trainerRank: 'rookie',
      }),
    ).rejects.toThrow(PLAYER_AUTH_MISMATCH_ERROR);
    expect(txUpdate).not.toHaveBeenCalled();

    // Once Master releases the seat (clears authUid), conflict prompt + reclaim works
    delete room.players['player-ash'].authUid;
    const conflict = await joinLiveRoom({
      roomCode: 'PIKA-7711',
      playerId: 'new-client-1',
      trainerName: 'ash',
      trainerRank: 'rookie',
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.nameConflict.existingPlayerId).toBe('player-ash');
      expect(conflict.nameConflict.role).toBe('player');
    }
    expect(txUpdate).not.toHaveBeenCalled();

    const confirmed = await joinLiveRoom({
      roomCode: 'PIKA-7711',
      playerId: 'new-client-1',
      trainerName: 'ash',
      trainerRank: 'rookie',
      confirmReclaimExistingName: true,
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.playerId).toBe('player-ash');
      expect(confirmed.role).toBe('player');
      expect(confirmed.roomDoc.players['player-ash'].authUid).toBe('test-anon-uid');
    }
  });

  it('persists savedRoomTrainerName in useRoomStore partialize, isolates offline trainer, and clears it on leaveRoom', async () => {
    authMocks.authInstance.currentUser = { uid: 'player-uid' };
    const room = makeReconnectRoom();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );
    firestoreMocks.onSnapshot.mockImplementation(() => vi.fn());

    useGameStore.getState().resetLocalSession();
    useGameStore.getState().updateTrainer({ name: 'Alex' });
    useRoomStore.setState({
      playerId: 'player-ash',
      savedRoomCode: null,
      savedRole: null,
      savedRoomTrainerName: null,
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      isFromCache: false,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,
    });

    const ok = await useRoomStore.getState().joinRoom('PIKA-7711', 'Ash');
    expect(ok).toBe(true);
    expect(useRoomStore.getState().savedRoomTrainerName).toBe('Ash');

    // Offline localStorage save stays isolated with pre-room offline trainer name
    const persistedGame = selectPersistedState(useGameStore.getState());
    expect(persistedGame.trainer.name).toBe('Alex');
    expect(useGameStore.getState().trainer.name).toBe('Ash');

    // Persisted room store partialize includes savedRoomTrainerName
    const persistedRoom = selectPersistedRoomState(useRoomStore.getState());
    expect(persistedRoom).toEqual({
      playerId: 'player-ash',
      savedRoomCode: 'PIKA-7711',
      savedRole: 'player',
      savedRoomTrainerName: 'Ash',
    });

    await useRoomStore.getState().leaveRoom();
    expect(useRoomStore.getState().savedRoomTrainerName).toBeNull();
    expect(useGameStore.getState().trainer.name).toBe('Alex');
  });
});

describe('battleHpHealedThisRound end-of-round reset and Rare Candy targetAttribute wiring', () => {
  it('clears battleHpHealedThisRound on attacker and defender at end of round so Round 2 allows healing up to 3 PS again', () => {
    const snorlax = speciesMap.snorlax ?? speciesMap.bulbasaur;
    const attacker: PokemonInstance = {
      ...makeDummyPokemon('atk-heal', 'AttackerMon', 1),
      speciesId: snorlax.id,
    };
    const defender: PokemonInstance = {
      ...makeDummyPokemon('def-heal', 'DefenderMon', 1),
      speciesId: snorlax.id,
      battleHpHealedThisRound: 3,
    };
    const hyperPotion: ItemData = {
      id: 'iperpozione',
      nameIt: 'Iperpozione',
      category: 'healing',
      price: 1200,
      effectIt: 'Cura fino a 3 PS/Round in lotta.',
      healHp: 14,
      inBattleUsable: true,
    };
    const trainer = {
      name: 'Ash',
      ageGroup: 'adult' as const,
      rank: 'starter' as const,
      nature: '',
      concept: '',
      dexterity: 1,
      strength: 1,
      vitality: 1,
      insight: 1,
      throwSkill: 1,
      money: 1000,
      badges: 0,
      inventory: { iperpozione: 4 },
    };

    // Round 1: attacker heals 3 PS (hits 3 PS/Round cap)
    const r1Heal = applyItemToPokemon(
      trainer,
      attacker,
      snorlax,
      hyperPotion,
      'videogame',
      { inBattle: true },
    );
    expect(r1Heal.ok).toBe(true);
    expect(r1Heal.updatedPokemon.currentHp).toBe(4);
    expect(r1Heal.updatedPokemon.battleHpHealedThisRound).toBe(3);

    // Round 1 second heal is blocked by 3 PS/Round cap
    const r1Blocked = applyItemToPokemon(
      r1Heal.updatedTrainer,
      r1Heal.updatedPokemon,
      snorlax,
      hyperPotion,
      'videogame',
      { inBattle: true },
    );
    expect(r1Blocked.ok).toBe(false);
    expect(r1Blocked.warningCode).toBe('battle_heal_round_cap');

    // End of round clears battleHpHealedThisRound on both attacker and defender
    const arena = createEmptyArenaState();
    const eor = applyEndOfRoundTickInArena({
      arena,
      attacker: r1Heal.updatedPokemon,
      defender,
      attackerSpecies: snorlax,
      defenderSpecies: snorlax,
      attackerMaxHp: 15,
      defenderMaxHp: 15,
      defenseMode: 'videogame',
      weather: 'none',
    });
    expect(eor.updatedAttacker?.battleHpHealedThisRound).toBeUndefined();
    expect(eor.updatedDefender?.battleHpHealedThisRound).toBeUndefined();

    // Round 2: attacker can heal up to 3 PS again
    const r2Heal = applyItemToPokemon(
      r1Heal.updatedTrainer,
      eor.updatedAttacker!,
      snorlax,
      hyperPotion,
      'videogame',
      { inBattle: true },
    );
    expect(r2Heal.ok).toBe(true);
    expect(r2Heal.updatedPokemon.currentHp).toBe(7);
    expect(r2Heal.updatedPokemon.battleHpHealedThisRound).toBe(3);
  });

  it('forwards targetAttribute for Caramella Rara in local store, applyVitaminInRoomDoc, and applyBagItemInRoomDoc', () => {
    const bulbasaur = speciesMap.bulbasaur;
    const rareCandy: ItemData = {
      id: 'caramella-rara',
      nameIt: 'Caramella Rara',
      category: 'vitamin',
      price: null,
      effectIt: '+1 permanente a un Attributo fisico.',
      inBattleUsable: false,
      isRareCandy: true,
    };

    // 1. Live room: applyVitaminInRoomDoc
    const monRoom: PokemonInstance = {
      ...makeDummyPokemon('rc-room-1', 'BulbaRoom', 6),
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    };
    const doc = buildFreshRoomDocument({
      roomCode: 'CANDY-0001',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p0',
      now: 1000,
    });
    doc.players['host-1'].team = [monRoom];
    doc.players['host-1'].inventory = { 'caramella-rara': 2 };

    const vitRes = applyVitaminInRoomDoc(
      doc,
      {
        targetPlayerId: 'host-1',
        pokemonId: monRoom.instanceId,
        item: rareCandy,
        species: bulbasaur,
        defenseMode: 'videogame',
        targetAttribute: 'special',
      },
      'patch-rc-1',
      2000,
    );
    expect(vitRes.ok).toBe(true);
    expect(vitRes.updatedPokemon?.attributes.special).toBe(3);
    expect(vitRes.updatedPokemon?.rareCandyUsedCount).toBe(1);
    expect(vitRes.updatedInventory?.['caramella-rara']).toBe(1);
    expect(Object.values(vitRes.firestoreFields ?? {}).includes(undefined)).toBe(false);

    // 2. Live room: applyBagItemInRoomDoc
    const monBag: PokemonInstance = {
      ...makeDummyPokemon('rc-bag-1', 'BulbaBag', 6),
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    };
    const bagDoc = buildFreshRoomDocument({
      roomCode: 'CANDY-0002',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p0',
      now: 1000,
    });
    bagDoc.players['host-1'].team = [monBag];
    bagDoc.players['host-1'].inventory = { 'caramella-rara': 1 };

    const bagRes = applyBagItemInRoomDoc(
      bagDoc,
      {
        actorPlayerId: 'host-1',
        targetRefId: monBag.instanceId,
        item: rareCandy,
        targetSpecies: bulbasaur,
        defenseMode: 'videogame',
        inBattle: false,
        targetAttribute: 'dexterity',
      },
      'patch-rc-2',
      2100,
    );
    expect(bagRes.ok).toBe(true);
    expect(bagRes.updatedPokemon?.attributes.dexterity).toBe(3);
    expect(bagRes.updatedPokemon?.rareCandyUsedCount).toBe(1);
    expect(bagRes.updatedInventory?.['caramella-rara']).toBeUndefined();
    expect(Object.values(bagRes.firestoreFields ?? {}).includes(undefined)).toBe(false);

    // 3. Local store: applyVitaminOnPokemon
    const monLocal: PokemonInstance = {
      ...makeDummyPokemon('rc-local-1', 'BulbaLocal', 6),
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    };
    useGameStore.setState({
      team: [monLocal],
      trainer: {
        ...useGameStore.getState().trainer,
        inventory: { 'caramella-rara': 1 },
      },
    });
    const localRes = applyVitaminOnPokemon({
      pokemonId: monLocal.instanceId,
      item: rareCandy,
      species: bulbasaur,
      targetAttribute: 'strength',
    });
    expect(localRes.ok).toBe(true);
    expect(localRes.updatedPokemon?.attributes.strength).toBe(3);
    expect(localRes.updatedPokemon?.rareCandyUsedCount).toBe(1);
    expect(useGameStore.getState().team[0].attributes.strength).toBe(3);
  });
});

describe('Corebook v3.0 — lastDamageTakenThisRound damagePoolRolled & Staffetta boost lockout', () => {
  const mkMove = (overrides: Partial<MoveData>): MoveData => ({
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  });

  it('resolveCombatHitResolutionState registra damagePoolRolled anche su colpi a 0 danni senza scrivere undefined', () => {
    const atk = makeDummyPokemon('cnt-atk', 'Machop', 6);
    const def = makeDummyPokemon('cnt-def', 'Wobbuffet', 8);

    const zeroDmgHit = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: atk,
        defenderPokemon: def,
        move: mkMove({ id: 'azione', category: 'Physical' }),
        netDamage: 0,
        damageResult: { damagePoolRolled: 7 },
      },
      now: 1000,
    });
    expect(zeroDmgHit.defenderPokemon?.lastDamageTakenThisRound).toEqual({
      amount: 0,
      category: 'physical',
      attackerId: 'cnt-atk',
      damagePoolRolled: 7,
    });

    const specialHit = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: atk,
        defenderPokemon: def,
        move: mkMove({ id: 'psichico', category: 'Special' }),
        netDamage: 3,
        damageResult: { damagePoolRolled: 8 },
      },
      now: 1010,
    });
    expect(specialHit.defenderPokemon?.lastDamageTakenThisRound).toEqual({
      amount: 3,
      category: 'special',
      attackerId: 'cnt-atk',
      damagePoolRolled: 8,
    });

    // Support move does not set lastDamageTakenThisRound
    const supportHit = resolveCombatHitResolutionState({
      arena: createEmptyArenaState(),
      weather: 'none',
      payload: {
        attackerPokemon: atk,
        defenderPokemon: def,
        move: mkMove({ id: 'ruggito', category: 'Support' }),
        netDamage: 0,
        damageResult: { damagePoolRolled: 5 },
      },
      now: 1020,
    });
    expect(supportHit.defenderPokemon?.lastDamageTakenThisRound).toBeUndefined();
  });

  it('applyStatDeltaMapWithAbilities blocca auto-boost con vincolo Staffetta, supporta override Master e lascia passare debuff/avversari', () => {
    const lockedUser = {
      ...makeDummyPokemon('bp-user', 'Ninjask', 6),
      batonPassBoostLockRecipientId: 'bp-recipient',
    };
    const logs: string[] = [];

    // 1. Auto-boost bloccato senza override
    const blockedArena = applyStatDeltaMapWithAbilities({
      arena: createEmptyArenaState(),
      targetSide: 'attacker',
      targetPokemon: lockedUser,
      changes: { strength: 2 },
      isSelfInflicted: true,
      logs,
    });
    expect(blockedArena.attackerModifiers.strength).toBeUndefined();
    expect(logs.some((l) => l.includes('vincolo Staffetta'))).toBe(true);

    // 2. Auto-debuff consentito
    const selfDebuffArena = applyStatDeltaMapWithAbilities({
      arena: createEmptyArenaState(),
      targetSide: 'attacker',
      targetPokemon: lockedUser,
      changes: { defense: -1 },
      isSelfInflicted: true,
      logs,
    });
    expect(selfDebuffArena.attackerModifiers.defense).toBe(-1);

    // 3. Modifica da avversario/altro non self-inflicted consentita
    const externalArena = applyStatDeltaMapWithAbilities({
      arena: createEmptyArenaState(),
      targetSide: 'attacker',
      targetPokemon: lockedUser,
      changes: { dexterity: 1 },
      isSelfInflicted: false,
      logs,
    });
    expect(externalArena.attackerModifiers.dexterity).toBe(1);

    // 4. Override Master consente l'auto-boost con avviso
    const overrideLogs: string[] = [];
    const overrideArena = applyStatDeltaMapWithAbilities({
      arena: createEmptyArenaState(),
      targetSide: 'attacker',
      targetPokemon: lockedUser,
      changes: { strength: 2 },
      isSelfInflicted: true,
      logs: overrideLogs,
      allowMasterOverride: true,
    });
    expect(overrideArena.attackerModifiers.strength).toBe(2);
    expect(overrideLogs.some((l) => l.includes('Override Master'))).toBe(true);
  });

  it('sblocca batonPassBoostLockRecipientId (per eliminazione chiave) quando il destinatario sviene in stanza Live e nello store locale', () => {
    const bpUser = {
      ...makeDummyPokemon('bp-u1', 'Eevee', 6),
      batonPassBoostLockRecipientId: 'bp-r1',
    };
    const bpRecipient = makeDummyPokemon('bp-r1', 'Jolteon', 6);
    const foe = makeDummyPokemon('foe-ko', 'Onix', 8, true);

    // 1. Live room doc: recipient faints -> benched bpUser has lock deleted
    const roomDoc = buildFreshRoomDocument({
      roomCode: 'BPKO-0001',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p0',
      now: 1000,
    });
    roomDoc.players['host-1'].team = [bpUser, bpRecipient];
    roomDoc.wildRoster = [foe];

    const liveRes = applyCombatHitResolutionInRoomDoc(
      roomDoc,
      {
        attackerPokemon: foe,
        defenderPokemon: { ...bpRecipient, currentHp: 0 },
        move: mkMove({ id: 'terremoto', category: 'Physical' }),
        netDamage: 6,
        damageResult: { damagePoolRolled: 8 },
      },
      'patch-bp-ko',
      2000,
    );
    const syncedTeam = liveRes.firestoreFields['players.host-1.team'] as PokemonInstance[];
    const unlockedLiveUser = syncedTeam.find((p) => p.instanceId === 'bp-u1');
    expect(unlockedLiveUser).toBeDefined();
    expect('batonPassBoostLockRecipientId' in unlockedLiveUser!).toBe(false);
    expect(Object.values(liveRes.firestoreFields).includes(undefined)).toBe(false);

    // 2. Local store: recipient faints -> benched bpUser has lock deleted
    try {
      useGameStore.getState().resetToDefaults();
      useGameStore.setState({
        team: [bpUser, bpRecipient],
        wildRoster: [foe],
      });
      commitCombatHitResolution({
        attackerPokemon: foe,
        defenderPokemon: { ...bpRecipient, currentHp: 0 },
        move: mkMove({ id: 'terremoto', category: 'Physical' }),
        netDamage: 6,
        damageResult: { damagePoolRolled: 8 },
      });
      const localUser = useGameStore.getState().team.find((p) => p.instanceId === 'bp-u1');
      expect(localUser).toBeDefined();
      expect('batonPassBoostLockRecipientId' in localUser!).toBe(false);
    } finally {
      useGameStore.getState().resetToDefaults();
    }
  });
});

describe('Transactional arena helper and swap reset', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
  });

  it('updateRoomFieldsTransaction runs inside runTransaction, strips undefined values, sets updatedAt, and exits cleanly when room does not exist', async () => {
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => ({}),
        }),
        update: txUpdate,
      }),
    );

    await updateRoomFieldsTransaction('pika-9001', {
      'arena.attackerActionNumber': 2,
      nested: { keep: 'ok', drop: undefined },
      topDrop: undefined,
    });

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const writtenFields = (txUpdate.mock.calls[0]?.[1] ?? {}) as Record<
      string,
      unknown
    >;
    expect(writtenFields['arena.attackerActionNumber']).toBe(2);
    expect(writtenFields.nested).toEqual({ keep: 'ok' });
    expect('topDrop' in writtenFields).toBe(false);
    expect(typeof writtenFields.updatedAt).toBe('number');

    const missingTxUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => false,
          data: () => undefined,
        }),
        update: missingTxUpdate,
      }),
    );

    await updateRoomFieldsTransaction('PIKA-9001', {
      'arena.attackerActionNumber': 3,
    });

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2);
    expect(missingTxUpdate).not.toHaveBeenCalled();
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('clearRoomExtendedCheckTransaction runs inside runTransaction, sets extendedCheck to null, and exits cleanly when missing', async () => {
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => ({}),
        }),
        update: txUpdate,
      }),
    );

    await clearRoomExtendedCheckTransaction('PIKA-9002');

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const writtenFields = (txUpdate.mock.calls[0]?.[1] ?? {}) as Record<
      string,
      unknown
    >;
    expect(writtenFields.extendedCheck).toBeNull();
    expect(typeof writtenFields.updatedAt).toBe('number');

    const missingTxUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => false,
          data: () => undefined,
        }),
        update: missingTxUpdate,
      }),
    );

    await clearRoomExtendedCheckTransaction('PIKA-9002');

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(2);
    expect(missingTxUpdate).not.toHaveBeenCalled();
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('swapRoomCombatantsTransaction resets liveBattle.hitResolved and liveBattle.captureResult alongside swapped arena fields', async () => {
    const roomDoc = buildFreshRoomDocument({
      roomCode: 'PIKA-9003',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-swap',
      now: 1000,
    });
    roomDoc.arena.attackerId = 'player:host-1:mon-1';
    roomDoc.arena.defenderId = 'wild:wild-1';
    roomDoc.arena.attackerModifiers = { strength: 2 };
    roomDoc.arena.defenderModifiers = { defense: -1 };
    roomDoc.arena.attackerActionNumber = 2;
    roomDoc.arena.defenderActionNumber = 3;
    roomDoc.liveBattle.selectedMoveId = 'tackle';
    roomDoc.liveBattle.damageApplied = true;
    roomDoc.liveBattle.effectsApplied = true;
    roomDoc.liveBattle.hitResolved = true;
    roomDoc.liveBattle.captureResult = {
      parameters: {
        ball: POKEBALL_CONFIGS['poke-ball'],
        requiredSuccesses: 2,
        sealDice: 4,
        hpBonus: 1,
        statusBonus: 0,
        bonusSuccesses: 0,
        faintedPenalty: false,
        neededRollSuccesses: 2,
        probability: 0.68,
        formulaText: '4d6 vs 2',
      },
      roll: {
        dice: [6, 5, 4, 2],
        successes: 3,
        diceCount: 4,
      },
      totalSuccesses: 3,
      outcome: 'caught',
      ballDestroyed: false,
      caughtPokemon: null,
      summaryText: 'Catturato!',
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => roomDoc,
        }),
        update: txUpdate,
      }),
    );

    await swapRoomCombatantsTransaction('PIKA-9003');

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const writtenFields = (txUpdate.mock.calls[0]?.[1] ?? {}) as Record<
      string,
      unknown
    >;
    expect(writtenFields['arena.attackerId']).toBe('wild:wild-1');
    expect(writtenFields['arena.defenderId']).toBe('player:host-1:mon-1');
    expect(writtenFields['arena.attackerModifiers']).toEqual({ defense: -1 });
    expect(writtenFields['arena.defenderModifiers']).toEqual({ strength: 2 });
    expect(writtenFields['arena.attackerActionNumber']).toBe(3);
    expect(writtenFields['arena.defenderActionNumber']).toBe(2);
    expect(writtenFields['liveBattle.selectedMoveId']).toBe('');
    expect(writtenFields['liveBattle.accuracyResult']).toBeNull();
    expect(writtenFields['liveBattle.reactionResult']).toBeNull();
    expect(writtenFields['liveBattle.damageResult']).toBeNull();
    expect(writtenFields['liveBattle.damageApplied']).toBe(false);
    expect(writtenFields['liveBattle.effectsApplied']).toBe(false);
    expect(writtenFields['liveBattle.hitResolved']).toBe(false);
    expect(writtenFields['liveBattle.captureResult']).toBeNull();
    expect(typeof writtenFields.updatedAt).toBe('number');
  });

  it('routes all nine arena and liveBattle useRoomStore actions through runTransaction instead of updateDoc', async () => {
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(async (_db, callback) =>
      callback({
        get: async () => ({
          exists: () => true,
          data: () => ({}),
        }),
        update: txUpdate,
      }),
    );

    const prevState = useRoomStore.getState();
    try {
      useRoomStore.setState({
        roomCode: 'PIKA-9004',
        role: 'master',
        status: 'connected',
        errorMessage: null,
      });

      const store = useRoomStore.getState();
      await store.setRoomAttacker('player:host-1:mon-1');
      await store.setRoomDefender('wild:wild-1');
      await store.setRoomActionNumber('attacker', 2);
      await store.setRoomModifier('attacker', 'strength', 2);
      await store.resetRoomModifiers('attacker');
      await store.resetRoomModifiers('defender');
      await store.startRoomArenaBattle('1v1');
      await store.resetRoomEncounter();
      await store.updateRoomLiveBattle({ selectedMoveId: 'tackle' });
      await store.clearRoomLog();

      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(10);
      expect(txUpdate).toHaveBeenCalledTimes(10);
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState({
        roomCode: prevState.roomCode,
        role: prevState.role,
        status: prevState.status,
        errorMessage: prevState.errorMessage,
      });
    }
  });
});

describe('Corebook v3.0 [p. 93-94] — Room weather overwrite guards in combat & entry abilities', () => {
  it('blocca Sputasabbia e payload meteo incompatibili contro Meteo Estremo in resolveCombatHitResolutionState con avviso italiano', () => {
    const attacker = makeDummyPokemon('atk-w1', 'Machop', 10);
    const sandSpitDef = {
      ...makeDummyPokemon('def-w1', 'Sandaconda', 10, true),
      abilityId: 'sputasabbia',
    };
    const arena = normalizeArenaState({});

    const blockedSand = resolveCombatHitResolutionState({
      arena,
      weather: 'harsh-sunlight',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: sandSpitDef,
        move: {
          id: 'azione',
          name: 'Tackle',
          nameIt: 'Azione',
          type: 'Normal',
          category: 'Physical',
          power: 2,
          accuracyAttributes: ['dexterity'],
          accuracySkills: ['brawl'],
          target: 'single',
          effectIt: '',
        },
        netDamage: 2,
        damageResult: { damagePoolRolled: 4 },
      },
      now: 1000,
    });
    expect(blockedSand.nextWeather).toBe('harsh-sunlight');
    expect(
      blockedSand.nextArena.combatLog.some(
        (l) => l.text.includes('Sputasabbia') && l.text.includes('Desertico'),
      ),
    ).toBe(true);

    // Payload weather 'rain' cannot overwrite 'strong-winds' unless masterOverride
    const blockedPayloadWeather = resolveCombatHitResolutionState({
      arena,
      weather: 'strong-winds',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: makeDummyPokemon('def-w2', 'Eevee', 10, true),
        weather: 'rain',
      },
      now: 1000,
    });
    expect(blockedPayloadWeather.nextWeather).toBe('strong-winds');
    expect(
      blockedPayloadWeather.nextArena.combatLog.some((l) =>
        l.text.includes('Vento Misterioso'),
      ),
    ).toBe(true);

    const overridePayloadWeather = resolveCombatHitResolutionState({
      arena,
      weather: 'strong-winds',
      payload: {
        attackerPokemon: attacker,
        defenderPokemon: makeDummyPokemon('def-w2', 'Eevee', 10, true),
        weather: 'rain',
        masterOverride: true,
      },
      now: 1000,
    });
    expect(overridePayloadWeather.nextWeather).toBe('rain');
  });

  it('blocca abilità d’ingresso meteo incompatibili contro Meteo Estremo in applyEntryAbilityPromptInArena salvo masterOverride', () => {
    const prompt = {
      id: 'entry-piovischio-p1',
      combatantRefId: 'p1',
      pokemonId: 'p1',
      pokemonName: 'Politoed',
      side: 'attacker' as const,
      abilityId: 'piovischio',
      abilityNameIt: 'Piovischio',
      effectKind: 'weather' as const,
      weather: 'rain' as const,
      weatherRounds: 4,
      summaryIt: 'Politoed (Piovischio): attiva Pioggia per 4 round.',
    };
    const arena = {
      ...normalizeArenaState({}),
      pendingEntryAbilities: [prompt],
    };

    const blocked = applyEntryAbilityPromptInArena({
      arena,
      weather: 'harsh-sunlight',
      promptId: prompt.id,
      now: 1000,
    });
    expect(blocked.applied).toBe(true);
    expect(blocked.nextWeather).toBe('harsh-sunlight');
    expect(blocked.logEntry?.text).toContain('Desertico');

    const overridden = applyEntryAbilityPromptInArena({
      arena,
      weather: 'harsh-sunlight',
      promptId: prompt.id,
      options: { masterOverride: true },
      now: 1000,
    });
    expect(overridden.applied).toBe(true);
    expect(overridden.nextWeather).toBe('rain');
  });
});

describe('Live Room egg actor-role guards (progression & transactions)', () => {
  const bulbasaurSpecies: PokemonSpecies = {
    id: 'bulbasaur',
    dexNumber: 1,
    name: 'Bulbasaur',
    types: ['Grass', 'Poison'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: 'Evolve in Ivysaur',
    heightM: 0.7,
    weightKg: 6.9,
    attributes: {
      strength: { min: 2, max: 4 },
      dexterity: { min: 2, max: 4 },
      vitality: { min: 2, max: 4 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 5 },
    },
    abilities: ['Overgrow'],
    descriptionIt: 'Pokémon Seme',
    learnset: [],
  };

  const charmanderSpecies: PokemonSpecies = {
    ...bulbasaurSpecies,
    id: 'charmander',
    dexNumber: 4,
    name: 'Charmander',
    types: ['Fire'],
    abilities: ['Blaze'],
  };

  function makeRoleGuardEggRoom(lockManualPokedexAdd: boolean): RoomDocument {
    const doc = buildFreshRoomDocument({
      roomCode: 'EGG-GUARD',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init-host',
      now: 1000,
    });
    doc.arena.lockManualPokedexAdd = lockManualPokedexAdd;
    doc.players['player-2'] = {
      ...doc.players['host-1'],
      playerId: 'player-2',
      trainerName: 'Misty',
      role: 'player',
      eggs: [
        {
          id: 'egg-unready',
          label: 'Uovo di Bulbasaur',
          speciesId: 'bulbasaur',
          totalDays: 5,
          daysRemaining: 2,
          createdAt: 1000,
        },
        {
          id: 'egg-ready-assigned',
          label: 'Uovo Pronto Bulbasaur',
          speciesId: 'bulbasaur',
          totalDays: 5,
          daysRemaining: 0,
          createdAt: 1000,
        },
        {
          id: 'egg-ready-mystery',
          label: 'Uovo Misterioso Pronto',
          totalDays: 5,
          daysRemaining: 0,
          createdAt: 1000,
        },
      ],
      lastPatchId: 'init-p2',
    };
    return doc;
  }

  it('applyAddEggInRoomDoc e addRoomEggTransaction bloccano player se lockManualPokedexAdd è attivo ma consentono Master e stanza sbloccata', async () => {
    const lockedRoom = makeRoleGuardEggRoom(true);
    const unlockedRoom = makeRoleGuardEggRoom(false);

    const playerBlocked = applyAddEggInRoomDoc(
      lockedRoom,
      'player-2',
      { label: 'Uovo Illegale', speciesId: 'bulbasaur', totalDays: 3 },
      'p-add-1',
      2000,
      'player',
    );
    expect(playerBlocked.ok).toBe(false);
    expect(playerBlocked.reason).toBeTruthy();
    expect(playerBlocked.firestoreFields).toBeUndefined();

    const masterAllowed = applyAddEggInRoomDoc(
      lockedRoom,
      'player-2',
      { label: 'Uovo Regalo Master', speciesId: 'bulbasaur', totalDays: 3 },
      'p-add-2',
      2001,
      'master',
    );
    expect(masterAllowed.ok).toBe(true);
    expect(masterAllowed.egg?.label).toBe('Uovo Regalo Master');

    const playerUnlockedAllowed = applyAddEggInRoomDoc(
      unlockedRoom,
      'player-2',
      { label: 'Uovo Libero', totalDays: 4 },
      'p-add-3',
      2002,
      'player',
    );
    expect(playerUnlockedAllowed.ok).toBe(true);

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => lockedRoom }),
        update: txUpdate,
      }),
    );
    const txBlocked = await addRoomEggTransaction(
      'EGG-GUARD',
      'player-2',
      { label: 'Uovo Illegale TX', totalDays: 2 },
      'p-add-tx',
      'player',
    );
    expect(txBlocked).toBeNull();
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('applyAdjustEggDaysInRoomDoc e adjustRoomEggDaysTransaction bloccano sempre player e consentono Master', async () => {
    const unlockedRoom = makeRoleGuardEggRoom(false);

    const playerRes = applyAdjustEggDaysInRoomDoc(
      unlockedRoom,
      'player-2',
      'egg-unready',
      -1,
      'p-adj-1',
      3000,
      'player',
    );
    expect(playerRes.ok).toBe(false);
    expect(playerRes.reason).toBeTruthy();
    expect(playerRes.firestoreFields).toBeUndefined();

    const masterRes = applyAdjustEggDaysInRoomDoc(
      unlockedRoom,
      'player-2',
      'egg-unready',
      -1,
      'p-adj-2',
      3001,
      'master',
    );
    expect(masterRes.ok).toBe(true);
    expect(masterRes.egg?.daysRemaining).toBe(1);

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => unlockedRoom }),
        update: txUpdate,
      }),
    );
    const txBlocked = await adjustRoomEggDaysTransaction(
      'EGG-GUARD',
      'player-2',
      'egg-unready',
      -1,
      'p-adj-tx',
      'player',
    );
    expect(txBlocked.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('applyHatchEggInRoomDoc e hatchRoomEggTransaction bloccano schiusa anticipata o misteriosa bloccata per player, ma consentono uova pronte e override Master', async () => {
    const lockedRoom = makeRoleGuardEggRoom(true);
    const unlockedRoom = makeRoleGuardEggRoom(false);

    // Non-Master cannot hatch egg with daysRemaining > 0
    const unreadyBlocked = applyHatchEggInRoomDoc(
      unlockedRoom,
      'player-2',
      'egg-unready',
      bulbasaurSpecies,
      {},
      'p-h-1',
      4000,
      'player',
    );
    expect(unreadyBlocked.ok).toBe(false);
    expect(unreadyBlocked.firestoreFields).toBeUndefined();

    // Non-Master cannot pick open species for mystery egg when lockManualPokedexAdd is true
    const mysteryLockedBlocked = applyHatchEggInRoomDoc(
      lockedRoom,
      'player-2',
      'egg-ready-mystery',
      charmanderSpecies,
      {},
      'p-h-2',
      4001,
      'player',
    );
    expect(mysteryLockedBlocked.ok).toBe(false);
    expect(mysteryLockedBlocked.firestoreFields).toBeUndefined();

    // Non-Master cannot substitute another species for an assigned egg
    const mismatchBlocked = applyHatchEggInRoomDoc(
      lockedRoom,
      'player-2',
      'egg-ready-assigned',
      charmanderSpecies,
      {},
      'p-h-3',
      4002,
      'player',
    );
    expect(mismatchBlocked.ok).toBe(false);
    expect(mismatchBlocked.firestoreFields).toBeUndefined();

    // Non-Master CAN hatch ready assigned egg even when lockManualPokedexAdd is true
    const readyAssignedAllowed = applyHatchEggInRoomDoc(
      lockedRoom,
      'player-2',
      'egg-ready-assigned',
      bulbasaurSpecies,
      {},
      'p-h-4',
      4003,
      'player',
    );
    expect(readyAssignedAllowed.ok).toBe(true);
    expect(readyAssignedAllowed.hatchedPokemon?.speciesId).toBe('bulbasaur');

    // Non-Master CAN hatch ready mystery egg when lockManualPokedexAdd is false
    const readyMysteryUnlocked = applyHatchEggInRoomDoc(
      unlockedRoom,
      'player-2',
      'egg-ready-mystery',
      charmanderSpecies,
      {},
      'p-h-5',
      4004,
      'player',
    );
    expect(readyMysteryUnlocked.ok).toBe(true);
    expect(readyMysteryUnlocked.hatchedPokemon?.speciesId).toBe('charmander');

    // Master CAN force-hatch unready egg and mystery egg even when lockManualPokedexAdd is true
    const masterOverrideUnready = applyHatchEggInRoomDoc(
      lockedRoom,
      'player-2',
      'egg-unready',
      bulbasaurSpecies,
      {},
      'p-h-6',
      4005,
      'master',
    );
    expect(masterOverrideUnready.ok).toBe(true);

    const masterOverrideMystery = applyHatchEggInRoomDoc(
      lockedRoom,
      'player-2',
      'egg-ready-mystery',
      charmanderSpecies,
      {},
      'p-h-7',
      4006,
      'master',
    );
    expect(masterOverrideMystery.ok).toBe(true);

    // Transaction wrapper rejects unauthorized player hatch without writing
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => lockedRoom }),
        update: txUpdate,
      }),
    );
    const txBlocked = await hatchRoomEggTransaction(
      'EGG-GUARD',
      'player-2',
      'egg-unready',
      bulbasaurSpecies,
      {},
      'p-h-tx',
      'player',
    );
    expect(txBlocked.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
  });
});

describe('Centralized room store role and ownership guards', () => {
  const pikachuSpecies = (pokedexData as PokemonSpecies[]).find(
    (s) => s.id === 'pikachu',
  )!;
  const charmanderSpecies = (pokedexData as PokemonSpecies[]).find(
    (s) => s.id === 'charmander',
  )!;
  const speciesMap: Record<string, PokemonSpecies> = {
    [pikachuSpecies.id]: pikachuSpecies,
    [charmanderSpecies.id]: charmanderSpecies,
  };

  function buildGuardTestRoom(): RoomDocument {
    const p1MonA = {
      ...makeDummyPokemon('p1-mon-a', 'Sparky', 10),
      speciesId: pikachuSpecies.id,
      heldItem: 'oran-berry',
      knownMoveIds: ['tackle'],
    };
    const p1MonB = {
      ...makeDummyPokemon('p1-mon-b', 'Bolt', 10),
      speciesId: pikachuSpecies.id,
    };
    const p2Mon = {
      ...makeDummyPokemon('p2-mon-a', 'Blaze', 10),
      speciesId: charmanderSpecies.id,
      abilityId: 'blaze',
      heldItem: 'charcoal',
      knownMoveIds: ['ember'],
    };
    const p2MonB = {
      ...makeDummyPokemon('p2-mon-b', 'EmberBench', 10),
      speciesId: charmanderSpecies.id,
    };
    const wildMon = {
      ...makeDummyPokemon('wild-1', 'WildChu', 10, true),
      speciesId: pikachuSpecies.id,
    };
    const npcMon = {
      ...makeDummyPokemon('npc-mon-1', 'RocketMon', 10),
      speciesId: charmanderSpecies.id,
    };

    const room = buildFreshRoomDocument({
      roomCode: 'GUARD-1001',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-guard',
      now: 1000,
    });
    room.players['player-1'] = {
      playerId: 'player-1',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [p1MonA, p1MonB],
      pcBox: [],
      inventory: {
        proteina: 1,
        pozione: 2,
      },
      joinedAt: 1001,
      updatedAt: 1001,
      lastPatchId: 'p1-init',
    };
    room.players['player-2'] = {
      playerId: 'player-2',
      trainerName: 'Gary',
      trainerRank: 'rookie',
      role: 'player',
      team: [p2Mon, p2MonB],
      pcBox: [],
      inventory: { potion: 1 },
      joinedAt: 1002,
      updatedAt: 1002,
      lastPatchId: 'p2-init',
    };
    room.wildRoster = [wildMon];
    room.npcRoster = [
      {
        id: 'npc-1',
        name: 'Team Rocket',
        title: 'Recluta',
        rank: 'rookie',
        team: [npcMon],
      },
    ];
    room.arena.battleStatus = 'active';
    room.arena.attackerId = 'player-1:p1-mon-a';
    room.arena.defenderId = 'player-2:p2-mon-a';
    room.arena.battlefield = normalizeBattlefieldState({
      allySideIds: ['player-1:p1-mon-a', 'player-2:p2-mon-a'],
      foeSideIds: ['wild:wild-1'],
    });
    room.arena.turnTracker = {
      ...createDefaultTurnTracker(1),
      entries: [
        {
          refId: 'player-1:p1-mon-a',
          ownerId: 'player-1',
          displayName: 'Sparky',
          side: 'players',
          baseInitiative: 5,
          initiativeDie: 3,
          initiativeTotal: 8,
          actionsUsed: 0,
          switchesUsedThisRound: 0,
          turnCompleted: false,
          delayed: false,
        },
        {
          refId: 'player-2:p2-mon-a',
          ownerId: 'player-2',
          displayName: 'Blaze',
          side: 'players',
          baseInitiative: 4,
          initiativeDie: 2,
          initiativeTotal: 6,
          actionsUsed: 0,
          switchesUsedThisRound: 0,
          turnCompleted: false,
          delayed: false,
        },
      ],
    };
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const p2Reaction = createPendingReactionPrompt({
      attackerRefId: 'player-1:p1-mon-a',
      attackerName: 'Sparky',
      defenderRefId: 'player-2:p2-mon-a',
      defenderOwnerId: 'player-2',
      defenderName: 'Blaze',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const wildReaction = createPendingReactionPrompt({
      attackerRefId: 'player-1:p1-mon-a',
      attackerName: 'Sparky',
      defenderRefId: 'wild:wild-1',
      defenderOwnerId: 'wild',
      defenderName: 'WildChu',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    room.arena.pendingReaction = p2Reaction;
    room.arena.pendingReactions = [p1Reaction, p2Reaction, wildReaction];
    room.arena.pendingEntryAbilities = [
      {
        id: 'entry-1',
        combatantRefId: 'player-1:p1-mon-a',
        pokemonId: 'p1-mon-a',
        pokemonName: 'Sparky',
        side: 'attacker',
        abilityId: 'intimidate',
        abilityNameIt: 'Prepotenza',
        effectKind: 'intimidate',
        summaryIt: 'Riduce Forza avversaria',
      },
    ];
    room.extendedCheck = {
      id: 'ec-1',
      title: 'Scalata',
      targetSuccesses: 5,
      currentSuccesses: 0,
      maxRounds: 3,
      currentRound: 1,
      status: 'active',
      contributions: [],
      createdAt: 1005,
    };
    return room;
  }

  it('blocks non-Master Players with zero Firestore writes on Master-only, non-owned, idle-arena, and arbitrary battlefield actions', async () => {
    const original = useRoomStore.getState();
    const room = buildGuardTestRoom();
    const p2ReactionId = room.arena.pendingReactions![1].id;
    const wildReactionId = room.arena.pendingReactions![2].id;

    try {
      useRoomStore.setState({
        roomCode: 'GUARD-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const store = useRoomStore.getState();

      // Master-only actions
      const tradeRes = await store.tradeRoomPokemon(
        'player-1',
        'p1-mon-a',
        'player-2',
        'p2-mon-a',
        speciesMap,
      );
      expect(tradeRes.ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      expect(await store.clearRoomPendingReactions()).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      expect(store.exportCurrentRoomSnapshotJson()).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await store.swapRoomCombatants();
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await store.advanceRoomRound();
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await store.setRoomModifier('attacker', 'strength', 2);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await store.resetRoomModifiers('attacker');
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await store.setRoomTurnTracker({ tracker: createDefaultTurnTracker(1) });
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      expect(await store.dismissRoomEntryAbilityPrompt('entry-1')).toEqual([]);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      expect(await store.applyRoomEntryAbilityPrompt('entry-1')).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      // Arbitrary battlefield patches blocked
      useRoomStore.setState({ errorMessage: null });
      await store.updateRoomBattlefield({ terrain: 'electric' });
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      await store.updateRoomBattlefield({
        allySideIds: ['player-1:p1-mon-a', 'player-1:p1-mon-b'],
      });
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      // setRoomAttacker / setRoomDefender for non-owned targets or null blocked
      useRoomStore.setState({ errorMessage: null });
      expect(await store.setRoomAttacker('player-2:p2-mon-a')).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      useRoomStore.setState({ errorMessage: null });
      expect(await store.setRoomDefender('wild:wild-1')).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      useRoomStore.setState({ errorMessage: null });
      expect(await store.setRoomAttacker(null)).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      // setRoomAttacker / setRoomDefender while battleStatus is idle blocked even for own Pokémon
      const idleRoom = structuredClone(room);
      idleRoom.arena.battleStatus = 'idle';
      useRoomStore.setState({ roomDoc: idleRoom, errorMessage: null });
      expect(await store.setRoomAttacker('player-1:p1-mon-a')).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ errorMessage: null });
      expect(await store.setRoomDefender('player-1:p1-mon-a')).toBe(false);
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      // Restore active room for remaining checks
      useRoomStore.setState({ roomDoc: room, errorMessage: null });

      // attackerTransform blocked if current attacker is not owned by player-1
      const foeAttackerRoom = structuredClone(room);
      foeAttackerRoom.arena.attackerId = 'player-2:p2-mon-a';
      useRoomStore.setState({ roomDoc: foeAttackerRoom, errorMessage: null });
      await store.updateRoomBattlefield({
        attackerTransform: { kind: 'mega', zMoveUsed: false },
      });
      expect(useRoomStore.getState().errorMessage).toContain('Master');

      useRoomStore.setState({ roomDoc: room, errorMessage: null });

      // submitRoomExtendedCheckContribution for another playerId blocked
      const ecRes = await store.submitRoomExtendedCheckContribution({
        playerId: 'player-2',
        playerName: 'Gary',
        actorName: 'Gary',
        diceRolled: 5,
        successes: 3,
      });
      expect(ecRes).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      // adjustRoomCombatantActions for non-owned combatant blocked
      useRoomStore.setState({ errorMessage: null });
      expect(
        await store.adjustRoomCombatantActions('player-2:p2-mon-a', {
          delta: 1,
        }),
      ).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      // resolveRoomPendingReaction / resolveRoomPendingReactionById for non-owned or wild defender blocked
      useRoomStore.setState({ errorMessage: null });
      expect(
        await store.resolveRoomPendingReaction(p2ReactionId, {
          choice: 'dodge',
          status: 'resolved',
        }),
      ).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      useRoomStore.setState({ errorMessage: null });
      expect(
        await store.resolveRoomPendingReactionById({
          promptId: wildReactionId,
          choice: 'clash',
          status: 'resolved',
        }),
      ).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');

      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });

  it('clamps allowMasterOverride and consumeFromBag for non-Master progression actions and validates applyRoomBagItem target ownership', async () => {
    const original = useRoomStore.getState();
    const room = buildGuardTestRoom();
    const proteinItem = {
      id: 'proteina',
      nameEn: 'Protein',
      nameIt: 'Proteina',
      category: 'vitamin',
      effectIt: '+1 Forza',
      price: 500,
      vitaminAttribute: 'strength',
    } as unknown as ItemData;
    const potionItem = {
      id: 'pozione',
      nameIt: 'Pozione',
      category: 'healing',
      effectIt: 'Cura 2 PS',
      price: 200,
      healHp: 2,
    } as unknown as ItemData;

    try {
      useRoomStore.setState({
        roomCode: 'GUARD-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const store = useRoomStore.getState();

      // applyRoomBagItem rejects non-owned player, wild, and NPC targets with zero Firestore writes
      for (const badTarget of ['p2-mon-a', 'player-2:p2-mon-a', 'wild-1', 'wild:wild-1', 'npc-mon-1']) {
        useRoomStore.setState({ errorMessage: null });
        const badBag = await store.applyRoomBagItem({
          actorPlayerId: 'player-1',
          targetRefId: badTarget,
          item: potionItem,
          targetSpecies: pikachuSpecies,
          defenseMode: 'videogame',
          consumeFromBag: false,
        });
        expect(badBag.ok).toBe(false);
        expect(useRoomStore.getState().errorMessage).toContain('solo il tuo');
      }
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      // applyRoomVitaminOnPokemon clamps consumeFromBag=true & allowMasterOverride=false for Player:
      // empty inventory -> fails instead of bypassing bag check
      const emptyBagRoom = structuredClone(room);
      emptyBagRoom.players['player-1'].inventory = { proteina: 0 };
      useRoomStore.setState({ roomDoc: emptyBagRoom, errorMessage: null });
      const vitTxUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
        cb({
          get: async () => ({ exists: () => true, data: () => emptyBagRoom }),
          update: vitTxUpdate,
        }),
      );
      const vitRes = await store.applyRoomVitaminOnPokemon({
        targetPlayerId: 'player-1',
        pokemonId: 'p1-mon-a',
        item: proteinItem,
        species: pikachuSpecies,
        defenseMode: 'videogame',
        allowMasterOverride: true,
        consumeFromBag: false,
      });
      expect(vitRes.ok).toBe(false);
      expect(vitTxUpdate).not.toHaveBeenCalled();

      // applyRoomMedicineTreatment clamps allowMasterOverride=false for Player:
      // 0 successes fails even when caller passes allowMasterOverride: true
      const woundedRoom = structuredClone(room);
      woundedRoom.players['player-1'].team[0].currentHp = 1;
      useRoomStore.setState({ roomDoc: woundedRoom, errorMessage: null });
      const medTxUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
        cb({
          get: async () => ({ exists: () => true, data: () => woundedRoom }),
          update: medTxUpdate,
        }),
      );
      const medRes = await store.applyRoomMedicineTreatment({
        actorPlayerId: 'player-1',
        targetPlayerId: 'player-1',
        pokemonId: 'p1-mon-a',
        targetMaxHp: 10,
        successes: 0,
        mode: 'hp',
        allowMasterOverride: true,
      });
      expect(medRes.ok).toBe(false);
      expect(medTxUpdate).not.toHaveBeenCalled();

      // applyRoomBagItem on own Pokémon forces consumeFromBag=true even when caller passes false
      let bagWritten: Record<string, unknown> = {};
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
        cb({
          get: async () => ({ exists: () => true, data: () => woundedRoom }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            bagWritten = fields;
          },
        }),
      );
      const ownBagRes = await store.applyRoomBagItem({
        actorPlayerId: 'player-1',
        targetRefId: 'p1-mon-a',
        item: potionItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: false,
      });
      expect(ownBagRes.ok).toBe(true);
      expect(
        (bagWritten.inventory as Record<string, number>).pozione,
      ).toBe(1);
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });

  it('restricts updateRoomPokemon on non-owned active Arena combatants to battle-safe fields while allowing full edits on own Pokémon', async () => {
    const original = useRoomStore.getState();
    const room = buildGuardTestRoom();

    try {
      useRoomStore.setState({
        roomCode: 'GUARD-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const store = useRoomStore.getState();

      // 1. Player updating opponent's active Arena Pokémon: submits mediated intent with immutable fields stripped and battle-transient fields applied
      let opponentIntent: Record<string, unknown> = {};
      firestoreMocks.setDoc.mockImplementationOnce(
        async (_ref: unknown, data: unknown) => {
          opponentIntent = data as Record<string, unknown>;
        },
      );

      const oppOk = await store.updateRoomPokemon('player-2:p2-mon-a', (p) => ({
        ...p,
        speciesId: 'mewtwo',
        nickname: 'Hacked',
        rank: 'master',
        abilityId: 'wonder-guard',
        heldItem: 'master-ball',
        knownMoveIds: ['hyper-beam'],
        attributes: {
          strength: 99,
          dexterity: 99,
          vitality: 99,
          special: 99,
          insight: 99,
        },
        currentHp: 6,
        flinched: true,
        substituteHp: 2,
      }));
      expect(oppOk).toBe(true);
      expect(opponentIntent.kind).toBe('arena_patch_pokemon');
      const updatedOpp = (
        opponentIntent.payload as { patch: PokemonInstance }
      ).patch;
      // Immutable sheet fields preserved
      expect(updatedOpp.speciesId).toBe(charmanderSpecies.id);
      expect(updatedOpp.nickname).toBe('Blaze');
      expect(updatedOpp.rank).toBe('rookie');
      expect(updatedOpp.abilityId).toBe('blaze');
      expect(updatedOpp.heldItem).toBe('charcoal');
      expect(updatedOpp.knownMoveIds).toEqual(['ember']);
      expect(updatedOpp.attributes.strength).toBe(2);
      // Battle-transient fields applied
      expect(updatedOpp.currentHp).toBe(6);
      expect(updatedOpp.flinched).toBe(true);
      expect(updatedOpp.substituteHp).toBe(2);

      // 2. Player updating their OWN Pokémon: full edits written to own player subcollection
      let ownWritten: Record<string, unknown> = {};
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            ownWritten = fields;
          },
          set: vi.fn(),
        }),
      );
      const ownOk = await store.updateRoomPokemon('player-1:p1-mon-a', {
        nickname: 'SuperSparky',
        knownMoveIds: ['thunderbolt'],
        currentHp: 8,
      });
      expect(ownOk).toBe(true);
      const updatedOwnTeam = ownWritten['team'] as PokemonInstance[];
      const updatedOwn = updatedOwnTeam.find((m) => m.instanceId === 'p1-mon-a')!;
      expect(updatedOwn.nickname).toBe('SuperSparky');
      expect(updatedOwn.knownMoveIds).toEqual(['thunderbolt']);
      expect(updatedOwn.currentHp).toBe(8);
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });

  it('allows legitimate Player combat flows and preserves full Master access and override flags', async () => {
    const original = useRoomStore.getState();
    const room = buildGuardTestRoom();
    const p1ReactionId = room.arena.pendingReactions![0].id;
    const p2ReactionId = room.arena.pendingReactions![1].id;
    const proteinItem = {
      id: 'proteina',
      nameEn: 'Protein',
      nameIt: 'Proteina',
      category: 'vitamin',
      effectIt: '+1 Forza',
      price: 500,
      vitaminAttribute: 'strength',
    } as unknown as ItemData;

    try {
      // --- Legitimate Player flows ---
      useRoomStore.setState({
        roomCode: 'GUARD-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const txUpdate = vi.fn();
      const txSet = vi.fn();
      firestoreMocks.setDoc.mockImplementation(async (ref: unknown, data: unknown) => {
        txSet(ref, data);
      });
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: txSet,
        }),
      );

      const playerStore = useRoomStore.getState();

      // Player switches own Pokémon in active Arena
      expect(await playerStore.setRoomAttacker('player-1:p1-mon-b')).toBe(true);
      // Player updates allySideIds replacing only their own slot
      await playerStore.updateRoomBattlefield({
        allySideIds: ['player-1:p1-mon-b', 'player-2:p2-mon-a'],
        foeSideIds: ['wild:wild-1'],
      });
      // Player updates self-owned attackerTransform + transformsByRefId
      await playerStore.updateRoomBattlefield({
        attackerTransform: { kind: 'mega', zMoveUsed: false },
        transformsByRefId: {
          'player-1:p1-mon-a': { kind: 'mega', zMoveUsed: false },
        },
      });
      // Player resolves own defender's pending reaction
      const ownReact = await playerStore.resolveRoomPendingReactionById({
        promptId: p1ReactionId,
        choice: 'dodge',
        status: 'resolved',
      });
      expect(ownReact).not.toBeNull();
      // Player submits own extended check contribution
      const ownEc = await playerStore.submitRoomExtendedCheckContribution({
        playerId: 'player-1',
        playerName: 'Ash',
        actorName: 'Ash',
        diceRolled: 4,
        successes: 2,
      });
      expect(ownEc).not.toBeNull();
      // Player adjusts own combatant action count
      const ownAct = await playerStore.adjustRoomCombatantActions(
        'player-1:p1-mon-a',
        { delta: 1 },
      );
      expect(ownAct).not.toBeNull();
      expect(txUpdate).not.toHaveBeenCalled();
      expect(txSet).toHaveBeenCalledTimes(6);

      // --- Full Master access ---
      txUpdate.mockClear();
      const emptyBagRoom = structuredClone(room);
      emptyBagRoom.players['player-1'].inventory = { proteina: 0 };
      emptyBagRoom.arena.battleStatus = 'idle';
      useRoomStore.setState({
        roomCode: 'GUARD-1001',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: emptyBagRoom,
        errorMessage: null,
      });

      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
        cb({
          get: async () => ({ exists: () => true, data: () => emptyBagRoom }),
          update: txUpdate,
        }),
      );

      const masterStore = useRoomStore.getState();

      // Master can export room snapshot
      const snapshotJson = masterStore.exportCurrentRoomSnapshotJson();
      expect(typeof snapshotJson).toBe('string');
      expect(snapshotJson).toContain('GUARD-1001');

      // Master can trade between two players
      const masterTrade = await masterStore.tradeRoomPokemon(
        'player-1',
        'p1-mon-b',
        'player-2',
        'p2-mon-b',
        speciesMap,
      );
      expect(masterTrade.ok).toBe(true);

      // Master can use allowMasterOverride=true & consumeFromBag=false on vitamins
      const masterVit = await masterStore.applyRoomVitaminOnPokemon({
        targetPlayerId: 'player-1',
        pokemonId: 'p1-mon-a',
        item: proteinItem,
        species: pikachuSpecies,
        defenseMode: 'videogame',
        allowMasterOverride: true,
        consumeFromBag: false,
      });
      expect(masterVit.ok).toBe(true);

      // Master can clear reactions, resolve any defender's reaction, set arbitrary battlefield, and set attacker while idle
      expect(await masterStore.clearRoomPendingReactions()).not.toBeNull();
      expect(
        await masterStore.resolveRoomPendingReaction(p2ReactionId, {
          choice: 'dodge',
          status: 'resolved',
        }),
      ).not.toBeNull();
      await masterStore.updateRoomBattlefield({ terrain: 'grassy' });
      expect(await masterStore.setRoomAttacker('wild:wild-1')).toBe(true);
      await masterStore.swapRoomCombatants();
      await masterStore.advanceRoomRound();
      await masterStore.setRoomModifier('defender', 'defense', -1);
      await masterStore.resetRoomModifiers('defender');
      await masterStore.setRoomTurnTracker({
        tracker: createDefaultTurnTracker(1),
      });
      await masterStore.dismissRoomEntryAbilityPrompt('entry-1');
      expect(
        await masterStore.submitRoomExtendedCheckContribution({
          playerId: 'player-2',
          playerName: 'Gary',
          actorName: 'Gary',
          diceRolled: 5,
          successes: 3,
        }),
      ).not.toBeNull();
      expect(
        await masterStore.adjustRoomCombatantActions('player-2:p2-mon-a', {
          delta: 1,
        }),
      ).not.toBeNull();
      expect(txUpdate.mock.calls.length).toBeGreaterThanOrEqual(12);
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });
});

describe('authUid ownership enforcement on room join, reclaim, and Master seat release', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    authMocks.authInstance.currentUser = { uid: 'uid-attacker-999' };
  });

  function makeOwnershipRoom(): RoomDocument {
    const room = buildFreshRoomDocument({
      roomCode: 'PIKA-4821',
      hostId: 'plr_master_host',
      masterUid: 'uid-master-111',
      trainerName: 'Prof. Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'patch-init',
      now: 1000,
    });
    room.players['plr_victim_ash'] = {
      ...room.players['plr_master_host'],
      playerId: 'plr_victim_ash',
      authUid: 'uid-victim-222',
      trainerName: 'Ash',
      trainerRank: 'starter',
      role: 'player',
      team: [makeDummyPokemon('ash-pika', 'Pikachu', 6)],
      money: 2500,
      lastPatchId: 'patch-ash-1',
    };
    return room;
  }

  it('rejects mismatched authUid on confirmReclaimExistingName, direct playerId reuse, and hostId reuse while allowing same-UID reconnects', async () => {
    const room = makeOwnershipRoom();
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: txSet,
        }),
    );

    // Attacker (uid-attacker-999) must not reclaim Ash (authUid: uid-victim-222)
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-4821',
        playerId: 'plr_attacker_new',
        trainerName: 'Ash',
        trainerRank: 'starter',
        confirmReclaimExistingName: true,
      }),
    ).rejects.toThrow(PLAYER_AUTH_MISMATCH_ERROR);

    // Attacker (uid-attacker-999) must not reuse victim's playerId directly
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-4821',
        playerId: 'plr_victim_ash',
        trainerName: 'Attacker',
        trainerRank: 'starter',
      }),
    ).rejects.toThrow(PLAYER_AUTH_MISMATCH_ERROR);

    // Attacker (uid-attacker-999) must not reuse hostId (masterUid: uid-master-111)
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-4821',
        playerId: 'plr_master_host',
        trainerName: 'Attacker',
        trainerRank: 'starter',
      }),
    ).rejects.toThrow(MASTER_AUTH_MISMATCH_ERROR);

    // Legacy room without masterUid but with hostEntry.authUid still blocks mismatched hostId reuse
    const legacyHostBoundRoom = makeOwnershipRoom();
    delete legacyHostBoundRoom.masterUid;
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => legacyHostBoundRoom,
          }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );
    await expect(
      joinLiveRoom({
        roomCode: 'PIKA-4821',
        playerId: 'plr_master_host',
        trainerName: 'Attacker',
        trainerRank: 'starter',
      }),
    ).rejects.toThrow(MASTER_AUTH_MISMATCH_ERROR);

    expect(txUpdate).not.toHaveBeenCalled();

    // findExistingPlayerEntry blocks name and direct lookup for mismatched UIDs
    expect(
      findExistingPlayerEntry(room, 'plr_attacker_new', 'Ash', {
        allowNameReclaim: true,
        preferNameReclaim: true,
        authUid: 'uid-attacker-999',
      }),
    ).toBeNull();
    expect(
      findExistingPlayerEntry(room, 'plr_victim_ash', 'Ash', {
        authUid: 'uid-attacker-999',
      }),
    ).toBeNull();
    expect(
      findExistingPlayerEntry(room, 'plr_master_host', 'Prof. Oak', {
        authUid: 'uid-attacker-999',
      }),
    ).toBeNull();

    // Same-UID reconnects succeed for both Player and Master
    authMocks.authInstance.currentUser = { uid: 'uid-victim-222' };
    const playerReconnect = await joinLiveRoom({
      roomCode: 'PIKA-4821',
      playerId: 'plr_victim_ash',
      trainerName: 'Ash',
      trainerRank: 'starter',
    });
    expect(playerReconnect.ok).toBe(true);
    if (playerReconnect.ok) {
      expect(playerReconnect.playerId).toBe('plr_victim_ash');
      expect(playerReconnect.role).toBe('player');
    }

    authMocks.authInstance.currentUser = { uid: 'uid-master-111' };
    const masterReconnect = await joinLiveRoom({
      roomCode: 'PIKA-4821',
      playerId: 'plr_master_host',
      trainerName: 'Prof. Oak',
      trainerRank: 'master',
    });
    expect(masterReconnect.ok).toBe(true);
    if (masterReconnect.ok) {
      expect(masterReconnect.playerId).toBe('plr_master_host');
      expect(masterReconnect.role).toBe('master');
    }
    // Non-master reconnect writes player subcollection (txSet) + narrow playerIds index registration (txUpdate);
    // Master reconnect writes root (txUpdate) + host subcollection (txSet)
    expect(txUpdate).toHaveBeenCalledTimes(2);
    const [, playerRootUpdate] = txUpdate.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
    ];
    expect(Object.keys(playerRootUpdate).sort()).toEqual([
      'playerIds',
      'updatedAt',
    ]);
    expect(playerRootUpdate.playerIds).toEqual(['plr_victim_ash']);
    expect(txSet).toHaveBeenCalledTimes(2);
  });

  it('allows Master-only seat release in roomService and useRoomStore so a player can safely reclaim from a new device', async () => {
    const room = makeOwnershipRoom();
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => true, data: () => room }),
          update: txUpdate,
          set: txSet,
        }),
    );

    // Non-Master caller cannot release any seat via transaction
    authMocks.authInstance.currentUser = { uid: 'uid-attacker-999' };
    const deniedTx = await releaseRoomPlayerSeatTransaction(
      'PIKA-4821',
      'plr_victim_ash',
    );
    expect(deniedTx.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();

    // Non-Master caller in useRoomStore is blocked with zero Firestore writes
    const prevStore = useRoomStore.getState();
    try {
      useRoomStore.setState({
        roomCode: 'PIKA-4821',
        playerId: 'plr_victim_ash',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });
      const deniedStore = await useRoomStore
        .getState()
        .releasePlayerSeat('plr_victim_ash');
      expect(deniedStore.ok).toBe(false);
      expect(txUpdate).not.toHaveBeenCalled();

      // Master cannot release the Master/host seat
      authMocks.authInstance.currentUser = { uid: 'uid-master-111' };
      useRoomStore.setState({
        playerId: 'plr_master_host',
        role: 'master',
      });
      const deniedHost = await useRoomStore
        .getState()
        .releasePlayerSeat('plr_master_host');
      expect(deniedHost.ok).toBe(false);
      expect(txUpdate).not.toHaveBeenCalled();

      // Master releases Ash's seat -> sets players.plr_victim_ash.authUid to null
      const released = await useRoomStore
        .getState()
        .releasePlayerSeat('plr_victim_ash');
      expect(released.ok).toBe(true);
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const releaseFields = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(releaseFields['players.plr_victim_ash.authUid']).toBeNull();

      // Simulate Firestore applying the seat release (authUid: null)
      (room.players['plr_victim_ash'] as unknown as Record<string, unknown>).authUid =
        null;

      // Victim on a new device can now reclaim Ash and bind their new authUid
      authMocks.authInstance.currentUser = { uid: 'uid-victim-new-device' };
      const reclaimRes = await joinLiveRoom({
        roomCode: 'PIKA-4821',
        playerId: 'plr_victim_new_browser',
        trainerName: 'Ash',
        trainerRank: 'starter',
        confirmReclaimExistingName: true,
      });
      expect(reclaimRes.ok).toBe(true);
      if (reclaimRes.ok) {
        expect(reclaimRes.playerId).toBe('plr_victim_ash');
        expect(reclaimRes.role).toBe('player');
        expect(reclaimRes.roomDoc.players['plr_victim_ash'].authUid).toBe(
          'uid-victim-new-device',
        );
      }
      // Victim reclaim writes new authUid to player subcollection via txSet (never root txUpdate)
      expect(txSet).toHaveBeenCalled();
      const bindFields = txSet.mock.calls[txSet.mock.calls.length - 1][1] as Record<
        string,
        unknown
      >;
      expect(bindFields.authUid).toBe('uid-victim-new-device');
    } finally {
      useRoomStore.setState({
        roomCode: prevStore.roomCode,
        playerId: prevStore.playerId,
        role: prevStore.role,
        status: prevStore.status,
        roomDoc: prevStore.roomDoc,
        errorMessage: prevStore.errorMessage,
      });
    }
  });
});

describe('Trick Room BattlefieldState synchronization', () => {
  it('normalizeBattlefieldState preserves boolean trickRoomActive and omits it when absent or invalid', () => {
    const active = normalizeBattlefieldState({
      terrain: 'none',
      trickRoomActive: true,
    });
    expect(active?.trickRoomActive).toBe(true);

    const inactive = normalizeBattlefieldState({
      terrain: 'none',
      trickRoomActive: false,
    });
    expect(inactive?.trickRoomActive).toBe(false);

    const legacy = normalizeBattlefieldState({
      terrain: 'grassy',
    });
    expect(legacy).toBeDefined();
    expect('trickRoomActive' in (legacy ?? {})).toBe(false);

    const malformed = normalizeBattlefieldState({
      terrain: 'none',
      trickRoomActive: 'yes' as unknown as boolean,
    });
    expect(malformed).toBeDefined();
    expect('trickRoomActive' in (malformed ?? {})).toBe(false);
    expect(stripUndefined(malformed)).toEqual(malformed);
  });

  it('createClearedBattlefield removes trickRoomActive from previous battlefield state', () => {
    const cleared = createClearedBattlefield({
      terrain: 'psychic',
      attackerHazards: ['stealth-rock'],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
      trickRoomActive: true,
    });
    expect(cleared.trickRoomActive).toBeUndefined();
    expect('trickRoomActive' in cleared).toBe(false);
    expect(Boolean(cleared.trickRoomActive)).toBe(false);

    const freshCleared = createClearedBattlefield();
    expect('trickRoomActive' in freshCleared).toBe(false);
  });

  it('useGameStore persists trickRoomActive on battlefield and clears it on resetArenaEncounter', () => {
    const store = useGameStore.getState();
    store.resetArenaEncounter();
    expect(Boolean(useGameStore.getState().arena.battlefield?.trickRoomActive)).toBe(
      false,
    );

    store.updateArenaBattlefield({ trickRoomActive: true });
    expect(useGameStore.getState().arena.battlefield?.trickRoomActive).toBe(true);

    // Reading from store again (e.g. after ArenaTab unmount/remount) preserves the flag
    expect(Boolean(useGameStore.getState().arena.battlefield?.trickRoomActive)).toBe(
      true,
    );

    store.resetArenaEncounter();
    expect(Boolean(useGameStore.getState().arena.battlefield?.trickRoomActive)).toBe(
      false,
    );
    expect(
      'trickRoomActive' in (useGameStore.getState().arena.battlefield ?? {}),
    ).toBe(false);
  });

  it('applyMultiKoReplacementsInArena falls back to arena.battlefield.trickRoomActive when payload omits it', () => {
    const slowEntry = {
      refId: 'ally-slow',
      displayName: 'Snorlax',
      side: 'players' as const,
      baseInitiative: 2,
      initiativeDie: 1,
      initiativeTotal: 3,
      actionsUsed: 0,
      switchesUsedThisRound: 0,
      turnCompleted: false,
      delayed: false,
    };
    const fastFoe = {
      refId: 'foe-fast',
      displayName: 'Ninjask',
      side: 'foes' as const,
      baseInitiative: 9,
      initiativeDie: 1,
      initiativeTotal: 10,
      actionsUsed: 0,
      switchesUsedThisRound: 0,
      turnCompleted: false,
      delayed: false,
    };
    const koFoe = {
      refId: 'foe-ko',
      displayName: 'Rattata',
      side: 'foes' as const,
      baseInitiative: 5,
      initiativeDie: 1,
      initiativeTotal: 6,
      actionsUsed: 0,
      switchesUsedThisRound: 0,
      turnCompleted: false,
      delayed: false,
    };

    const arena = {
      ...createEmptyArenaState(),
      attackerId: 'ally-slow',
      defenderId: 'foe-ko',
      battlefield: {
        ...createClearedBattlefield(),
        allySideIds: ['ally-slow'],
        foeSideIds: ['foe-ko', 'foe-fast'],
        trickRoomActive: true,
      },
      turnTracker: {
        ...createDefaultTurnTracker(1),
        active: true,
        activeTurnRefId: 'ally-slow',
        entries: sortTurnEntries([slowEntry, fastFoe, koFoe], {
          trickRoomActive: true,
        }),
      },
    };

    const { nextArena } = applyMultiKoReplacementsInArena(arena, {
      replacements: [
        {
          side: 'foe',
          replacedRefId: 'foe-ko',
          replacementRefId: 'foe-mid',
          replacementDisplayName: 'Bulbasaur',
          replacementBaseInitiative: 4,
        },
      ],
    });

    const orderedIds = (nextArena.turnTracker?.entries ?? []).map((e) => e.refId);
    // Slowest-first order preserved via arena.battlefield.trickRoomActive fallback;
    // waiting switch-in (awaitingNextRoundInitiative) sorts after active combatants [p. 56].
    expect(orderedIds).toEqual(['ally-slow', 'foe-fast', 'foe-mid']);
    expect(nextArena.battlefield?.trickRoomActive).toBe(true);

    // Explicit payload.trickRoomActive: false overrides battlefield flag (fastest-first)
    const { nextArena: overriddenArena } = applyMultiKoReplacementsInArena(arena, {
      trickRoomActive: false,
      replacements: [
        {
          side: 'foe',
          replacedRefId: 'foe-ko',
          replacementRefId: 'foe-mid',
          replacementDisplayName: 'Bulbasaur',
          replacementBaseInitiative: 4,
        },
      ],
    });
    expect(
      (overriddenArena.turnTracker?.entries ?? []).map((e) => e.refId),
    ).toEqual(['foe-fast', 'ally-slow', 'foe-mid']);

    // Turn advance and next round preserve slowest-first order using synced trickRoomActive
    const syncedTrickRoom = Boolean(nextArena.battlefield?.trickRoomActive);
    const hpMap = { 'ally-slow': 5, 'foe-mid': 5, 'foe-fast': 5 };
    const adv = advanceTurn(nextArena.turnTracker!, hpMap, {
      trickRoomActive: syncedTrickRoom,
    });
    expect(adv.nextActiveRefId).toBe('foe-fast');

    const nextRoundTracker = startNextRoundInTracker(nextArena.turnTracker!, hpMap, {
      nextRound: 2,
      trickRoomActive: syncedTrickRoom,
      rng: () => 0,
    });
    // Next round rolls initiative for foe-mid (base 4 + die 1 = 5):
    // ally-slow (3) < foe-mid (5) < foe-fast (10)
    expect(nextRoundTracker.activeTurnRefId).toBe('ally-slow');
    expect(nextRoundTracker.entries.map((e) => e.refId)).toEqual([
      'ally-slow',
      'foe-mid',
      'foe-fast',
    ]);
  });

  it('Live Room updateRoomBattlefield syncs trickRoomActive for Master', async () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'TRICK1',
      hostId: 'plr_master',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init_1',
      now: 3000,
    });

    let storedDoc: RoomDocument = structuredClone(baseDoc);
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        updateFn: (tx: {
          get: () => Promise<{ exists: () => boolean; data: () => RoomDocument }>;
          update: (_ref: unknown, patch: Record<string, unknown>) => void;
        }) => Promise<unknown>,
      ) => {
        const tx = {
          get: async () => ({
            exists: () => true,
            data: () => storedDoc,
          }),
          update: (_ref: unknown, patch: Record<string, unknown>) => {
            if ('arena.battlefield' in patch) {
              storedDoc = {
                ...storedDoc,
                arena: {
                  ...storedDoc.arena,
                  battlefield: patch['arena.battlefield'] as RoomDocument['arena']['battlefield'],
                },
              };
            }
          },
        };
        return updateFn(tx);
      },
    );

    const original = useRoomStore.getState();
    try {
      useRoomStore.setState({
        roomCode: 'TRICK1',
        playerId: 'plr_master',
        role: 'master',
        status: 'connected',
        roomDoc: storedDoc,
        errorMessage: null,
      });

      await useRoomStore.getState().updateRoomBattlefield({ trickRoomActive: true });
      expect(storedDoc.arena.battlefield?.trickRoomActive).toBe(true);

      await useRoomStore.getState().updateRoomBattlefield({ trickRoomActive: false });
      expect(storedDoc.arena.battlefield?.trickRoomActive).toBe(false);
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });
});

describe('Fresh room mapState seeding and legacy activeTurnTokenId preservation', () => {
  it('buildFreshRoomDocument seeds default mapState matching createDefaultRoomMapState(now) within size limit', () => {
    const now = 1_700_000_000_000;
    const freshDoc = buildFreshRoomDocument({
      roomCode: 'MAP-1001',
      hostId: 'host-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-1',
      now,
    });

    expect(freshDoc.mapState).toEqual(createDefaultRoomMapState(now));
    expect(() => assertRoomDocumentWithinLimit(freshDoc)).not.toThrow();
  });

  it('mutateRoomMapStateTransaction succeeds for player pings and token moves on newly created rooms without prior Master writes', async () => {
    const freshDoc = buildFreshRoomDocument({
      roomCode: 'MAP-1002',
      hostId: 'host-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-1',
      now: 1000,
    });
    let storedDoc: RoomDocument = structuredClone(freshDoc);
    const txUpdate = vi.fn((_ref: unknown, fields: Record<string, unknown>) => {
      storedDoc = { ...storedDoc, ...fields } as RoomDocument;
    });
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(storedDoc),
          }),
          update: txUpdate,
        }),
    );

    const activeMapId = freshDoc.mapState!.activeMapId;

    // 1) Player sends a map ping right after room creation
    const afterPing = await mutateRoomMapStateTransaction('MAP-1002', (prev) =>
      applyGuardedPlayerPingMutation(
        prev,
        applyMapPing(prev, activeMapId, 42, 58, 'Misty', '#2563EB', 2000),
      ),
    );
    expect(afterPing).not.toBeNull();
    expect(afterPing?.ping?.senderName).toBe('Misty');
    expect(txUpdate).toHaveBeenCalledTimes(1);

    // 2) Player adds and moves an owned token without prior Master map edits
    const afterAddToken = await mutateRoomMapStateTransaction('MAP-1002', (prev) => {
      const candidate = applyUpsertMapToken(
        prev,
        activeMapId,
        {
          id: 'tok_staryu',
          kind: 'pokemon',
          name: 'Staryu',
          affiliation: 'ally',
          ownerPlayerId: 'plr_misty',
          x: 20,
          y: 30,
          size: 1,
          currentHp: 5,
          maxHp: 5,
          movementCells: 4,
          initiative: 10,
          statuses: [],
        },
        2100,
      );
      const res = validateAndApplyPlayerTokenMutation(
        prev,
        candidate,
        activeMapId,
        'tok_staryu',
        'plr_misty',
      );
      expect(res.ok).toBe(true);
      return res.ok ? res.nextState : prev;
    });
    expect(
      afterAddToken?.maps
        .find((m) => m.id === activeMapId)
        ?.tokens.some((t) => t.id === 'tok_staryu'),
    ).toBe(true);

    const afterMoveToken = await mutateRoomMapStateTransaction('MAP-1002', (prev) => {
      const candidate = applyMoveMapToken(
        prev,
        activeMapId,
        'tok_staryu',
        65,
        75,
        { now: 2200 },
      );
      const res = validateAndApplyPlayerTokenMutation(
        prev,
        candidate,
        activeMapId,
        'tok_staryu',
        'plr_misty',
      );
      expect(res.ok).toBe(true);
      return res.ok ? res.nextState : prev;
    });
    const movedToken = afterMoveToken?.maps
      .find((m) => m.id === activeMapId)
      ?.tokens.find((t) => t.id === 'tok_staryu');
    expect(movedToken?.x).toBe(65);
    expect(movedToken?.y).toBe(75);
    expect(txUpdate).toHaveBeenCalledTimes(3);
  });

  it('mutateRoomMapStateTransaction preserves omitted activeTurnTokenId on legacy rooms and supports legacy rooms missing mapState', async () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'MAP-1003',
      hostId: 'host-1',
      masterUid: 'master-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-1',
      now: 1000,
    });

    // Case A: Legacy room with mapState omitting activeTurnTokenId
    const legacyMapState = { ...createDefaultRoomMapState(1000) };
    delete legacyMapState.activeTurnTokenId;
    let storedLegacyDoc: RoomDocument = {
      ...structuredClone(baseDoc),
      mapState: legacyMapState,
    };
    const writtenPayloads: Array<Record<string, unknown>> = [];
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(storedLegacyDoc),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            writtenPayloads.push(structuredClone(fields));
            storedLegacyDoc = { ...storedLegacyDoc, ...fields } as RoomDocument;
          },
        }),
    );

    // Even if a mutator writes activeTurnTokenId: null, omitted key stays omitted
    const afterLegacyPing = await mutateRoomMapStateTransaction(
      'MAP-1003',
      (prev) => ({
        ...applyGuardedPlayerPingMutation(
          prev,
          applyMapPing(prev, prev.activeMapId, 33, 44, 'Brock', '#D97706', 2000),
        ),
        activeTurnTokenId: null,
      }),
    );
    expect(afterLegacyPing).not.toBeNull();
    expect('activeTurnTokenId' in (afterLegacyPing as object)).toBe(false);
    const writtenMapState = writtenPayloads[0].mapState as Record<string, unknown>;
    expect('activeTurnTokenId' in writtenMapState).toBe(false);

    // Explicit non-null activeTurnTokenId (e.g. Master setting turn) is still written
    const afterSetTurn = await mutateRoomMapStateTransaction('MAP-1003', (prev) => ({
      ...prev,
      activeTurnTokenId: 'tok_onix',
    }));
    expect(afterSetTurn?.activeTurnTokenId).toBe('tok_onix');

    // Case B: Legacy room missing mapState altogether initializes default mapState safely
    const legacyNoMapDoc: RoomDocument = structuredClone(baseDoc);
    delete legacyNoMapDoc.mapState;
    storedLegacyDoc = legacyNoMapDoc;
    const afterInitPing = await mutateRoomMapStateTransaction('MAP-1003', (prev) =>
      applyGuardedPlayerPingMutation(
        prev,
        applyMapPing(prev, prev.activeMapId, 15, 25, 'Red', '#DC2626', 3000),
      ),
    );
    expect(afterInitPing?.round).toBe(1);
    expect(afterInitPing?.maps.length).toBeGreaterThan(0);
    expect(afterInitPing?.activeTurnTokenId).toBeNull();
    expect(afterInitPing?.ping?.senderName).toBe('Red');
  });
});

describe('Harden Live Room snapshot export, merge, and sync', () => {
  it('strips authUid from every player entry on exportLiveRoomSnapshotJson and parseLiveRoomSnapshotJson, and ignores dangerous player keys', () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'SNAP-1001',
      hostId: 'host-1',
      masterUid: 'host-auth-uid-1',
      trainerName: 'Master Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'patch-1',
      now: 1000,
    });
    const sourceRoom: RoomDocument = {
      ...baseDoc,
      players: {
        ...baseDoc.players,
        'plr-red': normalizeRoomPlayerEntry({
          playerId: 'plr-red',
          authUid: 'player-auth-uid-red',
          trainerName: 'Red',
          trainerRank: 'starter',
          role: 'player',
          team: [],
          joinedAt: 1001,
          updatedAt: 1001,
          lastPatchId: 'p-red-1',
        }),
      },
    };

    const exportedJson = exportLiveRoomSnapshotJson(sourceRoom);
    const rawExported = JSON.parse(exportedJson) as {
      roomData: { players: Record<string, Record<string, unknown>> };
    };
    expect('authUid' in rawExported.roomData.players['host-1']).toBe(false);
    expect('authUid' in rawExported.roomData.players['plr-red']).toBe(false);
    expect(exportedJson).not.toContain('host-auth-uid-1');
    expect(exportedJson).not.toContain('player-auth-uid-red');

    // Legacy/tampered JSON containing authUid and dangerous prototype-pollution keys
    const tamperedJson = JSON.stringify({
      format: 'pokerole-live-room-snapshot',
      version: '3.0',
      exportedAt: 2000,
      sourceRoomCode: 'SNAP-1001',
      roomData: {
        players: JSON.parse(
          '{"__proto__":{"playerId":"__proto__","trainerName":"Evil","role":"master","authUid":"evil-uid"},"constructor":{"playerId":"constructor","trainerName":"Evil2","role":"master"},"prototype":{"playerId":"prototype","trainerName":"Evil3","role":"master"},"plr-blue":{"playerId":"__proto__","trainerName":"Blue","role":"player","authUid":"stale-blue-uid"}}',
        ),
        wildRoster: [],
        campaignJournal: { pinnedSummary: '', objectives: [], entries: [], updatedAt: 2000 },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
      },
    });

    const parsed = parseLiveRoomSnapshotJson(tamperedJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const playerKeys = Object.keys(parsed.snapshot.roomData.players);
    expect(playerKeys).toEqual(['plr-blue']);
    expect(Object.prototype.hasOwnProperty.call(parsed.snapshot.roomData.players, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed.snapshot.roomData.players, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed.snapshot.roomData.players, 'prototype')).toBe(false);
    expect(parsed.snapshot.roomData.players['plr-blue'].playerId).toBe('plr-blue');
    expect('authUid' in parsed.snapshot.roomData.players['plr-blue']).toBe(false);
  });

  it('enforces a single Master role on current.hostId, preserves live host authUid (with masterUid fallback), and strips foreign authUid', () => {
    const destWithHostAuth = buildFreshRoomDocument({
      roomCode: 'DEST-2001',
      hostId: 'new-host',
      masterUid: 'new-host-master-uid',
      trainerName: 'New Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'dest-p1',
      now: 1000,
    });
    destWithHostAuth.players['new-host'] = {
      ...destWithHostAuth.players['new-host'],
      authUid: 'live-host-entry-uid',
    };

    const snapshotWithTwoMasters = {
      format: 'pokerole-live-room-snapshot' as const,
      version: '3.0' as const,
      exportedAt: 2000,
      sourceRoomCode: 'OLD-1000',
      roomData: {
        players: {
          'old-host-1': normalizeRoomPlayerEntry({
            playerId: 'old-host-1',
            authUid: 'stale-old-master-uid-1',
            trainerName: 'Old Master 1',
            trainerRank: 'master',
            role: 'master',
            team: [],
            joinedAt: 100,
            updatedAt: 200,
            lastPatchId: 'old-m1',
          }),
          'old-host-2': normalizeRoomPlayerEntry({
            playerId: 'old-host-2',
            authUid: 'stale-old-master-uid-2',
            trainerName: 'Old Master 2',
            trainerRank: 'master',
            role: 'master',
            team: [],
            joinedAt: 100,
            updatedAt: 200,
            lastPatchId: 'old-m2',
          }),
          'plr-misty': normalizeRoomPlayerEntry({
            playerId: 'plr-misty',
            authUid: 'stale-misty-uid',
            trainerName: 'Misty',
            trainerRank: 'starter',
            role: 'player',
            team: [],
            joinedAt: 100,
            updatedAt: 200,
            lastPatchId: 'old-p1',
          }),
        },
        wildRoster: [],
        campaignJournal: { pinnedSummary: '', objectives: [], entries: [], updatedAt: 2000 },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
      },
    };

    const merged = mergeSnapshotIntoRoomDoc(destWithHostAuth, snapshotWithTwoMasters, 5000);

    // Only current.hostId has role === 'master'
    const masterIds = Object.entries(merged.players)
      .filter(([, entry]) => entry.role === 'master')
      .map(([pid]) => pid);
    expect(masterIds).toEqual(['new-host']);
    expect(merged.players['new-host'].role).toBe('master');
    expect(merged.players['new-host'].authUid).toBe('live-host-entry-uid');
    expect(merged.players['old-host-2'].role).toBe('player');
    expect('authUid' in merged.players['old-host-2']).toBe(false);
    expect(merged.players['plr-misty'].role).toBe('player');
    expect('authUid' in merged.players['plr-misty']).toBe(false);

    // Fallback to current.masterUid when current.players[current.hostId].authUid is absent
    const destFallback = structuredClone(destWithHostAuth);
    delete destFallback.players['new-host'].authUid;
    destFallback.masterUid = 'fallback-master-uid';
    const mergedFallback = mergeSnapshotIntoRoomDoc(destFallback, snapshotWithTwoMasters, 6000);
    expect(mergedFallback.players['new-host'].role).toBe('master');
    expect(mergedFallback.players['new-host'].authUid).toBe('fallback-master-uid');
    expect(mergedFallback.players['old-host-2'].role).toBe('player');
    expect('authUid' in mergedFallback.players['old-host-2']).toBe(false);
  });

  it('preserves live host authUid on injected or omitted snapshot master authUid, rejects dotted player keys, and redacts export', () => {
    const liveHostUid = 'live-host-uid-marker';
    const externalUid = 'external-uid-marker';
    const currentRoom = buildFreshRoomDocument({
      roomCode: 'HOST-9001',
      hostId: 'host-live',
      masterUid: liveHostUid,
      trainerName: 'Live Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'live-p1',
      now: 1700000000000,
    });
    currentRoom.players[currentRoom.hostId] = {
      ...currentRoom.players[currentRoom.hostId],
      authUid: liveHostUid,
    };

    const snapshotWithExternalUid = JSON.stringify({
      format: 'pokerole-live-room-snapshot',
      version: '3.0',
      exportedAt: 1700000001000,
      sourceRoomCode: 'HOST-9001',
      roomData: {
        players: JSON.parse(
          `{"host-live":{"playerId":"host-live","trainerName":"Injected Master","trainerRank":"master","role":"master","authUid":"${externalUid}","team":[],"joinedAt":100,"updatedAt":200,"lastPatchId":"inj-1"},"__proto__":{"playerId":"__proto__","trainerName":"Proto","role":"master","authUid":"${externalUid}"},"a.b":{"playerId":"a.b","trainerName":"Dotted","role":"player","authUid":"${externalUid}"},"plr-ok":{"playerId":"a.b","trainerName":"Safe Player","role":"player","authUid":"${externalUid}","evilInjectedProp":"pwned"}}`,
        ),
        wildRoster: [],
        campaignJournal: { pinnedSummary: '', objectives: [], entries: [], updatedAt: 1700000001000 },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
      },
    });

    const parsedInjected = parseLiveRoomSnapshotJson(snapshotWithExternalUid);
    expect(parsedInjected.ok).toBe(true);
    if (!parsedInjected.ok) return;

    // Dangerous keys (__proto__ and dotted key a.b) must be rejected; playerId sanitized; extra props dropped
    expect(Object.keys(parsedInjected.snapshot.roomData.players)).toEqual(['host-live', 'plr-ok']);
    expect('a.b' in parsedInjected.snapshot.roomData.players).toBe(false);
    expect('authUid' in parsedInjected.snapshot.roomData.players['host-live']).toBe(false);
    expect('authUid' in parsedInjected.snapshot.roomData.players['plr-ok']).toBe(false);
    expect(parsedInjected.snapshot.roomData.players['plr-ok'].playerId).toBe('plr-ok');
    expect('evilInjectedProp' in parsedInjected.snapshot.roomData.players['plr-ok']).toBe(false);

    const mergedInjected = mergeSnapshotIntoRoomDoc(
      currentRoom,
      parsedInjected.snapshot,
      1700000005000,
    );
    expect(mergedInjected.players[currentRoom.hostId].authUid).toBe(liveHostUid);
    expect(mergedInjected.players[currentRoom.hostId].authUid).not.toBe(externalUid);
    expect('authUid' in mergedInjected.players['plr-ok']).toBe(false);

    const snapshotWithoutUid = JSON.stringify({
      format: 'pokerole-live-room-snapshot',
      version: '3.0',
      exportedAt: 1700000002000,
      sourceRoomCode: 'HOST-9001',
      roomData: {
        players: {
          'host-live': {
            playerId: 'host-live',
            trainerName: 'Restored Master',
            trainerRank: 'master',
            role: 'master',
            team: [],
            joinedAt: 100,
            updatedAt: 200,
            lastPatchId: 'strip-1',
          },
        },
        wildRoster: [],
        campaignJournal: { pinnedSummary: '', objectives: [], entries: [], updatedAt: 1700000002000 },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
      },
    });

    const parsedStripped = parseLiveRoomSnapshotJson(snapshotWithoutUid);
    expect(parsedStripped.ok).toBe(true);
    if (!parsedStripped.ok) return;

    const mergedStripped = mergeSnapshotIntoRoomDoc(
      currentRoom,
      parsedStripped.snapshot,
      1700000006000,
    );
    expect(mergedStripped.players[currentRoom.hostId].authUid).toBe(liveHostUid);

    const exportedJson = exportLiveRoomSnapshotJson(currentRoom);
    expect(exportedJson.includes(liveHostUid)).toBe(false);
  });

  it('allowlists only legitimate RoomPlayerEntry fields in normalizeRoomPlayerEntry and strips injected properties', () => {
    const rawUntrusted = {
      playerId: 'plr-allowlist',
      authUid: 'live-read-uid',
      trainerName: 'Brock',
      trainerRank: 'ace' as const,
      role: 'player' as const,
      team: [],
      money: 2400,
      inventory: JSON.parse('{"potion":3,"pokeball":5,"__proto__":99,"bad":"x"}'),
      megaCharges: 7,
      ribbons: ['Cool Ribbon'],
      badges: 2,
      badgeList: [{ name: 'Boulder Badge' }],
      joinedAt: 1000,
      updatedAt: 2000,
      lastPatchId: 'p-allow-1',
      isAdmin: true,
      injectedPayload: { role: 'master' },
    } as unknown as Parameters<typeof normalizeRoomPlayerEntry>[0];

    const normalized = normalizeRoomPlayerEntry(rawUntrusted);
    expect(normalized.playerId).toBe('plr-allowlist');
    expect(normalized.authUid).toBe('live-read-uid');
    expect(normalized.trainerName).toBe('Brock');
    expect(normalized.money).toBe(2400);
    expect(normalized.inventory).toEqual({ potion: 3, pokeball: 5 });
    expect(normalized.megaCharges).toBe(7);
    expect(normalized.ribbons).toEqual(['Cool Ribbon']);
    expect(normalized.badges).toBe(2);
    expect('isAdmin' in normalized).toBe(false);
    expect('injectedPayload' in normalized).toBe(false);
  });

  it('clears arena.modifiersByRefId and arena.modifierChannelsByRefId when merging snapshot over an active battle', () => {
    const activeBattleDoc = buildFreshRoomDocument({
      roomCode: 'BTL-3001',
      hostId: 'host-1',
      masterUid: 'host-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'btl-p1',
      now: 1000,
    });
    activeBattleDoc.arena = normalizeArenaState({
      ...activeBattleDoc.arena,
      battleStatus: 'active',
      attackerId: 'wild:w1',
      defenderId: 'player:host-1:p1',
      attackerModifiers: { strength: 2 },
      defenderModifiers: { defense: -1 },
      modifiersByRefId: {
        'wild:w1': { strength: 2, dexterity: 1 },
        'player:host-1:p1': { defense: -1 },
      },
      modifierChannelsByRefId: {
        'wild:w1': {
          strength: { buff: 2, debuff: 0 },
        },
      },
    });

    const parsed = parseLiveRoomSnapshotJson(exportLiveRoomSnapshotJson(activeBattleDoc));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const merged = mergeSnapshotIntoRoomDoc(activeBattleDoc, parsed.snapshot, 9000);
    expect(merged.arena.battleStatus).toBe('idle');
    expect(merged.arena.attackerModifiers).toEqual({});
    expect(merged.arena.defenderModifiers).toEqual({});
    expect(merged.arena.attackerModifierChannels).toEqual({});
    expect(merged.arena.defenderModifierChannels).toEqual({});
    expect(merged.arena.modifiersByRefId).toEqual({});
    expect(merged.arena.modifierChannelsByRefId).toEqual({});
  });

  it('restoreRoomFromSnapshotTransaction returns { ok: false, playersRestoredCount: 0, error } without calling tx.set when merged doc exceeds MAX_ROOM_DOCUMENT_BYTES or MAX_ROOM_IMAGES_BYTES', async () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'SIZE-4001',
      hostId: 'host-1',
      masterUid: 'host-uid-1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'size-p1',
      now: 1000,
    });

    const oversizedSnapshot = {
      format: 'pokerole-live-room-snapshot' as const,
      version: '3.0' as const,
      exportedAt: 2000,
      sourceRoomCode: 'SIZE-4001',
      roomData: {
        players: baseDoc.players,
        wildRoster: [],
        campaignJournal: {
          pinnedSummary: 'x'.repeat(1_050_000),
          objectives: [],
          entries: [],
          updatedAt: 2000,
        },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
      },
    };

    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(baseDoc),
          }),
          set: txSet,
        }),
    );

    const docLimitRes = await restoreRoomFromSnapshotTransaction(
      'SIZE-4001',
      oversizedSnapshot,
    );
    expect(docLimitRes.ok).toBe(false);
    expect(docLimitRes.playersRestoredCount).toBe(0);
    expect(docLimitRes.error).toContain('Limite spazio della Stanza Live');
    expect(txSet).not.toHaveBeenCalled();

    // Now test a snapshot under 950 KB total whose images exceed MAX_ROOM_IMAGES_BYTES (550 KB)
    const oversizedImagesSnapshot = {
      format: 'pokerole-live-room-snapshot' as const,
      version: '3.0' as const,
      exportedAt: 2001,
      sourceRoomCode: 'SIZE-4001',
      roomData: {
        players: baseDoc.players,
        wildRoster: [],
        mapState: {
          activeMapId: 'snap-map-1',
          round: 1,
          updatedAt: 2001,
          maps: [
            {
              id: 'snap-map-1',
              name: 'Snap Map 1',
              mode: 'exploration' as const,
              backgroundKind: 'image' as const,
              imageUrl: `data:image/webp;base64,${'A'.repeat(300_000)}`,
              aspectRatio: 1.5,
              showGrid: false,
              snapToGrid: false,
              gridCols: 12,
              gridRows: 8,
              metersPerCell: 1.5,
              terrain: {},
              fogEnabled: false,
              fogCells: [],
              tokens: [],
              hotspots: [],
              updatedAt: 2001,
            },
            {
              id: 'snap-map-2',
              name: 'Snap Map 2',
              mode: 'exploration' as const,
              backgroundKind: 'image' as const,
              imageUrl: `data:image/webp;base64,${'B'.repeat(300_000)}`,
              aspectRatio: 1.5,
              showGrid: false,
              snapToGrid: false,
              gridCols: 12,
              gridRows: 8,
              metersPerCell: 1.5,
              terrain: {},
              fogEnabled: false,
              fogCells: [],
              tokens: [],
              hotspots: [],
              updatedAt: 2001,
            },
          ],
        },
        campaignJournal: {
          pinnedSummary: '',
          objectives: [],
          entries: [],
          updatedAt: 2001,
        },
        extendedCheck: null,
        activeContest: null,
        combatLog: [],
      },
    };

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(baseDoc),
          }),
          set: txSet,
        }),
    );

    const imgLimitRes = await restoreRoomFromSnapshotTransaction(
      'SIZE-4001',
      oversizedImagesSnapshot,
    );
    expect(imgLimitRes.ok).toBe(false);
    expect(imgLimitRes.playersRestoredCount).toBe(0);
    expect(imgLimitRes.error).toContain('Spazio immagini stanza insufficiente');
    expect(txSet).not.toHaveBeenCalled();
  });

  it('useRoomStore.restoreRoomFromSnapshot awaits in-flight activeLocalSyncFlushPromise before running restore transaction', async () => {
    const originalRoomState = useRoomStore.getState();
    const originalGameState = useGameStore.getState();
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };

    let createdDoc: RoomDocument | null = null;
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.onSnapshot.mockImplementation(() => vi.fn());

    let resolveInFlightSync!: () => void;
    const inFlightSyncPromise = new Promise<void>((resolve) => {
      resolveInFlightSync = resolve;
    });
    const events: string[] = [];

    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockImplementationOnce(async () => {
      events.push('sync-start');
      await inFlightSyncPromise;
      events.push('sync-end');
    });

    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockReset();
    // 1st runTransaction: createLiveRoom
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({ exists: () => false }),
          set: (_ref: unknown, data: RoomDocument) => {
            createdDoc = structuredClone(data);
          },
        }),
    );
    // 2nd runTransaction: restoreRoomFromSnapshotTransaction
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        events.push('restore-tx-start');
        const res = await cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(createdDoc),
          }),
          set: txSet,
        });
        events.push('restore-tx-end');
        return res;
      },
    );

    try {
      useRoomStore.setState({
        playerId: 'host-sync',
        savedRoomCode: null,
        savedRole: null,
        savedRoomTrainerName: null,
        status: 'disconnected',
        roomCode: null,
        role: null,
        roomDoc: null,
        isFromCache: false,
        isOnline: true,
        hasHydratedRemoteSelf: false,
        hostAuthMismatch: false,
        errorMessage: null,
        pendingNameConflict: null,
      });

      const createdCode = await useRoomStore.getState().createRoom('Old Name');
      expect(createdCode).toBeTruthy();
      expect(createdDoc).not.toBeNull();
      const rawSnapshotJson = exportLiveRoomSnapshotJson(createdDoc!);

      // Mutate local game store so useRoomStore marks trainerName dirty and queues local sync
      useGameStore.getState().updateTrainer({ name: 'Locally Edited Name' });

      // Kick off an in-flight local sync flush (sets activeLocalSyncFlushPromise)
      const flushPromise = useRoomStore.getState().flushPendingSync();
      await Promise.resolve();
      await Promise.resolve();
      expect(events).toEqual(['sync-start']);

      // Trigger restore while local sync is still in flight
      const restorePromise = useRoomStore
        .getState()
        .restoreRoomFromSnapshot(rawSnapshotJson);
      await Promise.resolve();
      await Promise.resolve();

      // Restore transaction MUST NOT have started before the in-flight sync finishes
      expect(events).toEqual(['sync-start']);
      expect(txSet).not.toHaveBeenCalled();

      // Complete the in-flight local sync
      resolveInFlightSync();
      const [flushRes, restoreRes] = await Promise.all([flushPromise, restorePromise]);

      expect(flushRes.ok).toBe(true);
      expect(restoreRes.ok).toBe(true);
      // Root room doc + /masterPrivate/mapSecrets overwrite
      expect(txSet).toHaveBeenCalledTimes(2);
      expect(events).toEqual([
        'sync-start',
        'sync-end',
        'restore-tx-start',
        'restore-tx-end',
      ]);
    } finally {
      await useRoomStore.getState().leaveRoom();
      useGameStore.setState(originalGameState);
      useRoomStore.setState(originalRoomState);
    }
  });
});

describe('Pending reaction batch pruning & non-Master permission guards', () => {
  function buildReactionTestRoom(): RoomDocument {
    const room = buildFreshRoomDocument({
      roomCode: 'REACT-1001',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-react',
      now: 1000,
    });
    room.arena.battleStatus = 'active';
    room.arena.attackerId = 'wild:wild-1';
    room.arena.defenderId = 'player-1:p1-mon-a';
    return room;
  }

  it('resolveRoomPendingReactionByIdTransaction prunes promptId from arena.pendingReactions when clearAfterResolve is true and advances arena.pendingReaction to remaining pending entry', async () => {
    const room = buildReactionTestRoom();
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const p2Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-2:p2-mon-a',
      defenderOwnerId: 'player-2',
      defenderName: 'Blaze',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    room.arena.pendingReaction = p1Reaction;
    room.arena.pendingReactions = [p1Reaction, p2Reaction];

    let capturedUpdate: Record<string, unknown> | null = null;
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            capturedUpdate = fields;
          },
        }),
    );

    const res = await resolveRoomPendingReactionByIdTransaction('REACT-1001', {
      promptId: p1Reaction.id,
      status: 'resolved',
      choice: 'dodge',
      summary: 'Schivata riuscita',
      clearAfterResolve: true,
    });

    expect(res?.updated).toBe(true);
    expect(res?.prompt?.status).toBe('resolved');
    expect(res?.prompt?.resolvedChoice).toBe('dodge');
    expect(capturedUpdate).not.toBeNull();
    expect(capturedUpdate!['arena.pendingReaction']).toEqual(p2Reaction);
    expect(capturedUpdate!['arena.pendingReactions']).toEqual([p2Reaction]);
  });

  it('resolveRoomPendingReactionByIdTransaction keeps resolved entry in arena.pendingReactions when clearAfterResolve is false and syncs arena.pendingReaction', async () => {
    const room = buildReactionTestRoom();
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const p2Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-2:p2-mon-a',
      defenderOwnerId: 'player-2',
      defenderName: 'Blaze',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    room.arena.pendingReaction = p1Reaction;
    room.arena.pendingReactions = [p1Reaction, p2Reaction];

    let capturedUpdate: Record<string, unknown> | null = null;
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            capturedUpdate = fields;
          },
        }),
    );

    const res = await resolveRoomPendingReactionByIdTransaction('REACT-1001', {
      promptId: p1Reaction.id,
      status: 'resolved',
      choice: 'clash',
      summary: 'Scontro vinto',
      clearAfterResolve: false,
    });

    expect(res?.updated).toBe(true);
    expect(res?.prompt?.status).toBe('resolved');
    expect(capturedUpdate).not.toBeNull();
    expect(capturedUpdate!['arena.pendingReaction']).toEqual(p2Reaction);
    expect(capturedUpdate!['arena.pendingReactions']).toEqual([
      res?.prompt,
      p2Reaction,
    ]);
  });

  it('unified store setRoomPendingReaction and resolveRoomPendingReaction sync both arena.pendingReaction and arena.pendingReactions', async () => {
    const original = useRoomStore.getState();
    const room = buildReactionTestRoom();
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });

    const txUpdates: Array<Record<string, unknown>> = [];
    let currentDoc = structuredClone(room);
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(currentDoc),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            txUpdates.push(fields);
            if ('arena.pendingReaction' in fields) {
              currentDoc.arena.pendingReaction = fields[
                'arena.pendingReaction'
              ] as typeof p1Reaction | null;
            }
            if ('arena.pendingReactions' in fields) {
              currentDoc.arena.pendingReactions = fields[
                'arena.pendingReactions'
              ] as Array<typeof p1Reaction>;
            }
          },
        }),
    );

    try {
      useRoomStore.setState({
        roomCode: 'REACT-1001',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: currentDoc,
        errorMessage: null,
      });

      const store = useRoomStore.getState();
      await store.setRoomPendingReaction(p1Reaction, {
        kind: 'reaction',
        text: 'Reazione richiesta',
      });
      expect(txUpdates).toHaveLength(1);
      expect(txUpdates[0]['arena.pendingReaction']).toEqual(p1Reaction);
      expect(txUpdates[0]['arena.pendingReactions']).toEqual([p1Reaction]);

      const resolved = await store.resolveRoomPendingReaction(p1Reaction.id, {
        status: 'resolved',
        choice: 'dodge',
        summary: 'Schivata riuscita',
        clearAfterResolve: true,
      });
      expect(resolved?.status).toBe('resolved');
      expect(txUpdates).toHaveLength(2);
      expect(txUpdates[1]['arena.pendingReaction']).toBeNull();
      expect(txUpdates[1]['arena.pendingReactions']).toEqual([]);

      // Master clearActivePendingReaction issues one unified clear call even when both fields are populated
      const clearSpy = vi.fn();
      const setSingleSpy = vi.fn();
      runClearActivePendingReaction({
        activeArena: {
          pendingReaction: p1Reaction,
          pendingReactions: [p1Reaction],
        },
        isLive: true,
        isRoomMaster: true,
        roomPlayerId: 'master-1',
        setRoomPendingReaction: setSingleSpy,
        clearRoomPendingReactions: clearSpy,
        resolveRoomPendingReactionById: vi.fn(),
        setArenaPendingReaction: vi.fn(),
        setArenaPendingReactions: vi.fn(),
      });
      expect(clearSpy).toHaveBeenCalledTimes(1);
      expect(setSingleSpy).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState(original);
    }
  });

  it('allows non-Master 1v1 reaction resolution without Master-only clearRoomPendingReactions error and prunes normalized pendingReactions', async () => {
    const original = useRoomStore.getState();
    const rawRoom = buildReactionTestRoom();
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    // Legacy 1v1 room: pendingReaction is set and pendingReactions is empty until normalized
    rawRoom.arena.pendingReaction = p1Reaction;
    rawRoom.arena.pendingReactions = [];
    const normalizedRoom = normalizeRoomDocument(rawRoom);
    expect(normalizedRoom.arena.pendingReactions).toHaveLength(1);

    const txUpdates: Array<Record<string, unknown>> = [];
    const txSets: Array<Record<string, unknown>> = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(normalizedRoom),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            txUpdates.push(fields);
          },
          set: (_ref: unknown, data: Record<string, unknown>) => {
            txSets.push(data);
          },
        }),
    );
    firestoreMocks.setDoc.mockImplementation(
      async (_ref: unknown, data: unknown) => {
        txSets.push(data as Record<string, unknown>);
      },
    );

    try {
      useRoomStore.setState({
        roomCode: 'REACT-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: normalizedRoom,
        errorMessage: null,
      });

      const store = useRoomStore.getState();
      const clearSpy = vi.fn(store.clearRoomPendingReactions);

      runResolveActivePendingReaction({
        activeArena: normalizedRoom.arena,
        isLive: true,
        isRoomMaster: false,
        roomPlayerId: 'player-1',
        resolution: {
          status: 'resolved',
          choice: 'dodge',
          summary: 'Schivata 1v1',
        },
        resolveRoomPendingReaction: store.resolveRoomPendingReaction,
        resolveRoomPendingReactionById: store.resolveRoomPendingReactionById,
        clearRoomPendingReactions: clearSpy,
        setArenaPendingReaction: vi.fn(),
        setArenaPendingReactions: vi.fn(),
        appendCombatLog: vi.fn(),
      });

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(clearSpy).not.toHaveBeenCalled();
      expect(useRoomStore.getState().errorMessage).toBeNull();
      expect(txUpdates).toHaveLength(0);
      expect(txSets).toHaveLength(1);
      expect(txSets[0].kind).toBe('arena_resolve_pending_reaction');
      expect((txSets[0].payload as Record<string, unknown>).resolution).toMatchObject({
        status: 'resolved',
        choice: 'dodge',
        summary: 'Schivata 1v1',
        clearAfterResolve: true,
      });

      // Direct clearRoomPendingReactions remains Master-only
      expect(await store.clearRoomPendingReactions()).toBeNull();
      expect(useRoomStore.getState().errorMessage).toContain('Master');
    } finally {
      useRoomStore.setState(original);
    }
  });

  it('allows non-Master player cleanup flows (miss, damage, switch) via clearActivePendingReaction without Master-only or ownership errors', async () => {
    const original = useRoomStore.getState();
    const room = buildReactionTestRoom();
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const p2Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-2:p2-mon-a',
      defenderOwnerId: 'player-2',
      defenderName: 'Blaze',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const wildReaction = createPendingReactionPrompt({
      attackerRefId: 'player-1:p1-mon-a',
      attackerName: 'Sparky',
      defenderRefId: 'wild:wild-1',
      defenderOwnerId: 'wild',
      defenderName: 'WildChu',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    // Mixed batch + legacy single prompt owned by wild (e.g. player-1 attack miss/damage/switch cleanup)
    room.arena.pendingReaction = wildReaction;
    room.arena.pendingReactions = [p1Reaction, p2Reaction, wildReaction];
    const normalizedRoom = normalizeRoomDocument(room);

    const txUpdates: Array<Record<string, unknown>> = [];
    const txSets: Array<Record<string, unknown>> = [];
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(normalizedRoom),
          }),
          update: (_ref: unknown, fields: Record<string, unknown>) => {
            txUpdates.push(fields);
          },
          set: (_ref: unknown, data: Record<string, unknown>) => {
            txSets.push(data);
          },
        }),
    );
    firestoreMocks.setDoc.mockImplementation(
      async (_ref: unknown, data: unknown) => {
        txSets.push(data as Record<string, unknown>);
      },
    );

    try {
      useRoomStore.setState({
        roomCode: 'REACT-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: normalizedRoom,
        errorMessage: null,
      });

      const store = useRoomStore.getState();
      const clearSpy = vi.fn(store.clearRoomPendingReactions);
      const resolveByIdSpy = vi.fn(store.resolveRoomPendingReactionById);
      const setSingleSpy = vi.fn(store.setRoomPendingReaction);

      runClearActivePendingReaction({
        activeArena: normalizedRoom.arena,
        isLive: true,
        isRoomMaster: false,
        roomPlayerId: 'player-1',
        setRoomPendingReaction: setSingleSpy,
        clearRoomPendingReactions: clearSpy,
        resolveRoomPendingReactionById: resolveByIdSpy,
        setArenaPendingReaction: vi.fn(),
        setArenaPendingReactions: vi.fn(),
      });

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(clearSpy).not.toHaveBeenCalled();
      expect(resolveByIdSpy).toHaveBeenCalledTimes(1);
      expect(resolveByIdSpy).toHaveBeenCalledWith({
        promptId: p1Reaction.id,
        status: 'dismissed',
      });
      expect(setSingleSpy).toHaveBeenCalledTimes(1);
      expect(setSingleSpy).toHaveBeenCalledWith(null);
      expect(txUpdates).toHaveLength(0);
      // First intent dismisses p1Reaction; non-Master setRoomPendingReaction(null) is blocked (Master-only)
      expect(txSets).toHaveLength(1);
      expect(txSets[0].kind).toBe('arena_resolve_pending_reaction_by_id');
      expect(useRoomStore.getState().errorMessage).toBeNull();
    } finally {
      useRoomStore.setState(original);
    }
  });

  it('resolves only own pending batch prompt when legacy pendingReaction is absent for non-Master, while Master clears remaining batch entries', async () => {
    const original = useRoomStore.getState();
    const room = buildReactionTestRoom();
    const p1Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    const p2Reaction = createPendingReactionPrompt({
      attackerRefId: 'wild:wild-1',
      attackerName: 'WildChu',
      defenderRefId: 'player-2:p2-mon-a',
      defenderOwnerId: 'player-2',
      defenderName: 'Blaze',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 2,
    });
    room.arena.pendingReaction = null;
    room.arena.pendingReactions = [p1Reaction, p2Reaction];
    const normalizedRoom = normalizeRoomDocument(room);

    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(normalizedRoom),
          }),
          update: vi.fn(),
          set: vi.fn(),
        }),
    );

    try {
      // Non-Master with pendingReaction === null resolves only own batch prompt
      useRoomStore.setState({
        roomCode: 'REACT-1001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: normalizedRoom,
        errorMessage: null,
      });

      const playerStore = useRoomStore.getState();
      const playerClearSpy = vi.fn(playerStore.clearRoomPendingReactions);
      const playerResolveByIdSpy = vi.fn(
        playerStore.resolveRoomPendingReactionById,
      );

      runResolveActivePendingReaction({
        activeArena: normalizedRoom.arena,
        isLive: true,
        isRoomMaster: false,
        roomPlayerId: 'player-1',
        resolution: {
          status: 'resolved',
          choice: 'dodge',
          summary: 'Batch dodge',
        },
        resolveRoomPendingReaction: playerStore.resolveRoomPendingReaction,
        resolveRoomPendingReactionById: playerResolveByIdSpy,
        clearRoomPendingReactions: playerClearSpy,
        setArenaPendingReaction: vi.fn(),
        setArenaPendingReactions: vi.fn(),
        appendCombatLog: vi.fn(),
      });

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(playerClearSpy).not.toHaveBeenCalled();
      expect(playerResolveByIdSpy).toHaveBeenCalledTimes(1);
      expect(playerResolveByIdSpy).toHaveBeenCalledWith({
        promptId: p1Reaction.id,
        status: 'resolved',
        choice: 'dodge',
        summary: 'Batch dodge',
      });
      expect(useRoomStore.getState().errorMessage).toBeNull();

      // Master with mixed pendingReaction + other batch entry calls clearRoomPendingReactions
      const masterRoom = structuredClone(normalizedRoom);
      masterRoom.arena.pendingReaction = p1Reaction;
      useRoomStore.setState({
        roomCode: 'REACT-1001',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: masterRoom,
        errorMessage: null,
      });

      const masterStore = useRoomStore.getState();
      const masterClearSpy = vi.fn(masterStore.clearRoomPendingReactions);

      runResolveActivePendingReaction({
        activeArena: masterRoom.arena,
        isLive: true,
        isRoomMaster: true,
        roomPlayerId: 'master-1',
        resolution: {
          status: 'resolved',
          choice: 'dodge',
        },
        resolveRoomPendingReaction: masterStore.resolveRoomPendingReaction,
        resolveRoomPendingReactionById:
          masterStore.resolveRoomPendingReactionById,
        clearRoomPendingReactions: masterClearSpy,
        setArenaPendingReaction: vi.fn(),
        setArenaPendingReactions: vi.fn(),
        appendCombatLog: vi.fn(),
      });

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(masterClearSpy).toHaveBeenCalledTimes(1);
      expect(useRoomStore.getState().errorMessage).toBeNull();
    } finally {
      useRoomStore.setState(original);
    }
  });
});

describe('Batch Master group badge, ribbon, and egg awards', () => {
  function makeGroupAwardRoom(options?: {
    lockManualPokedexAdd?: boolean;
    existingLogCount?: number;
  }): RoomDocument {
    const existingLog = Array.from(
      { length: options?.existingLogCount ?? 0 },
      (_, idx) => ({
        id: `old-log-${idx}`,
        timestamp: '10:00:00',
        round: 1,
        kind: 'info' as const,
        text: `Old entry ${idx}`,
      }),
    );
    return normalizeRoomDocument({
      code: 'BATCH1',
      hostId: 'master-1',
      hostName: 'Master',
      status: 'active',
      createdAt: 1000,
      updatedAt: 1000,
      arena: {
        ...createEmptyArenaState(),
        round: 3,
        lockManualPokedexAdd: Boolean(options?.lockManualPokedexAdd),
        combatLog: existingLog,
      },
      players: {
        'p-1': normalizeRoomPlayerEntry({
          playerId: 'p-1',
          trainerName: 'Ash',
          badges: 1,
          badgeList: [{ id: 'badge-sasso', name: 'Medaglia Sasso' }],
          ribbons: ['Fiocco Grazia'],
          eggs: [],
          lastPatchId: 'same-patch',
        }),
        'p-2': normalizeRoomPlayerEntry({
          playerId: 'p-2',
          trainerName: 'Misty',
          badges: 0,
          badgeList: [],
          ribbons: [],
          eggs: [],
        }),
        'p-3': normalizeRoomPlayerEntry({
          playerId: 'p-3',
          trainerName: 'Brock',
          badges: 0,
          badgeList: [],
          ribbons: [],
          eggs: [],
        }),
      },
    } as unknown as RoomDocument);
  }

  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
  });

  it('applyAwardBadgeToPlayersInRoomDoc deduplicates targets, skips missing/duplicate players, caps combatLog at 40, and omits writes when none added', () => {
    const room = makeGroupAwardRoom({ existingLogCount: 39 });
    const res = applyAwardBadgeToPlayersInRoomDoc(
      room,
      ['p-1', 'p-2', 'p-2', 'missing-1', 'p-3'],
      'Medaglia Sasso',
      'same-patch',
      5000,
    );

    expect(res.ok).toBe(true);
    expect(res.updatedPlayerIds).toEqual(['p-1', 'p-2', 'p-3']);
    expect(res.addedPlayerIds).toEqual(['p-2', 'p-3']);
    expect(res.missingPlayerIds).toEqual(['missing-1']);
    expect(res.firestoreFields['players.p-1.badges']).toBeUndefined();
    expect(res.firestoreFields['players.p-2.badges']).toBe(1);
    const p2BadgeList = res.firestoreFields[
      'players.p-2.badgeList'
    ] as Array<{ name: string }>;
    expect(p2BadgeList.map((b) => b.name)).toEqual(['Medaglia Sasso']);
    expect(res.firestoreFields['players.p-3.badges']).toBe(1);
    expect(res.firestoreFields.updatedAt).toBe(5000);
    const nextArena = res.firestoreFields.arena as RoomDocument['arena'];
    expect(nextArena.combatLog).toHaveLength(40);
    expect(nextArena.combatLog[0].text).toContain('Misty');
    expect(nextArena.combatLog[1].text).toContain('Brock');

    const alreadyHasRes = applyAwardBadgeToPlayersInRoomDoc(
      room,
      ['p-1', 'p-1'],
      'medaglia sasso',
      'patch-dup',
      5001,
    );
    expect(alreadyHasRes.ok).toBe(true);
    expect(alreadyHasRes.updatedPlayerIds).toEqual(['p-1']);
    expect(alreadyHasRes.addedPlayerIds).toEqual([]);
    expect(alreadyHasRes.firestoreFields).toEqual({});
  });

  it('applyAwardRibbonToPlayersInRoomDoc deduplicates targets, skips missing/duplicate players, and omits writes when none added', () => {
    const room = makeGroupAwardRoom();
    const res = applyAwardRibbonToPlayersInRoomDoc(
      room,
      ['p-1', 'p-2', 'p-2', 'missing-9'],
      'Fiocco Grazia',
      'patch-r1',
      6000,
    );

    expect(res.ok).toBe(true);
    expect(res.updatedPlayerIds).toEqual(['p-1', 'p-2']);
    expect(res.addedPlayerIds).toEqual(['p-2']);
    expect(res.missingPlayerIds).toEqual(['missing-9']);
    expect(res.firestoreFields['players.p-1.ribbons']).toBeUndefined();
    expect(res.firestoreFields['players.p-2.ribbons']).toEqual([
      'Fiocco Grazia',
    ]);
    const nextArena = res.firestoreFields.arena as RoomDocument['arena'];
    expect(nextArena.combatLog[0].text).toContain('Misty');
    expect(nextArena.combatLog[0].text).toContain('Fiocco Grazia');

    const alreadyHasRes = applyAwardRibbonToPlayersInRoomDoc(
      room,
      ['p-1'],
      'fiocco grazia',
      'patch-r2',
      6001,
    );
    expect(alreadyHasRes.ok).toBe(true);
    expect(alreadyHasRes.addedPlayerIds).toEqual([]);
    expect(alreadyHasRes.firestoreFields).toEqual({});
  });

  it('applyAddEggToPlayersInRoomDoc generates unique egg IDs per player, logs atomically, and enforces lockManualPokedexAdd for non-master', () => {
    const room = makeGroupAwardRoom({
      lockManualPokedexAdd: true,
      existingLogCount: 40,
    });

    const blocked = applyAddEggToPlayersInRoomDoc(
      room,
      ['p-1', 'p-2'],
      { label: 'Uovo Bloccato', totalDays: 4 },
      'patch-e0',
      7000,
      'player',
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBeTruthy();
    expect(blocked.firestoreFields).toEqual({});

    const res = applyAddEggToPlayersInRoomDoc(
      room,
      ['p-1', 'p-2', 'p-1', 'missing-2', 'p-3'],
      { label: 'Uovo Drago', speciesId: 'dratini', totalDays: 6 },
      'same-patch',
      7000,
      'master',
    );
    expect(res.ok).toBe(true);
    expect(res.addedPlayerIds).toEqual(['p-1', 'p-2', 'p-3']);
    expect(res.missingPlayerIds).toEqual(['missing-2']);
    const ids = res.addedPlayerIds.map((pid) => res.addedEggsByPlayerId[pid].id);
    expect(new Set(ids).size).toBe(3);
    expect(res.firestoreFields['players.p-1.lastPatchId']).not.toBe(
      'same-patch',
    );
    const nextArena = res.firestoreFields.arena as RoomDocument['arena'];
    expect(nextArena.combatLog).toHaveLength(40);
    expect(nextArena.combatLog[0].text).toContain('Uovo Drago');
    expect(nextArena.combatLog[0].text).toContain('3 giocatori');
    expect(nextArena.combatLog[0].text).toContain('1 non riusciti');
  });

  it('awardRoomPlayersBadgeTransaction, awardRoomPlayersRibbonTransaction, and addRoomEggsTransaction execute one runTransaction per batch and skip writes when no-op', async () => {
    const room = makeGroupAwardRoom();
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => room }),
        update: txUpdate,
      }),
    );

    const badgeRes = await awardRoomPlayersBadgeTransaction(
      'BATCH1',
      ['p-1', 'p-2', 'p-3'],
      'Medaglia Cascata',
      'p-tx-1',
    );
    expect(badgeRes?.ok).toBe(true);
    expect(badgeRes?.addedPlayerIds).toEqual(['p-1', 'p-2', 'p-3']);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(1);

    firestoreMocks.runTransaction.mockClear();
    txUpdate.mockClear();
    const noOpBadge = await awardRoomPlayersBadgeTransaction(
      'BATCH1',
      ['p-1'],
      'Medaglia Sasso',
      'p-tx-2',
    );
    expect(noOpBadge?.ok).toBe(true);
    expect(noOpBadge?.addedPlayerIds).toEqual([]);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).not.toHaveBeenCalled();

    firestoreMocks.runTransaction.mockClear();
    txUpdate.mockClear();
    const ribbonRes = await awardRoomPlayersRibbonTransaction(
      'BATCH1',
      ['p-2', 'p-3'],
      'Fiocco Classe',
      'p-tx-3',
    );
    expect(ribbonRes?.ok).toBe(true);
    expect(ribbonRes?.addedPlayerIds).toEqual(['p-2', 'p-3']);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(1);

    firestoreMocks.runTransaction.mockClear();
    txUpdate.mockClear();
    const eggsRes = await addRoomEggsTransaction(
      'BATCH1',
      ['p-1', 'p-2', 'p-3'],
      { label: 'Uovo Evento', totalDays: 5 },
      'p-tx-4',
      'master',
    );
    expect(eggsRes?.ok).toBe(true);
    expect(eggsRes?.addedPlayerIds).toEqual(['p-1', 'p-2', 'p-3']);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(1);
  });

  it('useRoomStore batch award actions enforce Master role and invoke runTransaction once per batch', async () => {
    const original = useRoomStore.getState();
    const room = makeGroupAwardRoom();
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => room }),
        update: txUpdate,
      }),
    );

    try {
      useRoomStore.setState({
        roomCode: 'BATCH1',
        playerId: 'p-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const blockedBadge = await useRoomStore
        .getState()
        .awardRoomPlayersBadge(['p-1', 'p-2'], 'Medaglia Tuono');
      expect(blockedBadge.ok).toBe(false);
      const blockedRibbon = await useRoomStore
        .getState()
        .awardRoomPlayersRibbon(['p-1', 'p-2'], 'Fiocco Forza');
      expect(blockedRibbon.ok).toBe(false);
      const blockedEgg = await useRoomStore
        .getState()
        .addRoomEggs(['p-1', 'p-2'], { label: 'Uovo', totalDays: 5 });
      expect(blockedEgg.ok).toBe(false);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      useRoomStore.setState({
        roomCode: 'BATCH1',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const okBadge = await useRoomStore
        .getState()
        .awardRoomPlayersBadge(['p-1', 'p-2', 'p-3'], 'Medaglia Tuono');
      expect(okBadge.ok).toBe(true);
      expect(okBadge.addedPlayerIds).toEqual(['p-1', 'p-2', 'p-3']);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);

      firestoreMocks.runTransaction.mockClear();
      const okRibbon = await useRoomStore
        .getState()
        .awardRoomPlayersRibbon(['p-2', 'p-3'], 'Fiocco Forza');
      expect(okRibbon.ok).toBe(true);
      expect(okRibbon.addedPlayerIds).toEqual(['p-2', 'p-3']);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);

      firestoreMocks.runTransaction.mockClear();
      const okEggs = await useRoomStore
        .getState()
        .addRoomEggs(['p-1', 'p-2', 'p-3'], { label: 'Uovo Festa', totalDays: 3 });
      expect(okEggs.ok).toBe(true);
      expect(okEggs.addedPlayerIds).toEqual(['p-1', 'p-2', 'p-3']);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    } finally {
      useRoomStore.setState(original);
    }
  });
});

describe('Master-only live arena Pokedex seen writes and diff-skipping', () => {
  function makePokedexRoom(): RoomDocument {
    const base = normalizeRoomDocument(
      buildFreshRoomDocument({
        roomCode: 'DEX1',
        hostId: 'master-1',
        trainerName: 'Master',
        trainerRank: 'rookie',
        defenseMode: 'videogame',
        patchId: 'init',
        now: 1000,
      }),
    );
    return {
      ...base,
      players: {
        'p-1': normalizeRoomPlayerEntry({
          playerId: 'p-1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          team: [],
          pcBox: [],
          inventory: {},
          money: 0,
          pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: [] },
          updatedAt: 1000,
          lastPatchId: 'init',
        }),
        'p-2': normalizeRoomPlayerEntry({
          playerId: 'p-2',
          trainerName: 'Misty',
          trainerRank: 'rookie',
          team: [],
          pcBox: [],
          inventory: {},
          money: 0,
          pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
          updatedAt: 1000,
          lastPatchId: 'init',
        }),
      },
    };
  }

  it('applyPokedexMarkInRoomDoc skips players who already saw the species and returns updatedPlayerIds: [] on repeat calls', () => {
    const room = makePokedexRoom();

    // p-1 already has pikachu seen; only p-2 should be updated.
    const partialRes = applyPokedexMarkInRoomDoc(
      room,
      'all',
      { seenSpeciesIds: ['pikachu'] },
      'p-diff-1',
      2000,
    );
    expect(partialRes.updatedPlayerIds).toEqual(['p-2']);
    expect(partialRes.firestoreFields['players.p-1.pokedex']).toBeUndefined();
    expect(partialRes.firestoreFields['players.p-1.updatedAt']).toBeUndefined();
    expect(partialRes.firestoreFields['players.p-1.lastPatchId']).toBeUndefined();
    expect(partialRes.firestoreFields['players.p-2.pokedex']).toEqual({
      seenSpeciesIds: ['pikachu'],
      caughtSpeciesIds: [],
    });
    expect(partialRes.firestoreFields['players.p-2.updatedAt']).toBe(2000);
    expect(partialRes.firestoreFields['players.p-2.lastPatchId']).toBe('p-diff-1');
    expect(partialRes.firestoreFields.updatedAt).toBe(2000);

    // Repeat call after p-2 also has pikachu seen -> no-op.
    const roomAfterFirst: RoomDocument = {
      ...room,
      players: {
        ...room.players,
        'p-2': {
          ...room.players['p-2'],
          pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: [] },
        },
      },
    };
    const repeatRes = applyPokedexMarkInRoomDoc(
      roomAfterFirst,
      'all',
      { seenSpeciesIds: ['pikachu'] },
      'p-diff-2',
      2100,
    );
    expect(repeatRes.updatedPlayerIds).toEqual([]);
    expect(repeatRes.firestoreFields).toEqual({});

    // Marking an already-seen species as caught still updates the player.
    const caughtRes = applyPokedexMarkInRoomDoc(
      roomAfterFirst,
      'p-1',
      { caughtSpeciesIds: ['pikachu'] },
      'p-diff-3',
      2200,
    );
    expect(caughtRes.updatedPlayerIds).toEqual(['p-1']);
    expect(caughtRes.firestoreFields['players.p-1.pokedex']).toEqual({
      seenSpeciesIds: ['pikachu'],
      caughtSpeciesIds: ['pikachu'],
    });
  });

  it('markRoomPokedexTransaction skips tx.update when no player Pokedex changes', async () => {
    const room = makePokedexRoom();
    const roomAllSeen: RoomDocument = {
      ...room,
      players: {
        ...room.players,
        'p-2': {
          ...room.players['p-2'],
          pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: [] },
        },
      },
    };
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockClear();
    firestoreMocks.runTransaction.mockImplementation(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => roomAllSeen }),
        update: txUpdate,
      }),
    );

    const res = await markRoomPokedexTransaction('DEX1', 'all', {
      seenSpeciesIds: ['pikachu'],
    });
    expect(res).toEqual({ updatedPlayerIds: [] });
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('live arena auto-seen sync runs markRoomPokedexTransaction only on Master (1 vs P + 1), updates late joiners, and preserves local mode', async () => {
    const original = useRoomStore.getState();
    let currentRoom = makePokedexRoom();
    const txUpdate = vi.fn((_ref: unknown, fields: Record<string, unknown>) => {
      const nextPlayers = { ...currentRoom.players };
      for (const pid of Object.keys(nextPlayers)) {
        const nextDex = fields[`players.${pid}.pokedex`] as
          | { seenSpeciesIds: string[]; caughtSpeciesIds: string[] }
          | undefined;
        if (nextDex) {
          nextPlayers[pid] = {
            ...nextPlayers[pid],
            pokedex: nextDex,
          };
        }
      }
      currentRoom = { ...currentRoom, players: nextPlayers };
    });

    firestoreMocks.runTransaction.mockClear();
    firestoreMocks.runTransaction.mockImplementation(async (_db, callback) =>
      callback({
        get: async () => ({ exists: () => true, data: () => currentRoom }),
        update: txUpdate,
      }),
    );

    try {
      const player1Session = new Set<string>();
      const player2Session = new Set<string>();
      const masterSession = new Set<string>();
      const markLocalSpy = vi.fn();

      // Player 1 & Player 2 clients observe new species 'bulbasaur' -> neither triggers Firestore writes.
      useRoomStore.setState({
        roomCode: 'DEX1',
        playerId: 'p-1',
        role: 'player',
        status: 'connected',
        roomDoc: currentRoom,
        errorMessage: null,
      });
      syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: ['bulbasaur'],
        isLive: true,
        isRoomMaster: false,
        roomCode: 'DEX1',
        roomPlayers: currentRoom.players,
        localSeenSpeciesIds: [],
        seenPokedexSession: player1Session,
        markRoomPokedexSeen: useRoomStore.getState().markRoomPokedexSeen,
        markLocalPokedexSeen: markLocalSpy,
      });

      useRoomStore.setState({
        roomCode: 'DEX1',
        playerId: 'p-2',
        role: 'player',
        status: 'connected',
        roomDoc: currentRoom,
        errorMessage: null,
      });
      syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: ['bulbasaur'],
        isLive: true,
        isRoomMaster: false,
        roomCode: 'DEX1',
        roomPlayers: currentRoom.players,
        localSeenSpeciesIds: [],
        seenPokedexSession: player2Session,
        markRoomPokedexSeen: useRoomStore.getState().markRoomPokedexSeen,
        markLocalPokedexSeen: markLocalSpy,
      });

      await Promise.resolve();
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      // Master observes 'bulbasaur' -> exactly 1 Firestore transaction updates all players.
      useRoomStore.setState({
        roomCode: 'DEX1',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: currentRoom,
        errorMessage: null,
      });
      const markedByMaster = syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: ['bulbasaur'],
        isLive: true,
        isRoomMaster: true,
        roomCode: 'DEX1',
        roomPlayers: currentRoom.players,
        localSeenSpeciesIds: [],
        seenPokedexSession: masterSession,
        markRoomPokedexSeen: useRoomStore.getState().markRoomPokedexSeen,
        markLocalPokedexSeen: markLocalSpy,
      });
      expect(markedByMaster).toEqual(['bulbasaur']);
      await vi.waitFor(() => {
        expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      });
      expect(currentRoom.players['p-1'].pokedex?.seenSpeciesIds).toContain('bulbasaur');
      expect(currentRoom.players['p-2'].pokedex?.seenSpeciesIds).toContain('bulbasaur');

      // Late-joining player p-3 enters mid-battle lacking 'bulbasaur' -> 1 Master transaction updates only p-3.
      firestoreMocks.runTransaction.mockClear();
      txUpdate.mockClear();
      currentRoom = {
        ...currentRoom,
        players: {
          ...currentRoom.players,
          'p-3': normalizeRoomPlayerEntry({
            playerId: 'p-3',
            trainerName: 'Brock',
            trainerRank: 'rookie',
            team: [],
            pcBox: [],
            inventory: {},
            money: 0,
            pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
            updatedAt: 1500,
            lastPatchId: 'join-p3',
          }),
        },
      };
      useRoomStore.setState({ roomDoc: currentRoom });

      const lateJoinMarked = syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: ['bulbasaur'],
        isLive: true,
        isRoomMaster: true,
        roomCode: 'DEX1',
        roomPlayers: currentRoom.players,
        localSeenSpeciesIds: [],
        seenPokedexSession: masterSession,
        markRoomPokedexSeen: useRoomStore.getState().markRoomPokedexSeen,
        markLocalPokedexSeen: markLocalSpy,
      });
      expect(lateJoinMarked).toEqual(['bulbasaur']);
      await vi.waitFor(() => {
        expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      });
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const writtenFields = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(writtenFields['players.p-1.pokedex']).toBeUndefined();
      expect(writtenFields['players.p-2.pokedex']).toBeUndefined();
      expect(writtenFields['players.p-3.pokedex']).toEqual({
        seenSpeciesIds: ['bulbasaur'],
        caughtSpeciesIds: [],
      });

      // Local solo mode still calls markLocalPokedexSeen without touching Firestore.
      firestoreMocks.runTransaction.mockClear();
      const localSession = new Set<string>();
      const localMarked = syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: ['charmander', 'pikachu'],
        isLive: false,
        isRoomMaster: false,
        roomCode: null,
        roomPlayers: undefined,
        localSeenSpeciesIds: ['pikachu'],
        seenPokedexSession: localSession,
        markRoomPokedexSeen: useRoomStore.getState().markRoomPokedexSeen,
        markLocalPokedexSeen: markLocalSpy,
      });
      expect(localMarked).toEqual(['charmander']);
      expect(markLocalSpy).toHaveBeenCalledTimes(1);
      expect(markLocalSpy).toHaveBeenCalledWith(['charmander']);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState(original);
    }
  });
});

describe('Fold liveBattlePatch and multi-target weather into combat hit transactions', () => {
  it('applyCombatHitResolutionInRoomDoc emits dot-notated liveBattle.* fields when provided and omits them when absent', () => {
    const atk = makeDummyPokemon('atk-lb-1', 'Pikachu', 6);
    const def = makeDummyPokemon('def-lb-1', 'Charmander', 6);
    const doc = buildFreshRoomDocument({
      roomCode: 'LB01',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-lb-1',
      now: 1000,
    });
    doc.players['host-1'].team = [atk];
    doc.wildRoster = [def];
    doc.arena = {
      ...doc.arena,
      attackerId: 'host-1:atk-lb-1',
      defenderId: 'wild:def-lb-1',
      battleStatus: 'active',
    };

    const withPatch = applyCombatHitResolutionInRoomDoc(
      doc,
      {
        attackerPokemon: atk,
        defenderPokemon: { ...def, currentHp: 3 },
        liveBattlePatch: {
          damageApplied: true,
          effectsApplied: true,
          hitResolved: true,
          lastActorName: 'Ash',
          extraDice: undefined,
          updatedAt: 123,
        },
      },
      'patch_lb_1',
      9001,
    );

    expect(hasUndefinedDeep(withPatch.firestoreFields)).toBe(false);
    expect(withPatch.firestoreFields.liveBattle).toBeUndefined();
    expect(withPatch.firestoreFields['liveBattle.damageApplied']).toBe(true);
    expect(withPatch.firestoreFields['liveBattle.effectsApplied']).toBe(true);
    expect(withPatch.firestoreFields['liveBattle.hitResolved']).toBe(true);
    expect(withPatch.firestoreFields['liveBattle.lastActorName']).toBe('Ash');
    expect(withPatch.firestoreFields['liveBattle.updatedAt']).toBe(9001);
    expect('liveBattle.extraDice' in withPatch.firestoreFields).toBe(false);

    const withoutPatch = applyCombatHitResolutionInRoomDoc(
      doc,
      {
        attackerPokemon: atk,
        defenderPokemon: { ...def, currentHp: 3 },
      },
      'patch_lb_2',
      9002,
    );
    expect(hasUndefinedDeep(withoutPatch.firestoreFields)).toBe(false);
    expect(
      Object.keys(withoutPatch.firestoreFields).some((k) =>
        k.startsWith('liveBattle'),
      ),
    ).toBe(false);
  });

  it('applyMultiTargetCombatHitInRoomDoc emits dot-notated liveBattle.* fields and weather when provided and omits them when absent', () => {
    const atk = makeDummyPokemon('atk-mlb-1', 'Pikachu', 6);
    const wild1 = makeDummyPokemon('wild-mlb-1', 'Zubat', 4);
    const doc = buildFreshRoomDocument({
      roomCode: 'LB02',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-lb-2',
      now: 1000,
    });
    doc.players['host-1'].team = [atk];
    doc.wildRoster = [wild1];
    doc.arena = {
      ...doc.arena,
      attackerId: 'host-1:atk-mlb-1',
      defenderId: 'wild:wild-mlb-1',
      battleStatus: 'active',
    };

    const withPatchAndWeather = applyMultiTargetCombatHitInRoomDoc(
      doc,
      {
        attackerRefId: 'host-1:atk-mlb-1',
        updatedAttacker: atk,
        targetResolutions: [
          {
            targetRefId: 'wild:wild-mlb-1',
            updatedPokemon: { ...wild1, currentHp: 1 },
            damageDealt: 3,
            koTriggered: false,
          },
        ],
        logEntries: [],
        weather: 'rain',
        liveBattlePatch: {
          damageApplied: true,
          effectsApplied: true,
          hitResolved: true,
          lastActorName: 'Misty',
          extraDice: undefined,
        },
      },
      'patch_mlb_1',
      9101,
    );

    expect(hasUndefinedDeep(withPatchAndWeather.firestoreFields)).toBe(false);
    expect(withPatchAndWeather.firestoreFields.liveBattle).toBeUndefined();
    expect(withPatchAndWeather.firestoreFields.weather).toBe('rain');
    expect(withPatchAndWeather.firestoreFields['liveBattle.damageApplied']).toBe(true);
    expect(withPatchAndWeather.firestoreFields['liveBattle.effectsApplied']).toBe(true);
    expect(withPatchAndWeather.firestoreFields['liveBattle.hitResolved']).toBe(true);
    expect(withPatchAndWeather.firestoreFields['liveBattle.lastActorName']).toBe('Misty');
    expect(withPatchAndWeather.firestoreFields['liveBattle.updatedAt']).toBe(9101);
    expect('liveBattle.extraDice' in withPatchAndWeather.firestoreFields).toBe(false);

    const withoutOptional = applyMultiTargetCombatHitInRoomDoc(
      doc,
      {
        attackerRefId: 'host-1:atk-mlb-1',
        updatedAttacker: atk,
        targetResolutions: [],
        logEntries: [],
      },
      'patch_mlb_2',
      9102,
    );
    expect(hasUndefinedDeep(withoutOptional.firestoreFields)).toBe(false);
    expect('weather' in withoutOptional.firestoreFields).toBe(false);
    expect(
      Object.keys(withoutOptional.firestoreFields).some((k) =>
        k.startsWith('liveBattle'),
      ),
    ).toBe(false);
  });

  it('applyMultiTargetCombatHitInRoomDoc ignores benched Air Lock and benched Neutralizing Gas when checking weather overwrites', () => {
    const atk = makeDummyPokemon('atk-w-1', 'Politoed', 6);
    const benchedAirLock: PokemonInstance = {
      ...makeDummyPokemon('bench-ray', 'Rayquaza', 8),
      abilityId: 'riparo',
    };
    const activeFoe = makeDummyPokemon('wild-w-1', 'Zubat', 5);
    const doc = buildFreshRoomDocument({
      roomCode: 'WISO',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-wiso',
      now: 1000,
    });
    doc.weather = 'none';
    doc.players['host-1'].team = [atk, benchedAirLock];
    doc.wildRoster = [activeFoe];
    doc.arena = {
      ...doc.arena,
      attackerId: 'host-1:atk-w-1',
      defenderId: 'wild:wild-w-1',
      battleStatus: 'active',
      battlefield: {
        ...doc.arena.battlefield!,
        allySideIds: ['host-1:atk-w-1'],
        foeSideIds: ['wild:wild-w-1'],
      },
    };

    // Benched Air Lock must NOT block setting rain
    const allowedRes = applyMultiTargetCombatHitInRoomDoc(
      doc,
      {
        attackerRefId: 'host-1:atk-w-1',
        updatedAttacker: atk,
        targetResolutions: [
          {
            targetRefId: 'wild:wild-w-1',
            updatedPokemon: { ...activeFoe, currentHp: 3 },
            damageDealt: 2,
            koTriggered: false,
          },
        ],
        logEntries: [],
        weather: 'rain',
      },
      'patch_wiso_1',
      9201,
    );
    expect(allowedRes.firestoreFields.weather).toBe('rain');
    expect(hasUndefinedDeep(allowedRes.firestoreFields)).toBe(false);

    // Active Air Lock MUST block setting rain even when Neutralizing Gas is on the bench
    const activeAirLock: PokemonInstance = {
      ...makeDummyPokemon('wild-ray', 'Rayquaza', 8),
      abilityId: 'riparo',
    };
    const benchedGas: PokemonInstance = {
      ...makeDummyPokemon('bench-gas', 'Weezing', 6),
      abilityId: 'gas-reagente',
    };
    const doc2 = buildFreshRoomDocument({
      roomCode: 'WIS2',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-wis2',
      now: 1000,
    });
    doc2.weather = 'none';
    doc2.players['host-1'].team = [atk, benchedGas];
    doc2.wildRoster = [activeAirLock];
    doc2.arena = {
      ...doc2.arena,
      attackerId: 'host-1:atk-w-1',
      defenderId: 'wild:wild-ray',
      battleStatus: 'active',
      battlefield: {
        ...doc2.arena.battlefield!,
        allySideIds: ['host-1:atk-w-1'],
        foeSideIds: ['wild:wild-ray'],
      },
    };

    const blockedRes = applyMultiTargetCombatHitInRoomDoc(
      doc2,
      {
        attackerRefId: 'host-1:atk-w-1',
        updatedAttacker: atk,
        targetResolutions: [
          {
            targetRefId: 'wild:wild-ray',
            updatedPokemon: { ...activeAirLock, currentHp: 5 },
            damageDealt: 3,
            koTriggered: false,
          },
        ],
        logEntries: [],
        weather: 'rain',
      },
      'patch_wiso_2',
      9202,
    );
    expect('weather' in blockedRes.firestoreFields).toBe(false);
    expect(
      blockedRes.nextArena.combatLog.some(
        (entry) => entry.kind === 'status' && entry.text.includes('Riparo'),
      ),
    ).toBe(true);
  });

  it('applyMultiTargetCombatHitInRoomDoc clears extreme weather when setter faints and transfers ownership when another active living setter remains', () => {
    const atk = makeDummyPokemon('atk-ew-1', 'Garchomp', 8);
    const groudon1: PokemonInstance = {
      ...makeDummyPokemon('groudon-1', 'Groudon', 8),
      abilityId: 'terra-estrema',
    };
    const groudon2: PokemonInstance = {
      ...makeDummyPokemon('groudon-2', 'Groudon', 8),
      abilityId: 'terra-estrema',
    };
    const benchedGroudon: PokemonInstance = {
      ...makeDummyPokemon('groudon-bench', 'Groudon', 8),
      abilityId: 'terra-estrema',
    };

    // Case 1: Only active setter faints; benched setter must NOT keep extreme weather active
    const clearDoc = buildFreshRoomDocument({
      roomCode: 'EW01',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-ew-1',
      now: 1000,
    });
    clearDoc.weather = 'harsh-sunlight';
    clearDoc.players['host-1'].team = [atk, benchedGroudon];
    clearDoc.wildRoster = [groudon1];
    clearDoc.arena = {
      ...clearDoc.arena,
      attackerId: 'host-1:atk-ew-1',
      defenderId: 'wild:groudon-1',
      battleStatus: 'active',
      battlefield: {
        ...clearDoc.arena.battlefield!,
        allySideIds: ['host-1:atk-ew-1'],
        foeSideIds: ['wild:groudon-1'],
        weatherRoundsLeft: 4,
        extremeWeatherOwnerId: 'wild:groudon-1',
      },
    };

    const cleared = applyMultiTargetCombatHitInRoomDoc(
      clearDoc,
      {
        attackerRefId: 'host-1:atk-ew-1',
        updatedAttacker: atk,
        targetResolutions: [
          {
            targetRefId: 'wild:groudon-1',
            updatedPokemon: { ...groudon1, currentHp: 0 },
            damageDealt: 8,
            koTriggered: true,
          },
        ],
        logEntries: [],
      },
      'patch_ew_1',
      9301,
    );
    expect(hasUndefinedDeep(cleared.firestoreFields)).toBe(false);
    expect(cleared.firestoreFields.weather).toBe('none');
    expect(cleared.nextArena.battlefield?.extremeWeatherOwnerId).toBeNull();
    expect(cleared.nextArena.battlefield?.weatherRoundsLeft).toBe(0);
    expect(
      cleared.nextArena.combatLog.some(
        (entry) => entry.kind === 'status' && entry.text.includes('Groudon'),
      ),
    ).toBe(true);

    // Case 2: Active living co-setter remains on the field -> transfers ownership
    const transferDoc = buildFreshRoomDocument({
      roomCode: 'EW02',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-ew-2',
      now: 1000,
    });
    transferDoc.weather = 'harsh-sunlight';
    transferDoc.players['host-1'].team = [atk];
    transferDoc.wildRoster = [groudon1, groudon2];
    transferDoc.arena = {
      ...transferDoc.arena,
      attackerId: 'host-1:atk-ew-1',
      defenderId: 'wild:groudon-1',
      battleStatus: 'active',
      battlefield: {
        ...transferDoc.arena.battlefield!,
        battleFormat: '2v2',
        allySideIds: ['host-1:atk-ew-1'],
        foeSideIds: ['wild:groudon-1', 'wild:groudon-2'],
        weatherRoundsLeft: 4,
        extremeWeatherOwnerId: 'wild:groudon-1',
      },
    };

    const transferred = applyMultiTargetCombatHitInRoomDoc(
      transferDoc,
      {
        attackerRefId: 'host-1:atk-ew-1',
        updatedAttacker: atk,
        targetResolutions: [
          {
            targetRefId: 'wild:groudon-1',
            updatedPokemon: { ...groudon1, currentHp: 0 },
            damageDealt: 8,
            koTriggered: true,
          },
          {
            targetRefId: 'wild:groudon-2',
            updatedPokemon: { ...groudon2, currentHp: 4 },
            damageDealt: 4,
            koTriggered: false,
          },
        ],
        logEntries: [],
      },
      'patch_ew_2',
      9302,
    );
    expect(hasUndefinedDeep(transferred.firestoreFields)).toBe(false);
    expect('weather' in transferred.firestoreFields).toBe(false);
    expect(transferred.nextArena.battlefield?.extremeWeatherOwnerId).toBe(
      'wild:groudon-2',
    );
  });

  it('deployMultiKoReplacementsInRoomDoc clears extreme weather when setter leaves and transfers ownership when another active living setter remains', () => {
    const atk = makeDummyPokemon('atk-mko-ew', 'Pikachu', 6);
    const kyogre: PokemonInstance = {
      ...makeDummyPokemon('kyogre-1', 'Kyogre', 0),
      abilityId: 'mare-primordiale',
    };
    const replacementZubat = makeDummyPokemon('zubat-rep', 'Zubat', 5);

    // Case 1: Setter replaced by non-setter -> clears extreme weather and logs status
    const clearDoc = buildFreshRoomDocument({
      roomCode: 'MKE1',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-mke-1',
      now: 1000,
    });
    clearDoc.weather = 'heavy-rain';
    clearDoc.players['host-1'].team = [atk];
    clearDoc.wildRoster = [kyogre, replacementZubat];
    clearDoc.arena = {
      ...clearDoc.arena,
      attackerId: 'host-1:atk-mko-ew',
      defenderId: 'wild:kyogre-1',
      battleStatus: 'active',
      battlefield: {
        ...clearDoc.arena.battlefield!,
        allySideIds: ['host-1:atk-mko-ew'],
        foeSideIds: ['wild:kyogre-1'],
        weatherRoundsLeft: 4,
        extremeWeatherOwnerId: 'wild:kyogre-1',
      },
    };

    const cleared = deployMultiKoReplacementsInRoomDoc(
      clearDoc,
      {
        replacements: [
          {
            side: 'foe',
            replacedRefId: 'wild:kyogre-1',
            replacementRefId: 'wild:zubat-rep',
            replacementDisplayName: 'Zubat',
            replacementBaseInitiative: 4,
          },
        ],
      },
      'patch_mke_1',
      9401,
    );
    expect(hasUndefinedDeep(cleared.firestoreFields)).toBe(false);
    expect(cleared.firestoreFields.weather).toBe('none');
    expect(cleared.nextArena.battlefield?.extremeWeatherOwnerId).toBeNull();
    expect(cleared.nextArena.battlefield?.weatherRoundsLeft).toBe(0);
    expect(
      cleared.nextArena.combatLog.some(
        (entry) => entry.kind === 'status' && entry.text.includes('Kyogre'),
      ),
    ).toBe(true);

    // Case 2: Another active living setter remains on the field -> transfers ownership
    const ray1: PokemonInstance = {
      ...makeDummyPokemon('ray-1', 'Rayquaza', 0),
      abilityId: 'flusso-delta',
    };
    const ray2: PokemonInstance = {
      ...makeDummyPokemon('ray-2', 'Rayquaza', 6),
      abilityId: 'flusso-delta',
    };
    const transferDoc = buildFreshRoomDocument({
      roomCode: 'MKE2',
      hostId: 'host-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-mke-2',
      now: 1000,
    });
    transferDoc.weather = 'strong-winds';
    transferDoc.players['host-1'].team = [atk];
    transferDoc.wildRoster = [ray1, ray2, replacementZubat];
    transferDoc.arena = {
      ...transferDoc.arena,
      attackerId: 'host-1:atk-mko-ew',
      defenderId: 'wild:ray-1',
      battleStatus: 'active',
      battlefield: {
        ...transferDoc.arena.battlefield!,
        battleFormat: '2v2',
        allySideIds: ['host-1:atk-mko-ew'],
        foeSideIds: ['wild:ray-1', 'wild:ray-2'],
        weatherRoundsLeft: 4,
        extremeWeatherOwnerId: 'wild:ray-1',
      },
    };

    const transferred = deployMultiKoReplacementsInRoomDoc(
      transferDoc,
      {
        replacements: [
          {
            side: 'foe',
            replacedRefId: 'wild:ray-1',
            replacementRefId: 'wild:zubat-rep',
            replacementDisplayName: 'Zubat',
            replacementBaseInitiative: 4,
          },
        ],
      },
      'patch_mke_2',
      9402,
    );
    expect(hasUndefinedDeep(transferred.firestoreFields)).toBe(false);
    expect('weather' in transferred.firestoreFields).toBe(false);
    expect(transferred.nextArena.battlefield?.extremeWeatherOwnerId).toBe(
      'wild:ray-2',
    );
  });

  it('commitRoomCombatHitResolution and commitRoomMultiTargetCombatHit default lastActorName and complete in a single transaction without updateDoc', async () => {
    const originalRoomState = useRoomStore.getState();
    const originalGameState = useGameStore.getState();

    const atk = makeDummyPokemon('atk-tx-1', 'Pikachu', 6);
    const wild1 = makeDummyPokemon('wild-tx-1', 'Pidgey', 6);
    const currentRoom = buildFreshRoomDocument({
      roomCode: 'LBTX',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-lb-tx',
      now: 1000,
    });
    currentRoom.players['master-1'].team = [atk];
    currentRoom.wildRoster = [wild1];
    currentRoom.arena = {
      ...currentRoom.arena,
      attackerId: 'master-1:atk-tx-1',
      defenderId: 'wild:wild-tx-1',
      battleStatus: 'active',
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async () => ({
            exists: () => true,
            data: () => structuredClone(currentRoom),
          })),
          update: txUpdate,
          set: vi.fn(),
        };
        return cb(tx);
      },
    );

    try {
      useRoomStore.setState({
        roomCode: 'LBTX',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: currentRoom,
        errorMessage: null,
      });

      // Trainer name blank -> falls back to 'Allenatore'
      useGameStore.setState({
        trainer: { ...originalGameState.trainer, name: '   ' },
      });

      const singleRes = await useRoomStore
        .getState()
        .commitRoomCombatHitResolution({
          attackerPokemon: atk,
          defenderPokemon: { ...wild1, currentHp: 4 },
          liveBattlePatch: {
            damageApplied: true,
            effectsApplied: true,
            hitResolved: true,
          },
        });
      expect(singleRes).not.toBeNull();
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const singleFields = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(singleFields['liveBattle.lastActorName']).toBe('Allenatore');
      expect(singleFields['liveBattle.hitResolved']).toBe(true);
      expect(typeof singleFields['liveBattle.updatedAt']).toBe('number');

      // Non-empty trainer name -> uses trimmed trainer name for multi-target + atomic weather
      firestoreMocks.runTransaction.mockClear();
      txUpdate.mockClear();
      useGameStore.setState({
        trainer: { ...originalGameState.trainer, name: '  Red  ' },
      });

      const multiRes = await useRoomStore
        .getState()
        .commitRoomMultiTargetCombatHit({
          attackerRefId: 'master-1:atk-tx-1',
          updatedAttacker: atk,
          targetResolutions: [
            {
              targetRefId: 'wild:wild-tx-1',
              updatedPokemon: { ...wild1, currentHp: 2 },
              damageDealt: 4,
              koTriggered: false,
            },
          ],
          logEntries: [],
          weather: 'sunny',
          liveBattlePatch: {
            damageApplied: true,
            effectsApplied: true,
            hitResolved: true,
          },
        });
      expect(multiRes).not.toBeNull();
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const multiFields = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(multiFields['liveBattle.lastActorName']).toBe('Red');
      expect(multiFields['liveBattle.hitResolved']).toBe(true);
      expect(multiFields.weather).toBe('sunny');
    } finally {
      useRoomStore.setState(originalRoomState);
      useGameStore.setState(originalGameState);
    }
  });
});

describe('End-of-round atomic commit helper & transaction', () => {
  function makeCombatant(
    instanceId: string,
    nickname: string,
    currentHp: number,
  ): PokemonInstance {
    return {
      instanceId,
      speciesId: 'pikachu',
      nickname,
      rank: 'starter',
      nature: 'hardy',
      abilityId: 'static',
      attributes: {
        strength: 2,
        dexterity: 3,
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
      trainingPoints: 0,
      skills: {},
      currentHp,
      currentWill: 3,
      statuses: [],
      knownMoveIds: ['tackle'],
      happiness: 2,
      loyalty: 2,
      notes: '',
    };
  }

  it('applyEndRoundCommitInRoomDoc syncs K=9 combatants across player teams, wildRoster, and npcRoster, applies dex deltas, battlefield patch, weather, liveBattle, turn tracker, reaction clear, and 40-entry log cap', () => {
    const p1Mons = [
      makeCombatant('p1-1', 'Pikachu', 6),
      makeCombatant('p1-2', 'Bulbasaur', 8),
    ];
    const p2Mons = [
      makeCombatant('p2-1', 'Charmander', 7),
      makeCombatant('p2-2', 'Squirtle', 9),
    ];
    const wildMons = [
      makeCombatant('w-1', 'Rattata 1', 5),
      makeCombatant('w-2', 'Rattata 2', 5),
      makeCombatant('w-3', 'Rattata 3', 5),
    ];
    const npcMons = [
      makeCombatant('npc-1', 'Zubat 1', 6),
      makeCombatant('npc-2', 'Zubat 2', 6),
    ];

    const roomDoc = buildFreshRoomDocument({
      roomCode: 'EOR999',
      hostId: 'master-1',
      masterUid: 'master-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init',
      now: 1000,
    });
    roomDoc.weather = 'rain';
    roomDoc.players['master-1'] = {
      ...roomDoc.players['master-1'],
      team: p1Mons,
    };
    roomDoc.players['player-2'] = {
      ...roomDoc.players['master-1'],
      playerId: 'player-2',
      role: 'player',
      trainerName: 'Misty',
      team: p2Mons,
    };
    roomDoc.wildRoster = wildMons;
    roomDoc.npcRoster = [
      {
        id: 'npc-tr-1',
        name: 'Recluta',
        title: 'Team Rocket',
        rank: 'starter',
        team: npcMons,
      },
    ];
    roomDoc.arena = {
      ...roomDoc.arena,
      round: 2,
      attackerId: 'master-1:p1-1',
      defenderId: 'wild:w-1',
      attackerActionNumber: 2,
      defenderActionNumber: 2,
      attackerModifiers: { dexterity: 1 },
      attackerModifierChannels: { dexterity: { buff: 1, debuff: 0 } },
      defenderModifiers: {},
      defenderModifierChannels: {},
      battlefield: {
        ...createClearedBattlefield(),
        terrain: 'electric',
        attackerTailwindRounds: 1,
        attackerScreens: ['reflect'],
        activeRedirections: [
          {
            refId: 'master-1:p1-1',
            side: 'ally',
            kind: 'follow_me',
            sourceLabel: 'Pikachu',
            round: 2,
          },
        ],
      },
      pendingReaction: createPendingReactionPrompt({
        moveId: 'tackle',
        moveName: 'Azione',
        attackerRefId: 'master-1:p1-1',
        attackerName: 'Pikachu',
        defenderRefId: 'wild:w-1',
        defenderName: 'Rattata 1',
        accuracySuccesses: 2,
      }),
      pendingReactions: [
        createPendingReactionPrompt({
          moveId: 'tackle',
          moveName: 'Azione',
          attackerRefId: 'master-1:p1-1',
          attackerName: 'Pikachu',
          defenderRefId: 'wild:w-1',
          defenderName: 'Rattata 1',
          accuracySuccesses: 2,
        }),
      ],
      combatLog: Array.from({ length: 40 }, (_, i) => ({
        id: `old-${i}`,
        timestamp: '10:00:00',
        round: 1,
        kind: 'info' as const,
        text: `Old entry ${i}`,
      })),
    };

    const updatedAll9 = [
      ...p1Mons,
      ...p2Mons,
      ...wildMons,
      ...npcMons,
    ].map((m) => ({ ...m, currentHp: Math.max(0, m.currentHp - 1) }));

    const nextTracker = createDefaultTurnTracker(3);
    nextTracker.active = true;
    nextTracker.activeTurnRefId = 'player-2:p2-1';
    nextTracker.entries = [
      {
        refId: 'player-2:p2-1',
        displayName: 'Charmander',
        side: 'players',
        baseInitiative: 5,
        initiativeDie: 3,
        initiativeTotal: 8,
        actionsUsed: 0,
        turnCompleted: false,
      },
      {
        refId: 'wild:w-1',
        displayName: 'Rattata 1',
        side: 'foes',
        baseInitiative: 4,
        initiativeDie: 2,
        initiativeTotal: 6,
        actionsUsed: 0,
        turnCompleted: false,
      },
    ];

    const res = applyEndRoundCommitInRoomDoc(
      roomDoc,
      {
        updatedPokemons: updatedAll9,
        attackerDexterityDelta: 2,
        defenderDexterityDelta: -1,
        battlefieldPatch: {
          activeRedirections: [],
          attackerTailwindRounds: 0,
          terrain: 'none',
          attackerScreens: [],
        },
        weather: 'none',
        liveBattlePatch: {
          accuracyResult: null,
          reactionResult: null,
          damageResult: null,
          damageApplied: false,
          effectsApplied: false,
          hitResolved: false,
          lastActorName: 'Master',
        },
        nextRound: 3,
        turnTracker: nextTracker,
        attackerId: 'player-2:p2-1',
        defenderId: 'wild:w-1',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        clearPendingReaction: true,
        logEntry: {
          kind: 'round',
          text: '🔄 Round 3 • Tocca a Charmander • Il Meteo torna normale.',
        },
      },
      'patch-eor-9',
      5555,
    );

    expect(res.nextWeather).toBe('none');
    expect(res.nextArena.round).toBe(3);
    expect(res.nextArena.battleStatus).toBe('active');
    expect(res.nextArena.attackerId).toBe('player-2:p2-1');
    expect(res.nextArena.defenderId).toBe('wild:w-1');
    expect(res.nextArena.attackerActionNumber).toBe(1);
    expect(res.nextArena.defenderActionNumber).toBe(1);
    expect(res.nextArena.attackerModifiers.dexterity).toBe(2);
    expect(res.nextArena.attackerModifierChannels?.dexterity).toEqual({
      buff: 2,
      debuff: 0,
    });
    expect(res.nextArena.defenderModifiers.dexterity).toBe(-1);
    expect(res.nextArena.defenderModifierChannels?.dexterity).toEqual({
      buff: 0,
      debuff: 1,
    });
    expect(res.nextArena.battlefield?.terrain).toBe('none');
    expect(res.nextArena.battlefield?.attackerTailwindRounds).toBe(0);
    expect(res.nextArena.battlefield?.attackerScreens).toEqual([]);
    expect(res.nextArena.battlefield?.activeRedirections).toEqual([]);
    expect(res.nextArena.pendingReaction).toBeNull();
    expect(res.nextArena.pendingReactions).toEqual([]);
    expect(res.nextArena.combatLog).toHaveLength(40);
    expect(res.nextArena.combatLog[0].round).toBe(3);
    expect(res.nextArena.combatLog[0].text).toContain('Round 3');

    // Verify Firestore fields contain all 3 roster layers + liveBattle + weather + arena
    expect(res.firestoreFields['players.master-1.team']).toHaveLength(2);
    expect(
      (res.firestoreFields['players.master-1.team'] as PokemonInstance[]).map(
        (m) => m.currentHp,
      ),
    ).toEqual([5, 7]);
    expect(res.firestoreFields['players.player-2.team']).toHaveLength(2);
    expect(
      (res.firestoreFields['players.player-2.team'] as PokemonInstance[]).map(
        (m) => m.currentHp,
      ),
    ).toEqual([6, 8]);
    expect(
      (res.firestoreFields.wildRoster as PokemonInstance[]).map(
        (m) => m.currentHp,
      ),
    ).toEqual([4, 4, 4]);
    expect(
      (
        res.firestoreFields.npcRoster as Array<{ team: PokemonInstance[] }>
      )[0].team.map((m) => m.currentHp),
    ).toEqual([5, 5]);
    expect(res.firestoreFields.weather).toBe('none');
    expect(res.firestoreFields['liveBattle.updatedAt']).toBe(5555);
    expect(res.firestoreFields['liveBattle.lastActorName']).toBe('Master');
    expect(res.firestoreFields['liveBattle.hitResolved']).toBe(false);
    expect(res.firestoreFields.updatedAt).toBe(5555);
  });

  it('commitRoomEndRoundTransaction executes exactly one runTransaction and zero updateDoc calls', async () => {
    const roomDoc = buildFreshRoomDocument({
      roomCode: 'EORTX1',
      hostId: 'master-1',
      masterUid: 'master-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init',
      now: 1000,
    });
    roomDoc.players['master-1'] = {
      ...roomDoc.players['master-1'],
      team: [makeCombatant('p1', 'Pikachu', 6)],
    };
    roomDoc.wildRoster = [makeCombatant('w1', 'Rattata', 5)];

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(roomDoc),
          }),
          update: txUpdate,
        }),
    );

    const res = await commitRoomEndRoundTransaction('EORTX1', {
      updatedPokemons: [
        makeCombatant('p1', 'Pikachu', 5),
        makeCombatant('w1', 'Rattata', 4),
      ],
      nextRound: 2,
      clearPendingReaction: true,
      liveBattlePatch: {
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
        hitResolved: false,
        lastActorName: 'Master',
      },
      logEntry: {
        kind: 'round',
        text: 'Fine Round 1 → Inizia Round 2.',
      },
    });

    expect(res).not.toBeNull();
    expect(res?.nextArena.round).toBe(2);
    expect(res?.nextArena.turnTracker?.round).toBe(2);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);
  });
});

describe('Consolidated room transactions (1v1 NPC deploy, 2v2/Horde deploy, Master Arena switch)', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.setDoc.mockReset();
  });

  function makeConsolidatedRoom(): RoomDocument {
    const room = buildFreshRoomDocument({
      roomCode: 'CONS-0001',
      hostId: 'master-1',
      masterUid: 'master-uid',
      trainerName: 'Master Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-cons',
      now: 1000,
    });
    const ashMonA = makeDummyPokemon('ash-mon-a', 'Pikachu', 6);
    const ashMonB = makeDummyPokemon('ash-mon-b', 'Bulbasaur', 6);
    room.players['player-1'] = {
      ...room.players['master-1'],
      playerId: 'player-1',
      authUid: 'uid-player-1',
      trainerName: 'Ash',
      role: 'player',
      team: [ashMonA, ashMonB],
      lastPatchId: 'p1-init',
    };
    const npcLead = makeDummyPokemon('npc-mon-1', 'Geodude', 5);
    const npcPartner = makeDummyPokemon('npc-mon-2', 'Onix', 7);
    room.npcRoster = [
      {
        id: 'npc-brock',
        name: 'Brock',
        title: 'Capopalestra',
        rank: 'starter',
        team: [npcLead, npcPartner],
      },
    ];
    room.wildRoster = [makeDummyPokemon('wild-existing', 'Pidgey', 4)];
    room.arena.battleStatus = 'active';
    room.arena.attackerId = 'player-1:ash-mon-a';
    room.arena.defenderId = 'wild:wild-existing';
    room.arena.battlefield = {
      ...(room.arena.battlefield ?? {}),
      terrain: 'none',
      battleFormat: '2v2',
      allySideIds: ['player-1:ash-mon-a', 'player-1:ash-mon-b'],
      foeSideIds: ['wild:wild-existing', 'wild:npc-mon-2'],
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
    };
    return room;
  }

  it('sendWildToRoomArenaTransaction consolidates wildBatch + wild deploy + NPC replacement into 1 runTransaction', async () => {
    const room = makeConsolidatedRoom();
    const npcTeam = room.npcRoster![0].team;
    const lead = npcTeam[0];
    const txUpdate = vi.fn();

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: txUpdate,
        }),
    );

    const ok = await sendWildToRoomArenaTransaction(
      'CONS-0001',
      lead,
      'Master Oak',
      {
        wildBatch: npcTeam,
        npcReplacement: {
          npcTrainerId: 'npc-brock',
          nextPokemonId: lead.instanceId,
          slot: 'defender',
          updatedNextPokemon: lead,
        },
        nextPatchId: 'patch-npc-1v1',
      },
    );

    expect(ok).toBe(true);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);

    const updatePayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    const updatedWildIds = (updatePayload.wildRoster as PokemonInstance[]).map(
      (p) => p.instanceId,
    );
    expect(updatedWildIds).toContain('npc-mon-1');
    expect(updatedWildIds).toContain('npc-mon-2');
    expect(updatedWildIds).toContain('wild-existing');

    const updatedArena = updatePayload.arena as RoomDocument['arena'];
    expect(updatedArena.battleStatus).toBe('active');
    expect(updatedArena.defenderId).toBe('wild:npc-mon-1');
    expect(updatedArena.activeNpcTrainerId).toBe('npc-brock');
    expect(
      (updatePayload.liveBattle as { lastActorName?: string }).lastActorName,
    ).toBe('Master Oak');
  });

  it('sendWildToRoomArenaTransaction aborts with 0 writes and surfaces error reason when npcReplacement returns ok: false', async () => {
    const room = makeConsolidatedRoom();
    const npcTeam = room.npcRoster![0].team;
    const lead = npcTeam[0];
    const txUpdate = vi.fn();
    let capturedReason: string | null = null;

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: txUpdate,
        }),
    );

    const ok = await sendWildToRoomArenaTransaction(
      'CONS-0001',
      lead,
      'Master Oak',
      {
        wildBatch: npcTeam,
        npcReplacement: {
          npcTrainerId: 'npc-missing',
          nextPokemonId: lead.instanceId,
          slot: 'defender',
          updatedNextPokemon: lead,
        },
        onFailure: (reason) => {
          capturedReason = reason;
        },
      },
    );

    expect(ok).toBe(false);
    expect(capturedReason).toBe('Allenatore PNG non trovato.');
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).not.toHaveBeenCalled();

    // Also verify sendRoomWildToArena surfaces the reason into store errorMessage
    const original = useRoomStore.getState();
    try {
      useRoomStore.setState({
        roomCode: 'CONS-0001',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });
      const sent = await useRoomStore.getState().sendRoomWildToArena(lead, {
        wildBatch: npcTeam,
        npcReplacement: {
          npcTrainerId: 'npc-missing',
          nextPokemonId: lead.instanceId,
          slot: 'defender',
          updatedNextPokemon: lead,
        },
      });
      expect(sent).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBe(
        'Allenatore PNG non trovato.',
      );
      expect(txUpdate).not.toHaveBeenCalled();
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });

  it('setRoomBattleFormationTransaction merges wildBatch and updates 2v2/Horde arena formation in 1 runTransaction', async () => {
    const room = makeConsolidatedRoom();
    const horde = [
      makeDummyPokemon('horde-1', 'Zubat #1', 4),
      makeDummyPokemon('horde-2', 'Zubat #2', 4),
      makeDummyPokemon('horde-3', 'Zubat #3', 4),
    ];
    const txUpdate = vi.fn();

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: txUpdate,
        }),
    );

    const nextArena = await setRoomBattleFormationTransaction('CONS-0001', {
      allySideIds: ['player-1:ash-mon-a'],
      foeSideIds: ['wild:horde-1', 'wild:horde-2', 'wild:horde-3'],
      battleFormat: 'horde',
      attackerId: 'player-1:ash-mon-a',
      defenderId: 'wild:horde-1',
      activeNpcTrainerId: null,
      wildBatch: horde,
    });

    expect(nextArena).not.toBeNull();
    expect(nextArena?.battlefield?.battleFormat).toBe('horde');
    expect(nextArena?.battlefield?.foeSideIds).toEqual([
      'wild:horde-1',
      'wild:horde-2',
      'wild:horde-3',
    ]);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);

    const updatePayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    const updatedWildIds = (updatePayload.wildRoster as PokemonInstance[]).map(
      (p) => p.instanceId,
    );
    expect(updatedWildIds.slice(0, 3)).toEqual([
      'horde-1',
      'horde-2',
      'horde-3',
    ]);
    expect(updatedWildIds).toContain('wild-existing');
  });

  it('Master setRoomAttacker / setRoomDefender with battlefieldPatch commits combatant + battlefield in 1 runTransaction while player path keeps intent flow', async () => {
    const room = makeConsolidatedRoom();
    const txUpdate = vi.fn();

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: txUpdate,
        }),
    );

    // Direct helper check
    await updateRoomFieldsWithBattlefieldTransaction(
      'CONS-0001',
      { 'arena.attackerId': 'player-1:ash-mon-b' },
      {
        allySideIds: ['player-1:ash-mon-b', 'player-1:ash-mon-a'],
        foeSideIds: ['wild:wild-existing', 'wild:npc-mon-2'],
      },
    );
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const directPayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(directPayload['arena.attackerId']).toBe('player-1:ash-mon-b');
    expect(
      (directPayload['arena.battlefield'] as { allySideIds?: string[] })
        .allySideIds,
    ).toEqual(['player-1:ash-mon-b', 'player-1:ash-mon-a']);

    // Store Master switch check (1 tx per switch)
    const original = useRoomStore.getState();
    try {
      firestoreMocks.runTransaction.mockClear();
      txUpdate.mockClear();
      useRoomStore.setState({
        roomCode: 'CONS-0001',
        playerId: 'master-1',
        role: 'master',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });

      const atkOk = await useRoomStore
        .getState()
        .setRoomAttacker('player-1:ash-mon-b', {
          allySideIds: ['player-1:ash-mon-b', 'player-1:ash-mon-a'],
          foeSideIds: ['wild:wild-existing', 'wild:npc-mon-2'],
        });
      expect(atkOk).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const atkPayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(atkPayload['arena.attackerId']).toBe('player-1:ash-mon-b');
      expect(
        (atkPayload['arena.battlefield'] as { allySideIds?: string[] })
          .allySideIds,
      ).toEqual(['player-1:ash-mon-b', 'player-1:ash-mon-a']);

      firestoreMocks.runTransaction.mockClear();
      txUpdate.mockClear();
      const defOk = await useRoomStore
        .getState()
        .setRoomDefender('wild:npc-mon-1', {
          allySideIds: ['player-1:ash-mon-a', 'player-1:ash-mon-b'],
          foeSideIds: ['wild:npc-mon-1', 'wild:npc-mon-2'],
        });
      expect(defOk).toBe(true);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const defPayload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
      expect(defPayload['arena.defenderId']).toBe('wild:npc-mon-1');
      expect(
        (defPayload['arena.battlefield'] as { foeSideIds?: string[] })
          .foeSideIds,
      ).toEqual(['wild:npc-mon-1', 'wild:npc-mon-2']);

      // Non-master player switch still submits intent via setDoc (0 runTransaction calls)
      firestoreMocks.runTransaction.mockClear();
      firestoreMocks.setDoc.mockResolvedValueOnce(undefined);
      useRoomStore.setState({
        roomCode: 'CONS-0001',
        playerId: 'player-1',
        role: 'player',
        status: 'connected',
        roomDoc: room,
        errorMessage: null,
      });
      const playerOk = await useRoomStore
        .getState()
        .setRoomAttacker('player-1:ash-mon-b', {
          allySideIds: ['player-1:ash-mon-b', 'player-1:ash-mon-a'],
          foeSideIds: ['wild:wild-existing', 'wild:npc-mon-2'],
        });
      expect(playerOk).toBe(true);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    } finally {
      useRoomStore.setState({
        roomCode: original.roomCode,
        playerId: original.playerId,
        role: original.role,
        status: original.status,
        roomDoc: original.roomDoc,
        errorMessage: original.errorMessage,
      });
    }
  });
});

describe('Persisted BattlefieldState field timers (normalize, swap, entry abilities)', () => {
  it('normalizeBattlefieldState sanitizes weatherRoundsLeft, terrainRoundsLeft, and screenRoundsLeft for legacy and malformed docs without undefined values', () => {
    const legacy = normalizeBattlefieldState({
      terrain: 'none',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
    });
    expect(legacy).toBeDefined();
    expect('weatherRoundsLeft' in legacy!).toBe(false);
    expect('terrainRoundsLeft' in legacy!).toBe(false);
    expect('screenRoundsLeft' in legacy!).toBe(false);

    const malformed = normalizeBattlefieldState({
      terrain: 'grassy',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: ['reflect'],
      defenderScreens: ['light-screen'],
      weatherRoundsLeft: -3,
      terrainRoundsLeft: 4.9,
      screenRoundsLeft: {
        attacker: {
          reflect: 3.7,
          'light-screen': 0,
          'aurora-veil': undefined,
          invalidScreen: 5,
        } as unknown as Partial<Record<'reflect' | 'light-screen' | 'aurora-veil', number>>,
        defender: {
          'light-screen': 2,
          reflect: Number.NaN,
        },
      },
    });
    expect(malformed).toBeDefined();
    expect('weatherRoundsLeft' in malformed!).toBe(false);
    expect(malformed!.terrainRoundsLeft).toBe(4);
    expect(malformed!.screenRoundsLeft).toEqual({
      attacker: { reflect: 3 },
      defender: { 'light-screen': 2 },
    });
    expect(stripUndefined(malformed!)).toEqual(malformed);
  });

  it('swapArenaCombatants swaps screenRoundsLeft.attacker and screenRoundsLeft.defender alongside screens', () => {
    useGameStore.getState().resetArenaEncounter();
    useGameStore.setState((state) => ({
      arena: {
        ...state.arena,
        attackerId: 'atk-1',
        defenderId: 'def-1',
        battlefield: {
          ...createClearedBattlefield(),
          attackerScreens: ['reflect'],
          defenderScreens: ['light-screen', 'aurora-veil'],
          screenRoundsLeft: {
            attacker: { reflect: 3 },
            defender: { 'light-screen': 2 },
          },
        },
      },
    }));

    useGameStore.getState().swapArenaCombatants();

    const bf = useGameStore.getState().arena.battlefield!;
    expect(bf.attackerScreens).toEqual(['light-screen', 'aurora-veil']);
    expect(bf.defenderScreens).toEqual(['reflect']);
    expect(bf.screenRoundsLeft).toEqual({
      attacker: { 'light-screen': 2 },
      defender: { reflect: 3 },
    });
  });

  it('swapRoomCombatantsTransaction swaps screenRoundsLeft.attacker and screenRoundsLeft.defender in Firestore', async () => {
    const room = buildFreshRoomDocument({
      roomCode: 'SWAP-0001',
      hostId: 'master-1',
      masterUid: 'master-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init',
      now: 1000,
    });
    room.arena = {
      ...createEmptyArenaState(),
      attackerId: 'master-1:atk-1',
      defenderId: 'wild:def-1',
      battlefield: {
        ...createClearedBattlefield(),
        attackerScreens: ['reflect'],
        defenderScreens: ['light-screen'],
        screenRoundsLeft: {
          attacker: { reflect: 4 },
          defender: { 'light-screen': 2 },
        },
      },
    };

    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(room),
          }),
          update: txUpdate,
        }),
    );

    await swapRoomCombatantsTransaction('SWAP-0001');

    expect(txUpdate).toHaveBeenCalledTimes(1);
    const payload = txUpdate.mock.calls[0][1] as Record<string, unknown>;
    const nextBf = payload['arena.battlefield'] as {
      attackerScreens: string[];
      defenderScreens: string[];
      screenRoundsLeft?: {
        attacker?: Record<string, number>;
        defender?: Record<string, number>;
      };
    };
    expect(nextBf.attackerScreens).toEqual(['light-screen']);
    expect(nextBf.defenderScreens).toEqual(['reflect']);
    expect(nextBf.screenRoundsLeft).toEqual({
      attacker: { 'light-screen': 2 },
      defender: { reflect: 4 },
    });
  });

  it('applyEntryAbilityPromptInArena persists weatherRoundsLeft and terrainRoundsLeft into nextArena.battlefield', () => {
    const weatherPrompt = {
      id: 'entry-drizzle',
      combatantRefId: 'master-1:pelipper',
      pokemonId: 'pelipper',
      pokemonName: 'Pelipper',
      side: 'attacker' as const,
      abilityId: 'drizzle',
      abilityNameIt: 'Piovischio',
      effectKind: 'weather' as const,
      weather: 'rain' as const,
      weatherRounds: 5,
      summaryIt: 'Evoca Pioggia per 5 round.',
      createdAt: 1000,
    };
    const weatherArena = {
      ...createEmptyArenaState(),
      pendingEntryAbilities: [weatherPrompt],
      battlefield: createClearedBattlefield(),
    };
    const weatherRes = applyEntryAbilityPromptInArena({
      arena: weatherArena,
      weather: 'none',
      promptId: 'entry-drizzle',
    });
    expect(weatherRes.applied).toBe(true);
    expect(weatherRes.nextWeather).toBe('rain');
    expect(weatherRes.nextArena.battlefield?.weatherRoundsLeft).toBe(5);

    const terrainPrompt = {
      id: 'entry-grassy',
      combatantRefId: 'master-1:rillaboom',
      pokemonId: 'rillaboom',
      pokemonName: 'Rillaboom',
      side: 'attacker' as const,
      abilityId: 'grassy-surge',
      abilityNameIt: 'Erbogenesi',
      effectKind: 'terrain' as const,
      terrain: 'grassy' as const,
      terrainRounds: 5,
      summaryIt: 'Attiva Campo Erboso per 5 round.',
      createdAt: 1001,
    };
    const terrainArena = {
      ...createEmptyArenaState(),
      pendingEntryAbilities: [terrainPrompt],
      battlefield: createClearedBattlefield(),
    };
    const terrainRes = applyEntryAbilityPromptInArena({
      arena: terrainArena,
      weather: 'none',
      promptId: 'entry-grassy',
    });
    expect(terrainRes.applied).toBe(true);
    expect(terrainRes.nextArena.battlefield?.terrain).toBe('grassy');
    expect(terrainRes.nextArena.battlefield?.terrainRoundsLeft).toBe(5);
  });

  it('applyGroupRestInRoomDoc loads entry.trainerSheet and persists updated players.${pid}.trainerSheet HP, Willpower, and statuses', () => {
    const doc = makeTestRoomDoc();
    doc.players.plr_alice.trainerSheet = {
      vitality: 2,
      insight: 2,
      currentHp: 1,
      currentWill: 1,
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    };

    const res = applyGroupRestInRoomDoc(
      doc,
      ['plr_alice'],
      speciesMap,
      'videogame',
      { mode: 'pokecenter' },
      () => 'patch-rest-sheet',
      7000,
    );

    expect(res.affectedCount).toBe(1);
    const persistedSheet = res.firestoreFields['players.plr_alice.trainerSheet'] as
      | { currentHp?: number; currentWill?: number; statuses?: unknown[] }
      | undefined;
    expect(persistedSheet).toBeDefined();
    expect(persistedSheet?.currentHp).toBeGreaterThan(1);
    expect(persistedSheet?.currentWill).toBeGreaterThan(1);
    expect(persistedSheet?.statuses).toEqual([]);
    expect(res.updatedEntries.plr_alice.trainerSheet?.currentHp).toBe(
      persistedSheet?.currentHp,
    );
    expect(res.updatedEntries.plr_alice.trainerSheet?.currentWill).toBe(
      persistedSheet?.currentWill,
    );
  });

  it('completeBattleWithRewardsInRoomDoc triggers resolveBallFetchEndOfBattle, credits inventory, and logs the find', () => {
    const doc = makeTestRoomDoc();
    doc.players.plr_alice.inventory = { pozione: 1 };
    doc.players.plr_alice.team = [
      {
        ...doc.players.plr_alice.team[0],
        instanceId: 'yamper-live-bf',
        nickname: 'Yamper',
        abilityId: 'raccattapalle',
        rank: 'standard',
        currentHp: 4,
      },
    ];

    const res = completeBattleWithRewardsInRoomDoc(
      doc,
      {
        grantRewards: true,
        moneyDelta: 0,
        trainingPointsDelta: 0,
        targetPlayerIds: ['plr_alice'],
        cleanArena: true,
      },
      () => 'patch-bf-live',
      8000,
    );

    expect(res.affectedPlayerIds).toContain('plr_alice');
    expect(res.firestoreFields['players.plr_alice.inventory']).toEqual({
      pozione: 1,
      'great-ball': 1,
    });
    expect(
      res.nextArena.combatLog.some(
        (entry) =>
          entry.text.includes('Raccattapalle') &&
          entry.text.includes('Yamper') &&
          entry.text.includes('Mega Ball'),
      ),
    ).toBe(true);
  });
});

describe('NPC trainer write normalization in transactions', () => {
  it('saveRoomNpcTrainerTransaction aborts on blank id, normalizes incoming payload, preserves full-roster in-place edits, and caps new inserts', async () => {
    const baseRoom = buildFreshRoomDocument({
      roomCode: 'NPC-1234',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-npc',
      now: 1000,
    });
    const fullRoster: NpcTrainer[] = Array.from(
      { length: NPC_ROSTER_BOUNDS.roster },
      (_, idx) => ({
        id: `npc-${idx}`,
        name: `NPC ${idx}`,
        title: 'Allenatore',
        rank: 'rookie',
        team:
          idx === NPC_ROSTER_BOUNDS.roster - 1
            ? [
                {
                  ...makeDummyPokemon('mon-existing', 'Geodude'),
                  rank: 'starter',
                  attributes: {
                    strength: 2,
                    dexterity: 2,
                    vitality: 3,
                    special: 1,
                    insight: 2,
                  },
                  currentHp: 4,
                  currentWill: 3,
                },
              ]
            : [],
      }),
    );
    let storedRoom: RoomDocument = { ...baseRoom, npcRoster: fullRoster };

    const txUpdate = vi.fn((_ref: unknown, payload: Record<string, unknown>) => {
      if (Array.isArray(payload.npcRoster)) {
        storedRoom = {
          ...storedRoom,
          npcRoster: payload.npcRoster as NpcTrainer[],
        };
      }
    });
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        fn: (tx: {
          get: () => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: typeof txUpdate;
        }) => Promise<unknown>,
      ) =>
        fn({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(storedRoom),
          }),
          update: txUpdate,
        }),
    );

    // 1) Blank id aborts cleanly without tx.update
    const blankRes = await saveRoomNpcTrainerTransaction('NPC-1234', {
      id: '   ',
      name: 'Invalid',
      title: 'Allenatore',
      rank: 'standard',
      team: [],
    });
    expect(blankRes).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();

    // 2) Updating the last entry in a full roster normalizes in place without dropping it
    const lastId = `npc-${NPC_ROSTER_BOUNDS.roster - 1}`;
    const oversizedTeam = Array.from(
      { length: NPC_ROSTER_BOUNDS.team + 3 },
      (_, idx) => ({
        ...makeDummyPokemon(
          idx === 0 ? 'mon-existing' : `mon-extra-${idx}`,
          `Mon ${idx}`,
        ),
        rank: 'starter' as const,
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 3,
          special: 1,
          insight: 2,
        },
        currentHp: idx === 0 ? 999 : -5,
        currentWill: idx === 0 ? Number.NaN : 99,
      }),
    );
    const updateRes = await saveRoomNpcTrainerTransaction('NPC-1234', {
      id: `  ${lastId}  `,
      name: '  Brock Aggiornato  ',
      title: '   ',
      rank: 'not-a-rank' as NpcTrainer['rank'],
      avatarUrl: 'https://evil.example/avatar.png',
      team: oversizedTeam,
      ...({ extraField: 'should-be-stripped', badNum: Number.POSITIVE_INFINITY } as Record<string, unknown>),
    } as NpcTrainer);

    expect(updateRes).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const updatedRoster = storedRoom.npcRoster ?? [];
    expect(updatedRoster).toHaveLength(NPC_ROSTER_BOUNDS.roster);
    const updatedEntry = updatedRoster[NPC_ROSTER_BOUNDS.roster - 1];
    expect(updatedEntry.id).toBe(lastId);
    expect(updatedEntry.name).toBe('Brock Aggiornato');
    expect(updatedEntry.title).toBe('Allenatore');
    expect(updatedEntry.rank).toBe('standard');
    expect('avatarUrl' in updatedEntry).toBe(false);
    expect('extraField' in updatedEntry).toBe(false);
    expect('badNum' in updatedEntry).toBe(false);
    expect(updatedEntry.team).toHaveLength(NPC_ROSTER_BOUNDS.team);
    expect(updatedEntry.team[0].currentHp).toBe(15);
    expect(updatedEntry.team[0].currentWill).toBe(3);
    expect(updatedEntry.team[1].currentHp).toBe(0);
    expect(updatedEntry.team[1].currentWill).toBe(5);

    // 3) Inserting a brand-new NPC into a full roster caps length at NPC_ROSTER_BOUNDS.roster
    const insertRes = await saveRoomNpcTrainerTransaction('NPC-1234', {
      id: 'npc-brand-new',
      name: 'Nuovo PNG',
      title: 'Rivale',
      rank: 'ace',
      avatarUrl: `data:image/webp;base64,${'Z'.repeat(20_000)}`,
      team: [],
    });
    expect(insertRes).toBe(true);
    expect(storedRoom.npcRoster).toHaveLength(NPC_ROSTER_BOUNDS.roster);
    expect(storedRoom.npcRoster?.[0].id).toBe('npc-brand-new');
    expect('avatarUrl' in (storedRoom.npcRoster?.[0] ?? {})).toBe(false);
  });

  it('patchRoomMapTokenWithSheetTransaction normalizes npc_trainer mutations and rejects invalid NPCs', async () => {
    const baseRoom = buildFreshRoomDocument({
      roomCode: 'MAP-5678',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-map-npc',
      now: 1000,
    });
    const fullRoster: NpcTrainer[] = Array.from(
      { length: NPC_ROSTER_BOUNDS.roster },
      (_, idx) => ({
        id: `npc-${idx}`,
        name: `NPC ${idx}`,
        title: 'Allenatore',
        rank: 'rookie',
        team: [],
      }),
    );
    const mapState = createDefaultRoomMapState(1000);
    const activeMapId = mapState.maps[0].id;
    mapState.maps[0].tokens.push({
      id: 'tok-npc-1',
      kind: 'npc',
      name: 'NPC Token',
      affiliation: 'npc',
      linkedNpcId: `npc-${NPC_ROSTER_BOUNDS.roster - 1}`,
      x: 50,
      y: 50,
      size: 1,
      currentHp: 5,
      maxHp: 5,
      movementCells: 3,
      initiative: 2,
      statuses: [],
      color: '#f59e0b',
    });

    let storedRoom: RoomDocument = {
      ...baseRoom,
      npcRoster: fullRoster,
      mapState,
    };

    const txUpdate = vi.fn((_ref: unknown, payload: Record<string, unknown>) => {
      if (Array.isArray(payload.npcRoster)) {
        storedRoom = {
          ...storedRoom,
          npcRoster: payload.npcRoster as NpcTrainer[],
        };
      }
    });
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        fn: (tx: {
          get: () => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: typeof txUpdate;
          set: ReturnType<typeof vi.fn>;
        }) => Promise<unknown>,
      ) =>
        fn({
          get: async () => ({
            exists: () => true,
            data: () => structuredClone(storedRoom),
          }),
          update: txUpdate,
          set: vi.fn(),
        }),
    );

    const masterActor = { role: 'master' as const, playerId: 'master-1' };

    // 1) Invalid blank id aborts cleanly
    const invalidRes = await patchRoomMapTokenWithSheetTransaction(
      'MAP-5678',
      activeMapId,
      'tok-npc-1',
      { name: 'Updated Token' },
      {
        kind: 'npc_trainer',
        npc: {
          id: '   ',
          name: 'Blank',
          title: 'Allenatore',
          rank: 'standard',
          team: [],
        },
      },
      masterActor,
      { publicOnly: true },
    );
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.mapState).toBeNull();
    expect(invalidRes.reason).toBeTruthy();
    expect(txUpdate).not.toHaveBeenCalled();

    // 2) Valid npc_trainer mutation normalizes payload and updates existing entry in place
    const lastId = `npc-${NPC_ROSTER_BOUNDS.roster - 1}`;
    const validRes = await patchRoomMapTokenWithSheetTransaction(
      'MAP-5678',
      activeMapId,
      'tok-npc-1',
      { name: 'Misty Token' },
      {
        kind: 'npc_trainer',
        npc: {
          id: ` ${lastId} `,
          name: '  Misty  ',
          title: '  Capopalestra  ',
          rank: 'bogus' as NpcTrainer['rank'],
          avatarUrl: 'https://external.example/misty.png',
          team: [
            {
              ...makeDummyPokemon('starmie-1', 'Starmie'),
              rank: 'starter',
              attributes: {
                strength: 2,
                dexterity: 3,
                vitality: 3,
                special: 3,
                insight: 2,
              },
              currentHp: 500,
              currentWill: -4,
            },
          ],
          ...({ injected: true } as Record<string, unknown>),
        } as NpcTrainer,
      },
      masterActor,
      { publicOnly: true },
    );

    expect(validRes.ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const updatedRoster = storedRoom.npcRoster ?? [];
    expect(updatedRoster).toHaveLength(NPC_ROSTER_BOUNDS.roster);
    const updatedEntry = updatedRoster[NPC_ROSTER_BOUNDS.roster - 1];
    expect(updatedEntry.id).toBe(lastId);
    expect(updatedEntry.name).toBe('Misty');
    expect(updatedEntry.title).toBe('Capopalestra');
    expect(updatedEntry.rank).toBe('standard');
    expect('avatarUrl' in updatedEntry).toBe(false);
    expect('injected' in updatedEntry).toBe(false);
    expect(updatedEntry.team[0].currentHp).toBe(15);
    expect(updatedEntry.team[0].currentWill).toBe(0);

    // 3) New npc_trainer insert in full roster is capped at NPC_ROSTER_BOUNDS.roster
    const insertRes = await patchRoomMapTokenWithSheetTransaction(
      'MAP-5678',
      activeMapId,
      'tok-npc-1',
      { name: 'New NPC Token' },
      {
        kind: 'npc_trainer',
        npc: {
          id: 'npc-map-new',
          name: 'Giovanni',
          title: 'Boss',
          rank: 'master',
          team: [],
        },
      },
      masterActor,
      { publicOnly: true },
    );
    expect(insertRes.ok).toBe(true);
    expect(storedRoom.npcRoster).toHaveLength(NPC_ROSTER_BOUNDS.roster);
    expect(storedRoom.npcRoster?.[0].id).toBe('npc-map-new');
  });
});







