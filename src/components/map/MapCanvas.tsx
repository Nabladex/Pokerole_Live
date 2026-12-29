import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BrickWall,
  EyeOff,
  Grid3x3,
  Hand,
  Link2,
  Loader2,
  Map as MapIcon,
  Mountain,
  RefreshCw,
  Sprout,
  Trees,
  User as UserIcon,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n, type TranslationKey } from '../../i18n';
import { getLocalizedSubtreeLangProps } from '../../i18n/unlocalizedLang';
import {
  cellKey,
  clampPercent,
  columnIndexToLabel,
  formatCoordLabel,
  getVisibleMapHotspots,
  getVisibleMapTokens,
  shouldMaskMapTokenDetails,
  snapPercentToGrid,
} from '../../services/roomHelpers';
import type {
  MapHotspot,
  MapPing,
  MapToken,
  RoomMapScene,
  TerrainTileKind,
} from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { IconButton } from '../ui/IconButton';
import { getHotspotKindLabel, getHotspotKindMeta } from './hotspotMeta';
import {
  addFogStrokeCell,
  createFogStroke,
  finalizeFogStrokePatch,
  shouldResetFogStrokeOnToolOrRoleChange,
  type FogStrokeState,
} from './fogStrokeHelpers';
import {
  FogCanvasOverlay,
  type FogCanvasOverlayHandle,
} from './FogCanvasOverlay';
import {
  DEFAULT_CURSOR_SCROLL_PADDING_PX,
  buildTokenAriaLabel,
  computeCursorScrollTarget,
  computeKeyboardPanDelta,
  computeRulerStats,
  createInitialBoardCursor,
  formatRulerAnnouncement,
  hasExceededRulerDragThreshold,
  moveBoardCursor,
  stepTokenPositionByKey,
  type BoardCursor,
  type RulerCoords,
  type RulerPhase,
} from './mapAccessibilityHelpers';
import {
  computeNextZoom,
  shouldActivateSpacePan,
  shouldMapEntityCapturePointer,
  shouldPreventViewportContextMenu,
  shouldTokenUseTouchNone,
  shouldUpdateRulerOnPointerMove,
} from './mapInputHelpers';
import { MapPresetSvg } from './MapPresetSvg';
import { MapToggleButton } from './MapToggleButton';
import {
  abortTokenDrag,
  clearPendingPositionsOnSceneChange,
  getNextPendingExpiryDelayMs,
  prunePendingPositions,
  type PendingPositionsMap,
} from './optimisticPositionHelpers';
import type { MapAssetLoadStatus } from '../../store/useRoomStore';
import {
  getLocalizedTokenStatusBadge,
  type ResolvedTokenView,
} from './tokenSheetResolver';

export type MapToolId =
  | 'select'
  | 'ruler'
  | 'aoe'
  | 'ping'
  | 'hotspot'
  | 'terrain'
  | 'fog';

interface MapCanvasProps {
  scene: RoomMapScene;
  resolvedById?: Record<string, ResolvedTokenView>;
  isMaster: boolean;
  isRoomLive: boolean;
  hideEnemyDetails?: boolean;
  currentPlayerId: string;
  activeTool: MapToolId;
  activeTerrainBrush: TerrainTileKind | null;
  fogBrushMode: 'cover' | 'reveal';
  selectedTokenId: string | null;
  activeTurnTokenId?: string | null;
  resolvedImageUrl?: string;
  resolvedImageStatus?: MapAssetLoadStatus;
  onRetryImageLoad?: () => void;
  ping?: MapPing | null;
  onSelectToken: (tokenId: string | null) => void;
  onMoveToken: (tokenId: string, x: number, y: number) => void;
  onClickHotspot: (hotspot: MapHotspot) => void;
  onCreateHotspotAt: (x: number, y: number) => void;
  onToggleTerrainCell: (col: number, row: number) => void;
  onToggleFogCell: (col: number, row: number) => void;
  onPatchFogCells?: (
    addKeys: readonly string[],
    removeKeys: readonly string[],
    fogEnabled?: boolean,
  ) => void;
  onSendPing: (x: number, y: number) => void;
  onToggleGrid: () => void;
}

const TOOL_HINT_KEYS: Record<MapToolId, TranslationKey> = {
  select: 'map.canvas.hint.select',
  ruler: 'map.canvas.hint.ruler',
  aoe: 'map.canvas.hint.aoe',
  ping: 'map.canvas.hint.ping',
  hotspot: 'map.canvas.hint.hotspot',
  terrain: 'map.canvas.hint.terrain',
  fog: 'map.canvas.hint.fog',
};

const TERRAIN_META: Record<
  TerrainTileKind,
  { labelKey: TranslationKey; bg: string; icon: typeof Trees }
> = {
  tree: {
    labelKey: 'map.canvas.terrain.tree',
    bg: 'rgba(100, 158, 54, 0.42)',
    icon: Trees,
  },
  rock: {
    labelKey: 'map.canvas.terrain.rock',
    bg: 'rgba(168, 141, 78, 0.48)',
    icon: Mountain,
  },
  water: {
    labelKey: 'map.canvas.terrain.water',
    bg: 'rgba(49, 110, 176, 0.45)',
    icon: Waves,
  },
  'tall-grass': {
    labelKey: 'map.canvas.terrain.tallGrass',
    bg: 'rgba(116, 155, 30, 0.36)',
    icon: Sprout,
  },
  wall: {
    labelKey: 'map.canvas.terrain.wall',
    bg: 'rgba(65, 64, 66, 0.58)',
    icon: BrickWall,
  },
};

const AFFILIATION_BORDER: Record<MapToken['affiliation'], string> = {
  ally: '#267D73',
  wild: '#B82525',
  enemy: '#8C1818',
  npc: '#D99B26',
};

function getHpColor(current: number, max: number): string {
  const ratio = max > 0 ? current / max : 0;
  if (ratio <= 0.25) return '#B82525';
  if (ratio <= 0.55) return '#D99B26';
  return '#1E6B40';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const MapCanvas = memo(function MapCanvas({
  scene,
  resolvedById,
  isMaster,
  isRoomLive,
  hideEnemyDetails = false,
  currentPlayerId,
  activeTool,
  activeTerrainBrush,
  fogBrushMode,
  selectedTokenId,
  activeTurnTokenId,
  resolvedImageUrl,
  resolvedImageStatus,
  onRetryImageLoad,
  ping,
  onSelectToken,
  onMoveToken,
  onClickHotspot,
  onCreateHotspotAt,
  onToggleTerrainCell,
  onToggleFogCell,
  onPatchFogCells,
  onSendPing,
  onToggleGrid,
}: MapCanvasProps) {
  const { lang, t } = useI18n();
  const boardRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const boardRectRef = useRef<DOMRect | null>(null);
  const tokenElRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const auraElRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pointerSelectedTokenIdRef = useRef<string | null>(null);
  const pointerDownOnBoardRef = useRef(false);
  const rulerPointerRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    dragged: boolean;
  } | null>(null);
  const announceTimerRef = useRef<number | null>(null);
  const lastCursorScrollTsRef = useRef<number>(0);
  const toolHintId = useId();
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);
  const suppressContextMenuRef = useRef(false);
  const spacePressedRef = useRef(false);
  const lastInputWasPointerRef = useRef(false);
  const pointerFocusedButtonRef = useRef<EventTarget | null>(null);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    offsetX: number;
    offsetY: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const rulerRafRef = useRef<number | null>(null);
  const pendingRulerCoordsRef = useRef<{ x2: number; y2: number } | null>(null);
  const fogRafRef = useRef<number | null>(null);
  const aoeRafRef = useRef<number | null>(null);
  const pendingAoeCellRef = useRef<{ col: number; row: number } | null>(null);
  const fogOverlayHandleRef = useRef<FogCanvasOverlayHandle | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panMode, setPanMode] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [draggingTokenId, setDraggingTokenId] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<{
    col: number;
    row: number;
  } | null>(null);
  /** Posizioni ottimistiche subito dopo il rilascio: evita lo snap-back in attesa di Firestore */
  const [pendingPositions, setPendingPositions] = useState<PendingPositionsMap>({});
  const [ruler, setRuler] = useState<RulerCoords | null>(null);
  const [rulerPhase, setRulerPhase] = useState<RulerPhase>('idle');
  const [aoeCenter, setAoeCenter] = useState<{ col: number; row: number } | null>(
    null,
  );
  const fogStrokeRef = useRef<FogStrokeState | null>(null);
  const [expiredPingId, setExpiredPingId] = useState<string | null>(null);
  const [isBoardFocused, setIsBoardFocused] = useState(false);
  const [boardCursor, setBoardCursor] = useState<BoardCursor>(() =>
    createInitialBoardCursor(scene),
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const effectiveImageUrl = scene.imageUrl || resolvedImageUrl;

  const announce = useCallback((message: string, debounceMs = 0) => {
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current);
      announceTimerRef.current = null;
    }
    if (debounceMs > 0) {
      announceTimerRef.current = window.setTimeout(() => {
        announceTimerRef.current = null;
        setLiveAnnouncement(message);
      }, debounceMs);
    } else {
      setLiveAnnouncement(message);
    }
  }, []);

  const cancelRulerRaf = useCallback(() => {
    if (rulerRafRef.current !== null) {
      window.cancelAnimationFrame(rulerRafRef.current);
      rulerRafRef.current = null;
    }
    pendingRulerCoordsRef.current = null;
  }, []);

  const cancelFogRaf = useCallback(() => {
    if (fogRafRef.current !== null) {
      window.cancelAnimationFrame(fogRafRef.current);
      fogRafRef.current = null;
    }
  }, []);

  const scheduleFogRedraw = useCallback(() => {
    if (fogRafRef.current !== null) return;
    fogRafRef.current = window.requestAnimationFrame(() => {
      fogRafRef.current = null;
      fogOverlayHandleRef.current?.redraw(fogStrokeRef.current);
    });
  }, []);

  const cancelAoeRaf = useCallback(() => {
    if (aoeRafRef.current !== null) {
      window.cancelAnimationFrame(aoeRafRef.current);
      aoeRafRef.current = null;
    }
    pendingAoeCellRef.current = null;
  }, []);

  const clearRuler = useCallback(
    (withAnnouncement = false) => {
      cancelRulerRaf();
      rulerPointerRef.current = null;
      setRuler(null);
      setRulerPhase('idle');
      if (withAnnouncement) {
        announce(t('map.canvas.announce.rulerCleared'));
      }
    },
    [announce, cancelRulerRaf, t],
  );

  const activePing =
    ping && ping.mapId === scene.id && ping.id !== expiredPingId ? ping : null;

  useEffect(() => {
    if (!ping || ping.mapId !== scene.id) return;
    const targetId = ping.id;
    const remainingMs = Math.max(0, 4500 - (Date.now() - ping.createdAt));
    const timer = window.setTimeout(() => {
      setExpiredPingId(targetId);
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [ping, scene.id]);

  // Resetta posizioni ottimistiche e stato drag al cambio scena
  useEffect(() => {
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    cancelRulerRaf();
    cancelFogRaf();
    cancelAoeRaf();
    dragRef.current = null;
    boardRectRef.current = null;
    rulerPointerRef.current = null;
    fogStrokeRef.current = null;
    fogOverlayHandleRef.current?.redraw(null);
    setDraggingTokenId(null);
    setSnapPreview(null);
    setRuler(null);
    setRulerPhase('idle');
    setAoeCenter(null);
    setPendingPositions(clearPendingPositionsOnSceneChange);
  }, [scene.id, cancelRulerRaf, cancelFogRaf, cancelAoeRaf]);

  // Cancella eventuali frame del righello o dell'AoE in coda al cambio strumento
  useEffect(() => {
    if (activeTool !== 'ruler') {
      cancelRulerRaf();
    }
    if (activeTool !== 'aoe') {
      cancelAoeRaf();
    }
  }, [activeTool, cancelRulerRaf, cancelAoeRaf]);

  // Cancella eventuali frame AoE in coda al cambio ruolo
  useEffect(() => {
    cancelAoeRaf();
  }, [isMaster, cancelAoeRaf]);

  // Pulisce eventuali pennellate di nebbia in corso al cambio strumento, perdita ruolo Master o disattivazione nebbia
  useEffect(() => {
    if (
      !shouldResetFogStrokeOnToolOrRoleChange(
        activeTool,
        isMaster,
        scene.fogEnabled,
      )
    ) {
      return;
    }
    cancelFogRaf();
    if (!fogStrokeRef.current) return;
    fogStrokeRef.current = null;
    fogOverlayHandleRef.current?.redraw(null);
  }, [activeTool, isMaster, scene.fogEnabled, cancelFogRaf]);

  const activeRuler = activeTool === 'ruler' ? ruler : null;
  const activeRulerPhase: RulerPhase = activeTool === 'ruler' ? rulerPhase : 'idle';

  // Cancella il righello attivo con Escape anche se il focus si è spostato
  useEffect(() => {
    if (!activeRuler) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      clearRuler(true);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [activeRuler, clearRuler]);

  // Pulisce le posizioni ottimistiche quando arrivano le coordinate aggiornate dal server/store
  // o allo scadere esatto del timeout per ciascuna mossa in attesa
  useEffect(() => {
    if (Object.keys(pendingPositions).length === 0) return;

    const now = Date.now();
    const pruned = prunePendingPositions(pendingPositions, scene.tokens, now);
    if (pruned !== pendingPositions) {
      setPendingPositions(pruned);
      return;
    }

    const delayMs = getNextPendingExpiryDelayMs(pendingPositions, now);
    if (delayMs === null) return;

    const scheduledDeadline = now + delayMs;
    const timer = window.setTimeout(() => {
      const effectiveNow = Math.max(Date.now(), scheduledDeadline);
      setPendingPositions((prev) =>
        prunePendingPositions(prev, scene.tokens, effectiveNow),
      );
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [pendingPositions, scene.tokens]);

  useEffect(() => {
    const onPointerDownCapture = (e: PointerEvent) => {
      lastInputWasPointerRef.current = true;
      const btn =
        e.target instanceof Element ? e.target.closest('button') : null;
      pointerFocusedButtonRef.current = btn;
    };
    const onFocusIn = (e: FocusEvent) => {
      if (
        lastInputWasPointerRef.current &&
        e.target instanceof HTMLButtonElement
      ) {
        pointerFocusedButtonRef.current = e.target;
      } else {
        pointerFocusedButtonRef.current = null;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') {
        lastInputWasPointerRef.current = false;
        if (e.key === 'Tab') {
          pointerFocusedButtonRef.current = null;
        }
        return;
      }
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        !shouldActivateSpacePan(
          target,
          boardRef.current,
          pointerFocusedButtonRef.current,
        )
      ) {
        return;
      }
      e.preventDefault();
      spacePressedRef.current = true;
      setSpacePressed(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (spacePressedRef.current) {
        e.preventDefault();
      }
      spacePressedRef.current = false;
      setSpacePressed(false);
    };
    const onBlur = () => {
      spacePressedRef.current = false;
      pointerFocusedButtonRef.current = null;
      setSpacePressed(false);
    };
    window.addEventListener('pointerdown', onPointerDownCapture, true);
    window.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownCapture, true);
      window.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => computeNextZoom(z, e.deltaY));
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) {
        window.cancelAnimationFrame(dragRafRef.current);
      }
      cancelRulerRaf();
      cancelFogRaf();
      cancelAoeRaf();
      if (announceTimerRef.current !== null) {
        window.clearTimeout(announceTimerRef.current);
      }
    };
  }, [cancelRulerRaf, cancelFogRaf, cancelAoeRaf]);

  const isPanActive = panMode || spacePressed;

  const scrollCursorIntoView = useCallback(
    (cursor: Pick<BoardCursor, 'x' | 'y'>, forceInstant = false) => {
      const vp = viewportRef.current;
      const board = boardRef.current;
      if (!vp || !board) return;

      const hasOverflow =
        vp.scrollWidth > vp.clientWidth || vp.scrollHeight > vp.clientHeight;
      if (zoom <= 1 && !hasOverflow) return;

      const vpRect = vp.getBoundingClientRect();
      const boardRect = board.getBoundingClientRect();
      if (
        vpRect.width <= 0 ||
        vpRect.height <= 0 ||
        boardRect.width <= 0 ||
        boardRect.height <= 0
      ) {
        return;
      }

      const safeCols = Math.max(1, scene.gridCols);
      const safeRows = Math.max(1, scene.gridRows);
      const target = computeCursorScrollTarget({
        cursor,
        board: {
          width: boardRect.width,
          height: boardRect.height,
          offsetLeft: boardRect.left - vpRect.left + vp.scrollLeft,
          offsetTop: boardRect.top - vpRect.top + vp.scrollTop,
          cellWidth: scene.showGrid ? boardRect.width / safeCols : 28,
          cellHeight: scene.showGrid ? boardRect.height / safeRows : 28,
        },
        viewport: {
          scrollLeft: vp.scrollLeft,
          scrollTop: vp.scrollTop,
          clientWidth: vp.clientWidth,
          clientHeight: vp.clientHeight,
          scrollWidth: vp.scrollWidth,
          scrollHeight: vp.scrollHeight,
        },
        edgePaddingPx: DEFAULT_CURSOR_SCROLL_PADDING_PX,
      });

      if (
        Math.round(target.scrollLeft) === Math.round(vp.scrollLeft) &&
        Math.round(target.scrollTop) === Math.round(vp.scrollTop)
      ) {
        return;
      }

      const now = Date.now();
      const isRapidStep = now - lastCursorScrollTsRef.current < 200;
      lastCursorScrollTsRef.current = now;
      const behavior: ScrollBehavior =
        forceInstant || isRapidStep || prefersReducedMotion()
          ? 'auto'
          : 'smooth';

      if (typeof vp.scrollTo === 'function') {
        vp.scrollTo({
          left: target.scrollLeft,
          top: target.scrollTop,
          behavior,
        });
      } else {
        vp.scrollLeft = target.scrollLeft;
        vp.scrollTop = target.scrollTop;
      }
    },
    [zoom, scene.showGrid, scene.gridCols, scene.gridRows],
  );

  const canMoveToken = (token: MapToken): boolean => {
    if (isMaster || !isRoomLive) return true;
    return token.ownerPlayerId === currentPlayerId;
  };

  const getPercentCoords = (clientX: number, clientY: number, useCached = false) => {
    const rect =
      (useCached && boardRectRef.current) ||
      boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { x: 50, y: 50 };
    }
    return {
      x: clampPercent(((clientX - rect.left) / rect.width) * 100),
      y: clampPercent(((clientY - rect.top) / rect.height) * 100),
    };
  };

  const commitOptimisticMove = (tokenId: string, rawX: number, rawY: number) => {
    const target = scene.snapToGrid
      ? snapPercentToGrid(rawX, rawY, scene.gridCols, scene.gridRows)
      : { x: clampPercent(rawX), y: clampPercent(rawY) };
    setPendingPositions((prev) => ({
      ...prev,
      [tokenId]: { x: target.x, y: target.y, ts: Date.now() },
    }));
    onMoveToken(tokenId, rawX, rawY);
  };

  const applyDragDomPosition = (tokenId: string, x: number, y: number) => {
    const btn = tokenElRefs.current[tokenId];
    if (btn) {
      btn.style.left = `${x}%`;
      btn.style.top = `${y}%`;
    }
    const aura = auraElRefs.current[tokenId];
    if (aura) {
      aura.style.left = `${x}%`;
      aura.style.top = `${y}%`;
    }
  };

  const fogSet = useMemo(() => new Set(scene.fogCells), [scene.fogCells]);

  const visibleTokens = useMemo(
    () => getVisibleMapTokens(scene, isMaster, fogSet),
    [scene, isMaster, fogSet],
  );

  const visibleHotspots = useMemo(
    () => getVisibleMapHotspots(scene, isMaster, fogSet),
    [scene, isMaster, fogSet],
  );

  const rulerStats = useMemo(
    () =>
      computeRulerStats(activeRuler, {
        gridCols: scene.gridCols,
        gridRows: scene.gridRows,
        metersPerCell: scene.metersPerCell,
      }),
    [activeRuler, scene.gridCols, scene.gridRows, scene.metersPerCell],
  );

  const startViewportPan = (e: React.PointerEvent<HTMLElement>) => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (e.button === 2) {
      suppressContextMenuRef.current = true;
    }
    panRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScrollLeft: vp.scrollLeft,
      startScrollTop: vp.scrollTop,
    };
    setIsPanning(true);
    try {
      vp.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture isn't supported for this synthetic event
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const vp = viewportRef.current;
    if (!pan || !vp || e.pointerId !== pan.pointerId) return;
    e.preventDefault();
    vp.scrollLeft = pan.startScrollLeft - (e.clientX - pan.startX);
    vp.scrollTop = pan.startScrollTop - (e.clientY - pan.startY);
  };

  const stopViewportPan = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || e.pointerId !== pan.pointerId) return;
    panRef.current = null;
    setIsPanning(false);
  };

  const flushFogStroke = (pointerId?: number) => {
    const stroke = fogStrokeRef.current;
    if (!stroke) return;
    if (pointerId !== undefined && stroke.pointerId !== pointerId) return;
    cancelFogRaf();
    fogStrokeRef.current = null;
    if (!scene.fogEnabled || !isMaster || activeTool !== 'fog') {
      fogOverlayHandleRef.current?.redraw(null);
      return;
    }
    const patch = finalizeFogStrokePatch(stroke, fogSet, scene.fogEnabled);
    if (!patch) {
      fogOverlayHandleRef.current?.redraw(null);
      return;
    }
    if (onPatchFogCells) {
      onPatchFogCells(patch.addKeys, patch.removeKeys, patch.fogEnabled);
      return;
    }
    const keysToToggle =
      patch.addKeys.length > 0
        ? patch.addKeys
        : patch.removeKeys.length > 0
          ? patch.removeKeys
          : patch.fogEnabled === true
            ? Array.from(stroke.keys).slice(0, 1)
            : [];
    for (const key of keysToToggle) {
      const [colStr, rowStr] = key.split('_');
      const col = Number(colStr);
      const row = Number(rowStr);
      if (Number.isFinite(col) && Number.isFinite(row)) {
        onToggleFogCell(col, row);
      }
    }
  };

  const handleBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerDownOnBoardRef.current = true;
    if (e.button === 1 || e.button === 2 || isPanActive) {
      e.preventDefault();
      startViewportPan(e);
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    boardRectRef.current = boardRef.current?.getBoundingClientRect() ?? null;
    const pos = getPercentCoords(e.clientX, e.clientY, true);

    if (activeTool === 'ruler') {
      cancelRulerRaf();
      if (activeRulerPhase === 'anchored' && activeRuler) {
        const finalized: RulerCoords = { ...activeRuler, x2: pos.x, y2: pos.y };
        setRuler(finalized);
        setRulerPhase('locked');
        rulerPointerRef.current = null;
        announce(formatRulerAnnouncement(finalized, scene, lang));
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported for this synthetic event
      }
      rulerPointerRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        dragged: false,
      };
      setRuler({ x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y });
      setRulerPhase('dragging');
      return;
    }

    if (activeTool === 'fog' && isMaster && scene.fogEnabled) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture isn't supported for this synthetic event
      }
      cancelFogRaf();
      const cell = snapPercentToGrid(pos.x, pos.y, scene.gridCols, scene.gridRows);
      const key = cellKey(cell.col, cell.row);
      fogStrokeRef.current = createFogStroke(e.pointerId, fogBrushMode, key);
      fogOverlayHandleRef.current?.redraw(fogStrokeRef.current);
      return;
    }

    if (activeTool === 'terrain' && isMaster) {
      const cell = snapPercentToGrid(pos.x, pos.y, scene.gridCols, scene.gridRows);
      onToggleTerrainCell(cell.col, cell.row);
      return;
    }

    if (activeTool === 'hotspot' && isMaster) {
      onCreateHotspotAt(pos.x, pos.y);
      return;
    }

    if (activeTool === 'ping') {
      onSendPing(pos.x, pos.y);
      return;
    }

    if (activeTool === 'aoe') {
      cancelAoeRaf();
      const cell = snapPercentToGrid(pos.x, pos.y, scene.gridCols, scene.gridRows);
      setAoeCenter((prev) =>
        prev && prev.col === cell.col && prev.row === cell.row
          ? prev
          : { col: cell.col, row: cell.row },
      );
      return;
    }

    if (activeTool === 'select' && selectedTokenId) {
      const sel = visibleTokens.find((t) => t.id === selectedTokenId);
      if (sel && canMoveToken(sel)) {
        commitOptimisticMove(sel.id, pos.x, pos.y);
      }
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rp = rulerPointerRef.current;
    const shouldTrackRuler = shouldUpdateRulerOnPointerMove({
      activeTool,
      activeRulerPhase,
      hasActiveRuler: Boolean(activeRuler),
      activePointerId: rp?.pointerId ?? null,
      eventPointerId: e.pointerId,
    });
    const activeFogStroke = fogStrokeRef.current;
    const isTrackingFog = Boolean(
      activeFogStroke &&
        activeTool === 'fog' &&
        isMaster &&
        scene.fogEnabled &&
        activeFogStroke.pointerId === e.pointerId,
    );
    const isTrackingAoe = activeTool === 'aoe';

    if (!shouldTrackRuler && !isTrackingFog && !isTrackingAoe) {
      return;
    }

    const isActivelyDraggingRuler =
      activeRulerPhase === 'dragging' && rp !== null && rp.pointerId === e.pointerId;
    const pos = getPercentCoords(
      e.clientX,
      e.clientY,
      Boolean(dragRef.current || isActivelyDraggingRuler || isTrackingFog),
    );
    if (shouldTrackRuler) {
      if (
        isActivelyDraggingRuler &&
        !rp.dragged &&
        hasExceededRulerDragThreshold(
          rp.startClientX,
          rp.startClientY,
          e.clientX,
          e.clientY,
        )
      ) {
        rp.dragged = true;
      }
      pendingRulerCoordsRef.current = { x2: pos.x, y2: pos.y };
      if (rulerRafRef.current === null) {
        rulerRafRef.current = window.requestAnimationFrame(() => {
          rulerRafRef.current = null;
          const next = pendingRulerCoordsRef.current;
          pendingRulerCoordsRef.current = null;
          if (!next) return;
          setRuler((prev) =>
            prev
              ? prev.x2 === next.x2 && prev.y2 === next.y2
                ? prev
                : { ...prev, x2: next.x2, y2: next.y2 }
              : null,
          );
        });
      }
      return;
    }
    if (isTrackingFog && activeFogStroke) {
      const cell = snapPercentToGrid(pos.x, pos.y, scene.gridCols, scene.gridRows);
      const key = cellKey(cell.col, cell.row);
      if (addFogStrokeCell(activeFogStroke, e.pointerId, key)) {
        scheduleFogRedraw();
      }
      return;
    }
    if (isTrackingAoe) {
      const cell = snapPercentToGrid(pos.x, pos.y, scene.gridCols, scene.gridRows);
      pendingAoeCellRef.current = { col: cell.col, row: cell.row };
      if (aoeRafRef.current === null) {
        aoeRafRef.current = window.requestAnimationFrame(() => {
          aoeRafRef.current = null;
          const next = pendingAoeCellRef.current;
          pendingAoeCellRef.current = null;
          if (!next) return;
          setAoeCenter((prev) =>
            prev && prev.col === next.col && prev.row === next.row ? prev : next,
          );
        });
      }
    }
  };

  const releaseBoardPointerCapture = (
    el: HTMLDivElement,
    pointerId: number,
  ) => {
    try {
      if (el.hasPointerCapture?.(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore if pointer capture isn't supported or already released
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    releaseBoardPointerCapture(e.currentTarget, e.pointerId);
    const rp = rulerPointerRef.current;
    if (rp && rp.pointerId === e.pointerId) {
      cancelRulerRaf();
      rulerPointerRef.current = null;
      if (rp.dragged && ruler) {
        const pos = getPercentCoords(e.clientX, e.clientY, true);
        const finalized: RulerCoords = { ...ruler, x2: pos.x, y2: pos.y };
        setRuler(finalized);
        setRulerPhase('locked');
        announce(formatRulerAnnouncement(finalized, scene, lang));
      } else if (ruler) {
        setRulerPhase('anchored');
        announce(
          t('map.canvas.announce.rulerStartPointer', {
            coord: formatCoordLabel(ruler.x1, ruler.y1, scene),
          }),
        );
      }
    }
    if (!dragRef.current) {
      boardRectRef.current = null;
    }
    cancelAoeRaf();
    flushFogStroke(e.pointerId);
  };

  const handleBoardPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    releaseBoardPointerCapture(e.currentTarget, e.pointerId);
    const rp = rulerPointerRef.current;
    if (rp && rp.pointerId === e.pointerId) {
      cancelRulerRaf();
      rulerPointerRef.current = null;
      setRuler(null);
      setRulerPhase('idle');
    }
    if (!dragRef.current) {
      boardRectRef.current = null;
    }
    cancelAoeRaf();
    flushFogStroke(e.pointerId);
  };

  const handleBoardFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target !== boardRef.current) return;
    const fromPointer = pointerDownOnBoardRef.current;
    pointerDownOnBoardRef.current = false;
    const sel = selectedTokenId
      ? visibleTokens.find((t) => t.id === selectedTokenId)
      : null;
    const selPos = sel ? (pendingPositions[sel.id] ?? sel) : null;
    const initial = createInitialBoardCursor(scene, selPos);
    setBoardCursor(initial);
    if (fromPointer) return;
    setIsBoardFocused(true);
    scrollCursorIntoView(initial);
    if (activeTool === 'aoe') {
      setAoeCenter({ col: initial.col, row: initial.row });
    }
    announce(
      t('map.canvas.announce.boardActive', {
        coord: formatCoordLabel(initial.x, initial.y, scene),
      }),
      120,
    );
  };

  const handleBoardBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target !== boardRef.current) return;
    pointerDownOnBoardRef.current = false;
    setIsBoardFocused(false);
  };

  const handleBoardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== boardRef.current) return;

    if (e.key === 'Escape') {
      if (activeRuler) {
        e.preventDefault();
        e.stopPropagation();
        clearRuler(true);
        return;
      }
      if (aoeCenter) {
        e.preventDefault();
        e.stopPropagation();
        cancelAoeRaf();
        setAoeCenter(null);
        announce(t('map.canvas.announce.aoeCleared'));
        return;
      }
      if (selectedTokenId) {
        e.preventDefault();
        e.stopPropagation();
        onSelectToken(null);
        announce(t('map.canvas.announce.selectionCleared'));
      }
      return;
    }

    if (isPanActive) {
      const panDelta = computeKeyboardPanDelta(e.key, { shiftKey: e.shiftKey });
      if (panDelta) {
        e.preventDefault();
        e.stopPropagation();
        const vp = viewportRef.current;
        if (vp) {
          const behavior: ScrollBehavior =
            e.repeat || prefersReducedMotion() ? 'auto' : 'smooth';
          if (typeof vp.scrollBy === 'function') {
            vp.scrollBy({
              left: panDelta.dx,
              top: panDelta.dy,
              behavior,
            });
          } else {
            vp.scrollLeft += panDelta.dx;
            vp.scrollTop += panDelta.dy;
          }
          const directionLabel =
            e.key === 'ArrowLeft'
              ? t('map.canvas.dir.left')
              : e.key === 'ArrowRight'
                ? t('map.canvas.dir.right')
                : e.key === 'ArrowUp'
                  ? t('map.canvas.dir.up')
                  : t('map.canvas.dir.down');
          announce(
            t('map.canvas.announce.panned', { direction: directionLabel }),
            120,
          );
        }
        return;
      }
    }

    const moved = moveBoardCursor(
      boardCursor,
      e.key,
      { shiftKey: e.shiftKey, ctrlKey: e.ctrlKey },
      scene,
    );
    if (moved) {
      e.preventDefault();
      e.stopPropagation();
      setIsBoardFocused(true);
      setBoardCursor(moved);
      scrollCursorIntoView(moved, e.repeat);
      const coordLabel = formatCoordLabel(moved.x, moved.y, scene);
      if (activeTool === 'aoe') {
        cancelAoeRaf();
        setAoeCenter({ col: moved.col, row: moved.row });
      }
      if (activeTool === 'ruler' && activeRulerPhase === 'anchored' && activeRuler) {
        cancelRulerRaf();
        const preview: RulerCoords = { ...activeRuler, x2: moved.x, y2: moved.y };
        setRuler(preview);
        const stats = computeRulerStats(preview, scene);
        announce(
          stats
            ? t('map.canvas.announce.cursorWithDistance', {
                coord: coordLabel,
                cells: stats.cells,
                meters: stats.meters,
              })
            : t('map.canvas.announce.cursorAt', { coord: coordLabel }),
          120,
        );
      } else {
        announce(t('map.canvas.announce.cursorAt', { coord: coordLabel }), 120);
      }
      return;
    }

    if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      const coordLabel = formatCoordLabel(boardCursor.x, boardCursor.y, scene);

      if (activeTool === 'select') {
        if (!selectedTokenId) {
          announce(t('map.canvas.announce.noTokenSelected'));
          return;
        }
        const sel = visibleTokens.find((t) => t.id === selectedTokenId);
        if (!sel || !canMoveToken(sel)) {
          announce(t('map.canvas.announce.cannotMoveToken'));
          return;
        }
        commitOptimisticMove(sel.id, boardCursor.x, boardCursor.y);
        const displayName = resolvedById?.[sel.id]?.name ?? sel.name;
        announce(
          t('map.canvas.announce.tokenMoved', {
            name: displayName,
            coord: coordLabel,
          }),
        );
        return;
      }

      if (activeTool === 'ruler') {
        cancelRulerRaf();
        if (activeRulerPhase === 'anchored' && activeRuler) {
          const finalized: RulerCoords = {
            ...activeRuler,
            x2: boardCursor.x,
            y2: boardCursor.y,
          };
          setRuler(finalized);
          setRulerPhase('locked');
          announce(formatRulerAnnouncement(finalized, scene, lang));
        } else {
          setRuler({
            x1: boardCursor.x,
            y1: boardCursor.y,
            x2: boardCursor.x,
            y2: boardCursor.y,
          });
          setRulerPhase('anchored');
          announce(
            t('map.canvas.announce.rulerStartKeyboard', { coord: coordLabel }),
          );
        }
        return;
      }

      if (activeTool === 'aoe') {
        cancelAoeRaf();
        setAoeCenter({ col: boardCursor.col, row: boardCursor.row });
        announce(t('map.canvas.announce.aoeCentered', { coord: coordLabel }));
        return;
      }

      if (activeTool === 'ping') {
        onSendPing(boardCursor.x, boardCursor.y);
        announce(t('map.canvas.announce.pingSent', { coord: coordLabel }));
        return;
      }

      if (activeTool === 'hotspot' && isMaster) {
        onCreateHotspotAt(boardCursor.x, boardCursor.y);
        announce(
          t('map.canvas.announce.hotspotCreated', { coord: coordLabel }),
        );
        return;
      }

      if (activeTool === 'terrain' && isMaster) {
        onToggleTerrainCell(boardCursor.col, boardCursor.row);
        const brushLabel = activeTerrainBrush
          ? t(TERRAIN_META[activeTerrainBrush].labelKey)
          : t('map.canvas.terrain.generic');
        announce(
          t('map.canvas.announce.terrainUpdated', {
            terrain: brushLabel,
            coord: coordLabel,
          }),
        );
        return;
      }

      if (activeTool === 'fog' && isMaster && scene.fogEnabled) {
        const key = cellKey(boardCursor.col, boardCursor.row);
        const patch = finalizeFogStrokePatch(
          { mode: fogBrushMode, keys: new Set([key]) },
          fogSet,
          scene.fogEnabled,
        );
        if (patch) {
          if (onPatchFogCells) {
            onPatchFogCells(patch.addKeys, patch.removeKeys, patch.fogEnabled);
          } else {
            onToggleFogCell(boardCursor.col, boardCursor.row);
          }
        }
        announce(
          t(
            fogBrushMode === 'cover'
              ? 'map.canvas.announce.fogCovered'
              : 'map.canvas.announce.fogRevealed',
            { coord: coordLabel },
          ),
        );
      }
    }
  };

  const handleTokenPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    token: MapToken,
  ) => {
    if (
      !shouldMapEntityCapturePointer({
        activeTool,
        isPanActive,
        button: e.button,
      })
    ) {
      return;
    }
    e.stopPropagation();
    pointerSelectedTokenIdRef.current = token.id;
    onSelectToken(token.id);
    if (!canMoveToken(token)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = boardRef.current?.getBoundingClientRect() ?? null;
    boardRectRef.current = rect;
    const pos = getPercentCoords(e.clientX, e.clientY, true);
    const base = pendingPositions[token.id] ?? token;
    dragRef.current = {
      id: token.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      offsetX: base.x - pos.x,
      offsetY: base.y - pos.y,
      x: base.x,
      y: base.y,
      moved: false,
    };
    setDraggingTokenId(token.id);
  };

  const handleTokenPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.stopPropagation();

    if (!drag.moved) {
      const dist = Math.hypot(
        e.clientX - drag.startClientX,
        e.clientY - drag.startClientY,
      );
      if (dist < 3) return;
      drag.moved = true;
    }

    const pos = getPercentCoords(e.clientX, e.clientY, true);
    const nextX = clampPercent(pos.x + drag.offsetX);
    const nextY = clampPercent(pos.y + drag.offsetY);
    drag.x = nextX;
    drag.y = nextY;

    if (dragRafRef.current === null) {
      dragRafRef.current = window.requestAnimationFrame(() => {
        dragRafRef.current = null;
        const current = dragRef.current;
        if (!current) return;
        applyDragDomPosition(current.id, current.x, current.y);
        if (scene.snapToGrid) {
          const snapped = snapPercentToGrid(
            current.x,
            current.y,
            scene.gridCols,
            scene.gridRows,
          );
          setSnapPreview((prev) =>
            prev && prev.col === snapped.col && prev.row === snapped.row
              ? prev
              : { col: snapped.col, row: snapped.row },
          );
        }
      });
    }
  };

  const finishTokenDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.stopPropagation();

    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }

    if (drag.moved) {
      commitOptimisticMove(drag.id, drag.x, drag.y);
    }
    dragRef.current = null;
    boardRectRef.current = null;
    setDraggingTokenId(null);
    setSnapPreview(null);
  };

  const cancelTokenDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.stopPropagation();

    abortTokenDrag({
      tokenId: drag.id,
      pendingPositions,
      tokens: scene.tokens,
      cancelRaf: () => {
        if (dragRafRef.current !== null) {
          window.cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
      },
      applyDomPosition: applyDragDomPosition,
      clearDragState: () => {
        dragRef.current = null;
        boardRectRef.current = null;
        setDraggingTokenId(null);
        setSnapPreview(null);
      },
    });
  };

  const handleTokenPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    finishTokenDrag(e);
  };

  const handleTokenClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    token: MapToken,
    displayName: string,
    posX: number,
    posY: number,
  ) => {
    if (
      !shouldMapEntityCapturePointer({
        activeTool,
        isPanActive,
        button: e.button,
      })
    ) {
      return;
    }
    e.stopPropagation();
    if (e.detail !== 0 && pointerSelectedTokenIdRef.current === token.id) {
      pointerSelectedTokenIdRef.current = null;
      return;
    }
    pointerSelectedTokenIdRef.current = null;
    onSelectToken(token.id);
    announce(
      t('map.canvas.announce.tokenSelected', {
        name: displayName,
        coord: formatCoordLabel(posX, posY, scene),
      }),
    );
  };

  const handleTokenKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    token: MapToken,
    displayName: string,
    posX: number,
    posY: number,
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onSelectToken(null);
      announce(t('map.canvas.announce.selectionCleared'));
      return;
    }

    if (activeTool !== 'select' || !canMoveToken(token)) return;
    const next = stepTokenPositionByKey(
      { x: posX, y: posY },
      e.key,
      e.shiftKey,
      scene,
    );
    if (!next) return;

    e.preventDefault();
    e.stopPropagation();
    if (selectedTokenId !== token.id) {
      onSelectToken(token.id);
    }
    commitOptimisticMove(token.id, next.x, next.y);
    setBoardCursor(next);
    scrollCursorIntoView(next, e.repeat);
    announce(
      t('map.canvas.announce.tokenMoved', {
        name: displayName,
        coord: formatCoordLabel(next.x, next.y, scene),
      }),
    );
  };

  const entitiesCapturePointer = shouldMapEntityCapturePointer({
    activeTool,
    isPanActive,
  });

  const colLabels = useMemo(
    () => Array.from({ length: scene.gridCols }, (_, i) => columnIndexToLabel(i)),
    [scene.gridCols],
  );
  const rowLabels = useMemo(
    () => Array.from({ length: scene.gridRows }, (_, i) => i + 1),
    [scene.gridRows],
  );

  const terrainEntries = useMemo(
    () => Object.entries(scene.terrain),
    [scene.terrain],
  );

  const gridOverlay = useMemo(() => {
    if (!scene.showGrid) return null;
    return (
      <div
        data-testid="map-grid-overlay"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(65, 64, 66, 0.35) 0.5px, transparent 0.5px), linear-gradient(to bottom, rgba(65, 64, 66, 0.35) 0.5px, transparent 0.5px), linear-gradient(to left, rgba(65, 64, 66, 0.35) 0.5px, transparent 0.5px), linear-gradient(to top, rgba(65, 64, 66, 0.35) 0.5px, transparent 0.5px)',
          backgroundSize: `${100 / scene.gridCols}% ${100 / scene.gridRows}%`,
        }}
      />
    );
  }, [scene.showGrid, scene.gridCols, scene.gridRows]);

  const terrainLayer = useMemo(() => {
    if (terrainEntries.length === 0) return null;
    return (
      <div className="pointer-events-none absolute inset-0">
        {terrainEntries.map(([key, kind]) => {
          const [colStr, rowStr] = key.split('_');
          const col = Number(colStr);
          const row = Number(rowStr);
          if (
            !Number.isFinite(col) ||
            !Number.isFinite(row) ||
            col < 0 ||
            row < 0 ||
            col >= scene.gridCols ||
            row >= scene.gridRows
          ) {
            return null;
          }
          const meta = TERRAIN_META[kind];
          const TIcon = meta.icon;
          return (
            <div
              key={key}
              className="absolute flex items-center justify-center border border-[#414042]/25"
              style={{
                left: `${(col / scene.gridCols) * 100}%`,
                top: `${(row / scene.gridRows) * 100}%`,
                width: `${100 / scene.gridCols}%`,
                height: `${100 / scene.gridRows}%`,
                backgroundColor: meta.bg,
              }}
            >
              <TIcon
                className="h-1/2 w-1/2 text-[#232323]/65"
                aria-hidden="true"
              />
            </div>
          );
        })}
      </div>
    );
  }, [terrainEntries, scene.gridCols, scene.gridRows]);

  const showFogLayer = scene.fogEnabled;

  const fogLayer = useMemo(() => {
    if (!showFogLayer) return null;
    return (
      <FogCanvasOverlay
        boardRef={boardRef}
        baseFogSet={fogSet}
        fogEnabled={scene.fogEnabled}
        gridCols={scene.gridCols}
        gridRows={scene.gridRows}
        isMaster={isMaster}
        strokeRef={fogStrokeRef}
        handleRef={fogOverlayHandleRef}
      />
    );
  }, [showFogLayer, fogSet, scene.fogEnabled, scene.gridCols, scene.gridRows, isMaster]);

  return (
    <section
      {...getLocalizedSubtreeLangProps(lang)}
      aria-label={t('map.canvas.sectionAria')}
      className="flex flex-col overflow-hidden rounded-[12px] border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm"
    >
      {/* Header scuro stile Stitch */}
      <header className="flex flex-wrap items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-2 text-white">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <MapIcon className="h-4 w-4 shrink-0 text-[#F9EAC7]" aria-hidden="true" />
          <h2 className="font-display truncate text-sm font-extrabold uppercase tracking-wide sm:text-base">
            {scene.name}
          </h2>
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
            style={{
              backgroundColor:
                scene.mode === 'tactical'
                  ? 'rgba(184, 37, 37, 0.85)'
                  : 'rgba(38, 125, 115, 0.9)',
            }}
          >
            {scene.mode === 'tactical'
              ? t('map.canvas.modeTactical')
              : t('map.canvas.modeExploration')}
          </span>
          {scene.showGrid && (
            <span className="font-mono-num hidden text-[11px] text-[#F9EAC7] sm:inline">
              {t('map.canvas.cellScale', { meters: scene.metersPerCell })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden text-[11px] text-[#F9EAC7]/90 xl:inline">
            {t(TOOL_HINT_KEYS[activeTool])}
            {activeTool === 'terrain' && activeTerrainBrush
              ? ` (${t(TERRAIN_META[activeTerrainBrush].labelKey)})`
              : ''}
            {activeTool === 'fog'
              ? ` (${t(fogBrushMode === 'cover' ? 'map.canvas.fogCover' : 'map.canvas.fogReveal')})`
              : ''}
          </span>
          <span id={toolHintId} className="sr-only">
            {t(TOOL_HINT_KEYS[activeTool])}
            {activeTool === 'terrain' && activeTerrainBrush
              ? ` (${t(TERRAIN_META[activeTerrainBrush].labelKey)})`
              : ''}
            {activeTool === 'fog'
              ? ` (${t(fogBrushMode === 'cover' ? 'map.canvas.fogCover' : 'map.canvas.fogReveal')})`
              : ''}
            {`. ${t('map.canvas.keyboardHint')}`}
          </span>
          <IconButton
            label={t('map.canvas.gridLabel')}
            labelMode="responsive"
            labelBreakpoint="sm"
            icon={<Grid3x3 className="h-3.5 w-3.5" />}
            aria-pressed={scene.showGrid}
            onClick={onToggleGrid}
            title={t('map.canvas.gridTitle')}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-bold transition-colors ${
              scene.showGrid
                ? 'border-[#38B6C9] bg-[#38B6C9]/25 text-white'
                : 'border-white/20 bg-white/10 text-[#E5E5E0] hover:text-white'
            }`}
          />
          <MapToggleButton
            pressed={panMode}
            onClick={() => setPanMode((p) => !p)}
            title={t('map.canvas.panTitle')}
            aria-label={t('map.canvas.panAria')}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-bold transition-colors ${
              isPanActive
                ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                : 'border-white/20 bg-white/10 text-[#E5E5E0] hover:text-white'
            }`}
          >
            <Hand className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t('map.canvas.panLabel')}</span>
          </MapToggleButton>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            aria-label={t('map.canvas.zoomOutAria')}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              if (viewportRef.current) {
                viewportRef.current.scrollLeft = 0;
                viewportRef.current.scrollTop = 0;
              }
            }}
            title={t('map.canvas.zoomResetTitle')}
            className="pr-btn-compact font-mono-num min-w-[40px] rounded px-1 text-center text-[11px] font-bold text-[#F9EAC7] hover:bg-white/10"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            aria-label={t('map.canvas.zoomInAria')}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Legenda contestuale + Righello */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-[var(--pr-text)]">
          {scene.mode === 'tactical' || scene.showGrid ? (
            <>
              {(Object.keys(TERRAIN_META) as TerrainTileKind[]).slice(0, 3).map((k) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm border border-[var(--pr-border-strong)]"
                    style={{ backgroundColor: TERRAIN_META[k].bg }}
                  />
                  {t(TERRAIN_META[k].labelKey)}
                </span>
              ))}
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#267D73]" />
                {t('map.canvas.legendAllies')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B82525]" />
                {t('map.canvas.legendWildEnemies')}
              </span>
            </>
          ) : (
            <>
              {(['shop', 'map_link', 'arena', 'skill_check'] as const).map((k) => {
                const meta = getHotspotKindMeta(k);
                return (
                  <span key={k} className="inline-flex items-center gap-1">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    {getHotspotKindLabel(k, lang)}
                  </span>
                );
              })}
            </>
          )}
        </div>

        {rulerStats && (
          <div className="font-mono-num inline-flex items-center gap-1 rounded bg-[#267D73] px-2 py-0.5 text-[11px] font-bold text-white">
            {t('map.canvas.rulerBanner', {
              cells: rulerStats.cells,
              meters: rulerStats.meters,
            })}
            <button
              type="button"
              onClick={() => clearRuler(true)}
              aria-label={t('map.canvas.clearRulerAria')}
              title={t('map.canvas.clearRulerAria')}
              className="pr-btn-compact ml-1 rounded px-1 underline hover:bg-[#1E635B] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white"
            >
              ×
            </button>
          </div>
        )}
      </div>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      {/* Viewport Mappa (scrollabile + pan stile Roll20) */}
      <div
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label={t('map.canvas.viewportAria', { name: scene.name })}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={stopViewportPan}
        onPointerCancel={stopViewportPan}
        onContextMenu={(e) => {
          if (
            shouldPreventViewportContextMenu({
              zoom,
              isPanActive,
              hasActivePan: panRef.current !== null,
              suppressContextMenu: suppressContextMenuRef.current,
            })
          ) {
            e.preventDefault();
          }
          suppressContextMenuRef.current = false;
        }}
        className={`pr-focus-ring max-h-[72vh] overflow-auto bg-[var(--pr-bg)] p-2 sm:p-3 ${
          isPanning ? 'cursor-grabbing' : isPanActive ? 'cursor-grab' : ''
        }`}
      >
        <div
          className="mx-auto select-none transition-[width] duration-150"
          style={{
            width: `${Math.round(zoom * 100)}%`,
            minWidth: zoom > 1 ? `${Math.round(zoom * 680)}px` : '560px',
            maxWidth: zoom === 1 ? '940px' : 'none',
          }}
        >
          {scene.showGrid && (
            <div
              className="font-mono-num mb-0.5 grid pl-6 text-center text-[10px] font-semibold text-[var(--pr-text-muted)]"
              style={{
                gridTemplateColumns: `repeat(${scene.gridCols}, minmax(0, 1fr))`,
              }}
              aria-hidden="true"
            >
              {colLabels.map((lbl) => (
                <span key={lbl}>{lbl}</span>
              ))}
            </div>
          )}

          <div className="flex">
            {scene.showGrid && (
              <div
                className="font-mono-num grid w-6 shrink-0 items-center pr-1 text-right text-[10px] font-semibold text-[var(--pr-text-muted)]"
                style={{
                  gridTemplateRows: `repeat(${scene.gridRows}, minmax(0, 1fr))`,
                }}
                aria-hidden="true"
              >
                {rowLabels.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </div>
            )}

            <div
              ref={boardRef}
              tabIndex={0}
              role="application"
              aria-roledescription={t('map.canvas.boardRoleDesc')}
              aria-label={t('map.canvas.boardAria', { name: scene.name })}
              aria-describedby={toolHintId}
              onFocus={handleBoardFocus}
              onBlur={handleBoardBlur}
              onKeyDown={handleBoardKeyDown}
              onPointerDown={handleBoardPointerDown}
              onPointerMove={handleBoardPointerMove}
              onPointerUp={handleBoardPointerUp}
              onPointerCancel={handleBoardPointerCancel}
              onPointerLeave={() => {
                if (activeTool === 'aoe' && !isBoardFocused) {
                  cancelAoeRaf();
                  setAoeCenter(null);
                }
              }}
              className={`pr-focus-ring relative flex-1 overflow-hidden rounded-sm border-2 border-[var(--pr-border-strong)] bg-[#EAE7DC] ${
                isPanning
                  ? 'cursor-grabbing touch-none'
                  : isPanActive
                    ? 'cursor-grab touch-none'
                    : activeTool === 'ruler' ||
                        activeTool === 'ping' ||
                        activeTool === 'hotspot'
                      ? 'cursor-crosshair touch-none'
                      : activeTool === 'terrain' || activeTool === 'fog'
                        ? 'cursor-cell touch-none'
                        : 'cursor-default'
              }`}
              style={{ aspectRatio: String(scene.aspectRatio || 1.5) }}
            >
              {/* Sfondo mappa (Preset SVG o Immagine custom) */}
              {scene.backgroundKind === 'image' && effectiveImageUrl ? (
                <img
                  src={effectiveImageUrl}
                  alt={scene.name}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="pointer-events-none h-full w-full object-fill select-none"
                />
              ) : scene.backgroundKind === 'image' &&
                resolvedImageStatus === 'error' ? (
                <div
                  role="alert"
                  className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[var(--pr-surface)]/95 p-4 text-center"
                >
                  <AlertTriangle
                    className="h-7 w-7 text-[var(--pr-accent-crimson-text)]"
                    aria-hidden="true"
                  />
                  <p className="max-w-xs text-sm font-bold text-[var(--pr-text)]">
                    {t('map.canvas.imageError')}
                  </p>
                  {onRetryImageLoad && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRetryImageLoad();
                      }}
                      className="pr-btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('map.canvas.retry')}</span>
                    </button>
                  )}
                </div>
              ) : scene.backgroundKind === 'image' &&
                (resolvedImageStatus === 'loading' ||
                  Boolean(scene.imageAssetId)) ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[var(--pr-surface)]/90 p-4 text-center"
                >
                  <Loader2
                    className="h-6 w-6 animate-spin text-[var(--pr-accent-teal-text)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-bold text-[var(--pr-text-muted)]">
                    {t('map.canvas.imageLoading')}
                  </p>
                </div>
              ) : (
                <MapPresetSvg presetId={scene.presetId} />
              )}

              {/* Griglia sovrapposta */}
              {gridOverlay}

              {/* Layer Terreno */}
              {terrainLayer}

              {/* Layer Area Mossa 3x3 */}
              {activeTool === 'aoe' && aoeCenter && (
                <div
                  className="pointer-events-none absolute z-10 border-2 border-[#D99B26] bg-[#D99B26]/25"
                  style={{
                    left: `${(Math.max(0, aoeCenter.col - 1) / scene.gridCols) * 100}%`,
                    top: `${(Math.max(0, aoeCenter.row - 1) / scene.gridRows) * 100}%`,
                    width: `${((Math.min(scene.gridCols - 1, aoeCenter.col + 1) - Math.max(0, aoeCenter.col - 1) + 1) / scene.gridCols) * 100}%`,
                    height: `${((Math.min(scene.gridRows - 1, aoeCenter.row + 1) - Math.max(0, aoeCenter.row - 1) + 1) / scene.gridRows) * 100}%`,
                  }}
                />
              )}

              {/* Layer Hotspot interattivi */}
              <div className="pointer-events-none absolute inset-0 z-10">
                {visibleHotspots.map((hs) => {
                  const meta = getHotspotKindMeta(hs.kind);
                  const HIcon = meta.icon;
                  return (
                    <button
                      key={hs.id}
                      type="button"
                      onPointerDown={(e) => {
                        if (
                          !shouldMapEntityCapturePointer({
                            activeTool,
                            isPanActive,
                            button: e.button,
                          })
                        ) {
                          return;
                        }
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        if (
                          !shouldMapEntityCapturePointer({
                            activeTool,
                            isPanActive,
                            button: e.button,
                          })
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        onClickHotspot(hs);
                      }}
                      title={hs.label}
                      className={`pr-target-min absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 transition-transform hover:scale-110 focus:z-30 ${
                        entitiesCapturePointer
                          ? 'pointer-events-auto'
                          : 'pointer-events-none'
                      }`}
                      style={{ left: `${hs.x}%`, top: `${hs.y}%` }}
                    >
                      <span
                        className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white shadow-md"
                        style={{
                          backgroundColor: meta.color,
                          color: meta.inkColor,
                          opacity: hs.hiddenFromPlayers ? 0.6 : 1,
                        }}
                      >
                        <HIcon className="h-4 w-4" aria-hidden="true" />
                        {hs.hiddenFromPlayers && (
                          <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#232323] text-white">
                            <EyeOff className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                      <span className="max-w-[110px] truncate rounded bg-[#232323]/88 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                        {hs.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Anteprima casella di destinazione durante il trascinamento */}
              {draggingTokenId && scene.snapToGrid && snapPreview && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute z-15 rounded-xs border-2 border-[#38B6C9] bg-[#38B6C9]/22"
                  style={{
                    left: `${(snapPreview.col / scene.gridCols) * 100}%`,
                    top: `${(snapPreview.row / scene.gridRows) * 100}%`,
                    width: `${100 / scene.gridCols}%`,
                    height: `${100 / scene.gridRows}%`,
                  }}
                />
              )}

              {/* Layer Token */}
              <div className="pointer-events-none absolute inset-0 z-20">
                {visibleTokens.map((token) => {
                  const rv = resolvedById?.[token.id];
                  const displayName = rv?.name ?? token.name;
                  const displayHp = rv?.currentHp ?? token.currentHp;
                  const displayMaxHp = rv?.maxHp ?? token.maxHp;
                  const displayWill = rv?.currentWill ?? token.currentWill;
                  const displayMaxWill = rv?.maxWill ?? token.maxWill;
                  const displayAvatarUrl = rv?.avatarUrl ?? token.customImageUrl;
                  const displaySpeciesId = rv?.speciesId ?? token.speciesId;
                  const displaySpecies = rv?.species;
                  const displayStatuses = rv?.statuses ?? token.statuses;
                  const isLinked = Boolean(rv?.isLinked);
                  const maskDetails = shouldMaskMapTokenDetails(
                    token,
                    isMaster,
                    hideEnemyDetails,
                  );

                  const isDragging = draggingTokenId === token.id;
                  const movable = canMoveToken(token);
                  const tokenTouchNone = shouldTokenUseTouchNone({
                    canMove: movable,
                    activeTool,
                    isPanActive,
                    isDragging,
                  });
                  const pending = pendingPositions[token.id];
                  const posX = pending?.x ?? token.x;
                  const posY = pending?.y ?? token.y;
                  const isSelected = selectedTokenId === token.id;
                  const isActiveTurn = activeTurnTokenId === token.id;
                  const borderColor =
                    token.color || AFFILIATION_BORDER[token.affiliation] || '#267D73';
                  const hpPct =
                    displayMaxHp > 0
                      ? Math.max(0, Math.min(100, (displayHp / displayMaxHp) * 100))
                      : 0;
                  const hasWillBar =
                    typeof displayMaxWill === 'number' && displayMaxWill > 0;
                  const willPct = hasWillBar
                    ? Math.max(
                        0,
                        Math.min(
                          100,
                          ((displayWill ?? displayMaxWill!) / displayMaxWill!) * 100,
                        ),
                      )
                    : 0;
                  const tokenPx = Math.round(44 * (token.size || 1));
                  const hasAura =
                    typeof token.auraRadiusCells === 'number' &&
                    token.auraRadiusCells > 0;
                  const auraColor = token.auraColor || '#D99B26';
                  const auraWidthPct = hasAura
                    ? ((token.auraRadiusCells! * 2 + 1) / scene.gridCols) * 100
                    : 0;
                  const auraHeightPct = hasAura
                    ? ((token.auraRadiusCells! * 2 + 1) / scene.gridRows) * 100
                    : 0;
                  const moveTransition = isDragging
                    ? 'none'
                    : 'left 180ms cubic-bezier(0.22, 1, 0.36, 1), top 180ms cubic-bezier(0.22, 1, 0.36, 1)';

                  return (
                    <div key={token.id}>
                      {hasAura && (
                        <div
                          ref={(el) => {
                            auraElRefs.current[token.id] = el;
                          }}
                          aria-hidden="true"
                          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed"
                          style={{
                            left: `${posX}%`,
                            top: `${posY}%`,
                            width: `${auraWidthPct}%`,
                            height: `${auraHeightPct}%`,
                            borderColor: auraColor,
                            backgroundColor: `${auraColor}22`,
                            transition: moveTransition,
                            willChange: isDragging ? 'left, top' : undefined,
                          }}
                        />
                      )}
                      <button
                        ref={(el) => {
                          tokenElRefs.current[token.id] = el;
                        }}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={buildTokenAriaLabel({
                          displayName,
                          displayHp,
                          displayMaxHp,
                          displayWill,
                          displayMaxWill,
                          statuses: displayStatuses,
                          isLinked,
                          isActiveTurn,
                          maskDetails,
                          lang,
                        })}
                        onPointerDown={(e) => handleTokenPointerDown(e, token)}
                        onPointerMove={handleTokenPointerMove}
                        onPointerUp={handleTokenPointerUp}
                        onPointerCancel={cancelTokenDrag}
                        onClick={(e) =>
                          handleTokenClick(e, token, displayName, posX, posY)
                        }
                        onKeyDown={(e) =>
                          handleTokenKeyDown(e, token, displayName, posX, posY)
                        }
                        title={
                          maskDetails
                            ? displayName
                            : `${displayName} (${displayHp}/${displayMaxHp} ${t('map.canvas.tokenHpUnit')}${hasWillBar ? ` · ${displayWill ?? displayMaxWill}/${displayMaxWill} ${t('map.canvas.tokenWillUnit')}` : ''}${isLinked ? ` · ${t('map.canvas.tokenLinkedSuffix')}` : ''})`
                        }
                        className={`pr-target-min absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center focus:z-40 ${
                          entitiesCapturePointer
                            ? 'pointer-events-auto'
                            : 'pointer-events-none'
                        } ${
                          isDragging
                            ? 'z-40 cursor-grabbing scale-105'
                            : movable && activeTool === 'select'
                              ? 'cursor-grab'
                              : 'cursor-pointer'
                        } ${tokenTouchNone ? 'touch-none' : ''} ${token.hiddenFromPlayers ? 'opacity-55' : ''}`}
                        style={{
                          left: `${posX}%`,
                          top: `${posY}%`,
                          transition: moveTransition,
                          willChange: isDragging ? 'left, top, transform' : undefined,
                        }}
                      >
                      {/* Doppie barre Roll20: PS + PV */}
                      {!maskDetails && (
                        <span className="mb-0.5 flex flex-col gap-[1px]">
                          <span className="block h-1.5 w-10 overflow-hidden rounded-full border border-[#232323] bg-[#232323]/75 shadow-xs">
                            <span
                              className="block h-full transition-all"
                              style={{
                                width: `${hpPct}%`,
                                backgroundColor: getHpColor(displayHp, displayMaxHp),
                              }}
                            />
                          </span>
                          {hasWillBar && (
                            <span className="block h-1 w-10 overflow-hidden rounded-full border border-[#232323] bg-[#232323]/75 shadow-xs">
                              <span
                                className="block h-full bg-[#38B6C9] transition-all"
                                style={{ width: `${willPct}%` }}
                              />
                            </span>
                          )}
                        </span>
                      )}

                      {/* Corpo Token */}
                      <span className="relative">
                        <span
                          className={`relative flex items-center justify-center overflow-hidden rounded-full bg-white shadow-md transition-shadow ${
                            isActiveTurn
                              ? 'ring-3 ring-[#D99B26]'
                              : isSelected
                                ? 'ring-3 ring-[#38B6C9]'
                                : ''
                          }`}
                          style={{
                            width: `${tokenPx}px`,
                            height: `${tokenPx}px`,
                            border: `3px solid ${borderColor}`,
                          }}
                        >
                          {displayAvatarUrl ? (
                            <img
                              src={displayAvatarUrl}
                              alt={displayName}
                              draggable={false}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover select-none"
                            />
                          ) : displaySpeciesId ? (
                            <PokemonSprite
                              species={displaySpecies}
                              speciesId={displaySpecies?.id ?? displaySpeciesId}
                              alt={displayName}
                              size="sm"
                              fill
                              imgClassName="h-full w-full object-contain scale-[1.45]"
                            />
                          ) : token.kind === 'trainer' || token.kind === 'npc' ? (
                            <span className="flex h-full w-full items-center justify-center bg-[#F5F5F2] text-xs font-extrabold text-[#232323]">
                              {token.avatarText?.slice(0, 2).toUpperCase() || (
                                <UserIcon className="h-5 w-5" aria-hidden="true" />
                              )}
                            </span>
                          ) : (
                            <span className="text-xs font-extrabold text-[#232323]">
                              {token.avatarText?.slice(0, 2).toUpperCase() ||
                                displayName.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </span>
                        {isLinked && (
                          <span
                            aria-hidden="true"
                            className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-white bg-[#267D73] text-white shadow"
                          >
                            <Link2 className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </span>

                      {/* Badge TURNO & Stati */}
                      <span className="mt-0.5 flex flex-wrap justify-center gap-0.5">
                        {isActiveTurn && (
                          <span className="rounded bg-[var(--pr-accent-gold)] px-1 text-[9px] font-extrabold uppercase text-[var(--pr-on-gold)] shadow">
                            {t('map.canvas.turnBadge')}
                          </span>
                        )}
                        {displayStatuses.slice(0, 2).map((st) => (
                          <span
                            key={st}
                            className="rounded bg-[#B82525] px-1 text-[9px] font-bold uppercase text-white shadow"
                          >
                            {getLocalizedTokenStatusBadge(st, lang)}
                          </span>
                        ))}
                      </span>
                    </button>
                    </div>
                  );
                })}
              </div>

              {/* Layer Nebbia di Guerra */}
              {fogLayer}

              {/* Cursore tastiera ad alto contrasto (visibile quando la plancia ha il focus) */}
              {isBoardFocused && (
                <div
                  aria-hidden="true"
                  data-testid="map-keyboard-cursor"
                  className="pointer-events-none absolute z-45"
                  style={
                    scene.showGrid
                      ? {
                          left: `${(boardCursor.col / scene.gridCols) * 100}%`,
                          top: `${(boardCursor.row / scene.gridRows) * 100}%`,
                          width: `${100 / scene.gridCols}%`,
                          height: `${100 / scene.gridRows}%`,
                        }
                      : {
                          left: `${boardCursor.x}%`,
                          top: `${boardCursor.y}%`,
                          transform: 'translate(-50%, -50%)',
                        }
                  }
                >
                  <div
                    className={
                      scene.showGrid
                        ? 'h-full w-full rounded-xs border-2 border-[#38B6C9] bg-[#38B6C9]/20 shadow-[0_0_0_2px_#232323]'
                        : 'h-7 w-7 rounded-full border-3 border-[#38B6C9] bg-[#38B6C9]/25 shadow-[0_0_0_2px_#232323]'
                    }
                  />
                  <span className="font-mono-num absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#232323] px-1.5 py-0.5 text-[10px] font-extrabold text-[#F9EAC7] shadow">
                    {formatCoordLabel(boardCursor.x, boardCursor.y, scene)}
                  </span>
                </div>
              )}

              {/* Overlay SVG per Righello & Ping */}
              <svg
                className="pointer-events-none absolute inset-0 z-40 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                {activeRuler && (
                  <>
                    <line
                      x1={activeRuler.x1}
                      y1={activeRuler.y1}
                      x2={activeRuler.x2}
                      y2={activeRuler.y2}
                      stroke="#267D73"
                      strokeWidth="0.6"
                      strokeDasharray="1.8 1.2"
                    />
                    <circle cx={activeRuler.x1} cy={activeRuler.y1} r="1" fill="#267D73" />
                    <circle cx={activeRuler.x2} cy={activeRuler.y2} r="1" fill="#D99B26" />
                  </>
                )}
              </svg>

              {activePing && (
                <div
                  className="pointer-events-none absolute z-50 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${activePing.x}%`, top: `${activePing.y}%` }}
                >
                  <span
                    className="block h-12 w-12 animate-ping motion-reduce:animate-none rounded-full border-4 opacity-75 motion-reduce:opacity-95"
                    style={{ borderColor: activePing.color }}
                    aria-hidden="true"
                  />
                  <span className="mt-1 block whitespace-nowrap rounded bg-[#232323]/90 px-1.5 py-0.5 text-center text-[10px] font-bold text-white shadow">
                    {activePing.senderName}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
