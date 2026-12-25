import { describe, expect, it } from 'vitest';
import {
  applyAdvanceMapTurn,
  applyMapPing,
  applyMasterUpdatePlayerTrainerInRoomDoc,
  applyMoveMapToken,
  applyRemoveMapHotspot,
  applyRemoveMapScene,
  applyRemoveMapToken,
  applySetActiveMap,
  applySetFogCells,
  applyToggleTerrainCell,
  applyUpsertMapHotspot,
  applyUpsertMapScene,
  applyUpsertMapToken,
  createDefaultRoomMapState,
  createEmptyArenaState,
  createEmptyCampaignJournal,
  createEmptyLiveBattle,
  exportLiveRoomSnapshotJson,
  formatCoordLabel,
  mergeSnapshotIntoRoomDoc,
  normalizeNpcRoster,
  normalizeRoomMapState,
  normalizeRoomPlayerTrainerSheet,
  parseLiveRoomSnapshotJson,
  snapPercentToGrid,
  type RoomDocument,
} from './index';
import { resolveTokenLiveSheet } from '../../components/map/tokenSheetResolver';
import type { MapHotspot, MapToken, NpcTrainer, PokemonInstance, Trainer } from '../../types';

describe('roomHelpers/map', () => {
  it('creates default map state with Borgo Estivo, Villaggio, and Bosco Smeraldo', () => {
    const state = createDefaultRoomMapState(1234);
    expect(state.maps.length).toBe(3);
    expect(state.activeMapId).toBe('map_borgo_estivo');
    const borgo = state.maps.find((m) => m.id === 'map_borgo_estivo');
    const villaggio = state.maps.find((m) => m.id === 'map_villaggio_lotta');
    const bosco = state.maps.find((m) => m.id === 'map_bosco_smeraldo');
    expect(borgo?.hotspots.some((h) => h.kind === 'shop')).toBe(true);
    expect(villaggio?.hotspots.some((h) => h.kind === 'arena')).toBe(true);
    expect(bosco?.mode).toBe('tactical');
    expect(bosco?.gridCols).toBe(12);
    expect(bosco?.gridRows).toBe(8);
  });

  it('falls back to defaults when normalizing invalid data', () => {
    expect(normalizeRoomMapState(null).maps.length).toBe(3);
    expect(normalizeRoomMapState({}).maps.length).toBe(3);
    expect(normalizeRoomMapState({ maps: [] }).maps.length).toBe(3);
  });

  it('snaps coordinates to grid cells and formats labels', () => {
    const snapped = snapPercentToGrid(28, 42, 12, 8);
    expect(snapped.col).toBe(3);
    expect(snapped.row).toBe(3);
    expect(snapped.label).toBe('D4');

    expect(
      formatCoordLabel(28, 42, { showGrid: true, gridCols: 12, gridRows: 8 }),
    ).toBe('D4');
    expect(
      formatCoordLabel(28.4, 42.6, { showGrid: false, gridCols: 12, gridRows: 8 }),
    ).toBe('28%, 43%');
  });

  it('supports token CRUD, clamping, movement, and initiative turns', () => {
    let state = createDefaultRoomMapState(100);
    const tok1: MapToken = {
      id: 'tok_pika',
      kind: 'pokemon',
      name: 'Pikachu',
      affiliation: 'ally',
      x: 150,
      y: -10,
      size: 1,
      currentHp: 8,
      maxHp: 6,
      movementCells: 4,
      initiative: 12,
      statuses: [],
    };
    const tok2: MapToken = {
      id: 'tok_bulb',
      kind: 'pokemon',
      name: 'Bulbasaur',
      affiliation: 'ally',
      x: 20,
      y: 20,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 9,
      statuses: [],
    };

    state = applyUpsertMapToken(state, 'map_bosco_smeraldo', tok1, 200);
    state = applyUpsertMapToken(state, 'map_bosco_smeraldo', tok2, 201);
    const bosco = state.maps.find((m) => m.id === 'map_bosco_smeraldo')!;
    const savedPika = bosco.tokens.find((t) => t.id === 'tok_pika')!;
    expect(savedPika.x).toBe(100);
    expect(savedPika.y).toBe(0);
    expect(savedPika.currentHp).toBe(6);

    // Move with snap on tactical map
    state = applyMoveMapToken(state, 'map_bosco_smeraldo', 'tok_pika', 29, 44);
    const movedPika = state.maps
      .find((m) => m.id === 'map_bosco_smeraldo')!
      .tokens.find((t) => t.id === 'tok_pika')!;
    expect(formatCoordLabel(movedPika.x, movedPika.y, bosco)).toBe('D4');

    // Initiative advancement wraps round
    state = applySetActiveMap(state, 'map_bosco_smeraldo');
    state = applyAdvanceMapTurn(state);
    expect(state.activeTurnTokenId).toBe('tok_pika');
    expect(state.round).toBe(1);
    state = applyAdvanceMapTurn(state);
    expect(state.activeTurnTokenId).toBe('tok_bulb');
    state = applyAdvanceMapTurn(state);
    expect(state.activeTurnTokenId).toBe('tok_pika');
    expect(state.round).toBe(2);

    // Remove active turn token clears activeTurnTokenId
    state = applyRemoveMapToken(state, 'map_bosco_smeraldo', 'tok_pika');
    expect(state.activeTurnTokenId).toBeNull();
  });

  it('supports hotspot CRUD, terrain toggles, fog cells, map scenes, and pings', () => {
    let state = createDefaultRoomMapState(100);
    const hs: MapHotspot = {
      id: 'hs_test',
      label: 'Market Segreto',
      kind: 'shop',
      x: 33,
      y: 66,
      shopCategory: 'pokeball',
      hiddenFromPlayers: true,
    };
    state = applyUpsertMapHotspot(state, 'map_borgo_estivo', hs);
    expect(
      state.maps
        .find((m) => m.id === 'map_borgo_estivo')!
        .hotspots.some((h) => h.id === 'hs_test'),
    ).toBe(true);
    state = applyRemoveMapHotspot(state, 'map_borgo_estivo', 'hs_test');
    expect(
      state.maps
        .find((m) => m.id === 'map_borgo_estivo')!
        .hotspots.some((h) => h.id === 'hs_test'),
    ).toBe(false);

    // Terrain toggle on/off
    state = applyToggleTerrainCell(state, 'map_bosco_smeraldo', 0, 0, 'rock');
    expect(
      state.maps.find((m) => m.id === 'map_bosco_smeraldo')!.terrain['0_0'],
    ).toBe('rock');
    state = applyToggleTerrainCell(state, 'map_bosco_smeraldo', 0, 0, 'rock');
    expect(
      state.maps.find((m) => m.id === 'map_bosco_smeraldo')!.terrain['0_0'],
    ).toBeUndefined();

    // Fog
    state = applySetFogCells(state, 'map_bosco_smeraldo', ['0_0', '0_1', '0_0'], true);
    const bosco = state.maps.find((m) => m.id === 'map_bosco_smeraldo')!;
    expect(bosco.fogEnabled).toBe(true);
    expect(bosco.fogCells).toEqual(['0_0', '0_1']);

    // Custom scene add/remove
    state = applyUpsertMapScene(
      state,
      {
        ...bosco,
        id: 'map_custom',
        name: 'Grotta',
      },
      { setActive: true },
    );
    expect(state.activeMapId).toBe('map_custom');
    state = applyRemoveMapScene(state, 'map_custom');
    expect(state.maps.some((m) => m.id === 'map_custom')).toBe(false);
    expect(state.activeMapId).toBe('map_borgo_estivo');

    // Ping
    state = applyMapPing(state, 'map_borgo_estivo', 25, 75, 'Master', '#D99B26', 500);
    expect(state.ping?.senderName).toBe('Master');
    expect(state.ping?.x).toBe(25);
  });

  it('round-trips mapState through live room snapshot export/parse/merge', () => {
    const customMapState = applyUpsertMapToken(
      createDefaultRoomMapState(1000),
      'map_borgo_estivo',
      {
        id: 'tok_snap',
        kind: 'trainer',
        name: 'Andrea',
        affiliation: 'ally',
        x: 24,
        y: 38,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 8,
        statuses: [],
      },
    );

    const room: RoomDocument = {
      roomCode: 'PIKA-1234',
      hostId: 'host_1',
      createdAt: 1000,
      updatedAt: 1000,
      defenseMode: 'videogame',
      weather: 'none',
      arena: createEmptyArenaState(),
      wildRoster: [],
      players: {
        host_1: {
          playerId: 'host_1',
          trainerName: 'Master',
          trainerRank: 'starter',
          role: 'master',
          team: [],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'p1',
        },
      },
      liveBattle: createEmptyLiveBattle(1000),
      campaignJournal: createEmptyCampaignJournal(1000),
      mapState: customMapState,
    };

    const json = exportLiveRoomSnapshotJson(room);
    const parsed = parseLiveRoomSnapshotJson(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const merged = mergeSnapshotIntoRoomDoc(
      { ...room, mapState: createDefaultRoomMapState(2000) },
      parsed.snapshot,
      3000,
    );
    expect(
      merged.mapState?.maps
        .find((m) => m.id === 'map_borgo_estivo')!
        .tokens.some((t) => t.id === 'tok_snap'),
    ).toBe(true);
  });

  it('normalizes avatarUrl and applies Master trainerSheetPatch (avatar, HP, Will, statuses, clear)', () => {
    const sheet = normalizeRoomPlayerTrainerSheet({
      avatarUrl: '  data:image/webp;base64,AAAA  ',
      currentHp: 5,
      currentWill: 3,
    });
    expect(sheet?.avatarUrl).toBe('data:image/webp;base64,AAAA');

    const room: RoomDocument = {
      roomCode: 'PIKA-9999',
      hostId: 'host_1',
      createdAt: 1000,
      updatedAt: 1000,
      defenseMode: 'videogame',
      weather: 'none',
      arena: createEmptyArenaState(),
      wildRoster: [],
      players: {
        p1: {
          playerId: 'p1',
          trainerName: 'Andrea',
          trainerRank: 'starter',
          role: 'player',
          team: [],
          trainerSheet: { currentHp: 6, currentWill: 4 },
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init',
        },
      },
      liveBattle: createEmptyLiveBattle(1000),
      campaignJournal: createEmptyCampaignJournal(1000),
    };

    const res1 = applyMasterUpdatePlayerTrainerInRoomDoc(room, 'p1', {
      trainerSheetPatch: {
        avatarUrl: 'data:image/webp;base64,BBBB',
        currentHp: 4,
        currentWill: 2,
        statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      },
    });
    expect(res1.ok).toBe(true);
    expect(res1.updatedEntry?.trainerSheet?.avatarUrl).toBe('data:image/webp;base64,BBBB');
    expect(res1.updatedEntry?.trainerSheet?.currentHp).toBe(4);
    expect(res1.updatedEntry?.trainerSheet?.currentWill).toBe(2);
    expect(res1.updatedEntry?.trainerSheet?.statuses?.[0]?.id).toBe('paralysis');

    const roomAfter: RoomDocument = {
      ...room,
      players: { p1: res1.updatedEntry! },
    };
    const res2 = applyMasterUpdatePlayerTrainerInRoomDoc(roomAfter, 'p1', {
      trainerSheetPatch: { clearAvatarUrl: true },
    });
    expect(res2.ok).toBe(true);
    expect(res2.updatedEntry?.trainerSheet?.avatarUrl).toBeUndefined();
    expect(res2.updatedEntry?.trainerSheet?.currentHp).toBe(4);
  });

  it('resolves live Trainer, Pokemon, and unlinked tokens accurately', () => {
    const mockTrainer: Trainer = {
      name: 'Andrea',
      ageGroup: 'teen',
      rank: 'starter',
      nature: 'Calma',
      concept: 'Esploratore',
      dexterity: 3,
      strength: 2,
      vitality: 2,
      insight: 3,
      throwSkill: 2,
      money: 500,
      badges: 0,
      currentHp: 4,
      currentWill: 3,
      avatarUrl: 'data:image/webp;base64,AVATAR',
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    };

    const mockPokemon: PokemonInstance = {
      instanceId: 'pk_1',
      speciesId: 'pikachu',
      nickname: 'Sparky',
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
      currentHp: 3,
      currentWill: 2,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      trainingPoints: 0,
    };

    const ctx = {
      isRoomLive: false,
      localPlayerId: 'local',
      localTrainer: mockTrainer,
      localTeam: [mockPokemon],
      players: {},
      wildRoster: [],
      npcRoster: [],
      speciesMap: {},
      defenseMode: 'videogame' as const,
    };

    const trainerTok: MapToken = {
      id: 't1',
      kind: 'trainer',
      name: 'Vecchio Nome',
      affiliation: 'ally',
      linkedTrainerPlayerId: 'local',
      x: 50,
      y: 50,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 8,
      statuses: [],
    };
    const rTrainer = resolveTokenLiveSheet(trainerTok, ctx);
    expect(rTrainer.isLinked).toBe(true);
    expect(rTrainer.linkType).toBe('trainer');
    expect(rTrainer.name).toBe('Andrea');
    expect(rTrainer.currentHp).toBe(4);
    expect(rTrainer.currentWill).toBe(3);
    expect(rTrainer.avatarUrl).toBe('data:image/webp;base64,AVATAR');
    expect(rTrainer.statuses).toEqual(['BRU']);

    const pkmnTok: MapToken = {
      ...trainerTok,
      id: 't2',
      kind: 'pokemon',
      linkedTrainerPlayerId: undefined,
      linkedPokemonRefId: 'pk_1',
    };
    const rPkmn = resolveTokenLiveSheet(pkmnTok, ctx);
    expect(rPkmn.isLinked).toBe(true);
    expect(rPkmn.linkType).toBe('pokemon');
    expect(rPkmn.name).toBe('Sparky');
    expect(rPkmn.currentHp).toBe(3);
    expect(rPkmn.currentWill).toBe(2);
    expect(rPkmn.statuses).toEqual(['PAR']);

    const freeTok: MapToken = {
      ...trainerTok,
      id: 't3',
      name: 'Pedina',
      linkedTrainerPlayerId: undefined,
    };
    const rFree = resolveTokenLiveSheet(freeTok, ctx);
    expect(rFree.isLinked).toBe(false);
    expect(rFree.name).toBe('Pedina');
  });

  it('normalizes NPC avatarUrl, resolves NPC trainer & NPC Pokémon tokens, and preserves token aura fields', () => {
    const rawNpc: NpcTrainer = {
      id: 'npc_brock',
      name: 'Brock',
      title: 'Capopalestra',
      rank: 'standard',
      avatarUrl: '  data:image/webp;base64,BROCK  ',
      team: [
        {
          instanceId: 'onix_1',
          speciesId: 'onix',
          nickname: 'Onix (Brock)',
          rank: 'standard',
          nature: 'Cauta',
          abilityId: 'rock-head',
          happiness: 2,
          loyalty: 2,
          attributes: {
            strength: 3,
            dexterity: 2,
            vitality: 3,
            special: 1,
            insight: 2,
          },
          socialAttributes: { tough: 3, cool: 2, beauty: 1, cute: 1, clever: 2 },
          skills: {},
          knownMoveIds: [],
          currentHp: 5,
          currentWill: 3,
          statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
          trainingPoints: 0,
        },
      ],
    };

    const [normNpc] = normalizeNpcRoster([rawNpc]);
    expect(normNpc.avatarUrl).toBe('data:image/webp;base64,BROCK');

    const ctx = {
      isRoomLive: true,
      localPlayerId: 'local',
      localTrainer: {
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
        money: 0,
        badges: 0,
      } as Trainer,
      localTeam: [],
      players: {},
      wildRoster: [],
      npcRoster: [normNpc],
      speciesMap: {},
      defenseMode: 'videogame' as const,
    };

    const npcTok: MapToken = {
      id: 'tok_npc',
      kind: 'npc',
      name: 'Old Brock',
      affiliation: 'npc',
      linkedNpcId: 'npc_brock',
      x: 40,
      y: 40,
      size: 1.5,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 8,
      statuses: [],
      auraRadiusCells: 2,
      auraColor: '#267D73',
    };
    const rNpc = resolveTokenLiveSheet(npcTok, ctx);
    expect(rNpc.isLinked).toBe(true);
    expect(rNpc.linkType).toBe('npc');
    expect(rNpc.avatarUrl).toBe('data:image/webp;base64,BROCK');

    const npcPkmnTok: MapToken = {
      ...npcTok,
      id: 'tok_onix',
      kind: 'pokemon',
      affiliation: 'enemy',
      linkedNpcId: undefined,
      linkedPokemonRefId: 'npc:npc_brock:onix_1',
    };
    const rNpcPkmn = resolveTokenLiveSheet(npcPkmnTok, ctx);
    expect(rNpcPkmn.isLinked).toBe(true);
    expect(rNpcPkmn.linkType).toBe('pokemon');
    expect(rNpcPkmn.name).toBe('Onix (Brock)');
    expect(rNpcPkmn.ownerName).toBe('Brock');
    expect(rNpcPkmn.currentHp).toBe(5);
    expect(rNpcPkmn.currentWill).toBe(3);
    expect(rNpcPkmn.statuses).toEqual(['BRU']);

    const normMap = normalizeRoomMapState(
      applyUpsertMapToken(createDefaultRoomMapState(10), 'map_bosco_smeraldo', npcTok),
    );
    const savedTok = normMap.maps
      .find((m) => m.id === 'map_bosco_smeraldo')!
      .tokens.find((t) => t.id === 'tok_npc')!;
    expect(savedTok.auraRadiusCells).toBe(2);
    expect(savedTok.auraColor).toBe('#267D73');
  });
});
