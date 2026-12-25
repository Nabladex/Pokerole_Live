import type { RoomMapScene, RoomMapState } from '../types';

export const MAX_ROOM_MAP_IMAGES_BYTES = 550_000;
export const MAX_ROOM_IMAGES_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const FIRESTORE_MAX_DOCUMENT_BYTES = 1_048_576;
export const MAX_ROOM_DOCUMENT_BYTES = 950_000;
const DEFAULT_MAX_MAP_IMAGE_DIMENSION = 1280;
const DEFAULT_MAX_MAP_IMAGE_BYTES = 180_000;
const DEFAULT_AVATAR_SIZE = 160;
const DEFAULT_MAX_AVATAR_BYTES = 16_000;

export const MAX_MAP_IMAGE_DATA_URL_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const MAX_AVATAR_DATA_URL_BYTES = DEFAULT_MAX_AVATAR_BYTES;

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(webp|jpeg|png|gif);base64,[A-Za-z0-9+/]+={0,2}$/i;

const utf8Encoder = new TextEncoder();

export interface SanitizeImageUrlOptions {
  allowExternalHttps?: boolean;
  maxDataUrlBytes?: number;
}

export interface CompressedMapImage {
  dataUrl: string;
  aspectRatio: number;
  byteSize: number;
}

export interface RoomImageBudgetSource {
  mapState?: Pick<RoomMapState, 'maps'> | null;
  maps?: readonly RoomMapScene[] | null;
  players?:
    | Record<string, { trainerSheet?: { avatarUrl?: string } } | undefined>
    | readonly { trainerSheet?: { avatarUrl?: string } }[]
    | null;
  npcRoster?: readonly { avatarUrl?: string }[] | null;
}

function isPrivateOrLoopbackIpv4(
  octets: [number, number, number, number],
): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  return false;
}

function parseIpv4Octets(
  host: string,
): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const octets = match.slice(1).map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return octets as [number, number, number, number];
}

function isPrivateOrLoopbackHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return true;
  }

  if (host.startsWith('[') && host.endsWith(']')) {
    const ipv6 = host.slice(1, -1);
    const addr = ipv6.split('%')[0];
    if (!addr || addr === '::' || addr === '::1') return true;
    // fc00::/7 unique local addresses
    if (/^f[cd][0-9a-f]{2}(?::|$)/i.test(addr)) return true;
    // fe80::/10 link-local addresses
    if (/^fe[89ab][0-9a-f](?::|$)/i.test(addr)) return true;
    // IPv4-mapped IPv6 (WHATWG URL normalizes ::ffff:127.0.0.1 to ::ffff:7f00:1)
    const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(addr);
    if (mappedHex) {
      const hi = Number.parseInt(mappedHex[1], 16);
      const lo = Number.parseInt(mappedHex[2], 16);
      return isPrivateOrLoopbackIpv4([
        (hi >> 8) & 0xff,
        hi & 0xff,
        (lo >> 8) & 0xff,
        lo & 0xff,
      ]);
    }
    const mappedDotted = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(
      addr,
    );
    if (mappedDotted) {
      const octets = parseIpv4Octets(mappedDotted[1]);
      if (octets) return isPrivateOrLoopbackIpv4(octets);
    }
    if (/^(?:0+:){7}0*1?$/.test(addr)) return true;
    return false;
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return isPrivateOrLoopbackIpv4(ipv4);
  }

  return false;
}

export function isValidExternalImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function sanitizeImageUrl(
  raw: unknown,
  options?: SanitizeImageUrlOptions,
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (trimmed.toLowerCase().startsWith('data:')) {
    if (!SAFE_RASTER_DATA_URL_RE.test(trimmed)) return undefined;
    const maxDataUrlBytes =
      options?.maxDataUrlBytes ?? DEFAULT_MAX_AVATAR_BYTES;
    if (!Number.isFinite(maxDataUrlBytes) || maxDataUrlBytes <= 0) {
      return undefined;
    }
    if (estimateDataUrlBytes(trimmed) > maxDataUrlBytes) return undefined;
    return trimmed;
  }

  if (options?.allowExternalHttps === true && isValidExternalImageUrl(trimmed)) {
    return trimmed;
  }

  return undefined;
}

export function estimateUtf8Bytes(text: string): number {
  if (!text) return 0;
  return utf8Encoder.encode(text).byteLength;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl || !dataUrl.startsWith('data:')) return 0;
  return estimateUtf8Bytes(dataUrl);
}

export function estimateMapImagesBytes(maps: readonly RoomMapScene[]): number {
  let total = 0;
  for (const map of maps) {
    if (map.imageUrl && map.imageUrl.startsWith('data:')) {
      total += estimateDataUrlBytes(map.imageUrl);
    }
    if (Array.isArray(map.tokens)) {
      for (const token of map.tokens) {
        if (token.customImageUrl && token.customImageUrl.startsWith('data:')) {
          total += estimateDataUrlBytes(token.customImageUrl);
        }
      }
    }
  }
  return total;
}

export function estimateRoomImagesBytes(
  source: RoomImageBudgetSource | null | undefined,
): number {
  if (!source) return 0;
  let total = 0;
  const maps = source.maps ?? source.mapState?.maps ?? [];
  total += estimateMapImagesBytes(maps);

  if (source.players) {
    const playerList = Array.isArray(source.players)
      ? source.players
      : Object.values(source.players);
    for (const player of playerList) {
      const avatarUrl = player?.trainerSheet?.avatarUrl;
      if (avatarUrl && avatarUrl.startsWith('data:')) {
        total += estimateDataUrlBytes(avatarUrl);
      }
    }
  }

  if (source.npcRoster) {
    for (const npc of source.npcRoster) {
      if (npc?.avatarUrl && npc.avatarUrl.startsWith('data:')) {
        total += estimateDataUrlBytes(npc.avatarUrl);
      }
    }
  }

  return total;
}

export function estimateSerializedDocumentBytes(doc: unknown): number {
  const json = JSON.stringify(doc);
  if (!json) return 0;
  return estimateUtf8Bytes(json);
}

export function formatRoomImageBudgetError(
  projectedBytes: number,
  maxBytes: number = MAX_ROOM_IMAGES_BYTES,
): string {
  return `Spazio immagini stanza insufficiente (${Math.ceil(projectedBytes / 1024)} / ${Math.round(maxBytes / 1024)} KB). Usa un URL esterno o rimuovi un’immagine/avatar.`;
}

export function formatRoomDocumentLimitError(
  projectedBytes: number,
  maxBytes: number = MAX_ROOM_DOCUMENT_BYTES,
): string {
  return `Limite spazio della Stanza Live superato (${Math.ceil(projectedBytes / 1024)} / ${Math.round(maxBytes / 1024)} KB). Rimuovi una mappa o un avatar, oppure usa un URL esterno.`;
}

export interface RoomBudgetCheckableDocument extends RoomImageBudgetSource {
  mapState?: Pick<RoomMapState, 'maps'> | null;
  players?: Record<
    string,
    { trainerSheet?: { avatarUrl?: string } } | undefined
  >;
  npcRoster?: readonly { id?: string; avatarUrl?: string }[];
}

export function validateTrainerAvatarRoomBudget(
  roomDoc: RoomBudgetCheckableDocument,
  playerId: string,
  nextAvatarDataUrl: string,
): string | null {
  const usedImagesBytes = estimateRoomImagesBytes(roomDoc);
  const existingPlayer = roomDoc.players?.[playerId];
  const prevAvatarBytes = estimateDataUrlBytes(
    existingPlayer?.trainerSheet?.avatarUrl ?? '',
  );
  const nextAvatarBytes = estimateDataUrlBytes(nextAvatarDataUrl);
  const projectedImagesBytes =
    Math.max(0, usedImagesBytes - prevAvatarBytes) + nextAvatarBytes;
  if (projectedImagesBytes > MAX_ROOM_IMAGES_BYTES) {
    return formatRoomImageBudgetError(projectedImagesBytes);
  }

  const projectedDoc: RoomBudgetCheckableDocument = {
    ...roomDoc,
    players: {
      ...(roomDoc.players ?? {}),
      [playerId]: existingPlayer
        ? {
            ...existingPlayer,
            trainerSheet: {
              ...existingPlayer.trainerSheet,
              avatarUrl: nextAvatarDataUrl,
            },
          }
        : { trainerSheet: { avatarUrl: nextAvatarDataUrl } },
    },
  };
  const projectedDocBytes = estimateSerializedDocumentBytes(projectedDoc);
  if (projectedDocBytes > MAX_ROOM_DOCUMENT_BYTES) {
    return formatRoomDocumentLimitError(projectedDocBytes);
  }
  return null;
}

export function validateMapTokenAvatarRoomBudget(
  roomDoc: RoomBudgetCheckableDocument,
  options: {
    sceneId: string;
    tokenId: string;
    nextDataUrl: string;
    linkedPlayerId?: string;
    linkedNpcId?: string;
  },
): string | null {
  const { sceneId, tokenId, nextDataUrl, linkedPlayerId, linkedNpcId } =
    options;
  const existingMaps = roomDoc.mapState?.maps ?? [];
  const nextMaps = existingMaps.map((scene) => {
    if (scene.id !== sceneId) return scene;
    return {
      ...scene,
      tokens: (scene.tokens ?? []).map((tok) => {
        if (tok.id !== tokenId) return tok;
        if (linkedPlayerId || linkedNpcId) {
          return { ...tok, customImageUrl: undefined };
        }
        return { ...tok, customImageUrl: nextDataUrl };
      }),
    };
  });

  let nextPlayers = roomDoc.players;
  if (linkedPlayerId) {
    const existingPlayer = roomDoc.players?.[linkedPlayerId];
    nextPlayers = {
      ...(roomDoc.players ?? {}),
      [linkedPlayerId]: existingPlayer
        ? {
            ...existingPlayer,
            trainerSheet: {
              ...existingPlayer.trainerSheet,
              avatarUrl: nextDataUrl,
            },
          }
        : { trainerSheet: { avatarUrl: nextDataUrl } },
    };
  }

  let nextNpcRoster = roomDoc.npcRoster;
  if (!linkedPlayerId && linkedNpcId && Array.isArray(roomDoc.npcRoster)) {
    nextNpcRoster = roomDoc.npcRoster.map((npc) =>
      npc.id === linkedNpcId ? { ...npc, avatarUrl: nextDataUrl } : npc,
    );
  }

  const projectedDoc: RoomBudgetCheckableDocument = {
    ...roomDoc,
    ...(roomDoc.mapState
      ? { mapState: { ...roomDoc.mapState, maps: nextMaps } }
      : {}),
    ...(nextPlayers ? { players: nextPlayers } : {}),
    ...(nextNpcRoster ? { npcRoster: nextNpcRoster } : {}),
  };

  const projectedImagesBytes = estimateRoomImagesBytes(projectedDoc);
  if (projectedImagesBytes > MAX_ROOM_IMAGES_BYTES) {
    return formatRoomImageBudgetError(projectedImagesBytes);
  }

  const projectedDocBytes = estimateSerializedDocumentBytes(projectedDoc);
  if (projectedDocBytes > MAX_ROOM_DOCUMENT_BYTES) {
    return formatRoomDocumentLimitError(projectedDocBytes);
  }
  return null;
}

export function validateMapSceneRoomBudget(
  roomDoc: RoomBudgetCheckableDocument,
  nextScenePatch: Partial<RoomMapScene>,
  editingMapId?: string | null,
): string | null {
  const existingMaps = roomDoc.mapState?.maps ?? [];
  const hasExisting = Boolean(
    editingMapId && existingMaps.some((m) => m.id === editingMapId),
  );
  const projectedMaps: RoomMapScene[] = hasExisting
    ? existingMaps.map((m) =>
        m.id === editingMapId
          ? ({ ...m, ...nextScenePatch } as RoomMapScene)
          : m,
      )
    : [...existingMaps, nextScenePatch as RoomMapScene];

  const projectedDoc: RoomBudgetCheckableDocument = {
    ...roomDoc,
    mapState: {
      ...(roomDoc.mapState ?? {}),
      maps: projectedMaps,
    },
  };

  const currentImagesBytes = estimateRoomImagesBytes(roomDoc);
  const projectedImagesBytes = estimateRoomImagesBytes(projectedDoc);
  const submitsDataImage =
    nextScenePatch.backgroundKind === 'image' &&
    typeof nextScenePatch.imageUrl === 'string' &&
    nextScenePatch.imageUrl.startsWith('data:');
  if (
    projectedImagesBytes > MAX_ROOM_IMAGES_BYTES &&
    (projectedImagesBytes > currentImagesBytes || submitsDataImage)
  ) {
    return formatRoomImageBudgetError(projectedImagesBytes);
  }

  const projectedDocBytes = estimateSerializedDocumentBytes(projectedDoc);
  if (projectedDocBytes > MAX_ROOM_DOCUMENT_BYTES) {
    return formatRoomDocumentLimitError(projectedDocBytes);
  }
  return null;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Impossibile leggere l’immagine selezionata.'));
    };
    img.src = url;
  });
}

/**
 * Ridimensiona e comprime un'immagine mappa in WebP (fallback JPEG) per
 * restare abbondantemente sotto il limite Firestore di 1 MiB per documento.
 */
export async function compressMapImageFile(
  file: File,
  options?: { maxDimension?: number; maxBytes?: number },
): Promise<CompressedMapImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Seleziona un file immagine valido (PNG, JPG, WebP).');
  }

  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_MAP_IMAGE_DIMENSION;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_MAP_IMAGE_BYTES;
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    throw new RangeError('maxDimension must be a finite positive number.');
  }
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new RangeError('maxBytes must be a finite positive number.');
  }

  const img = await loadImageFromFile(file);
  const srcWidth = Math.max(1, img.naturalWidth || img.width || 1);
  const srcHeight = Math.max(1, img.naturalHeight || img.height || 1);
  const aspectRatio = Number((srcWidth / srcHeight).toFixed(3));

  const scaleScales = [1, 0.82, 0.68, 0.54, 0.42];
  const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];
  const mimeCandidates = ['image/webp', 'image/jpeg'];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D non disponibile nel browser.');
  }

  let bestDataUrl = '';
  let bestBytes = Number.POSITIVE_INFINITY;

  for (const scaleFactor of scaleScales) {
    const maxDim = Math.max(320, Math.round(maxDimension * scaleFactor));
    let targetW = srcWidth;
    let targetH = srcHeight;
    if (targetW > maxDim || targetH > maxDim) {
      if (targetW >= targetH) {
        targetW = maxDim;
        targetH = Math.max(1, Math.round((srcHeight * maxDim) / srcWidth));
      } else {
        targetH = maxDim;
        targetW = Math.max(1, Math.round((srcWidth * maxDim) / srcHeight));
      }
    }

    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const mime of mimeCandidates) {
      for (const quality of qualities) {
        const dataUrl = canvas.toDataURL(mime, quality);
        if (!dataUrl.startsWith(`data:${mime}`)) continue;
        const byteSize = estimateDataUrlBytes(dataUrl);
        if (byteSize < bestBytes) {
          bestBytes = byteSize;
          bestDataUrl = dataUrl;
        }
        if (byteSize <= maxBytes) {
          return {
            dataUrl,
            aspectRatio: Math.max(0.5, Math.min(3, aspectRatio)),
            byteSize,
          };
        }
      }
    }
  }

  if (!bestDataUrl) {
    throw new Error('Impossibile comprimere l’immagine selezionata.');
  }

  return {
    dataUrl: bestDataUrl,
    aspectRatio: Math.max(0.5, Math.min(3, aspectRatio)),
    byteSize: bestBytes,
  };
}

export interface CompressedAvatarImage {
  dataUrl: string;
  byteSize: number;
}

/**
 * Esegue center-crop quadrato (160x160) e comprime un avatar giocatore/token
 * in WebP (fallback JPEG) restando sotto ~16 KB per sincronizzazione istantanea
 * su Firestore e localStorage.
 */
export async function compressAvatarImageFile(
  file: File,
  options?: { size?: number; maxBytes?: number },
): Promise<CompressedAvatarImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Seleziona un file immagine valido (PNG, JPG, WebP).');
  }

  const size = options?.size ?? DEFAULT_AVATAR_SIZE;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_AVATAR_BYTES;
  if (!Number.isFinite(size) || size <= 0) {
    throw new RangeError('size must be a finite positive number.');
  }
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new RangeError('maxBytes must be a finite positive number.');
  }

  const img = await loadImageFromFile(file);
  const srcWidth = Math.max(1, img.naturalWidth || img.width || 1);
  const srcHeight = Math.max(1, img.naturalHeight || img.height || 1);
  const cropSide = Math.min(srcWidth, srcHeight);
  const sx = Math.floor((srcWidth - cropSide) / 2);
  const sy = Math.floor((srcHeight - cropSide) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D non disponibile nel browser.');
  }

  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size);

  const mimeCandidates = ['image/webp', 'image/jpeg'];
  const qualities = [0.84, 0.72, 0.58, 0.44, 0.32];

  let bestDataUrl = '';
  let bestBytes = Number.POSITIVE_INFINITY;

  for (const mime of mimeCandidates) {
    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL(mime, quality);
      if (!dataUrl.startsWith(`data:${mime}`)) continue;
      const byteSize = estimateDataUrlBytes(dataUrl);
      if (byteSize < bestBytes) {
        bestBytes = byteSize;
        bestDataUrl = dataUrl;
      }
      if (byteSize <= maxBytes) {
        return { dataUrl, byteSize };
      }
    }
  }

  if (!bestDataUrl) {
    throw new Error('Impossibile comprimere l’avatar selezionato.');
  }

  return { dataUrl: bestDataUrl, byteSize: bestBytes };
}

