import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  MapPin,
  MousePointer2,
  Plus,
  Radio,
  Ruler,
  Settings,
  SkipForward,
  Trees,
  Upload,
} from 'lucide-react';
import { calculateDerivedStats, calculateTrainerDerivedStats, normalizeTrainer } from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  applyAdvanceMapTurn,
  applyMapPing,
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
  buildSyntheticTrainerFromRoomPlayer,
  cellKey,
  clampPercent,
  createDefaultRoomMapState,
  generateMapEntityId,
  isMapHotspotVisibleToViewer,
  isMapTokenVisibleToViewer,
  normalizeRoomMapState,
  resolveActiveTurnDisplay,
} from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore, type RoomMapMutationScope } from '../store/useRoomStore';
import type {
  MapHotspot,
  MapToken,
  PokemonInstance,
  RoomMapScene,
  RoomMapState,
  TerrainTileKind,
} from '../types';
import {
  MAX_ROOM_IMAGES_BYTES,
  compressMapImageFile,
  estimateDataUrlBytes,
  estimateRoomImagesBytes,
  formatRoomImageBudgetError,
} from '../utils/mapImage';
import {
  MasterPlayerInspectorDialog,
  type MasterInspectorTab,
} from './MasterPlayerInspectorDialog';
import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './ShopBagDialog';
import { HotspotEditorModal } from './map/HotspotEditorModal';
import { HotspotPopover } from './map/HotspotPopover';
import { MapCanvas, type MapToolId } from './map/MapCanvas';
import { MapEditorModal } from './map/MapEditorModal';
import { MapSidebar, type RoomTokenSourcePlayer } from './map/MapSidebar';
import {
  activeStatusesToTokenCodes,
  resolveTokenLiveSheet,
  toggleActiveStatusByTokenCode,
  type ResolvedTokenView,
  type TokenSheetResolveContext,
} from './map/tokenSheetResolver';

interface MapTabProps {
  data: GameData | null;
  onOpenSkillCheck?: (prefill?: { attribute?: string; skill?: string }) => void;
}

const TERRAIN_BRUSHES: Array<{ id: TerrainTileKind; label: string }> = [
  { id: 'tree', label: 'Alberi' },
  { id: 'rock', label: 'Rocce' },
  { id: 'water', label: 'Acqua' },
  { id: 'tall-grass', label: 'Erba Alta' },
  { id: 'wall', label: 'Muro' },
];

export function MapTab({ data, onOpenSkillCheck }: MapTabProps) {
  const quickMapUploadRef = useRef<HTMLInputElement>(null);

  const uiRole = useGameStore((s) => s.uiRole);
  const localMapState = useGameStore((s) => s.mapState);
  const mutateLocalMapState = useGameStore((s) => s.mutateLocalMapState);
  const localTrainer = useGameStore((s) => s.trainer);
  const localTeam = useGameStore((s) => s.team);
  const localWildRoster = useGameStore((s) => s.wildRoster);
  const localNpcRoster = useGameStore((s) => s.npcRoster);
  const saveNpcTrainer = useGameStore((s) => s.saveNpcTrainer);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const updateLocalTrainer = useGameStore((s) => s.updateTrainer);
  const applyLocalPokemonCenterHeal = useGameStore(
    (s) => s.applyLocalPokemonCenterHeal,
  );
  const updateLocalPokemon = useGameStore((s) => s.updatePokemon);

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const roomRole = useRoomStore((s) => s.role);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const playerId = useRoomStore((s) => s.playerId);
  const mutateRoomMapState = useRoomStore((s) => s.mutateRoomMapState);
  const applyRoomPokemonCenterHeal = useRoomStore(
    (s) => s.applyRoomPokemonCenterHeal,
  );
  const updateRoomPokemon = useRoomStore((s) => s.updateRoomPokemon);
  const saveRoomNpcTrainer = useRoomStore((s) => s.saveRoomNpcTrainer);
  const masterUpdateRoomPlayerTrainer = useRoomStore(
    (s) => s.masterUpdateRoomPlayerTrainer,
  );

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting') && roomDoc,
  );
  const isMaster = isRoomLive ? roomRole === 'master' : uiRole === 'master';
  const activeDefenseMode =
    isRoomLive && roomDoc ? roomDoc.defenseMode : defenseMode;

  const roomMapState = roomDoc?.mapState;
  const mapState: RoomMapState = useMemo(() => {
    if (isRoomLive && roomMapState) {
      return normalizeRoomMapState(roomMapState);
    }
    return localMapState
      ? normalizeRoomMapState(localMapState)
      : createDefaultRoomMapState(0);
  }, [isRoomLive, roomMapState, localMapState]);

  const [localViewMapId, setLocalViewMapId] = useState<string | null>(null);
  const effectiveMapId =
    localViewMapId && mapState.maps.some((m) => m.id === localViewMapId)
      ? localViewMapId
      : mapState.activeMapId;
  const activeScene: RoomMapScene =
    mapState.maps.find((m) => m.id === effectiveMapId) ?? mapState.maps[0];

  const [activeTool, setActiveTool] = useState<MapToolId>('select');
  const [terrainBrush, setTerrainBrush] = useState<TerrainTileKind>('tree');
  const [fogBrushMode, setFogBrushMode] = useState<'cover' | 'reveal'>('cover');
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [activeHotspot, setActiveHotspot] = useState<MapHotspot | null>(null);
  const [mapEditorOpen, setMapEditorOpen] = useState(false);
  const [editingMap, setEditingMap] = useState<RoomMapScene | null>(null);
  const [hotspotEditorOpen, setHotspotEditorOpen] = useState(false);
  const [editingHotspot, setEditingHotspot] = useState<MapHotspot | null>(null);
  const [newHotspotCoords, setNewHotspotCoords] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [inspectorState, setInspectorState] = useState<{
    playerId: string;
    tab: MasterInspectorTab;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const commitMapMutation = (
    mutator: (prev: RoomMapState) => RoomMapState,
    scope: RoomMapMutationScope = { kind: 'master' },
  ) => {
    if (isRoomLive) {
      void mutateRoomMapState((prev) => mutator(prev), scope);
    } else {
      mutateLocalMapState(mutator);
    }
  };

  const wildRoster = useMemo(
    () => (isRoomLive ? (roomDoc?.wildRoster ?? []) : localWildRoster),
    [isRoomLive, roomDoc?.wildRoster, localWildRoster],
  );
  const npcRoster = useMemo(
    () => (isRoomLive ? (roomDoc?.npcRoster ?? []) : localNpcRoster),
    [isRoomLive, roomDoc?.npcRoster, localNpcRoster],
  );
  const roomPlayers = useMemo(() => roomDoc?.players ?? {}, [roomDoc?.players]);

  const resolveCtx: TokenSheetResolveContext = useMemo(
    () => ({
      isRoomLive,
      localPlayerId: playerId || 'local',
      localTrainer,
      localTeam,
      players: roomPlayers,
      wildRoster,
      npcRoster,
      speciesMap: data?.speciesMap ?? {},
      defenseMode: activeDefenseMode,
    }),
    [
      isRoomLive,
      playerId,
      localTrainer,
      localTeam,
      roomPlayers,
      wildRoster,
      npcRoster,
      data?.speciesMap,
      activeDefenseMode,
    ],
  );

  const resolvedById = useMemo(() => {
    const map: Record<string, ResolvedTokenView> = {};
    for (const token of activeScene.tokens) {
      map[token.id] = resolveTokenLiveSheet(token, resolveCtx);
    }
    return map;
  }, [activeScene.tokens, resolveCtx]);

  const hideEnemyDetails = Boolean(isRoomLive && roomDoc?.hideEnemyDetails);
  const activeFogSet = useMemo(
    () => new Set(activeScene.fogCells),
    [activeScene.fogCells],
  );

  const selectedToken = useMemo(() => {
    const token = activeScene.tokens.find((t) => t.id === selectedTokenId) ?? null;
    if (!token) return null;
    return isMapTokenVisibleToViewer(token, activeScene, isMaster, activeFogSet)
      ? token
      : null;
  }, [activeScene, activeFogSet, isMaster, selectedTokenId]);

  const visibleActiveHotspot = useMemo(() => {
    if (!activeHotspot) return null;
    const latest = activeScene.hotspots.find((h) => h.id === activeHotspot.id);
    if (!latest) return null;
    return isMapHotspotVisibleToViewer(latest, activeScene, isMaster, activeFogSet)
      ? latest
      : null;
  }, [activeHotspot, activeScene, activeFogSet, isMaster]);

  const activeTurnToken = useMemo(
    () =>
      mapState.activeTurnTokenId
        ? activeScene.tokens.find((t) => t.id === mapState.activeTurnTokenId) ?? null
        : null,
    [activeScene.tokens, mapState.activeTurnTokenId],
  );

  const activeTurnDisplay = useMemo(
    () =>
      resolveActiveTurnDisplay(
        activeTurnToken,
        activeScene,
        isMaster,
        activeTurnToken ? resolvedById[activeTurnToken.id]?.name : undefined,
        activeFogSet,
      ),
    [activeTurnToken, activeScene, isMaster, resolvedById, activeFogSet],
  );

  const isMasterViewingHiddenTurn = Boolean(
    isMaster &&
      activeTurnToken &&
      !isMapTokenVisibleToViewer(activeTurnToken, activeScene, false, activeFogSet),
  );

  const playersForLibrary: RoomTokenSourcePlayer[] = useMemo(() => {
    if (isRoomLive && roomDoc) {
      const all = Object.values(roomDoc.players ?? {});
      const list = isMaster ? all : all.filter((p) => p.playerId === playerId);
      return list.map((p) => {
        const syn = buildSyntheticTrainerFromRoomPlayer(p);
        const derived = calculateTrainerDerivedStats(syn);
        return {
          playerId: p.playerId,
          trainerName: p.trainerName,
          team: p.team ?? [],
          hp: syn.currentHp ?? derived.maxHp,
          will: syn.currentWill ?? derived.maxWill,
          avatarUrl: p.trainerSheet?.avatarUrl,
        };
      });
    }
    const nt = normalizeTrainer(localTrainer);
    const derived = calculateTrainerDerivedStats(nt);
    return [
      {
        playerId: playerId || 'local',
        trainerName: nt.name || 'Allenatore',
        team: localTeam,
        hp: nt.currentHp ?? derived.maxHp,
        will: nt.currentWill ?? derived.maxWill,
        avatarUrl: nt.avatarUrl,
      },
    ];
  }, [isRoomLive, roomDoc, isMaster, playerId, localTrainer, localTeam]);

  const getPokemonStats = (pkmn: PokemonInstance) => {
    const sp = data?.speciesMap[pkmn.speciesId];
    if (sp) {
      const st = calculateDerivedStats(pkmn, sp, activeDefenseMode);
      return { maxHp: Math.max(1, st.maxHp), maxWill: Math.max(1, st.maxWill) };
    }
    return { maxHp: Math.max(1, pkmn.currentHp || 6), maxWill: 4 };
  };

  const updateNpcPokemonByRef = (
    refId: string,
    patch: Partial<PokemonInstance>,
  ): boolean => {
    if (!refId.startsWith('npc:')) return false;
    const rest = refId.slice(4);
    const sepIdx = rest.indexOf(':');
    if (sepIdx === -1) return false;
    const npcId = rest.slice(0, sepIdx);
    const instanceId = rest.slice(sepIdx + 1);
    const npc = npcRoster.find((n) => n.id === npcId);
    if (!npc) return false;
    const updatedNpc = {
      ...npc,
      team: (npc.team ?? []).map((p) =>
        p.instanceId === instanceId ? { ...p, ...patch } : p,
      ),
    };
    if (isRoomLive) {
      void saveRoomNpcTrainer(updatedNpc);
    } else {
      saveNpcTrainer(updatedNpc);
    }
    return true;
  };

  const handleAddTokenFromPokemon = (
    pkmn: PokemonInstance,
    affiliation: MapToken['affiliation'],
    ownerPlayerId?: string,
    ownerName?: string,
  ) => {
    const { maxHp, maxWill } = getPokemonStats(pkmn);
    const sp = data?.speciesMap[pkmn.speciesId];
    const isNpcPokemon = Boolean(ownerPlayerId?.startsWith('npc:'));
    const refId = isNpcPokemon
      ? `${ownerPlayerId}:${pkmn.instanceId}`
      : isRoomLive
        ? `${ownerPlayerId ?? 'wild'}:${pkmn.instanceId}`
        : pkmn.instanceId;
    const token: MapToken = {
      id: generateMapEntityId('tok'),
      kind: 'pokemon',
      name: pkmn.nickname,
      affiliation,
      ownerPlayerId: ownerPlayerId ?? (isRoomLive ? playerId : 'local'),
      ownerName,
      linkedPokemonRefId: refId,
      speciesId: pkmn.speciesId,
      typePrimary: sp?.types[0],
      x: 50,
      y: 50,
      size: 1,
      currentHp: Math.max(0, Math.min(maxHp, pkmn.currentHp)),
      maxHp,
      currentWill: Math.max(
        0,
        Math.min(maxWill, pkmn.currentWill ?? maxWill),
      ),
      maxWill,
      movementCells: 4,
      initiative: (pkmn.attributes?.dexterity ?? 2) + 8,
      statuses: activeStatusesToTokenCodes(pkmn.statuses),
    };
    commitMapMutation((prev) => applyUpsertMapToken(prev, activeScene.id, token), {
      kind: 'player_token',
      mapId: activeScene.id,
      tokenId: token.id,
    });
    setSelectedTokenId(token.id);
    showNotice(`${token.name} collegato e aggiunto alla mappa.`);
  };

  const handleAddTokenFromTrainer = (
    trainerName: string,
    ownerPlayerId: string,
    affiliation: MapToken['affiliation'],
    hp: number = 6,
    will: number = 4,
    _avatarUrl?: string,
  ) => {
    const isNpc = ownerPlayerId.startsWith('npc:');
    const npcId = isNpc ? ownerPlayerId.slice(4) : undefined;
    const token: MapToken = {
      id: generateMapEntityId('tok'),
      kind: isNpc ? 'npc' : 'trainer',
      name: trainerName,
      affiliation,
      ...(isNpc
        ? { linkedNpcId: npcId }
        : {
            ownerPlayerId,
            linkedTrainerPlayerId: ownerPlayerId,
          }),
      ownerName: isNpc ? 'Master (PNG)' : trainerName,
      avatarText: trainerName.slice(0, 2).toUpperCase(),
      x: 45,
      y: 55,
      size: 1,
      currentHp: Math.max(1, hp),
      maxHp: Math.max(1, hp),
      currentWill: Math.max(0, will),
      maxWill: Math.max(1, will),
      movementCells: 4,
      initiative: 8,
      statuses: [],
    };
    commitMapMutation((prev) => applyUpsertMapToken(prev, activeScene.id, token), {
      kind: 'player_token',
      mapId: activeScene.id,
      tokenId: token.id,
    });
    setSelectedTokenId(token.id);
    showNotice(`${token.name} collegato e aggiunto alla mappa.`);
  };

  const handleAddGenericToken = () => {
    const token: MapToken = {
      id: generateMapEntityId('tok'),
      kind: 'marker',
      name: `Segnalino ${activeScene.tokens.length + 1}`,
      affiliation: 'enemy',
      avatarText: `S${activeScene.tokens.length + 1}`,
      x: 50,
      y: 50,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 6,
      statuses: [],
    };
    commitMapMutation((prev) => applyUpsertMapToken(prev, activeScene.id, token));
    setSelectedTokenId(token.id);
  };

  const handleAdjustTokenHp = (token: MapToken, delta: number) => {
    const rv = resolvedById[token.id];
    const maxHp = rv?.maxHp ?? token.maxHp;
    const baseHp = rv?.currentHp ?? token.currentHp;
    const nextHp = Math.max(0, Math.min(maxHp, baseHp + delta));

    commitMapMutation(
      (prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...token,
          currentHp: nextHp,
          maxHp,
        }),
      { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
    );

    if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
      if (!updateNpcPokemonByRef(rv.linkedPokemonRef, { currentHp: nextHp })) {
        if (isRoomLive) {
          void updateRoomPokemon(rv.linkedPokemonRef, { currentHp: nextHp });
        } else {
          updateLocalPokemon(rv.linkedPokemonRef, { currentHp: nextHp });
        }
      }
    } else if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ currentHp: nextHp });
        } else if (isMaster) {
          void masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { currentHp: nextHp },
          });
        }
      } else {
        updateLocalTrainer({ currentHp: nextHp });
      }
    }
  };

  const handleAdjustTokenWill = (token: MapToken, delta: number) => {
    const rv = resolvedById[token.id];
    const maxWill = rv?.maxWill ?? token.maxWill ?? 4;
    const baseWill = rv?.currentWill ?? token.currentWill ?? maxWill;
    const nextWill = Math.max(0, Math.min(maxWill, baseWill + delta));

    commitMapMutation(
      (prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...token,
          currentWill: nextWill,
          maxWill,
        }),
      { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
    );

    if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
      if (!updateNpcPokemonByRef(rv.linkedPokemonRef, { currentWill: nextWill })) {
        if (isRoomLive) {
          void updateRoomPokemon(rv.linkedPokemonRef, { currentWill: nextWill });
        } else {
          updateLocalPokemon(rv.linkedPokemonRef, { currentWill: nextWill });
        }
      }
    } else if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ currentWill: nextWill });
        } else if (isMaster) {
          void masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { currentWill: nextWill },
          });
        }
      } else {
        updateLocalTrainer({ currentWill: nextWill });
      }
    }
  };

  const handleToggleTokenStatus = (token: MapToken, statusCode: string) => {
    const rv = resolvedById[token.id];
    if (rv?.linkType === 'pokemon' && rv.linkedPokemon && rv.linkedPokemonRef) {
      const nextActiveStatuses = toggleActiveStatusByTokenCode(
        rv.linkedPokemon.statuses,
        statusCode,
      );
      if (
        !updateNpcPokemonByRef(rv.linkedPokemonRef, {
          statuses: nextActiveStatuses,
        })
      ) {
        if (isRoomLive) {
          void updateRoomPokemon(rv.linkedPokemonRef, {
            statuses: nextActiveStatuses,
          });
        } else {
          updateLocalPokemon(rv.linkedPokemonRef, {
            statuses: nextActiveStatuses,
          });
        }
      }
      commitMapMutation(
        (prev) =>
          applyUpsertMapToken(prev, activeScene.id, {
            ...token,
            statuses: activeStatusesToTokenCodes(nextActiveStatuses),
          }),
        { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
      );
      return;
    }

    if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      const prevEntry = isRoomLive ? roomPlayers[rv.linkedPlayerId] : null;
      const prevStatuses = isRoomLive
        ? (prevEntry?.trainerSheet?.statuses ?? [])
        : (localTrainer.statuses ?? []);
      const nextActiveStatuses = toggleActiveStatusByTokenCode(
        prevStatuses,
        statusCode,
      );
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ statuses: nextActiveStatuses });
        } else if (isMaster) {
          void masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { statuses: nextActiveStatuses },
          });
        }
      } else {
        updateLocalTrainer({ statuses: nextActiveStatuses });
      }
      commitMapMutation(
        (prev) =>
          applyUpsertMapToken(prev, activeScene.id, {
            ...token,
            statuses: activeStatusesToTokenCodes(nextActiveStatuses),
          }),
        { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
      );
      return;
    }

    const exists = token.statuses.includes(statusCode);
    const nextStatuses = exists
      ? token.statuses.filter((s) => s !== statusCode)
      : [...token.statuses, statusCode];
    commitMapMutation(
      (prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...token,
          statuses: nextStatuses,
        }),
      { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
    );
  };

  const handleClearTokenStatuses = (token: MapToken) => {
    const rv = resolvedById[token.id];
    if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
      if (!updateNpcPokemonByRef(rv.linkedPokemonRef, { statuses: [] })) {
        if (isRoomLive) {
          void updateRoomPokemon(rv.linkedPokemonRef, { statuses: [] });
        } else {
          updateLocalPokemon(rv.linkedPokemonRef, { statuses: [] });
        }
      }
    } else if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ statuses: [] });
        } else if (isMaster) {
          void masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { statuses: [] },
          });
        }
      } else {
        updateLocalTrainer({ statuses: [] });
      }
    }
    commitMapMutation(
      (prev) =>
        applyUpsertMapToken(prev, activeScene.id, { ...token, statuses: [] }),
      { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
    );
  };

  const handleUploadTokenAvatar = (
    token: MapToken,
    dataUrl: string,
  ): string | null => {
    const rv = resolvedById[token.id];
    const isLinkedTrainer = Boolean(rv?.linkType === 'trainer' && rv.linkedPlayerId);
    const isLinkedNpc = Boolean(rv?.linkType === 'npc' && rv.linkedNpc && isMaster);

    if (isRoomLive && roomDoc) {
      const usedBytes = estimateRoomImagesBytes(roomDoc);
      let replacedBytes = estimateDataUrlBytes(token.customImageUrl ?? '');
      if (isLinkedTrainer && rv?.linkedPlayerId) {
        replacedBytes += estimateDataUrlBytes(
          roomPlayers[rv.linkedPlayerId]?.trainerSheet?.avatarUrl ?? '',
        );
      } else if (isLinkedNpc && rv?.linkedNpc) {
        replacedBytes += estimateDataUrlBytes(rv.linkedNpc.avatarUrl ?? '');
      }
      const nextBytes = estimateDataUrlBytes(dataUrl);
      const projectedBytes = Math.max(0, usedBytes - replacedBytes) + nextBytes;
      if (projectedBytes > MAX_ROOM_IMAGES_BYTES) {
        const errorMsg = formatRoomImageBudgetError(projectedBytes);
        showNotice(errorMsg);
        return errorMsg;
      }
    }

    if (isLinkedTrainer && rv?.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ avatarUrl: dataUrl });
          showNotice('Foto profilo/token aggiornata sulla tua scheda!');
        } else if (isMaster) {
          void masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { avatarUrl: dataUrl },
          });
          showNotice('Foto aggiornata sulla scheda giocatore e sul token!');
        }
      } else {
        updateLocalTrainer({ avatarUrl: dataUrl });
        showNotice('Foto profilo/token aggiornata sulla scheda!');
      }
      if (token.customImageUrl) {
        commitMapMutation(
          (prev) =>
            applyUpsertMapToken(prev, activeScene.id, {
              ...token,
              customImageUrl: undefined,
            }),
          { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
        );
      }
      return null;
    }

    if (isLinkedNpc && rv?.linkedNpc) {
      const updatedNpc = { ...rv.linkedNpc, avatarUrl: dataUrl };
      if (isRoomLive) {
        void saveRoomNpcTrainer(updatedNpc);
      } else {
        saveNpcTrainer(updatedNpc);
      }
      showNotice(`Foto di ${rv.linkedNpc.name} aggiornata nel Roster PNG e sul token!`);
      if (token.customImageUrl) {
        commitMapMutation(
          (prev) =>
            applyUpsertMapToken(prev, activeScene.id, {
              ...token,
              customImageUrl: undefined,
            }),
          { kind: 'master' },
        );
      }
      return null;
    }

    commitMapMutation(
      (prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...token,
          customImageUrl: dataUrl,
        }),
      { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
    );
    showNotice('Foto token aggiornata!');
    return null;
  };

  const handleDuplicateToken = (token: MapToken) => {
    const customImageBytes =
      token.customImageUrl && token.customImageUrl.startsWith('data:')
        ? estimateDataUrlBytes(token.customImageUrl)
        : 0;
    if (isRoomLive && roomDoc && customImageBytes > 0) {
      const projectedBytes = estimateRoomImagesBytes(roomDoc) + customImageBytes;
      if (projectedBytes > MAX_ROOM_IMAGES_BYTES) {
        showNotice(formatRoomImageBudgetError(projectedBytes));
        return;
      }
    }
    const copy: MapToken = {
      ...token,
      id: generateMapEntityId('tok'),
      x: clampPercent(token.x + 4),
      y: clampPercent(token.y + 4),
      // I duplicati rapidi sono token indipendenti per evitare di clonare lo stesso riferimento scheda
      linkedPokemonRefId: undefined,
      linkedTrainerPlayerId: undefined,
    };
    commitMapMutation((prev) => applyUpsertMapToken(prev, activeScene.id, copy));
    setSelectedTokenId(copy.id);
    showNotice(`Token "${copy.name}" duplicato.`);
  };

  const handleLinkTokenToSheet = (token: MapToken, linkValue: string) => {
    const cleared: MapToken = {
      ...token,
      linkedTrainerPlayerId: undefined,
      linkedPokemonRefId: undefined,
      linkedNpcId: undefined,
    };
    if (!linkValue) {
      commitMapMutation((prev) =>
        applyUpsertMapToken(prev, activeScene.id, cleared),
      );
      showNotice('Token scollegato dalla scheda.');
      return;
    }
    if (linkValue.startsWith('trainer:')) {
      const pid = linkValue.slice('trainer:'.length);
      commitMapMutation((prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...cleared,
          kind: 'trainer',
          linkedTrainerPlayerId: pid,
          ownerPlayerId: pid,
        }),
      );
      showNotice('Token collegato alla scheda Allenatore.');
      return;
    }
    if (linkValue.startsWith('pokemon:')) {
      const ref = linkValue.slice('pokemon:'.length);
      const colonIdx = ref.indexOf(':');
      const ownerId = colonIdx !== -1 ? ref.slice(0, colonIdx) : undefined;
      commitMapMutation((prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...cleared,
          kind: 'pokemon',
          linkedPokemonRefId: ref,
          ...(ownerId && ownerId !== 'wild' ? { ownerPlayerId: ownerId } : {}),
        }),
      );
      showNotice('Token collegato alla scheda Pokémon.');
      return;
    }
    if (linkValue.startsWith('npc:')) {
      const npcId = linkValue.slice('npc:'.length);
      commitMapMutation((prev) =>
        applyUpsertMapToken(prev, activeScene.id, {
          ...cleared,
          kind: 'npc',
          affiliation: 'npc',
          linkedNpcId: npcId,
        }),
      );
      showNotice('Token collegato al PNG.');
    }
  };

  const handleOpenLinkedSheet = (rv: ResolvedTokenView) => {
    if (isRoomLive && isMaster && rv.linkedPlayerId && roomPlayers[rv.linkedPlayerId]) {
      setInspectorState({
        playerId: rv.linkedPlayerId,
        tab: rv.linkType === 'trainer' ? 'trainer' : 'team',
      });
      return;
    }
    setActiveTab('team');
  };

  const handleQuickUploadMap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressMapImageFile(file);
      if (isRoomLive && roomDoc) {
        const usedBytes = estimateRoomImagesBytes(roomDoc);
        const projectedBytes = usedBytes + res.byteSize;
        if (projectedBytes > MAX_ROOM_IMAGES_BYTES) {
          showNotice(formatRoomImageBudgetError(projectedBytes));
          return;
        }
      }
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const draftScene: RoomMapScene = {
        id: generateMapEntityId('map'),
        name: baseName || 'Nuova Mappa',
        mode: 'exploration',
        backgroundKind: 'image',
        imageUrl: res.dataUrl,
        aspectRatio: res.aspectRatio,
        showGrid: false,
        snapToGrid: false,
        gridCols: 12,
        gridRows: 9,
        metersPerCell: 1.5,
        terrain: {},
        fogEnabled: false,
        fogCells: [],
        tokens: [],
        hotspots: [],
        updatedAt: Date.now(),
      };
      commitMapMutation((prev) =>
        applyUpsertMapScene(prev, draftScene, { setActive: true }),
      );
      setLocalViewMapId(null);
      showNotice(
        `Mappa "${draftScene.name}" caricata (${Math.round(res.byteSize / 1024)} KB)!`,
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Impossibile caricare la mappa.',
      );
    }
  };

  const handleOpenShopFromHotspot = (hotspot: MapHotspot) => {
    const detail: ShopOpenEventDetail = {
      tab: 'shop',
      category: hotspot.shopCategory ?? 'all',
      contextTitle: hotspot.shopTitle || hotspot.label,
    };
    window.dispatchEvent(new CustomEvent(SHOP_OPEN_EVENT, { detail }));
  };

  const handleNavigateMap = (targetMapId: string, syncRoom: boolean) => {
    if (!mapState.maps.some((m) => m.id === targetMapId)) return;
    if ((syncRoom && isMaster) || !isRoomLive) {
      setLocalViewMapId(null);
      commitMapMutation((prev) => applySetActiveMap(prev, targetMapId), {
        kind: 'master',
      });
      const dest = mapState.maps.find((m) => m.id === targetMapId);
      if (dest) showNotice(`Mappa attiva: ${dest.name}`);
    } else {
      setLocalViewMapId(targetMapId);
      const dest = mapState.maps.find((m) => m.id === targetMapId);
      if (dest) showNotice(`Visualizzando: ${dest.name} (solo tu)`);
    }
  };

  const handleOpenPokecenter = async () => {
    if (!data) {
      showNotice('Dati di gioco non ancora caricati.');
      return;
    }
    if (isRoomLive) {
      if (isMaster) {
        const res = await applyRoomPokemonCenterHeal(
          Object.keys(roomDoc?.players ?? {}),
          {
            speciesMap: data.speciesMap,
            includePcBox: false,
            rechargeKeyStone: true,
          },
        );
        showNotice(
          res
            ? `Centro Pokémon: curati ${res.totalHealedCount} Pokémon in stanza.`
            : 'Impossibile curare in Stanza Live.',
        );
      } else {
        showNotice('Chiedi al Master di confermare la cura al Centro Pokémon.');
      }
    } else {
      const res = applyLocalPokemonCenterHeal({
        speciesMap: data.speciesMap,
        includePcBox: false,
        rechargeKeyStone: true,
      });
      showNotice(res.summaryIt);
    }
  };

  const handleToggleFogCell = (col: number, row: number) => {
    const key = cellKey(col, row);
    const currentSet = new Set(activeScene.fogCells);
    if (fogBrushMode === 'cover') {
      currentSet.add(key);
    } else {
      currentSet.delete(key);
    }
    commitMapMutation((prev) =>
      applySetFogCells(prev, activeScene.id, Array.from(currentSet), true),
    );
  };

  const senderName =
    (isRoomLive && roomDoc?.players?.[playerId]?.trainerName) ||
    localTrainer.name ||
    (isMaster ? 'Master' : 'Giocatore');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        setSelectedTokenId(null);
        setActiveTool('select');
        return;
      }

      if (!selectedToken) return;
      const canEdit =
        isMaster || !isRoomLive || selectedToken.ownerPlayerId === playerId;
      if (!canEdit) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        commitMapMutation(
          (prev) => applyRemoveMapToken(prev, activeScene.id, selectedToken.id),
          { kind: 'player_token', mapId: activeScene.id, tokenId: selectedToken.id },
        );
        setSelectedTokenId(null);
        return;
      }

      const stepX = activeScene.showGrid ? 100 / activeScene.gridCols : 2;
      const stepY = activeScene.showGrid ? 100 / activeScene.gridRows : 2;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -stepX;
      else if (e.key === 'ArrowRight') dx = stepX;
      else if (e.key === 'ArrowUp') dy = -stepY;
      else if (e.key === 'ArrowDown') dy = stepY;

      if (dx !== 0 || dy !== 0) {
        e.preventDefault();
        commitMapMutation(
          (prev) =>
            applyMoveMapToken(
              prev,
              activeScene.id,
              selectedToken.id,
              selectedToken.x + dx,
              selectedToken.y + dy,
            ),
          { kind: 'player_token', mapId: activeScene.id, tokenId: selectedToken.id },
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const inspectedPlayer =
    inspectorState && isRoomLive ? roomPlayers[inspectorState.playerId] ?? null : null;

  return (
    <div className="space-y-3">
      {/* Toolbar Roll20 superiore */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
              activeTool === 'select'
                ? 'border-[#267D73] bg-[#267D73] text-white'
                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Seleziona / Muovi</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('ruler')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
              activeTool === 'ruler'
                ? 'border-[#267D73] bg-[#267D73] text-white'
                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Righello</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('aoe')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
              activeTool === 'aoe'
                ? 'border-[#D99B26] bg-[#D99B26] text-slate-950'
                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Area Mossa (3×3)</span>
            <span className="sm:hidden">3×3</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('ping')}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
              activeTool === 'ping'
                ? 'border-[#D99B26] bg-[#D99B26] text-slate-950'
                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ping</span>
          </button>

          {isMaster && (
            <>
              <button
                type="button"
                onClick={() => setActiveTool('hotspot')}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  activeTool === 'hotspot'
                    ? 'border-[#B82525] bg-[#B82525] text-white'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">+ Punto</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTool('terrain')}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  activeTool === 'terrain'
                    ? 'border-[#649E36] bg-[#649E36] text-white'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                <Trees className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Terreno</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextEnabled = !activeScene.fogEnabled;
                  commitMapMutation((prev) =>
                    applySetFogCells(
                      prev,
                      activeScene.id,
                      activeScene.fogCells,
                      nextEnabled,
                    ),
                  );
                  if (nextEnabled) setActiveTool('fog');
                  else if (activeTool === 'fog') setActiveTool('select');
                }}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  activeScene.fogEnabled
                    ? 'border-[#3C3C3B] bg-[#3C3C3B] text-white'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                {activeScene.fogEnabled ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Nebbia: {activeScene.fogEnabled ? 'On' : 'Off'}</span>
              </button>

              <input
                ref={quickMapUploadRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleQuickUploadMap}
              />
              <button
                type="button"
                onClick={() => quickMapUploadRef.current?.click()}
                title="Carica subito una nuova immagine mappa dal dispositivo"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#267D73] bg-[#267D73]/12 px-2.5 text-xs font-bold text-[var(--pr-text)] hover:bg-[#267D73]/22"
              >
                <Upload className="h-3.5 w-3.5 text-[#267D73]" aria-hidden="true" />
                <span className="hidden xl:inline">Carica Mappa</span>
              </button>
            </>
          )}
        </div>

        {/* Destra: selettore mappa + controllo turni */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1">
            <label
              htmlFor="map-scene-select"
              className="hidden text-[11px] font-bold text-[var(--pr-text-muted)] sm:inline"
            >
              Mappa:
            </label>
            <select
              id="map-scene-select"
              value={activeScene.id}
              onChange={(e) => {
                const nextId = e.target.value;
                if (isMaster || !isRoomLive) {
                  setLocalViewMapId(null);
                  commitMapMutation((prev) => applySetActiveMap(prev, nextId));
                } else {
                  setLocalViewMapId(nextId);
                }
              }}
              className="min-h-8 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 text-xs font-bold text-[var(--pr-text)] focus:outline-none"
            >
              {mapState.maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.id === mapState.activeMapId && isRoomLive ? '• Live' : ''}
                </option>
              ))}
            </select>
          </div>

          {isMaster && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingMap(null);
                  setMapEditorOpen(true);
                }}
                title="Crea nuova mappa"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingMap(activeScene);
                  setMapEditorOpen(true);
                }}
                title="Impostazioni mappa corrente"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          )}

          <div className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#3C3C3B] px-2.5 text-[11px] font-bold text-white">
            <span>Round {mapState.round}</span>
            <span className="text-[#BDBDB8]">·</span>
            <span className="inline-flex max-w-[130px] items-center gap-1 truncate text-[#F9EAC7]">
              {isMasterViewingHiddenTurn && (
                <EyeOff
                  className="h-3 w-3 shrink-0 text-[#D99B26]"
                  aria-label="Turno nascosto ai giocatori"
                />
              )}
              <span className="truncate">Turno: {activeTurnDisplay.label}</span>
            </span>
          </div>

          {isMaster && (
            <button
              type="button"
              onClick={() => commitMapMutation((prev) => applyAdvanceMapTurn(prev))}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#B82525] px-2.5 text-xs font-extrabold text-white hover:bg-[#8C1818]"
            >
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prossimo Turno</span>
            </button>
          )}
        </div>
      </div>

      {/* Sotto-barra pennelli contestuali */}
      {isMaster && activeTool === 'terrain' && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs">
          <span className="font-bold text-[var(--pr-text-muted)]">Pennello Terreno:</span>
          {TERRAIN_BRUSHES.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setTerrainBrush(b.id)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                terrainBrush === b.id
                  ? 'bg-[#3C3C3B] text-white'
                  : 'bg-[var(--pr-surface)] text-[var(--pr-text)]'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}

      {isMaster && activeTool === 'fog' && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs">
          <span className="font-bold text-[var(--pr-text-muted)]">Pennello Nebbia:</span>
          <button
            type="button"
            onClick={() => setFogBrushMode('cover')}
            className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
              fogBrushMode === 'cover'
                ? 'bg-[#3C3C3B] text-white'
                : 'bg-[var(--pr-surface)] text-[var(--pr-text)]'
            }`}
          >
            Copri
          </button>
          <button
            type="button"
            onClick={() => setFogBrushMode('reveal')}
            className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
              fogBrushMode === 'reveal'
                ? 'bg-[#267D73] text-white'
                : 'bg-[var(--pr-surface)] text-[var(--pr-text)]'
            }`}
          >
            Rivela
          </button>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const allCells: string[] = [];
                for (let c = 0; c < activeScene.gridCols; c += 1) {
                  for (let r = 0; r < activeScene.gridRows; r += 1) {
                    allCells.push(cellKey(c, r));
                  }
                }
                commitMapMutation((prev) =>
                  applySetFogCells(prev, activeScene.id, allCells, true),
                );
              }}
              className="rounded-md border border-[var(--pr-border-strong)] bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-white"
            >
              Copri Tutto
            </button>
            <button
              type="button"
              onClick={() =>
                commitMapMutation((prev) =>
                  applySetFogCells(prev, activeScene.id, [], activeScene.fogEnabled),
                )
              }
              className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]"
            >
              Rivela Tutto
            </button>
          </div>
        </div>
      )}

      {isRoomLive && !isMaster && localViewMapId && localViewMapId !== mapState.activeMapId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#267D73]/50 bg-[#267D73]/12 px-3 py-1.5 text-xs font-semibold text-[var(--pr-text)]">
          <span>
            Stai esplorando una mappa secondaria. La stanza è su{' '}
            <strong>
              {mapState.maps.find((m) => m.id === mapState.activeMapId)?.name}
            </strong>
            .
          </span>
          <button
            type="button"
            onClick={() => setLocalViewMapId(null)}
            className="rounded-md bg-[#267D73] px-2.5 py-1 text-[11px] font-bold text-white"
          >
            Torna alla Stanza
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="rounded-lg border border-[#267D73]/40 bg-[#267D73]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-text)]"
        >
          {toast}
        </div>
      )}

      {/* Layout principale 9 + 3 colonne stile Stitch */}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
        <div className="lg:col-span-9">
          <MapCanvas
            scene={activeScene}
            resolvedById={resolvedById}
            isMaster={isMaster}
            isRoomLive={isRoomLive}
            hideEnemyDetails={hideEnemyDetails}
            currentPlayerId={playerId}
            activeTool={activeTool}
            activeTerrainBrush={terrainBrush}
            fogBrushMode={fogBrushMode}
            selectedTokenId={selectedToken?.id ?? null}
            activeTurnTokenId={mapState.activeTurnTokenId}
            ping={mapState.ping}
            onSelectToken={setSelectedTokenId}
            onMoveToken={(tokenId, x, y) =>
              commitMapMutation(
                (prev) => applyMoveMapToken(prev, activeScene.id, tokenId, x, y),
                { kind: 'player_token', mapId: activeScene.id, tokenId },
              )
            }
            onClickHotspot={setActiveHotspot}
            onCreateHotspotAt={(x, y) => {
              setEditingHotspot(null);
              setNewHotspotCoords({ x, y });
              setHotspotEditorOpen(true);
            }}
            onToggleTerrainCell={(col, row) =>
              commitMapMutation(
                (prev) =>
                  applyToggleTerrainCell(
                    prev,
                    activeScene.id,
                    col,
                    row,
                    terrainBrush,
                  ),
                { kind: 'master' },
              )
            }
            onToggleFogCell={handleToggleFogCell}
            onSendPing={(x, y) =>
              commitMapMutation(
                (prev) =>
                  applyMapPing(prev, activeScene.id, x, y, senderName, '#D99B26'),
                { kind: 'ping' },
              )
            }
            onToggleGrid={() => {
              if (!isMaster && isRoomLive) return;
              commitMapMutation(
                (prev) =>
                  applyUpsertMapScene(prev, {
                    ...activeScene,
                    showGrid: !activeScene.showGrid,
                  }),
                { kind: 'master' },
              );
            }}
          />
        </div>

        <div className="lg:col-span-3">
          <MapSidebar
            scene={activeScene}
            resolvedById={resolvedById}
            isMaster={isMaster}
            isRoomLive={isRoomLive}
            hideEnemyDetails={hideEnemyDetails}
            currentPlayerId={playerId}
            selectedToken={selectedToken}
            activeTurnTokenId={mapState.activeTurnTokenId}
            playersForLibrary={playersForLibrary}
            wildRoster={wildRoster}
            npcRoster={npcRoster}
            onSelectToken={setSelectedTokenId}
            onUpdateToken={(token) =>
              commitMapMutation(
                (prev) => applyUpsertMapToken(prev, activeScene.id, token),
                { kind: 'player_token', mapId: activeScene.id, tokenId: token.id },
              )
            }
            onDuplicateToken={handleDuplicateToken}
            onAdjustTokenHp={handleAdjustTokenHp}
            onAdjustTokenWill={handleAdjustTokenWill}
            onToggleTokenStatus={handleToggleTokenStatus}
            onClearTokenStatuses={handleClearTokenStatuses}
            onUploadTokenAvatar={handleUploadTokenAvatar}
            onLinkTokenToSheet={handleLinkTokenToSheet}
            onOpenLinkedSheet={handleOpenLinkedSheet}
            onDeleteToken={(tokenId) => {
              commitMapMutation(
                (prev) => applyRemoveMapToken(prev, activeScene.id, tokenId),
                { kind: 'player_token', mapId: activeScene.id, tokenId },
              );
              if (selectedTokenId === tokenId) setSelectedTokenId(null);
            }}
            onAddTokenFromPokemon={handleAddTokenFromPokemon}
            onAddTokenFromTrainer={handleAddTokenFromTrainer}
            onAddGenericToken={handleAddGenericToken}
            onClickHotspot={setActiveHotspot}
            onAddHotspot={() => {
              setEditingHotspot(null);
              setNewHotspotCoords({ x: 50, y: 50 });
              setHotspotEditorOpen(true);
            }}
            onEditHotspot={(hs) => {
              setEditingHotspot(hs);
              setNewHotspotCoords(null);
              setHotspotEditorOpen(true);
            }}
          />
        </div>
      </div>

      {/* Modali */}
      <HotspotPopover
        hotspot={visibleActiveHotspot}
        maps={mapState.maps}
        isMaster={isMaster}
        onClose={() => setActiveHotspot(null)}
        onOpenShop={handleOpenShopFromHotspot}
        onNavigateMap={handleNavigateMap}
        onOpenArena={() => setActiveTab('arena')}
        onOpenPokecenter={() => void handleOpenPokecenter()}
        onOpenSkillCheck={(hs) =>
          onOpenSkillCheck?.({
            attribute: hs.skillAttribute,
            skill: hs.skillName,
          })
        }
        onEdit={(hs) => {
          setEditingHotspot(hs);
          setNewHotspotCoords(null);
          setHotspotEditorOpen(true);
        }}
      />

      <MapEditorModal
        open={mapEditorOpen}
        editingMap={editingMap}
        allMaps={mapState.maps}
        isRoomLive={isRoomLive}
        roomDoc={roomDoc}
        onClose={() => setMapEditorOpen(false)}
        onSave={(scene, setActive) => {
          commitMapMutation((prev) =>
            applyUpsertMapScene(prev, scene, { setActive }),
          );
          if (setActive) setLocalViewMapId(null);
          showNotice(
            editingMap
              ? `Mappa "${scene.name}" aggiornata.`
              : `Mappa "${scene.name}" creata.`,
          );
        }}
        onDelete={(mapId) => {
          commitMapMutation((prev) => applyRemoveMapScene(prev, mapId));
          setLocalViewMapId(null);
          showNotice('Mappa eliminata.');
        }}
      />

      <HotspotEditorModal
        open={hotspotEditorOpen}
        hotspot={editingHotspot}
        initialCoords={newHotspotCoords}
        maps={mapState.maps}
        currentMapId={activeScene.id}
        npcRoster={npcRoster}
        onClose={() => setHotspotEditorOpen(false)}
        onSave={(hs) => {
          commitMapMutation((prev) =>
            applyUpsertMapHotspot(prev, activeScene.id, hs),
          );
          showNotice(`Punto "${hs.label}" salvato.`);
        }}
        onDelete={(hsId) => {
          commitMapMutation((prev) =>
            applyRemoveMapHotspot(prev, activeScene.id, hsId),
          );
          showNotice('Punto interattivo rimosso.');
        }}
      />

      {data && inspectedPlayer && (
        <MasterPlayerInspectorDialog
          open={Boolean(inspectorState && inspectedPlayer)}
          onClose={() => setInspectorState(null)}
          player={inspectedPlayer}
          initialTab={inspectorState?.tab ?? 'trainer'}
          data={data}
          defenseMode={activeDefenseMode}
        />
      )}
    </div>
  );
}
