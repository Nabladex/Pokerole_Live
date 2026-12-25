import type { RoomMapScene } from '../types';

export const MAX_ROOM_MAP_IMAGES_BYTES = 550_000;
export const DEFAULT_MAX_MAP_IMAGE_DIMENSION = 1280;
export const DEFAULT_MAX_MAP_IMAGE_BYTES = 180_000;

export interface CompressedMapImage {
  dataUrl: string;
  aspectRatio: number;
  byteSize: number;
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

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl.startsWith('data:')) return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((base64Len * 3) / 4);
}

export function estimateMapImagesBytes(maps: readonly RoomMapScene[]): number {
  let total = 0;
  for (const map of maps) {
    if (map.imageUrl && map.imageUrl.startsWith('data:')) {
      total += estimateDataUrlBytes(map.imageUrl);
    }
  }
  return total;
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

export const DEFAULT_AVATAR_SIZE = 160;
export const DEFAULT_MAX_AVATAR_BYTES = 16_000;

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

