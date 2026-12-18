import { describe, expect, it } from 'vitest';
import pokedexData from '../../public/data/pokedex.json';
import {
  DEFAULT_SCENE_CLOCK,
  createDefaultTurnTracker,
  getAliveNpcTeamPokemon,
} from '../engine';
import {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  addCaughtOrObtainedPokemonToLists,
  applyCaughtPokemonInRoomDoc,
  applyCombatHitResolutionInRoomDoc,
  applyDepositPokemonInRoomDoc,
  applyDismissEntryAbilityPromptInRoomDoc,
  applyEndOfRoundTickInArena,
  applyEnqueueEntryAbilityPromptsInRoomDoc,
  applyEntryAbilityPromptInRoomDoc,
  applyEvolutionInRoomDoc,
  applyGroupRestInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyItemTransferInRoomDoc,
  applyMoneyTransferInRoomDoc,
  applyPokemonPatchInRoomDoc,
  applyRemovePcBoxPokemonInRoomDoc,
  applySwapTeamPcBoxInRoomDoc,
  applyUpdatePcBoxPokemonInRoomDoc,
  applyVitaminInRoomDoc,
  applyWithdrawPokemonInRoomDoc,
  buildRoomCombatants,
  cleanPokemonOnSwitchOut,
  completeBattleWithRewardsInRoomDoc,
  completeMasterActionRequest,
  createMasterActionRequest,
  createPendingReactionPrompt,
  deployNpcReplacementInRoomDoc,
  formatPendingReactionPromptLog,
  formatPendingReactionResolutionLog,
  formatTurnTrackerLog,
  isMasterRequestPendingFor,
  normalizeArenaState,
  normalizeMasterBattleOptions,
  normalizeMasterRequest,
  normalizePendingEntryAbilities,
  normalizePendingReaction,
  normalizePokemonInstance,
  normalizeRoomDocument,
  normalizeTurnTracker,
  resolvePendingReactionPrompt,
  createEmptyLiveBattle,
  generatePlayerId,
  generateRoomCode,
  isValidRoomCode,
  makeCombatantRef,
  normalizeRoomCode,
  parseCombatantRef,
  resolveRoomCombatant,
  stripUndefined,
  type RoomDocument,
} from './roomHelpers';
import {
  buildFreshRoomDocument,
  buildMasterBattleOptionsFirestoreFields,
  findExistingPlayerEntry,
} from './roomService';
import { selectPersistedState, useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ItemData,
  MoveData,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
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
    expect(code).toBe('PIKA-1000');
    expect(isValidRoomCode(code)).toBe(true);

    const highCode = generateRoomCode(() => 0.99999);
    expect(highCode).toMatch(/^[A-Z]{4}-\d{4}$/);
    expect(isValidRoomCode(highCode)).toBe(true);

    expect(normalizeRoomCode('  pika-4821! ')).toBe('PIKA-4821');
    expect(isValidRoomCode('PIKA-4821')).toBe(true);
    expect(isValidRoomCode('bad')).toBe(false);
    expect(isValidRoomCode('PIKA--4821')).toBe(false);

    const pid = generatePlayerId();
    expect(pid).toMatch(/^plr_[a-z0-9]+$/);
    expect(pid).not.toContain('.');
    expect(pid).not.toContain('/');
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
    const res = useGameStore.getState().addCapturedPokemon(seventh);
    expect(res.destination).toBe('box');
    expect(useGameStore.getState().box.some((p) => p.instanceId === 'caught-7')).toBe(true);

    // Deposit one from team, withdraw 7th from Box
    const firstId = useGameStore.getState().team[0].instanceId;
    useGameStore.getState().movePokemonToBox(firstId);
    expect(useGameStore.getState().team.length).toBe(5);
    const withdrawn = useGameStore.getState().movePokemonToTeam('caught-7');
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

    useGameStore.getState().applyLocalGroupReward({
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
    expect(campPatch.updatedEntries.plr_alice.megaCharges).toBe(10);
    expect(campPatch.updatedEntries.plr_alice.team[0].statuses).toEqual([]);
    expect(campPatch.updatedEntries.plr_alice.team[0].lethalDamage).toBe(1);
    expect(campPatch.updatedEntries.plr_bob.team[0].lethalDamage).toBe(2);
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
    const localRes = useGameStore
      .getState()
      .applyLocalPartyRest(speciesMap, { mode: 'pokecenter' });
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
    const storeRes1 = useGameStore
      .getState()
      .addCaughtOrObtainedPokemon(makeDummyPokemon('store-3', 'Pichu'));
    expect(storeRes1.destination).toBe('added_to_team');
    while (useGameStore.getState().team.length < 6) {
      useGameStore
        .getState()
        .addCaughtOrObtainedPokemon(
          makeDummyPokemon(
            `fill-${useGameStore.getState().team.length}`,
            'Fill',
          ),
        );
    }
    const storeRes7 = useGameStore
      .getState()
      .addCaughtOrObtainedPokemon(makeDummyPokemon('store-7', 'Vulpix'));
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
    const depOk = store.depositPokemonToPcBox(secondId);
    expect(depOk.ok).toBe(true);
    expect(useGameStore.getState().team).toHaveLength(1);
    expect(useGameStore.getState().box.map((p) => p.instanceId)).toEqual([
      secondId,
    ]);

    // Guard: cannot deposit the last active Pokémon (team.length === 1)
    const depBlocked = useGameStore.getState().depositPokemonToPcBox(firstId);
    expect(depBlocked.ok).toBe(false);
    expect(depBlocked.reason).toBeTruthy();
    expect(useGameStore.getState().team).toHaveLength(1);

    // Swap team[0] <-> box[0] atomically
    const swapRes = useGameStore
      .getState()
      .swapTeamAndPcBox(firstId, secondId);
    expect(swapRes.ok).toBe(true);
    expect(useGameStore.getState().team.map((p) => p.instanceId)).toEqual([
      secondId,
    ]);
    expect(useGameStore.getState().box.map((p) => p.instanceId)).toEqual([
      firstId,
    ]);

    // Update & remove in Box
    useGameStore
      .getState()
      .updatePokemonInBox(firstId, { nickname: 'Bulba Box' });
    expect(useGameStore.getState().box[0].nickname).toBe('Bulba Box');

    // Withdraw back to team
    const wdOk = useGameStore.getState().withdrawPokemonFromPcBox(firstId);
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
    useGameStore.getState().enqueueEntryAbilityPrompts([prompt, prompt]);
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
    // Transient flags cleared
    expect(afterMon.flinched).toBe(false);
    expect(afterMon.trappedRounds).toBe(0);
    expect(afterMon.choiceLockedMoveId).toBeNull();
    expect(afterMon.chargingMove).toBeNull();
    expect(afterMon.outOfRange).toBeNull();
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
    expect(resWp.nextArena.defenderModifiers.strength).toBe(2);
    expect(resWp.nextArena.defenderModifiers.special).toBe(2);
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
    expect(switched.isSeeded).toBe(false);
    expect(switched.isCursed).toBe(false);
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
      descriptionIt: '+1 Forza',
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
    const localVit = useGameStore.getState().applyVitaminOnPokemon({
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




