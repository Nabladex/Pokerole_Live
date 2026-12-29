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

export function startFogStroke(
  pointerId: number,
  mode: FogBrushMode,
  key: string,
): { stroke: FogStrokeState; preview: FogPreviewState } {
  return {
    stroke: {
      pointerId,
      mode,
      keys: new Set([key]),
    },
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

export function shouldResetFogStrokeOnToolOrRoleChange(
  activeTool: string,
  isMaster: boolean,
  fogEnabled = true,
): boolean {
  return activeTool !== 'fog' || !isMaster || !fogEnabled;
}
