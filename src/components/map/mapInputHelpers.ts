import type { MapToolId } from './MapCanvas';
import type { RulerPhase } from './mapAccessibilityHelpers';

export const MAP_ZOOM_MIN = 0.75;
export const MAP_ZOOM_MAX = 2.5;
const MAP_ZOOM_STEP = 0.25;

export function computeNextZoom(currentZoom: number, deltaY: number): number {
  const delta = deltaY < 0 ? MAP_ZOOM_STEP : -MAP_ZOOM_STEP;
  return Math.max(
    MAP_ZOOM_MIN,
    Math.min(MAP_ZOOM_MAX, Number((currentZoom + delta).toFixed(2))),
  );
}

export function shouldPreventViewportContextMenu(params: {
  zoom: number;
  isPanActive: boolean;
  hasActivePan: boolean;
  suppressContextMenu: boolean;
}): boolean {
  return (
    params.zoom > 1 ||
    params.isPanActive ||
    params.hasActivePan ||
    params.suppressContextMenu
  );
}

export interface SpacePanTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
  matches?: (selector: string) => boolean;
}

export function isElementFocusVisible(target: SpacePanTargetLike): boolean {
  if (typeof target.matches !== 'function') return false;
  try {
    return target.matches(':focus-visible');
  } catch {
    return false;
  }
}

export function shouldActivateSpacePan(
  target: SpacePanTargetLike | null,
  boardEl: unknown,
  pointerFocusedEl: unknown = null,
): boolean {
  if (!target) return true;
  const tag = (target.tagName ?? '').toUpperCase();
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable ||
    target === boardEl ||
    target.getAttribute?.('role') === 'application'
  ) {
    return false;
  }

  if (tag === 'BUTTON') {
    if (pointerFocusedEl !== null && target === pointerFocusedEl) {
      return true;
    }
    return !isElementFocusVisible(target);
  }

  if (target.closest?.('[role="application"]')) {
    return false;
  }

  return true;
}

export function shouldMapEntityCapturePointer(params: {
  activeTool: MapToolId;
  isPanActive: boolean;
  button?: number;
}): boolean {
  if (params.activeTool !== 'select' || params.isPanActive) {
    return false;
  }
  if (params.button !== undefined && params.button !== 0) {
    return false;
  }
  return true;
}

export function shouldTokenUseTouchNone(params: {
  canMove: boolean;
  activeTool: MapToolId;
  isPanActive: boolean;
  isDragging: boolean;
}): boolean {
  return (
    params.isDragging ||
    (params.canMove && params.activeTool === 'select' && !params.isPanActive)
  );
}

export function shouldUpdateRulerOnPointerMove(params: {
  activeTool: MapToolId;
  activeRulerPhase: RulerPhase;
  hasActiveRuler: boolean;
  activePointerId: number | null;
  eventPointerId: number;
}): boolean {
  if (params.activeTool !== 'ruler' || !params.hasActiveRuler) {
    return false;
  }
  if (params.activeRulerPhase === 'anchored') {
    return true;
  }
  if (params.activeRulerPhase === 'dragging') {
    return (
      params.activePointerId !== null &&
      params.activePointerId === params.eventPointerId
    );
  }
  return false;
}

export function isMasterOnlyMapTool(tool: MapToolId): boolean {
  return tool === 'terrain' || tool === 'fog' || tool === 'hotspot';
}

export function sanitizeActiveMapTool(
  tool: MapToolId,
  options: { isMaster: boolean; fogEnabled: boolean },
): MapToolId {
  if (!options.isMaster && isMasterOnlyMapTool(tool)) {
    return 'select';
  }
  if (tool === 'fog' && !options.fogEnabled) {
    return 'select';
  }
  return tool;
}
