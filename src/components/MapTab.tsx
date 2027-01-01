import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  MapPin,
  MousePointer2,
  Paintbrush,
  Plus,
  Radio,
  RotateCcw,
  Ruler,
  Settings,
  SkipBack,
  SkipForward,
  Trees,
  Upload,
} from 'lucide-react';
import { calculateBaseStats } from '../engine/baseStats';
import { calculateTrainerDerivedStats, normalizeTrainer } from '../engine/trainer';
import type { GameData } from '../hooks/useGameData';
import { useItalianFallbackLangProps } from '../i18n';
import { buildSyntheticTrainerFromRoomPlayer } from '../services/roomHelpers/shared';
import {
  applyAdvanceMapTurn,
  applyClearMapTokens,
  applyMapPing,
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
  clampPercent,
  createDefaultRoomMapState,
  findSpreadTokenPosition,
  generateMapEntityId,
  isMapHotspotVisibleToViewer,
  isMapTokenVisibleToViewer,
  normalizeRoomMapState,
  resolveActiveTurnDisplay,
  type MapSceneMetadataPatch,
  type MapTokenPatch,
} from '../services/roomHelpers/map';
import { mutateLocalMapState } from '../store/actions/mapActions';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  MapHotspot,
  MapToken,
  PokemonInstance,
  RoomMapScene,
  RoomMapState,
  TerrainTileKind,
} from '../types';
import {
  MAX_MAP_ASSET_DATA_URL_BYTES,
  MAX_ROOM_IMAGES_BYTES,
  compressMapImageFile,
  estimateDataUrlBytes,
  estimateRoomImagesBytes,
  formatRoomImageBudgetError,
  isDataUrl,
  validateMapSceneRoomBudget,
  validateMapTokenAvatarRoomBudget,
} from '../utils/mapImage';
import { ConfirmAlertDialog } from './ui/ConfirmAlertDialog';
import { FileUploadButton } from './ui/FileUploadButton';
import { FormField } from './ui/FormField';
import { IconButton } from './ui/IconButton';
import type { MasterInspectorTab } from './MasterPlayerInspectorDialog';

const MasterPlayerInspectorDialog = lazy(() =>
  import('./MasterPlayerInspectorDialog').then((m) => ({
    default: m.MasterPlayerInspectorDialog,
  })),
);
import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './shopEvents';
import { HotspotPopover } from './map/HotspotPopover';
import { MapCanvas, type MapToolId } from './map/MapCanvas';
import {
  MapSidebar,
  type MapTokenDeployGroup,
  type RoomTokenSourcePlayer,
} from './map/MapSidebar';

const loadHotspotEditorModal = () => import('./map/HotspotEditorModal');
const HotspotEditorModal = lazy(() =>
  loadHotspotEditorModal().then((m) => ({ default: m.HotspotEditorModal })),
);
const loadMapEditorModal = () => import('./map/MapEditorModal');
const MapEditorModal = lazy(() =>
  loadMapEditorModal().then((m) => ({ default: m.MapEditorModal })),
);

const prefetchHotspotEditorModal = () => {
  void loadHotspotEditorModal();
};
const prefetchMapEditorModal = () => {
  void loadMapEditorModal();
};
import { MapToggleButton } from './map/MapToggleButton';
import { shouldHandleGlobalMapShortcut } from './map/mapAccessibilityHelpers';
import { sanitizeActiveMapTool } from './map/mapInputHelpers';
import {
  createPingThrottleState,
  runThrottledPing,
  type PingThrottleState,
} from './map/pingThrottleHelpers';
import {
  activeStatusesToTokenCodes,
  buildTokenSheetResolveIndex,
  resolveTokenLiveSheet,
  resolveTokenSheetTarget,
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

function useStableCallback<Args extends unknown[], Return>(
  fn: (...args: Args) => Return,
): (...args: Args) => Return {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  return useCallback((...args: Args) => fnRef.current(...args), []);
}

function areStringArraysEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areStatsSummariesEqual(
  a: ReadonlyArray<{ label: string; value: string }>,
  b: ReadonlyArray<{ label: string; value: string }>,
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      !left ||
      !right ||
      left.label !== right.label ||
      left.value !== right.value
    ) {
      return false;
    }
  }
  return true;
}

function isResolvedTokenViewEqual(
  a: ResolvedTokenView,
  b: ResolvedTokenView,
): boolean {
  return (
    a.token === b.token &&
    a.isLinked === b.isLinked &&
    a.linkType === b.linkType &&
    a.linkLabel === b.linkLabel &&
    a.name === b.name &&
    a.avatarUrl === b.avatarUrl &&
    a.speciesId === b.speciesId &&
    a.species === b.species &&
    a.ownerName === b.ownerName &&
    a.currentHp === b.currentHp &&
    a.maxHp === b.maxHp &&
    a.currentWill === b.currentWill &&
    a.maxWill === b.maxWill &&
    a.initiative === b.initiative &&
    a.movementCells === b.movementCells &&
    a.linkedPlayerId === b.linkedPlayerId &&
    a.linkedPokemonRef === b.linkedPokemonRef &&
    a.linkedPokemon === b.linkedPokemon &&
    a.linkedNpc === b.linkedNpc &&
    areStringArraysEqual(a.types, b.types) &&
    areStringArraysEqual(a.statuses, b.statuses) &&
    areStatsSummariesEqual(a.statsSummary, b.statsSummary)
  );
}

export function MapTab({ data, onOpenSkillCheck }: MapTabProps) {
  const italianFallbackLangProps = useItalianFallbackLangProps();

  const uiRole = useGameStore((s) => s.uiRole);
  const localMapState = useGameStore((s) => s.mapState);
  const localTrainer = useGameStore((s) => s.trainer);
  const localTeam = useGameStore((s) => s.team);
  const localWildRoster = useGameStore((s) => s.wildRoster);
  const localNpcRoster = useGameStore((s) => s.npcRoster);
  const saveNpcTrainer = useGameStore((s) => s.saveNpcTrainer);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const updateLocalTrainer = useGameStore((s) => s.updateTrainer);
  const updateLocalPokemon = useGameStore((s) => s.updatePokemon);

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomMapState = useRoomStore((s) => s.roomDoc?.mapState);
  const roomWildRoster = useRoomStore((s) => s.roomDoc?.wildRoster);
  const roomNpcRoster = useRoomStore((s) => s.roomDoc?.npcRoster);
  const roomPlayersMap = useRoomStore((s) => s.roomDoc?.players);
  const roomHideEnemyDetails = useRoomStore((s) => s.roomDoc?.hideEnemyDetails);
  const playerId = useRoomStore((s) => s.playerId);
  const setRoomActiveMap = useRoomStore((s) => s.setRoomActiveMap);
  const upsertRoomMapScene = useRoomStore((s) => s.upsertRoomMapScene);
  const patchRoomMapScene = useRoomStore((s) => s.patchRoomMapScene);
  const removeRoomMapScene = useRoomStore((s) => s.removeRoomMapScene);
  const toggleRoomMapTerrainCell = useRoomStore((s) => s.toggleRoomMapTerrainCell);
  const setRoomMapFogEnabled = useRoomStore((s) => s.setRoomMapFogEnabled);
  const toggleRoomMapFogCell = useRoomStore((s) => s.toggleRoomMapFogCell);
  const setRoomMapFogCells = useRoomStore((s) => s.setRoomMapFogCells);
  const upsertRoomMapHotspot = useRoomStore((s) => s.upsertRoomMapHotspot);
  const removeRoomMapHotspot = useRoomStore((s) => s.removeRoomMapHotspot);
  const advanceRoomMapTurn = useRoomStore((s) => s.advanceRoomMapTurn);
  const stepRoomMapTurnBackward = useRoomStore(
    (s) => s.stepRoomMapTurnBackward,
  );
  const setRoomActiveMapTurn = useRoomStore((s) => s.setRoomActiveMapTurn);
  const resetRoomMapTurns = useRoomStore((s) => s.resetRoomMapTurns);
  const moveRoomMapToken = useRoomStore((s) => s.moveRoomMapToken);
  const patchRoomMapToken = useRoomStore((s) => s.patchRoomMapToken);
  const patchRoomMapTokenWithSheet = useRoomStore(
    (s) => s.patchRoomMapTokenWithSheet,
  );
  const upsertRoomMapToken = useRoomStore((s) => s.upsertRoomMapToken);
  const upsertRoomMapTokensBatch = useRoomStore(
    (s) => s.upsertRoomMapTokensBatch,
  );
  const removeRoomMapToken = useRoomStore((s) => s.removeRoomMapToken);
  const clearRoomMapTokens = useRoomStore((s) => s.clearRoomMapTokens);
  const sendRoomMapPing = useRoomStore((s) => s.sendRoomMapPing);
  const applyRoomPokemonCenterHeal = useRoomStore(
    (s) => s.applyRoomPokemonCenterHeal,
  );
  const updateRoomPokemon = useRoomStore((s) => s.updateRoomPokemon);
  const saveRoomNpcTrainer = useRoomStore((s) => s.saveRoomNpcTrainer);
  const masterUpdateRoomPlayerTrainer = useRoomStore(
    (s) => s.masterUpdateRoomPlayerTrainer,
  );

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting') && hasRoomDoc,
  );
  const isMaster = isRoomLive ? roomRole === 'master' : uiRole === 'master';
  const activeDefenseMode =
    isRoomLive && roomDefenseMode ? roomDefenseMode : defenseMode;

  const mapState: RoomMapState = useMemo(() => {
    if (isRoomLive && roomMapState) {
      return roomMapState;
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
    mapState.maps.find((m) => m.id === effectiveMapId) ??
    mapState.maps[0] ?? {
      id: 'map_default',
      name: 'Mappa',
      mode: 'exploration',
      backgroundKind: 'preset',
      presetId: 'summer-resort-town',
      aspectRatio: 1.35,
      showGrid: false,
      snapToGrid: false,
      gridCols: 12,
      gridRows: 9,
      metersPerCell: 10,
      terrain: {},
      fogEnabled: false,
      fogCells: [],
      tokens: [],
      hotspots: [],
      updatedAt: 0,
    };

  const [activeTool, setActiveTool] = useState<MapToolId>('select');
  const effectiveActiveTool = sanitizeActiveMapTool(activeTool, {
    isMaster,
    fogEnabled: activeScene.fogEnabled,
  });
  if (effectiveActiveTool !== activeTool) {
    setActiveTool('select');
  }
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
  const [clearTokensConfirmOpen, setClearTokensConfirmOpen] = useState(false);
  const [clearingTokensBusy, setClearingTokensBusy] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'error';
  } | null>(null);
  const pingThrottleRef = useRef<PingThrottleState>(createPingThrottleState());

  const showNotice = (msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message: msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === msg ? null : curr));
    }, 3500);
  };

  const getRoomErrorMessage = (fallback: string, explicitReason?: string): string => {
    if (explicitReason && explicitReason.trim()) return explicitReason.trim();
    const storeErr = useRoomStore.getState().errorMessage;
    if (storeErr && storeErr.trim()) return storeErr.trim();
    return fallback;
  };

  const showErrorNotice = (fallback: string, explicitReason?: string): string => {
    const msg = getRoomErrorMessage(fallback, explicitReason);
    showNotice(msg, 'error');
    return msg;
  };

  const setActiveMapAction = async (mapId: string): Promise<boolean> => {
    if (isRoomLive) return setRoomActiveMap(mapId);
    mutateLocalMapState((prev) => applySetActiveMap(prev, mapId));
    return true;
  };

  const upsertSceneAction = async (
    scene: RoomMapScene,
    options?: { setActive?: boolean },
  ): Promise<boolean> => {
    if (isRoomLive) return upsertRoomMapScene(scene, options);
    mutateLocalMapState((prev) => applyUpsertMapScene(prev, scene, options));
    return true;
  };

  const patchSceneAction = async (
    mapId: string,
    patch: MapSceneMetadataPatch,
  ): Promise<boolean> => {
    if (isRoomLive) return patchRoomMapScene(mapId, patch);
    mutateLocalMapState((prev) => applyPatchMapScene(prev, mapId, patch));
    return true;
  };

  const removeSceneAction = async (mapId: string): Promise<boolean> => {
    if (isRoomLive) return removeRoomMapScene(mapId);
    mutateLocalMapState((prev) => applyRemoveMapScene(prev, mapId));
    return true;
  };

  const toggleTerrainCellAction = async (
    mapId: string,
    col: number,
    row: number,
    terrainKind: TerrainTileKind | null,
  ): Promise<boolean> => {
    if (isRoomLive) return toggleRoomMapTerrainCell(mapId, col, row, terrainKind);
    mutateLocalMapState((prev) =>
      applyToggleTerrainCell(prev, mapId, col, row, terrainKind),
    );
    return true;
  };

  const setFogEnabledAction = async (
    mapId: string,
    fogEnabled: boolean,
  ): Promise<boolean> => {
    if (isRoomLive) return setRoomMapFogEnabled(mapId, fogEnabled);
    mutateLocalMapState((prev) => applySetFogEnabled(prev, mapId, fogEnabled));
    return true;
  };

  const toggleFogCellAction = async (
    mapId: string,
    col: number,
    row: number,
    mode: 'cover' | 'reveal',
  ): Promise<boolean> => {
    if (isRoomLive) return toggleRoomMapFogCell(mapId, col, row, mode);
    mutateLocalMapState((prev) =>
      applyToggleFogCell(prev, mapId, col, row, mode),
    );
    return true;
  };

  const patchFogCellsAction = async (
    mapId: string,
    addKeys: readonly string[],
    removeKeys: readonly string[],
    fogEnabled?: boolean,
  ): Promise<boolean> => {
    if (isRoomLive) {
      const { patchRoomMapFogCells } = await import('../store/liveRoomRuntime');
      return patchRoomMapFogCells(mapId, addKeys, removeKeys, fogEnabled);
    }
    mutateLocalMapState((prev) =>
      applyPatchFogCells(prev, mapId, addKeys, removeKeys, fogEnabled),
    );
    return true;
  };

  const setFogCellsAction = async (
    mapId: string,
    fogCells: readonly string[],
    fogEnabled?: boolean,
  ): Promise<boolean> => {
    if (isRoomLive) return setRoomMapFogCells(mapId, fogCells, fogEnabled);
    mutateLocalMapState((prev) =>
      applySetFogCells(prev, mapId, fogCells, fogEnabled),
    );
    return true;
  };

  const upsertHotspotAction = async (
    mapId: string,
    hotspot: MapHotspot,
  ): Promise<boolean> => {
    if (isRoomLive) return upsertRoomMapHotspot(mapId, hotspot);
    mutateLocalMapState((prev) => applyUpsertMapHotspot(prev, mapId, hotspot));
    return true;
  };

  const removeHotspotAction = async (
    mapId: string,
    hotspotId: string,
  ): Promise<boolean> => {
    if (isRoomLive) return removeRoomMapHotspot(mapId, hotspotId);
    mutateLocalMapState((prev) => applyRemoveMapHotspot(prev, mapId, hotspotId));
    return true;
  };

  const advanceTurnAction = async (): Promise<boolean> => {
    if (isRoomLive) return advanceRoomMapTurn();
    mutateLocalMapState((prev) => applyAdvanceMapTurn(prev));
    return true;
  };

  const stepTurnBackwardAction = async (): Promise<boolean> => {
    if (isRoomLive) return stepRoomMapTurnBackward();
    mutateLocalMapState((prev) => applyStepMapTurnBackward(prev));
    return true;
  };

  const setActiveTurnAction = async (
    tokenId: string | null,
  ): Promise<boolean> => {
    if (isRoomLive) return setRoomActiveMapTurn(tokenId);
    mutateLocalMapState((prev) => applySetActiveMapTurn(prev, tokenId));
    return true;
  };

  const resetTurnsAction = async (): Promise<boolean> => {
    if (isRoomLive) return resetRoomMapTurns();
    mutateLocalMapState((prev) => applyResetMapTurns(prev));
    return true;
  };

  const moveTokenAction = async (
    mapId: string,
    tokenId: string,
    x: number,
    y: number,
  ): Promise<boolean> => {
    if (isRoomLive) return moveRoomMapToken(mapId, tokenId, x, y);
    mutateLocalMapState((prev) => applyMoveMapToken(prev, mapId, tokenId, x, y));
    return true;
  };

  const patchTokenAction = async (
    mapId: string,
    tokenId: string,
    patch: MapTokenPatch,
  ): Promise<boolean> => {
    if (isRoomLive) return patchRoomMapToken(mapId, tokenId, patch);
    mutateLocalMapState((prev) => applyPatchMapToken(prev, mapId, tokenId, patch));
    return true;
  };

  const upsertTokenAction = async (
    mapId: string,
    token: MapToken,
  ): Promise<boolean> => {
    if (isRoomLive) return upsertRoomMapToken(mapId, token);
    mutateLocalMapState((prev) => applyUpsertMapToken(prev, mapId, token));
    return true;
  };

  const upsertTokensBatchAction = async (
    mapId: string,
    tokens: readonly MapToken[],
  ): Promise<boolean> => {
    if (tokens.length === 0) return true;
    if (isRoomLive) return upsertRoomMapTokensBatch(mapId, tokens);
    mutateLocalMapState((prev) => applyUpsertMapTokensBatch(prev, mapId, tokens));
    return true;
  };

  const removeTokenAction = async (
    mapId: string,
    tokenId: string,
  ): Promise<boolean> => {
    if (isRoomLive) return removeRoomMapToken(mapId, tokenId);
    mutateLocalMapState((prev) => applyRemoveMapToken(prev, mapId, tokenId));
    return true;
  };

  const clearTokensAction = async (mapId: string): Promise<boolean> => {
    if (isRoomLive) return clearRoomMapTokens(mapId);
    mutateLocalMapState((prev) => applyClearMapTokens(prev, mapId));
    return true;
  };

  const sendPingAction = async (
    mapId: string,
    x: number,
    y: number,
    name: string,
    color: string = '#D99B26',
  ): Promise<boolean> => {
    if (isRoomLive) return sendRoomMapPing(mapId, x, y, name, color);
    mutateLocalMapState((prev) => applyMapPing(prev, mapId, x, y, name, color));
    return true;
  };

  const wildRoster = useMemo(
    () => (isRoomLive ? (roomWildRoster ?? []) : localWildRoster),
    [isRoomLive, roomWildRoster, localWildRoster],
  );
  const npcRoster = useMemo(
    () => (isRoomLive ? (roomNpcRoster ?? []) : localNpcRoster),
    [isRoomLive, roomNpcRoster, localNpcRoster],
  );
  const roomPlayers = useMemo(() => roomPlayersMap ?? {}, [roomPlayersMap]);

  const resolveCtx: TokenSheetResolveContext = useMemo(() => {
    const baseCtx: Omit<TokenSheetResolveContext, 'rosterIndex'> = {
      isRoomLive,
      localPlayerId: playerId || 'local',
      localTrainer,
      localTeam,
      players: roomPlayers,
      wildRoster,
      npcRoster,
      speciesMap: data?.speciesMap ?? {},
      defenseMode: activeDefenseMode,
    };
    return {
      ...baseCtx,
      rosterIndex: buildTokenSheetResolveIndex(baseCtx),
    };
  }, [
    isRoomLive,
    playerId,
    localTrainer,
    localTeam,
    roomPlayers,
    wildRoster,
    npcRoster,
    data?.speciesMap,
    activeDefenseMode,
  ]);

  const prevResolvedByIdRef = useRef<Record<string, ResolvedTokenView> | null>(
    null,
  );
  const resolvedById = useMemo(() => {
    const prev = prevResolvedByIdRef.current;
    const next: Record<string, ResolvedTokenView> = {};
    let allReused = prev !== null;
    for (const token of activeScene.tokens) {
      const fresh = resolveTokenLiveSheet(token, resolveCtx);
      const existing =
        prev && Object.prototype.hasOwnProperty.call(prev, token.id)
          ? prev[token.id]
          : undefined;
      if (existing && isResolvedTokenViewEqual(existing, fresh)) {
        next[token.id] = existing;
      } else {
        next[token.id] = fresh;
        allReused = false;
      }
    }
    if (
      allReused &&
      prev &&
      Object.keys(prev).length === Object.keys(next).length
    ) {
      return prev;
    }
    prevResolvedByIdRef.current = next;
    return next;
  }, [activeScene.tokens, resolveCtx]);

  const activeSceneAssetId =
    isRoomLive &&
    activeScene.backgroundKind === 'image' &&
    !activeScene.imageUrl &&
    activeScene.imageAssetId
      ? activeScene.imageAssetId
      : undefined;
  const cachedActiveMapAssetUrl = useRoomStore((s) =>
    activeSceneAssetId ? s.mapAssetUrlsById[activeSceneAssetId] : undefined,
  );
  const activeMapAssetStatus = useRoomStore((s) =>
    activeSceneAssetId ? s.mapAssetStatusById[activeSceneAssetId] : undefined,
  );
  const ensureRoomMapAssetLoaded = useRoomStore(
    (s) => s.ensureRoomMapAssetLoaded,
  );

  useEffect(() => {
    if (
      !activeSceneAssetId ||
      cachedActiveMapAssetUrl ||
      activeMapAssetStatus === 'loading' ||
      activeMapAssetStatus === 'error'
    ) {
      return;
    }
    void ensureRoomMapAssetLoaded(activeSceneAssetId);
  }, [
    activeSceneAssetId,
    cachedActiveMapAssetUrl,
    activeMapAssetStatus,
    ensureRoomMapAssetLoaded,
  ]);

  const handleRetryMapAsset = useCallback(() => {
    if (!activeSceneAssetId) return;
    void ensureRoomMapAssetLoaded(activeSceneAssetId);
  }, [activeSceneAssetId, ensureRoomMapAssetLoaded]);

  const hideEnemyDetails = Boolean(isRoomLive && roomHideEnemyDetails);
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
    if (isRoomLive) {
      const all = Object.values(roomPlayers);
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
  }, [isRoomLive, roomPlayers, isMaster, playerId, localTrainer, localTeam]);

  const getPokemonStats = (pkmn: PokemonInstance) => {
    const sp = data?.speciesMap[pkmn.speciesId];
    if (sp) {
      const st = calculateBaseStats(pkmn, sp, activeDefenseMode);
      return { maxHp: Math.max(1, st.maxHp), maxWill: Math.max(1, st.maxWill) };
    }
    return { maxHp: Math.max(1, pkmn.currentHp || 6), maxWill: 4 };
  };

  const resolveNpcPokemonRef = (
    refId: string,
  ): { npcId: string; instanceId: string } | null => {
    if (!refId.startsWith('npc:')) return null;
    const rest = refId.slice(4);
    const sepIdx = rest.indexOf(':');
    if (sepIdx === -1) return null;
    const npcId = rest.slice(0, sepIdx);
    const instanceId = rest.slice(sepIdx + 1);
    if (!npcRoster.some((n) => n.id === npcId)) return null;
    return { npcId, instanceId };
  };

  const updateNpcPokemonByRef = async (
    refId: string,
    patch: Partial<PokemonInstance>,
  ): Promise<{ handled: boolean; ok: boolean }> => {
    if (!refId.startsWith('npc:')) return { handled: false, ok: true };
    const rest = refId.slice(4);
    const sepIdx = rest.indexOf(':');
    if (sepIdx === -1) return { handled: false, ok: true };
    const npcId = rest.slice(0, sepIdx);
    const instanceId = rest.slice(sepIdx + 1);
    const npc = npcRoster.find((n) => n.id === npcId);
    if (!npc) return { handled: false, ok: true };
    const updatedNpc = {
      ...npc,
      team: (npc.team ?? []).map((p) =>
        p.instanceId === instanceId ? { ...p, ...patch } : p,
      ),
    };
    if (isRoomLive) {
      const ok = await saveRoomNpcTrainer(updatedNpc);
      return { handled: true, ok };
    }
    saveNpcTrainer(updatedNpc);
    return { handled: true, ok: true };
  };

  const buildTokenFromPokemon = (
    pkmn: PokemonInstance,
    affiliation: MapToken['affiliation'],
    ownerPlayerId?: string,
    ownerName?: string,
    extraOccupied: ReadonlyArray<Pick<MapToken, 'x' | 'y'>> = [],
  ): MapToken => {
    const { maxHp, maxWill } = getPokemonStats(pkmn);
    const sp = data?.speciesMap[pkmn.speciesId];
    const isNpcPokemon = Boolean(ownerPlayerId?.startsWith('npc:'));
    const refId = isNpcPokemon
      ? `${ownerPlayerId}:${pkmn.instanceId}`
      : isRoomLive
        ? `${ownerPlayerId ?? 'wild'}:${pkmn.instanceId}`
        : pkmn.instanceId;
    const pos = findSpreadTokenPosition(activeScene, affiliation, extraOccupied);
    return {
      id: generateMapEntityId('tok'),
      kind: 'pokemon',
      name: pkmn.nickname,
      affiliation,
      ownerPlayerId: ownerPlayerId ?? (isRoomLive ? playerId : 'local'),
      ownerName,
      linkedPokemonRefId: refId,
      speciesId: pkmn.speciesId,
      typePrimary: sp?.types[0],
      x: pos.x,
      y: pos.y,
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
  };

  const buildTokenFromTrainer = (
    trainerName: string,
    ownerPlayerId: string,
    affiliation: MapToken['affiliation'],
    hp: number = 6,
    will: number = 4,
    extraOccupied: ReadonlyArray<Pick<MapToken, 'x' | 'y'>> = [],
  ): MapToken => {
    const isNpc = ownerPlayerId.startsWith('npc:');
    const npcId = isNpc ? ownerPlayerId.slice(4) : undefined;
    const pos = findSpreadTokenPosition(activeScene, affiliation, extraOccupied);
    return {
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
      x: pos.x,
      y: pos.y,
      size: 1,
      currentHp: Math.max(1, hp),
      maxHp: Math.max(1, hp),
      currentWill: Math.max(0, will),
      maxWill: Math.max(1, will),
      movementCells: 4,
      initiative: 8,
      statuses: [],
    };
  };

  const handleAddTokenFromPokemon = async (
    pkmn: PokemonInstance,
    affiliation: MapToken['affiliation'],
    ownerPlayerId?: string,
    ownerName?: string,
  ) => {
    const token = buildTokenFromPokemon(
      pkmn,
      affiliation,
      ownerPlayerId,
      ownerName,
    );
    const ok = await upsertTokenAction(activeScene.id, token);
    if (!ok) {
      showErrorNotice('Impossibile aggiungere il token alla mappa.');
      return;
    }
    setSelectedTokenId(token.id);
    showNotice(`${token.name} collegato e aggiunto alla mappa.`);
  };

  const handleAddTokenFromTrainer = async (
    trainerName: string,
    ownerPlayerId: string,
    affiliation: MapToken['affiliation'],
    hp: number = 6,
    will: number = 4,
    _avatarUrl?: string,
  ) => {
    const token = buildTokenFromTrainer(
      trainerName,
      ownerPlayerId,
      affiliation,
      hp,
      will,
    );
    const ok = await upsertTokenAction(activeScene.id, token);
    if (!ok) {
      showErrorNotice('Impossibile aggiungere il token alla mappa.');
      return;
    }
    setSelectedTokenId(token.id);
    showNotice(`${token.name} collegato e aggiunto alla mappa.`);
  };

  const handleAddGenericToken = async () => {
    if (isRoomLive && !isMaster) return;
    const pos = findSpreadTokenPosition(activeScene, 'enemy');
    const token: MapToken = {
      id: generateMapEntityId('tok'),
      kind: 'marker',
      name: `Segnalino ${activeScene.tokens.length + 1}`,
      affiliation: 'enemy',
      avatarText: `S${activeScene.tokens.length + 1}`,
      x: pos.x,
      y: pos.y,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 6,
      statuses: [],
    };
    const ok = await upsertTokenAction(activeScene.id, token);
    if (!ok) {
      showErrorNotice('Impossibile aggiungere il segnalino alla mappa.');
      return;
    }
    setSelectedTokenId(token.id);
  };

  const handleDeployTokenGroup = async (group: MapTokenDeployGroup) => {
    if (!isMaster) return;
    const placedTrainerIds = new Set<string>();
    const placedPokemonRefs = new Set<string>();
    const placedNpcIds = new Set<string>();
    for (const tok of activeScene.tokens) {
      if (tok.linkedTrainerPlayerId) {
        placedTrainerIds.add(tok.linkedTrainerPlayerId);
      }
      if (tok.linkedPokemonRefId) {
        placedPokemonRefs.add(tok.linkedPokemonRefId);
      }
      if (tok.linkedNpcId) {
        placedNpcIds.add(tok.linkedNpcId);
      }
    }

    const batch: MapToken[] = [];
    if (group === 'team') {
      for (const pl of playersForLibrary) {
        if (!placedTrainerIds.has(pl.playerId)) {
          batch.push(
            buildTokenFromTrainer(
              pl.trainerName,
              pl.playerId,
              'ally',
              pl.hp,
              pl.will,
              batch,
            ),
          );
        }
        for (const pkmn of pl.team) {
          if (
            !placedPokemonRefs.has(`${pl.playerId}:${pkmn.instanceId}`) &&
            !placedPokemonRefs.has(pkmn.instanceId)
          ) {
            batch.push(
              buildTokenFromPokemon(
                pkmn,
                'ally',
                pl.playerId,
                pl.trainerName,
                batch,
              ),
            );
          }
        }
      }
    } else if (group === 'wild') {
      for (const pkmn of wildRoster) {
        if (
          !placedPokemonRefs.has(`wild:${pkmn.instanceId}`) &&
          !placedPokemonRefs.has(pkmn.instanceId)
        ) {
          batch.push(
            buildTokenFromPokemon(
              pkmn,
              'wild',
              undefined,
              'Selvatico',
              batch,
            ),
          );
        }
      }
    } else if (group === 'npc') {
      for (const npc of npcRoster) {
        if (!placedNpcIds.has(npc.id)) {
          batch.push(
            buildTokenFromTrainer(
              npc.name,
              `npc:${npc.id}`,
              'npc',
              6,
              4,
              batch,
            ),
          );
        }
        for (const pkmn of npc.team ?? []) {
          if (!placedPokemonRefs.has(`npc:${npc.id}:${pkmn.instanceId}`)) {
            batch.push(
              buildTokenFromPokemon(
                pkmn,
                'enemy',
                `npc:${npc.id}`,
                npc.name,
                batch,
              ),
            );
          }
        }
      }
    }

    if (batch.length === 0) {
      showNotice('Tutti i token di questo gruppo sono già in mappa.');
      return;
    }

    const ok = await upsertTokensBatchAction(activeScene.id, batch);
    if (!ok) {
      showErrorNotice('Impossibile schierare i token sulla mappa.');
      return;
    }
    showNotice(
      batch.length === 1
        ? `${batch[0]?.name ?? '1 token'} schierato sulla mappa.`
        : `${batch.length} token schierati sulla mappa.`,
    );
  };

  const handleConfirmClearTokens = async () => {
    if (!isMaster) return;
    setClearingTokensBusy(true);
    try {
      const ok = await clearTokensAction(activeScene.id);
      if (!ok) {
        showErrorNotice('Impossibile svuotare i token della mappa.');
        return;
      }
      setSelectedTokenId(null);
      setClearTokensConfirmOpen(false);
      showNotice('Tutti i token rimossi dalla scena.');
    } finally {
      setClearingTokensBusy(false);
    }
  };

  const handleAdjustTokenHp = async (token: MapToken, delta: number) => {
    const rv = resolvedById[token.id];
    const maxHp = rv?.maxHp ?? token.maxHp;
    const baseHp = rv?.currentHp ?? token.currentHp;
    const nextHp = Math.max(0, Math.min(maxHp, baseHp + delta));

    if (isRoomLive && isMaster) {
      if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
        const npcRef = resolveNpcPokemonRef(rv.linkedPokemonRef);
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { currentHp: nextHp, maxHp },
          npcRef
            ? {
                kind: 'npc_pokemon',
                npcId: npcRef.npcId,
                instanceId: npcRef.instanceId,
                patch: { currentHp: nextHp },
              }
            : {
                kind: 'pokemon',
                refId: rv.linkedPokemonRef,
                patch: { currentHp: nextHp },
              },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile aggiornare i PS su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
      if (
        rv?.linkType === 'trainer' &&
        rv.linkedPlayerId &&
        rv.linkedPlayerId !== playerId
      ) {
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { currentHp: nextHp, maxHp },
          {
            kind: 'player_trainer',
            targetPlayerId: rv.linkedPlayerId,
            trainerPatch: { trainerSheetPatch: { currentHp: nextHp } },
          },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile aggiornare i PS su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
    }

    const mapOk = await patchTokenAction(activeScene.id, token.id, {
      currentHp: nextHp,
      maxHp,
    });
    if (!mapOk) {
      showErrorNotice('Impossibile salvare i PS sul token in mappa.');
      return;
    }

    let sheetOk = true;
    let sheetReason: string | undefined;

    if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
      const npcRes = await updateNpcPokemonByRef(rv.linkedPokemonRef, {
        currentHp: nextHp,
      });
      if (npcRes.handled) {
        sheetOk = npcRes.ok;
      } else if (isRoomLive) {
        sheetOk = await updateRoomPokemon(rv.linkedPokemonRef, {
          currentHp: nextHp,
        });
      } else {
        updateLocalPokemon(rv.linkedPokemonRef, { currentHp: nextHp });
      }
    } else if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ currentHp: nextHp });
        } else if (isMaster) {
          const res = await masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { currentHp: nextHp },
          });
          sheetOk = res.ok;
          sheetReason = res.reason;
        }
      } else {
        updateLocalTrainer({ currentHp: nextHp });
      }
    }

    if (!sheetOk) {
      showErrorNotice(
        'PS aggiornati sul token, ma impossibile sincronizzare la scheda.',
        sheetReason,
      );
    }
  };

  const handleAdjustTokenWill = async (token: MapToken, delta: number) => {
    const rv = resolvedById[token.id];
    const maxWill = rv?.maxWill ?? token.maxWill ?? 4;
    const baseWill = rv?.currentWill ?? token.currentWill ?? maxWill;
    const nextWill = Math.max(0, Math.min(maxWill, baseWill + delta));

    if (isRoomLive && isMaster) {
      if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
        const npcRef = resolveNpcPokemonRef(rv.linkedPokemonRef);
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { currentWill: nextWill, maxWill },
          npcRef
            ? {
                kind: 'npc_pokemon',
                npcId: npcRef.npcId,
                instanceId: npcRef.instanceId,
                patch: { currentWill: nextWill },
              }
            : {
                kind: 'pokemon',
                refId: rv.linkedPokemonRef,
                patch: { currentWill: nextWill },
              },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile aggiornare i PV su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
      if (
        rv?.linkType === 'trainer' &&
        rv.linkedPlayerId &&
        rv.linkedPlayerId !== playerId
      ) {
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { currentWill: nextWill, maxWill },
          {
            kind: 'player_trainer',
            targetPlayerId: rv.linkedPlayerId,
            trainerPatch: { trainerSheetPatch: { currentWill: nextWill } },
          },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile aggiornare i PV su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
    }

    const mapOk = await patchTokenAction(activeScene.id, token.id, {
      currentWill: nextWill,
      maxWill,
    });
    if (!mapOk) {
      showErrorNotice('Impossibile salvare i PV sul token in mappa.');
      return;
    }

    let sheetOk = true;
    let sheetReason: string | undefined;

    if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
      const npcRes = await updateNpcPokemonByRef(rv.linkedPokemonRef, {
        currentWill: nextWill,
      });
      if (npcRes.handled) {
        sheetOk = npcRes.ok;
      } else if (isRoomLive) {
        sheetOk = await updateRoomPokemon(rv.linkedPokemonRef, {
          currentWill: nextWill,
        });
      } else {
        updateLocalPokemon(rv.linkedPokemonRef, { currentWill: nextWill });
      }
    } else if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ currentWill: nextWill });
        } else if (isMaster) {
          const res = await masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { currentWill: nextWill },
          });
          sheetOk = res.ok;
          sheetReason = res.reason;
        }
      } else {
        updateLocalTrainer({ currentWill: nextWill });
      }
    }

    if (!sheetOk) {
      showErrorNotice(
        'PV aggiornati sul token, ma impossibile sincronizzare la scheda.',
        sheetReason,
      );
    }
  };

  const handleToggleTokenStatus = async (token: MapToken, statusCode: string) => {
    const rv = resolvedById[token.id];
    if (rv?.linkType === 'pokemon' && rv.linkedPokemon && rv.linkedPokemonRef) {
      const nextActiveStatuses = toggleActiveStatusByTokenCode(
        rv.linkedPokemon.statuses,
        statusCode,
      );
      const nextTokenStatuses = activeStatusesToTokenCodes(nextActiveStatuses);
      if (isRoomLive && isMaster) {
        const npcRef = resolveNpcPokemonRef(rv.linkedPokemonRef);
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { statuses: nextTokenStatuses },
          npcRef
            ? {
                kind: 'npc_pokemon',
                npcId: npcRef.npcId,
                instanceId: npcRef.instanceId,
                patch: { statuses: nextActiveStatuses },
              }
            : {
                kind: 'pokemon',
                refId: rv.linkedPokemonRef,
                patch: { statuses: nextActiveStatuses },
              },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile aggiornare gli stati su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
      let sheetOk = true;
      const npcRes = await updateNpcPokemonByRef(rv.linkedPokemonRef, {
        statuses: nextActiveStatuses,
      });
      if (npcRes.handled) {
        sheetOk = npcRes.ok;
      } else if (isRoomLive) {
        sheetOk = await updateRoomPokemon(rv.linkedPokemonRef, {
          statuses: nextActiveStatuses,
        });
      } else {
        updateLocalPokemon(rv.linkedPokemonRef, {
          statuses: nextActiveStatuses,
        });
      }
      if (!sheetOk) {
        showErrorNotice('Impossibile aggiornare gli stati sulla scheda.');
        return;
      }
      const mapOk = await patchTokenAction(activeScene.id, token.id, {
        statuses: nextTokenStatuses,
      });
      if (!mapOk) {
        showErrorNotice(
          'Stato aggiornato sulla scheda, ma impossibile salvare sul token.',
        );
      }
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
      const nextTokenStatuses = activeStatusesToTokenCodes(nextActiveStatuses);
      if (isRoomLive && isMaster && rv.linkedPlayerId !== playerId) {
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { statuses: nextTokenStatuses },
          {
            kind: 'player_trainer',
            targetPlayerId: rv.linkedPlayerId,
            trainerPatch: { trainerSheetPatch: { statuses: nextActiveStatuses } },
          },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile aggiornare gli stati su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
      let sheetOk = true;
      let sheetReason: string | undefined;
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ statuses: nextActiveStatuses });
        } else if (isMaster) {
          const res = await masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { statuses: nextActiveStatuses },
          });
          sheetOk = res.ok;
          sheetReason = res.reason;
        }
      } else {
        updateLocalTrainer({ statuses: nextActiveStatuses });
      }
      if (!sheetOk) {
        showErrorNotice(
          'Impossibile aggiornare gli stati sulla scheda.',
          sheetReason,
        );
        return;
      }
      const mapOk = await patchTokenAction(activeScene.id, token.id, {
        statuses: nextTokenStatuses,
      });
      if (!mapOk) {
        showErrorNotice(
          'Stato aggiornato sulla scheda, ma impossibile salvare sul token.',
          sheetReason,
        );
      }
      return;
    }

    const nextStatuses = token.statuses.includes(statusCode)
      ? token.statuses.filter((s) => s !== statusCode)
      : [...token.statuses, statusCode];
    const mapOk = await patchTokenAction(activeScene.id, token.id, {
      statuses: nextStatuses,
    });
    if (!mapOk) {
      showErrorNotice('Impossibile aggiornare gli stati del token.');
    }
  };

  const handleClearTokenStatuses = async (token: MapToken) => {
    const rv = resolvedById[token.id];

    if (isRoomLive && isMaster) {
      if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
        const npcRef = resolveNpcPokemonRef(rv.linkedPokemonRef);
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { statuses: [] },
          npcRef
            ? {
                kind: 'npc_pokemon',
                npcId: npcRef.npcId,
                instanceId: npcRef.instanceId,
                patch: { statuses: [] },
              }
            : {
                kind: 'pokemon',
                refId: rv.linkedPokemonRef,
                patch: { statuses: [] },
              },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile pulire gli stati su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
      if (
        rv?.linkType === 'trainer' &&
        rv.linkedPlayerId &&
        rv.linkedPlayerId !== playerId
      ) {
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { statuses: [] },
          {
            kind: 'player_trainer',
            targetPlayerId: rv.linkedPlayerId,
            trainerPatch: { trainerSheetPatch: { statuses: [] } },
          },
        );
        if (!res.ok) {
          showErrorNotice(
            'Impossibile pulire gli stati su mappa e scheda.',
            res.reason,
          );
        }
        return;
      }
    }

    let sheetOk = true;
    let sheetReason: string | undefined;

    if (rv?.linkType === 'pokemon' && rv.linkedPokemonRef) {
      const npcRes = await updateNpcPokemonByRef(rv.linkedPokemonRef, {
        statuses: [],
      });
      if (npcRes.handled) {
        sheetOk = npcRes.ok;
      } else if (isRoomLive) {
        sheetOk = await updateRoomPokemon(rv.linkedPokemonRef, { statuses: [] });
      } else {
        updateLocalPokemon(rv.linkedPokemonRef, { statuses: [] });
      }
    } else if (rv?.linkType === 'trainer' && rv.linkedPlayerId) {
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ statuses: [] });
        } else if (isMaster) {
          const res = await masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { statuses: [] },
          });
          sheetOk = res.ok;
          sheetReason = res.reason;
        }
      } else {
        updateLocalTrainer({ statuses: [] });
      }
    }
    if (!sheetOk) {
      showErrorNotice(
        'Impossibile pulire gli stati sulla scheda.',
        sheetReason,
      );
      return;
    }
    const mapOk = await patchTokenAction(activeScene.id, token.id, {
      statuses: [],
    });
    if (!mapOk) {
      showErrorNotice(
        'Stati puliti sulla scheda, ma impossibile salvare sul token.',
        sheetReason,
      );
    }
  };

  const handleUploadTokenAvatar = async (
    token: MapToken,
    dataUrl: string,
  ): Promise<string | null> => {
    const rv = resolvedById[token.id];
    const isLinkedTrainer = Boolean(rv?.linkType === 'trainer' && rv.linkedPlayerId);
    const isLinkedNpc = Boolean(rv?.linkType === 'npc' && rv.linkedNpc && isMaster);

    const currentRoomDoc = isRoomLive ? useRoomStore.getState().roomDoc : null;
    if (currentRoomDoc) {
      const budgetError = validateMapTokenAvatarRoomBudget(currentRoomDoc, {
        sceneId: activeScene.id,
        tokenId: token.id,
        nextDataUrl: dataUrl,
        linkedPlayerId:
          isLinkedTrainer && rv?.linkedPlayerId ? rv.linkedPlayerId : undefined,
        linkedNpcId:
          !isLinkedTrainer && isLinkedNpc && rv?.linkedNpc
            ? rv.linkedNpc.id
            : undefined,
      });
      if (budgetError) {
        showNotice(budgetError, 'error');
        return budgetError;
      }
    }

    if (isLinkedTrainer && rv?.linkedPlayerId) {
      if (
        isRoomLive &&
        isMaster &&
        rv.linkedPlayerId !== playerId &&
        token.customImageUrl
      ) {
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { customImageUrl: undefined },
          {
            kind: 'player_trainer',
            targetPlayerId: rv.linkedPlayerId,
            trainerPatch: { trainerSheetPatch: { avatarUrl: dataUrl } },
          },
        );
        if (!res.ok) {
          return showErrorNotice(
            'Impossibile aggiornare la foto sulla scheda o sul token.',
            res.reason,
          );
        }
        showNotice('Foto aggiornata sulla scheda giocatore e sul token!');
        return null;
      }
      let sheetOk = true;
      let sheetReason: string | undefined;
      let successMsg = 'Foto profilo/token aggiornata sulla scheda!';
      if (isRoomLive) {
        if (rv.linkedPlayerId === playerId) {
          updateLocalTrainer({ avatarUrl: dataUrl });
          successMsg = 'Foto profilo/token aggiornata sulla tua scheda!';
        } else if (isMaster) {
          const res = await masterUpdateRoomPlayerTrainer(rv.linkedPlayerId, {
            trainerSheetPatch: { avatarUrl: dataUrl },
          });
          sheetOk = res.ok;
          sheetReason = res.reason;
          successMsg = 'Foto aggiornata sulla scheda giocatore e sul token!';
        }
      } else {
        updateLocalTrainer({ avatarUrl: dataUrl });
      }
      let mapOk = true;
      if (token.customImageUrl) {
        mapOk = await patchTokenAction(activeScene.id, token.id, {
          customImageUrl: undefined,
        });
      }
      if (!sheetOk || !mapOk) {
        return showErrorNotice(
          'Impossibile aggiornare la foto sulla scheda o sul token.',
          sheetReason,
        );
      }
      showNotice(successMsg);
      return null;
    }

    if (isLinkedNpc && rv?.linkedNpc) {
      const updatedNpc = { ...rv.linkedNpc, avatarUrl: dataUrl };
      if (isRoomLive && isMaster && token.customImageUrl) {
        const res = await patchRoomMapTokenWithSheet(
          activeScene.id,
          token.id,
          { customImageUrl: undefined },
          { kind: 'npc_trainer', npc: updatedNpc },
        );
        if (!res.ok) {
          return showErrorNotice(
            `Impossibile aggiornare la foto di ${rv.linkedNpc.name}.`,
            res.reason,
          );
        }
        showNotice(
          `Foto di ${rv.linkedNpc.name} aggiornata nel Roster PNG e sul token!`,
        );
        return null;
      }
      let sheetOk = true;
      if (isRoomLive) {
        sheetOk = await saveRoomNpcTrainer(updatedNpc);
      } else {
        saveNpcTrainer(updatedNpc);
      }
      let mapOk = true;
      if (token.customImageUrl) {
        mapOk = await patchTokenAction(activeScene.id, token.id, {
          customImageUrl: undefined,
        });
      }
      if (!sheetOk || !mapOk) {
        return showErrorNotice(
          `Impossibile aggiornare la foto di ${rv.linkedNpc.name}.`,
        );
      }
      showNotice(`Foto di ${rv.linkedNpc.name} aggiornata nel Roster PNG e sul token!`);
      return null;
    }

    const mapOk = await patchTokenAction(activeScene.id, token.id, {
      customImageUrl: dataUrl,
    });
    if (!mapOk) {
      return showErrorNotice('Impossibile salvare la foto del token.');
    }
    showNotice('Foto token aggiornata!');
    return null;
  };

  const handleDuplicateToken = async (token: MapToken) => {
    if (isRoomLive && !isMaster) return;
    const customImageBytes =
      token.customImageUrl && isDataUrl(token.customImageUrl)
        ? estimateDataUrlBytes(token.customImageUrl)
        : 0;
    const currentRoomDoc = isRoomLive ? useRoomStore.getState().roomDoc : null;
    if (currentRoomDoc && customImageBytes > 0) {
      const projectedBytes = estimateRoomImagesBytes(currentRoomDoc) + customImageBytes;
      if (projectedBytes > MAX_ROOM_IMAGES_BYTES) {
        showNotice(formatRoomImageBudgetError(projectedBytes), 'error');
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
      linkedNpcId: undefined,
    };
    const ok = await upsertTokenAction(activeScene.id, copy);
    if (!ok) {
      showErrorNotice('Impossibile duplicare il token.');
      return;
    }
    setSelectedTokenId(copy.id);
    showNotice(`Token "${copy.name}" duplicato.`);
  };

  const handleLinkTokenToSheet = async (token: MapToken, linkValue: string) => {
    if (isRoomLive && !isMaster) return;
    const clearedLinks: MapTokenPatch = {
      linkedTrainerPlayerId: undefined,
      linkedPokemonRefId: undefined,
      linkedNpcId: undefined,
    };
    if (!linkValue) {
      const ok = await patchTokenAction(activeScene.id, token.id, clearedLinks);
      if (!ok) {
        showErrorNotice('Impossibile scollegare il token dalla scheda.');
        return;
      }
      showNotice('Token scollegato dalla scheda.');
      return;
    }
    if (linkValue.startsWith('trainer:')) {
      const pid = linkValue.slice('trainer:'.length);
      const ok = await patchTokenAction(activeScene.id, token.id, {
        ...clearedLinks,
        kind: 'trainer',
        linkedTrainerPlayerId: pid,
        ownerPlayerId: pid,
      });
      if (!ok) {
        showErrorNotice('Impossibile collegare il token alla scheda Allenatore.');
        return;
      }
      showNotice('Token collegato alla scheda Allenatore.');
      return;
    }
    if (linkValue.startsWith('pokemon:')) {
      const ref = linkValue.slice('pokemon:'.length);
      const colonIdx = ref.indexOf(':');
      const ownerId = colonIdx !== -1 ? ref.slice(0, colonIdx) : undefined;
      const ok = await patchTokenAction(activeScene.id, token.id, {
        ...clearedLinks,
        kind: 'pokemon',
        linkedPokemonRefId: ref,
        ...(ownerId && ownerId !== 'wild' ? { ownerPlayerId: ownerId } : {}),
      });
      if (!ok) {
        showErrorNotice('Impossibile collegare il token alla scheda Pokémon.');
        return;
      }
      showNotice('Token collegato alla scheda Pokémon.');
      return;
    }
    if (linkValue.startsWith('npc:')) {
      const npcId = linkValue.slice('npc:'.length);
      const ok = await patchTokenAction(activeScene.id, token.id, {
        ...clearedLinks,
        kind: 'npc',
        affiliation: 'npc',
        linkedNpcId: npcId,
      });
      if (!ok) {
        showErrorNotice('Impossibile collegare il token al PNG.');
        return;
      }
      showNotice('Token collegato al PNG.');
    }
  };

  const handleOpenLinkedSheet = (rv: ResolvedTokenView) => {
    const target = resolveTokenSheetTarget(rv, {
      isRoomLive,
      isMaster,
      currentPlayerId: playerId,
      hasRoomPlayer: Boolean(rv.linkedPlayerId && roomPlayers[rv.linkedPlayerId]),
    });
    if (target === 'inspector' && rv.linkedPlayerId) {
      setInspectorState({
        playerId: rv.linkedPlayerId,
        tab: rv.linkType === 'trainer' ? 'trainer' : 'team',
      });
      return;
    }
    if (target === 'team') {
      setActiveTab('team');
      return;
    }
    if (target === 'master') {
      setActiveTab('master');
    }
  };

  const handleQuickUploadMap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressMapImageFile(file);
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
      if (isRoomLive && res.byteSize > MAX_MAP_ASSET_DATA_URL_BYTES) {
        showNotice(
          formatRoomImageBudgetError(res.byteSize, MAX_MAP_ASSET_DATA_URL_BYTES),
          'error',
        );
        return;
      }
      const currentRoomDoc = isRoomLive ? useRoomStore.getState().roomDoc : null;
      if (currentRoomDoc) {
        const budgetError = validateMapSceneRoomBudget(currentRoomDoc, {
          ...draftScene,
          imageUrl: undefined,
          imageAssetId: '__draft_asset__',
        });
        if (budgetError) {
          showNotice(budgetError, 'error');
          return;
        }
      }
      const ok = await upsertSceneAction(draftScene, { setActive: true });
      if (!ok) {
        showErrorNotice('Impossibile salvare la mappa caricata.');
        return;
      }
      setLocalViewMapId(null);
      showNotice(
        `Mappa "${draftScene.name}" caricata (${Math.round(res.byteSize / 1024)} KB)!`,
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Impossibile caricare la mappa.',
        'error',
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

  const handleNavigateMap = async (targetMapId: string, syncRoom: boolean) => {
    if (!mapState.maps.some((m) => m.id === targetMapId)) return;
    if ((syncRoom && isMaster) || !isRoomLive) {
      const ok = await setActiveMapAction(targetMapId);
      if (!ok) {
        showErrorNotice('Impossibile cambiare la mappa attiva.');
        return;
      }
      setLocalViewMapId(null);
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
        const currentRoomDoc = useRoomStore.getState().roomDoc;
        const res = await applyRoomPokemonCenterHeal(
          Object.keys(currentRoomDoc?.players ?? {}),
          {
            speciesMap: data.speciesMap,
            includePcBox: false,
            rechargeKeyStone: true,
          },
        );
        if (res) {
          const warningsSuffix =
            res.warningsIt.length > 0 ? ` • ${res.warningsIt.join(' • ')}` : '';
          showNotice(
            `Centro Pokémon: curati ${res.totalHealedCount} Pokémon in stanza.${warningsSuffix}`,
          );
        } else {
          showNotice('Impossibile curare in Stanza Live.');
        }
      } else {
        showNotice('Chiedi al Master di confermare la cura al Centro Pokémon.');
      }
    } else {
      const { applyLocalPokemonCenterHeal } = await import(
        '../store/actions/progressionActions'
      );
      const res = applyLocalPokemonCenterHeal({
        speciesMap: data.speciesMap,
        includePcBox: false,
        rechargeKeyStone: true,
      });
      const warningsSuffix =
        res.warningsIt.length > 0 ? ` • ${res.warningsIt.join(' • ')}` : '';
      showNotice(`${res.summaryIt}${warningsSuffix}`);
    }
  };

  const handleToggleFogCell = async (col: number, row: number) => {
    if (isRoomLive && !isMaster) return;
    const ok = await toggleFogCellAction(activeScene.id, col, row, fogBrushMode);
    if (!ok) {
      showErrorNotice('Impossibile aggiornare la nebbia di guerra.');
    }
  };

  const handlePatchFogCells = async (
    addKeys: readonly string[],
    removeKeys: readonly string[],
    fogEnabled?: boolean,
  ) => {
    if (isRoomLive && !isMaster) return;
    const ok = await patchFogCellsAction(
      activeScene.id,
      addKeys,
      removeKeys,
      fogEnabled,
    );
    if (!ok) {
      showErrorNotice('Impossibile aggiornare la nebbia di guerra.');
    }
  };

  const senderName =
    (isRoomLive && roomPlayers[playerId]?.trainerName) ||
    localTrainer.name ||
    (isMaster ? 'Master' : 'Giocatore');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !shouldHandleGlobalMapShortcut({
          target,
          activeTool: effectiveActiveTool,
          key: e.key,
          defaultPrevented: e.defaultPrevented,
        })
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
        const targetTokenId = selectedToken.id;
        void (async () => {
          const ok = await removeTokenAction(activeScene.id, targetTokenId);
          if (!ok) {
            showErrorNotice('Impossibile rimuovere il token.');
            return;
          }
          setSelectedTokenId((curr) => (curr === targetTokenId ? null : curr));
        })();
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
        const targetTokenId = selectedToken.id;
        const nextX = selectedToken.x + dx;
        const nextY = selectedToken.y + dy;
        void (async () => {
          const ok = await moveTokenAction(
            activeScene.id,
            targetTokenId,
            nextX,
            nextY,
          );
          if (!ok) {
            showErrorNotice('Impossibile spostare il token.');
          }
        })();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleCanvasMoveToken = useStableCallback(
    (tokenId: string, x: number, y: number) => {
      void (async () => {
        const ok = await moveTokenAction(activeScene.id, tokenId, x, y);
        if (!ok) {
          showErrorNotice('Impossibile spostare il token.');
        }
      })();
    },
  );

  const handleCanvasCreateHotspotAt = useStableCallback(
    (x: number, y: number) => {
      if (isRoomLive && !isMaster) return;
      setEditingHotspot(null);
      setNewHotspotCoords({ x, y });
      setHotspotEditorOpen(true);
    },
  );

  const handleCanvasToggleTerrainCell = useStableCallback(
    (col: number, row: number) => {
      if (isRoomLive && !isMaster) return;
      void (async () => {
        const ok = await toggleTerrainCellAction(
          activeScene.id,
          col,
          row,
          terrainBrush,
        );
        if (!ok) {
          showErrorNotice('Impossibile aggiornare il terreno.');
        }
      })();
    },
  );

  const handleCanvasToggleFogCell = useStableCallback(
    (col: number, row: number) => {
      void handleToggleFogCell(col, row);
    },
  );

  const handleCanvasPatchFogCells = useStableCallback(
    (
      addKeys: readonly string[],
      removeKeys: readonly string[],
      fogEnabled?: boolean,
    ) => {
      void handlePatchFogCells(addKeys, removeKeys, fogEnabled);
    },
  );

  const handleCanvasSendPing = useStableCallback((x: number, y: number) => {
    void (async () => {
      try {
        const { executed, ok } = await runThrottledPing(
          pingThrottleRef.current,
          () =>
            sendPingAction(activeScene.id, x, y, senderName, '#D99B26'),
        );
        if (executed && !ok) {
          showErrorNotice('Impossibile inviare il ping sulla mappa.');
        }
      } catch {
        showErrorNotice('Impossibile inviare il ping sulla mappa.');
      }
    })();
  });

  const handleCanvasToggleGrid = useStableCallback(() => {
    if (!isMaster && isRoomLive) return;
    void (async () => {
      const ok = await patchSceneAction(activeScene.id, {
        showGrid: !activeScene.showGrid,
      });
      if (!ok) {
        showErrorNotice('Impossibile aggiornare la griglia.');
      }
    })();
  });

  const handleSidebarPatchToken = useStableCallback(
    (
      tokenId: string,
      patch: MapTokenPatch | ((token: MapToken) => MapTokenPatch),
    ) => {
      void (async () => {
        const targetToken = activeScene.tokens.find((t) => t.id === tokenId);
        if (!targetToken) return;
        const resolvedPatch =
          typeof patch === 'function' ? patch(targetToken) : patch;
        const ok = await patchTokenAction(
          activeScene.id,
          tokenId,
          resolvedPatch,
        );
        if (!ok) {
          showErrorNotice('Impossibile aggiornare il token.');
        }
      })();
    },
  );

  const handleSidebarDuplicateToken = useStableCallback((token: MapToken) => {
    void handleDuplicateToken(token);
  });

  const handleSidebarAdjustTokenHp = useStableCallback(
    (token: MapToken, delta: number) => {
      void handleAdjustTokenHp(token, delta);
    },
  );

  const handleSidebarAdjustTokenWill = useStableCallback(
    (token: MapToken, delta: number) => {
      void handleAdjustTokenWill(token, delta);
    },
  );

  const handleSidebarToggleTokenStatus = useStableCallback(
    (token: MapToken, code: string) => {
      void handleToggleTokenStatus(token, code);
    },
  );

  const handleSidebarClearTokenStatuses = useStableCallback(
    (token: MapToken) => {
      void handleClearTokenStatuses(token);
    },
  );

  const handleSidebarUploadTokenAvatar = useStableCallback(
    handleUploadTokenAvatar,
  );

  const handleSidebarLinkTokenToSheet = useStableCallback(
    (token: MapToken, linkValue: string) => {
      void handleLinkTokenToSheet(token, linkValue);
    },
  );

  const handleSidebarOpenLinkedSheet = useStableCallback(handleOpenLinkedSheet);

  const handleSidebarDeleteToken = useStableCallback((tokenId: string) => {
    void (async () => {
      const ok = await removeTokenAction(activeScene.id, tokenId);
      if (!ok) {
        showErrorNotice('Impossibile rimuovere il token.');
        return;
      }
      if (selectedTokenId === tokenId) setSelectedTokenId(null);
    })();
  });

  const handleSidebarAddTokenFromPokemon = useStableCallback(
    (
      pkmn: PokemonInstance,
      affiliation: MapToken['affiliation'],
      ownerPid?: string,
      ownerNm?: string,
    ) => {
      void handleAddTokenFromPokemon(pkmn, affiliation, ownerPid, ownerNm);
    },
  );

  const handleSidebarAddTokenFromTrainer = useStableCallback(
    (
      trainerName: string,
      ownerPid: string,
      affiliation: MapToken['affiliation'],
      hp?: number,
      will?: number,
      avatarUrl?: string,
    ) => {
      void handleAddTokenFromTrainer(
        trainerName,
        ownerPid,
        affiliation,
        hp,
        will,
        avatarUrl,
      );
    },
  );

  const handleSidebarAddGenericToken = useStableCallback(() => {
    void handleAddGenericToken();
  });

  const handleSidebarSetActiveTurn = useStableCallback((tokenId: string) => {
    void (async () => {
      const ok = await setActiveTurnAction(tokenId);
      if (!ok) {
        showErrorNotice('Impossibile impostare il turno attivo.');
      }
    })();
  });

  const handleSidebarDeployTokenGroup = useStableCallback(
    (group: MapTokenDeployGroup) => {
      void handleDeployTokenGroup(group);
    },
  );

  const handleSidebarRequestClearTokens = useStableCallback(() => {
    if (!isMaster || activeScene.tokens.length === 0) return;
    setClearTokensConfirmOpen(true);
  });

  const handleSidebarAddHotspot = useStableCallback(() => {
    setEditingHotspot(null);
    setNewHotspotCoords({ x: 50, y: 50 });
    setHotspotEditorOpen(true);
  });

  const handleSidebarEditHotspot = useStableCallback((hs: MapHotspot) => {
    setEditingHotspot(hs);
    setNewHotspotCoords(null);
    setHotspotEditorOpen(true);
  });

  const inspectedPlayer =
    inspectorState && isRoomLive ? roomPlayers[inspectorState.playerId] ?? null : null;

  return (
    <div {...italianFallbackLangProps} className="space-y-3">
      <h1 className="sr-only">Mappa Interattiva</h1>
      {/* Toolbar Roll20 superiore */}
      <div
        role="toolbar"
        aria-label="Strumenti mappa"
        className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-2 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <MapToggleButton
            pressed={effectiveActiveTool === 'select'}
            onClick={() => setActiveTool('select')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
            activeClassName="border-[#267D73] bg-[#267D73] text-white"
            inactiveClassName="border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
          >
            <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Seleziona / Muovi</span>
          </MapToggleButton>

          <MapToggleButton
            pressed={effectiveActiveTool === 'ruler'}
            onClick={() => setActiveTool('ruler')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
            activeClassName="border-[#267D73] bg-[#267D73] text-white"
            inactiveClassName="border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
          >
            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Righello</span>
          </MapToggleButton>

          <MapToggleButton
            pressed={effectiveActiveTool === 'aoe'}
            onClick={() => setActiveTool('aoe')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
            activeClassName="border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]"
            inactiveClassName="border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Area Mossa (3×3)</span>
            <span className="sm:hidden">3×3</span>
          </MapToggleButton>

          <MapToggleButton
            pressed={effectiveActiveTool === 'ping'}
            onClick={() => setActiveTool('ping')}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
            activeClassName="border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]"
            inactiveClassName="border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ping</span>
          </MapToggleButton>

          {isMaster && (
            <>
              <IconButton
                label="+ Punto"
                labelMode="responsive"
                labelBreakpoint="sm"
                icon={<MapPin className="h-3.5 w-3.5" />}
                aria-pressed={effectiveActiveTool === 'hotspot'}
                onClick={() => setActiveTool('hotspot')}
                onMouseEnter={prefetchHotspotEditorModal}
                onFocus={prefetchHotspotEditorModal}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  effectiveActiveTool === 'hotspot'
                    ? 'border-[#B82525] bg-[#B82525] text-white'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              />

              <IconButton
                label="Terreno"
                labelMode="responsive"
                labelBreakpoint="sm"
                icon={<Trees className="h-3.5 w-3.5" />}
                aria-pressed={effectiveActiveTool === 'terrain'}
                onClick={() => setActiveTool('terrain')}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                  effectiveActiveTool === 'terrain'
                    ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              />

              <MapToggleButton
                pressed={activeScene.fogEnabled}
                onClick={() => {
                  const nextEnabled = !activeScene.fogEnabled;
                  void (async () => {
                    const ok = await setFogEnabledAction(
                      activeScene.id,
                      nextEnabled,
                    );
                    if (!ok) {
                      showErrorNotice('Impossibile aggiornare la nebbia di guerra.');
                      return;
                    }
                    if (nextEnabled) setActiveTool('fog');
                    else if (effectiveActiveTool === 'fog') setActiveTool('select');
                  })();
                }}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
                activeClassName="border-[#3C3C3B] bg-[#3C3C3B] text-white"
                inactiveClassName="border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                {activeScene.fogEnabled ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Nebbia: {activeScene.fogEnabled ? 'On' : 'Off'}</span>
              </MapToggleButton>

              {activeScene.fogEnabled && (
                <MapToggleButton
                  pressed={effectiveActiveTool === 'fog'}
                  onClick={() => setActiveTool('fog')}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
                  activeClassName="border-[#267D73] bg-[#267D73] text-white"
                  inactiveClassName="border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pennello Nebbia</span>
                </MapToggleButton>
              )}

              <FileUploadButton
                accept="image/*"
                onChange={handleQuickUploadMap}
                label="Carica Mappa"
                labelMode="responsive"
                labelBreakpoint="xl"
                icon={<Upload className="h-3.5 w-3.5 text-[var(--pr-accent-teal-text)]" />}
                title="Carica subito una nuova immagine mappa dal dispositivo"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-teal)] bg-[var(--pr-chip-teal-bg)] px-2.5 text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-accent-teal)]/22"
              />
            </>
          )}
        </div>

        {/* Destra: selettore mappa + controllo turni */}
        <div className="flex flex-wrap items-center gap-1.5">
          <FormField
            id="map-scene-select"
            label="Mappa:"
            labelMode="responsive"
            labelBreakpoint="sm"
            className="flex items-center gap-1"
            labelClassName="text-[11px] font-bold text-[var(--pr-text-muted)]"
          >
            {({ id }) => (
              <select
                id={id}
                value={activeScene.id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (isMaster || !isRoomLive) {
                    void (async () => {
                      const ok = await setActiveMapAction(nextId);
                      if (!ok) {
                        showErrorNotice('Impossibile cambiare la mappa attiva.');
                        return;
                      }
                      setLocalViewMapId(null);
                    })();
                  } else {
                    setLocalViewMapId(nextId);
                  }
                }}
                className="pr-focus-ring min-h-8 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 text-xs font-bold text-[var(--pr-text)]"
              >
                {mapState.maps.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.id === mapState.activeMapId && isRoomLive ? '• Live' : ''}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          {isMaster && (
            <>
              <IconButton
                label="Crea nuova mappa"
                labelMode="icon-only"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditingMap(null);
                  setMapEditorOpen(true);
                }}
                onMouseEnter={prefetchMapEditorModal}
                onFocus={prefetchMapEditorModal}
                title="Crea nuova mappa"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              />
              <IconButton
                label="Impostazioni mappa corrente"
                labelMode="icon-only"
                icon={<Settings className="h-4 w-4" />}
                onClick={() => {
                  setEditingMap(activeScene);
                  setMapEditorOpen(true);
                }}
                onMouseEnter={prefetchMapEditorModal}
                onFocus={prefetchMapEditorModal}
                title="Impostazioni mappa corrente"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              />
            </>
          )}

          {isMaster && (
            <IconButton
              label="Turno precedente"
              labelMode="icon-only"
              icon={<SkipBack className="h-4 w-4" />}
              onClick={() => {
                void (async () => {
                  const ok = await stepTurnBackwardAction();
                  if (!ok) {
                    showErrorNotice('Impossibile tornare al turno precedente.');
                  }
                })();
              }}
              title="Turno precedente"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
            />
          )}

          <div className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#3C3C3B] px-2.5 text-[11px] font-bold text-white">
            <span>Round {mapState.round}</span>
            <span className="text-[#BDBDB8]">·</span>
            <span className="inline-flex max-w-[130px] items-center gap-1 truncate text-[#F9EAC7]">
              {isMasterViewingHiddenTurn && (
                <>
                  <EyeOff
                    className="h-3 w-3 shrink-0 text-[#D99B26]"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Turno nascosto ai giocatori</span>
                </>
              )}
              <span className="truncate">Turno: {activeTurnDisplay.label}</span>
            </span>
          </div>

          {isMaster && (
            <>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const ok = await advanceTurnAction();
                    if (!ok) {
                      showErrorNotice('Impossibile avanzare il turno.');
                    }
                  })();
                }}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#B82525] px-2.5 text-xs font-extrabold text-white hover:bg-[#8C1818]"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Prossimo Turno</span>
              </button>
              <IconButton
                label="Azzera round e turno"
                labelMode="icon-only"
                icon={<RotateCcw className="h-4 w-4" />}
                onClick={() => {
                  void (async () => {
                    const ok = await resetTurnsAction();
                    if (!ok) {
                      showErrorNotice('Impossibile azzerare i turni.');
                    }
                  })();
                }}
                title="Azzera round e turno"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              />
            </>
          )}
        </div>
      </div>

      {/* Sotto-barra pennelli contestuali */}
      {isMaster && effectiveActiveTool === 'terrain' && (
        <div
          role="toolbar"
          aria-label="Pennello Terreno"
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs"
        >
          <span className="font-bold text-[var(--pr-text-muted)]">Pennello Terreno:</span>
          {TERRAIN_BRUSHES.map((b) => (
            <MapToggleButton
              key={b.id}
              pressed={terrainBrush === b.id}
              onClick={() => setTerrainBrush(b.id)}
              className="rounded-md px-2 py-0.5 text-[11px] font-bold"
              activeClassName="bg-[#3C3C3B] text-white"
              inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text)]"
            >
              {b.label}
            </MapToggleButton>
          ))}
        </div>
      )}

      {isMaster && effectiveActiveTool === 'fog' && (
        <div
          role="toolbar"
          aria-label="Pennello Nebbia"
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs"
        >
          <span className="font-bold text-[var(--pr-text-muted)]">Pennello Nebbia:</span>
          <MapToggleButton
            pressed={fogBrushMode === 'cover'}
            onClick={() => setFogBrushMode('cover')}
            className="rounded-md px-2.5 py-0.5 text-[11px] font-bold"
            activeClassName="bg-[#3C3C3B] text-white"
            inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text)]"
          >
            Copri
          </MapToggleButton>
          <MapToggleButton
            pressed={fogBrushMode === 'reveal'}
            onClick={() => setFogBrushMode('reveal')}
            className="rounded-md px-2.5 py-0.5 text-[11px] font-bold"
            activeClassName="bg-[#267D73] text-white"
            inactiveClassName="bg-[var(--pr-surface)] text-[var(--pr-text)]"
          >
            Rivela
          </MapToggleButton>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const cols = activeScene.gridCols;
                  const rows = activeScene.gridRows;
                  const allCells: string[] = [];
                  for (let c = 0; c < cols; c += 1) {
                    for (let r = 0; r < rows; r += 1) {
                      allCells.push(cellKey(c, r));
                    }
                  }
                  const ok = await setFogCellsAction(
                    activeScene.id,
                    allCells,
                    true,
                  );
                  if (!ok) {
                    showErrorNotice('Impossibile coprire la mappa con la nebbia.');
                  }
                })();
              }}
              className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-white"
            >
              Copri Tutto
            </button>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const ok = await setFogCellsAction(activeScene.id, []);
                  if (!ok) {
                    showErrorNotice('Impossibile rivelare la nebbia di guerra.');
                  }
                })();
              }}
              className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]"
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
            className="pr-btn-compact rounded-md bg-[#267D73] px-2.5 py-1 text-[11px] font-bold text-white"
          >
            Torna alla Stanza
          </button>
        </div>
      )}

      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={
            toast.tone === 'error'
              ? 'rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson-text)]'
              : 'rounded-lg border border-[#267D73]/40 bg-[#267D73]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-text)]'
          }
        >
          {toast.message}
        </div>
      )}

      {/* Layout principale 9 + 3 colonne stile Stitch */}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
        <div className="lg:col-span-9">
          <MapCanvas
            key={activeScene.id}
            scene={activeScene}
            resolvedById={resolvedById}
            resolvedImageUrl={cachedActiveMapAssetUrl}
            resolvedImageStatus={activeMapAssetStatus}
            onRetryImageLoad={
              activeSceneAssetId ? handleRetryMapAsset : undefined
            }
            isMaster={isMaster}
            isRoomLive={isRoomLive}
            hideEnemyDetails={hideEnemyDetails}
            currentPlayerId={playerId}
            activeTool={effectiveActiveTool}
            activeTerrainBrush={terrainBrush}
            fogBrushMode={fogBrushMode}
            selectedTokenId={selectedToken?.id ?? null}
            activeTurnTokenId={
              activeTurnDisplay.visible ? mapState.activeTurnTokenId : null
            }
            ping={mapState.ping}
            onSelectToken={setSelectedTokenId}
            onMoveToken={handleCanvasMoveToken}
            onClickHotspot={setActiveHotspot}
            onCreateHotspotAt={handleCanvasCreateHotspotAt}
            onToggleTerrainCell={handleCanvasToggleTerrainCell}
            onToggleFogCell={handleCanvasToggleFogCell}
            onPatchFogCells={handleCanvasPatchFogCells}
            onSendPing={handleCanvasSendPing}
            onToggleGrid={handleCanvasToggleGrid}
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
            activeTurnTokenId={
              activeTurnDisplay.visible ? mapState.activeTurnTokenId : null
            }
            playersForLibrary={playersForLibrary}
            wildRoster={wildRoster}
            npcRoster={npcRoster}
            onSelectToken={setSelectedTokenId}
            onSetActiveTurn={handleSidebarSetActiveTurn}
            onPatchToken={handleSidebarPatchToken}
            onDuplicateToken={handleSidebarDuplicateToken}
            onAdjustTokenHp={handleSidebarAdjustTokenHp}
            onAdjustTokenWill={handleSidebarAdjustTokenWill}
            onToggleTokenStatus={handleSidebarToggleTokenStatus}
            onClearTokenStatuses={handleSidebarClearTokenStatuses}
            onUploadTokenAvatar={handleSidebarUploadTokenAvatar}
            onLinkTokenToSheet={handleSidebarLinkTokenToSheet}
            onOpenLinkedSheet={handleSidebarOpenLinkedSheet}
            onDeleteToken={handleSidebarDeleteToken}
            onAddTokenFromPokemon={handleSidebarAddTokenFromPokemon}
            onAddTokenFromTrainer={handleSidebarAddTokenFromTrainer}
            onAddGenericToken={handleSidebarAddGenericToken}
            onDeployTokenGroup={handleSidebarDeployTokenGroup}
            onRequestClearTokens={handleSidebarRequestClearTokens}
            onClickHotspot={setActiveHotspot}
            onAddHotspot={handleSidebarAddHotspot}
            onEditHotspot={handleSidebarEditHotspot}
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
        onNavigateMap={(targetMapId, syncRoom) =>
          void handleNavigateMap(targetMapId, syncRoom)
        }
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

      <Suspense fallback={null}>
        {mapEditorOpen && (
          <MapEditorModal
            open={mapEditorOpen}
            editingMap={editingMap}
            allMaps={mapState.maps}
            isRoomLive={isRoomLive}
            onClose={() => setMapEditorOpen(false)}
            onSave={async (scene, setActive) => {
              const ok = await upsertSceneAction(scene, { setActive });
              if (!ok) {
                showErrorNotice(`Impossibile creare la mappa "${scene.name}".`);
                return false;
              }
              if (setActive) setLocalViewMapId(null);
              showNotice(`Mappa "${scene.name}" creata.`);
              return true;
            }}
            onPatch={async (mapId: string, patch: MapSceneMetadataPatch) => {
              const ok = await patchSceneAction(mapId, patch);
              if (!ok) {
                showErrorNotice('Impossibile aggiornare le impostazioni della mappa.');
                return false;
              }
              showNotice(`Mappa "${patch.name ?? editingMap?.name ?? ''}" aggiornata.`);
              return true;
            }}
            onDelete={async (mapId) => {
              const ok = await removeSceneAction(mapId);
              if (!ok) {
                showErrorNotice('Impossibile eliminare la mappa.');
                return false;
              }
              setLocalViewMapId(null);
              showNotice('Mappa eliminata.');
              return true;
            }}
          />
        )}
      </Suspense>

      <Suspense fallback={null}>
        {hotspotEditorOpen && (
          <HotspotEditorModal
            open={hotspotEditorOpen}
            hotspot={editingHotspot}
            initialCoords={newHotspotCoords}
            maps={mapState.maps}
            currentMapId={activeScene.id}
            npcRoster={npcRoster}
            onClose={() => setHotspotEditorOpen(false)}
            onSave={async (hs) => {
              const ok = await upsertHotspotAction(activeScene.id, hs);
              if (!ok) {
                showErrorNotice(`Impossibile salvare il punto "${hs.label}".`);
                return false;
              }
              showNotice(`Punto "${hs.label}" salvato.`);
              return true;
            }}
            onDelete={async (hsId) => {
              const ok = await removeHotspotAction(activeScene.id, hsId);
              if (!ok) {
                showErrorNotice('Impossibile rimuovere il punto interattivo.');
                return false;
              }
              showNotice('Punto interattivo rimosso.');
              return true;
            }}
          />
        )}
      </Suspense>

      <ConfirmAlertDialog
        open={clearTokensConfirmOpen}
        title="Svuota Token"
        description={`Rimuovere tutti i ${activeScene.tokens.length} token dalla mappa "${activeScene.name}" e azzerare il turno attivo?`}
        confirmLabel="Svuota Token"
        cancelLabel="Annulla"
        accentTone="crimson"
        initialFocus="cancel"
        busy={clearingTokensBusy}
        onConfirm={() => {
          void handleConfirmClearTokens();
        }}
        onCancel={() => setClearTokensConfirmOpen(false)}
      />

      {data && inspectedPlayer && (
        <Suspense fallback={null}>
          <MasterPlayerInspectorDialog
            open={Boolean(inspectorState && inspectedPlayer)}
            onClose={() => setInspectorState(null)}
            player={inspectedPlayer}
            initialTab={inspectorState?.tab ?? 'trainer'}
            data={data}
            defenseMode={activeDefenseMode}
          />
        </Suspense>
      )}
    </div>
  );
}
