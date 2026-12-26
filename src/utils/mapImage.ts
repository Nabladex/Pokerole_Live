import type { RoomMapScene, RoomMapState } from '../types';

const MAX_ROOM_MAP_IMAGES_BYTES = 550_000;
export const MAX_ROOM_IMAGES_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const MAX_ROOM_DOCUMENT_BYTES = 950_000;
const DEFAULT_MAX_MAP_IMAGE_DIMENSION = 1280;
const DEFAULT_MAX_MAP_IMAGE_BYTES = 180_000;
const DEFAULT_AVATAR_SIZE = 160;
const DEFAULT_MAX_AVATAR_BYTES = 16_000;

export const MAX_MAP_IMAGE_DATA_URL_BYTES = MAX_ROOM_MAP_IMAGES_BYTES;
export const MAX_MAP_ASSET_DATA_URL_BYTES = MAX_MAP_IMAGE_DATA_URL_BYTES;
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
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 documentation (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 documentation (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 documentation (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast and 240.0.0.0/4 reserved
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

function parseIpv6Part(tokens: string[], allowTrailingIpv4: boolean): number[] | null {
  const hextets: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!token) return null;
    const isLast = i === tokens.length - 1;
    if (allowTrailingIpv4 && isLast && token.includes('.')) {
      const octets = parseIpv4Octets(token);
      if (!octets) return null;
      hextets.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
    hextets.push(Number.parseInt(token, 16));
  }
  return hextets;
}

function parseIpv6Hextets(rawIpv6: string): number[] | null {
  const addr = rawIpv6.split('%')[0];
  if (!addr) return null;

  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) return null;

  const hasCompression = doubleColonParts.length === 2;
  const leftRaw = doubleColonParts[0];
  const rightRaw = hasCompression ? doubleColonParts[1] : '';

  const leftTokens = leftRaw ? leftRaw.split(':') : [];
  const rightTokens = rightRaw ? rightRaw.split(':') : [];

  const leftHextets = parseIpv6Part(leftTokens, !hasCompression);
  if (!leftHextets) return null;
  const rightHextets = parseIpv6Part(rightTokens, hasCompression);
  if (!rightHextets) return null;

  if (hasCompression) {
    const missing = 8 - (leftHextets.length + rightHextets.length);
    if (missing < 1) return null;
    return [
      ...leftHextets,
      ...new Array<number>(missing).fill(0),
      ...rightHextets,
    ];
  }

  if (leftHextets.length !== 8) return null;
  return leftHextets;
}

function isPrivateOrSpecialIpv6(hextets: readonly number[]): boolean {
  const [h0, h1, h2, h3, h4, h5] = hextets;
  if (h0 === undefined) return true;

  // ::/96 IPv4-compatible (also covers ::/128 unspecified and ::1/128 loopback)
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    return true;
  }
  // ::ffff:0:0/96 IPv4-mapped
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0xffff
  ) {
    return true;
  }
  // ::ffff:0:0:0/96 IPv4-translated
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0xffff &&
    h5 === 0
  ) {
    return true;
  }
  // 100::/64 discard-only
  if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true;
  // 64:ff9b::/96 NAT64 well-known prefix
  if (
    h0 === 0x0064 &&
    h1 === 0xff9b &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0
  ) {
    return true;
  }
  // 64:ff9b:1::/48 NAT64 local-use prefix
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0x0001) return true;
  // 2001:db8::/32 documentation
  if (h0 === 0x2001 && h1 === 0x0db8) return true;
  // 2002::/16 6to4
  if (h0 === 0x2002) return true;
  // fc00::/7 unique local addresses
  if ((h0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 link-local addresses
  if ((h0 & 0xffc0) === 0xfe80) return true;
  // ff00::/8 multicast addresses
  if ((h0 & 0xff00) === 0xff00) return true;

  return false;
}

function isPrivateOrLoopbackHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return true;
  }

  if (host.startsWith('[') && host.endsWith(']')) {
    const ipv6 = host.slice(1, -1);
    const hextets = parseIpv6Hextets(ipv6);
    if (!hextets) return true;
    return isPrivateOrSpecialIpv6(hextets);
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

export function extractDataUrlContentType(dataUrl: string): string | null {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = SAFE_RASTER_DATA_URL_RE.exec(trimmed);
  if (!match?.[1]) return null;
  return `image/${match[1].toLowerCase()}`;
}

function estimateUtf8Bytes(text: string): number {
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

