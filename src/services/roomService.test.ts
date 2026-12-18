import { describe, expect, it } from 'vitest';
import pokedexData from '../../public/data/pokedex.json';
import { DEFAULT_SCENE_CLOCK } from '../engine';
import {
  applyGroupRestInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyItemTransferInRoomDoc,
  applyMoneyTransferInRoomDoc,
  applyPokemonPatchInRoomDoc,
  buildRoomCombatants,
  completeMasterActionRequest,
  createMasterActionRequest,
  isMasterRequestPendingFor,
  normalizeMasterRequest,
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
import { buildFreshRoomDocument, findExistingPlayerEntry } from './roomService';
import { selectPersistedState, useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { PokemonInstance, PokemonSpecies } from '../types';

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
