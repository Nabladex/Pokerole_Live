import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveTokenLiveSheet } from '../components/map/tokenSheetResolver';
import { normalizeTrainer } from '../engine/trainer';
import {
  applyPatchMapScene,
  applyPatchMapToken,
  applyUpsertMapScene,
  applyUpsertMapToken,
  normalizeRoomMapState,
} from '../services/roomHelpers/map';
import { applyMasterUpdatePlayerTrainerInRoomDoc } from '../services/roomHelpers/masterEdit';
import {
  normalizeNpcRoster,
  normalizeRoomPlayerTrainerSheet,
} from '../services/roomHelpers/normalize';
import {
  RoomImageBudgetLimitError,
  buildFreshRoomDocument,
  saveRoomMapAsset,
} from '../services/roomService';
import type { MapToken, NpcTrainer, RoomMapScene, Trainer } from '../types';
import * as imageUrlSanitizeModule from './imageUrlSanitize';
import * as mapImageModule from './mapImage';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  MAX_MAP_ASSET_DATA_URL_BYTES,
  MAX_MAP_IMAGE_DATA_URL_BYTES,
  MAX_ROOM_DOCUMENT_BYTES,
  MAX_ROOM_IMAGES_BYTES,
  compressAvatarImageFile,
  compressMapImageFile,
  estimateDataUrlBytes,
  estimateMapImagesBytes,
  estimateRoomImagesBytes,
  estimateSerializedDocumentBytes,
  extractDataUrlContentType,
  formatRoomDocumentLimitError,
  formatRoomImageBudgetError,
  isDataUrl,
  isValidExternalImageUrl,
  sanitizeImageUrl,
  validateMapSceneRoomBudget,
  validateMapTokenAvatarRoomBudget,
  validateTrainerAvatarRoomBudget,
} from './mapImage';

const FIRESTORE_MAX_DOCUMENT_BYTES = 1_048_576;

function makeBase64DataUrl(decodedBytes: number, mime = 'image/webp'): string {
  const base64Len = Math.ceil(decodedBytes / 3) * 4;
  return `data:${mime};base64,${'A'.repeat(base64Len)}`;
}

function makeScene(
  id: string,
  imageUrl?: string,
  tokens: MapToken[] = [],
): RoomMapScene {
  return {
    id,
    name: `Scene ${id}`,
    mode: 'tactical',
    backgroundKind: imageUrl ? 'image' : 'preset',
    ...(imageUrl ? { imageUrl } : { presetId: 'blank-grid' }),
    aspectRatio: 1.5,
    showGrid: true,
    snapToGrid: true,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens,
    hotspots: [],
    updatedAt: 1000,
  };
}

function makeToken(id: string, overrides: Partial<MapToken> = {}): MapToken {
  return {
    id,
    kind: 'trainer',
    name: `Token ${id}`,
    affiliation: 'ally',
    x: 50,
    y: 50,
    size: 1,
    currentHp: 6,
    maxHp: 6,
    currentWill: 4,
    maxWill: 4,
    movementCells: 4,
    initiative: 8,
    statuses: [],
    ...overrides,
  };
}

describe('UTF-8 room image budgeting and document size estimation', () => {
  it('estimateDataUrlBytes returns exact UTF-8 string byte length (~33% higher than decoded binary bytes)', () => {
    const decodedBytes = 180_000;
    const dataUrl = makeBase64DataUrl(decodedBytes);
    const exactUtf8 = new TextEncoder().encode(dataUrl).byteLength;

    expect(estimateDataUrlBytes(dataUrl)).toBe(exactUtf8);
    // Base64 encoding expands binary payload by 4/3 (~33.3%) plus the data: header
    expect(estimateDataUrlBytes(dataUrl)).toBeGreaterThan(
      Math.floor(decodedBytes * 1.33),
    );
    expect(estimateDataUrlBytes('https://example.com/map.webp')).toBe(0);
    expect(estimateDataUrlBytes('')).toBe(0);
  });

  it('estimateMapImagesBytes and estimateRoomImagesBytes sum maps, token custom images, player avatars, and NPC avatars', () => {
    const mapBg = makeBase64DataUrl(120_000);
    const tokenImg = makeBase64DataUrl(12_000);
    const playerAvatar = makeBase64DataUrl(15_000);
    const npcAvatar = makeBase64DataUrl(14_000);

    const scenes = [
      makeScene('m1', mapBg, [
        makeToken('t1', { customImageUrl: tokenImg }),
        makeToken('t2', { customImageUrl: 'https://example.com/ext.png' }),
      ]),
      makeScene('m2', 'https://example.com/external-map.webp'),
    ];

    expect(estimateMapImagesBytes(scenes)).toBe(
      estimateDataUrlBytes(mapBg) + estimateDataUrlBytes(tokenImg),
    );

    const roomTotal = estimateRoomImagesBytes({
      mapState: { maps: scenes },
      players: {
        p1: { trainerSheet: { avatarUrl: playerAvatar } },
        p2: { trainerSheet: { avatarUrl: 'https://example.com/p2.png' } },
      },
      npcRoster: [
        { avatarUrl: npcAvatar },
        { avatarUrl: undefined },
      ],
    });

    expect(roomTotal).toBe(
      estimateDataUrlBytes(mapBg) +
        estimateDataUrlBytes(tokenImg) +
        estimateDataUrlBytes(playerAvatar) +
        estimateDataUrlBytes(npcAvatar),
    );
  });

  it('catches the 3-map, 4-player, 6-NPC, 6-token overflow scenario before Firestore 1 MiB limit', () => {
    const mapUrl = makeBase64DataUrl(180_000); // ~240,023 UTF-8 bytes each
    const avatarUrl = makeBase64DataUrl(16_000); // ~21,359 UTF-8 bytes each

    const duplicateTokens = Array.from({ length: 6 }, (_, i) =>
      makeToken(`dup-${i}`, {
        linkedTrainerPlayerId: i < 4 ? `p${i + 1}` : undefined,
        linkedNpcId: i >= 4 ? `npc-${i - 3}` : undefined,
        customImageUrl: avatarUrl,
      }),
    );

    const maps = [
      makeScene('m1', mapUrl, duplicateTokens),
      makeScene('m2', mapUrl),
      makeScene('m3', mapUrl),
    ];

    const players = Object.fromEntries(
      Array.from({ length: 4 }, (_, i) => [
        `p${i + 1}`,
        { trainerSheet: { avatarUrl } },
      ]),
    );
    const npcRoster = Array.from({ length: 6 }, (_, i) => ({
      id: `npc-${i + 1}`,
      avatarUrl,
    }));

    const roomImageBytesWithDupes = estimateRoomImagesBytes({
      mapState: { maps },
      players,
      npcRoster,
    });
    expect(roomImageBytesWithDupes).toBeGreaterThan(MAX_ROOM_IMAGES_BYTES);

    // Simulate ~50 KB of non-image room state (combat logs, teams, journal, etc.)
    const nonImageState = 'x'.repeat(50_000);
    const projectedDoc = {
      roomCode: 'PIKA-1234',
      mapState: { activeMapId: 'm1', maps },
      players,
      npcRoster,
      nonImageState,
    };

    const serializedBytes = estimateSerializedDocumentBytes(projectedDoc);
    expect(serializedBytes).toBeGreaterThan(FIRESTORE_MAX_DOCUMENT_BYTES);
    expect(serializedBytes).toBeGreaterThan(MAX_ROOM_DOCUMENT_BYTES);

    // Removing the 6 duplicate customImageUrl copies saves 6 * avatarUrl bytes
    const dedupedMaps = [
      makeScene(
        'm1',
        mapUrl,
        duplicateTokens.map(({ customImageUrl: _unused, ...rest }) => rest),
      ),
      makeScene('m2', mapUrl),
      makeScene('m3', mapUrl),
    ];
    const roomImageBytesDeduped = estimateRoomImagesBytes({
      mapState: { maps: dedupedMaps },
      players,
      npcRoster,
    });
    expect(roomImageBytesWithDupes - roomImageBytesDeduped).toBe(
      6 * estimateDataUrlBytes(avatarUrl),
    );

    expect(formatRoomImageBudgetError(roomImageBytesWithDupes)).toContain('KB');
    expect(formatRoomDocumentLimitError(serializedBytes)).toContain('KB');
  });

  it('resolves linked trainer and NPC avatars without token.customImageUrl and keeps legacy customImageUrl working', () => {
    const trainerAvatar = makeBase64DataUrl(4_000);
    const npcAvatar = makeBase64DataUrl(4_000);
    const legacyAvatar = makeBase64DataUrl(2_000);

    const localTrainer: Trainer = {
      name: 'Ash',
      ageGroup: 'teen',
      rank: 'starter',
      nature: 'Audace',
      concept: 'Allenatore',
      dexterity: 2,
      strength: 2,
      vitality: 2,
      insight: 2,
      throwSkill: 2,
      money: 500,
      badges: 0,
      avatarUrl: trainerAvatar,
    };
    const npc: NpcTrainer = {
      id: 'npc-brock',
      name: 'Brock',
      title: 'Capopalestra',
      rank: 'rookie',
      team: [],
      avatarUrl: npcAvatar,
    };

    const ctx = {
      isRoomLive: false,
      localPlayerId: 'local',
      localTrainer,
      localTeam: [],
      players: {},
      wildRoster: [],
      npcRoster: [npc],
      speciesMap: {},
      defenseMode: 'videogame' as const,
    };

    // Linked trainer token without customImageUrl resolves trainer.avatarUrl
    const linkedTrainerToken = makeToken('tok-trainer', {
      kind: 'trainer',
      linkedTrainerPlayerId: 'local',
      customImageUrl: undefined,
    });
    expect(resolveTokenLiveSheet(linkedTrainerToken, ctx).avatarUrl).toBe(
      trainerAvatar,
    );

    // Linked NPC token without customImageUrl resolves npc.avatarUrl
    const linkedNpcToken = makeToken('tok-npc', {
      kind: 'npc',
      linkedNpcId: 'npc-brock',
      customImageUrl: undefined,
    });
    expect(resolveTokenLiveSheet(linkedNpcToken, ctx).avatarUrl).toBe(npcAvatar);

    // Legacy token with customImageUrl still renders when linked sheet has no avatar
    const legacyNpcToken = makeToken('tok-legacy', {
      kind: 'npc',
      linkedNpcId: 'npc-no-avatar',
      customImageUrl: legacyAvatar,
    });
    const legacyCtx = {
      ...ctx,
      npcRoster: [{ ...npc, id: 'npc-no-avatar', avatarUrl: undefined }],
    };
    expect(resolveTokenLiveSheet(legacyNpcToken, legacyCtx).avatarUrl).toBe(
      legacyAvatar,
    );
  });
});

describe('isValidExternalImageUrl and non-base64 data URL sizing', () => {
  it('validates public https URLs and rejects http, private/loopback, credentials, or unsafe schemes', () => {
    expect(isValidExternalImageUrl('https://example.com/map.webp')).toBe(true);
    expect(
      isValidExternalImageUrl('  https://cdn.example.org/maps/arena.png?v=1  '),
    ).toBe(true);
    expect(isValidExternalImageUrl('  http://cdn.example.org/a.png  ')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('http://127.0.0.1:8080/marker.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://localhost/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://sub.localhost/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://127.0.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://10.0.0.5/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://172.16.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://172.31.255.254/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://172.32.0.1/map.png')).toBe(true);
    expect(
      isValidExternalImageUrl(
        'https://[2606:2800:220:1:248:1893:25c8:1946]/map.png',
      ),
    ).toBe(true);
    expect(isValidExternalImageUrl('https://192.168.1.10/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://169.254.169.254/latest')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://100.64.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://100.127.255.254/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://192.0.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://192.0.2.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://198.18.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://198.19.255.254/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://198.51.100.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://203.0.113.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://224.0.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://240.0.0.1/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[::]/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[::1]/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[fc00::1]/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[fd12:3456::1]/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://[fe80::1]/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[ff02::1]/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[100::1]/map.png')).toBe(false);
    expect(isValidExternalImageUrl('https://[2001:db8::1]/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://[::127.0.0.1]/map.png')).toBe(
      false,
    );
    expect(
      isValidExternalImageUrl('https://[::ffff:127.0.0.1]/map.png'),
    ).toBe(false);
    expect(
      isValidExternalImageUrl('https://[::ffff:0:127.0.0.1]/map.png'),
    ).toBe(false);
    expect(
      isValidExternalImageUrl('https://[64:ff9b::127.0.0.1]/map.png'),
    ).toBe(false);
    expect(isValidExternalImageUrl('https://[64:ff9b:1::1]/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://[2002:7f00:1::]/map.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://user:pass@example.com/a.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('https://user@example.com/a.png')).toBe(
      false,
    );
    expect(isValidExternalImageUrl('')).toBe(false);
    expect(isValidExternalImageUrl('   ')).toBe(false);
    expect(isValidExternalImageUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isValidExternalImageUrl('javascript:alert(1)')).toBe(false);
    expect(isValidExternalImageUrl('ftp://example.com/file.png')).toBe(false);
    expect(isValidExternalImageUrl('/relative/path.png')).toBe(false);
  });

  it('measures exact UTF-8 bytes for non-base64 and multibyte data URLs', () => {
    const svgDataUrl = 'data:image/svg+xml,<svg>★</svg>';
    expect(estimateDataUrlBytes(svgDataUrl)).toBe(
      new TextEncoder().encode(svgDataUrl).byteLength,
    );
    const plainDataUrl = 'data:text/plain,hello';
    expect(estimateDataUrlBytes(plainDataUrl)).toBe(plainDataUrl.length);
  });

  it('does not export internal-only default compression constants', () => {
    expect('DEFAULT_MAX_MAP_IMAGE_DIMENSION' in mapImageModule).toBe(false);
    expect('DEFAULT_MAX_MAP_IMAGE_BYTES' in mapImageModule).toBe(false);
    expect('DEFAULT_AVATAR_SIZE' in mapImageModule).toBe(false);
    expect('DEFAULT_MAX_AVATAR_BYTES' in mapImageModule).toBe(false);
  });
});

describe('compressMapImageFile and compressAvatarImageFile', () => {
  const originalImage = globalThis.Image;
  const originalDocument = globalThis.document;
  const originalFileReader = globalThis.FileReader;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalImage === undefined) {
      delete (globalThis as Record<string, unknown>).Image;
    } else {
      globalThis.Image = originalImage;
    }
    if (originalDocument === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      globalThis.document = originalDocument;
    }
    if (originalFileReader === undefined) {
      delete (globalThis as Record<string, unknown>).FileReader;
    } else {
      globalThis.FileReader = originalFileReader;
    }
  });

  function setupMockDom(options: {
    naturalWidth: number;
    naturalHeight: number;
    failImageLoad?: boolean;
    noCanvasContext?: boolean;
    toDataURL?: (mime: string, quality?: number) => string;
    toBlob?: (
      mime: string,
      quality: number | undefined,
      canvas: { width: number; height: number },
    ) => Blob | null;
  }) {
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-image');
    const revokeObjectURL = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    class MockImage {
      naturalWidth = options.naturalWidth;
      naturalHeight = options.naturalHeight;
      width = options.naturalWidth;
      height = options.naturalHeight;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => {
          if (options.failImageLoad) {
            this.onerror?.();
          } else {
            this.onload?.();
          }
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const readAsDataURLCalls: Blob[] = [];
    if (options.toBlob) {
      class MockFileReader {
        result: string | ArrayBuffer | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;

        readAsDataURL(blob: Blob) {
          readAsDataURLCalls.push(blob);
          void blob.arrayBuffer().then((buf) => {
            const bytes = new Uint8Array(buf);
            let binary = '';
            const chunkSize = 0x8000;
            for (let i = 0; i < bytes.length; i += chunkSize) {
              binary += String.fromCharCode(
                ...bytes.subarray(i, i + chunkSize),
              );
            }
            const base64 = btoa(binary);
            this.result = `data:${blob.type};base64,${base64}`;
            this.onload?.();
          });
        }
      }
      globalThis.FileReader = MockFileReader as unknown as typeof FileReader;
    }

    const clearRect = vi.fn();
    const drawImage = vi.fn();
    const toDataURL = vi.fn((mime: string, quality?: number) =>
      options.toDataURL
        ? options.toDataURL(mime, quality)
        : `data:${mime};base64,AAAA`,
    );
    const canvas: {
      width: number;
      height: number;
      getContext: ReturnType<typeof vi.fn>;
      toDataURL: ReturnType<typeof vi.fn>;
      toBlob?: ReturnType<typeof vi.fn>;
    } = {
      width: 0,
      height: 0,
      getContext: vi.fn(() =>
        options.noCanvasContext ? null : { clearRect, drawImage },
      ),
      toDataURL,
    };

    if (options.toBlob) {
      const toBlobHandler = options.toBlob;
      canvas.toBlob = vi.fn(
        (callback: BlobCallback, mime?: string, quality?: number) => {
          setTimeout(() => {
            const resolvedMime = mime ?? 'image/png';
            callback(toBlobHandler(resolvedMime, quality, canvas));
          }, 0);
        },
      );
    }

    globalThis.document = {
      createElement: vi.fn(() => canvas),
    } as unknown as Document;

    return {
      createObjectURL,
      revokeObjectURL,
      canvas,
      clearRect,
      drawImage,
      toDataURL,
      readAsDataURLCalls,
    };
  }

  it('rejects non-image files in both compression helpers', async () => {
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(compressMapImageFile(textFile)).rejects.toThrow(
      'Seleziona un file immagine valido',
    );
    await expect(compressAvatarImageFile(textFile)).rejects.toThrow(
      'Seleziona un file immagine valido',
    );
  });

  it('rejects non-positive and non-finite options with RangeError', async () => {
    const imgFile = new File(['x'], 'map.png', { type: 'image/png' });
    const invalidValues = [
      0,
      -1,
      -100,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (const bad of invalidValues) {
      await expect(
        compressMapImageFile(imgFile, { maxDimension: bad }),
      ).rejects.toThrow(RangeError);
      await expect(
        compressMapImageFile(imgFile, { maxBytes: bad }),
      ).rejects.toThrow(RangeError);
      await expect(
        compressAvatarImageFile(imgFile, { size: bad }),
      ).rejects.toThrow(RangeError);
      await expect(
        compressAvatarImageFile(imgFile, { maxBytes: bad }),
      ).rejects.toThrow(RangeError);
    }
  });

  it('compresses a map image, scales to maxDimension, clamps aspectRatio, and falls back to JPEG', async () => {
    const { canvas, drawImage, revokeObjectURL } = setupMockDom({
      naturalWidth: 4000,
      naturalHeight: 1000,
      toDataURL: (mime) =>
        mime === 'image/webp'
          ? 'data:image/png;base64,UNSUPPORTED'
          : `data:${mime};base64,${'A'.repeat(40)}`,
    });

    const imgFile = new File(['x'], 'wide.png', { type: 'image/png' });
    const result = await compressMapImageFile(imgFile, {
      maxDimension: 1000,
      maxBytes: 10_000,
    });

    expect(canvas.width).toBe(1000);
    expect(canvas.height).toBe(250);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1000, 250);
    expect(result.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(result.aspectRatio).toBe(3); // clamped from 4.0 to max 3
    expect(result.byteSize).toBe(estimateDataUrlBytes(result.dataUrl));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
  });

  it('center-crops and compresses an avatar image to the requested square size', async () => {
    const { canvas, drawImage, revokeObjectURL } = setupMockDom({
      naturalWidth: 300,
      naturalHeight: 200,
      toDataURL: (mime) => `data:${mime};base64,${'B'.repeat(24)}`,
    });

    const imgFile = new File(['x'], 'avatar.png', { type: 'image/png' });
    const result = await compressAvatarImageFile(imgFile, {
      size: 128,
      maxBytes: 5_000,
    });

    expect(canvas.width).toBe(128);
    expect(canvas.height).toBe(128);
    expect(drawImage).toHaveBeenCalledWith(
      expect.anything(),
      50,
      0,
      200,
      200,
      0,
      0,
      128,
      128,
    );
    expect(result.dataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(result.byteSize).toBe(estimateDataUrlBytes(result.dataUrl));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
  });

  it('throws clear errors when canvas 2D context or compression output is unavailable', async () => {
    const imgFile = new File(['x'], 'map.png', { type: 'image/png' });

    setupMockDom({
      naturalWidth: 400,
      naturalHeight: 400,
      noCanvasContext: true,
    });
    await expect(compressMapImageFile(imgFile)).rejects.toThrow(
      'Canvas 2D non disponibile',
    );
    await expect(compressAvatarImageFile(imgFile)).rejects.toThrow(
      'Canvas 2D non disponibile',
    );

    setupMockDom({
      naturalWidth: 400,
      naturalHeight: 400,
      toDataURL: () => 'data:image/png;base64,INVALID_MIME',
    });
    await expect(compressMapImageFile(imgFile)).rejects.toThrow(
      'Impossibile comprimere',
    );
    await expect(compressAvatarImageFile(imgFile)).rejects.toThrow(
      'Impossibile comprimere',
    );
  });

  it('prefers canvas.toBlob, converts only the winning Blob via FileReader, and matches estimateDataUrlBytes', async () => {
    const encodedCalls: Array<{
      width: number;
      height: number;
      mime: string;
      quality: number | undefined;
    }> = [];

    const { canvas, toDataURL, readAsDataURLCalls } = setupMockDom({
      naturalWidth: 3840,
      naturalHeight: 2160,
      toBlob: (mime, quality = 0.8, c) => {
        encodedCalls.push({
          width: c.width,
          height: c.height,
          mime,
          quality,
        });
        // Scale 0 (1280x720): too big at all qualities
        // Scale 1 (1050x591): fits at quality <= 0.60
        const decodedBytes =
          c.width >= 1200
            ? Math.round(220_000 * quality) + 120_000
            : Math.round(180_000 * quality) + 20_000;
        return new Blob([new Uint8Array(decodedBytes)], { type: mime });
      },
    });

    const imgFile = new File(['x'], '4k-map.png', { type: 'image/png' });
    const result = await compressMapImageFile(imgFile, {
      maxDimension: 1280,
      maxBytes: 180_000,
    });

    expect(toDataURL).not.toHaveBeenCalled();
    expect(canvas.toBlob).toHaveBeenCalled();
    // Only WebP was used (never fell back to JPEG)
    expect(encodedCalls.every((c) => c.mime === 'image/webp')).toBe(true);
    // At most 3 encodes per scale: scale 0 early-exits in 2 (0.6, 0.36), scale 1 finds 0.6 in 3 (0.6, 0.82, 0.72)
    const callsByWidth = new Map<number, number>();
    for (const call of encodedCalls) {
      callsByWidth.set(call.width, (callsByWidth.get(call.width) ?? 0) + 1);
    }
    for (const count of callsByWidth.values()) {
      expect(count).toBeLessThanOrEqual(3);
    }
    expect(encodedCalls.length).toBeLessThanOrEqual(5);

    // FileReader converts only the single winning Blob
    expect(readAsDataURLCalls).toHaveLength(1);
    expect(result.dataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(result.byteSize).toBe(estimateDataUrlBytes(result.dataUrl));
    expect(result.byteSize).toBeLessThanOrEqual(180_000);
    expect(
      sanitizeImageUrl(result.dataUrl, {
        maxDataUrlBytes: MAX_MAP_IMAGE_DATA_URL_BYTES,
      }),
    ).toBe(result.dataUrl);
  });

  it('prefers canvas.toBlob and converts only the winning Blob in compressAvatarImageFile', async () => {
    const encodedCalls: Array<{ mime: string; quality: number | undefined }> = [];

    const { canvas, toDataURL, readAsDataURLCalls } = setupMockDom({
      naturalWidth: 800,
      naturalHeight: 600,
      toBlob: (mime, quality = 0.8) => {
        encodedCalls.push({ mime, quality });
        // Only quality <= 0.44 fits under 16,000 data URL bytes (~11,982 decoded bytes)
        const decodedBytes = Math.round(25_000 * quality);
        return new Blob([new Uint8Array(decodedBytes)], { type: mime });
      },
    });

    const imgFile = new File(['x'], 'avatar.png', { type: 'image/png' });
    const result = await compressAvatarImageFile(imgFile, {
      size: 160,
      maxBytes: 16_000,
    });

    expect(toDataURL).not.toHaveBeenCalled();
    expect(canvas.toBlob).toHaveBeenCalled();
    expect(encodedCalls.every((c) => c.mime === 'image/webp')).toBe(true);
    expect(encodedCalls.length).toBeLessThanOrEqual(3);
    expect(readAsDataURLCalls).toHaveLength(1);
    expect(result.dataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(result.byteSize).toBe(estimateDataUrlBytes(result.dataUrl));
    expect(result.byteSize).toBeLessThanOrEqual(16_000);
    expect(
      sanitizeImageUrl(result.dataUrl, {
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      }),
    ).toBe(result.dataUrl);
  });

  it('probes image/webp once per run and falls back to image/jpeg across subsequent scales when unsupported', async () => {
    const mimeCalls: string[] = [];

    const { readAsDataURLCalls } = setupMockDom({
      naturalWidth: 2000,
      naturalHeight: 1000,
      toBlob: (mime, quality = 0.8, c) => {
        mimeCalls.push(mime);
        if (mime === 'image/webp') {
          // Simulate browser returning PNG fallback when WebP is unsupported
          return new Blob([new Uint8Array(100)], { type: 'image/png' });
        }
        const decodedBytes = c.width >= 1200 ? 250_000 : Math.round(10_000 * quality);
        return new Blob([new Uint8Array(decodedBytes)], { type: 'image/jpeg' });
      },
    });

    const imgFile = new File(['x'], 'map.jpg', { type: 'image/jpeg' });
    const result = await compressMapImageFile(imgFile, {
      maxDimension: 1280,
      maxBytes: 50_000,
    });

    expect(mimeCalls.filter((m) => m === 'image/webp')).toHaveLength(1);
    expect(mimeCalls.filter((m) => m === 'image/jpeg').length).toBeGreaterThanOrEqual(2);
    expect(readAsDataURLCalls).toHaveLength(1);
    expect(result.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(result.byteSize).toBe(estimateDataUrlBytes(result.dataUrl));
  });

  it('yields to the event loop during multi-pass compression in both toBlob and toDataURL modes', async () => {
    // 1. toBlob mode
    setupMockDom({
      naturalWidth: 2400,
      naturalHeight: 1600,
      toBlob: (mime, quality = 0.8, c) => {
        const decodedBytes =
          c.width >= 900 ? 200_000 : Math.round(5_000 * quality);
        return new Blob([new Uint8Array(decodedBytes)], { type: mime });
      },
    });

    const imgFile = new File(['x'], 'large.png', { type: 'image/png' });
    let toBlobTicks = 0;
    let toBlobRunning = true;
    const scheduleToBlobTick = () => {
      if (!toBlobRunning) return;
      toBlobTicks += 1;
      setTimeout(scheduleToBlobTick, 0);
    };
    setTimeout(scheduleToBlobTick, 0);

    const blobResult = await compressMapImageFile(imgFile, {
      maxDimension: 1280,
      maxBytes: 20_000,
    });
    toBlobRunning = false;

    expect(toBlobTicks).toBeGreaterThanOrEqual(2);
    expect(blobResult.byteSize).toBe(estimateDataUrlBytes(blobResult.dataUrl));

    // 2. toDataURL fallback mode
    setupMockDom({
      naturalWidth: 2400,
      naturalHeight: 1600,
      toDataURL: (mime, quality = 0.8) => {
        const len = quality > 0.5 ? 25_000 : 1_000;
        return `data:${mime};base64,${'A'.repeat(len)}`;
      },
    });

    let fallbackTicks = 0;
    let fallbackRunning = true;
    const scheduleFallbackTick = () => {
      if (!fallbackRunning) return;
      fallbackTicks += 1;
      setTimeout(scheduleFallbackTick, 0);
    };
    setTimeout(scheduleFallbackTick, 0);

    const fallbackResult = await compressAvatarImageFile(imgFile, {
      size: 160,
      maxBytes: 5_000,
    });
    fallbackRunning = false;

    expect(fallbackTicks).toBeGreaterThanOrEqual(2);
    expect(fallbackResult.byteSize).toBe(
      estimateDataUrlBytes(fallbackResult.dataUrl),
    );
  });
});

describe('sanitizeImageUrl and shared normalizer/mutator validation', () => {
  const HTTP_LOOPBACK = 'http://127.0.0.1:8080/marker.png';
  const SVG_DATA_URL = 'data:image/svg+xml;base64,PHN2Zy8+';
  const JS_SCHEME = 'javascript:void(0)';
  const OVERSIZED_AVATAR_DATA_URL = `data:image/png;base64,${'A'.repeat(64_000)}`;
  const OVERSIZED_MAP_DATA_URL = `data:image/webp;base64,${'A'.repeat(MAX_MAP_IMAGE_DATA_URL_BYTES + 100)}`;
  const VALID_WEBP_DATA_URL = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const VALID_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';
  const VALID_GIF_DATA_URL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  const VALID_HTTPS_URL = 'https://example.com/map.png';

  it('sanitizeImageUrl allows safe raster base64 data URLs within byte cap and optional public https URLs', () => {
    expect(sanitizeImageUrl(`  ${VALID_WEBP_DATA_URL}  `)).toBe(
      VALID_WEBP_DATA_URL,
    );
    expect(sanitizeImageUrl(VALID_JPEG_DATA_URL)).toBe(VALID_JPEG_DATA_URL);
    expect(sanitizeImageUrl(VALID_PNG_DATA_URL)).toBe(VALID_PNG_DATA_URL);
    expect(sanitizeImageUrl(VALID_GIF_DATA_URL)).toBe(VALID_GIF_DATA_URL);

    // External HTTPS disabled by default
    expect(sanitizeImageUrl(VALID_HTTPS_URL)).toBeUndefined();
    expect(
      sanitizeImageUrl(VALID_HTTPS_URL, { allowExternalHttps: false }),
    ).toBeUndefined();
    expect(
      sanitizeImageUrl(`  ${VALID_HTTPS_URL}  `, { allowExternalHttps: true }),
    ).toBe(VALID_HTTPS_URL);
    expect(
      sanitizeImageUrl('https://172.32.0.1/map.png', {
        allowExternalHttps: true,
      }),
    ).toBe('https://172.32.0.1/map.png');
    expect(
      sanitizeImageUrl(
        'https://[2606:2800:220:1:248:1893:25c8:1946]/map.png',
        { allowExternalHttps: true },
      ),
    ).toBe('https://[2606:2800:220:1:248:1893:25c8:1946]/map.png');

    // Disallowed schemes, SVG, non-base64 data URLs, credentials, private hosts, oversized data URLs
    const disallowed = [
      null,
      undefined,
      123,
      '',
      '   ',
      HTTP_LOOPBACK,
      'http://example.com/map.png',
      SVG_DATA_URL,
      'data:image/svg+xml,<svg/>',
      'data:image/png,raw-non-base64',
      'data:image/png;base64,',
      'data:text/html;base64,PHNjcmlwdD4=',
      JS_SCHEME,
      'https://localhost:3000/img.png',
      'https://127.0.0.1/img.png',
      'https://10.0.0.1/img.png',
      'https://100.64.0.1/map.png',
      'https://172.16.0.1/img.png',
      'https://192.0.0.1/map.png',
      'https://192.0.2.1/map.png',
      'https://192.168.1.1/img.png',
      'https://198.18.0.1/map.png',
      'https://198.51.100.1/map.png',
      'https://203.0.113.1/map.png',
      'https://224.0.0.1/map.png',
      'https://240.0.0.1/map.png',
      'https://169.254.169.254/img.png',
      'https://[::]/img.png',
      'https://[::1]/img.png',
      'https://[::127.0.0.1]/map.png',
      'https://[::ffff:127.0.0.1]/map.png',
      'https://[::ffff:0:127.0.0.1]/map.png',
      'https://[64:ff9b::127.0.0.1]/map.png',
      'https://[64:ff9b:1::1]/map.png',
      'https://[2002:7f00:1::]/map.png',
      'https://[100::1]/map.png',
      'https://[2001:db8::1]/map.png',
      'https://[fc00::1]/img.png',
      'https://[fe80::1]/img.png',
      'https://[ff02::1]/map.png',
      'https://user:pass@example.com/img.png',
      OVERSIZED_AVATAR_DATA_URL,
    ];

    for (const candidate of disallowed) {
      expect(
        sanitizeImageUrl(candidate, {
          allowExternalHttps: true,
          maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
        }),
      ).toBeUndefined();
    }
  });

  it('strips disallowed and oversized image URLs across all normalizers', () => {
    // normalizeRoomPlayerTrainerSheet
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: VALID_HTTPS_URL })?.avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: HTTP_LOOPBACK })?.avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: SVG_DATA_URL })?.avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: JS_SCHEME })?.avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: OVERSIZED_AVATAR_DATA_URL })
        ?.avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: VALID_WEBP_DATA_URL })
        ?.avatarUrl,
    ).toBe(VALID_WEBP_DATA_URL);

    // normalizeNpcRoster
    const normalizedNpcs = normalizeNpcRoster([
      { id: 'npc-1', name: 'Test', avatarUrl: SVG_DATA_URL, team: [] },
      { id: 'npc-2', name: 'Ext', avatarUrl: VALID_HTTPS_URL, team: [] },
      { id: 'npc-3', name: 'Ok', avatarUrl: VALID_JPEG_DATA_URL, team: [] },
    ]);
    expect(normalizedNpcs[0].avatarUrl).toBeUndefined();
    expect(
      Object.prototype.hasOwnProperty.call(normalizedNpcs[0], 'avatarUrl'),
    ).toBe(false);
    expect(normalizedNpcs[1].avatarUrl).toBeUndefined();
    expect(normalizedNpcs[2].avatarUrl).toBe(VALID_JPEG_DATA_URL);

    // normalizeRoomMapState -> normalizeScene & normalizeToken
    const mapState = normalizeRoomMapState({
      activeMapId: 'm1',
      maps: [
        {
          id: 'm1',
          name: 'M',
          mode: 'tactical',
          backgroundKind: 'image',
          imageUrl: JS_SCHEME,
          tokens: [
            {
              id: 't1',
              kind: 'trainer',
              name: 'T',
              affiliation: 'ally',
              customImageUrl: HTTP_LOOPBACK,
            },
            {
              id: 't2',
              kind: 'trainer',
              name: 'T2',
              affiliation: 'ally',
              customImageUrl: VALID_HTTPS_URL,
            },
            {
              id: 't3',
              kind: 'trainer',
              name: 'T3',
              affiliation: 'ally',
              customImageUrl: VALID_PNG_DATA_URL,
            },
          ],
        },
        {
          id: 'm2',
          name: 'M2',
          mode: 'tactical',
          backgroundKind: 'image',
          imageUrl: VALID_HTTPS_URL,
          tokens: [],
        },
        {
          id: 'm3',
          name: 'M3',
          mode: 'tactical',
          backgroundKind: 'image',
          imageUrl: OVERSIZED_MAP_DATA_URL,
          tokens: [],
        },
      ],
    });
    expect(mapState.maps[0].imageUrl).toBeUndefined();
    expect(mapState.maps[0].tokens[0].customImageUrl).toBeUndefined();
    expect(mapState.maps[0].tokens[1].customImageUrl).toBeUndefined();
    expect(mapState.maps[0].tokens[2].customImageUrl).toBe(VALID_PNG_DATA_URL);
    expect(mapState.maps[1].imageUrl).toBe(VALID_HTTPS_URL);
    expect(mapState.maps[2].imageUrl).toBeUndefined();

    // normalizeTrainer
    expect(
      normalizeTrainer({ name: 'Ash', avatarUrl: VALID_HTTPS_URL }).avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeTrainer({ name: 'Ash', avatarUrl: SVG_DATA_URL }).avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeTrainer({ name: 'Ash', avatarUrl: HTTP_LOOPBACK }).avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeTrainer({ name: 'Ash', avatarUrl: OVERSIZED_AVATAR_DATA_URL })
        .avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeTrainer({ name: 'Ash', avatarUrl: VALID_WEBP_DATA_URL })
        .avatarUrl,
    ).toBe(VALID_WEBP_DATA_URL);
  });

  it('strips disallowed image URLs in map and master-edit mutators', () => {
    const baseState = normalizeRoomMapState({
      activeMapId: 'm1',
      maps: [makeScene('m1', VALID_HTTPS_URL, [makeToken('t1')])],
    });

    // applyUpsertMapScene strips invalid URLs and preserves valid public HTTPS
    const upsertedBadScene = applyUpsertMapScene(
      baseState,
      makeScene('m2', HTTP_LOOPBACK),
    );
    expect(upsertedBadScene.maps[1].imageUrl).toBeUndefined();
    expect(
      Object.prototype.hasOwnProperty.call(upsertedBadScene.maps[1], 'imageUrl'),
    ).toBe(false);

    const patchedBadScene = applyPatchMapScene(baseState, 'm1', {
      imageUrl: SVG_DATA_URL,
    });
    expect(patchedBadScene.maps[0].imageUrl).toBeUndefined();

    // applyUpsertMapToken & applyPatchMapToken reject external HTTPS and unsafe schemes, allow raster data URLs
    const upsertedBadToken = applyUpsertMapToken(
      baseState,
      'm1',
      makeToken('t2', { customImageUrl: VALID_HTTPS_URL }),
    );
    expect(upsertedBadToken.maps[0].tokens[1].customImageUrl).toBeUndefined();

    const upsertedGoodToken = applyUpsertMapToken(
      baseState,
      'm1',
      makeToken('t3', { customImageUrl: VALID_GIF_DATA_URL }),
    );
    expect(upsertedGoodToken.maps[0].tokens[1].customImageUrl).toBe(
      VALID_GIF_DATA_URL,
    );

    const patchedBadToken = applyPatchMapToken(upsertedGoodToken, 'm1', 't3', {
      customImageUrl: JS_SCHEME,
    });
    expect(patchedBadToken.maps[0].tokens[1].customImageUrl).toBeUndefined();

    // applyMasterUpdatePlayerTrainerInRoomDoc rejects unsafe/external/oversized avatarUrl
    const roomDoc = buildFreshRoomDocument({
      roomCode: 'SAFE-1234',
      hostId: 'master-1',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-1',
      now: 1000,
    });

    const badMasterEdit = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'master-1',
      { trainerSheetPatch: { avatarUrl: SVG_DATA_URL } },
      'patch-bad',
      2000,
    );
    expect(badMasterEdit.ok).toBe(false);

    const badExternalMasterEdit = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'master-1',
      { trainerSheetPatch: { avatarUrl: VALID_HTTPS_URL } },
      'patch-ext',
      2001,
    );
    expect(badExternalMasterEdit.ok).toBe(false);

    const badOversizedMasterEdit = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'master-1',
      { trainerSheetPatch: { avatarUrl: OVERSIZED_AVATAR_DATA_URL } },
      'patch-big',
      2002,
    );
    expect(badOversizedMasterEdit.ok).toBe(false);

    const goodMasterEdit = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      'master-1',
      { trainerSheetPatch: { avatarUrl: VALID_WEBP_DATA_URL } },
      'patch-ok',
      2003,
    );
    expect(goodMasterEdit.ok).toBe(true);
    expect(goodMasterEdit.updatedEntry?.trainerSheet?.avatarUrl).toBe(
      VALID_WEBP_DATA_URL,
    );
  });
});

describe('upload dialog projected room document and image budget validators', () => {
  it('validateTrainerAvatarRoomBudget rejects when projected total document exceeds MAX_ROOM_DOCUMENT_BYTES even with images under MAX_ROOM_IMAGES_BYTES', () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'DLG-1001',
      hostId: 'p1',
      masterUid: 'u1',
      trainerName: 'Ash',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });
    const heavyNonImageDoc = {
      ...baseDoc,
      campaignJournal: {
        pinnedSummary: 'x'.repeat(940_000),
        objectives: [],
        entries: [],
        updatedAt: 1000,
      },
    };
    const avatar15k = `data:image/webp;base64,${'A'.repeat(15_000)}`;

    const docErr = validateTrainerAvatarRoomBudget(
      heavyNonImageDoc,
      'p1',
      avatar15k,
    );
    expect(docErr).not.toBeNull();
    expect(docErr).toContain('Limite spazio della Stanza Live');

    const imgHeavyDoc = {
      ...baseDoc,
      mapState: {
        activeMapId: 'm1',
        updatedAt: 1000,
        maps: [
          makeScene('m1', `data:image/webp;base64,${'B'.repeat(545_000)}`),
        ],
      },
    };
    const imgErr = validateTrainerAvatarRoomBudget(
      imgHeavyDoc,
      'p1',
      avatar15k,
    );
    expect(imgErr).not.toBeNull();
    expect(imgErr).toContain('Spazio immagini stanza insufficiente');

    expect(
      validateTrainerAvatarRoomBudget(baseDoc, 'p1', avatar15k),
    ).toBeNull();
  });

  it('validateMapTokenAvatarRoomBudget rejects linked trainer and unlinked token uploads over MAX_ROOM_DOCUMENT_BYTES', () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'DLG-1002',
      hostId: 'p1',
      masterUid: 'u1',
      trainerName: 'Ash',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });
    const heavyDoc = {
      ...baseDoc,
      mapState: {
        activeMapId: 'm1',
        updatedAt: 1000,
        maps: [
          makeScene('m1', undefined, [
            {
              id: 'tok-1',
              name: 'Ash',
              kind: 'trainer',
              affiliation: 'ally',
              x: 50,
              y: 50,
              size: 1,
              color: '#267D73',
              currentHp: 4,
              maxHp: 4,
              movementCells: 6,
              initiative: 2,
              statuses: [],
              linkedTrainerPlayerId: 'p1',
            },
          ]),
        ],
      },
      campaignJournal: {
        pinnedSummary: 'x'.repeat(940_000),
        objectives: [],
        entries: [],
        updatedAt: 1000,
      },
    };
    const avatar15k = `data:image/webp;base64,${'A'.repeat(15_000)}`;

    const linkedErr = validateMapTokenAvatarRoomBudget(heavyDoc, {
      sceneId: 'm1',
      tokenId: 'tok-1',
      nextDataUrl: avatar15k,
      linkedPlayerId: 'p1',
    });
    expect(linkedErr).not.toBeNull();
    expect(linkedErr).toContain('Limite spazio della Stanza Live');

    const unlinkedErr = validateMapTokenAvatarRoomBudget(heavyDoc, {
      sceneId: 'm1',
      tokenId: 'tok-1',
      nextDataUrl: avatar15k,
    });
    expect(unlinkedErr).not.toBeNull();
    expect(unlinkedErr).toContain('Limite spazio della Stanza Live');
  });

  it('validateMapSceneRoomBudget rejects new or edited map submissions over MAX_ROOM_DOCUMENT_BYTES or MAX_ROOM_IMAGES_BYTES', () => {
    const baseDoc = buildFreshRoomDocument({
      roomCode: 'DLG-1003',
      hostId: 'p1',
      masterUid: 'u1',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'p-init',
      now: 1000,
    });
    const heavyNonImageDoc = {
      ...baseDoc,
      campaignJournal: {
        pinnedSummary: 'x'.repeat(900_000),
        objectives: [],
        entries: [],
        updatedAt: 1000,
      },
    };
    const mapImage80k = `data:image/webp;base64,${'A'.repeat(80_000)}`;

    const docErr = validateMapSceneRoomBudget(
      heavyNonImageDoc,
      makeScene('map-new', mapImage80k),
    );
    expect(docErr).not.toBeNull();
    expect(docErr).toContain('Limite spazio della Stanza Live');

    const imgHeavyDoc = {
      ...baseDoc,
      mapState: {
        activeMapId: 'm1',
        updatedAt: 1000,
        maps: [
          makeScene('m1', `data:image/webp;base64,${'B'.repeat(500_000)}`),
        ],
      },
    };
    const imgErr = validateMapSceneRoomBudget(
      imgHeavyDoc,
      makeScene('map-new', mapImage80k),
    );
    expect(imgErr).not.toBeNull();
    expect(imgErr).toContain('Spazio immagini stanza insufficiente');

    // Editing an existing map to replace its 500 KB image with an 80 KB image succeeds
    expect(
      validateMapSceneRoomBudget(
        imgHeavyDoc,
        { backgroundKind: 'image', imageUrl: mapImage80k },
        'm1',
      ),
    ).toBeNull();
  });

  it('supports imageAssetId references alongside legacy inline/HTTPS imageUrl without counting offloaded assets against root image budget', () => {
    expect(MAX_MAP_ASSET_DATA_URL_BYTES).toBeLessThan(FIRESTORE_MAX_DOCUMENT_BYTES);
    expect(extractDataUrlContentType('data:image/webp;base64,AAAA')).toBe('image/webp');
    expect(extractDataUrlContentType('data:image/jpeg;base64,AAAA')).toBe('image/jpeg');
    expect(extractDataUrlContentType('data:image/svg+xml;base64,AAAA')).toBeNull();

    const legacyDataUrl = makeBase64DataUrl(12_000, 'image/webp');
    const normalized = normalizeRoomMapState({
      activeMapId: 'asset-map',
      round: 1,
      updatedAt: 1000,
      maps: [
        {
          ...makeScene('asset-map'),
          backgroundKind: 'image',
          presetId: undefined,
          imageAssetId: 'asset_scene1_abc123',
        },
        makeScene('legacy-map', legacyDataUrl),
        makeScene('https-map', 'https://cdn.example.com/map.webp'),
        {
          ...makeScene('bad-asset-map'),
          backgroundKind: 'image',
          presetId: undefined,
          imageAssetId: '../invalid/path',
        },
      ],
    });

    expect(normalized.maps[0].imageAssetId).toBe('asset_scene1_abc123');
    expect(normalized.maps[0].imageUrl).toBeUndefined();
    expect(normalized.maps[1].imageUrl).toBe(legacyDataUrl);
    expect(normalized.maps[2].imageUrl).toBe('https://cdn.example.com/map.webp');
    expect(normalized.maps[3].imageAssetId).toBeUndefined();

    // Offloaded imageAssetId scene contributes 0 bytes to root map image budget
    expect(estimateMapImagesBytes([normalized.maps[0]])).toBe(0);

    // Patching metadata preserves imageAssetId; switching to preset clears it
    const renamed = applyPatchMapScene(normalized, 'asset-map', { name: 'Renamed' });
    expect(renamed.maps[0].imageAssetId).toBe('asset_scene1_abc123');

    const switchedToPreset = applyPatchMapScene(renamed, 'asset-map', {
      backgroundKind: 'preset',
      presetId: 'blank-grid',
    });
    expect(switchedToPreset.maps[0].imageAssetId).toBeUndefined();
  });

  it('re-exports lightweight imageUrlSanitize helpers identically from mapImage', () => {
    expect(mapImageModule.MAX_AVATAR_DATA_URL_BYTES).toBe(
      imageUrlSanitizeModule.MAX_AVATAR_DATA_URL_BYTES,
    );
    expect(mapImageModule.sanitizeImageUrl).toBe(
      imageUrlSanitizeModule.sanitizeImageUrl,
    );
    expect(mapImageModule.isValidExternalImageUrl).toBe(
      imageUrlSanitizeModule.isValidExternalImageUrl,
    );
    expect(mapImageModule.extractDataUrlContentType).toBe(
      imageUrlSanitizeModule.extractDataUrlContentType,
    );
    expect(mapImageModule.isDataUrl).toBe(
      imageUrlSanitizeModule.isDataUrl,
    );
    expect(mapImageModule.estimateDataUrlBytes).toBe(
      imageUrlSanitizeModule.estimateDataUrlBytes,
    );
  });

  it('isDataUrl and estimateDataUrlBytes handle uppercase, mixed-case, and whitespace-padded data URLs', () => {
    const lowerPng = 'data:image/png;base64,AAAA';
    const upperPng = 'DATA:IMAGE/PNG;base64,AAAA';
    const mixedWebp = 'DaTa:Image/WebP;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const paddedUpper = `  \t${upperPng}\n  `;
    const paddedLower = `  ${lowerPng}  `;
    const utf8UpperSvg = '  DATA:image/svg+xml,<svg>★</svg>  ';

    expect(isDataUrl(lowerPng)).toBe(true);
    expect(isDataUrl(upperPng)).toBe(true);
    expect(isDataUrl(mixedWebp)).toBe(true);
    expect(isDataUrl(paddedUpper)).toBe(true);
    expect(isDataUrl(paddedLower)).toBe(true);
    expect(isDataUrl('https://example.com/map.webp')).toBe(false);
    expect(isDataUrl('')).toBe(false);
    expect(isDataUrl('   ')).toBe(false);
    expect(isDataUrl(null)).toBe(false);
    expect(isDataUrl(undefined)).toBe(false);
    expect(isDataUrl(42)).toBe(false);

    const exactUpperBytes = new TextEncoder().encode(upperPng).byteLength;
    const exactMixedBytes = new TextEncoder().encode(mixedWebp).byteLength;
    const exactUtf8SvgBytes = new TextEncoder().encode(utf8UpperSvg.trim()).byteLength;

    expect(estimateDataUrlBytes(upperPng)).toBe(exactUpperBytes);
    expect(estimateDataUrlBytes(mixedWebp)).toBe(exactMixedBytes);
    expect(estimateDataUrlBytes(paddedUpper)).toBe(exactUpperBytes);
    expect(estimateDataUrlBytes(paddedLower)).toBe(
      new TextEncoder().encode(lowerPng).byteLength,
    );
    expect(estimateDataUrlBytes(utf8UpperSvg)).toBe(exactUtf8SvgBytes);
    expect(estimateDataUrlBytes('   ')).toBe(0);
    expect(estimateDataUrlBytes('HTTPS://example.com/map.webp')).toBe(0);
  });

  it('sanitizeImageUrl canonicalizes valid uppercase/mixed-case data URL headers while preserving payload casing and rejects oversized ones across caps and normalizers', () => {
    const validUpper = 'DATA:IMAGE/PNG;BASE64,iVBORw0KGgo=';
    const expectedUpper = 'data:image/png;base64,iVBORw0KGgo=';
    const validMixed = 'DaTa:Image/WebP;Base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const expectedMixed = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const oversizedUpperAvatar = `DATA:IMAGE/PNG;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_BYTES + 100)}`;
    const oversizedMixedAvatar = `DaTa:Image/WebP;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_BYTES + 100)}`;
    const oversizedPaddedAvatar = `  DATA:IMAGE/JPEG;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_BYTES + 100)}  `;
    const oversizedUpperMap = `DATA:IMAGE/PNG;base64,${'A'.repeat(MAX_MAP_IMAGE_DATA_URL_BYTES + 100)}`;
    const oversizedMixedMap = `DaTa:Image/WebP;base64,${'A'.repeat(MAX_MAP_IMAGE_DATA_URL_BYTES + 100)}`;

    // Canonicalizes valid uppercase and mixed-case headers while preserving base64 payload casing
    expect(sanitizeImageUrl(validUpper)).toBe(expectedUpper);
    expect(sanitizeImageUrl(`  ${validUpper}  `)).toBe(expectedUpper);
    expect(sanitizeImageUrl(validMixed)).toBe(expectedMixed);

    // Rejects oversized uppercase, mixed-case, and whitespace-padded data URLs
    expect(
      sanitizeImageUrl(oversizedUpperAvatar, {
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      }),
    ).toBeUndefined();
    expect(
      sanitizeImageUrl(oversizedMixedAvatar, {
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      }),
    ).toBeUndefined();
    expect(
      sanitizeImageUrl(oversizedPaddedAvatar, {
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      }),
    ).toBeUndefined();
    expect(
      sanitizeImageUrl(oversizedUpperMap, {
        maxDataUrlBytes: MAX_MAP_IMAGE_DATA_URL_BYTES,
      }),
    ).toBeUndefined();
    expect(
      sanitizeImageUrl(oversizedMixedMap, {
        maxDataUrlBytes: MAX_MAP_IMAGE_DATA_URL_BYTES,
      }),
    ).toBeUndefined();

    // Engine and room normalizers enforce limits on uppercase/mixed-case data URLs
    expect(
      normalizeTrainer({ avatarUrl: oversizedUpperAvatar }).avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeTrainer({ avatarUrl: validUpper }).avatarUrl,
    ).toBe(expectedUpper);
    expect(
      normalizeRoomPlayerTrainerSheet({ avatarUrl: oversizedMixedAvatar })
        ?.avatarUrl,
    ).toBeUndefined();
    expect(
      normalizeNpcRoster([
        { id: 'npc-1', name: 'Brock', avatarUrl: oversizedUpperAvatar } as NpcTrainer,
      ])[0]?.avatarUrl,
    ).toBeUndefined();

    const roomState = normalizeRoomMapState({
      activeMapId: 'm-upper',
      round: 1,
      updatedAt: 1000,
      maps: [
        makeScene('m-upper', oversizedUpperMap, [
          makeToken('tok-upper', { customImageUrl: oversizedMixedAvatar }),
        ]),
      ],
    });
    expect(roomState.maps[0]?.imageUrl).toBeUndefined();
    expect(roomState.maps[0]?.tokens[0]?.customImageUrl).toBeUndefined();
  });

  it('room image budget estimators and validators count uppercase and mixed-case data URLs toward MAX_ROOM_IMAGES_BYTES', () => {
    const upperMapBg = `DATA:IMAGE/PNG;base64,${'A'.repeat(250_000)}`;
    const mixedTokenImg = `DaTa:Image/WebP;base64,${'B'.repeat(12_000)}`;
    const upperPlayerAvatar = `DATA:IMAGE/JPEG;base64,${'C'.repeat(14_000)}`;
    const paddedNpcAvatar = `  DaTa:Image/Png;base64,${'D'.repeat(14_000)}  `;

    const scenes = [
      makeScene('m-upper', upperMapBg, [
        makeToken('t-mixed', { customImageUrl: mixedTokenImg }),
      ]),
    ];

    expect(estimateMapImagesBytes(scenes)).toBe(
      estimateDataUrlBytes(upperMapBg) + estimateDataUrlBytes(mixedTokenImg),
    );

    const roomDoc = {
      mapState: { maps: scenes },
      players: {
        p1: { trainerSheet: { avatarUrl: upperPlayerAvatar } },
      },
      npcRoster: [{ id: 'npc-1', avatarUrl: paddedNpcAvatar }],
    };

    expect(estimateRoomImagesBytes(roomDoc)).toBe(
      estimateDataUrlBytes(upperMapBg) +
        estimateDataUrlBytes(mixedTokenImg) +
        estimateDataUrlBytes(upperPlayerAvatar) +
        estimateDataUrlBytes(paddedNpcAvatar),
    );

    // Room near 550 KB budget using uppercase map data URLs
    const nearCapDoc = {
      mapState: {
        maps: [
          makeScene('m1', `DATA:IMAGE/PNG;base64,${'A'.repeat(270_000)}`),
          makeScene('m2', `DaTa:Image/WebP;base64,${'B'.repeat(270_000)}`),
        ],
      },
      players: {
        p1: { trainerSheet: {} },
      },
      npcRoster: [{ id: 'npc-1' }],
    };

    const avatar15kUpper = `DATA:IMAGE/PNG;base64,${'E'.repeat(15_000)}`;
    const trainerBudgetErr = validateTrainerAvatarRoomBudget(
      nearCapDoc,
      'p1',
      avatar15kUpper,
    );
    expect(trainerBudgetErr).not.toBeNull();
    expect(trainerBudgetErr).toContain('Spazio immagini stanza insufficiente');

    const tokenDoc = {
      ...nearCapDoc,
      mapState: {
        maps: [
          ...nearCapDoc.mapState.maps,
          makeScene('m3', undefined, [makeToken('t1')]),
        ],
      },
    };
    const tokenBudgetErr = validateMapTokenAvatarRoomBudget(tokenDoc, {
      sceneId: 'm3',
      tokenId: 't1',
      nextDataUrl: avatar15kUpper,
    });
    expect(tokenBudgetErr).not.toBeNull();
    expect(tokenBudgetErr).toContain('Spazio immagini stanza insufficiente');

    // validateMapSceneRoomBudget counts uppercase data URLs in both existing and submitted patches
    const sceneBudgetErr = validateMapSceneRoomBudget(
      nearCapDoc,
      makeScene('m-new', `DATA:IMAGE/PNG;base64,${'F'.repeat(20_000)}`),
    );
    expect(sceneBudgetErr).not.toBeNull();
    expect(sceneBudgetErr).toContain('Spazio immagini stanza insufficiente');

    // Even when existing room is already over budget, submitting an uppercase data image still triggers budget error
    const overCapDoc = {
      mapState: {
        maps: [
          makeScene('m1', `DATA:IMAGE/PNG;base64,${'A'.repeat(560_000)}`),
        ],
      },
    };
    const overCapSubmitErr = validateMapSceneRoomBudget(
      overCapDoc,
      {
        backgroundKind: 'image',
        imageUrl: `DATA:IMAGE/PNG;base64,${'B'.repeat(555_000)}`,
      },
      'm1',
    );
    expect(overCapSubmitErr).not.toBeNull();
    expect(overCapSubmitErr).toContain('Spazio immagini stanza insufficiente');
  });

  it('saveRoomMapAsset throws RoomImageBudgetLimitError for oversized uppercase and leading-whitespace data URLs', async () => {
    const oversizedUpper = `DATA:IMAGE/PNG;base64,${'A'.repeat(MAX_MAP_ASSET_DATA_URL_BYTES + 100)}`;
    const oversizedPadded = `   data:image/webp;base64,${'B'.repeat(MAX_MAP_ASSET_DATA_URL_BYTES + 100)}   `;

    await expect(
      saveRoomMapAsset('ROOM01', {
        sceneId: 'scene-upper',
        dataUrl: oversizedUpper,
      }),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);

    await expect(
      saveRoomMapAsset('ROOM01', {
        sceneId: 'scene-padded',
        dataUrl: oversizedPadded,
      }),
    ).rejects.toBeInstanceOf(RoomImageBudgetLimitError);
  });
});

