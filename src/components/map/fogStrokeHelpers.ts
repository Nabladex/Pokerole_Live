export type FogBrushMode = 'cover' | 'reveal';

export interface FogStrokeState {
  pointerId: number;
  mode: FogBrushMode;
  keys: Set<string>;
}

export interface FogPreviewState {
  mode: FogBrushMode;
  keys: string[];
}

export interface FogStrokePatch {
  addKeys: string[];
  removeKeys: string[];
  fogEnabled?: boolean;
}

export function createFogStroke(
  pointerId: number,
  mode: FogBrushMode,
  key: string,
): FogStrokeState {
  return {
    pointerId,
    mode,
    keys: new Set([key]),
  };
}

export function addFogStrokeCell(
  stroke: FogStrokeState | null,
  pointerId: number,
  key: string,
): boolean {
  if (!stroke || stroke.pointerId !== pointerId || stroke.keys.has(key)) {
    return false;
  }
  stroke.keys.add(key);
  return true;
}

export function forEachEffectiveFogCell(
  baseFogSet: ReadonlySet<string>,
  stroke: Pick<FogStrokeState, 'mode' | 'keys'> | null,
  visitor: (key: string) => void,
): void {
  const isReveal = stroke?.mode === 'reveal' && stroke.keys.size > 0;
  for (const key of baseFogSet) {
    if (isReveal && stroke.keys.has(key)) continue;
    visitor(key);
  }
  if (stroke?.mode === 'cover' && stroke.keys.size > 0) {
    for (const key of stroke.keys) {
      if (baseFogSet.has(key)) continue;
      visitor(key);
    }
  }
}

export function startFogStroke(
  pointerId: number,
  mode: FogBrushMode,
  key: string,
): { stroke: FogStrokeState; preview: FogPreviewState } {
  return {
    stroke: createFogStroke(pointerId, mode, key),
    preview: {
      mode,
      keys: [key],
    },
  };
}

export function appendFogStrokeCell(
  stroke: FogStrokeState | null,
  pointerId: number,
  key: string,
): { added: boolean; preview: FogPreviewState | null } {
  if (!stroke || stroke.pointerId !== pointerId || stroke.keys.has(key)) {
    return { added: false, preview: null };
  }
  stroke.keys.add(key);
  return {
    added: true,
    preview: {
      mode: stroke.mode,
      keys: Array.from(stroke.keys),
    },
  };
}

export function applyFogPreviewToSet(
  baseFogSet: ReadonlySet<string>,
  preview: FogPreviewState | null,
): ReadonlySet<string> {
  if (!preview || preview.keys.length === 0) return baseFogSet;
  const next = new Set(baseFogSet);
  for (const key of preview.keys) {
    if (preview.mode === 'cover') {
      next.add(key);
    } else {
      next.delete(key);
    }
  }
  return next;
}

/**
 * Computes the minimal fog patch for a finished stroke against the current
 * scene fog state. Returns null when the stroke is a no-op (no cells change
 * and fogEnabled does not need to be turned on).
 */
export function finalizeFogStrokePatch(
  stroke: Pick<FogStrokeState, 'mode' | 'keys'> | null,
  baseFogSet: ReadonlySet<string>,
  sceneFogEnabled: boolean,
): FogStrokePatch | null {
  if (!stroke || stroke.keys.size === 0) return null;

  if (stroke.mode === 'cover') {
    const addKeys: string[] = [];
    for (const key of stroke.keys) {
      if (!baseFogSet.has(key)) {
        addKeys.push(key);
      }
    }
    if (addKeys.length === 0 && sceneFogEnabled) {
      return null;
    }
    return {
      addKeys,
      removeKeys: [],
      fogEnabled: true,
    };
  }

  const removeKeys: string[] = [];
  for (const key of stroke.keys) {
    if (baseFogSet.has(key)) {
      removeKeys.push(key);
    }
  }
  if (removeKeys.length === 0) {
    return null;
  }
  return {
    addKeys: [],
    removeKeys,
    ...(sceneFogEnabled ? { fogEnabled: true } : {}),
  };
}

export interface DrawFogCanvasParams {
  ctx: CanvasRenderingContext2D;
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  gridCols: number;
  gridRows: number;
  isMaster: boolean;
  baseFogSet: ReadonlySet<string>;
  fogEnabled: boolean;
  stroke: Pick<FogStrokeState, 'mode' | 'keys'> | null;
}

const PLAYER_FOG_FILL = '#1C1C1B';
const MASTER_FOG_FILL = 'rgba(35, 35, 35, 0.42)';
const MASTER_FOG_STROKE = 'rgba(249, 234, 199, 0.35)';
const MASTER_FOG_DASH: readonly number[] = [4, 3];

export function drawFogCanvas({
  ctx,
  cssWidth,
  cssHeight,
  dpr,
  gridCols,
  gridRows,
  isMaster,
  baseFogSet,
  fogEnabled,
  stroke,
}: DrawFogCanvasParams): number {
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const hasCoverStroke = Boolean(
    stroke && stroke.mode === 'cover' && stroke.keys.size > 0,
  );
  if (
    (!fogEnabled && !hasCoverStroke) ||
    gridCols <= 0 ||
    gridRows <= 0 ||
    cssWidth <= 0 ||
    cssHeight <= 0
  ) {
    return 0;
  }

  const safeDpr = dpr > 0 ? dpr : 1;
  const cellW = cssWidth / gridCols;
  const cellH = cssHeight / gridRows;

  ctx.save();
  ctx.fillStyle = isMaster ? MASTER_FOG_FILL : PLAYER_FOG_FILL;
  if (isMaster) {
    ctx.strokeStyle = MASTER_FOG_STROKE;
    ctx.lineWidth = 1;
    ctx.setLineDash([...MASTER_FOG_DASH]);
  }

  let drawnCount = 0;
  forEachEffectiveFogCell(baseFogSet, stroke, (key) => {
    const sep = key.indexOf('_');
    if (sep <= 0) return;
    const col = Number(key.slice(0, sep));
    const row = Number(key.slice(sep + 1));
    if (
      !Number.isFinite(col) ||
      !Number.isFinite(row) ||
      col < 0 ||
      row < 0 ||
      col >= gridCols ||
      row >= gridRows
    ) {
      return;
    }

    const x0 = Math.round(col * cellW * safeDpr) / safeDpr;
    const y0 = Math.round(row * cellH * safeDpr) / safeDpr;
    const x1 = Math.round((col + 1) * cellW * safeDpr) / safeDpr;
    const y1 = Math.round((row + 1) * cellH * safeDpr) / safeDpr;
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return;

    ctx.fillRect(x0, y0, w, h);
    if (isMaster && w > 1 && h > 1) {
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    }
    drawnCount++;
  });

  ctx.restore();
  return drawnCount;
}

export function shouldResetFogStrokeOnToolOrRoleChange(
  activeTool: string,
  isMaster: boolean,
  fogEnabled = true,
): boolean {
  return activeTool !== 'fog' || !isMaster || !fogEnabled;
}
