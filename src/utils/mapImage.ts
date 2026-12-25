import type { RoomMapScene, RoomMapState } from '../types';

export const MAX_ROOM_MAP_IMAGES_BYTES = 550_000;
export const MAX_ROOM_IMAGES_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const FIRESTORE_MAX_DOCUMENT_BYTES = 1_048_576;
export const MAX_ROOM_DOCUMENT_BYTES = 950_000;
const DEFAULT_MAX_MAP_IMAGE_DIMENSION = 1280;
const DEFAULT_MAX_MAP_IMAGE_BYTES = 180_000;

const utf8Encoder = new TextEncoder();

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

export function isValidExternalImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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

const DEFAULT_AVATAR_SIZE = 160;
const DEFAULT_MAX_AVATAR_BYTES = 16_000;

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

