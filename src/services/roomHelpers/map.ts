import type { ItemCategory } from '../../types';
import type {
  MapBackgroundKind,
  MapHotspot,
  MapHotspotActionKind,
  MapMode,
  MapPing,
  MapPresetId,
  MapToken,
  MapTokenAffiliation,
  MapTokenKind,
  RoomMapAssetDocument,
  RoomMapScene,
  RoomMapSceneSecrets,
  RoomMapSecretsDocument,
  RoomMapState,
  TerrainTileKind,
} from '../../types/map';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  MAX_MAP_ASSET_DATA_URL_BYTES,
  MAX_MAP_IMAGE_DATA_URL_BYTES,
  estimateDataUrlBytes,
  extractDataUrlContentType,
  sanitizeImageUrl,
} from '../../utils/mapImage';
import { getOwnRecordValue } from '../../utils/recordGuards';
import {
  MAX_COMBAT_ROUND,
  MAX_INITIATIVE_VALUE,
  MAX_MAP_TOKEN_HP,
  MAX_MAP_TOKEN_WILL,
  MIN_INITIATIVE_VALUE,
} from './numericGuards';
import { isSafeRecordKey } from './shared';

const SAFE_MAP_ASSET_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const DANGEROUS_ASSET_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const MAX_PLAYER_MAP_TOKENS_PER_SCENE = 12;
export const MAX_MAP_TOKENS_PER_SCENE = 80;
export const MAX_MAP_TOKEN_ID_LENGTH = 128;
export const MAX_MAP_TOKEN_NAME_LENGTH = 80;
export const MAX_MAP_TOKEN_OWNER_ID_LENGTH = 128;
export const MAX_MAP_TOKEN_OWNER_NAME_LENGTH = 80;
export const MAX_MAP_TOKEN_LINK_ID_LENGTH = 128;
export const MAX_MAP_TOKEN_TYPE_LENGTH = 32;
export const MAX_MAP_TOKEN_AVATAR_TEXT_LENGTH = 32;
export const MAX_MAP_TOKEN_COLOR_LENGTH = 32;
export const MAX_MAP_TOKEN_NOTES_LENGTH = 500;
export const MAX_MAP_TOKEN_STATUSES = 12;
export const MAX_MAP_TOKEN_STATUS_LENGTH = 32;
export const MAX_MAP_PING_ID_LENGTH = 128;
export const MAX_MAP_PING_MAP_ID_LENGTH = 128;
export const MAX_MAP_PING_SENDER_NAME_LENGTH = 80;
export const MAX_MAP_PING_COLOR_LENGTH = 32;

function clampNonEmptyString(
  value: unknown,
  maxLength: number,
  options?: { trim?: boolean },
): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = options?.trim ? value.trim() : value;
  if (!normalized) return undefined;
  const sliced = normalized.slice(0, maxLength);
  return options?.trim ? sliced.trim() || undefined : sliced || undefined;
}

export function checkMapSceneTokenCap(
  scene: Pick<RoomMapScene, 'tokens'>,
  options: {
    isExistingToken: boolean;
    actorRole?: 'master' | 'player';
    ownerPlayerId?: string | null;
  },
): string | null {
  if (options.isExistingToken) {
    return null;
  }
  if (scene.tokens.length >= MAX_MAP_TOKENS_PER_SCENE) {
    return `Limite massimo di ${MAX_MAP_TOKENS_PER_SCENE} token per scena raggiunto.`;
  }
  if (options.actorRole === 'player' && options.ownerPlayerId) {
    const ownedCount = scene.tokens.filter(
      (t) => t.ownerPlayerId === options.ownerPlayerId,
    ).length;
    if (ownedCount >= MAX_PLAYER_MAP_TOKENS_PER_SCENE) {
      return `Limite massimo di ${MAX_PLAYER_MAP_TOKENS_PER_SCENE} token per giocatore in questa scena raggiunto.`;
    }
  }
  return null;
}

export function isValidMapAssetId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    SAFE_MAP_ASSET_ID_RE.test(value) &&
    !DANGEROUS_ASSET_KEYS.has(value)
  );
}

export function generateMapAssetId(sceneId?: string): string {
  const cleanScene =
    typeof sceneId === 'string'
      ? sceneId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24)
      : '';
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const candidate = cleanScene
    ? `asset_${cleanScene}_${suffix}`
    : `asset_${suffix}`;
  return candidate.slice(0, 128);
}

export function normalizeRoomMapAsset(
  raw: unknown,
  expectedAssetId?: string,
): RoomMapAssetDocument | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rawAssetId =
    typeof obj.assetId === 'string' && obj.assetId.trim()
      ? obj.assetId.trim()
      : expectedAssetId;
  if (!isValidMapAssetId(rawAssetId)) return null;
  if (expectedAssetId && rawAssetId !== expectedAssetId) return null;

  const sceneId =
    typeof obj.sceneId === 'string' && obj.sceneId.trim()
      ? obj.sceneId.trim().slice(0, 128)
      : '';
  if (!sceneId) return null;

  const sanitizedDataUrl = sanitizeImageUrl(obj.dataUrl, {
    allowExternalHttps: false,
    maxDataUrlBytes: MAX_MAP_ASSET_DATA_URL_BYTES,
  });
  if (!sanitizedDataUrl) return null;

  const detectedContentType = extractDataUrlContentType(sanitizedDataUrl);
  if (!detectedContentType) return null;
  const contentType =
    typeof obj.contentType === 'string' && obj.contentType === detectedContentType
      ? obj.contentType
      : detectedContentType;

  const byteSize = estimateDataUrlBytes(sanitizedDataUrl);
  const updatedAt =
    typeof obj.updatedAt === 'number' &&
    Number.isFinite(obj.updatedAt) &&
    obj.updatedAt >= 0
      ? obj.updatedAt
      : 0;

  return {
    assetId: rawAssetId,
    sceneId,
    dataUrl: sanitizedDataUrl,
    contentType,
    byteSize,
    updatedAt,
  };
}

const VALID_MAP_MODES = new Set<MapMode>(['exploration', 'tactical']);
const VALID_BG_KINDS = new Set<MapBackgroundKind>(['preset', 'image']);
const VALID_PRESETS = new Set<MapPresetId>([
  'emerald-clearing',
  'summer-resort-town',
  'battlefield-village',
  'blank-grid',
]);
const VALID_TERRAIN = new Set<TerrainTileKind>([
  'tree',
  'rock',
  'water',
  'tall-grass',
  'wall',
]);
const VALID_AFFILIATIONS = new Set<MapTokenAffiliation>([
  'ally',
  'wild',
  'enemy',
  'npc',
]);
const VALID_TOKEN_KINDS = new Set<MapTokenKind>([
  'pokemon',
  'trainer',
  'npc',
  'marker',
]);
const VALID_HOTSPOT_KINDS = new Set<MapHotspotActionKind>([
  'shop',
  'map_link',
  'arena',
  'pokecenter',
  'skill_check',
  'info',
  'npc',
]);

export function generateMapEntityId(prefix: string): string {
  const partA = Date.now().toString(36);
  const partB = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${partA}_${partB}`;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Number(value.toFixed(2))));
}

export function clampGridCols(value: number): number {
  if (!Number.isFinite(value)) return 12;
  return Math.max(4, Math.min(32, Math.round(value)));
}

export function clampGridRows(value: number): number {
  if (!Number.isFinite(value)) return 8;
  return Math.max(4, Math.min(24, Math.round(value)));
}

export function columnIndexToLabel(col: number): string {
  if (!Number.isFinite(col) || col < 0) return 'A';
  let n = Math.floor(col);
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export function cellKey(col: number, row: number): string {
  const safeCol = Number.isFinite(col) ? Math.max(0, Math.floor(col)) : 0;
  const safeRow = Number.isFinite(row) ? Math.max(0, Math.floor(row)) : 0;
  return `${safeCol}_${safeRow}`;
}

function isCellInBounds(
  col: number,
  row: number,
  gridCols: number,
  gridRows: number,
): boolean {
  if (!Number.isFinite(col) || !Number.isFinite(row)) return false;
  const c = Math.floor(col);
  const r = Math.floor(row);
  return c >= 0 && c < gridCols && r >= 0 && r < gridRows;
}

function isValidCellKeyInBounds(
  key: unknown,
  gridCols: number,
  gridRows: number,
): key is string {
  if (typeof key !== 'string' || !/^\d+_\d+$/.test(key)) return false;
  const sep = key.indexOf('_');
  const col = Number(key.slice(0, sep));
  const row = Number(key.slice(sep + 1));
  return (
    Number.isSafeInteger(col) &&
    Number.isSafeInteger(row) &&
    col >= 0 &&
    col < gridCols &&
    row >= 0 &&
    row < gridRows
  );
}

export function snapPercentToGrid(
  x: number,
  y: number,
  cols: number,
  rows: number,
): { x: number; y: number; col: number; row: number; label: string } {
  const safeCols = clampGridCols(cols);
  const safeRows = clampGridRows(rows);
  const clampedX = clampPercent(x);
  const clampedY = clampPercent(y);
  const col = Math.min(
    safeCols - 1,
    Math.max(0, Math.floor((clampedX / 100) * safeCols)),
  );
  const row = Math.min(
    safeRows - 1,
    Math.max(0, Math.floor((clampedY / 100) * safeRows)),
  );
  return {
    x: Number((((col + 0.5) / safeCols) * 100).toFixed(2)),
    y: Number((((row + 0.5) / safeRows) * 100).toFixed(2)),
    col,
    row,
    label: `${columnIndexToLabel(col)}${row + 1}`,
  };
}

export function formatCoordLabel(
  x: number,
  y: number,
  scene: Pick<RoomMapScene, 'showGrid' | 'gridCols' | 'gridRows'>,
): string {
  if (scene.showGrid) {
    return snapPercentToGrid(x, y, scene.gridCols, scene.gridRows).label;
  }
  return `${Math.round(clampPercent(x))}%, ${Math.round(clampPercent(y))}%`;
}

export function findSpreadTokenPosition(
  scene: Pick<RoomMapScene, 'tokens' | 'gridCols' | 'gridRows' | 'snapToGrid'>,
  affiliation: MapTokenAffiliation,
  extraOccupied: ReadonlyArray<Pick<MapToken, 'x' | 'y'>> = [],
): { x: number; y: number } {
  const cols = clampGridCols(scene.gridCols);
  const rows = clampGridRows(scene.gridRows);
  const occupiedCells = new Set<string>();

  for (const token of scene.tokens) {
    const snapped = snapPercentToGrid(token.x, token.y, cols, rows);
    occupiedCells.add(cellKey(snapped.col, snapped.row));
  }
  for (const pos of extraOccupied) {
    const snapped = snapPercentToGrid(pos.x, pos.y, cols, rows);
    occupiedCells.add(cellKey(snapped.col, snapped.row));
  }

  const isAllySide = affiliation === 'ally';
  const isEnemySide = affiliation === 'wild' || affiliation === 'enemy';
  const anchorCol = isAllySide
    ? Math.max(0, Math.min(cols - 1, Math.floor(cols * 0.25)))
    : isEnemySide
      ? Math.max(0, Math.min(cols - 1, Math.floor(cols * 0.75)))
      : Math.max(0, Math.min(cols - 1, Math.floor(cols * 0.5)));
  const anchorRow = Math.max(0, Math.min(rows - 1, Math.floor(rows / 2)));

  const candidates: Array<{ col: number; row: number; distSq: number }> = [];
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      const dc = col - anchorCol;
      const dr = row - anchorRow;
      candidates.push({ col, row, distSq: dc * dc + dr * dr });
    }
  }

  candidates.sort((a, b) => {
    if (a.distSq !== b.distSq) return a.distSq - b.distSq;
    if (isAllySide && a.col !== b.col) return a.col - b.col;
    if (isEnemySide && a.col !== b.col) return b.col - a.col;
    const rowDistA = Math.abs(a.row - anchorRow);
    const rowDistB = Math.abs(b.row - anchorRow);
    if (rowDistA !== rowDistB) return rowDistA - rowDistB;
    if (a.row !== b.row) return a.row - b.row;
    return a.col - b.col;
  });

  for (const candidate of candidates) {
    if (!occupiedCells.has(cellKey(candidate.col, candidate.row))) {
      return {
        x: Number((((candidate.col + 0.5) / cols) * 100).toFixed(2)),
        y: Number((((candidate.row + 0.5) / rows) * 100).toFixed(2)),
      };
    }
  }

  // Fallback deterministico quando tutte le celle della griglia risultano occupate
  const totalCount = scene.tokens.length + extraOccupied.length;
  const baseX = ((anchorCol + 0.5) / cols) * 100;
  const baseY = ((anchorRow + 0.5) / rows) * 100;
  const offsetIndex = totalCount % 9;
  const dx = ((offsetIndex % 3) - 1) * 3.5;
  const dy = (Math.floor(offsetIndex / 3) - 1) * 3.5;
  return {
    x: clampPercent(Math.max(5, Math.min(95, baseX + dx))),
    y: clampPercent(Math.max(5, Math.min(95, baseY + dy))),
  };
}

export function createDefaultRoomMapState(
  now: number = Date.now(),
): RoomMapState {
  const borgoEstivo: RoomMapScene = {
    id: 'map_borgo_estivo',
    name: 'Borgo Estivo',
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
    hotspots: [
      {
        id: 'hs_borgo_piazza',
        label: 'Piazza Centrale',
        kind: 'info',
        x: 24,
        y: 38,
        description:
          'Il cuore del borgo estivo: rotonda in pietra circondata da alberi e botteghe stagionali. Da qui partono le strade verso nord, sud e il ponte orientale.',
      },
      {
        id: 'hs_borgo_bar',
        label: 'Bar / Club',
        kind: 'shop',
        x: 13,
        y: 35,
        shopTitle: 'Bar / Club del Borgo',
        shopCategory: 'drink',
        description:
          'Locale affacciato sulla piazza dove rifocillarsi, ascoltare voci sui Pokémon locali e acquistare bevande o scorte da viaggio.',
      },
      {
        id: 'hs_borgo_sacrario',
        label: 'Sacrario',
        kind: 'skill_check',
        x: 78,
        y: 16,
        skillAttribute: 'insight',
        skillName: 'lore',
        description:
          'Un antico sacrario affacciato sulla scogliera orientale. Qualcuno dice che di notte si senta un’eco misteriosa provenire dall’altare.',
      },
      {
        id: 'hs_borgo_lab',
        label: 'Lab. Idrografico',
        kind: 'info',
        x: 80,
        y: 59,
        description:
          'Centro di ricerca sulle maree e sui corsi d’acqua della costa. La cupola circolare ospita vasche di osservazione e strumenti di misura.',
      },
      {
        id: 'hs_borgo_nord',
        label: 'Sentiero Nord → Bosco',
        kind: 'map_link',
        x: 26,
        y: 14,
        targetMapId: 'map_bosco_smeraldo',
        description:
          'Il sentiero risale oltre le ultime case fino alla radura ombrosa del Bosco Smeraldo.',
      },
      {
        id: 'hs_borgo_sud',
        label: 'Strada Sud → Villaggio',
        kind: 'map_link',
        x: 41,
        y: 84,
        targetMapId: 'map_villaggio_lotta',
        description:
          'La strada costiera conduce a sud, attraverso le villette estive, fino al Villaggio del Campo Lotta.',
      },
    ],
    updatedAt: now,
  };

  const villaggioLotta: RoomMapScene = {
    id: 'map_villaggio_lotta',
    name: 'Villaggio del Campo Lotta',
    mode: 'exploration',
    backgroundKind: 'preset',
    presetId: 'battlefield-village',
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
    hotspots: [
      {
        id: 'hs_vill_piazza',
        label: 'Piazza & Emporio',
        kind: 'shop',
        x: 40,
        y: 54,
        shopTitle: 'Emporio del Villaggio',
        shopCategory: 'all',
        description:
          'La piazzetta triangolare al centro del villaggio. Qui gli allenatori si incontrano e fanno scorta di Poké Ball, pozioni e strumenti.',
      },
      {
        id: 'hs_vill_campo',
        label: 'Campo di Lotta',
        kind: 'arena',
        x: 69,
        y: 44,
        description:
          'Arena all’aperto delimitata da boschetti e staccionate. Ideale per sfide ufficiali, allenamenti o tornei locali.',
      },
      {
        id: 'hs_vill_nord',
        label: 'Strada Nord → Borgo Estivo',
        kind: 'map_link',
        x: 39,
        y: 22,
        targetMapId: 'map_borgo_estivo',
        description:
          'Risali la strada principale verso il Borgo Estivo sul promontorio.',
      },
      {
        id: 'hs_vill_est',
        label: 'Sentiero Est → Radura Tattica',
        kind: 'map_link',
        x: 86,
        y: 28,
        targetMapId: 'map_bosco_smeraldo',
        description:
          'Una pista erbosa oltre il campo di lotta porta direttamente alla radura tattica nel bosco.',
      },
    ],
    updatedAt: now,
  };

  const boscoSmeraldo: RoomMapScene = {
    id: 'map_bosco_smeraldo',
    name: 'Bosco Smeraldo — Radura',
    mode: 'tactical',
    backgroundKind: 'preset',
    presetId: 'emerald-clearing',
    aspectRatio: 1.5,
    showGrid: true,
    snapToGrid: true,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    terrain: {
      '1_1': 'tree',
      '2_1': 'tree',
      '1_2': 'tree',
      '10_1': 'tree',
      '11_1': 'tree',
      '11_2': 'tree',
      '2_6': 'tree',
      '3_6': 'tree',
      '4_3': 'rock',
      '5_3': 'rock',
      '10_6': 'rock',
      '7_5': 'water',
      '8_5': 'water',
      '8_6': 'water',
    },
    fogEnabled: false,
    fogCells: [],
    tokens: [],
    hotspots: [
      {
        id: 'hs_bosco_uscita',
        label: 'Ritorna al Borgo Estivo',
        kind: 'map_link',
        x: 4,
        y: 44,
        targetMapId: 'map_borgo_estivo',
        description: 'Sentiero che riporta verso il Borgo Estivo.',
      },
    ],
    updatedAt: now,
  };

  return {
    activeMapId: borgoEstivo.id,
    maps: [borgoEstivo, villaggioLotta, boscoSmeraldo],
    activeTurnTokenId: null,
    round: 1,
    ping: null,
    updatedAt: now,
  };
}

export function normalizeToken(raw: unknown): MapToken | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id =
    clampNonEmptyString(obj.id, MAX_MAP_TOKEN_ID_LENGTH, { trim: true }) ?? '';
  const name =
    clampNonEmptyString(obj.name, MAX_MAP_TOKEN_NAME_LENGTH, { trim: true }) ??
    '';
  if (!id || !name) return null;

  const kind: MapTokenKind =
    typeof obj.kind === 'string' && VALID_TOKEN_KINDS.has(obj.kind as MapTokenKind)
      ? (obj.kind as MapTokenKind)
      : 'marker';
  const affiliation: MapTokenAffiliation =
    typeof obj.affiliation === 'string' &&
    VALID_AFFILIATIONS.has(obj.affiliation as MapTokenAffiliation)
      ? (obj.affiliation as MapTokenAffiliation)
      : 'ally';
  const maxHp =
    typeof obj.maxHp === 'number' && Number.isFinite(obj.maxHp)
      ? Math.max(1, Math.min(MAX_MAP_TOKEN_HP, Math.round(obj.maxHp)))
      : 6;
  const currentHp =
    typeof obj.currentHp === 'number' && Number.isFinite(obj.currentHp)
      ? Math.max(0, Math.min(maxHp, Math.round(obj.currentHp)))
      : maxHp;
  const maxWill =
    typeof obj.maxWill === 'number' &&
    Number.isFinite(obj.maxWill) &&
    obj.maxWill > 0
      ? Math.max(1, Math.min(MAX_MAP_TOKEN_WILL, Math.round(obj.maxWill)))
      : undefined;
  const statuses = Array.isArray(obj.statuses)
    ? obj.statuses
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, MAX_MAP_TOKEN_STATUSES)
        .map((s) => s.trim().slice(0, MAX_MAP_TOKEN_STATUS_LENGTH).trim())
        .filter((s) => s.length > 0)
    : [];

  const sanitizedCustomImageUrl = sanitizeImageUrl(obj.customImageUrl, {
    allowExternalHttps: false,
    maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
  });

  const ownerPlayerId = clampNonEmptyString(
    obj.ownerPlayerId,
    MAX_MAP_TOKEN_OWNER_ID_LENGTH,
  );
  const ownerName = clampNonEmptyString(
    obj.ownerName,
    MAX_MAP_TOKEN_OWNER_NAME_LENGTH,
  );
  const linkedPokemonRefId = clampNonEmptyString(
    obj.linkedPokemonRefId,
    MAX_MAP_TOKEN_LINK_ID_LENGTH,
  );
  const linkedTrainerPlayerId = clampNonEmptyString(
    obj.linkedTrainerPlayerId,
    MAX_MAP_TOKEN_LINK_ID_LENGTH,
  );
  const linkedNpcId = clampNonEmptyString(
    obj.linkedNpcId,
    MAX_MAP_TOKEN_LINK_ID_LENGTH,
  );
  const speciesId = clampNonEmptyString(
    obj.speciesId,
    MAX_MAP_TOKEN_LINK_ID_LENGTH,
  );
  const typePrimary = clampNonEmptyString(
    obj.typePrimary,
    MAX_MAP_TOKEN_TYPE_LENGTH,
  );
  const avatarText = clampNonEmptyString(
    obj.avatarText,
    MAX_MAP_TOKEN_AVATAR_TEXT_LENGTH,
  );
  const color = clampNonEmptyString(obj.color, MAX_MAP_TOKEN_COLOR_LENGTH);
  const auraColor = clampNonEmptyString(
    obj.auraColor,
    MAX_MAP_TOKEN_COLOR_LENGTH,
    { trim: true },
  );
  const notes = clampNonEmptyString(obj.notes, MAX_MAP_TOKEN_NOTES_LENGTH);

  return {
    id,
    kind,
    name,
    affiliation,
    ...(ownerPlayerId ? { ownerPlayerId } : {}),
    ...(ownerName ? { ownerName } : {}),
    ...(linkedPokemonRefId ? { linkedPokemonRefId } : {}),
    ...(linkedTrainerPlayerId ? { linkedTrainerPlayerId } : {}),
    ...(linkedNpcId ? { linkedNpcId } : {}),
    ...(sanitizedCustomImageUrl
      ? { customImageUrl: sanitizedCustomImageUrl }
      : {}),
    ...(speciesId ? { speciesId } : {}),
    ...(typePrimary ? { typePrimary } : {}),
    ...(avatarText ? { avatarText } : {}),
    ...(color ? { color } : {}),
    x: clampPercent(typeof obj.x === 'number' ? obj.x : 50),
    y: clampPercent(typeof obj.y === 'number' ? obj.y : 50),
    size:
      typeof obj.size === 'number' && Number.isFinite(obj.size)
        ? Math.max(0.6, Math.min(3, Number(obj.size.toFixed(2))))
        : 1,
    currentHp,
    maxHp,
    ...(maxWill !== undefined
      ? {
          maxWill,
          currentWill:
            typeof obj.currentWill === 'number' && Number.isFinite(obj.currentWill)
              ? Math.max(0, Math.min(maxWill, Math.round(obj.currentWill)))
              : maxWill,
        }
      : {}),
    movementCells:
      typeof obj.movementCells === 'number' && Number.isFinite(obj.movementCells)
        ? Math.max(1, Math.min(20, Math.round(obj.movementCells)))
        : 4,
    initiative:
      typeof obj.initiative === 'number' && Number.isFinite(obj.initiative)
        ? Math.max(
            MIN_INITIATIVE_VALUE,
            Math.min(MAX_INITIATIVE_VALUE, Math.round(obj.initiative)),
          )
        : 10,
    statuses,
    ...(typeof obj.auraRadiusCells === 'number' &&
    Number.isFinite(obj.auraRadiusCells) &&
    obj.auraRadiusCells > 0
      ? {
          auraRadiusCells: Math.min(10, Math.max(0.5, Number(obj.auraRadiusCells.toFixed(1)))),
        }
      : {}),
    ...(auraColor ? { auraColor } : {}),
    ...(obj.hiddenFromPlayers === true ? { hiddenFromPlayers: true } : {}),
    ...(notes ? { notes } : {}),
  };
}

function normalizeHotspot(raw: unknown): MapHotspot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const label =
    typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : '';
  if (!id || !label) return null;

  const kind: MapHotspotActionKind =
    typeof obj.kind === 'string' &&
    VALID_HOTSPOT_KINDS.has(obj.kind as MapHotspotActionKind)
      ? (obj.kind as MapHotspotActionKind)
      : 'info';

  return {
    id,
    label,
    kind,
    x: clampPercent(typeof obj.x === 'number' ? obj.x : 50),
    y: clampPercent(typeof obj.y === 'number' ? obj.y : 50),
    ...(typeof obj.description === 'string' && obj.description
      ? { description: obj.description }
      : {}),
    ...(typeof obj.gmNotes === 'string' && obj.gmNotes
      ? { gmNotes: obj.gmNotes }
      : {}),
    ...(typeof obj.targetMapId === 'string' && obj.targetMapId
      ? { targetMapId: obj.targetMapId }
      : {}),
    ...(typeof obj.shopTitle === 'string' && obj.shopTitle
      ? { shopTitle: obj.shopTitle }
      : {}),
    ...(typeof obj.shopCategory === 'string' && obj.shopCategory
      ? { shopCategory: obj.shopCategory as ItemCategory | 'all' }
      : {}),
    ...(typeof obj.skillAttribute === 'string' && obj.skillAttribute
      ? { skillAttribute: obj.skillAttribute }
      : {}),
    ...(typeof obj.skillName === 'string' && obj.skillName
      ? { skillName: obj.skillName }
      : {}),
    ...(typeof obj.npcId === 'string' && obj.npcId ? { npcId: obj.npcId } : {}),
    ...(obj.hiddenFromPlayers === true ? { hiddenFromPlayers: true } : {}),
  };
}

function normalizeScene(raw: unknown): RoomMapScene | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const name =
    typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
  if (!id || !name) return null;

  const mode: MapMode =
    typeof obj.mode === 'string' && VALID_MAP_MODES.has(obj.mode as MapMode)
      ? (obj.mode as MapMode)
      : 'exploration';
  const backgroundKind: MapBackgroundKind =
    typeof obj.backgroundKind === 'string' &&
    VALID_BG_KINDS.has(obj.backgroundKind as MapBackgroundKind)
      ? (obj.backgroundKind as MapBackgroundKind)
      : 'preset';
  const presetId: MapPresetId | undefined =
    typeof obj.presetId === 'string' &&
    VALID_PRESETS.has(obj.presetId as MapPresetId)
      ? (obj.presetId as MapPresetId)
      : backgroundKind === 'preset'
        ? 'blank-grid'
        : undefined;

  const gridCols = clampGridCols(
    typeof obj.gridCols === 'number' ? obj.gridCols : 12,
  );
  const gridRows = clampGridRows(
    typeof obj.gridRows === 'number' ? obj.gridRows : 8,
  );

  const terrain: Record<string, TerrainTileKind> = {};
  if (obj.terrain && typeof obj.terrain === 'object' && !Array.isArray(obj.terrain)) {
    for (const [k, v] of Object.entries(obj.terrain as Record<string, unknown>)) {
      if (
        isValidCellKeyInBounds(k, gridCols, gridRows) &&
        typeof v === 'string' &&
        VALID_TERRAIN.has(v as TerrainTileKind)
      ) {
        terrain[k] = v as TerrainTileKind;
      }
    }
  }

  const fogCells = Array.isArray(obj.fogCells)
    ? Array.from(
        new Set(
          obj.fogCells.filter((c): c is string =>
            isValidCellKeyInBounds(c, gridCols, gridRows),
          ),
        ),
      )
    : [];

  const tokens = Array.isArray(obj.tokens)
    ? obj.tokens.map(normalizeToken).filter((t): t is MapToken => t !== null)
    : [];
  const hotspots = Array.isArray(obj.hotspots)
    ? obj.hotspots
        .map(normalizeHotspot)
        .filter((h): h is MapHotspot => h !== null)
    : [];

  const sanitizedImageUrl = sanitizeImageUrl(obj.imageUrl, {
    allowExternalHttps: true,
    maxDataUrlBytes: MAX_MAP_IMAGE_DATA_URL_BYTES,
  });
  const imageAssetId = isValidMapAssetId(obj.imageAssetId)
    ? obj.imageAssetId
    : undefined;

  return {
    id,
    name,
    mode,
    backgroundKind,
    ...(presetId ? { presetId } : {}),
    ...(sanitizedImageUrl ? { imageUrl: sanitizedImageUrl } : {}),
    ...(imageAssetId ? { imageAssetId } : {}),
    aspectRatio:
      typeof obj.aspectRatio === 'number' && Number.isFinite(obj.aspectRatio)
        ? Math.max(0.5, Math.min(3, Number(obj.aspectRatio.toFixed(3))))
        : Number((gridCols / gridRows).toFixed(3)),
    showGrid: typeof obj.showGrid === 'boolean' ? obj.showGrid : mode === 'tactical',
    snapToGrid:
      typeof obj.snapToGrid === 'boolean' ? obj.snapToGrid : mode === 'tactical',
    gridCols,
    gridRows,
    metersPerCell:
      typeof obj.metersPerCell === 'number' && Number.isFinite(obj.metersPerCell)
        ? Math.max(0.5, Math.min(1000, Number(obj.metersPerCell.toFixed(1))))
        : 1.5,
    terrain,
    fogEnabled: Boolean(obj.fogEnabled),
    fogCells,
    tokens,
    hotspots,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : 0,
  };
}

function normalizePing(raw: unknown): MapPing | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.mapId !== 'string') return null;
  return {
    id: obj.id.slice(0, MAX_MAP_PING_ID_LENGTH),
    mapId: obj.mapId.slice(0, MAX_MAP_PING_MAP_ID_LENGTH),
    x: clampPercent(typeof obj.x === 'number' ? obj.x : 50),
    y: clampPercent(typeof obj.y === 'number' ? obj.y : 50),
    senderName:
      clampNonEmptyString(obj.senderName, MAX_MAP_PING_SENDER_NAME_LENGTH, {
        trim: true,
      }) ?? 'Giocatore',
    color:
      clampNonEmptyString(obj.color, MAX_MAP_PING_COLOR_LENGTH, {
        trim: true,
      }) ?? '#D99B26',
    createdAt:
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now(),
  };
}

export function normalizeRoomMapState(raw: unknown): RoomMapState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultRoomMapState(0);
  }
  const obj = raw as Record<string, unknown>;
  const maps = Array.isArray(obj.maps)
    ? obj.maps.map(normalizeScene).filter((m): m is RoomMapScene => m !== null)
    : [];

  const firstMap = maps[0];
  if (!firstMap) {
    return createDefaultRoomMapState(0);
  }

  const activeMapId =
    typeof obj.activeMapId === 'string' &&
    maps.some((m) => m.id === obj.activeMapId)
      ? obj.activeMapId
      : firstMap.id;

  const hasActiveTurnTokenId =
    Object.prototype.hasOwnProperty.call(obj, 'activeTurnTokenId') &&
    obj.activeTurnTokenId !== undefined;

  return {
    activeMapId,
    maps,
    ...(hasActiveTurnTokenId
      ? {
          activeTurnTokenId:
            typeof obj.activeTurnTokenId === 'string'
              ? obj.activeTurnTokenId
              : null,
        }
      : {}),
    round:
      typeof obj.round === 'number' && Number.isFinite(obj.round)
        ? Math.max(1, Math.min(MAX_COMBAT_ROUND, Math.round(obj.round)))
        : 1,
    ping: normalizePing(obj.ping),
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : 0,
  };
}

function updateSceneInState(
  state: RoomMapState,
  mapId: string,
  updater: (scene: RoomMapScene) => RoomMapScene,
  now: number = Date.now(),
): RoomMapState {
  let changed = false;
  const maps = state.maps.map((scene) => {
    if (scene.id !== mapId) return scene;
    changed = true;
    return { ...updater(scene), updatedAt: now };
  });
  if (!changed) return state;
  return { ...state, maps, updatedAt: now };
}

export interface MapMutationActor {
  role: 'master' | 'player';
  playerId?: string | null;
}

export class MapAuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapAuthorizationError';
  }
}

export function assertMasterMapActor(actor?: MapMutationActor): void {
  if (!actor) return;
  if (actor.role !== 'master') {
    throw new MapAuthorizationError(
      'Azione consentita solo al Master della stanza.',
    );
  }
}

function assertTokenOwnershipActor(
  actor: MapMutationActor | undefined,
  ownerPlayerId: string | null | undefined,
  actionMessage = 'Puoi modificare solo i tuoi token sulla mappa.',
): void {
  if (!actor || actor.role === 'master') return;
  if (!actor.playerId || !ownerPlayerId || ownerPlayerId !== actor.playerId) {
    throw new MapAuthorizationError(actionMessage);
  }
}

function isMasterOnlyToken(token: Pick<MapToken, 'kind' | 'affiliation' | 'ownerPlayerId' | 'hiddenFromPlayers'>): boolean {
  return (
    token.kind === 'npc' ||
    token.kind === 'marker' ||
    token.affiliation === 'enemy' ||
    token.affiliation === 'npc' ||
    !token.ownerPlayerId ||
    Boolean(token.hiddenFromPlayers)
  );
}

function validatePlayerTokenLinks(
  token: Pick<
    MapToken,
    'linkedNpcId' | 'linkedTrainerPlayerId' | 'linkedPokemonRefId'
  >,
  playerId: string,
  isPokemonOwned?: (refId: string) => boolean,
): string | null {
  if (token.linkedNpcId) {
    return 'Solo il Master può collegare un token a un PNG.';
  }
  if (
    token.linkedTrainerPlayerId &&
    token.linkedTrainerPlayerId !== playerId
  ) {
    return 'Puoi collegare un token solo al tuo Allenatore.';
  }
  if (token.linkedPokemonRefId) {
    const refId = token.linkedPokemonRefId;
    if (isPokemonOwned) {
      if (!isPokemonOwned(refId)) {
        return 'Puoi collegare un token solo ai tuoi Pokémon.';
      }
    } else if (refId.includes(':')) {
      const prefix = `${playerId}:`;
      if (!refId.startsWith(prefix) || refId.length <= prefix.length) {
        return 'Puoi collegare un token solo ai tuoi Pokémon.';
      }
    }
  }
  return null;
}

export function applySetActiveMap(
  state: RoomMapState,
  mapId: string,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  if (!state.maps.some((m) => m.id === mapId)) return state;
  return {
    ...state,
    activeMapId: mapId,
    activeTurnTokenId: null,
    updatedAt: now,
  };
}

export type MapSceneMetadataPatch = Partial<
  Omit<
    RoomMapScene,
    'id' | 'terrain' | 'fogEnabled' | 'fogCells' | 'tokens' | 'hotspots' | 'updatedAt'
  >
>;

export type MapTokenPatch = Partial<Omit<MapToken, 'id'>>;

export function applyPatchMapScene(
  state: RoomMapState,
  mapId: string,
  patchOrUpdater:
    | MapSceneMetadataPatch
    | ((scene: RoomMapScene) => MapSceneMetadataPatch),
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const patch =
        typeof patchOrUpdater === 'function'
          ? patchOrUpdater(scene)
          : patchOrUpdater;
      const nextGridCols =
        patch.gridCols !== undefined
          ? clampGridCols(patch.gridCols)
          : scene.gridCols;
      const nextGridRows =
        patch.gridRows !== undefined
          ? clampGridRows(patch.gridRows)
          : scene.gridRows;
      const nextScene: RoomMapScene = {
        ...scene,
        ...patch,
        id: scene.id,
        gridCols: nextGridCols,
        gridRows: nextGridRows,
        aspectRatio:
          patch.aspectRatio !== undefined
            ? typeof patch.aspectRatio === 'number' &&
              Number.isFinite(patch.aspectRatio)
              ? Math.max(0.5, Math.min(3, Number(patch.aspectRatio.toFixed(3))))
              : Number((nextGridCols / nextGridRows).toFixed(3))
            : scene.aspectRatio,
        metersPerCell:
          patch.metersPerCell !== undefined
            ? typeof patch.metersPerCell === 'number' &&
              Number.isFinite(patch.metersPerCell)
              ? Math.max(
                  0.5,
                  Math.min(1000, Number(patch.metersPerCell.toFixed(1))),
                )
              : 1.5
            : scene.metersPerCell,
        terrain: scene.terrain,
        fogEnabled: scene.fogEnabled,
        fogCells: scene.fogCells,
        tokens: scene.tokens,
        hotspots: scene.hotspots,
      };
      if (Object.prototype.hasOwnProperty.call(patch, 'imageUrl')) {
        const sanitizedImageUrl = sanitizeImageUrl(patch.imageUrl, {
          allowExternalHttps: true,
          maxDataUrlBytes: MAX_MAP_IMAGE_DATA_URL_BYTES,
        });
        if (sanitizedImageUrl) {
          nextScene.imageUrl = sanitizedImageUrl;
        } else {
          delete nextScene.imageUrl;
        }
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'imageAssetId')) {
        if (isValidMapAssetId(patch.imageAssetId)) {
          nextScene.imageAssetId = patch.imageAssetId;
        } else {
          delete nextScene.imageAssetId;
        }
      } else if (
        patch.backgroundKind === 'preset' ||
        (Object.prototype.hasOwnProperty.call(patch, 'imageUrl') &&
          Boolean(nextScene.imageUrl))
      ) {
        delete nextScene.imageAssetId;
      }
      return nextScene;
    },
    now,
  );
}

export function applyUpsertMapScene(
  state: RoomMapState,
  scene: RoomMapScene,
  options?: { setActive?: boolean; now?: number; actor?: MapMutationActor },
): RoomMapState {
  assertMasterMapActor(options?.actor);
  const now = options?.now ?? Date.now();
  const normalizedBase = normalizeScene({ ...scene, updatedAt: now });
  if (!normalizedBase) return state;
  const normalized: RoomMapScene = {
    ...normalizedBase,
    updatedAt: now,
  };
  const exists = state.maps.some((m) => m.id === normalized.id);
  const maps = exists
    ? state.maps.map((m) => (m.id === normalized.id ? normalized : m))
    : [...state.maps, normalized];
  return {
    ...state,
    maps,
    activeMapId: options?.setActive ? normalized.id : state.activeMapId,
    updatedAt: now,
  };
}

export function applyRemoveMapScene(
  state: RoomMapState,
  mapId: string,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  if (state.maps.length <= 1) return state;
  const maps = state.maps.filter((m) => m.id !== mapId);
  const firstRemaining = maps[0];
  if (!firstRemaining || maps.length === state.maps.length) return state;
  const nextActive =
    state.activeMapId === mapId ? firstRemaining.id : state.activeMapId;
  return {
    ...state,
    maps,
    activeMapId: nextActive,
    activeTurnTokenId:
      state.activeMapId === mapId ? null : state.activeTurnTokenId,
    updatedAt: now,
  };
}

export function applyMoveMapToken(
  state: RoomMapState,
  mapId: string,
  tokenId: string,
  x: number,
  y: number,
  options?: { snapOverride?: boolean; now?: number; actor?: MapMutationActor },
): RoomMapState {
  if (options?.actor && options.actor.role !== 'master') {
    const targetScene = state.maps.find((m) => m.id === mapId);
    const existingToken = targetScene?.tokens.find((t) => t.id === tokenId);
    assertTokenOwnershipActor(
      options.actor,
      existingToken?.ownerPlayerId,
      'Puoi spostare solo i tuoi token sulla mappa.',
    );
  }
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const shouldSnap = options?.snapOverride ?? scene.snapToGrid;
      const targetPos = shouldSnap
        ? snapPercentToGrid(x, y, scene.gridCols, scene.gridRows)
        : { x: clampPercent(x), y: clampPercent(y) };
      return {
        ...scene,
        tokens: scene.tokens.map((t) =>
          t.id === tokenId ? { ...t, x: targetPos.x, y: targetPos.y } : t,
        ),
      };
    },
    options?.now,
  );
}

export function applyPatchMapToken(
  state: RoomMapState,
  mapId: string,
  tokenId: string,
  patchOrUpdater:
    | MapTokenPatch
    | ((token: MapToken, scene: RoomMapScene) => MapTokenPatch),
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  const targetScene = state.maps.find((m) => m.id === mapId);
  const existingToken = targetScene?.tokens.find((t) => t.id === tokenId);
  if (actor && actor.role !== 'master') {
    assertTokenOwnershipActor(
      actor,
      existingToken?.ownerPlayerId,
      'Puoi modificare solo i tuoi token sulla mappa.',
    );
  }
  if (!targetScene || !existingToken) {
    return state;
  }
  return updateSceneInState(
    state,
    mapId,
    (scene) => ({
      ...scene,
      tokens: scene.tokens.map((t) => {
        if (t.id !== tokenId) return t;
        const patch =
          typeof patchOrUpdater === 'function'
            ? patchOrUpdater(t, scene)
            : patchOrUpdater;
        if (actor && actor.role !== 'master') {
          if (
            Object.prototype.hasOwnProperty.call(patch, 'ownerPlayerId') &&
            patch.ownerPlayerId !== actor.playerId
          ) {
            throw new MapAuthorizationError(
              'Non puoi cambiare il proprietario del token.',
            );
          }
          if (
            Object.prototype.hasOwnProperty.call(patch, 'hiddenFromPlayers') &&
            Boolean(patch.hiddenFromPlayers) !== Boolean(t.hiddenFromPlayers)
          ) {
            throw new MapAuthorizationError(
              'Solo il Master può modificare la visibilità di un token.',
            );
          }
        }
        const merged: MapToken = { ...t, ...patch, id: t.id };
        if (Object.prototype.hasOwnProperty.call(patch, 'customImageUrl')) {
          const sanitizedCustomImageUrl = sanitizeImageUrl(
            patch.customImageUrl,
            {
              allowExternalHttps: false,
              maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
            },
          );
          if (sanitizedCustomImageUrl) {
            merged.customImageUrl = sanitizedCustomImageUrl;
          } else {
            delete merged.customImageUrl;
          }
        }
        const normalized = normalizeToken(merged);
        if (actor && actor.role !== 'master') {
          if (
            isMasterOnlyToken(merged) ||
            (normalized && isMasterOnlyToken(normalized))
          ) {
            throw new MapAuthorizationError(
              'Azione consentita solo al Master della stanza.',
            );
          }
          const linkError = validatePlayerTokenLinks(
            normalized ?? merged,
            actor.playerId ?? '',
          );
          if (linkError) {
            throw new MapAuthorizationError(linkError);
          }
        }
        return normalized ?? t;
      }),
    }),
    now,
  );
}

export function applyUpsertMapToken(
  state: RoomMapState,
  mapId: string,
  token: MapToken,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  const normalizedToken = normalizeToken(token);
  const targetScene = state.maps.find((m) => m.id === mapId);
  const tokenId =
    normalizedToken?.id ??
    clampNonEmptyString(token.id, MAX_MAP_TOKEN_ID_LENGTH, { trim: true }) ??
    token.id;
  const existingToken = targetScene?.tokens.find((t) => t.id === tokenId);
  if (actor && actor.role !== 'master') {
    if (existingToken) {
      assertTokenOwnershipActor(
        actor,
        existingToken.ownerPlayerId,
        'Puoi modificare solo i tuoi token sulla mappa.',
      );
      assertTokenOwnershipActor(
        actor,
        token.ownerPlayerId,
        'Non puoi cambiare il proprietario del token.',
      );
      if (Boolean(token.hiddenFromPlayers) !== Boolean(existingToken.hiddenFromPlayers)) {
        throw new MapAuthorizationError(
          'Solo il Master può modificare la visibilità di un token.',
        );
      }
      if (
        isMasterOnlyToken(token) ||
        (normalizedToken && isMasterOnlyToken(normalizedToken))
      ) {
        throw new MapAuthorizationError(
          'Azione consentita solo al Master della stanza.',
        );
      }
    } else {
      if (
        isMasterOnlyToken(token) ||
        (normalizedToken && isMasterOnlyToken(normalizedToken))
      ) {
        throw new MapAuthorizationError(
          'Azione consentita solo al Master della stanza.',
        );
      }
      assertTokenOwnershipActor(
        actor,
        token.ownerPlayerId,
        'Puoi aggiungere solo i tuoi token sulla mappa.',
      );
    }
    const linkError = validatePlayerTokenLinks(
      normalizedToken ?? token,
      actor.playerId ?? '',
    );
    if (linkError) {
      throw new MapAuthorizationError(linkError);
    }
  }
  if (!normalizedToken) return state;
  if (targetScene && !existingToken) {
    const capError = checkMapSceneTokenCap(targetScene, {
      isExistingToken: false,
      actorRole: actor?.role,
      ownerPlayerId:
        actor?.role === 'player'
          ? (actor.playerId ?? normalizedToken.ownerPlayerId)
          : undefined,
    });
    if (capError) {
      throw new MapAuthorizationError(capError);
    }
  }
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const exists = scene.tokens.some((t) => t.id === normalizedToken.id);
      return {
        ...scene,
        tokens: exists
          ? scene.tokens.map((t) => (t.id === normalizedToken.id ? normalizedToken : t))
          : [...scene.tokens, normalizedToken],
      };
    },
    now,
  );
}

export function applyRemoveMapToken(
  state: RoomMapState,
  mapId: string,
  tokenId: string,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  if (actor && actor.role !== 'master') {
    const targetScene = state.maps.find((m) => m.id === mapId);
    const existingToken = targetScene?.tokens.find((t) => t.id === tokenId);
    assertTokenOwnershipActor(
      actor,
      existingToken?.ownerPlayerId,
      'Puoi rimuovere solo i tuoi token sulla mappa.',
    );
  }
  const next = updateSceneInState(
    state,
    mapId,
    (scene) => ({
      ...scene,
      tokens: scene.tokens.filter((t) => t.id !== tokenId),
    }),
    now,
  );
  if (next.activeTurnTokenId === tokenId) {
    return { ...next, activeTurnTokenId: null };
  }
  return next;
}

export function applyUpsertMapTokensBatch(
  state: RoomMapState,
  mapId: string,
  tokens: readonly MapToken[],
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  if (tokens.length === 0) return state;
  const normalizedBatch: MapToken[] = [];
  for (const token of tokens) {
    const normalized = normalizeToken(token);
    if (normalized) {
      normalizedBatch.push(normalized);
    }
  }
  if (normalizedBatch.length === 0) return state;
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const nextTokens = [...scene.tokens];
      const indexById = new Map<string, number>();
      nextTokens.forEach((tok, idx) => indexById.set(tok.id, idx));
      for (const normalized of normalizedBatch) {
        const existingIdx = indexById.get(normalized.id);
        if (existingIdx !== undefined) {
          nextTokens[existingIdx] = normalized;
        } else if (nextTokens.length < MAX_MAP_TOKENS_PER_SCENE) {
          indexById.set(normalized.id, nextTokens.length);
          nextTokens.push(normalized);
        }
      }
      return {
        ...scene,
        tokens: nextTokens,
      };
    },
    now,
  );
}

export function applyClearMapTokens(
  state: RoomMapState,
  mapId: string,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  const targetScene = state.maps.find((m) => m.id === mapId);
  if (!targetScene) return state;
  const clearedActiveTurn =
    mapId === state.activeMapId ||
    Boolean(
      state.activeTurnTokenId &&
        targetScene.tokens.some((t) => t.id === state.activeTurnTokenId),
    );
  const next = updateSceneInState(
    state,
    mapId,
    (scene) => ({
      ...scene,
      tokens: [],
    }),
    now,
  );
  if (clearedActiveTurn && next.activeTurnTokenId !== null) {
    return {
      ...next,
      activeTurnTokenId: null,
    };
  }
  return next;
}

export function applyUpsertMapHotspot(
  state: RoomMapState,
  mapId: string,
  hotspot: MapHotspot,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const exists = scene.hotspots.some((h) => h.id === hotspot.id);
      const clamped: MapHotspot = {
        ...hotspot,
        x: clampPercent(hotspot.x),
        y: clampPercent(hotspot.y),
      };
      return {
        ...scene,
        hotspots: exists
          ? scene.hotspots.map((h) => (h.id === hotspot.id ? clamped : h))
          : [...scene.hotspots, clamped],
      };
    },
    now,
  );
}

export function applyRemoveMapHotspot(
  state: RoomMapState,
  mapId: string,
  hotspotId: string,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  return updateSceneInState(
    state,
    mapId,
    (scene) => ({
      ...scene,
      hotspots: scene.hotspots.filter((h) => h.id !== hotspotId),
    }),
    now,
  );
}

export function applyToggleTerrainCell(
  state: RoomMapState,
  mapId: string,
  col: number,
  row: number,
  terrainKind: TerrainTileKind | null,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  if (!Number.isFinite(col) || !Number.isFinite(row)) return state;
  const targetScene = state.maps.find((m) => m.id === mapId);
  if (!targetScene) return state;
  const gridCols = clampGridCols(targetScene.gridCols);
  const gridRows = clampGridRows(targetScene.gridRows);
  if (!isCellInBounds(col, row, gridCols, gridRows)) return state;
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const key = cellKey(col, row);
      const nextTerrain = { ...scene.terrain };
      if (terrainKind === null || nextTerrain[key] === terrainKind) {
        delete nextTerrain[key];
      } else if (VALID_TERRAIN.has(terrainKind)) {
        nextTerrain[key] = terrainKind;
      }
      return { ...scene, terrain: nextTerrain };
    },
    now,
  );
}

export function applyToggleFogCell(
  state: RoomMapState,
  mapId: string,
  col: number,
  row: number,
  mode: 'cover' | 'reveal',
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  if (!Number.isFinite(col) || !Number.isFinite(row)) return state;
  const targetScene = state.maps.find((m) => m.id === mapId);
  if (!targetScene) return state;
  const gridCols = clampGridCols(targetScene.gridCols);
  const gridRows = clampGridRows(targetScene.gridRows);
  if (!isCellInBounds(col, row, gridCols, gridRows)) return state;
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const key = cellKey(col, row);
      const nextSet = new Set(scene.fogCells);
      if (mode === 'cover') {
        nextSet.add(key);
      } else {
        nextSet.delete(key);
      }
      return {
        ...scene,
        fogEnabled: true,
        fogCells: Array.from(nextSet),
      };
    },
    now,
  );
}

export function applySetFogEnabled(
  state: RoomMapState,
  mapId: string,
  fogEnabled: boolean,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  return updateSceneInState(
    state,
    mapId,
    (scene) => ({
      ...scene,
      fogEnabled,
    }),
    now,
  );
}

export function applyPatchFogCells(
  state: RoomMapState,
  mapId: string,
  addKeys: readonly string[],
  removeKeys: readonly string[],
  fogEnabled?: boolean,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  if (
    addKeys.length === 0 &&
    removeKeys.length === 0 &&
    fogEnabled === undefined
  ) {
    return state;
  }
  const targetScene = state.maps.find((m) => m.id === mapId);
  if (!targetScene) return state;
  const gridCols = clampGridCols(targetScene.gridCols);
  const gridRows = clampGridRows(targetScene.gridRows);
  const nextSet = new Set(
    targetScene.fogCells.filter((k) =>
      isValidCellKeyInBounds(k, gridCols, gridRows),
    ),
  );
  for (const key of addKeys) {
    if (isValidCellKeyInBounds(key, gridCols, gridRows)) {
      nextSet.add(key);
    }
  }
  for (const key of removeKeys) {
    if (isValidCellKeyInBounds(key, gridCols, gridRows)) {
      nextSet.delete(key);
    }
  }
  const nextFogCells = Array.from(nextSet);
  const nextFogEnabled =
    fogEnabled !== undefined ? fogEnabled : targetScene.fogEnabled;
  const fogCellsChanged =
    nextFogCells.length !== targetScene.fogCells.length ||
    nextFogCells.some((key, index) => key !== targetScene.fogCells[index]);
  if (!fogCellsChanged && nextFogEnabled === targetScene.fogEnabled) {
    return state;
  }
  return updateSceneInState(
    state,
    mapId,
    (scene) => ({
      ...scene,
      fogCells: nextFogCells,
      ...(fogEnabled !== undefined ? { fogEnabled } : {}),
    }),
    now,
  );
}

export function applySetFogCells(
  state: RoomMapState,
  mapId: string,
  fogCells: readonly string[],
  fogEnabled?: boolean,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  return updateSceneInState(
    state,
    mapId,
    (scene) => {
      const gridCols = clampGridCols(scene.gridCols);
      const gridRows = clampGridRows(scene.gridRows);
      const validFogCells = Array.from(
        new Set(
          fogCells.filter((k) => isValidCellKeyInBounds(k, gridCols, gridRows)),
        ),
      );
      return {
        ...scene,
        fogCells: validFogCells,
        ...(fogEnabled !== undefined ? { fogEnabled } : {}),
      };
    },
    now,
  );
}

export function getSortedInitiativeTokens(
  scene: RoomMapScene | undefined,
): MapToken[] {
  if (!scene) return [];
  return [...scene.tokens].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    return a.name.localeCompare(b.name, 'it');
  });
}

export function applyAdvanceMapTurn(
  state: RoomMapState,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  const activeScene =
    state.maps.find((m) => m.id === state.activeMapId) ?? state.maps[0];
  const sorted = getSortedInitiativeTokens(activeScene);
  if (sorted.length === 0) return state;

  const safeRound =
    typeof state.round === 'number' && Number.isFinite(state.round)
      ? Math.max(1, Math.min(MAX_COMBAT_ROUND, Math.round(state.round)))
      : 1;
  const currentIdx = state.activeTurnTokenId
    ? sorted.findIndex((t) => t.id === state.activeTurnTokenId)
    : -1;
  if (currentIdx === -1) {
    const firstToken = sorted[0];
    return {
      ...state,
      activeTurnTokenId: firstToken?.id ?? null,
      round: safeRound,
      updatedAt: now,
    };
  }
  const nextIdx = (currentIdx + 1) % sorted.length;
  const wrapped = nextIdx === 0;
  const nextToken = sorted[nextIdx];
  return {
    ...state,
    activeTurnTokenId: nextToken?.id ?? null,
    round: wrapped ? Math.min(MAX_COMBAT_ROUND, safeRound + 1) : safeRound,
    updatedAt: now,
  };
}

export function applyStepMapTurnBackward(
  state: RoomMapState,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  const activeScene =
    state.maps.find((m) => m.id === state.activeMapId) ?? state.maps[0];
  const sorted = getSortedInitiativeTokens(activeScene);
  if (sorted.length === 0) return state;

  const safeRound =
    typeof state.round === 'number' && Number.isFinite(state.round)
      ? Math.max(1, Math.min(MAX_COMBAT_ROUND, Math.round(state.round)))
      : 1;
  const currentIdx = state.activeTurnTokenId
    ? sorted.findIndex((t) => t.id === state.activeTurnTokenId)
    : -1;
  if (currentIdx === -1) {
    const lastToken = sorted[sorted.length - 1];
    return {
      ...state,
      activeTurnTokenId: lastToken?.id ?? null,
      round: safeRound,
      updatedAt: now,
    };
  }
  const wrapped = currentIdx === 0;
  const prevIdx = wrapped ? sorted.length - 1 : currentIdx - 1;
  const prevToken = sorted[prevIdx];
  return {
    ...state,
    activeTurnTokenId: prevToken?.id ?? null,
    round: wrapped ? Math.max(1, safeRound - 1) : safeRound,
    updatedAt: now,
  };
}

export function applySetActiveMapTurn(
  state: RoomMapState,
  tokenId: string | null,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  const safeRound =
    typeof state.round === 'number' && Number.isFinite(state.round)
      ? Math.max(1, Math.min(MAX_COMBAT_ROUND, Math.round(state.round)))
      : 1;
  if (tokenId === null) {
    return {
      ...state,
      activeTurnTokenId: null,
      round: safeRound,
      updatedAt: now,
    };
  }
  const activeScene =
    state.maps.find((m) => m.id === state.activeMapId) ?? state.maps[0];
  if (!activeScene?.tokens.some((t) => t.id === tokenId)) {
    return state;
  }
  return {
    ...state,
    activeTurnTokenId: tokenId,
    round: safeRound,
    updatedAt: now,
  };
}

export function applyResetMapTurns(
  state: RoomMapState,
  now: number = Date.now(),
  actor?: MapMutationActor,
): RoomMapState {
  assertMasterMapActor(actor);
  return {
    ...state,
    activeTurnTokenId: null,
    round: 1,
    updatedAt: now,
  };
}

export function applyMapPing(
  state: RoomMapState,
  mapId: string,
  x: number,
  y: number,
  senderName: string,
  color: string = '#D99B26',
  now: number = Date.now(),
): RoomMapState {
  return {
    ...state,
    ping: {
      id: generateMapEntityId('ping').slice(0, MAX_MAP_PING_ID_LENGTH),
      mapId: mapId.slice(0, MAX_MAP_PING_MAP_ID_LENGTH),
      x: clampPercent(x),
      y: clampPercent(y),
      senderName:
        clampNonEmptyString(senderName, MAX_MAP_PING_SENDER_NAME_LENGTH, {
          trim: true,
        }) ?? 'Giocatore',
      color:
        clampNonEmptyString(color, MAX_MAP_PING_COLOR_LENGTH, {
          trim: true,
        }) ?? '#D99B26',
      createdAt: now,
    },
    updatedAt: now,
  };
}

export type MapFogSceneSlice = Pick<
  RoomMapScene,
  'fogEnabled' | 'fogCells' | 'gridCols' | 'gridRows'
>;

export function isPointCoveredByFog(
  x: number,
  y: number,
  scene: MapFogSceneSlice,
  fogSet?: ReadonlySet<string>,
): boolean {
  if (!scene.fogEnabled || scene.fogCells.length === 0) return false;
  const { col, row } = snapPercentToGrid(x, y, scene.gridCols, scene.gridRows);
  const key = cellKey(col, row);
  return fogSet ? fogSet.has(key) : scene.fogCells.includes(key);
}

export function isPositionFogged(
  scene: MapFogSceneSlice,
  x: number,
  y: number,
  fogSet?: ReadonlySet<string>,
): boolean {
  return isPointCoveredByFog(x, y, scene, fogSet);
}

export function isMapTokenVisibleToViewer(
  token: Pick<MapToken, 'x' | 'y' | 'hiddenFromPlayers'>,
  scene: MapFogSceneSlice,
  isMaster: boolean,
  fogSet?: ReadonlySet<string>,
): boolean {
  if (isMaster) return true;
  if (token.hiddenFromPlayers) return false;
  return !isPointCoveredByFog(token.x, token.y, scene, fogSet);
}

export function isMapHotspotVisibleToViewer(
  hotspot: Pick<MapHotspot, 'x' | 'y' | 'hiddenFromPlayers'>,
  scene: MapFogSceneSlice,
  isMaster: boolean,
  fogSet?: ReadonlySet<string>,
): boolean {
  if (isMaster) return true;
  if (hotspot.hiddenFromPlayers) return false;
  return !isPointCoveredByFog(hotspot.x, hotspot.y, scene, fogSet);
}

export function getVisibleMapTokens(
  scene: RoomMapScene | undefined,
  isMaster: boolean,
  fogSet?: ReadonlySet<string>,
): MapToken[] {
  if (!scene) return [];
  const effectiveFogSet =
    fogSet ?? (scene.fogEnabled ? new Set(scene.fogCells) : undefined);
  return scene.tokens.filter((t) =>
    isMapTokenVisibleToViewer(t, scene, isMaster, effectiveFogSet),
  );
}

export function getVisibleMapHotspots(
  scene: RoomMapScene | undefined,
  isMaster: boolean,
  fogSet?: ReadonlySet<string>,
): MapHotspot[] {
  if (!scene) return [];
  const effectiveFogSet =
    fogSet ?? (scene.fogEnabled ? new Set(scene.fogCells) : undefined);
  return scene.hotspots.filter((h) =>
    isMapHotspotVisibleToViewer(h, scene, isMaster, effectiveFogSet),
  );
}

export function getVisibleSortedInitiativeTokens(
  scene: RoomMapScene | undefined,
  isMaster: boolean,
  fogSet?: ReadonlySet<string>,
): MapToken[] {
  if (!scene) return [];
  const effectiveFogSet =
    fogSet ?? (scene.fogEnabled ? new Set(scene.fogCells) : undefined);
  return getSortedInitiativeTokens(scene).filter((t) =>
    isMapTokenVisibleToViewer(t, scene, isMaster, effectiveFogSet),
  );
}

export interface ActiveTurnDisplay {
  visible: boolean;
  label: string;
  isMasked: boolean;
}

export function resolveActiveTurnDisplay(
  activeTurnToken: MapToken | null,
  scene: MapFogSceneSlice,
  isMaster: boolean,
  resolvedName?: string,
  fogSet?: ReadonlySet<string>,
): ActiveTurnDisplay {
  if (!activeTurnToken) {
    return { visible: false, label: '—', isMasked: false };
  }
  if (isMapTokenVisibleToViewer(activeTurnToken, scene, isMaster, fogSet)) {
    return {
      visible: true,
      label: resolvedName ?? activeTurnToken.name,
      isMasked: false,
    };
  }
  return {
    visible: false,
    label: '??? (Nascosto)',
    isMasked: true,
  };
}

export function shouldMaskMapTokenDetails(
  token: Pick<MapToken, 'affiliation'>,
  isMaster: boolean,
  hideEnemyDetails: boolean,
): boolean {
  if (isMaster || !hideEnemyDetails) return false;
  return token.affiliation !== 'ally';
}

export type GuardedPlayerTokenMutationResult =
  | { ok: true; nextState: RoomMapState }
  | { ok: false; reason: string };

export function validateAndApplyPlayerTokenMutation(
  prev: RoomMapState,
  candidate: RoomMapState,
  mapId: string,
  tokenId: string,
  playerId: string,
  options?: {
    isPokemonOwned?: (refId: string) => boolean;
  },
): GuardedPlayerTokenMutationResult {
  if (!playerId) {
    return { ok: false, reason: 'Identificativo giocatore mancante.' };
  }
  const prevScene = prev.maps.find((m) => m.id === mapId);
  const candidateScene = candidate.maps.find((m) => m.id === mapId);
  if (!prevScene || !candidateScene) {
    return { ok: false, reason: 'Scena mappa non trovata.' };
  }

  const existingToken = prevScene.tokens.find((t) => t.id === tokenId) ?? null;
  const rawNextToken = candidateScene.tokens.find((t) => t.id === tokenId) ?? null;
  const nextToken = rawNextToken ? normalizeToken(rawNextToken) : null;
  if (rawNextToken && !nextToken) {
    return { ok: false, reason: 'Dati token mappa non validi.' };
  }

  if (existingToken && nextToken) {
    if (existingToken.ownerPlayerId !== playerId) {
      return { ok: false, reason: 'Puoi modificare solo i tuoi token sulla mappa.' };
    }
    if (nextToken.ownerPlayerId !== playerId) {
      return { ok: false, reason: 'Non puoi cambiare il proprietario del token.' };
    }
    if (Boolean(nextToken.hiddenFromPlayers) !== Boolean(existingToken.hiddenFromPlayers)) {
      return {
        ok: false,
        reason: 'Solo il Master può modificare la visibilità di un token.',
      };
    }
    if (isMasterOnlyToken(nextToken)) {
      return {
        ok: false,
        reason: 'Azione consentita solo al Master della stanza.',
      };
    }
    const linkError = validatePlayerTokenLinks(
      nextToken,
      playerId,
      options?.isPokemonOwned,
    );
    if (linkError) {
      return { ok: false, reason: linkError };
    }
  } else if (existingToken && !nextToken) {
    if (existingToken.ownerPlayerId !== playerId) {
      return { ok: false, reason: 'Puoi rimuovere solo i tuoi token sulla mappa.' };
    }
    if (existingToken.hiddenFromPlayers) {
      return {
        ok: false,
        reason: 'Solo il Master può rimuovere un token nascosto ai giocatori.',
      };
    }
  } else if (!existingToken && nextToken) {
    if (nextToken.ownerPlayerId !== playerId) {
      return { ok: false, reason: 'Puoi aggiungere solo i tuoi token sulla mappa.' };
    }
    if (nextToken.hiddenFromPlayers) {
      return {
        ok: false,
        reason: 'Solo il Master può creare token nascosti ai giocatori.',
      };
    }
    if (isMasterOnlyToken(nextToken)) {
      return {
        ok: false,
        reason: 'Azione consentita solo al Master della stanza.',
      };
    }
    const linkError = validatePlayerTokenLinks(
      nextToken,
      playerId,
      options?.isPokemonOwned,
    );
    if (linkError) {
      return { ok: false, reason: linkError };
    }
    const capError = checkMapSceneTokenCap(prevScene, {
      isExistingToken: false,
      actorRole: 'player',
      ownerPlayerId: playerId,
    });
    if (capError) {
      return { ok: false, reason: capError };
    }
  } else {
    return { ok: true, nextState: prev };
  }

  const updatedTokens = existingToken
    ? nextToken
      ? prevScene.tokens.map((t) => (t.id === tokenId ? nextToken : t))
      : prevScene.tokens.filter((t) => t.id !== tokenId)
    : [...prevScene.tokens, nextToken!];

  const nextMaps = prev.maps.map((scene) =>
    scene.id === mapId
      ? {
          ...scene,
          tokens: updatedTokens,
          updatedAt: candidateScene.updatedAt || candidate.updatedAt || scene.updatedAt,
        }
      : scene,
  );

  return {
    ok: true,
    nextState: {
      ...prev,
      maps: nextMaps,
      updatedAt: candidate.updatedAt || prev.updatedAt,
    },
  };
}

export function applyGuardedPlayerPingMutation(
  prev: RoomMapState,
  candidate: RoomMapState,
): RoomMapState {
  return {
    ...prev,
    ping: candidate.ping ?? null,
    updatedAt: candidate.updatedAt || prev.updatedAt,
  };
}

export interface SplitMapStatePersistenceResult {
  publicMapState: RoomMapState;
  secrets: RoomMapSecretsDocument;
  hasSecrets: boolean;
}

export function normalizeRoomMapSecrets(
  raw: unknown,
): RoomMapSecretsDocument | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  // Ignore mocked root RoomDocument returned by legacy unit tests for any tx.get
  if ('roomCode' in obj && 'hostId' in obj) return null;

  const rawScenes =
    obj.scenes && typeof obj.scenes === 'object' && !Array.isArray(obj.scenes)
      ? (obj.scenes as Record<string, unknown>)
      : {};

  const scenes: Record<string, RoomMapSceneSecrets> = {};
  for (const [sceneId, rawSceneSecrets] of Object.entries(rawScenes)) {
    if (!isSafeRecordKey(sceneId)) continue;
    if (
      !rawSceneSecrets ||
      typeof rawSceneSecrets !== 'object' ||
      Array.isArray(rawSceneSecrets)
    ) {
      continue;
    }
    const sceneObj = rawSceneSecrets as Record<string, unknown>;
    const normalizedSceneSecrets: RoomMapSceneSecrets = {};

    if (
      sceneObj.hiddenTokens &&
      typeof sceneObj.hiddenTokens === 'object' &&
      !Array.isArray(sceneObj.hiddenTokens)
    ) {
      const hiddenTokens: Record<string, MapToken> = {};
      for (const [tokenId, rawToken] of Object.entries(
        sceneObj.hiddenTokens as Record<string, unknown>,
      )) {
        if (!isSafeRecordKey(tokenId)) continue;
        const token = normalizeToken(rawToken);
        if (token && isSafeRecordKey(token.id)) {
          hiddenTokens[token.id] = token;
        }
      }
      if (Object.keys(hiddenTokens).length > 0) {
        normalizedSceneSecrets.hiddenTokens = hiddenTokens;
      }
    }

    if (
      sceneObj.hiddenHotspots &&
      typeof sceneObj.hiddenHotspots === 'object' &&
      !Array.isArray(sceneObj.hiddenHotspots)
    ) {
      const hiddenHotspots: Record<string, MapHotspot> = {};
      for (const [hotspotId, rawHotspot] of Object.entries(
        sceneObj.hiddenHotspots as Record<string, unknown>,
      )) {
        if (!isSafeRecordKey(hotspotId)) continue;
        const hotspot = normalizeHotspot(rawHotspot);
        if (hotspot && isSafeRecordKey(hotspot.id)) {
          hiddenHotspots[hotspot.id] = hotspot;
        }
      }
      if (Object.keys(hiddenHotspots).length > 0) {
        normalizedSceneSecrets.hiddenHotspots = hiddenHotspots;
      }
    }

    if (
      sceneObj.hotspotGmNotes &&
      typeof sceneObj.hotspotGmNotes === 'object' &&
      !Array.isArray(sceneObj.hotspotGmNotes)
    ) {
      const hotspotGmNotes: Record<string, string> = {};
      for (const [hotspotId, rawNote] of Object.entries(
        sceneObj.hotspotGmNotes as Record<string, unknown>,
      )) {
        if (!isSafeRecordKey(hotspotId)) continue;
        if (typeof rawNote === 'string' && rawNote.length > 0) {
          hotspotGmNotes[hotspotId] = rawNote;
        }
      }
      if (Object.keys(hotspotGmNotes).length > 0) {
        normalizedSceneSecrets.hotspotGmNotes = hotspotGmNotes;
      }
    }

    if (
      normalizedSceneSecrets.hiddenTokens ||
      normalizedSceneSecrets.hiddenHotspots ||
      normalizedSceneSecrets.hotspotGmNotes
    ) {
      scenes[sceneId] = normalizedSceneSecrets;
    }
  }

  return {
    version: 1,
    scenes,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : 0,
  };
}

/**
 * Separa lo stato mappa completo del Master in:
 * - `publicMapState`: proiezione sicura per `/rooms/{roomCode}.mapState` priva di `gmNotes`,
 *   token/hotspot con `hiddenFromPlayers: true` ed entità posizionate dentro celle `fogCells` attive.
 * - `secrets`: documento privato per `/rooms/{roomCode}/masterPrivate/mapSecrets`.
 */
export function splitMapStateForPersistence(
  fullState: RoomMapState,
  now: number = fullState.updatedAt || Date.now(),
  options?: { alreadyNormalized?: boolean },
): SplitMapStatePersistenceResult {
  const normalized = options?.alreadyNormalized
    ? fullState
    : normalizeRoomMapState(fullState);
  const secretsScenes: Record<string, RoomMapSceneSecrets> = {};

  const publicMaps: RoomMapScene[] = normalized.maps.map((scene) => {
    const fogSet =
      scene.fogEnabled && scene.fogCells.length > 0
        ? new Set(scene.fogCells)
        : undefined;

    const publicTokens: MapToken[] = [];
    const hiddenTokens: Record<string, MapToken> = {};

    for (const token of scene.tokens) {
      const isPrivate =
        Boolean(token.hiddenFromPlayers) ||
        isPointCoveredByFog(token.x, token.y, scene, fogSet);
      if (isPrivate) {
        if (isSafeRecordKey(token.id)) {
          hiddenTokens[token.id] = token;
        }
      } else {
        const publicToken: MapToken = { ...token };
        delete publicToken.hiddenFromPlayers;
        publicTokens.push(publicToken);
      }
    }

    const publicHotspots: MapHotspot[] = [];
    const hiddenHotspots: Record<string, MapHotspot> = {};
    const hotspotGmNotes: Record<string, string> = {};

    for (const hotspot of scene.hotspots) {
      const isPrivate =
        Boolean(hotspot.hiddenFromPlayers) ||
        isPointCoveredByFog(hotspot.x, hotspot.y, scene, fogSet);
      if (isPrivate) {
        if (isSafeRecordKey(hotspot.id)) {
          hiddenHotspots[hotspot.id] = hotspot;
        }
      } else {
        if (
          typeof hotspot.gmNotes === 'string' &&
          hotspot.gmNotes.length > 0 &&
          isSafeRecordKey(hotspot.id)
        ) {
          hotspotGmNotes[hotspot.id] = hotspot.gmNotes;
        }
        const publicHotspot: MapHotspot = { ...hotspot };
        delete publicHotspot.gmNotes;
        delete publicHotspot.hiddenFromPlayers;
        publicHotspots.push(publicHotspot);
      }
    }

    const sceneSecrets: RoomMapSceneSecrets = {};
    if (Object.keys(hiddenTokens).length > 0) {
      sceneSecrets.hiddenTokens = hiddenTokens;
    }
    if (Object.keys(hiddenHotspots).length > 0) {
      sceneSecrets.hiddenHotspots = hiddenHotspots;
    }
    if (Object.keys(hotspotGmNotes).length > 0) {
      sceneSecrets.hotspotGmNotes = hotspotGmNotes;
    }
    if (
      isSafeRecordKey(scene.id) &&
      (sceneSecrets.hiddenTokens ||
        sceneSecrets.hiddenHotspots ||
        sceneSecrets.hotspotGmNotes)
    ) {
      secretsScenes[scene.id] = sceneSecrets;
    }

    return {
      ...scene,
      tokens: publicTokens,
      hotspots: publicHotspots,
    };
  });

  const publicMapState: RoomMapState = {
    ...normalized,
    maps: publicMaps,
  };
  stripOmittedActiveTurn(fullState, publicMapState);

  const secrets: RoomMapSecretsDocument = {
    version: 1,
    scenes: secretsScenes,
    updatedAt: now,
  };

  return {
    publicMapState,
    secrets,
    hasSecrets: Object.keys(secretsScenes).length > 0,
  };
}

function stripOmittedActiveTurn(
  source: RoomMapState,
  target: RoomMapState,
): void {
  if (
    !Object.prototype.hasOwnProperty.call(source, 'activeTurnTokenId') &&
    target.activeTurnTokenId == null
  ) {
    delete target.activeTurnTokenId;
  }
}

/**
 * Ricompone in memoria lo stato mappa completo per il Master unendo la proiezione pubblica
 * di `/rooms/{roomCode}.mapState` con i segreti di `/rooms/{roomCode}/masterPrivate/mapSecrets`.
 * Preserva la retrocompatibilità con stanze legacy prive del documento `mapSecrets`.
 */
export function mergeMapStateWithSecrets(
  publicState: RoomMapState,
  secrets: RoomMapSecretsDocument | null | undefined,
  options?: { alreadyNormalized?: boolean },
): RoomMapState {
  const normalizedPublic = options?.alreadyNormalized
    ? publicState
    : normalizeRoomMapState(publicState);
  const normalizedSecrets = options?.alreadyNormalized
    ? (secrets ?? null)
    : normalizeRoomMapSecrets(secrets);
  if (!normalizedSecrets) {
    return normalizedPublic;
  }

  let anySceneChanged = false;
  const mergedMaps: RoomMapScene[] = normalizedPublic.maps.map((scene) => {
    const s = getOwnRecordValue(normalizedSecrets.scenes, scene.id);
    if (!s) return scene;

    let changed = false;
    const tokenIds = new Set(scene.tokens.map((t) => t.id));
    const tokens = [...scene.tokens];
    for (const t of Object.values(s.hiddenTokens ?? {})) {
      if (!tokenIds.has(t.id)) {
        tokenIds.add(t.id);
        tokens.push(t);
        changed = true;
      }
    }

    const hotspotIds = new Set<string>();
    const hotspots: MapHotspot[] = scene.hotspots.map((h) => {
      hotspotIds.add(h.id);
      const gmNotes = getOwnRecordValue(s.hotspotGmNotes, h.id);
      if (!gmNotes || h.gmNotes) return h;
      changed = true;
      return { ...h, gmNotes };
    });
    for (const h of Object.values(s.hiddenHotspots ?? {})) {
      if (!hotspotIds.has(h.id)) {
        hotspotIds.add(h.id);
        hotspots.push(h);
        changed = true;
      }
    }

    if (!changed) return scene;
    anySceneChanged = true;
    return { ...scene, tokens, hotspots };
  });

  if (!anySceneChanged) return normalizedPublic;

  const merged: RoomMapState = { ...normalizedPublic, maps: mergedMaps };
  stripOmittedActiveTurn(publicState, merged);
  return merged;
}
