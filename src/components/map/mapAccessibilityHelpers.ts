import { getLanguage, translate, type AppLanguage } from '../../i18n';
import {
  clampGridCols,
  clampGridRows,
  clampPercent,
  formatCoordLabel,
  snapPercentToGrid,
} from '../../services/roomHelpers/map';
import type { RoomMapScene } from '../../types';
import type { MapToolId } from './MapCanvas';
import { getLocalizedTokenStatusName } from './tokenSheetResolver';

export interface BoardCursor {
  x: number;
  y: number;
  col: number;
  row: number;
}

export interface RulerCoords {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type RulerPhase = 'idle' | 'dragging' | 'anchored' | 'locked';

export const RULER_DRAG_THRESHOLD_PX = 4;

export const DEFAULT_CURSOR_SCROLL_PADDING_PX = 48;
export const CURSOR_TOP_BADGE_CLEARANCE_PX = 24;
export const KEYBOARD_PAN_STEP_PX = 80;
export const KEYBOARD_PAN_SHIFT_MULTIPLIER = 3;

export interface CursorScrollBoardMetrics {
  width: number;
  height: number;
  offsetLeft?: number;
  offsetTop?: number;
  cellWidth?: number;
  cellHeight?: number;
}

export interface CursorScrollViewportMetrics {
  scrollLeft: number;
  scrollTop: number;
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
}

export interface CursorScrollTarget {
  scrollLeft: number;
  scrollTop: number;
}

function clampScrollOffset(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.max(0, max), value));
}

export function computeCursorScrollTarget(params: {
  cursor: Pick<BoardCursor, 'x' | 'y'>;
  board: CursorScrollBoardMetrics;
  viewport: CursorScrollViewportMetrics;
  edgePaddingPx?: number;
  topBadgeClearancePx?: number;
}): CursorScrollTarget {
  const {
    cursor,
    board,
    viewport,
    edgePaddingPx = DEFAULT_CURSOR_SCROLL_PADDING_PX,
    topBadgeClearancePx = CURSOR_TOP_BADGE_CLEARANCE_PX,
  } = params;

  const maxScrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const maxScrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const currentScrollLeft = clampScrollOffset(viewport.scrollLeft, maxScrollLeft);
  const currentScrollTop = clampScrollOffset(viewport.scrollTop, maxScrollTop);

  if (
    board.width <= 0 ||
    board.height <= 0 ||
    viewport.clientWidth <= 0 ||
    viewport.clientHeight <= 0
  ) {
    return {
      scrollLeft: currentScrollLeft,
      scrollTop: currentScrollTop,
    };
  }

  const offsetLeft = board.offsetLeft ?? 0;
  const offsetTop = board.offsetTop ?? 0;
  const centerX = offsetLeft + (clampPercent(cursor.x) / 100) * board.width;
  const centerY = offsetTop + (clampPercent(cursor.y) / 100) * board.height;

  const halfW = Math.max(0, (board.cellWidth ?? 0) / 2);
  const halfH = Math.max(0, (board.cellHeight ?? 0) / 2);
  const safePadding = Math.max(0, edgePaddingPx);
  const safeTopBadge = Math.max(0, topBadgeClearancePx);

  const cursorLeft = centerX - halfW;
  const cursorRight = centerX + halfW;
  const cursorTop = centerY - halfH - safeTopBadge;
  const cursorBottom = centerY + halfH;

  const cursorSpanX = cursorRight - cursorLeft;
  const cursorSpanY = cursorBottom - cursorTop;
  const effectivePadX = Math.min(
    safePadding,
    Math.max(0, (viewport.clientWidth - cursorSpanX) / 2),
  );
  const effectivePadY = Math.min(
    safePadding,
    Math.max(0, (viewport.clientHeight - cursorSpanY) / 2),
  );

  let nextScrollLeft = currentScrollLeft;
  if (cursorLeft < currentScrollLeft + effectivePadX) {
    nextScrollLeft = cursorLeft - effectivePadX;
  } else if (cursorRight > currentScrollLeft + viewport.clientWidth - effectivePadX) {
    nextScrollLeft = cursorRight - viewport.clientWidth + effectivePadX;
  }

  let nextScrollTop = currentScrollTop;
  if (cursorTop < currentScrollTop + effectivePadY) {
    nextScrollTop = cursorTop - effectivePadY;
  } else if (cursorBottom > currentScrollTop + viewport.clientHeight - effectivePadY) {
    nextScrollTop = cursorBottom - viewport.clientHeight + effectivePadY;
  }

  return {
    scrollLeft: clampScrollOffset(nextScrollLeft, maxScrollLeft),
    scrollTop: clampScrollOffset(nextScrollTop, maxScrollTop),
  };
}

export function computeKeyboardPanDelta(
  key: string,
  options: { shiftKey?: boolean; stepPx?: number } = {},
): { dx: number; dy: number } | null {
  const baseStep = Math.max(1, options.stepPx ?? KEYBOARD_PAN_STEP_PX);
  const step = options.shiftKey
    ? baseStep * KEYBOARD_PAN_SHIFT_MULTIPLIER
    : baseStep;

  switch (key) {
    case 'ArrowLeft':
      return { dx: -step, dy: 0 };
    case 'ArrowRight':
      return { dx: step, dy: 0 };
    case 'ArrowUp':
      return { dx: 0, dy: -step };
    case 'ArrowDown':
      return { dx: 0, dy: step };
    default:
      return null;
  }
}

type GridSceneSlice = Pick<
  RoomMapScene,
  'showGrid' | 'gridCols' | 'gridRows' | 'metersPerCell'
>;

export function createInitialBoardCursor(
  scene: Pick<RoomMapScene, 'showGrid' | 'gridCols' | 'gridRows'>,
  selectedTokenPos?: { x: number; y: number } | null,
): BoardCursor {
  const rawX = selectedTokenPos ? clampPercent(selectedTokenPos.x) : 50;
  const rawY = selectedTokenPos ? clampPercent(selectedTokenPos.y) : 50;
  const snapped = snapPercentToGrid(rawX, rawY, scene.gridCols, scene.gridRows);

  if (scene.showGrid) {
    return {
      x: snapped.x,
      y: snapped.y,
      col: snapped.col,
      row: snapped.row,
    };
  }

  return {
    x: rawX,
    y: rawY,
    col: snapped.col,
    row: snapped.row,
  };
}

export function moveBoardCursor(
  cursor: BoardCursor,
  key: string,
  options: { shiftKey?: boolean; ctrlKey?: boolean },
  scene: Pick<RoomMapScene, 'showGrid' | 'gridCols' | 'gridRows'>,
): BoardCursor | null {
  const safeCols = clampGridCols(scene.gridCols);
  const safeRows = clampGridRows(scene.gridRows);
  const multiplier = options.shiftKey ? 5 : 1;

  if (scene.showGrid) {
    let nextCol = cursor.col;
    let nextRow = cursor.row;

    switch (key) {
      case 'ArrowLeft':
        nextCol = Math.max(0, cursor.col - multiplier);
        break;
      case 'ArrowRight':
        nextCol = Math.min(safeCols - 1, cursor.col + multiplier);
        break;
      case 'ArrowUp':
        nextRow = Math.max(0, cursor.row - multiplier);
        break;
      case 'ArrowDown':
        nextRow = Math.min(safeRows - 1, cursor.row + multiplier);
        break;
      case 'Home':
        nextCol = 0;
        if (options.ctrlKey) nextRow = 0;
        break;
      case 'End':
        nextCol = safeCols - 1;
        if (options.ctrlKey) nextRow = safeRows - 1;
        break;
      default:
        return null;
    }

    const snapped = snapPercentToGrid(
      ((nextCol + 0.5) / safeCols) * 100,
      ((nextRow + 0.5) / safeRows) * 100,
      safeCols,
      safeRows,
    );
    return {
      x: snapped.x,
      y: snapped.y,
      col: snapped.col,
      row: snapped.row,
    };
  }

  const stepPct = 2 * multiplier;
  let nextX = cursor.x;
  let nextY = cursor.y;

  switch (key) {
    case 'ArrowLeft':
      nextX = clampPercent(cursor.x - stepPct);
      break;
    case 'ArrowRight':
      nextX = clampPercent(cursor.x + stepPct);
      break;
    case 'ArrowUp':
      nextY = clampPercent(cursor.y - stepPct);
      break;
    case 'ArrowDown':
      nextY = clampPercent(cursor.y + stepPct);
      break;
    case 'Home':
      nextX = 0;
      if (options.ctrlKey) nextY = 0;
      break;
    case 'End':
      nextX = 100;
      if (options.ctrlKey) nextY = 100;
      break;
    default:
      return null;
  }

  const snapped = snapPercentToGrid(nextX, nextY, safeCols, safeRows);
  return {
    x: nextX,
    y: nextY,
    col: snapped.col,
    row: snapped.row,
  };
}

export function stepTokenPositionByKey(
  pos: { x: number; y: number },
  key: string,
  shiftKey: boolean,
  scene: Pick<RoomMapScene, 'showGrid' | 'gridCols' | 'gridRows'>,
): BoardCursor | null {
  if (
    key !== 'ArrowLeft' &&
    key !== 'ArrowRight' &&
    key !== 'ArrowUp' &&
    key !== 'ArrowDown'
  ) {
    return null;
  }
  const start = createInitialBoardCursor(scene, pos);
  return moveBoardCursor(start, key, { shiftKey }, scene);
}

export function hasExceededRulerDragThreshold(
  startClientX: number,
  startClientY: number,
  currentClientX: number,
  currentClientY: number,
  thresholdPx: number = RULER_DRAG_THRESHOLD_PX,
): boolean {
  return (
    Math.hypot(currentClientX - startClientX, currentClientY - startClientY) >=
    thresholdPx
  );
}

export function computeRulerStats(
  ruler: RulerCoords | null,
  scene: Pick<GridSceneSlice, 'gridCols' | 'gridRows' | 'metersPerCell'>,
): { cells: string; meters: string } | null {
  if (!ruler) return null;
  const dxCells = ((ruler.x2 - ruler.x1) / 100) * scene.gridCols;
  const dyCells = ((ruler.y2 - ruler.y1) / 100) * scene.gridRows;
  const cells = Math.hypot(dxCells, dyCells);
  const meters = cells * scene.metersPerCell;
  return {
    cells: cells.toFixed(1),
    meters: meters.toFixed(1),
  };
}

export function formatRulerAnnouncement(
  ruler: RulerCoords,
  scene: GridSceneSlice,
  lang: AppLanguage = getLanguage(),
): string {
  const stats = computeRulerStats(ruler, scene);
  if (!stats) return '';
  const startLabel = formatCoordLabel(ruler.x1, ruler.y1, scene);
  const endLabel = formatCoordLabel(ruler.x2, ruler.y2, scene);
  return translate(
    'map.a11y.rulerAnnouncement',
    {
      cells: stats.cells,
      meters: stats.meters,
      start: startLabel,
      end: endLabel,
    },
    lang,
  );
}

export interface TokenAriaLabelParams {
  displayName: string;
  displayHp: number;
  displayMaxHp: number;
  displayWill?: number;
  displayMaxWill?: number;
  statuses: readonly string[];
  isLinked: boolean;
  isActiveTurn?: boolean;
  maskDetails: boolean;
  lang?: AppLanguage;
}

export function buildTokenAriaLabel({
  displayName,
  displayHp,
  displayMaxHp,
  displayWill,
  displayMaxWill,
  statuses,
  isLinked,
  isActiveTurn = false,
  maskDetails,
  lang = getLanguage(),
}: TokenAriaLabelParams): string {
  const parts: string[] = [displayName];

  if (!maskDetails) {
    parts.push(
      translate(
        'map.a11y.tokenHp',
        { current: displayHp, max: displayMaxHp },
        lang,
      ),
    );
    if (typeof displayMaxWill === 'number' && displayMaxWill > 0) {
      parts.push(
        translate(
          'map.a11y.tokenWill',
          {
            current: displayWill ?? displayMaxWill,
            max: displayMaxWill,
          },
          lang,
        ),
      );
    }
  }

  if (statuses.length > 0) {
    const localizedStatuses = statuses
      .map((code) => getLocalizedTokenStatusName(code, lang))
      .join(', ');
    parts.push(
      translate(
        'map.a11y.tokenStatuses',
        { statuses: localizedStatuses },
        lang,
      ),
    );
  }

  if (isLinked) {
    parts.push(translate('map.a11y.tokenLinked', undefined, lang));
  }

  if (isActiveTurn) {
    parts.push(translate('map.a11y.tokenActiveTurn', undefined, lang));
  }

  return parts.join(', ');
}

export interface ShortcutTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export function shouldHandleGlobalMapShortcut(params: {
  target: ShortcutTargetLike | null;
  activeTool: MapToolId;
  key: string;
  defaultPrevented: boolean;
}): boolean {
  const { target, activeTool, key, defaultPrevented } = params;
  if (defaultPrevented) return false;

  if (target) {
    const tag = (target.tagName ?? '').toUpperCase();
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    ) {
      return false;
    }

    if (target.closest?.('dialog')) {
      return false;
    }
  }

  if (key === 'Escape') {
    return true;
  }

  if (activeTool !== 'select') {
    return false;
  }

  if (target) {
    const tag = (target.tagName ?? '').toUpperCase();
    const role = target.getAttribute?.('role');
    if (
      tag === 'BUTTON' ||
      tag === 'A' ||
      role === 'button' ||
      role === 'application' ||
      role === 'region' ||
      Boolean(target.closest?.('button, a, aside, [role="toolbar"], [role="application"]'))
    ) {
      return false;
    }
  }

  return true;
}
