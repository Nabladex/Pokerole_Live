import type { RoomMapScene, RoomMapState } from '../types';
import { getOwnRecordValue, isSafeRecordKey } from './recordGuards';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  estimateDataUrlBytes,
  estimateUtf8Bytes,
  extractDataUrlContentType,
  isDataUrl,
  isValidExternalImageUrl,
  sanitizeImageUrl,
  type SanitizeImageUrlOptions,
} from './imageUrlSanitize';

export {
  MAX_AVATAR_DATA_URL_BYTES,
  estimateDataUrlBytes,
  extractDataUrlContentType,
  isDataUrl,
  isValidExternalImageUrl,
  sanitizeImageUrl,
  type SanitizeImageUrlOptions,
};

const MAX_ROOM_MAP_IMAGES_BYTES = 550_000;
export const MAX_ROOM_IMAGES_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const MAX_ROOM_DOCUMENT_BYTES = 950_000;
const DEFAULT_MAX_MAP_IMAGE_DIMENSION = 1280;
const DEFAULT_MAX_MAP_IMAGE_BYTES = 180_000;
const DEFAULT_AVATAR_SIZE = 160;
const DEFAULT_MAX_AVATAR_BYTES = MAX_AVATAR_DATA_URL_BYTES;

export const MAX_MAP_IMAGE_DATA_URL_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const MAX_MAP_ASSET_DATA_URL_BYTES = MAX_MAP_IMAGE_DATA_URL_BYTES;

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

const dataUrlBytes = (url?: string): number =>
  isDataUrl(url) ? estimateDataUrlBytes(url) : 0;

export function estimateMapImagesBytes(maps: readonly RoomMapScene[]): number {
  let total = 0;
  for (const map of maps) {
    total += dataUrlBytes(map.imageUrl);
    if (Array.isArray(map.tokens)) {
      for (const token of map.tokens) {
        total += dataUrlBytes(token.customImageUrl);
      }
    }
  }
  return total;
}

export function estimateRoomImagesBytes(
  source: RoomImageBudgetSource | null | undefined,
): number {
  if (!source) return 0;
  let total = estimateMapImagesBytes(source.maps ?? source.mapState?.maps ?? []);

  if (source.players) {
    const playerList = Array.isArray(source.players)
      ? source.players
      : Object.values(source.players);
    for (const player of playerList) {
      total += dataUrlBytes(player?.trainerSheet?.avatarUrl);
    }
  }

  if (source.npcRoster) {
    for (const npc of source.npcRoster) {
      total += dataUrlBytes(npc?.avatarUrl);
    }
  }

  return total;
}

export function estimateSerializedDocumentBytes(doc: unknown): number {
  const json = JSON.stringify(doc, (_, v) =>
    Array.isArray(v) && v.includes(undefined)
      ? v.filter((x) => x !== undefined)
      : v,
  );
  return json ? estimateUtf8Bytes(json) : 0;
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
  const safePlayerId = isSafeRecordKey(playerId) ? playerId : null;
  const existingPlayer = safePlayerId
    ? getOwnRecordValue(roomDoc.players, safePlayerId)
    : undefined;
  const prevAvatarBytes = estimateDataUrlBytes(
    existingPlayer?.trainerSheet?.avatarUrl ?? '',
  );
  const nextAvatarBytes = estimateDataUrlBytes(nextAvatarDataUrl);
  const projectedImagesBytes =
    Math.max(0, usedImagesBytes - prevAvatarBytes) + nextAvatarBytes;
  if (projectedImagesBytes > MAX_ROOM_IMAGES_BYTES) {
    return formatRoomImageBudgetError(projectedImagesBytes);
  }

  const projectedPlayers = safePlayerId
    ? {
        ...(roomDoc.players ?? {}),
        [safePlayerId]: existingPlayer
          ? {
              ...existingPlayer,
              trainerSheet: {
                ...existingPlayer.trainerSheet,
                avatarUrl: nextAvatarDataUrl,
              },
            }
          : { trainerSheet: { avatarUrl: nextAvatarDataUrl } },
      }
    : roomDoc.players;

  const projectedDoc: RoomBudgetCheckableDocument = {
    ...roomDoc,
    ...(projectedPlayers ? { players: projectedPlayers } : {}),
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
  if (linkedPlayerId && isSafeRecordKey(linkedPlayerId)) {
    const existingPlayer = getOwnRecordValue(roomDoc.players, linkedPlayerId);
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
    isDataUrl(nextScenePatch.imageUrl);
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

type EncodedCandidate =
  | { kind: 'blob'; blob: Blob; mime: string; byteSize: number }
  | { kind: 'dataUrl'; dataUrl: string; mime: string; byteSize: number };

interface MimeProbeState {
  mime: 'image/webp' | 'image/jpeg';
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function estimateBlobDataUrlBytes(blobSize: number, mime: string): number {
  const prefixLength = `data:${mime};base64,`.length;
  return prefixLength + Math.ceil(blobSize / 3) * 4;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size === 0 || blob.type.toLowerCase() !== mime) {
            resolve(null);
            return;
          }
          resolve(blob);
        },
        mime,
        quality,
      );
    } catch {
      resolve(null);
    }
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossibile convertire l’immagine compressa.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Impossibile convertire l’immagine compressa.'));
    };
    reader.readAsDataURL(blob);
  });
}

async function encodeCanvasAtQuality(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
  useToBlob: boolean,
): Promise<EncodedCandidate | null> {
  if (useToBlob) {
    const blob = await canvasToBlob(canvas, mime, quality);
    if (!blob) return null;
    return {
      kind: 'blob',
      blob,
      mime,
      byteSize: estimateBlobDataUrlBytes(blob.size, mime),
    };
  }

  await yieldToEventLoop();
  const dataUrl = canvas.toDataURL(mime, quality);
  if (!dataUrl.startsWith(`data:${mime}`)) return null;
  return {
    kind: 'dataUrl',
    dataUrl,
    mime,
    byteSize: estimateDataUrlBytes(dataUrl),
  };
}

async function encodeWithMimeFallback(
  canvas: HTMLCanvasElement,
  quality: number,
  mimeState: MimeProbeState,
  useToBlob: boolean,
): Promise<EncodedCandidate | null> {
  const candidate = await encodeCanvasAtQuality(
    canvas,
    mimeState.mime,
    quality,
    useToBlob,
  );
  if (candidate) return candidate;

  if (mimeState.mime === 'image/webp') {
    mimeState.mime = 'image/jpeg';
    return encodeCanvasAtQuality(canvas, mimeState.mime, quality, useToBlob);
  }

  return null;
}

/**
 * Adaptive coarse-to-fine binary search over descending quality levels.
 * For 5 quality levels this performs at most 3 encodes per scale (2 when the
 * highest quality already fits or when even the lowest quality exceeds maxBytes).
 */
async function findBestQualityForScale(
  canvas: HTMLCanvasElement,
  qualities: readonly number[],
  maxBytes: number,
  mimeState: MimeProbeState,
  useToBlob: boolean,
): Promise<{
  fitting: EncodedCandidate | null;
  smallest: EncodedCandidate | null;
}> {
  if (qualities.length === 0) {
    return { fitting: null, smallest: null };
  }

  let smallest: EncodedCandidate | null = null;
  const recordCandidate = (candidate: EncodedCandidate) => {
    if (!smallest || candidate.byteSize < smallest.byteSize) {
      smallest = candidate;
    }
  };

  let low = 0;
  let high = qualities.length - 1;
  let fitting: EncodedCandidate | null = null;

  const initialMid = Math.floor((low + high) / 2);
  const initialQuality = qualities[initialMid];
  if (initialQuality === undefined) {
    return { fitting: null, smallest };
  }
  const midCandidate = await encodeWithMimeFallback(
    canvas,
    initialQuality,
    mimeState,
    useToBlob,
  );
  if (!midCandidate) {
    return { fitting: null, smallest };
  }
  recordCandidate(midCandidate);

  if (midCandidate.byteSize <= maxBytes) {
    fitting = midCandidate;
    high = initialMid - 1;
  } else {
    if (high === initialMid) {
      return { fitting: null, smallest };
    }
    const lowestQuality = qualities[high];
    if (lowestQuality === undefined) {
      return { fitting: null, smallest };
    }
    const lowestCandidate = await encodeWithMimeFallback(
      canvas,
      lowestQuality,
      mimeState,
      useToBlob,
    );
    if (!lowestCandidate) {
      return { fitting: null, smallest };
    }
    recordCandidate(lowestCandidate);
    if (lowestCandidate.byteSize > maxBytes) {
      return { fitting: null, smallest };
    }
    fitting = lowestCandidate;
    low = initialMid + 1;
    high -= 1;
  }

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const quality = qualities[mid];
    if (quality === undefined) break;
    const candidate = await encodeWithMimeFallback(
      canvas,
      quality,
      mimeState,
      useToBlob,
    );
    if (!candidate) break;
    recordCandidate(candidate);

    if (candidate.byteSize <= maxBytes) {
      fitting = candidate;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return { fitting, smallest };
}

async function materializeCandidate(
  candidate: EncodedCandidate,
): Promise<{ dataUrl: string; byteSize: number }> {
  if (candidate.kind === 'dataUrl') {
    return { dataUrl: candidate.dataUrl, byteSize: candidate.byteSize };
  }
  const dataUrl = await blobToDataUrl(candidate.blob);
  return { dataUrl, byteSize: estimateDataUrlBytes(dataUrl) };
}

async function drawScaledImage(
  ctx: CanvasRenderingContext2D,
  file: File,
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
): Promise<void> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        resizeWidth: targetW,
        resizeHeight: targetH,
      });
      try {
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      } finally {
        bitmap.close();
      }
      return;
    } catch {
      // Fall back to direct drawImage when createImageBitmap resize options are unsupported.
    }
  }
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);
}

async function drawCroppedAvatar(
  ctx: CanvasRenderingContext2D,
  file: File,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  cropSide: number,
  size: number,
): Promise<void> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, sx, sy, cropSide, cropSide, {
        resizeWidth: size,
        resizeHeight: size,
      });
      try {
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(bitmap, 0, 0, size, size);
      } finally {
        bitmap.close();
      }
      return;
    } catch {
      // Fall back to direct drawImage when createImageBitmap resize options are unsupported.
    }
  }
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size);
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
  const clampedAspectRatio = Math.max(0.5, Math.min(3, aspectRatio));

  const scaleScales = [1, 0.82, 0.68, 0.54, 0.42];
  const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D non disponibile nel browser.');
  }

  const useToBlob = typeof canvas.toBlob === 'function';
  const mimeState: MimeProbeState = { mime: 'image/webp' };
  let bestCandidate: EncodedCandidate | null = null;

  for (const scaleFactor of scaleScales) {
    await yieldToEventLoop();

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
    await drawScaledImage(ctx, file, img, targetW, targetH);
    await yieldToEventLoop();

    const { fitting, smallest } = await findBestQualityForScale(
      canvas,
      qualities,
      maxBytes,
      mimeState,
      useToBlob,
    );
    if (smallest && (!bestCandidate || smallest.byteSize < bestCandidate.byteSize)) {
      bestCandidate = smallest;
    }
    if (fitting) {
      const { dataUrl, byteSize } = await materializeCandidate(fitting);
      return {
        dataUrl,
        aspectRatio: clampedAspectRatio,
        byteSize,
      };
    }
  }

  if (!bestCandidate) {
    throw new Error('Impossibile comprimere l’immagine selezionata.');
  }

  const { dataUrl, byteSize } = await materializeCandidate(bestCandidate);
  return {
    dataUrl,
    aspectRatio: clampedAspectRatio,
    byteSize,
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

  await yieldToEventLoop();
  await drawCroppedAvatar(ctx, file, img, sx, sy, cropSide, size);
  await yieldToEventLoop();

  const qualities = [0.84, 0.72, 0.58, 0.44, 0.32];
  const useToBlob = typeof canvas.toBlob === 'function';
  const mimeState: MimeProbeState = { mime: 'image/webp' };

  const { fitting, smallest } = await findBestQualityForScale(
    canvas,
    qualities,
    maxBytes,
    mimeState,
    useToBlob,
  );
  const winner = fitting ?? smallest;

  if (!winner) {
    throw new Error('Impossibile comprimere l’avatar selezionato.');
  }

  return materializeCandidate(winner);
}

