/**
 * Firestore Security Rules Emulator Test Suite
 *
 * Run against the Firestore Emulator (requires JDK 25+ for firebase-tools@16+):
 *   npm ci
 *   npx --no-install firebase emulators:exec --project pokerole-live-rules-test --only firestore "node --test scripts/test-firestore-rules.mjs"
 */
import test, { after, before, beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const PROJECT_ID = 'pokerole-live-rules-test';
const ROOM_CODE = 'PIKA-9001';
const MASTER_UID = 'uid-master-host';
const PLAYER1_UID = 'uid-player-1';
const PLAYER2_UID = 'uid-player-2';

let testEnv;

function buildSeedRoom() {
  return {
    roomCode: ROOM_CODE,
    hostId: 'master-host',
    masterUid: MASTER_UID,
    defenseMode: 'videogame',
    weather: 'none',
    players: {
      'master-host': {
        playerId: 'master-host',
        authUid: MASTER_UID,
        trainerName: 'Prof. Oak',
        trainerRank: 'master',
        role: 'master',
        team: [],
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'init',
      },
    },
    wildRoster: [],
    npcRoster: [],
    arena: { battleStatus: 'idle', round: 1, combatLog: [] },
    liveBattle: null,
    mapState: { activeMapId: 'map-1', round: 1, maps: [], pings: [], updatedAt: 1000 },
    extendedCheck: null,
    activeContest: null,
    masterRequest: null,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function buildPlayerDoc(playerId, authUid, trainerName) {
  return {
    playerId,
    authUid,
    trainerName,
    trainerRank: 'rookie',
    role: 'player',
    team: [],
    money: 500,
    joinedAt: 1001,
    updatedAt: 1001,
    lastPatchId: `init-${playerId}`,
  };
}

function resolveFirestoreEmulatorConfig() {
  const raw = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (!raw) {
    return { host: '127.0.0.1', port: 8080 };
  }
  const normalized = raw.includes('://') ? raw : `http://${raw}`;
  const parsed = new URL(normalized);
  return {
    host: parsed.hostname.replace(/^\[|\]$/g, '') || '127.0.0.1',
    port: parsed.port ? Number(parsed.port) : 8080,
  };
}

before(async () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const { host, port } = resolveFirestoreEmulatorConfig();
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host, port, rules },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'rooms', ROOM_CODE), buildSeedRoom());
    await setDoc(
      doc(db, 'rooms', ROOM_CODE, 'players', 'master-host'),
      buildSeedRoom().players['master-host'],
    );
    await setDoc(
      doc(db, 'rooms', ROOM_CODE, 'players', 'player-1'),
      buildPlayerDoc('player-1', PLAYER1_UID, 'Ash'),
    );
    await setDoc(
      doc(db, 'rooms', ROOM_CODE, 'players', 'player-2'),
      buildPlayerDoc('player-2', PLAYER2_UID, 'Misty'),
    );
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

test('non-master cannot update ANY root room field (players[hostId], wildRoster, npcRoster, weather, mapState, arena, liveBattle, extendedCheck, activeContest, masterRequest)', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const roomRef = doc(p1Db, 'rooms', ROOM_CODE);

  const forbiddenUpdates = [
    { 'players.master-host.trainerName': 'HackedOak' },
    { 'players.player-2.money': 0 },
    { wildRoster: [{ instanceId: 'hacked-wild' }] },
    { npcRoster: [{ id: 'hacked-npc' }] },
    { weather: 'sunny' },
    { mapState: { activeMapId: 'hacked', round: 99, maps: [], pings: [] } },
    { arena: { battleStatus: 'active', round: 99, combatLog: [] } },
    { liveBattle: { active: true } },
    { extendedCheck: { id: 'forged-ec' } },
    { activeContest: { id: 'forged-contest' } },
    { masterRequest: { id: 'forged-req' } },
    { masterUid: PLAYER1_UID },
  ];

  for (const patch of forbiddenUpdates) {
    await assertFails(updateDoc(roomRef, patch));
  }
});

test('non-master cannot modify another player subcollection document or escalate own role/authUid', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  // Cross-player write blocked
  await assertFails(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-2'), {
      money: 0,
      trainerName: 'Tampered',
    }),
  );

  // Host player subcollection write blocked
  await assertFails(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'master-host'), {
      trainerName: 'TamperedHost',
    }),
  );

  // Role escalation on own player doc blocked
  await assertFails(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1'), {
      role: 'master',
    }),
  );

  // authUid hijack on own player doc blocked
  await assertFails(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1'), {
      authUid: PLAYER2_UID,
    }),
  );

  // Non-master delete of any player doc blocked
  await assertFails(
    deleteDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1')),
  );
  await assertFails(
    deleteDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-2')),
  );
});

test('non-master CAN update own player subcollection document and join as a new player', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  await assertSucceeds(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1'), {
      trainerName: 'Ash Ketchum',
      money: 600,
      updatedAt: 2000,
    }),
  );

  const p3Uid = 'uid-player-3';
  const p3Id = `plr_${p3Uid}`;
  const p3Db = testEnv.authenticatedContext(p3Uid).firestore();
  await assertSucceeds(
    setDoc(
      doc(p3Db, 'rooms', ROOM_CODE, 'players', p3Id),
      buildPlayerDoc(p3Id, p3Uid, 'Brock'),
    ),
  );
});

test('scoped intents allow valid non-master intent creation and block forged intents or non-master intent updates', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  // Valid own pending map intents succeed (map_ping, map_token_patch, map_token_upsert, map_token_remove)
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ok-1'), {
      intentId: 'intent-ok-1',
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 2000,
      payload: {
        ping: {
          id: 'ping-1',
          mapId: 'map-1',
          x: 20,
          y: 30,
          senderName: 'Ash',
          color: '#D99B26',
          createdAt: 2000,
        },
      },
    }),
  );

  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ok-map_token_patch'), {
      intentId: 'intent-ok-map_token_patch',
      kind: 'map_token_patch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 2001,
      payload: {
        mapId: 'map-1',
        tokenId: 'tok-p1',
        tokenPatch: { x: 40, y: 50, notes: 'In posizione' },
      },
    }),
  );

  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ok-map_token_upsert'), {
      intentId: 'intent-ok-map_token_upsert',
      kind: 'map_token_upsert',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 2001,
      payload: {
        mapId: 'map-1',
        token: {
          id: 'tok-p1',
          kind: 'trainer',
          name: 'Ash',
          affiliation: 'ally',
          ownerPlayerId: 'player-1',
          x: 40,
          y: 50,
          statuses: ['scottatura'],
          notes: 'Pronto alla lotta',
        },
      },
    }),
  );

  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ok-map_token_remove'), {
      intentId: 'intent-ok-map_token_remove',
      kind: 'map_token_remove',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 2001,
      payload: { mapId: 'map-1', tokenId: 'tok-p1' },
    }),
  );

  // Master-only map intent kinds are rejected for non-Master players
  for (const badKind of ['map_fog_clear', 'map_scene_upsert', 'map_advance_turn']) {
    await assertFails(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-bad-${badKind}`), {
        intentId: `intent-bad-${badKind}`,
        kind: badKind,
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 2002,
        payload: {},
      }),
    );
  }

  // Forged playerId (belongs to player-2) fails
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-bad-player'), {
      intentId: 'intent-bad-player',
      kind: 'map_ping',
      playerId: 'player-2',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 2000,
      payload: {},
    }),
  );

  // Forged status ('applied') fails
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-bad-status'), {
      intentId: 'intent-bad-status',
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'applied',
      createdAt: 2000,
      payload: {},
    }),
  );

  // Non-master cannot update or delete intents
  await assertFails(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ok-1'), {
      status: 'applied',
    }),
  );
  await assertFails(
    deleteDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ok-1')),
  );
});

test('Master CAN update root room fields, manage player subcollection docs, and update/delete intents', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const roomRef = doc(masterDb, 'rooms', ROOM_CODE);

  await assertSucceeds(
    updateDoc(roomRef, {
      weather: 'rain',
      wildRoster: [{ instanceId: 'wild-1' }],
      updatedAt: 3000,
    }),
  );

  await assertSucceeds(
    updateDoc(doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-1'), {
      money: 900,
      updatedAt: 3001,
    }),
  );

  // Player-1 submits intent, Master updates status to applied
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-master-proc'), {
      intentId: 'intent-master-proc',
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 3002,
      payload: {
        ping: {
          id: 'ping-master-proc',
          mapId: 'map-1',
          x: 50,
          y: 50,
          senderName: 'Ash',
          color: '#D99B26',
          createdAt: 3002,
        },
      },
    }),
  );

  await assertSucceeds(
    updateDoc(doc(masterDb, 'rooms', ROOM_CODE, 'intents', 'intent-master-proc'), {
      status: 'applied',
      processedAt: 3003,
    }),
  );

  // Deny-by-default on unrelated collections
  await assertFails(getDoc(doc(masterDb, 'secret', 'doc-1')));
});

test('enforces Master battle option locks on root arena and mediated arena intents', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const masterRoomRef = doc(masterDb, 'rooms', ROOM_CODE);
  const p1RoomRef = doc(p1Db, 'rooms', ROOM_CODE);

  const masterBattleOptionFlags = [
    'allowFreeTransformations',
    'dynamaxSpotActive',
    'hideMoveEffectiveness',
    'freePokeballs',
    'lockManualPokedexAdd',
  ];

  // Legacy room has none of the 5 optional arena flags initially; Master can set all 5
  await assertSucceeds(
    updateDoc(masterRoomRef, {
      'arena.allowFreeTransformations': true,
      'arena.dynamaxSpotActive': true,
      'arena.hideMoveEffectiveness': true,
      'arena.freePokeballs': true,
      'arena.lockManualPokedexAdd': true,
      updatedAt: 4000,
    }),
  );

  // Non-master direct root arena writes modifying or adding any of the 5 flags fail
  for (const flag of masterBattleOptionFlags) {
    await assertFails(
      updateDoc(p1RoomRef, {
        [`arena.${flag}`]: false,
      }),
    );
    await assertFails(
      updateDoc(p1RoomRef, {
        arena: {
          battleStatus: 'active',
          round: 1,
          combatLog: [],
          [flag]: false,
        },
      }),
    );
  }

  // Non-master arena_commit_combat_hit intent succeeds when all 5 flags are absent/untouched
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-ok'), {
      intentId: 'intent-hit-ok',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4001,
      payload: {
        patchId: 'patch-1',
        payload: {
          arenaPatch: {
            attackerActionNumber: 2,
            battlefield: { terrain: 'grassy' },
          },
        },
      },
    }),
  );

  // Non-master arena_commit_combat_hit intent fails if masterOverride is true
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-override'), {
      intentId: 'intent-hit-override',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4002,
      payload: {
        patchId: 'patch-2',
        payload: {
          masterOverride: true,
        },
      },
    }),
  );

  // Non-master arena intents modifying or adding any of the 5 Master battle option flags fail
  for (const flag of masterBattleOptionFlags) {
    await assertFails(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-hit-arena-${flag}`), {
        intentId: `intent-hit-arena-${flag}`,
        kind: 'arena_commit_combat_hit',
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 4003,
        payload: {
          patchId: 'patch-3',
          payload: {
            arenaPatch: { [flag]: false },
          },
        },
      }),
    );

    await assertFails(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-hit-bf-${flag}`), {
        intentId: `intent-hit-bf-${flag}`,
        kind: 'arena_commit_combat_hit',
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 4004,
        payload: {
          patchId: 'patch-4',
          payload: {
            arenaPatch: { battlefield: { [flag]: false } },
          },
        },
      }),
    );

    await assertFails(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-bf-patch-${flag}`), {
        intentId: `intent-bf-patch-${flag}`,
        kind: 'arena_update_battlefield',
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 4005,
        payload: {
          patch: { [flag]: false },
        },
      }),
    );

    for (const switchKind of ['arena_set_attacker', 'arena_set_defender']) {
      await assertFails(
        setDoc(
          doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-${switchKind}-bad-${flag}`),
          {
            intentId: `intent-${switchKind}-bad-${flag}`,
            kind: switchKind,
            playerId: 'player-1',
            authUid: PLAYER1_UID,
            status: 'pending',
            createdAt: 4005,
            payload: {
              refId: 'player-1:pika',
              battlefieldPatch: { [flag]: true },
            },
          },
        ),
      );
    }
  }

  // Valid optional battlefieldPatch on arena_set_attacker and arena_set_defender succeeds,
  // while non-map battlefieldPatch is rejected
  for (const switchKind of ['arena_set_attacker', 'arena_set_defender']) {
    await assertSucceeds(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-${switchKind}-bf-ok`),
        {
          intentId: `intent-${switchKind}-bf-ok`,
          kind: switchKind,
          playerId: 'player-1',
          authUid: PLAYER1_UID,
          status: 'pending',
          createdAt: 4005,
          payload: {
            refId: 'player-1:pika',
            battlefieldPatch: {
              allySideIds: ['player-1:pika', 'player-1:bulba'],
            },
          },
        },
      ),
    );
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-${switchKind}-bf-nonmap`),
        {
          intentId: `intent-${switchKind}-bf-nonmap`,
          kind: switchKind,
          playerId: 'player-1',
          authUid: PLAYER1_UID,
          status: 'pending',
          createdAt: 4005,
          payload: {
            refId: 'player-1:pika',
            battlefieldPatch: ['invalid'],
          },
        },
      ),
    );
  }

  // Non-master cannot clear pending reactions via forged intents
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-clear-reaction'), {
      intentId: 'intent-clear-reaction',
      kind: 'arena_set_pending_reaction',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4006,
      payload: { prompt: null },
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-clear-reactions'), {
      intentId: 'intent-clear-reactions',
      kind: 'arena_set_pending_reactions',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4007,
      payload: { prompts: [] },
    }),
  );

  // Valid non-master pending reaction enqueue intent succeeds
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-reaction-ok'), {
      intentId: 'intent-reaction-ok',
      kind: 'arena_set_pending_reaction',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4008,
      payload: {
        prompt: {
          id: 'react-1',
          attackerRefId: 'player-1:pika',
          defenderRefId: 'wild:zubat',
        },
      },
    }),
  );

  // Non-master arena_resolve_pending_reaction_by_id requires resolution map
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-resolve-react-bad'), {
      intentId: 'intent-resolve-react-bad',
      kind: 'arena_resolve_pending_reaction_by_id',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 40081,
      payload: { resolution: 'not-a-map' },
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-resolve-react-ok'), {
      intentId: 'intent-resolve-react-ok',
      kind: 'arena_resolve_pending_reaction_by_id',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 40082,
      payload: { resolution: { promptId: 'react-1', status: 'resolved', choice: 'dodge' } },
    }),
  );

  // Non-master arena_append_log requires bounded text (1..600) and player-allowed kind
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-log-oversized'), {
      intentId: 'intent-log-oversized',
      kind: 'arena_append_log',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 40083,
      payload: { kind: 'info', text: 'A'.repeat(601) },
    }),
  );
  for (const forbiddenLogKind of ['round', 'ko']) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-log-privileged-${forbiddenLogKind}`),
        {
          intentId: `intent-log-privileged-${forbiddenLogKind}`,
          kind: 'arena_append_log',
          playerId: 'player-1',
          authUid: PLAYER1_UID,
          status: 'pending',
          createdAt: 40084,
          payload: { kind: forbiddenLogKind, text: `Forged ${forbiddenLogKind} log` },
        },
      ),
    );
  }
  for (const allowedLogKind of [
    'info',
    'check',
    'reaction',
    'attack',
    'damage',
    'status',
    'capture',
  ]) {
    await assertSucceeds(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-log-ok-${allowedLogKind}`), {
        intentId: `intent-log-ok-${allowedLogKind}`,
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 40085,
        payload: { kind: allowedLogKind, text: `Ash log (${allowedLogKind})` },
      }),
    );
  }
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-log-combat-max-ascii'), {
      intentId: 'intent-log-combat-max-ascii',
      kind: 'arena_append_log',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 400851,
      payload: { kind: 'capture', text: 'A'.repeat(600) },
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-log-combat-max-utf8'), {
      intentId: 'intent-log-combat-max-utf8',
      kind: 'arena_append_log',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 400852,
      payload: { kind: 'attack', text: 'é'.repeat(300) }, // 600 UTF-8 bytes <= 600
    }),
  );

  // Non-master arena_adjust_combatant_actions requires refId string and options map
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-actions-bad-options'), {
      intentId: 'intent-actions-bad-options',
      kind: 'arena_adjust_combatant_actions',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 40086,
      payload: { refId: 'player-1:pika', options: ['bad'] },
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-actions-ok'), {
      intentId: 'intent-actions-ok',
      kind: 'arena_adjust_combatant_actions',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 40087,
      payload: { refId: 'player-1:pika', options: { count: 1 } },
    }),
  );

  // Non-master arena_commit_combat_hit rejects disallowed top-level arenaPatch keys and forged liveBattlePatch.captureResult
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-bad-arena-key'), {
      intentId: 'intent-hit-bad-arena-key',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4009,
      payload: {
        patchId: 'patch-bad-arena',
        payload: {
          arenaPatch: {
            battleStatus: 'active',
            attackerId: 'player-2:forged',
          },
        },
      },
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-capture-forge'), {
      intentId: 'intent-hit-capture-forge',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4010,
      payload: {
        patchId: 'patch-capture-forge',
        payload: {
          liveBattlePatch: {
            damageApplied: true,
            captureResult: { captured: true },
          },
        },
      },
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-livebattle-ok'), {
      intentId: 'intent-hit-livebattle-ok',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4011,
      payload: {
        patchId: 'patch-lb-ok',
        payload: {
          liveBattlePatch: {
            damageApplied: true,
            effectsApplied: true,
            hitResolved: true,
            lastActorName: 'Ash',
          },
        },
      },
    }),
  );

  // Non-master arena_commit_multi_target_hit rejects forged liveBattlePatch.captureResult
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-multi-capture-forge'), {
      intentId: 'intent-multi-capture-forge',
      kind: 'arena_commit_multi_target_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4012,
      payload: {
        patchId: 'patch-multi-capture',
        payload: {
          liveBattlePatch: {
            hitResolved: true,
            captureResult: { captured: true },
          },
        },
      },
    }),
  );

  // Non-master arena_deploy_multi_ko_replacements requires payload.payload map with non-empty replacements list
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ko-missing-payload'), {
      intentId: 'intent-ko-missing-payload',
      kind: 'arena_deploy_multi_ko_replacements',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4013,
      payload: {},
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ko-empty-list'), {
      intentId: 'intent-ko-empty-list',
      kind: 'arena_deploy_multi_ko_replacements',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4014,
      payload: {
        patchId: 'patch-ko-empty',
        payload: {
          replacements: [],
        },
      },
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ko-ok'), {
      intentId: 'intent-ko-ok',
      kind: 'arena_deploy_multi_ko_replacements',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 4015,
      payload: {
        patchId: 'patch-ko-ok',
        payload: {
          replacements: [
            {
              side: 'ally',
              replacedRefId: 'player-1:pika',
              replacementRefId: 'player-1:raichu',
              replacementDisplayName: 'Raichu',
              replacementBaseInitiative: 5,
            },
          ],
        },
      },
    }),
  );
});

test('masterPrivate subcollection allows Master read/write and denies all non-Master and unauthenticated access', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const p2Db = testEnv.authenticatedContext(PLAYER2_UID).firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  const masterSecretsRef = doc(masterDb, 'rooms', ROOM_CODE, 'masterPrivate', 'mapSecrets');
  const p1SecretsRef = doc(p1Db, 'rooms', ROOM_CODE, 'masterPrivate', 'mapSecrets');
  const p2SecretsRef = doc(p2Db, 'rooms', ROOM_CODE, 'masterPrivate', 'mapSecrets');
  const anonSecretsRef = doc(anonDb, 'rooms', ROOM_CODE, 'masterPrivate', 'mapSecrets');

  // Master can create, read, and update masterPrivate/mapSecrets
  await assertSucceeds(
    setDoc(masterSecretsRef, {
      version: 1,
      scenes: {
        'map-1': {
          hotspotGmNotes: { 'hs-1': 'Secret ambush trigger' },
          hiddenTokens: {
            'tok-secret': { id: 'tok-secret', name: 'Hidden Boss', hiddenFromPlayers: true },
          },
        },
      },
      updatedAt: 5000,
    }),
  );

  await assertSucceeds(getDoc(masterSecretsRef));

  await assertSucceeds(
    updateDoc(masterSecretsRef, {
      updatedAt: 5001,
    }),
  );

  // Non-master signed-in players cannot read, write, update, or delete masterPrivate docs
  await assertFails(getDoc(p1SecretsRef));
  await assertFails(getDoc(p2SecretsRef));
  await assertFails(
    setDoc(p1SecretsRef, { version: 1, scenes: {}, updatedAt: 5002 }),
  );
  await assertFails(updateDoc(p1SecretsRef, { updatedAt: 5003 }));
  await assertFails(deleteDoc(p1SecretsRef));

  // Unauthenticated clients cannot read or write masterPrivate docs
  await assertFails(getDoc(anonSecretsRef));
  await assertFails(
    setDoc(anonSecretsRef, { version: 1, scenes: {}, updatedAt: 5004 }),
  );

  // Master can delete masterPrivate docs
  await assertSucceeds(deleteDoc(masterSecretsRef));
});

test('enforces live_battle_patch allowlist and claim_captured_wild payload validation on intents', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  // Valid allowlisted live_battle_patch succeeds
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-lb-ok'), {
      intentId: 'intent-lb-ok',
      kind: 'live_battle_patch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6000,
      payload: {
        patch: {
          selectedMoveId: 'thunderbolt',
          ballId: 'ultra-ball',
          holdBackHalf: true,
          shieldActive: false,
          extraDice: 1,
          manualTargetIds: ['wild:wild-1'],
          useZMoveNext: false,
          lastActorName: 'Ash',
        },
      },
    }),
  );

  // Missing or non-map payload.patch fails
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-lb-missing-patch'), {
      intentId: 'intent-lb-missing-patch',
      kind: 'live_battle_patch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6001,
      payload: {},
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-lb-bad-type'), {
      intentId: 'intent-lb-bad-type',
      kind: 'live_battle_patch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6002,
      payload: { patch: 'not-a-map' },
    }),
  );

  // Disallowed live_battle_patch keys fail
  const forbiddenLiveBattlePatches = [
    { captureResult: { caught: true } },
    { hitResolved: false, accuracyResult: null },
    { damageApplied: true },
    { effectsApplied: true },
    { updatedAt: 9999 },
    { forgedUnknownKey: true },
  ];
  for (let i = 0; i < forbiddenLiveBattlePatches.length; i += 1) {
    await assertFails(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-lb-bad-${i}`), {
        intentId: `intent-lb-bad-${i}`,
        kind: 'live_battle_patch',
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 6010 + i,
        payload: { patch: forbiddenLiveBattlePatches[i] },
      }),
    );
  }

  // Valid claim_captured_wild payload succeeds
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-claim-ok'), {
      intentId: 'intent-claim-ok',
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6020,
      payload: {
        fallbackWildInstanceId: 'wild-1',
        fallbackWildRefId: 'wild:wild-1',
      },
    }),
  );

  // Valid claim_captured_wild payload with omitted or null fallback fields succeeds (backwards compat)
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-claim-empty-ok'), {
      intentId: 'intent-claim-empty-ok',
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6020,
      payload: {},
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-claim-null-ok'), {
      intentId: 'intent-claim-null-ok',
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6020,
      payload: {
        fallbackWildInstanceId: null,
        fallbackWildRefId: null,
      },
    }),
  );

  // Forged claim_captured_wild payload with extra keys fails
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-claim-bad'), {
      intentId: 'intent-claim-bad',
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6021,
      payload: {
        fallbackWildInstanceId: 'wild-1',
        caughtPokemon: { speciesId: 'mewtwo' },
      },
    }),
  );

  // Valid attempt_wild_capture payloads succeed (with and without bounded options)
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-cap-ok-1'), {
      intentId: 'intent-cap-ok-1',
      kind: 'attempt_wild_capture',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6030,
      payload: {
        ballId: 'ultra-ball',
        defenderRefId: 'wild:wild-1',
      },
    }),
  );
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-cap-ok-2'), {
      intentId: 'intent-cap-ok-2',
      kind: 'attempt_wild_capture',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 6031,
      payload: {
        ballId: 'dusk-ball',
        defenderRefId: 'wild:wild-1',
        options: {
          inCave: true,
          isNight: false,
          inWater: false,
        },
      },
    }),
  );

  // Invalid attempt_wild_capture payloads fail
  const invalidCapturePayloads = [
    { defenderRefId: 'wild:wild-1' },
    { ballId: 'forged-ball', defenderRefId: 'wild:wild-1' },
    { ballId: 'poke-ball', defenderRefId: '' },
    { ballId: 'poke-ball', defenderRefId: 'wild:wild-1', captureResult: { caught: true } },
    { ballId: 'poke-ball', defenderRefId: 'wild:wild-1', options: 'bad' },
    { ballId: 'poke-ball', defenderRefId: 'wild:wild-1', options: { freePokeballs: true } },
    { ballId: 'poke-ball', defenderRefId: 'wild:wild-1', options: { inCave: 'yes' } },
  ];
  for (let i = 0; i < invalidCapturePayloads.length; i += 1) {
    await assertFails(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-cap-bad-${i}`), {
        intentId: `intent-cap-bad-${i}`,
        kind: 'attempt_wild_capture',
        playerId: 'player-1',
        authUid: PLAYER1_UID,
        status: 'pending',
        createdAt: 6040 + i,
        payload: invalidCapturePayloads[i],
      }),
    );
  }
});

test('enforces defense-in-depth payload validation for arena_apply_move_stat_change, arena_baton_pass_switch, arena_patch_pokemon, and arena_record_ball_fetch', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  // 1. arena_apply_move_stat_change: valid succeeds, invalid key / side / non-numeric delta fails
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-stat-ok'), {
      intentId: 'intent-stat-ok',
      kind: 'arena_apply_move_stat_change',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7000,
      payload: { side: 'defender', key: 'defense', delta: -2 },
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-stat-bad-key'), {
      intentId: 'intent-stat-bad-key',
      kind: 'arena_apply_move_stat_change',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7001,
      payload: { side: 'attacker', key: 'canaryStatKey', delta: -3 },
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-stat-bad-delta'), {
      intentId: 'intent-stat-bad-delta',
      kind: 'arena_apply_move_stat_change',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7002,
      payload: { side: 'attacker', key: 'strength', delta: 'not-a-number' },
    }),
  );

  // 2. arena_baton_pass_switch: valid succeeds, missing fields or bad side fails
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-bp-ok'), {
      intentId: 'intent-bp-ok',
      kind: 'arena_baton_pass_switch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7010,
      payload: {
        patchId: 'bp-1',
        payload: {
          side: 'attacker',
          outgoingPokemonId: 'p1-mon-a',
          incomingPokemonId: 'p1-mon-b',
          incomingRefId: 'player-1:p1-mon-b',
        },
      },
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-bp-bad'), {
      intentId: 'intent-bp-bad',
      kind: 'arena_baton_pass_switch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7011,
      payload: {
        payload: {
          side: 'invalid-side',
          outgoingPokemonId: 'p1-mon-a',
          incomingPokemonId: 'p1-mon-b',
          incomingRefId: 'player-1:p1-mon-b',
        },
      },
    }),
  );

  // 3. arena_patch_pokemon: valid succeeds, empty refId, non-map patch, or mismatched instanceId fails
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-patch-ok'), {
      intentId: 'intent-patch-ok',
      kind: 'arena_patch_pokemon',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7020,
      payload: {
        refId: 'player-1:p1-mon-a',
        patch: { currentHp: 8 },
        patchId: 'patch-ok',
      },
    }),
  );
  // Cached client compatibility: unchanged instanceId matching trailing refId segment succeeds
  for (const [suffix, refId, instanceId] of [
    ['player-match', 'player-1:p1-mon-a', 'p1-mon-a'],
    ['wild-match', 'wild:zubat-1', 'zubat-1'],
    ['npc-match', 'npc:npc-1:inst-1', 'inst-1'],
    ['bare-match', 'p1-mon-a', 'p1-mon-a'],
  ]) {
    await assertSucceeds(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-patch-id-${suffix}`),
        {
          intentId: `intent-patch-id-${suffix}`,
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: PLAYER1_UID,
          status: 'pending',
          createdAt: 7020,
          payload: {
            refId,
            patch: { instanceId, currentHp: 8 },
            patchId: `patch-${suffix}`,
          },
        },
      ),
    );
  }
  // Tampered or invalid instanceId fails
  for (const [suffix, refId, badInstanceId] of [
    ['cross-player', 'player-1:p1-mon-a', 'p2-mon-a'],
    ['wild-spoof', 'player-1:p1-mon-a', 'wild-1'],
    ['npc-spoof', 'npc:npc-1:inst-1', 'inst-2'],
    ['bare-mismatch', 'p1-mon-a', 'p2-mon-a'],
    ['empty-id', 'player-1:p1-mon-a', ''],
    ['null-id', 'player-1:p1-mon-a', null],
    ['number-id', 'player-1:p1-mon-a', 12345],
    ['trailing-colon', 'player-1:', ''],
  ]) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-patch-bad-id-${suffix}`),
        {
          intentId: `intent-patch-bad-id-${suffix}`,
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: PLAYER1_UID,
          status: 'pending',
          createdAt: 7021,
          payload: {
            refId,
            patch: { instanceId: badInstanceId, currentHp: 0 },
          },
        },
      ),
    );
  }
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-patch-bad'), {
      intentId: 'intent-patch-bad',
      kind: 'arena_patch_pokemon',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7021,
      payload: {
        refId: '',
        patch: { currentHp: 0 },
      },
    }),
  );

  // 4. arena_record_ball_fetch: valid succeeds, missing/empty refId fails
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ball-fetch-ok'), {
      intentId: 'intent-ball-fetch-ok',
      kind: 'arena_record_ball_fetch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7030,
      payload: { refId: 'player-1:p1-mon-a' },
    }),
  );
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-ball-fetch-bad'), {
      intentId: 'intent-ball-fetch-bad',
      kind: 'arena_record_ball_fetch',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 7031,
      payload: { refId: '' },
    }),
  );
});

test('unbound non-Master player seats require Master-mediated binding via reclaim_player_seat intent and block direct client updateDoc claims', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const newDeviceUid = 'uid-player-new-device';
  const newDeviceDb = testEnv.authenticatedContext(newDeviceUid).firestore();
  const p2Db = testEnv.authenticatedContext(PLAYER2_UID).firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  const p1RefAsMaster = doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-1');
  const p1RefAsNewDevice = doc(newDeviceDb, 'rooms', ROOM_CODE, 'players', 'player-1');
  const p1RefAsP2 = doc(p2Db, 'rooms', ROOM_CODE, 'players', 'player-1');
  const p1RefAsAnon = doc(anonDb, 'rooms', ROOM_CODE, 'players', 'player-1');

  // 1. Bound seat protection: another signed-in player cannot hijack player-1 while authUid is bound
  await assertFails(
    updateDoc(p1RefAsNewDevice, {
      authUid: newDeviceUid,
      updatedAt: 8000,
      lastPatchId: 'hijack-bound',
    }),
  );

  // Cannot submit reclaim_player_seat intent while player-1 is still bound
  await assertFails(
    setDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-bound'), {
      id: 'intent-reclaim-bound',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: newDeviceUid,
      status: 'pending',
      createdAt: 8000,
      payload: { trainerName: 'Ash' },
    }),
  );

  // 2. Master releases player-1's seat by setting authUid to null
  await assertSucceeds(
    updateDoc(p1RefAsMaster, {
      authUid: null,
      updatedAt: 8001,
      lastPatchId: 'release-p1',
    }),
  );

  // 3. Unauthenticated client cannot claim an unbound seat
  await assertFails(
    updateDoc(p1RefAsAnon, {
      authUid: newDeviceUid,
      updatedAt: 8002,
      lastPatchId: 'anon-claim',
    }),
  );

  // 4. Signed-in non-Master player CANNOT directly claim an unbound seat (authUid == null) via updateDoc
  await assertFails(
    updateDoc(p1RefAsNewDevice, {
      authUid: newDeviceUid,
      updatedAt: 8003,
      lastPatchId: 'direct-reclaim-blocked',
    }),
  );
  await assertFails(
    updateDoc(p1RefAsNewDevice, {
      authUid: PLAYER2_UID,
      updatedAt: 8004,
      lastPatchId: 'forged-uid-claim',
    }),
  );
  await assertFails(
    updateDoc(p1RefAsNewDevice, {
      authUid: null,
      updatedAt: 8005,
      lastPatchId: 'null-uid-claim',
    }),
  );

  // 5. Signed-in non-Master player cannot modify gameplay or identity fields on an unbound seat
  const forbiddenTamperPayloads = [
    { authUid: newDeviceUid, money: 99999, updatedAt: 8006, lastPatchId: 'tamper-money' },
    { authUid: newDeviceUid, trainerName: 'Hacked', updatedAt: 8007, lastPatchId: 'tamper-name' },
    { authUid: newDeviceUid, team: [{ speciesId: 'mewtwo' }], updatedAt: 8008, lastPatchId: 'tamper-team' },
    { authUid: newDeviceUid, pcBox: [], updatedAt: 8009, lastPatchId: 'tamper-box' },
    { authUid: newDeviceUid, role: 'master', updatedAt: 8010, lastPatchId: 'tamper-role' },
    { authUid: newDeviceUid, playerId: 'player-2', updatedAt: 8011, lastPatchId: 'tamper-id' },
  ];
  for (const payload of forbiddenTamperPayloads) {
    await assertFails(updateDoc(p1RefAsNewDevice, payload));
  }

  // 6. Signed-in non-Master player CAN submit a bounded reclaim_player_seat intent for the unbound seat
  await assertSucceeds(
    setDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-ok'), {
      id: 'intent-reclaim-ok',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: newDeviceUid,
      status: 'pending',
      createdAt: 8012,
      payload: { trainerName: 'Ash' },
    }),
  );

  // Invalid reclaim_player_seat payloads (missing trainerName, empty trainerName, extra fields) fail
  await assertFails(
    setDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-empty'), {
      id: 'intent-reclaim-empty',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: newDeviceUid,
      status: 'pending',
      createdAt: 8013,
      payload: { trainerName: '' },
    }),
  );
  await assertFails(
    setDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-extra'), {
      id: 'intent-reclaim-extra',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: newDeviceUid,
      status: 'pending',
      createdAt: 8014,
      payload: { trainerName: 'Ash', money: 99999 },
    }),
  );

  // A user who already owns a plr_<uid> seat cannot submit a reclaim_player_seat intent
  const alreadyBoundUid = 'uid-already-bound-seat';
  const alreadyBoundDb = testEnv.authenticatedContext(alreadyBoundUid).firestore();
  await assertSucceeds(
    setDoc(
      doc(alreadyBoundDb, 'rooms', ROOM_CODE, 'players', `plr_${alreadyBoundUid}`),
      buildPlayerDoc(`plr_${alreadyBoundUid}`, alreadyBoundUid, 'AlreadySeated'),
    ),
  );
  await assertFails(
    setDoc(doc(alreadyBoundDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-dup'), {
      id: 'intent-reclaim-dup',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: alreadyBoundUid,
      status: 'pending',
      createdAt: 8015,
      payload: { trainerName: 'Ash' },
    }),
  );

  // 7. Master approves and binds player-1's authUid to newDeviceUid
  await assertSucceeds(
    updateDoc(p1RefAsMaster, {
      authUid: newDeviceUid,
      updatedAt: 8016,
      lastPatchId: 'master-bind-ok',
    }),
  );

  // 8. Once Master-bound, newDeviceUid can update their own seat, while another player cannot overwrite it
  await assertSucceeds(
    updateDoc(p1RefAsNewDevice, {
      money: 550,
      updatedAt: 8017,
      lastPatchId: 'post-bind-owner-ok',
    }),
  );
  await assertFails(
    updateDoc(p1RefAsP2, {
      authUid: PLAYER2_UID,
      updatedAt: 8018,
      lastPatchId: 'post-reclaim-hijack',
    }),
  );

  // 9. Unbound seat where authUid key is completely absent (legacy doc) ALSO blocks direct updateDoc claims
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'rooms', ROOM_CODE, 'players', 'player-legacy-no-uid'), {
      playerId: 'player-legacy-no-uid',
      trainerName: 'LegacyTrainer',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      money: 300,
      joinedAt: 1002,
      updatedAt: 1002,
      lastPatchId: 'legacy-init',
    });
    // Also seed an unbound host and a rogue master-role doc to verify Master seats can never be claimed
    await updateDoc(doc(db, 'rooms', ROOM_CODE, 'players', 'master-host'), {
      authUid: null,
    });
    await setDoc(doc(db, 'rooms', ROOM_CODE, 'players', 'rogue-master'), {
      playerId: 'rogue-master',
      authUid: null,
      trainerName: 'FakeMaster',
      trainerRank: 'master',
      role: 'master',
      team: [],
      money: 0,
      joinedAt: 1003,
      updatedAt: 1003,
      lastPatchId: 'rogue-init',
    });
  });

  await assertFails(
    updateDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'players', 'player-legacy-no-uid'), {
      authUid: newDeviceUid,
      updatedAt: 8019,
      lastPatchId: 'legacy-reclaim-blocked',
    }),
  );

  // 10. Non-Master can NEVER claim or request reclaim for the host seat or any seat with role == 'master', even if authUid is null
  await assertFails(
    updateDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'players', 'master-host'), {
      authUid: newDeviceUid,
      updatedAt: 8020,
      lastPatchId: 'claim-host-fail',
    }),
  );
  await assertFails(
    updateDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'players', 'rogue-master'), {
      authUid: newDeviceUid,
      updatedAt: 8021,
      lastPatchId: 'claim-master-role-fail',
    }),
  );
  await assertFails(
    setDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-host-fail'), {
      id: 'intent-reclaim-host-fail',
      kind: 'reclaim_player_seat',
      playerId: 'master-host',
      authUid: newDeviceUid,
      status: 'pending',
      createdAt: 8022,
      payload: { trainerName: 'Prof. Oak' },
    }),
  );
  await assertFails(
    setDoc(doc(newDeviceDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-rogue-fail'), {
      id: 'intent-reclaim-rogue-fail',
      kind: 'reclaim_player_seat',
      playerId: 'rogue-master',
      authUid: newDeviceUid,
      status: 'pending',
      createdAt: 8023,
      payload: { trainerName: 'FakeMaster' },
    }),
  );
});

test('same-UID reclaim of a released plr_<uid> seat succeeds via Master-mediated intent while blocking direct updates and active-owner duplicate claims', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const sameUid = 'uid-same-reclaim-player';
  const samePlayerId = `plr_${sameUid}`;
  const sameDb = testEnv.authenticatedContext(sameUid).firestore();
  const otherUid = 'uid-other-device-claimed';
  const otherDb = testEnv.authenticatedContext(otherUid).firestore();

  const sameSeatAsMaster = doc(masterDb, 'rooms', ROOM_CODE, 'players', samePlayerId);
  const sameSeatAsPlayer = doc(sameDb, 'rooms', ROOM_CODE, 'players', samePlayerId);
  const p1RefAsMaster = doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-1');

  // 1. Original player creates their deterministic plr_<uid> seat
  await assertSucceeds(
    setDoc(sameSeatAsPlayer, buildPlayerDoc(samePlayerId, sameUid, 'Red')),
  );

  // Release player-1 so there is an unbound seat available in the room
  await assertSucceeds(
    updateDoc(p1RefAsMaster, {
      authUid: null,
      updatedAt: 8100,
      lastPatchId: 'release-p1-for-active-owner-check',
    }),
  );

  // 2. While plr_<uid> is still actively bound (authUid == sameUid), sameUid CANNOT submit reclaim_player_seat
  await assertFails(
    setDoc(doc(sameDb, 'rooms', ROOM_CODE, 'intents', 'intent-active-owner-blocked'), {
      id: 'intent-active-owner-blocked',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: sameUid,
      status: 'pending',
      createdAt: 8101,
      payload: { trainerName: 'Ash' },
    }),
  );

  // 3. Master releases plr_<uid> by setting authUid to null
  await assertSucceeds(
    updateDoc(sameSeatAsMaster, {
      authUid: null,
      updatedAt: 8102,
      lastPatchId: 'release-same-uid-seat',
    }),
  );

  // 4. Direct updateDoc on the released plr_<uid> seat from the same UID STILL fails
  await assertFails(
    updateDoc(sameSeatAsPlayer, {
      authUid: sameUid,
      updatedAt: 8103,
      lastPatchId: 'same-uid-direct-rebind-blocked',
    }),
  );
  await assertFails(
    updateDoc(sameSeatAsPlayer, {
      money: 999,
      updatedAt: 8104,
      lastPatchId: 'same-uid-direct-update-blocked',
    }),
  );

  // 5. Same UID CAN submit a reclaim_player_seat intent for their released plr_<uid> seat
  await assertSucceeds(
    setDoc(doc(sameDb, 'rooms', ROOM_CODE, 'intents', 'intent-same-uid-reclaim-ok'), {
      id: 'intent-same-uid-reclaim-ok',
      kind: 'reclaim_player_seat',
      playerId: samePlayerId,
      authUid: sameUid,
      status: 'pending',
      createdAt: 8105,
      payload: { trainerName: 'Red' },
    }),
  );

  // 6. Master approves and rebinds plr_<uid> back to sameUid
  await assertSucceeds(
    updateDoc(sameSeatAsMaster, {
      authUid: sameUid,
      updatedAt: 8106,
      lastPatchId: 'master-rebind-same-uid-ok',
    }),
  );

  // 7. Subsequent normal owner updates from sameUid succeed
  await assertSucceeds(
    updateDoc(sameSeatAsPlayer, {
      money: 650,
      updatedAt: 8107,
      lastPatchId: 'post-rebind-same-uid-update-ok',
    }),
  );

  // 8. If Master releases plr_<uid> again and another UID claims it, sameUid can reclaim a different unbound seat
  await assertSucceeds(
    updateDoc(sameSeatAsMaster, {
      authUid: null,
      updatedAt: 8108,
      lastPatchId: 'release-same-uid-seat-again',
    }),
  );
  await assertSucceeds(
    setDoc(doc(otherDb, 'rooms', ROOM_CODE, 'intents', 'intent-other-claims-plr-uid'), {
      id: 'intent-other-claims-plr-uid',
      kind: 'reclaim_player_seat',
      playerId: samePlayerId,
      authUid: otherUid,
      status: 'pending',
      createdAt: 8109,
      payload: { trainerName: 'Red' },
    }),
  );
  await assertSucceeds(
    updateDoc(sameSeatAsMaster, {
      authUid: otherUid,
      updatedAt: 8110,
      lastPatchId: 'master-bind-other-uid-ok',
    }),
  );

  // sameUid cannot reclaim plr_<uid> now that it is bound to otherUid
  await assertFails(
    setDoc(doc(sameDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-now-bound-fail'), {
      id: 'intent-reclaim-now-bound-fail',
      kind: 'reclaim_player_seat',
      playerId: samePlayerId,
      authUid: sameUid,
      status: 'pending',
      createdAt: 8111,
      payload: { trainerName: 'Red' },
    }),
  );

  // sameUid CAN submit reclaim_player_seat for a different unbound seat (player-1) because sameUid no longer owns plr_<uid>
  await assertSucceeds(
    setDoc(doc(sameDb, 'rooms', ROOM_CODE, 'intents', 'intent-same-uid-reclaim-other-seat-ok'), {
      id: 'intent-same-uid-reclaim-other-seat-ok',
      kind: 'reclaim_player_seat',
      playerId: 'player-1',
      authUid: sameUid,
      status: 'pending',
      createdAt: 8112,
      payload: { trainerName: 'Ash' },
    }),
  );
});

test('enforces UID-bound player creation, blocks unbound root player claims and forged legacy self-migration, and preserves already-bound migration', async () => {
  const p3Uid = 'uid-player-3';
  const p3Id = `plr_${p3Uid}`;
  const p3Db = testEnv.authenticatedContext(p3Uid).firestore();

  // Non-UID-bound arbitrary playerId creation is rejected
  await assertFails(
    setDoc(
      doc(p3Db, 'rooms', ROOM_CODE, 'players', 'player-3-arbitrary'),
      buildPlayerDoc('player-3-arbitrary', p3Uid, 'Brock'),
    ),
  );

  // Another UID's deterministic playerId is rejected
  await assertFails(
    setDoc(
      doc(p3Db, 'rooms', ROOM_CODE, 'players', 'plr_uid-someone-else'),
      buildPlayerDoc('plr_uid-someone-else', p3Uid, 'Brock'),
    ),
  );

  // Deterministic UID-bound creation succeeds
  await assertSucceeds(
    setDoc(
      doc(p3Db, 'rooms', ROOM_CODE, 'players', p3Id),
      buildPlayerDoc(p3Id, p3Uid, 'Brock'),
    ),
  );

  // Same UID cannot create a second player doc under a different ID (anti-flooding)
  await assertFails(
    setDoc(
      doc(p3Db, 'rooms', ROOM_CODE, 'players', 'plr_uid-player-3-clone'),
      buildPlayerDoc('plr_uid-player-3-clone', p3Uid, 'Brock Clone'),
    ),
  );
  await assertFails(
    setDoc(
      doc(p3Db, 'rooms', ROOM_CODE, 'players', 'player-flood-1'),
      buildPlayerDoc('player-flood-1', p3Uid, 'Flood 1'),
    ),
  );

  // Unbound root player entries (authUid absent or null, e.g. after snapshot restore) CANNOT be claimed via setDoc
  const intruderUid = 'uid-root-intruder';
  const intruderDb = testEnv.authenticatedContext(intruderUid).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const rootNoUid = buildPlayerDoc('snapshot-unbound-1', intruderUid, 'RestoredBrock');
    delete rootNoUid.authUid;
    await updateDoc(doc(db, 'rooms', ROOM_CODE), {
      'players.snapshot-unbound-1': rootNoUid,
      'players.snapshot-null-uid': {
        ...buildPlayerDoc('snapshot-null-uid', intruderUid, 'ReleasedMisty'),
        authUid: null,
      },
    });
  });
  await assertFails(
    setDoc(
      doc(intruderDb, 'rooms', ROOM_CODE, 'players', 'snapshot-unbound-1'),
      buildPlayerDoc('snapshot-unbound-1', intruderUid, 'RestoredBrock'),
    ),
  );
  await assertFails(
    setDoc(
      doc(intruderDb, 'rooms', ROOM_CODE, 'players', 'snapshot-null-uid'),
      buildPlayerDoc('snapshot-null-uid', intruderUid, 'ReleasedMisty'),
    ),
  );

  // Unbound root player CAN request Master-mediated binding via reclaim_player_seat intent
  await assertSucceeds(
    setDoc(doc(intruderDb, 'rooms', ROOM_CODE, 'intents', 'intent-reclaim-root-ok'), {
      id: 'intent-reclaim-root-ok',
      kind: 'reclaim_player_seat',
      playerId: 'snapshot-unbound-1',
      authUid: intruderUid,
      status: 'pending',
      createdAt: 8500,
      payload: { trainerName: 'RestoredBrock' },
    }),
  );

  // Already-bound legacy root player self-migration FAILS if gameplay fields are forged, and SUCCEEDS when matching root state
  const legacyUid = 'uid-legacy-player';
  const legacyDb = testEnv.authenticatedContext(legacyUid).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await updateDoc(doc(db, 'rooms', ROOM_CODE), {
      'players.legacy-slot-1': {
        ...buildPlayerDoc('legacy-slot-1', legacyUid, 'LegacyRed'),
        openPotionUnits: { superpozione: 2 },
      },
    });
  });
  await assertFails(
    setDoc(doc(legacyDb, 'rooms', ROOM_CODE, 'players', 'legacy-slot-1'), {
      ...buildPlayerDoc('legacy-slot-1', legacyUid, 'LegacyRed'),
      openPotionUnits: { superpozione: 2 },
      money: 999999,
    }),
  );
  await assertFails(
    setDoc(doc(legacyDb, 'rooms', ROOM_CODE, 'players', 'legacy-slot-1'), {
      ...buildPlayerDoc('legacy-slot-1', legacyUid, 'LegacyRed'),
      openPotionUnits: { superpozione: 4 },
    }),
  );
  await assertSucceeds(
    setDoc(doc(legacyDb, 'rooms', ROOM_CODE, 'players', 'legacy-slot-1'), {
      ...buildPlayerDoc('legacy-slot-1', legacyUid, 'LegacyRed'),
      openPotionUnits: { superpozione: 2 },
    }),
  );

  // Master can still create arbitrary player subcollection docs (e.g. migration/restore)
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  await assertSucceeds(
    setDoc(
      doc(masterDb, 'rooms', ROOM_CODE, 'players', 'migrated-legacy-99'),
      buildPlayerDoc('migrated-legacy-99', 'uid-old-99', 'MigratedPlayer'),
    ),
  );
});

test('enforces player field allowlists, joinedAt immutability, and schema bounds on create and update', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const p1Ref = doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1');
  const p4Uid = 'uid-player-4';
  const p4Id = `plr_${p4Uid}`;
  const p4Db = testEnv.authenticatedContext(p4Uid).firestore();
  const p4Ref = doc(p4Db, 'rooms', ROOM_CODE, 'players', p4Id);

  // Unknown field injection on create is rejected
  await assertFails(
    setDoc(p4Ref, {
      ...buildPlayerDoc(p4Id, p4Uid, 'Gary'),
      injectedField: 'evil',
    }),
  );

  // Invalid or oversized openPotionUnits on create are rejected
  await assertFails(
    setDoc(p4Ref, {
      ...buildPlayerDoc(p4Id, p4Uid, 'Gary'),
      openPotionUnits: ['superpozione'],
    }),
  );
  await assertFails(
    setDoc(p4Ref, {
      ...buildPlayerDoc(p4Id, p4Uid, 'Gary'),
      openPotionUnits: Object.fromEntries(
        Array.from({ length: 33 }, (_, i) => [`potion-${i}`, 1]),
      ),
    }),
  );

  // Valid create with all allowed fields within bounds succeeds
  await assertSucceeds(
    setDoc(p4Ref, {
      ...buildPlayerDoc(p4Id, p4Uid, 'Gary'),
      pcBox: [],
      inventory: { potion: 2 },
      openPotionUnits: { superpozione: 2 },
      megaCharges: 10,
      pokedex: { seenSpeciesIds: ['eevee'], caughtSpeciesIds: ['eevee'] },
      eggs: [],
      ribbons: ['Cool Ribbon'],
      badges: 2,
      badgeList: [{ id: 'b1', name: 'Boulder Badge' }],
      trainerSheet: { concept: 'Rival', ageGroup: 'teen' },
    }),
  );

  // Unknown field injection on update is rejected
  await assertFails(
    updateDoc(p1Ref, {
      trainerName: 'Ash',
      arbitraryExtraField: true,
      updatedAt: 9000,
    }),
  );

  // joinedAt mutation on update is rejected
  await assertFails(
    updateDoc(p1Ref, {
      joinedAt: 1,
      updatedAt: 9001,
    }),
  );

  // Out-of-bounds and invalid-type payloads on update are rejected
  const invalidUpdates = [
    { trainerName: '', updatedAt: 9010 },
    { trainerName: 'A'.repeat(81), updatedAt: 9011 },
    { trainerName: 12345, updatedAt: 9012 },
    { trainerRank: 'godmode', updatedAt: 9013 },
    { lastPatchId: 'x'.repeat(129), updatedAt: 9014 },
    { money: -1, updatedAt: 9015 },
    { money: 1_000_000_000, updatedAt: 9016 },
    { money: '500', updatedAt: 9017 },
    { badges: -1, updatedAt: 9018 },
    { badges: 101, updatedAt: 9019 },
    { megaCharges: -1, updatedAt: 9020 },
    { megaCharges: 11, updatedAt: 9021 },
    { team: Array.from({ length: 13 }, (_, i) => ({ instanceId: `m-${i}` })), updatedAt: 9022 },
    { pcBox: Array.from({ length: 301 }, (_, i) => ({ instanceId: `b-${i}` })), updatedAt: 9023 },
    { eggs: Array.from({ length: 61 }, (_, i) => ({ id: `e-${i}` })), updatedAt: 9024 },
    { badgeList: Array.from({ length: 101 }, (_, i) => ({ id: `bg-${i}`, name: `B${i}` })), updatedAt: 9025 },
    { pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [], hackedKey: true }, updatedAt: 9026 },
    { openPotionUnits: ['superpozione'], updatedAt: 9027 },
    { openPotionUnits: 2, updatedAt: 9028 },
    {
      openPotionUnits: Object.fromEntries(
        Array.from({ length: 33 }, (_, i) => [`potion-${i}`, 1]),
      ),
      updatedAt: 9029,
    },
  ];
  for (const patch of invalidUpdates) {
    await assertFails(updateDoc(p1Ref, patch));
  }

  // Valid boundary values succeed (including openPotionUnits at max size and explicit {} clear)
  await assertSucceeds(
    updateDoc(p1Ref, {
      trainerName: 'A'.repeat(80),
      trainerRank: 'champion',
      money: 999_999_999,
      badges: 100,
      megaCharges: 10,
      openPotionUnits: Object.fromEntries(
        Array.from({ length: 32 }, (_, i) => [`potion-${i}`, 1]),
      ),
      lastPatchId: 'p'.repeat(128),
      team: Array.from({ length: 12 }, (_, i) => ({ instanceId: `m-${i}` })),
      updatedAt: 9030,
    }),
  );
  await assertSucceeds(
    updateDoc(p1Ref, {
      openPotionUnits: {},
      updatedAt: 9031,
      lastPatchId: 'clear-open-potions',
    }),
  );
});

test('enforces arena.lockManualPokedexAdd on player pokedex and eggs updates while preserving Master privileges', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const masterRoomRef = doc(masterDb, 'rooms', ROOM_CODE);
  const p1RefAsPlayer = doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1');
  const p1RefAsMaster = doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-1');

  // 1. Unlocked by default (flag absent): non-Master can update pokedex and eggs
  await assertSucceeds(
    updateDoc(p1RefAsPlayer, {
      pokedex: { seenSpeciesIds: ['pikachu'], caughtSpeciesIds: ['pikachu'] },
      eggs: [{ id: 'egg-1', label: 'Mystery Egg', daysRemaining: 5, totalDays: 5, createdAt: 9100 }],
      updatedAt: 9100,
      lastPatchId: 'unlocked-ok',
    }),
  );

  // 2. Master enables arena.lockManualPokedexAdd = true
  await assertSucceeds(
    updateDoc(masterRoomRef, {
      'arena.lockManualPokedexAdd': true,
      updatedAt: 9101,
    }),
  );

  // 3. When locked, non-Master updates touching pokedex or eggs fail
  await assertFails(
    updateDoc(p1RefAsPlayer, {
      pokedex: { seenSpeciesIds: ['pikachu', 'mewtwo'], caughtSpeciesIds: ['pikachu', 'mewtwo'] },
      updatedAt: 9102,
      lastPatchId: 'locked-pokedex-fail',
    }),
  );
  await assertFails(
    updateDoc(p1RefAsPlayer, {
      eggs: [{ id: 'egg-2', label: 'Forged Egg', daysRemaining: 1, totalDays: 1, createdAt: 9103 }],
      updatedAt: 9103,
      lastPatchId: 'locked-eggs-fail',
    }),
  );

  // 4. When locked, non-Master updates to other allowed fields (money, trainerName) still succeed
  await assertSucceeds(
    updateDoc(p1RefAsPlayer, {
      trainerName: 'Ash LockedOK',
      money: 750,
      updatedAt: 9104,
      lastPatchId: 'locked-other-ok',
    }),
  );

  // 5. When locked, new player join with empty pokedex/eggs succeeds, while non-empty pokedex/eggs on create fails
  const p5Uid = 'uid-player-5';
  const p5Id = `plr_${p5Uid}`;
  const p5Db = testEnv.authenticatedContext(p5Uid).firestore();
  await assertFails(
    setDoc(doc(p5Db, 'rooms', ROOM_CODE, 'players', p5Id), {
      ...buildPlayerDoc(p5Id, p5Uid, 'SneakyJoin'),
      pokedex: { seenSpeciesIds: ['mew'], caughtSpeciesIds: ['mew'] },
      eggs: [],
    }),
  );
  await assertFails(
    setDoc(doc(p5Db, 'rooms', ROOM_CODE, 'players', p5Id), {
      ...buildPlayerDoc(p5Id, p5Uid, 'SneakyJoinEgg'),
      pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
      eggs: [{ id: 'egg-sneak', label: 'Sneaky', daysRemaining: 1, totalDays: 1, createdAt: 9105 }],
    }),
  );
  await assertSucceeds(
    setDoc(doc(p5Db, 'rooms', ROOM_CODE, 'players', p5Id), {
      ...buildPlayerDoc(p5Id, p5Uid, 'CleanJoin'),
      pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
      eggs: [],
    }),
  );

  // 5b. When locked, legacy root self-migration CANNOT bypass lockManualPokedexAdd by forging pokedex or eggs
  const legacyLockedUid = 'uid-legacy-locked';
  const legacyLockedDb = testEnv.authenticatedContext(legacyLockedUid).firestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await updateDoc(doc(db, 'rooms', ROOM_CODE), {
      'players.legacy-locked-slot': {
        ...buildPlayerDoc('legacy-locked-slot', legacyLockedUid, 'LegacyLocked'),
        pokedex: { seenSpeciesIds: ['charmander'], caughtSpeciesIds: ['charmander'] },
        eggs: [],
      },
    });
  });
  await assertFails(
    setDoc(doc(legacyLockedDb, 'rooms', ROOM_CODE, 'players', 'legacy-locked-slot'), {
      ...buildPlayerDoc('legacy-locked-slot', legacyLockedUid, 'LegacyLocked'),
      pokedex: { seenSpeciesIds: ['charmander', 'mewtwo'], caughtSpeciesIds: ['charmander', 'mewtwo'] },
      eggs: [],
    }),
  );
  await assertFails(
    setDoc(doc(legacyLockedDb, 'rooms', ROOM_CODE, 'players', 'legacy-locked-slot'), {
      ...buildPlayerDoc('legacy-locked-slot', legacyLockedUid, 'LegacyLocked'),
      pokedex: { seenSpeciesIds: ['charmander'], caughtSpeciesIds: ['charmander'] },
      eggs: [{ id: 'egg-forged', label: 'Forged', daysRemaining: 1, totalDays: 1, createdAt: 9105 }],
    }),
  );
  // Exact match of already-bound root player state succeeds without bypassing lock
  await assertSucceeds(
    setDoc(doc(legacyLockedDb, 'rooms', ROOM_CODE, 'players', 'legacy-locked-slot'), {
      ...buildPlayerDoc('legacy-locked-slot', legacyLockedUid, 'LegacyLocked'),
      pokedex: { seenSpeciesIds: ['charmander'], caughtSpeciesIds: ['charmander'] },
      eggs: [],
    }),
  );

  // 6. When locked, Master can still update player's pokedex and eggs freely
  await assertSucceeds(
    updateDoc(p1RefAsMaster, {
      pokedex: { seenSpeciesIds: ['pikachu', 'lugia'], caughtSpeciesIds: ['pikachu'] },
      eggs: [{ id: 'egg-master', label: 'Master Gift Egg', daysRemaining: 3, totalDays: 3, createdAt: 9106 }],
      updatedAt: 9106,
      lastPatchId: 'master-locked-ok',
    }),
  );

  // 7. When Master sets arena.lockManualPokedexAdd = false, non-Master can update pokedex and eggs again
  await assertSucceeds(
    updateDoc(masterRoomRef, {
      'arena.lockManualPokedexAdd': false,
      updatedAt: 9107,
    }),
  );
  await assertSucceeds(
    updateDoc(p1RefAsPlayer, {
      pokedex: { seenSpeciesIds: ['pikachu', 'lugia', 'eevee'], caughtSpeciesIds: ['pikachu'] },
      eggs: [],
      updatedAt: 9108,
      lastPatchId: 'unlocked-again-ok',
    }),
  );
});

test('mapAssets subcollection allows signed-in reads and Master-only bounded writes/deletes', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const unauthDb = testEnv.unauthenticatedContext().firestore();

  const validAssetId = 'asset_map1_abc123';
  const validDataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const validAssetDoc = {
    assetId: validAssetId,
    sceneId: 'map-1',
    dataUrl: validDataUrl,
    contentType: 'image/webp',
    byteSize: validDataUrl.length,
    updatedAt: 10000,
  };

  // Master can create and update valid map asset
  await assertSucceeds(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', validAssetId), validAssetDoc),
  );
  await assertSucceeds(
    updateDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', validAssetId), {
      updatedAt: 10001,
    }),
  );

  // Signed-in Master and non-Master players can get and list mapAssets
  await assertSucceeds(getDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', validAssetId)));
  await assertSucceeds(getDoc(doc(p1Db, 'rooms', ROOM_CODE, 'mapAssets', validAssetId)));
  await assertSucceeds(getDocs(collection(p1Db, 'rooms', ROOM_CODE, 'mapAssets')));

  // Unauthenticated client cannot read or write mapAssets
  await assertFails(getDoc(doc(unauthDb, 'rooms', ROOM_CODE, 'mapAssets', validAssetId)));
  await assertFails(getDocs(collection(unauthDb, 'rooms', ROOM_CODE, 'mapAssets')));
  await assertFails(
    setDoc(doc(unauthDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_unauth'), {
      ...validAssetDoc,
      assetId: 'asset_unauth',
    }),
  );

  // Non-Master player cannot create, update, or delete mapAssets
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'mapAssets', 'asset_p1'), {
      ...validAssetDoc,
      assetId: 'asset_p1',
    }),
  );
  await assertFails(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'mapAssets', validAssetId), {
      updatedAt: 10002,
    }),
  );
  await assertFails(deleteDoc(doc(p1Db, 'rooms', ROOM_CODE, 'mapAssets', validAssetId)));

  // Master cannot write malformed or oversized mapAssets (wrong assetId, SVG, extra keys, oversized)
  await assertFails(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_mismatch'), {
      ...validAssetDoc,
      assetId: 'different_id',
    }),
  );
  await assertFails(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_svg'), {
      ...validAssetDoc,
      assetId: 'asset_svg',
      contentType: 'image/svg+xml',
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    }),
  );
  await assertFails(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_extra'), {
      ...validAssetDoc,
      assetId: 'asset_extra',
      extraField: 'not-allowed',
    }),
  );
  await assertFails(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_huge'), {
      ...validAssetDoc,
      assetId: 'asset_huge',
      byteSize: 600_000,
    }),
  );

  // Master can create a map asset with a canonicalized lowercase PNG data URL (matching sanitizeImageUrl output)
  const canonicalPngDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  await assertSucceeds(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_png_canonical'), {
      assetId: 'asset_png_canonical',
      sceneId: 'map-1',
      dataUrl: canonicalPngDataUrl,
      contentType: 'image/png',
      byteSize: canonicalPngDataUrl.length,
      updatedAt: 10003,
    }),
  );

  // Uncanonicalized uppercase data URL prefix is still rejected by validMapAssetDocument
  const uppercasePngDataUrl = 'DATA:IMAGE/PNG;BASE64,iVBORw0KGgo=';
  await assertFails(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', 'asset_png_upper'), {
      assetId: 'asset_png_upper',
      sceneId: 'map-1',
      dataUrl: uppercasePngDataUrl,
      contentType: 'image/png',
      byteSize: uppercasePngDataUrl.length,
      updatedAt: 10004,
    }),
  );

  // Master can delete mapAssets
  await assertSucceeds(deleteDoc(doc(masterDb, 'rooms', ROOM_CODE, 'mapAssets', validAssetId)));
});

test('arena_commit_combat_hit allows synced battlefield keys and setThermalExchangeTriggered while rejecting unknown keys', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  // All 7 newly synced battlefield keys + setThermalExchangeTriggered succeed for non-master combat hit
  await assertSucceeds(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-synced-keys-ok'), {
      intentId: 'intent-hit-synced-keys-ok',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 10500,
      payload: {
        patchId: 'patch-synced-keys',
        payload: {
          arenaPatch: {
            battlefield: {
              terrain: 'grassy',
              terrainRoundsLeft: 5,
              grassyTerrainOwnerSide: 'attacker',
              dynamaxUsedInBattle: true,
              dynamaxUsedByTrainerId: { 'player-1': true },
              teraUsedInBattle: true,
              teraUsedByTrainerId: { 'player-1': true },
              zMoveUsedInBattle: true,
              zMoveUsedByTrainerId: { 'player-1': true },
            },
          },
          damageResult: {
            damagePoolRolled: 5,
            setThermalExchangeTriggered: true,
          },
        },
      },
    }),
  );

  // Unknown battlefield key is still rejected
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-bf-unknown'), {
      intentId: 'intent-hit-bf-unknown',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 10501,
      payload: {
        patchId: 'patch-bf-unknown',
        payload: {
          arenaPatch: {
            battlefield: {
              unknownBattlefieldKey: true,
            },
          },
        },
      },
    }),
  );

  // Unknown damageResult key is still rejected
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-hit-dmg-unknown'), {
      intentId: 'intent-hit-dmg-unknown',
      kind: 'arena_commit_combat_hit',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 10502,
      payload: {
        patchId: 'patch-dmg-unknown',
        payload: {
          damageResult: {
            setThermalExchangeTriggered: true,
            forgedDamageKey: true,
          },
        },
      },
    }),
  );
});

test('enforces global intent kind allowlist, top-level key restrictions, payload bounds, arena_switch_combatant, and non-map/non-arena payload guards', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  const makeIntent = (id, kind, payload, extraTopLevel = {}) => ({
    id,
    kind,
    playerId: 'player-1',
    authUid: PLAYER1_UID,
    status: 'pending',
    createdAt: 11000,
    payload,
    ...extraTopLevel,
  });

  // 1. Valid non-map/non-arena player intents succeed (using `id` as submitRoomIntent writes)
  const validGeneralIntents = [
    ['intent-gen-money', 'transfer_money', { toPlayerId: 'player-2', amount: 150 }],
    ['intent-gen-item', 'transfer_item', { toPlayerId: 'player-2', itemId: 'potion', qty: 2 }],
    [
      'intent-gen-extcheck',
      'extended_check_contribution',
      { contribution: { id: 'c1', playerId: 'player-1', successes: 2 } },
    ],
    ['intent-gen-cintro', 'contest_intro', { participantId: 'part-1', bonusDice: 1 }],
    [
      'intent-gen-cappeal',
      'contest_appeal',
      { input: { participantId: 'part-1', moveId: 'quick-attack' } },
    ],
    [
      'intent-gen-mreq',
      'master_request_complete',
      { requestId: 'req-1', outcome: 'ok', trainerName: 'Ash' },
    ],
    [
      'intent-gen-swap',
      'swap_team_with_pc_box',
      { teamInstanceId: 'mon-team-1', pcBoxInstanceId: 'mon-box-1' },
    ],
    ['intent-gen-claim-empty', 'claim_captured_wild', {}],
  ];
  for (const [id, kind, payload] of validGeneralIntents) {
    await assertSucceeds(
      setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', id), makeIntent(id, kind, payload)),
    );
  }

  // 2. Valid arena_switch_combatant intents succeed (non-empty string nextRefId or null)
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-switch-ok'),
      makeIntent('intent-switch-ok', 'arena_switch_combatant', {
        patchId: 'sw-1',
        payload: {
          side: 'attacker',
          nextRefId: 'player-1:raichu',
          battlefieldPatch: { allySideIds: ['player-1:raichu'] },
          liveBattlePatch: { lastActorName: 'Ash' },
        },
      }),
    ),
  );
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-switch-null-ok'),
      makeIntent('intent-switch-null-ok', 'arena_switch_combatant', {
        patchId: 'sw-2',
        payload: {
          side: 'defender',
          nextRefId: null,
        },
      }),
    ),
  );

  // Invalid arena_switch_combatant intents fail
  const invalidSwitchPayloads = [
    {},
    { payload: { side: 'invalid', nextRefId: 'player-1:raichu' } },
    { payload: { side: 'attacker', nextRefId: '' } },
    { payload: { side: 'attacker' } },
    {
      payload: {
        side: 'attacker',
        nextRefId: 'player-1:raichu',
        battlefieldPatch: { freePokeballs: true },
      },
    },
    {
      payload: {
        side: 'attacker',
        nextRefId: 'player-1:raichu',
        liveBattlePatch: { captureResult: { captured: true } },
      },
    },
  ];
  for (let i = 0; i < invalidSwitchPayloads.length; i += 1) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-switch-bad-${i}`),
        makeIntent(`intent-switch-bad-${i}`, 'arena_switch_combatant', invalidSwitchPayloads[i]),
      ),
    );
  }

  // 3. Unknown intent kind is rejected
  for (const unknownKind of ['forged_custom_intent', 'admin_grant_money', '']) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-unknown-${unknownKind || 'empty'}`),
        makeIntent(`intent-unknown-${unknownKind || 'empty'}`, unknownKind, {}),
      ),
    );
  }

  // 4. Extra top-level fields (such as processedAt or arbitrary keys) are rejected
  await assertFails(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-extra-processedAt'),
      makeIntent('intent-extra-processedAt', 'map_ping', {}, { processedAt: 11001 }),
    ),
  );
  await assertFails(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-extra-arbitrary'),
      makeIntent('intent-extra-arbitrary', 'map_ping', {}, { injectedField: true }),
    ),
  );

  // 5. Missing or non-map payload is rejected
  await assertFails(
    setDoc(doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-no-payload'), {
      id: 'intent-no-payload',
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: PLAYER1_UID,
      status: 'pending',
      createdAt: 11002,
    }),
  );
  for (const [label, badPayload] of [
    ['null', null],
    ['string', 'not-a-map'],
    ['array', ['not', 'a', 'map']],
    ['number', 42],
  ]) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-nonmap-${label}`),
        makeIntent(`intent-nonmap-${label}`, 'map_ping', badPayload),
      ),
    );
  }

  // 6. Bloated top-level payload (> 20 keys) is rejected
  const bloatedPayload = Object.fromEntries(
    Array.from({ length: 21 }, (_, idx) => [`k${idx}`, idx]),
  );
  await assertFails(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-bloated-payload'),
      makeIntent('intent-bloated-payload', 'map_ping', bloatedPayload),
    ),
  );

  // 7. Invalid non-map/non-arena intent payloads are rejected
  const invalidGeneralIntents = [
    ['money-zero', 'transfer_money', { toPlayerId: 'player-2', amount: 0 }],
    ['money-neg', 'transfer_money', { toPlayerId: 'player-2', amount: -50 }],
    ['money-str', 'transfer_money', { toPlayerId: 'player-2', amount: '100' }],
    ['money-empty-to', 'transfer_money', { toPlayerId: '', amount: 100 }],
    ['item-zero', 'transfer_item', { toPlayerId: 'player-2', itemId: 'potion', qty: 0 }],
    ['item-neg', 'transfer_item', { toPlayerId: 'player-2', itemId: 'potion', qty: -2 }],
    ['item-str', 'transfer_item', { toPlayerId: 'player-2', itemId: 'potion', qty: '1' }],
    ['item-no-item', 'transfer_item', { toPlayerId: 'player-2', itemId: '', qty: 1 }],
    ['item-whitespace', 'transfer_item', { toPlayerId: 'player-2', itemId: '   ', qty: 1 }],
    ['item-proto', 'transfer_item', { toPlayerId: 'player-2', itemId: '__proto__', qty: 1 }],
    ['item-constructor', 'transfer_item', { toPlayerId: 'player-2', itemId: 'constructor', qty: 1 }],
    ['item-prototype', 'transfer_item', { toPlayerId: 'player-2', itemId: 'prototype', qty: 1 }],
    ['item-toString', 'transfer_item', { toPlayerId: 'player-2', itemId: 'toString', qty: 1 }],
    ['item-valueOf', 'transfer_item', { toPlayerId: 'player-2', itemId: 'valueOf', qty: 1 }],
    ['item-hasOwnProperty', 'transfer_item', { toPlayerId: 'player-2', itemId: 'hasOwnProperty', qty: 1 }],
    ['item-padded-toString', 'transfer_item', { toPlayerId: 'player-2', itemId: ' toString ', qty: 1 }],
    ['item-too-long', 'transfer_item', { toPlayerId: 'player-2', itemId: 'a'.repeat(129), qty: 1 }],
    ['item-no-to', 'transfer_item', { toPlayerId: '', itemId: 'potion', qty: 1 }],
    [
      'extcheck-forged-player',
      'extended_check_contribution',
      { contribution: { playerId: 'player-2', successes: 3 } },
    ],
    ['extcheck-nonmap', 'extended_check_contribution', { contribution: 'bad' }],
    ['cintro-empty', 'contest_intro', { participantId: '' }],
    ['cappeal-nonmap', 'contest_appeal', { input: 'bad' }],
    ['cappeal-empty-pid', 'contest_appeal', { input: { participantId: '' } }],
    ['mreq-empty', 'master_request_complete', { requestId: '' }],
    ['swap-missing-box', 'swap_team_with_pc_box', { teamInstanceId: 'mon-1', pcBoxInstanceId: '' }],
    ['claim-nonstring-id', 'claim_captured_wild', { fallbackWildInstanceId: 12345 }],
    ['claim-nonstring-ref', 'claim_captured_wild', { fallbackWildRefId: { bad: true } }],
    ['evo-empty-pokemon', 'evolve_pokemon', { pokemonId: '', newSpeciesId: 'raichu' }],
    ['evo-empty-species', 'evolve_pokemon', { pokemonId: 'mon-1', newSpeciesId: '' }],
    ['evo-free-retrain-true', 'evolve_pokemon', { pokemonId: 'mon-1', newSpeciesId: 'raichu', freeRetrain: true }],
    ['evo-neg-tp', 'evolve_pokemon', { pokemonId: 'mon-1', newSpeciesId: 'raichu', tpCost: -1 }],
    ['evo-excess-tp', 'evolve_pokemon', { pokemonId: 'mon-1', newSpeciesId: 'raichu', tpCost: 101 }],
    ['evo-extra-key', 'evolve_pokemon', { pokemonId: 'mon-1', newSpeciesId: 'raichu', masterOverride: true }],
  ];
  for (const [suffix, kind, payload] of invalidGeneralIntents) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-bad-${suffix}`),
        makeIntent(`intent-bad-${suffix}`, kind, payload),
      ),
    );
  }

  // 8. Valid evolve_pokemon intent payloads succeed (minimal and with freeRetrain: false)
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-evo-minimal-ok'),
      makeIntent('intent-evo-minimal-ok', 'evolve_pokemon', {
        pokemonId: 'mon-1',
        newSpeciesId: 'raichu',
        keepNickname: true,
      }),
    ),
  );
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-evo-full-ok'),
      makeIntent('intent-evo-full-ok', 'evolve_pokemon', {
        pokemonId: 'mon-1',
        newSpeciesId: 'raichu',
        tpCost: 0,
        freeRetrain: false,
        consumeHeldItem: false,
        consumeInventoryItemId: 'pietratuono',
      }),
    ),
  );
});

test('Master player subcollection create/update enforces validPlayerSchemaBounds and prevents non-master lockout', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const p1Ref = doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-1');

  const makeArray = (len, prefix) =>
    Array.from({ length: len }, (_, i) => ({ id: `${prefix}-${i}` }));
  const makeInventory = (len) =>
    Object.fromEntries(Array.from({ length: len }, (_, i) => [`item-${i}`, 1]));

  // 1. Master updates exceeding schema bounds are rejected
  const overBoundUpdates = [
    { money: 1_000_000_000 },
    { money: -1 },
    { megaCharges: 11 },
    { megaCharges: -1 },
    { badges: 101 },
    { badges: -1 },
    { team: makeArray(13, 'mon') },
    { pcBox: makeArray(301, 'box') },
    { inventory: makeInventory(301) },
    { eggs: makeArray(61, 'egg') },
    { ribbons: makeArray(101, 'rib') },
    { badgeList: makeArray(101, 'badge') },
  ];
  for (const patch of overBoundUpdates) {
    await assertFails(updateDoc(p1Ref, patch));
  }

  // 2. Master create exceeding schema bounds is rejected
  await assertFails(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-overbound'), {
      ...buildPlayerDoc('player-overbound', 'uid-overbound', 'Overbound'),
      badges: 101,
    }),
  );

  // 3. Master create & update at exact schema bounds succeed
  const exactBoundFields = {
    money: 999_999_999,
    megaCharges: 10,
    badges: 100,
    team: makeArray(12, 'mon'),
    pcBox: makeArray(300, 'box'),
    inventory: makeInventory(300),
    eggs: makeArray(60, 'egg'),
    ribbons: makeArray(100, 'rib'),
    badgeList: makeArray(100, 'badge'),
  };
  await assertSucceeds(updateDoc(p1Ref, exactBoundFields));
  await assertSucceeds(
    setDoc(doc(masterDb, 'rooms', ROOM_CODE, 'players', 'player-at-cap'), {
      ...buildPlayerDoc('player-at-cap', 'uid-at-cap', 'AtCap'),
      ...exactBoundFields,
    }),
  );

  // 4. Subsequent non-master player sync update still succeeds (no lockout)
  await assertSucceeds(
    updateDoc(doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1'), {
      trainerName: 'Ash Post-Master-Cap',
      updatedAt: 5000,
    }),
  );
});

test('non-master can atomically append ONLY their own valid playerId to root playerIds alongside updatedAt, and cannot delete, replace, duplicate, exceed cap, or mutate other root fields', async () => {
  const masterDb = testEnv.authenticatedContext(MASTER_UID).firestore();
  const masterRoomRef = doc(masterDb, 'rooms', ROOM_CODE);

  // Seed initial playerIds index as Master
  await assertSucceeds(
    updateDoc(masterRoomRef, {
      playerIds: ['master-host', 'player-1', 'player-2'],
      updatedAt: 2000,
    }),
  );

  // 1. New player atomically creates /players/plr_{uid} AND appends plr_{uid} to root playerIds
  const p3Uid = 'uid-player-3';
  const p3Id = `plr_${p3Uid}`;
  const p3Db = testEnv.authenticatedContext(p3Uid).firestore();
  await assertSucceeds(
    runTransaction(p3Db, async (tx) => {
      const roomRef = doc(p3Db, 'rooms', ROOM_CODE);
      const snap = await tx.get(roomRef);
      const currentIds = snap.data().playerIds ?? [];
      tx.set(
        doc(p3Db, 'rooms', ROOM_CODE, 'players', p3Id),
        buildPlayerDoc(p3Id, p3Uid, 'Brock'),
      );
      tx.update(roomRef, {
        playerIds: [...currentIds, p3Id],
        updatedAt: 2100,
      });
    }),
  );

  // 2. Non-master CANNOT append another player's ID or a nonexistent ID
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const p1RoomRef = doc(p1Db, 'rooms', ROOM_CODE);
  await assertFails(
    updateDoc(p1RoomRef, {
      playerIds: ['master-host', 'player-1', 'player-2', p3Id, 'plr_nonexistent'],
      updatedAt: 2200,
    }),
  );

  const p4Uid = 'uid-player-4';
  const p4Id = `plr_${p4Uid}`;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(
      doc(ctx.firestore(), 'rooms', ROOM_CODE, 'players', p4Id),
      buildPlayerDoc(p4Id, p4Uid, 'Gary'),
    );
  });
  // player-1 cannot register player-4's ID even though player-4's doc exists
  await assertFails(
    updateDoc(p1RoomRef, {
      playerIds: ['master-host', 'player-1', 'player-2', p3Id, p4Id],
      updatedAt: 2201,
    }),
  );

  // 3. Non-master CANNOT duplicate their own already-registered ID
  await assertFails(
    updateDoc(p1RoomRef, {
      playerIds: ['master-host', 'player-1', 'player-2', p3Id, 'player-1'],
      updatedAt: 2202,
    }),
  );

  // 4. Non-master CANNOT delete or reorder existing entries in playerIds
  const p4Db = testEnv.authenticatedContext(p4Uid).firestore();
  const p4RoomRef = doc(p4Db, 'rooms', ROOM_CODE);
  await assertFails(
    updateDoc(p4RoomRef, {
      playerIds: ['master-host', 'player-1', p3Id, p4Id],
      updatedAt: 2203,
    }),
  );
  await assertFails(
    updateDoc(p4RoomRef, {
      playerIds: ['player-1', 'master-host', 'player-2', p3Id, p4Id],
      updatedAt: 2204,
    }),
  );
  await assertFails(
    updateDoc(p4RoomRef, {
      playerIds: ['master-host', 'player-1'],
      updatedAt: 2205,
    }),
  );

  // 5. Non-master CANNOT mutate any other root field alongside playerIds
  await assertFails(
    updateDoc(p4RoomRef, {
      playerIds: ['master-host', 'player-1', 'player-2', p3Id, p4Id],
      updatedAt: 2206,
      weather: 'sunny',
    }),
  );
  await assertFails(
    updateDoc(p4RoomRef, {
      playerIds: ['master-host', 'player-1', 'player-2', p3Id, p4Id],
      updatedAt: 2207,
      'players.master-host.trainerName': 'Tampered',
    }),
  );

  // 6. Non-master CANNOT exceed the 20-player room cap
  const full20Ids = Array.from({ length: 20 }, (_, i) => `plr_full_${i}`);
  await assertSucceeds(
    updateDoc(masterRoomRef, {
      playerIds: full20Ids,
      updatedAt: 2300,
    }),
  );
  await assertFails(
    updateDoc(p4RoomRef, {
      playerIds: [...full20Ids, p4Id],
      updatedAt: 2301,
    }),
  );
  // Master also cannot exceed the 20-player cap on playerIds
  await assertFails(
    updateDoc(masterRoomRef, {
      playerIds: [...full20Ids, p4Id],
      updatedAt: 2302,
    }),
  );

  // 7. Legacy room without playerIds field allows non-master self-registration of [ownId]
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'rooms', ROOM_CODE), buildSeedRoom());
  });
  await assertSucceeds(
    runTransaction(p3Db, async (tx) => {
      const roomRef = doc(p3Db, 'rooms', ROOM_CODE);
      await tx.get(roomRef);
      tx.set(
        doc(p3Db, 'rooms', ROOM_CODE, 'players', p3Id),
        buildPlayerDoc(p3Id, p3Uid, 'Brock'),
      );
      tx.update(roomRef, {
        playerIds: [p3Id],
        updatedAt: 2400,
      });
    }),
  );
});

test('validPlayerSchemaBounds rejects team entries with maxHp/maxWill or out-of-range vitals on create and update while allowing valid normalized 12-entry teams within expression limits', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();
  const p1Ref = doc(p1Db, 'rooms', ROOM_CODE, 'players', 'player-1');

  const validMon = (idx = 0) => ({
    instanceId: `mon-${idx}`,
    speciesId: 'bulbasaur',
    nickname: `Bulba ${idx}`,
    rank: 'champion',
    currentHp: 43,
    currentWill: 17,
    vitaminHpBonus: 4,
    vitaminWillBonus: 2,
    dynamaxExtraHp: 12,
    attributes: {
      strength: 5,
      dexterity: 5,
      vitality: 10,
      special: 5,
      insight: 8,
    },
  });

  // 1. Valid full 12-entry normalized team succeeds even alongside all optional player fields
  await assertSucceeds(
    updateDoc(p1Ref, {
      team: Array.from({ length: 12 }, (_, i) => validMon(i)),
      pcBox: [{ instanceId: 'box-1' }],
      money: 1000,
      inventory: { pozione: 5 },
      openPotionUnits: { pozione: 2 },
      megaCharges: 2,
      pokedex: { seenSpeciesIds: ['bulbasaur'], caughtSpeciesIds: ['bulbasaur'] },
      eggs: [{ id: 'egg-1' }],
      ribbons: ['beauty-1'],
      badges: 3,
      badgeList: [{ id: 'b-1', name: 'Boulder' }],
      trainerSheet: { age: 16 },
      updatedAt: 9500,
      lastPatchId: 'valid-full-team',
    }),
  );

  // 2. Updates with maxHp/maxWill, out-of-range/non-numeric vitals, or non-map entries fail
  const invalidTeamEntries = [
    { ...validMon(), maxHp: 999 },
    { ...validMon(), maxWill: 99 },
    { ...validMon(), currentHp: -1 },
    { ...validMon(), currentHp: 1000 },
    { ...validMon(), currentHp: '43' },
    { ...validMon(), currentHp: null },
    { ...validMon(), currentWill: -1 },
    { ...validMon(), currentWill: 100 },
    { ...validMon(), currentWill: '17' },
    { ...validMon(), currentWill: null },
    'not-a-pokemon-map',
  ];

  for (let i = 0; i < invalidTeamEntries.length; i += 1) {
    await assertFails(
      updateDoc(p1Ref, {
        team: [invalidTeamEntries[i]],
        updatedAt: 9501 + i,
      }),
    );
  }

  // 3. Invalid entry at the 12th slot (index 11) is also rejected
  const validPrefix = Array.from({ length: 11 }, (_, i) => validMon(i));
  await assertFails(
    updateDoc(p1Ref, {
      team: [...validPrefix, { ...validMon(11), maxHp: 50 }],
      updatedAt: 9600,
    }),
  );
  await assertFails(
    updateDoc(p1Ref, {
      team: [...validPrefix, { ...validMon(11), currentHp: 1000 }],
      updatedAt: 9601,
    }),
  );

  // 4. Player create with tampered team entry is rejected, while valid team create succeeds
  const newUid = 'uid-player-vitals-create';
  const newPlayerId = `plr_${newUid}`;
  const newDb = testEnv.authenticatedContext(newUid).firestore();
  const newPlayerRef = doc(newDb, 'rooms', ROOM_CODE, 'players', newPlayerId);

  await assertFails(
    setDoc(newPlayerRef, {
      ...buildPlayerDoc(newPlayerId, newUid, 'TamperJoiner'),
      team: [{ ...validMon(), maxHp: 9999 }],
    }),
  );
  await assertFails(
    setDoc(newPlayerRef, {
      ...buildPlayerDoc(newPlayerId, newUid, 'TamperHpJoiner'),
      team: [{ ...validMon(), currentHp: 1000 }],
    }),
  );

  await assertSucceeds(
    setDoc(newPlayerRef, {
      ...buildPlayerDoc(newPlayerId, newUid, 'ValidJoiner'),
      team: [validMon()],
    }),
  );
});

test('validPlayerMapIntent rejects oversized map token fields, oversized statuses, unexpected keys, and oversized map_ping fields', async () => {
  const p1Db = testEnv.authenticatedContext(PLAYER1_UID).firestore();

  const makeMapIntent = (id, kind, payload) => ({
    id,
    kind,
    playerId: 'player-1',
    authUid: PLAYER1_UID,
    status: 'pending',
    createdAt: 12000,
    payload,
  });

  const baseToken = {
    id: 'tok-p1-valid',
    kind: 'trainer',
    name: 'Ash',
    affiliation: 'ally',
    ownerPlayerId: 'player-1',
    ownerName: 'Ash Ketchum',
    linkedPokemonRefId: 'player-1:mon-1',
    linkedTrainerPlayerId: 'player-1',
    customImageUrl: 'data:image/webp;base64,AAAA',
    speciesId: 'pikachu',
    typePrimary: 'Elettro',
    avatarText: 'AK',
    color: '#D99B26',
    x: 25,
    y: 75,
    size: 1,
    currentHp: 10,
    maxHp: 12,
    currentWill: 4,
    maxWill: 5,
    movementCells: 6,
    initiative: 8,
    statuses: Array.from({ length: 12 }, (_, i) => `st_${i}`),
    auraRadiusCells: 2,
    auraColor: '#3B82F6',
    hiddenFromPlayers: false,
    notes: 'A'.repeat(500),
  };

  // Valid boundary upsert, patch (including null clears), remove, and ping succeed
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-map-bounds-upsert-ok'),
      makeMapIntent('intent-map-bounds-upsert-ok', 'map_token_upsert', {
        mapId: 'map-1',
        token: baseToken,
      }),
    ),
  );
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-map-bounds-patch-ok'),
      makeMapIntent('intent-map-bounds-patch-ok', 'map_token_patch', {
        mapId: 'map-1',
        tokenId: 'tok-p1-valid',
        tokenPatch: {
          notes: null,
          auraColor: null,
          auraRadiusCells: null,
          statuses: ['bruciatura'],
        },
      }),
    ),
  );
  await assertSucceeds(
    setDoc(
      doc(p1Db, 'rooms', ROOM_CODE, 'intents', 'intent-map-bounds-ping-ok'),
      makeMapIntent('intent-map-bounds-ping-ok', 'map_ping', {
        ping: {
          id: 'ping-bounds-ok',
          mapId: 'map-1',
          x: 10,
          y: 20,
          senderName: 'A'.repeat(80),
          color: '#D99B26',
          createdAt: 12000,
        },
      }),
    ),
  );

  // Oversized notes (100000 chars and 501 chars) on upsert & patch fail
  for (const [label, notesLen] of [
    ['notes-501', 501],
    ['notes-100k', 100_000],
  ]) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-map-upsert-${label}`),
        makeMapIntent(`intent-map-upsert-${label}`, 'map_token_upsert', {
          mapId: 'map-1',
          token: { ...baseToken, notes: 'A'.repeat(notesLen) },
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-map-patch-${label}`),
        makeMapIntent(`intent-map-patch-${label}`, 'map_token_patch', {
          mapId: 'map-1',
          tokenId: 'tok-p1-valid',
          tokenPatch: { notes: 'A'.repeat(notesLen) },
        }),
      ),
    );
  }

  // Oversized statuses (>12 entries or >32 chars per status) on upsert & patch fail
  const tooManyStatuses = Array.from({ length: 13 }, (_, i) => `status_${i}`);
  const hugeStatuses = Array.from({ length: 500 }, (_, i) => `status_${i}`);
  const overlongStatusItem = ['ok', 'S'.repeat(33)];
  for (const [label, statuses] of [
    ['statuses-13', tooManyStatuses],
    ['statuses-500', hugeStatuses],
    ['status-item-33', overlongStatusItem],
  ]) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-map-upsert-${label}`),
        makeMapIntent(`intent-map-upsert-${label}`, 'map_token_upsert', {
          mapId: 'map-1',
          token: { ...baseToken, statuses },
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-map-patch-${label}`),
        makeMapIntent(`intent-map-patch-${label}`, 'map_token_patch', {
          mapId: 'map-1',
          tokenId: 'tok-p1-valid',
          tokenPatch: { statuses },
        }),
      ),
    );
  }

  // Oversized labels/colors/customImageUrl and extra keys fail
  const badUpsertTokens = [
    ['id-129', { ...baseToken, id: 'i'.repeat(129) }],
    ['name-81', { ...baseToken, name: 'n'.repeat(81) }],
    ['ownerName-81', { ...baseToken, ownerName: 'o'.repeat(81) }],
    ['avatarText-33', { ...baseToken, avatarText: 'a'.repeat(33) }],
    ['color-33', { ...baseToken, color: '#'.repeat(33) }],
    ['auraColor-33', { ...baseToken, auraColor: '#'.repeat(33) }],
    ['customImageUrl-16001', { ...baseToken, customImageUrl: 'x'.repeat(16001) }],
    ['extra-key', { ...baseToken, injectedBlob: 'boom' }],
    ['npc-kind', { ...baseToken, kind: 'npc' }],
    ['hidden-true', { ...baseToken, hiddenFromPlayers: true }],
  ];
  for (const [label, badToken] of badUpsertTokens) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-map-bad-tok-${label}`),
        makeMapIntent(`intent-map-bad-tok-${label}`, 'map_token_upsert', {
          mapId: 'map-1',
          token: badToken,
        }),
      ),
    );
  }

  // Oversized map_ping fields and extra keys fail
  const badPings = [
    ['senderName-81', { id: 'p1', mapId: 'map-1', x: 10, y: 20, senderName: 'S'.repeat(81), color: '#D99B26', createdAt: 12000 }],
    ['color-33', { id: 'p1', mapId: 'map-1', x: 10, y: 20, senderName: 'Ash', color: 'C'.repeat(33), createdAt: 12000 }],
    ['mapId-129', { id: 'p1', mapId: 'm'.repeat(129), x: 10, y: 20, senderName: 'Ash', color: '#D99B26', createdAt: 12000 }],
    ['extra-ping-key', { id: 'p1', mapId: 'map-1', x: 10, y: 20, senderName: 'Ash', color: '#D99B26', createdAt: 12000, blob: 'x' }],
  ];
  for (const [label, badPing] of badPings) {
    await assertFails(
      setDoc(
        doc(p1Db, 'rooms', ROOM_CODE, 'intents', `intent-map-bad-ping-${label}`),
        makeMapIntent(`intent-map-bad-ping-${label}`, 'map_ping', { ping: badPing }),
      ),
    );
  }
});




