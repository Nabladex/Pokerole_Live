import { describe, expect, it } from 'vitest';
import {
  applyAdvanceMapTurn,
  applyClearMapTokens,
  applyGuardedPlayerPingMutation,
  applyMapPing,
  applyMasterUpdatePlayerTrainerInRoomDoc,
  applyMoveMapToken,
  applyPatchMapScene,
  applyPatchMapToken,
  applyRemoveMapHotspot,
  applyRemoveMapScene,
  applyRemoveMapToken,
  applyResetMapTurns,
  applySetActiveMap,
  applySetActiveMapTurn,
  applyStepMapTurnBackward,
  applyPatchFogCells,
  applySetFogCells,
  applySetFogEnabled,
  applyToggleFogCell,
  applyToggleTerrainCell,
  applyUpsertMapHotspot,
  applyUpsertMapScene,
  applyUpsertMapToken,
  applyUpsertMapTokensBatch,
  cellKey,
  clampGridCols,
  clampGridRows,
  clampPercent,
  columnIndexToLabel,
  createDefaultRoomMapState,
  createEmptyArenaState,
  createEmptyCampaignJournal,
  createEmptyLiveBattle,
  exportLiveRoomSnapshotJson,
  findSpreadTokenPosition,
  formatCoordLabel,
  generateMapEntityId,
  getSortedInitiativeTokens,
  getVisibleMapHotspots,
  getVisibleMapTokens,
  getVisibleSortedInitiativeTokens,
  isMapHotspotVisibleToViewer,
  isMapTokenVisibleToViewer,
  isPointCoveredByFog,
  isPositionFogged,
  mergeSnapshotIntoRoomDoc,
  normalizeNpcRoster,
  normalizeRoomMapState,
  normalizeRoomPlayerTrainerSheet,
  parseLiveRoomSnapshotJson,
  resolveActiveTurnDisplay,
  shouldMaskMapTokenDetails,
  snapPercentToGrid,
  MapAuthorizationError,
  validateAndApplyPlayerTokenMutation,
  type MapMutationActor,
  type RoomDocument,
} from './index';
import { applyAuthorizedRoomMapAction } from '../roomService';
import { resolveTokenLiveSheet } from '../../components/map/tokenSheetResolver';
import type { MapHotspot, MapToken, NpcTrainer, PokemonInstance, Trainer } from '../../types';
import { normalizeToken } from './map';
import {
  MAX_COMBAT_ROUND,
  MAX_INITIATIVE_VALUE,
  MAX_MAP_TOKEN_HP,
  MAX_MAP_TOKEN_WILL,
  MIN_INITIATIVE_VALUE,
} from './numericGuards';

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

  it('hides fog-covered and hiddenFromPlayers tokens and hotspots for non-Master viewers while keeping Master visibility', () => {
    let state = createDefaultRoomMapState(100);
    const mapId = 'map_bosco_smeraldo';
    const fogCell = snapPercentToGrid(25, 25, 12, 8);
    const fogKey = cellKey(fogCell.col, fogCell.row);
    state = applySetFogCells(state, mapId, [fogKey], true, 101);

    const visibleToken: MapToken = {
      id: 'tok_vis',
      kind: 'pokemon',
      name: 'Pikachu',
      affiliation: 'ally',
      ownerPlayerId: 'player-1',
      x: 75,
      y: 75,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 10,
      statuses: [],
    };
    const foggedToken: MapToken = {
      ...visibleToken,
      id: 'tok_fog',
      name: 'Gengar',
      affiliation: 'enemy',
      ownerPlayerId: undefined,
      x: 25,
      y: 25,
      initiative: 15,
    };
    const hiddenToken: MapToken = {
      ...visibleToken,
      id: 'tok_hid',
      name: 'Zoroark',
      affiliation: 'enemy',
      ownerPlayerId: undefined,
      x: 80,
      y: 80,
      initiative: 18,
      hiddenFromPlayers: true,
    };
    state = applyUpsertMapToken(state, mapId, visibleToken, 102);
    state = applyUpsertMapToken(state, mapId, foggedToken, 103);
    state = applyUpsertMapToken(state, mapId, hiddenToken, 104);

    const foggedHotspot: MapHotspot = {
      id: 'hs_fog',
      label: 'Trappola Nascosta',
      kind: 'info',
      x: 25,
      y: 25,
    };
    const hiddenHotspot: MapHotspot = {
      id: 'hs_hid',
      label: 'Passaggio Segreto',
      kind: 'info',
      x: 80,
      y: 80,
      hiddenFromPlayers: true,
    };
    state = applyUpsertMapHotspot(state, mapId, foggedHotspot, 105);
    state = applyUpsertMapHotspot(state, mapId, hiddenHotspot, 106);

    const scene = state.maps.find((m) => m.id === mapId)!;
    expect(isPointCoveredByFog(25, 25, scene)).toBe(true);
    expect(isPointCoveredByFog(75, 75, scene)).toBe(false);

    // Non-Master player cannot see fog-covered or hiddenFromPlayers entities
    expect(isMapTokenVisibleToViewer(visibleToken, scene, false)).toBe(true);
    expect(isMapTokenVisibleToViewer(foggedToken, scene, false)).toBe(false);
    expect(isMapTokenVisibleToViewer(hiddenToken, scene, false)).toBe(false);
    expect(getVisibleMapTokens(scene, false).map((t) => t.id)).toEqual(['tok_vis']);
    expect(getVisibleSortedInitiativeTokens(scene, false).map((t) => t.id)).toEqual([
      'tok_vis',
    ]);

    expect(isMapHotspotVisibleToViewer(foggedHotspot, scene, false)).toBe(false);
    expect(isMapHotspotVisibleToViewer(hiddenHotspot, scene, false)).toBe(false);
    expect(getVisibleMapHotspots(scene, false).map((h) => h.id)).toEqual([
      'hs_bosco_uscita',
    ]);

    // Master retains full visibility
    expect(getVisibleMapTokens(scene, true).map((t) => t.id)).toEqual([
      'tok_vis',
      'tok_fog',
      'tok_hid',
    ]);
    expect(getVisibleSortedInitiativeTokens(scene, true).map((t) => t.id)).toEqual([
      'tok_hid',
      'tok_fog',
      'tok_vis',
    ]);
    expect(getVisibleMapHotspots(scene, true).map((h) => h.id)).toContain('hs_fog');
    expect(getVisibleMapHotspots(scene, true).map((h) => h.id)).toContain('hs_hid');

    // Disabling fog reveals fog-covered entities but keeps hiddenFromPlayers hidden
    const unfoggedScene = { ...scene, fogEnabled: false };
    expect(isMapTokenVisibleToViewer(foggedToken, unfoggedScene, false)).toBe(true);
    expect(isMapTokenVisibleToViewer(hiddenToken, unfoggedScene, false)).toBe(false);
    expect(isMapHotspotVisibleToViewer(foggedHotspot, unfoggedScene, false)).toBe(true);
    expect(isMapHotspotVisibleToViewer(hiddenHotspot, unfoggedScene, false)).toBe(false);
  });

  it('masks active turn labels for hidden or fog-covered tokens and masks enemy details when hideEnemyDetails is active', () => {
    let state = createDefaultRoomMapState(200);
    const mapId = 'map_bosco_smeraldo';
    const fogCell = snapPercentToGrid(20, 20, 12, 8);
    state = applySetFogCells(state, mapId, [cellKey(fogCell.col, fogCell.row)], true);
    const scene = state.maps.find((m) => m.id === mapId)!;

    const visibleEnemy: MapToken = {
      id: 'tok_e1',
      kind: 'pokemon',
      name: 'Houndoom',
      affiliation: 'enemy',
      x: 70,
      y: 70,
      size: 1,
      currentHp: 5,
      maxHp: 8,
      movementCells: 4,
      initiative: 12,
      statuses: [],
    };
    const hiddenEnemy: MapToken = {
      ...visibleEnemy,
      id: 'tok_e2',
      name: 'Absol',
      hiddenFromPlayers: true,
    };
    const foggedEnemy: MapToken = {
      ...visibleEnemy,
      id: 'tok_e3',
      name: 'Umbreon',
      x: 20,
      y: 20,
    };
    const allyToken: MapToken = {
      ...visibleEnemy,
      id: 'tok_a1',
      name: 'Eevee',
      affiliation: 'ally',
    };

    // Active turn masking
    expect(resolveActiveTurnDisplay(null, scene, false)).toEqual({
      visible: false,
      label: '—',
      isMasked: false,
    });
    expect(resolveActiveTurnDisplay(visibleEnemy, scene, false)).toEqual({
      visible: true,
      label: 'Houndoom',
      isMasked: false,
    });
    expect(resolveActiveTurnDisplay(hiddenEnemy, scene, false)).toEqual({
      visible: false,
      label: '??? (Nascosto)',
      isMasked: true,
    });
    expect(resolveActiveTurnDisplay(foggedEnemy, scene, false)).toEqual({
      visible: false,
      label: '??? (Nascosto)',
      isMasked: true,
    });
    expect(resolveActiveTurnDisplay(hiddenEnemy, scene, true)).toEqual({
      visible: true,
      label: 'Absol',
      isMasked: false,
    });

    // Enemy detail masking
    expect(shouldMaskMapTokenDetails(allyToken, false, true)).toBe(false);
    expect(shouldMaskMapTokenDetails(visibleEnemy, false, true)).toBe(true);
    expect(shouldMaskMapTokenDetails({ affiliation: 'wild' }, false, true)).toBe(true);
    expect(shouldMaskMapTokenDetails({ affiliation: 'npc' }, false, true)).toBe(true);
    expect(shouldMaskMapTokenDetails(visibleEnemy, true, true)).toBe(false);
    expect(shouldMaskMapTokenDetails(visibleEnemy, false, false)).toBe(false);
  });

  it('validates player token ownership, blocks hiddenFromPlayers toggles, and isolates player token/ping mutations', () => {
    const mapId = 'map_bosco_smeraldo';
    let prev = createDefaultRoomMapState(300);
    prev = applySetFogCells(prev, mapId, ['0_0'], true, 301);

    const ownToken: MapToken = {
      id: 'tok_own',
      kind: 'pokemon',
      name: 'Pikachu',
      affiliation: 'ally',
      ownerPlayerId: 'player-1',
      x: 50,
      y: 50,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 10,
      statuses: [],
    };
    const otherToken: MapToken = {
      ...ownToken,
      id: 'tok_other',
      name: 'Charmander',
      ownerPlayerId: 'player-2',
      x: 60,
      y: 60,
    };
    prev = applyUpsertMapToken(prev, mapId, ownToken, 302);
    prev = applyUpsertMapToken(prev, mapId, otherToken, 303);

    // 1) Owned move succeeds and strips unauthorized fog/turn edits from candidate
    const tamperedMove = {
      ...applyMoveMapToken(prev, mapId, 'tok_own', 70, 70, {
        snapOverride: false,
        now: 400,
      }),
      round: 99,
      activeMapId: 'map_borgo_estivo',
    };
    tamperedMove.maps = tamperedMove.maps.map((m) =>
      m.id === mapId ? { ...m, fogEnabled: false, fogCells: [] } : m,
    );
    const moveRes = validateAndApplyPlayerTokenMutation(
      prev,
      tamperedMove,
      mapId,
      'tok_own',
      'player-1',
    );
    expect(moveRes.ok).toBe(true);
    if (moveRes.ok) {
      expect(moveRes.nextState.round).toBe(prev.round);
      expect(moveRes.nextState.activeMapId).toBe(prev.activeMapId);
      const nextScene = moveRes.nextState.maps.find((m) => m.id === mapId)!;
      expect(nextScene.fogEnabled).toBe(true);
      expect(nextScene.fogCells).toEqual(['0_0']);
      expect(nextScene.tokens.find((t) => t.id === 'tok_own')?.x).toBe(70);
      expect(nextScene.tokens.find((t) => t.id === 'tok_other')?.x).toBe(60);
    }

    // 2) Editing another player's token is rejected
    const unownedMove = applyMoveMapToken(prev, mapId, 'tok_other', 10, 10, {
      snapOverride: false,
    });
    const unownedRes = validateAndApplyPlayerTokenMutation(
      prev,
      unownedMove,
      mapId,
      'tok_other',
      'player-1',
    );
    expect(unownedRes.ok).toBe(false);

    // 3) Toggling hiddenFromPlayers on own token is rejected
    const toggleHidden = applyUpsertMapToken(prev, mapId, {
      ...ownToken,
      hiddenFromPlayers: true,
    });
    const hiddenRes = validateAndApplyPlayerTokenMutation(
      prev,
      toggleHidden,
      mapId,
      'tok_own',
      'player-1',
    );
    expect(hiddenRes.ok).toBe(false);

    // 4) Deleting another player's token is rejected; deleting own hidden token is rejected; deleting own visible token succeeds
    const removeOther = applyRemoveMapToken(prev, mapId, 'tok_other');
    expect(
      validateAndApplyPlayerTokenMutation(
        prev,
        removeOther,
        mapId,
        'tok_other',
        'player-1',
      ).ok,
    ).toBe(false);

    const prevWithHiddenOwn = applyUpsertMapToken(prev, mapId, {
      ...ownToken,
      id: 'tok_own_hidden',
      hiddenFromPlayers: true,
    });
    const removeOwnHidden = applyRemoveMapToken(
      prevWithHiddenOwn,
      mapId,
      'tok_own_hidden',
    );
    const removeOwnHiddenRes = validateAndApplyPlayerTokenMutation(
      prevWithHiddenOwn,
      removeOwnHidden,
      mapId,
      'tok_own_hidden',
      'player-1',
    );
    expect(removeOwnHiddenRes.ok).toBe(false);

    const removeOwn = applyRemoveMapToken(prev, mapId, 'tok_own');
    const removeOwnRes = validateAndApplyPlayerTokenMutation(
      prev,
      removeOwn,
      mapId,
      'tok_own',
      'player-1',
    );
    expect(removeOwnRes.ok).toBe(true);

    // 5) Ping guard only updates ping and updatedAt
    const tamperedPing = {
      ...applyMapPing(prev, mapId, 30, 40, 'Ash', '#D99B26', 500),
      round: 42,
      maps: [],
    };
    const safePing = applyGuardedPlayerPingMutation(prev, tamperedPing);
    expect(safePing.ping?.x).toBe(30);
    expect(safePing.round).toBe(prev.round);
    expect(safePing.maps).toBe(prev.maps);
  });

  it('patches scene metadata concurrently via applyPatchMapScene without overwriting fresh tokens, terrain, fog, or hotspots', () => {
    const mapId = 'map_bosco_smeraldo';
    let state = createDefaultRoomMapState(100);
    const token: MapToken = {
      id: 'tok_runner',
      kind: 'pokemon',
      name: 'Jolteon',
      affiliation: 'ally',
      ownerPlayerId: 'player-1',
      x: 10,
      y: 10,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 14,
      statuses: [],
    };
    state = applyUpsertMapToken(state, mapId, token, 101);

    // Concurrent edits land while Master has MapEditorModal open
    state = applyMoveMapToken(state, mapId, 'tok_runner', 72, 64, {
      snapOverride: false,
      now: 110,
    });
    state = applyToggleTerrainCell(state, mapId, 2, 3, 'water', 111);
    state = applyToggleFogCell(state, mapId, 1, 1, 'cover', 112);
    state = applyUpsertMapHotspot(
      state,
      mapId,
      {
        id: 'hs_concurrent',
        label: 'Altare Nascosto',
        kind: 'info',
        x: 40,
        y: 40,
      },
      113,
    );

    // Master saves scene metadata patch (including grid size clamping)
    state = applyPatchMapScene(
      state,
      mapId,
      {
        name: 'Bosco Smeraldo (Notte)',
        showGrid: false,
        snapToGrid: false,
        gridCols: 99,
        gridRows: 2,
        metersPerCell: 2,
      },
      200,
    );

    const updated = state.maps.find((m) => m.id === mapId)!;
    expect(updated.name).toBe('Bosco Smeraldo (Notte)');
    expect(updated.showGrid).toBe(false);
    expect(updated.snapToGrid).toBe(false);
    expect(updated.gridCols).toBe(32);
    expect(updated.gridRows).toBe(4);
    expect(updated.metersPerCell).toBe(2);
    // Concurrent collections remain intact
    expect(updated.tokens.find((t) => t.id === 'tok_runner')).toMatchObject({
      x: 72,
      y: 64,
    });
    expect(updated.terrain['2_3']).toBe('water');
    expect(updated.fogEnabled).toBe(true);
    expect(updated.fogCells).toEqual(['1_1']);
    expect(updated.hotspots.some((h) => h.id === 'hs_concurrent')).toBe(true);

    // Functional updater toggles showGrid against fresh prev
    state = applyPatchMapScene(
      state,
      mapId,
      (scene) => ({ showGrid: !scene.showGrid }),
      205,
    );
    expect(state.maps.find((m) => m.id === mapId)!.showGrid).toBe(true);

    // Unknown mapId is a no-op
    expect(applyPatchMapScene(state, 'map_missing', { name: 'Nope' }, 210)).toBe(
      state,
    );
  });

  it('patches token fields concurrently via applyPatchMapToken, preserves fresh moves, and clamps coordinates and HP', () => {
    const mapId = 'map_bosco_smeraldo';
    let state = createDefaultRoomMapState(100);
    const token: MapToken = {
      id: 'tok_dual',
      kind: 'pokemon',
      name: 'Lucario',
      affiliation: 'ally',
      ownerPlayerId: 'player-1',
      x: 20,
      y: 25,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      currentWill: 4,
      maxWill: 4,
      movementCells: 4,
      initiative: 11,
      statuses: [],
    };
    state = applyUpsertMapToken(state, mapId, token, 101);

    // Player moves token to (82, 48)
    state = applyMoveMapToken(state, mapId, 'tok_dual', 82, 48, {
      snapOverride: false,
      now: 110,
    });

    // Master concurrently patches HP, Will, statuses, initiative, aura, and visibility
    state = applyPatchMapToken(
      state,
      mapId,
      'tok_dual',
      { currentHp: 4, currentWill: 2, initiative: 16 },
      120,
    );
    state = applyPatchMapToken(
      state,
      mapId,
      'tok_dual',
      (prevToken) => ({
        statuses: [...prevToken.statuses, 'PAR'],
        auraRadiusCells: 2,
        auraColor: '#267D73',
        hiddenFromPlayers: !prevToken.hiddenFromPlayers,
      }),
      125,
    );

    const patched = state.maps
      .find((m) => m.id === mapId)!
      .tokens.find((t) => t.id === 'tok_dual')!;
    expect(patched.x).toBe(82);
    expect(patched.y).toBe(48);
    expect(patched.currentHp).toBe(4);
    expect(patched.currentWill).toBe(2);
    expect(patched.initiative).toBe(16);
    expect(patched.statuses).toEqual(['PAR']);
    expect(patched.auraRadiusCells).toBe(2);
    expect(patched.auraColor).toBe('#267D73');
    expect(patched.hiddenFromPlayers).toBe(true);

    // Clamping x, y, currentHp, and maxHp against latest token
    state = applyPatchMapToken(
      state,
      mapId,
      'tok_dual',
      { x: 150, y: -20, currentHp: 99 },
      130,
    );
    const clampedHigh = state.maps
      .find((m) => m.id === mapId)!
      .tokens.find((t) => t.id === 'tok_dual')!;
    expect(clampedHigh.x).toBe(100);
    expect(clampedHigh.y).toBe(0);
    expect(clampedHigh.currentHp).toBe(6);

    state = applyPatchMapToken(
      state,
      mapId,
      'tok_dual',
      { maxHp: 3 },
      135,
    );
    const clampedMax = state.maps
      .find((m) => m.id === mapId)!
      .tokens.find((t) => t.id === 'tok_dual')!;
    expect(clampedMax.maxHp).toBe(3);
    expect(clampedMax.currentHp).toBe(3);

    // Unknown mapId or tokenId returns state unchanged
    expect(
      applyPatchMapToken(state, mapId, 'tok_missing', { currentHp: 1 }, 140),
    ).toBe(state);
    expect(
      applyPatchMapToken(state, 'map_missing', 'tok_dual', { currentHp: 1 }, 140),
    ).toBe(state);
  });

  it('toggles single fog cells via applyToggleFogCell and fog visibility via applySetFogEnabled without dropping fogCells', () => {
    const mapId = 'map_bosco_smeraldo';
    let state = createDefaultRoomMapState(100);

    // Rapid sequential brush strokes accumulate cells and enable fog
    state = applyToggleFogCell(state, mapId, 0, 0, 'cover', 101);
    state = applyToggleFogCell(state, mapId, 0, 1, 'cover', 102);
    state = applyToggleFogCell(state, mapId, 1, 1, 'cover', 103);
    // Duplicate cover does not duplicate entries
    state = applyToggleFogCell(state, mapId, 0, 1, 'cover', 104);

    let scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(true);
    expect(scene.fogCells).toEqual(['0_0', '0_1', '1_1']);

    // Reveal removes only the target cell while keeping fogEnabled true
    state = applyToggleFogCell(state, mapId, 0, 1, 'reveal', 105);
    scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(true);
    expect(scene.fogCells).toEqual(['0_0', '1_1']);

    // Toggling fogEnabled off and back on preserves existing fogCells
    state = applySetFogEnabled(state, mapId, false, 110);
    scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(false);
    expect(scene.fogCells).toEqual(['0_0', '1_1']);

    state = applySetFogEnabled(state, mapId, true, 115);
    scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(true);
    expect(scene.fogCells).toEqual(['0_0', '1_1']);

    // Unknown mapId is a no-op
    expect(applyToggleFogCell(state, 'map_missing', 0, 0, 'cover', 120)).toBe(
      state,
    );
    expect(applySetFogEnabled(state, 'map_missing', false, 121)).toBe(state);
  });

  it('preserves omitted activeTurnTokenId during normalizeRoomMapState and guarded player map mutations', () => {
    const base = createDefaultRoomMapState(500);
    const ownedToken: MapToken = {
      id: 'tok_player_1',
      kind: 'pokemon',
      name: 'Eevee',
      affiliation: 'ally',
      ownerPlayerId: 'plr_1',
      x: 25,
      y: 35,
      size: 1,
      currentHp: 5,
      maxHp: 5,
      movementCells: 4,
      initiative: 8,
      statuses: [],
    };
    const legacyRawWithoutKey = {
      activeMapId: base.activeMapId,
      maps: base.maps.map((scene) =>
        scene.id === base.activeMapId
          ? { ...scene, tokens: [ownedToken] }
          : scene,
      ),
      round: 1,
      ping: null,
      updatedAt: 500,
    };

    const normalizedOmitted = normalizeRoomMapState(legacyRawWithoutKey);
    expect('activeTurnTokenId' in normalizedOmitted).toBe(false);
    expect(normalizedOmitted.activeTurnTokenId).toBeUndefined();

    // Undefined value is also treated as omitted
    const normalizedUndefined = normalizeRoomMapState({
      ...legacyRawWithoutKey,
      activeTurnTokenId: undefined,
    });
    expect('activeTurnTokenId' in normalizedUndefined).toBe(false);

    // Explicit null and string values remain preserved
    const normalizedNull = normalizeRoomMapState({
      ...legacyRawWithoutKey,
      activeTurnTokenId: null,
    });
    expect('activeTurnTokenId' in normalizedNull).toBe(true);
    expect(normalizedNull.activeTurnTokenId).toBeNull();

    const normalizedString = normalizeRoomMapState({
      ...legacyRawWithoutKey,
      activeTurnTokenId: 'tok_player_1',
    });
    expect(normalizedString.activeTurnTokenId).toBe('tok_player_1');

    // Guarded player ping preserves omitted activeTurnTokenId
    const pingCandidate = applyMapPing(
      normalizedOmitted,
      normalizedOmitted.activeMapId,
      50,
      50,
      'Ash',
      '#D99B26',
      600,
    );
    const afterPing = normalizeRoomMapState(
      applyGuardedPlayerPingMutation(normalizedOmitted, pingCandidate),
    );
    expect('activeTurnTokenId' in afterPing).toBe(false);
    expect(afterPing.ping?.senderName).toBe('Ash');

    // Guarded player token move preserves omitted activeTurnTokenId
    const movedCandidate = applyMoveMapToken(
      normalizedOmitted,
      normalizedOmitted.activeMapId,
      'tok_player_1',
      60,
      70,
      { now: 700 },
    );
    const moveRes = validateAndApplyPlayerTokenMutation(
      normalizedOmitted,
      movedCandidate,
      normalizedOmitted.activeMapId,
      'tok_player_1',
      'plr_1',
    );
    expect(moveRes.ok).toBe(true);
    if (moveRes.ok) {
      const afterMove = normalizeRoomMapState(moveRes.nextState);
      expect('activeTurnTokenId' in afterMove).toBe(false);
    }
  });

  it('covers map utility helpers (ID generation, clamping, column labels, initiative sorting)', () => {
    const id = generateMapEntityId('tok');
    expect(id.startsWith('tok_')).toBe(true);

    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(150)).toBe(100);
    expect(clampPercent(42.5)).toBe(42.5);
    expect(clampPercent(NaN)).toBe(50);

    expect(clampGridCols(1)).toBe(4);
    expect(clampGridCols(100)).toBe(32);
    expect(clampGridCols(12)).toBe(12);
    expect(clampGridCols(NaN)).toBe(12);

    expect(clampGridRows(1)).toBe(4);
    expect(clampGridRows(100)).toBe(24);
    expect(clampGridRows(8)).toBe(8);
    expect(clampGridRows(Infinity)).toBe(8);

    expect(columnIndexToLabel(0)).toBe('A');
    expect(columnIndexToLabel(25)).toBe('Z');
    expect(columnIndexToLabel(26)).toBe('AA');

    const baseScene = createDefaultRoomMapState(100).maps[0];
    const sorted = getSortedInitiativeTokens({
      ...baseScene,
      tokens: [
        {
          id: 't1',
          kind: 'pokemon',
          name: 'Bulbasaur',
          affiliation: 'ally',
          x: 10,
          y: 10,
          size: 1,
          currentHp: 6,
          maxHp: 6,
          movementCells: 4,
          initiative: 5,
          statuses: [],
        },
        {
          id: 't2',
          kind: 'pokemon',
          name: 'Pikachu',
          affiliation: 'ally',
          x: 20,
          y: 20,
          size: 1,
          currentHp: 6,
          maxHp: 6,
          movementCells: 4,
          initiative: 12,
          statuses: [],
        },
        {
          id: 't3',
          kind: 'pokemon',
          name: 'Zubat',
          affiliation: 'enemy',
          x: 30,
          y: 30,
          size: 1,
          currentHp: 4,
          maxHp: 4,
          movementCells: 4,
          initiative: 0,
          statuses: [],
        },
      ],
    });
    expect(sorted.map((t) => t.id)).toEqual(['t2', 't1', 't3']);
  });

  it('enforces actor role and token ownership across map mutation helpers', () => {
    const state = createDefaultRoomMapState(1000);
    const mapId = state.activeMapId;
    const scene = state.maps.find((m) => m.id === mapId)!;
    scene.fogEnabled = true;
    scene.fogCells = ['0,0', '0,1', '1,0'];
    scene.tokens = [
      {
        id: 'tok-alice',
        kind: 'pokemon',
        name: 'Eevee',
        affiliation: 'ally',
        ownerPlayerId: 'player-alice',
        x: 20,
        y: 20,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      },
      {
        id: 'tok-bob',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        ownerPlayerId: 'player-bob',
        x: 30,
        y: 30,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 12,
        statuses: [],
      },
    ];

    const bobActor: MapMutationActor = { role: 'player', playerId: 'player-bob' };
    const masterActor: MapMutationActor = { role: 'master', playerId: 'master-1' };

    // Master-only helpers throw MapAuthorizationError for player actor
    expect(() => applySetFogCells(state, mapId, [], false, 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() => applySetFogEnabled(state, mapId, false, 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() => applyToggleFogCell(state, mapId, 0, 0, 'reveal', 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() =>
      applyToggleTerrainCell(state, mapId, 1, 1, 'water', 2000, bobActor),
    ).toThrow(MapAuthorizationError);
    expect(() => applySetActiveMap(state, mapId, 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() => applyRemoveMapScene(state, mapId, 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() => applyAdvanceMapTurn(state, 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() =>
      applyUpsertMapHotspot(
        state,
        mapId,
        { id: 'hs-1', kind: 'info', label: 'Info', x: 10, y: 10 },
        2000,
        bobActor,
      ),
    ).toThrow(MapAuthorizationError);
    expect(() => applyRemoveMapHotspot(state, mapId, 'hs-1', 2000, bobActor)).toThrow(
      MapAuthorizationError,
    );

    // Player actor cannot move, patch, or remove another player's token
    expect(() =>
      applyMoveMapToken(state, mapId, 'tok-alice', 80, 80, { actor: bobActor }),
    ).toThrow(MapAuthorizationError);
    expect(() =>
      applyPatchMapToken(state, mapId, 'tok-alice', { currentHp: 1 }, 2000, bobActor),
    ).toThrow(MapAuthorizationError);
    expect(() =>
      applyRemoveMapToken(state, mapId, 'tok-alice', 2000, bobActor),
    ).toThrow(MapAuthorizationError);

    // Player actor CAN move, patch, and remove own token
    const moved = applyMoveMapToken(state, mapId, 'tok-bob', 45, 55, {
      snapOverride: false,
      actor: bobActor,
    });
    expect(
      moved.maps.find((m) => m.id === mapId)?.tokens.find((t) => t.id === 'tok-bob'),
    ).toMatchObject({ x: 45, y: 55 });

    const patched = applyPatchMapToken(
      moved,
      mapId,
      'tok-bob',
      { currentHp: 4 },
      2001,
      bobActor,
    );
    expect(
      patched.maps.find((m) => m.id === mapId)?.tokens.find((t) => t.id === 'tok-bob')
        ?.currentHp,
    ).toBe(4);

    const removed = applyRemoveMapToken(patched, mapId, 'tok-bob', 2002, bobActor);
    expect(
      removed.maps.find((m) => m.id === mapId)?.tokens.some((t) => t.id === 'tok-bob'),
    ).toBe(false);

    // Master actor can clear fog and remove any token
    const cleared = applySetFogCells(state, mapId, [], false, 2003, masterActor);
    expect(cleared.maps.find((m) => m.id === mapId)?.fogCells).toEqual([]);
    const masterRemoved = applyRemoveMapToken(
      cleared,
      mapId,
      'tok-alice',
      2004,
      masterActor,
    );
    expect(
      masterRemoved.maps
        .find((m) => m.id === mapId)
        ?.tokens.some((t) => t.id === 'tok-alice'),
    ).toBe(false);
  });

  it('checks fogged coordinates via isPositionFogged and respects fogEnabled', () => {
    const baseScene = createDefaultRoomMapState(100).maps.find(
      (m) => m.id === 'map_bosco_smeraldo',
    )!;
    // gridCols = 12, gridRows = 8 -> cell (0,0) is x in [0, 8.33), y in [0, 12.5)
    const foggedScene = {
      ...baseScene,
      fogEnabled: true,
      fogCells: ['0_0', '5_3'],
    };

    expect(isPositionFogged(foggedScene, 4, 6)).toBe(true);
    expect(isPositionFogged(foggedScene, 45, 42)).toBe(true);
    expect(isPositionFogged(foggedScene, 90, 90)).toBe(false);

    // Explicit fogSet override works identically
    const fogSet = new Set(foggedScene.fogCells);
    expect(isPositionFogged(foggedScene, 4, 6, fogSet)).toBe(true);
    expect(isPositionFogged(foggedScene, 90, 90, fogSet)).toBe(false);

    // Returns false whenever fogEnabled is false even if fogCells is populated
    const disabledScene = { ...foggedScene, fogEnabled: false };
    expect(isPositionFogged(disabledScene, 4, 6)).toBe(false);
    expect(isPositionFogged(disabledScene, 45, 42, fogSet)).toBe(false);
  });

  it('batches fog brush cell deltas via applyPatchFogCells without dropping cells and enforces master authorization', () => {
    const mapId = 'map_bosco_smeraldo';
    let state = createDefaultRoomMapState(100);

    // Paint a 10-cell stroke in a single batched delta (with duplicates and an invalid key)
    const strokeAdd = [
      '0_0',
      '1_0',
      '2_0',
      '3_0',
      '4_0',
      '5_0',
      '6_0',
      '7_0',
      '8_0',
      '9_0',
      '2_0',
      'invalid_key',
    ];
    state = applyPatchFogCells(state, mapId, strokeAdd, [], true, 110);
    let scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(true);
    expect(scene.fogCells).toHaveLength(10);
    expect(scene.fogCells).toEqual([
      '0_0',
      '1_0',
      '2_0',
      '3_0',
      '4_0',
      '5_0',
      '6_0',
      '7_0',
      '8_0',
      '9_0',
    ]);

    // Second stroke merges against latest state without overwriting earlier painted cells
    state = applyPatchFogCells(state, mapId, ['9_0', '10_0', '11_0'], [], undefined, 120);
    scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(true);
    expect(scene.fogCells).toHaveLength(12);
    expect(scene.fogCells).toContain('0_0');
    expect(scene.fogCells).toContain('11_0');

    // Reveal stroke removes only the specified cells and preserves all others
    state = applyPatchFogCells(state, mapId, [], ['1_0', '2_0', '3_0'], true, 130);
    scene = state.maps.find((m) => m.id === mapId)!;
    expect(scene.fogEnabled).toBe(true);
    expect(scene.fogCells).toHaveLength(9);
    expect(scene.fogCells).not.toContain('1_0');
    expect(scene.fogCells).not.toContain('2_0');
    expect(scene.fogCells).not.toContain('3_0');
    expect(scene.fogCells).toContain('0_0');
    expect(scene.fogCells).toContain('4_0');

    // Empty delta with undefined fogEnabled is a no-op
    expect(applyPatchFogCells(state, mapId, [], [], undefined, 140)).toBe(state);
    // Redundant cover/reveal or invalid-only keys with unchanged fogEnabled are no-ops
    expect(applyPatchFogCells(state, mapId, ['0_0', '4_0'], [], true, 142)).toBe(state);
    expect(applyPatchFogCells(state, mapId, [], ['1_0', '99_99'], true, 143)).toBe(state);
    expect(applyPatchFogCells(state, mapId, ['bad_key'], [], undefined, 144)).toBe(state);
    // Unknown mapId is a no-op
    expect(applyPatchFogCells(state, 'map_missing', ['0_1'], [], true, 141)).toBe(state);

    // Master-only authorization enforced directly and through applyAuthorizedRoomMapAction
    const playerActor: MapMutationActor = { role: 'player', playerId: 'plr_1' };
    const masterActor: MapMutationActor = { role: 'master', playerId: 'mst_1' };

    expect(() =>
      applyPatchFogCells(state, mapId, [], [], undefined, 150, playerActor),
    ).toThrow(MapAuthorizationError);
    expect(() =>
      applyAuthorizedRoomMapAction(
        state,
        { kind: 'patch_fog_cells', mapId, addKeys: ['0_2'], removeKeys: [], fogEnabled: true },
        playerActor,
        151,
      ),
    ).toThrow(MapAuthorizationError);

    const viaAction = applyAuthorizedRoomMapAction(
      state,
      {
        kind: 'patch_fog_cells',
        mapId,
        addKeys: ['0_2', '1_2'],
        removeKeys: ['0_0'],
        fogEnabled: true,
      },
      masterActor,
      152,
    );
    const updatedScene = viaAction.maps.find((m) => m.id === mapId)!;
    expect(updatedScene.fogCells).toContain('0_2');
    expect(updatedScene.fogCells).toContain('1_2');
    expect(updatedScene.fogCells).not.toContain('0_0');

    const toggledOff = applyAuthorizedRoomMapAction(
      viaAction,
      { kind: 'set_fog_enabled', mapId, fogEnabled: false },
      masterActor,
      153,
    );
    const disabledScene = toggledOff.maps.find((m) => m.id === mapId)!;
    expect(disabledScene.fogEnabled).toBe(false);
    expect(disabledScene.fogCells).toEqual(updatedScene.fogCells);
  });

  it('guards columnIndexToLabel and cellKey against NaN, Infinity, -Infinity, and negative values', () => {
    expect(columnIndexToLabel(Infinity)).toBe('A');
    expect(columnIndexToLabel(-Infinity)).toBe('A');
    expect(columnIndexToLabel(NaN)).toBe('A');
    expect(columnIndexToLabel(-1)).toBe('A');
    expect(columnIndexToLabel(-0.5)).toBe('A');
    expect(columnIndexToLabel(0.9)).toBe('A');
    expect(columnIndexToLabel(25)).toBe('Z');
    expect(columnIndexToLabel(26)).toBe('AA');
    expect(columnIndexToLabel(27)).toBe('AB');
    expect(columnIndexToLabel(701)).toBe('ZZ');
    expect(columnIndexToLabel(702)).toBe('AAA');

    expect(cellKey(NaN, Infinity)).toBe('0_0');
    expect(cellKey(-Infinity, -3)).toBe('0_0');
    expect(cellKey(-0.2, 1.9)).toBe('0_1');
    expect(cellKey(3.7, 4.2)).toBe('3_4');
    expect(cellKey(0, 0)).toBe('0_0');

    // Also verify getSortedInitiativeTokens on undefined scene and tie-breaking
    expect(getSortedInitiativeTokens(undefined)).toEqual([]);
    const baseScene = createDefaultRoomMapState(100).maps[0];
    const tiedSorted = getSortedInitiativeTokens({
      ...baseScene,
      tokens: [
        {
          id: 't_z',
          kind: 'pokemon',
          name: 'Zubat',
          affiliation: 'wild',
          x: 10,
          y: 10,
          size: 1,
          currentHp: 4,
          maxHp: 4,
          movementCells: 4,
          initiative: 10,
          statuses: [],
        },
        {
          id: 't_a',
          kind: 'pokemon',
          name: 'Abra',
          affiliation: 'wild',
          x: 20,
          y: 20,
          size: 1,
          currentHp: 4,
          maxHp: 4,
          movementCells: 4,
          initiative: 10,
          statuses: [],
        },
      ],
    });
    expect(tiedSorted.map((t) => t.id)).toEqual(['t_a', 't_z']);
  });

  it('strips malformed and out-of-bounds terrain and fog keys in normalizeRoomMapState using clamped grid bounds', () => {
    const normalized = normalizeRoomMapState({
      activeMapId: 'map_test',
      round: NaN,
      maps: [
        {
          id: 'map_test',
          name: 'Scena Test',
          mode: 'tactical',
          backgroundKind: 'preset',
          presetId: 'blank-grid',
          gridCols: 12,
          gridRows: 8,
          aspectRatio: Infinity,
          metersPerCell: NaN,
          terrain: {
            NaN_Infinity: 'rock',
            '-1_0': 'tree',
            '99_99': 'water',
            '12_0': 'rock',
            '0_8': 'tree',
            '1_1': 'tree',
            '2_2': 'invalid-kind',
          },
          fogEnabled: true,
          fogCells: ['bad', '99_99', '-1_0', '12_0', '0_8', '0_0', '0_0'],
          tokens: [],
          hotspots: [],
          updatedAt: 100,
        },
        {
          id: 'map_clamped',
          name: 'Griglia Ridotta',
          mode: 'tactical',
          backgroundKind: 'preset',
          presetId: 'blank-grid',
          gridCols: 2, // clamps to 4 (0..3)
          gridRows: 100, // clamps to 24 (0..23)
          terrain: {
            '3_23': 'rock',
            '4_0': 'rock',
            '0_24': 'water',
          },
          fogEnabled: true,
          fogCells: ['3_23', '4_0', '0_24'],
          tokens: [],
          hotspots: [],
          updatedAt: 100,
        },
      ],
    });

    expect(normalized.round).toBe(1);
    const scene = normalized.maps.find((m) => m.id === 'map_test')!;
    expect(scene.terrain).toEqual({ '1_1': 'tree' });
    expect(scene.fogCells).toEqual(['0_0']);
    expect(scene.aspectRatio).toBe(1.5);
    expect(scene.metersPerCell).toBe(1.5);

    const clampedScene = normalized.maps.find((m) => m.id === 'map_clamped')!;
    expect(clampedScene.gridCols).toBe(4);
    expect(clampedScene.gridRows).toBe(24);
    expect(clampedScene.terrain).toEqual({ '3_23': 'rock' });
    expect(clampedScene.fogCells).toEqual(['3_23']);
  });

  it('guards direct map mutators against NaN, Infinity, negative, and out-of-bounds values', () => {
    const mapId = 'map_bosco_smeraldo'; // 12x8
    let state = createDefaultRoomMapState(100);

    // applyToggleTerrainCell ignores non-finite and out-of-bounds coordinates
    expect(applyToggleTerrainCell(state, mapId, NaN, 1, 'rock', 101)).toBe(state);
    expect(applyToggleTerrainCell(state, mapId, 1, Infinity, 'rock', 101)).toBe(state);
    expect(applyToggleTerrainCell(state, mapId, -1, 0, 'rock', 101)).toBe(state);
    expect(applyToggleTerrainCell(state, mapId, 12, 0, 'rock', 101)).toBe(state);
    expect(applyToggleTerrainCell(state, mapId, 0, 8, 'rock', 101)).toBe(state);

    // applyToggleFogCell ignores non-finite and out-of-bounds coordinates
    expect(applyToggleFogCell(state, mapId, NaN, 0, 'cover', 102)).toBe(state);
    expect(applyToggleFogCell(state, mapId, 0, -Infinity, 'cover', 102)).toBe(state);
    expect(applyToggleFogCell(state, mapId, -1, 0, 'cover', 102)).toBe(state);
    expect(applyToggleFogCell(state, mapId, 12, 0, 'cover', 102)).toBe(state);
    expect(applyToggleFogCell(state, mapId, 0, 8, 'cover', 102)).toBe(state);

    // applySetFogCells filters malformed and out-of-bounds keys and deduplicates
    state = applySetFogCells(
      state,
      mapId,
      ['bad', 'NaN_Infinity', '-1_0', '12_0', '0_8', '99_99', '0_0', '11_7', '0_0'],
      true,
      103,
    );
    expect(state.maps.find((m) => m.id === mapId)!.fogCells).toEqual(['0_0', '11_7']);

    // applyPatchFogCells filters out-of-bounds keys in addKeys/removeKeys
    state = applyPatchFogCells(
      state,
      mapId,
      ['1_1', '12_0', '0_8', '99_99', 'bad'],
      ['11_7', '99_99'],
      true,
      104,
    );
    expect(state.maps.find((m) => m.id === mapId)!.fogCells).toEqual(['0_0', '1_1']);

    // applyUpsertMapToken normalizes NaN/Infinity/out-of-bounds token fields directly
    state = applyUpsertMapToken(
      state,
      mapId,
      {
        id: 'tok_malformed',
        kind: 'pokemon',
        name: '  Gengar  ',
        affiliation: 'enemy',
        x: NaN,
        y: Infinity,
        size: 99,
        currentHp: NaN,
        maxHp: Infinity,
        maxWill: 3,
        currentWill: 99,
        movementCells: 999,
        initiative: NaN,
        statuses: ['BRU', ''],
        auraRadiusCells: 99,
        auraColor: '  #FF0000  ',
      },
      105,
    );
    const savedTok = state.maps
      .find((m) => m.id === mapId)!
      .tokens.find((t) => t.id === 'tok_malformed')!;
    expect(savedTok.name).toBe('Gengar');
    expect(savedTok.x).toBe(50);
    expect(savedTok.y).toBe(50);
    expect(savedTok.size).toBe(3);
    expect(savedTok.maxHp).toBe(6);
    expect(savedTok.currentHp).toBe(6);
    expect(savedTok.maxWill).toBe(3);
    expect(savedTok.currentWill).toBe(3);
    expect(savedTok.movementCells).toBe(20);
    expect(savedTok.initiative).toBe(10);
    expect(savedTok.statuses).toEqual(['BRU']);
    expect(savedTok.auraRadiusCells).toBe(10);
    expect(savedTok.auraColor).toBe('#FF0000');

    // Blank token id/name is ignored
    expect(
      applyUpsertMapToken(state, mapId, { ...savedTok, id: '   ' }, 106),
    ).toBe(state);

    // applyPatchMapToken clamps malformed patched fields via normalizeToken
    state = applyPatchMapToken(
      state,
      mapId,
      'tok_malformed',
      {
        currentHp: NaN,
        maxHp: -5,
        size: 0.1,
        movementCells: 0,
        initiative: Infinity,
        auraRadiusCells: 0.1,
      },
      107,
    );
    const patchedTok = state.maps
      .find((m) => m.id === mapId)!
      .tokens.find((t) => t.id === 'tok_malformed')!;
    expect(patchedTok.maxHp).toBe(1);
    expect(patchedTok.currentHp).toBe(1);
    expect(patchedTok.size).toBe(0.6);
    expect(patchedTok.movementCells).toBe(1);
    expect(patchedTok.initiative).toBe(10);
    expect(patchedTok.auraRadiusCells).toBe(0.5);

    // applyUpsertMapScene normalizes scene dimensions, ratios, terrain, fogCells, and tokens
    const baseScene = state.maps.find((m) => m.id === mapId)!;
    state = applyUpsertMapScene(
      state,
      {
        ...baseScene,
        id: 'map_norm',
        name: '  Arena Clamped  ',
        gridCols: 99,
        gridRows: 1,
        aspectRatio: NaN,
        metersPerCell: Infinity,
        terrain: {
          '0_0': 'rock',
          '31_3': 'water',
          '32_0': 'tree',
          '0_4': 'tree',
          NaN_Infinity: 'rock',
        },
        fogCells: ['0_0', '32_0', '0_4', 'bad', '0_0'],
        tokens: [
          {
            ...savedTok,
            id: 'tok_nested',
            currentHp: Infinity,
            maxHp: 0,
            size: -10,
          },
        ],
      },
      { setActive: true, now: 108 },
    );
    const upsertedScene = state.maps.find((m) => m.id === 'map_norm')!;
    expect(upsertedScene.name).toBe('Arena Clamped');
    expect(upsertedScene.gridCols).toBe(32);
    expect(upsertedScene.gridRows).toBe(4);
    expect(upsertedScene.aspectRatio).toBe(8);
    expect(upsertedScene.metersPerCell).toBe(1.5);
    expect(upsertedScene.terrain).toEqual({ '0_0': 'rock', '31_3': 'water' });
    expect(upsertedScene.fogCells).toEqual(['0_0']);
    expect(upsertedScene.tokens[0].maxHp).toBe(1);
    expect(upsertedScene.tokens[0].currentHp).toBe(1);
    expect(upsertedScene.tokens[0].size).toBe(0.6);

    // Blank scene id/name is ignored
    expect(
      applyUpsertMapScene(state, { ...upsertedScene, name: '   ' }, { now: 109 }),
    ).toBe(state);

    // applyPatchMapScene clamps non-finite/out-of-bounds aspectRatio and metersPerCell
    state = applyPatchMapScene(
      state,
      'map_norm',
      { aspectRatio: 99, metersPerCell: 0.01 },
      110,
    );
    const patchedScene = state.maps.find((m) => m.id === 'map_norm')!;
    expect(patchedScene.aspectRatio).toBe(3);
    expect(patchedScene.metersPerCell).toBe(0.5);

    // applyAdvanceMapTurn coerces NaN, Infinity, and sub-1 rounds to 1 before advancing
    const twoTokenState = applyUpsertMapToken(
      state,
      'map_norm',
      { ...savedTok, id: 'tok_second', name: 'Alakazam', initiative: 20 },
      111,
    );
    const nanRoundInit = applyAdvanceMapTurn(
      { ...twoTokenState, activeTurnTokenId: null, round: NaN },
      112,
    );
    expect(nanRoundInit.round).toBe(1);
    expect(nanRoundInit.activeTurnTokenId).toBe('tok_second');

    const nanRoundNext = applyAdvanceMapTurn(
      { ...nanRoundInit, round: NaN },
      113,
    );
    expect(nanRoundNext.round).toBe(1);
    expect(nanRoundNext.activeTurnTokenId).toBe('tok_nested');

    const nanRoundWrap = applyAdvanceMapTurn(
      { ...nanRoundNext, round: NaN },
      114,
    );
    expect(nanRoundWrap.round).toBe(2);
    expect(nanRoundWrap.activeTurnTokenId).toBe('tok_second');

    const infRoundWrap = applyAdvanceMapTurn(
      { ...nanRoundNext, round: Infinity },
      115,
    );
    expect(infRoundWrap.round).toBe(2);

    const negRoundWrap = applyAdvanceMapTurn(
      { ...nanRoundNext, round: -5 },
      116,
    );
    expect(negRoundWrap.round).toBe(2);
  });

  it('enforces Master-only token and link ownership guards for player mutations in map helpers', () => {
    let state = createDefaultRoomMapState(1000);
    const mapId = state.activeMapId;
    const playerActor = { role: 'player' as const, playerId: 'player-1' };
    const masterActor = { role: 'master' as const, playerId: 'master-1' };
    const ownToken: MapToken = {
      id: 'tok_own_guard',
      kind: 'pokemon',
      name: 'Pikachu',
      affiliation: 'ally',
      ownerPlayerId: 'player-1',
      x: 30,
      y: 30,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 10,
      statuses: [],
    };
    state = applyUpsertMapToken(state, mapId, ownToken, 1001, playerActor);

    // 1) validateAndApplyPlayerTokenMutation rejects Master-only kind/affiliation on update & create
    for (const escalation of [
      { kind: 'npc' as const },
      { kind: 'marker' as const },
      { affiliation: 'enemy' as const },
      { affiliation: 'npc' as const },
      { linkedNpcId: 'npc_boss_1' },
      { linkedTrainerPlayerId: 'player-2' },
      { linkedTrainerPlayerId: 'local' },
      { linkedPokemonRefId: 'wild:boss_1' },
      { linkedPokemonRefId: 'npc:npc_1:mon_1' },
      { linkedPokemonRefId: 'player-2:mon_2' },
      { linkedPokemonRefId: 'local:mon_1' },
      { linkedPokemonRefId: 'player-1:' },
    ]) {
      const updatedCandidate = applyUpsertMapToken(
        state,
        mapId,
        { ...ownToken, ...escalation },
        1010,
      );
      expect(
        validateAndApplyPlayerTokenMutation(
          state,
          updatedCandidate,
          mapId,
          ownToken.id,
          'player-1',
        ).ok,
      ).toBe(false);

      const createdCandidate = applyUpsertMapToken(
        state,
        mapId,
        { ...ownToken, id: 'tok_new_guard', ...escalation },
        1011,
      );
      expect(
        validateAndApplyPlayerTokenMutation(
          state,
          createdCandidate,
          mapId,
          'tok_new_guard',
          'player-1',
        ).ok,
      ).toBe(false);
    }

    // Optional isPokemonOwned callback rejects unowned Pokemon refIds and allows owned ones
    const unownedMonCandidate = applyUpsertMapToken(
      state,
      mapId,
      { ...ownToken, linkedPokemonRefId: 'player-1:mon_missing' },
      1012,
    );
    expect(
      validateAndApplyPlayerTokenMutation(
        state,
        unownedMonCandidate,
        mapId,
        ownToken.id,
        'player-1',
        { isPokemonOwned: (refId) => refId === 'player-1:mon_1' },
      ).ok,
    ).toBe(false);

    const ownedLinksCandidate = applyUpsertMapToken(
      state,
      mapId,
      {
        ...ownToken,
        linkedTrainerPlayerId: 'player-1',
        linkedPokemonRefId: 'player-1:mon_1',
      },
      1013,
    );
    expect(
      validateAndApplyPlayerTokenMutation(
        state,
        ownedLinksCandidate,
        mapId,
        ownToken.id,
        'player-1',
        { isPokemonOwned: (refId) => refId === 'player-1:mon_1' },
      ).ok,
    ).toBe(true);

    // 2) applyPatchMapToken & applyUpsertMapToken enforce isMasterOnlyToken and link ownership for players
    for (const forbiddenPatch of [
      { kind: 'npc' as const },
      { kind: 'marker' as const },
      { affiliation: 'enemy' as const },
      { affiliation: 'npc' as const },
      { linkedNpcId: 'npc_boss_1' },
      { linkedTrainerPlayerId: 'player-2' },
      { linkedTrainerPlayerId: 'local' },
      { linkedPokemonRefId: 'wild:boss_1' },
      { linkedPokemonRefId: 'npc:npc_1:mon_1' },
      { linkedPokemonRefId: 'player-2:mon_2' },
    ]) {
      expect(() =>
        applyPatchMapToken(state, mapId, ownToken.id, forbiddenPatch, 1020, playerActor),
      ).toThrow(MapAuthorizationError);
      expect(() =>
        applyUpsertMapToken(
          state,
          mapId,
          { ...ownToken, ...forbiddenPatch },
          1021,
          playerActor,
        ),
      ).toThrow(MapAuthorizationError);
      expect(() =>
        applyUpsertMapToken(
          state,
          mapId,
          { ...ownToken, id: 'tok_new_forbidden', ...forbiddenPatch },
          1022,
          playerActor,
        ),
      ).toThrow(MapAuthorizationError);
    }

    // Legitimate own links succeed for player actor
    const validPlayerPatched = applyPatchMapToken(
      state,
      mapId,
      ownToken.id,
      {
        linkedTrainerPlayerId: 'player-1',
        linkedPokemonRefId: 'player-1:mon_1',
      },
      1025,
      playerActor,
    );
    expect(
      validPlayerPatched.maps
        .find((m) => m.id === mapId)
        ?.tokens.find((t) => t.id === ownToken.id),
    ).toMatchObject({
      linkedTrainerPlayerId: 'player-1',
      linkedPokemonRefId: 'player-1:mon_1',
    });

    // Master actor can still escalate kind/affiliation and attach NPC/enemy links
    const masterPatched = applyPatchMapToken(
      state,
      mapId,
      ownToken.id,
      {
        kind: 'npc',
        affiliation: 'enemy',
        linkedNpcId: 'npc_boss_1',
      },
      1030,
      masterActor,
    );
    expect(
      masterPatched.maps
        .find((m) => m.id === mapId)
        ?.tokens.find((t) => t.id === ownToken.id),
    ).toMatchObject({
      kind: 'npc',
      affiliation: 'enemy',
      linkedNpcId: 'npc_boss_1',
    });
  });

  it('clamps extreme positive, negative, and fractional token maxHp, maxWill, initiative, and map round while preserving valid high-rank values', () => {
    const extremeHigh = normalizeToken({
      id: 'tok_extreme_high',
      kind: 'pokemon',
      name: 'Eternatus',
      affiliation: 'enemy',
      maxHp: 1e9,
      currentHp: 5e8,
      maxWill: 5000.7,
      currentWill: 4000.9,
      initiative: 999999.4,
    });
    expect(extremeHigh?.maxHp).toBe(MAX_MAP_TOKEN_HP);
    expect(extremeHigh?.currentHp).toBe(MAX_MAP_TOKEN_HP);
    expect(extremeHigh?.maxWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(extremeHigh?.currentWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(extremeHigh?.initiative).toBe(MAX_INITIATIVE_VALUE);

    const extremeLow = normalizeToken({
      id: 'tok_extreme_low',
      kind: 'pokemon',
      name: 'Shuckle',
      affiliation: 'ally',
      maxHp: -50,
      currentHp: -10,
      maxWill: 1000,
      currentWill: -3,
      initiative: -99999.8,
    });
    expect(extremeLow?.maxHp).toBe(1);
    expect(extremeLow?.currentHp).toBe(0);
    expect(extremeLow?.maxWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(extremeLow?.currentWill).toBe(0);
    expect(extremeLow?.initiative).toBe(MIN_INITIATIVE_VALUE);

    const validHighRank = normalizeToken({
      id: 'tok_valid_dynamax',
      kind: 'pokemon',
      name: 'Dynamax Charizard',
      affiliation: 'ally',
      maxHp: 320,
      currentHp: 280,
      maxWill: 18,
      currentWill: 12,
      initiative: -12,
    });
    expect(validHighRank?.maxHp).toBe(320);
    expect(validHighRank?.currentHp).toBe(280);
    expect(validHighRank?.maxWill).toBe(18);
    expect(validHighRank?.currentWill).toBe(12);
    expect(validHighRank?.initiative).toBe(-12);

    // Upsert and patch paths preserve invariants currentHp <= maxHp and currentWill <= maxWill
    let state = createDefaultRoomMapState(2000);
    const mapId = state.activeMapId;
    state = applyUpsertMapToken(
      state,
      mapId,
      {
        id: 'tok_clamped_upsert',
        kind: 'pokemon',
        name: 'Boss',
        affiliation: 'enemy',
        x: 50,
        y: 50,
        size: 2,
        maxHp: 50000,
        currentHp: 49999,
        maxWill: 500,
        currentWill: 450,
        movementCells: 6,
        initiative: 50000,
        statuses: [],
      },
      2001,
    );
    const upserted = state.maps
      .find((m) => m.id === mapId)
      ?.tokens.find((t) => t.id === 'tok_clamped_upsert');
    expect(upserted?.maxHp).toBe(MAX_MAP_TOKEN_HP);
    expect(upserted?.currentHp).toBe(MAX_MAP_TOKEN_HP);
    expect(upserted?.maxWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(upserted?.currentWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(upserted?.initiative).toBe(MAX_INITIATIVE_VALUE);

    state = applyPatchMapToken(
      state,
      mapId,
      'tok_clamped_upsert',
      {
        maxHp: 12000,
        currentHp: 15000,
        maxWill: 250,
        currentWill: 300,
        initiative: -1000,
      },
      2002,
    );
    const patched = state.maps
      .find((m) => m.id === mapId)
      ?.tokens.find((t) => t.id === 'tok_clamped_upsert');
    expect(patched?.maxHp).toBe(MAX_MAP_TOKEN_HP);
    expect(patched?.currentHp).toBe(MAX_MAP_TOKEN_HP);
    expect(patched?.maxWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(patched?.currentWill).toBe(MAX_MAP_TOKEN_WILL);
    expect(patched?.initiative).toBe(MIN_INITIATIVE_VALUE);

    const normalizedMap = normalizeRoomMapState({
      ...state,
      round: 99999,
    });
    expect(normalizedMap.round).toBe(MAX_COMBAT_ROUND);
  });

  it('spreads spawned tokens onto distinct opposing-side cells with zero overlap', () => {
    const state = createDefaultRoomMapState(500);
    const tactical = state.maps.find((m) => m.id === 'map_bosco_smeraldo')!;
    const spawnedAllies: MapToken[] = [];
    for (let i = 0; i < 5; i += 1) {
      const pos = findSpreadTokenPosition(
        { ...tactical, tokens: spawnedAllies },
        'ally',
      );
      expect(pos.x).toBeLessThan(50);
      spawnedAllies.push({
        id: `tok_ally_${i}`,
        kind: 'pokemon',
        name: `Ally ${i}`,
        affiliation: 'ally',
        x: pos.x,
        y: pos.y,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      });
    }
    const allyCoords = new Set(spawnedAllies.map((t) => `${t.x},${t.y}`));
    expect(allyCoords.size).toBe(5);

    const wildPositions: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 3; i += 1) {
      const pos = findSpreadTokenPosition(
        { ...tactical, tokens: spawnedAllies },
        'wild',
        wildPositions,
      );
      expect(pos.x).toBeGreaterThan(50);
      wildPositions.push(pos);
    }
    const allCoords = new Set([
      ...spawnedAllies.map((t) => `${t.x},${t.y}`),
      ...wildPositions.map((p) => `${p.x},${p.y}`),
    ]);
    expect(allCoords.size).toBe(8);
  });

  it('supports atomic batch token upsert and clear-all with Master authorization', () => {
    let state = createDefaultRoomMapState(600);
    const mapId = state.activeMapId;
    const masterActor: MapMutationActor = { role: 'master', playerId: 'm1' };
    const playerActor: MapMutationActor = { role: 'player', playerId: 'p1' };

    const batch: MapToken[] = [
      {
        id: 'tok_b1',
        kind: 'trainer',
        name: 'Red',
        affiliation: 'ally',
        linkedTrainerPlayerId: 'p1',
        x: 20,
        y: 50,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 8,
        statuses: [],
      },
      {
        id: 'tok_b2',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        linkedPokemonRefId: 'p1:pk1',
        x: 28,
        y: 50,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 12,
        statuses: [],
      },
    ];

    expect(() =>
      applyUpsertMapTokensBatch(state, mapId, batch, 601, playerActor),
    ).toThrow(MapAuthorizationError);

    state = applyUpsertMapTokensBatch(state, mapId, batch, 602, masterActor);
    const sceneAfterBatch = state.maps.find((m) => m.id === mapId)!;
    expect(sceneAfterBatch.tokens.map((t) => t.id)).toEqual(['tok_b1', 'tok_b2']);

    state = applySetActiveMapTurn(state, 'tok_b2', 603, masterActor);
    expect(state.activeTurnTokenId).toBe('tok_b2');

    expect(() =>
      applyClearMapTokens(state, mapId, 604, playerActor),
    ).toThrow(MapAuthorizationError);

    state = applyClearMapTokens(state, mapId, 605, masterActor);
    expect(state.maps.find((m) => m.id === mapId)!.tokens).toEqual([]);
    expect(state.activeTurnTokenId).toBeNull();
  });

  it('supports backward turn stepping, direct turn jump, reset round, and hidden-token privacy', () => {
    let state = createDefaultRoomMapState(700);
    const mapId = state.activeMapId;
    const masterActor: MapMutationActor = { role: 'master', playerId: 'm1' };
    const playerActor: MapMutationActor = { role: 'player', playerId: 'p1' };

    state = applyUpsertMapTokensBatch(
      state,
      mapId,
      [
        {
          id: 'tok_fast',
          kind: 'pokemon',
          name: 'Pikachu',
          affiliation: 'ally',
          x: 25,
          y: 50,
          size: 1,
          currentHp: 6,
          maxHp: 6,
          movementCells: 4,
          initiative: 14,
          statuses: [],
        },
        {
          id: 'tok_mid',
          kind: 'pokemon',
          name: 'Gengar',
          affiliation: 'enemy',
          x: 75,
          y: 50,
          size: 1,
          currentHp: 6,
          maxHp: 6,
          movementCells: 4,
          initiative: 11,
          hiddenFromPlayers: true,
          statuses: [],
        },
        {
          id: 'tok_slow',
          kind: 'pokemon',
          name: 'Bulbasaur',
          affiliation: 'ally',
          x: 25,
          y: 62,
          size: 1,
          currentHp: 6,
          maxHp: 6,
          movementCells: 4,
          initiative: 8,
          statuses: [],
        },
      ],
      701,
      masterActor,
    );

    // Advance into round 2
    state = applyAdvanceMapTurn(state, 702, masterActor); // tok_fast, r1
    state = applyAdvanceMapTurn(state, 703, masterActor); // tok_mid, r1
    state = applyAdvanceMapTurn(state, 704, masterActor); // tok_slow, r1
    state = applyAdvanceMapTurn(state, 705, masterActor); // tok_fast, r2
    expect(state.activeTurnTokenId).toBe('tok_fast');
    expect(state.round).toBe(2);

    // Step backward across round boundary -> tok_slow, r1
    state = applyStepMapTurnBackward(state, 706, masterActor);
    expect(state.activeTurnTokenId).toBe('tok_slow');
    expect(state.round).toBe(1);

    // Step backward within round 1 -> tok_mid, r1
    state = applyStepMapTurnBackward(state, 707, masterActor);
    expect(state.activeTurnTokenId).toBe('tok_mid');
    expect(state.round).toBe(1);

    // Hidden token privacy preserved for players
    const activeScene = state.maps.find((m) => m.id === mapId)!;
    const hiddenTok = activeScene.tokens.find((t) => t.id === 'tok_mid')!;
    expect(resolveActiveTurnDisplay(hiddenTok, activeScene, false)).toEqual({
      visible: false,
      label: '??? (Nascosto)',
      isMasked: true,
    });
    expect(resolveActiveTurnDisplay(hiddenTok, activeScene, true)).toEqual({
      visible: true,
      label: 'Gengar',
      isMasked: false,
    });

    // Wrapping past first token in round 1 floors round at 1
    state = applyStepMapTurnBackward(state, 708, masterActor); // tok_fast, r1
    state = applyStepMapTurnBackward(state, 709, masterActor); // tok_slow, r1 (floored)
    expect(state.activeTurnTokenId).toBe('tok_slow');
    expect(state.round).toBe(1);

    // Direct jump preserves round
    state = { ...state, round: 3 };
    state = applySetActiveMapTurn(state, 'tok_mid', 710, masterActor);
    expect(state.activeTurnTokenId).toBe('tok_mid');
    expect(state.round).toBe(3);

    // Non-Master rejected on all turn controls
    expect(() => applyStepMapTurnBackward(state, 711, playerActor)).toThrow(
      MapAuthorizationError,
    );
    expect(() =>
      applySetActiveMapTurn(state, 'tok_fast', 712, playerActor),
    ).toThrow(MapAuthorizationError);
    expect(() => applyResetMapTurns(state, 713, playerActor)).toThrow(
      MapAuthorizationError,
    );

    // Reset round sets round=1 and activeTurnTokenId=null
    state = applyResetMapTurns(state, 714, masterActor);
    expect(state.round).toBe(1);
    expect(state.activeTurnTokenId).toBeNull();
  });
});
