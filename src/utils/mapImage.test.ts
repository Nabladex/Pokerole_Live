import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveTokenLiveSheet } from '../components/map/tokenSheetResolver';
import type { MapToken, NpcTrainer, RoomMapScene, Trainer } from '../types';
import * as mapImageModule from './mapImage';
import {
  FIRESTORE_MAX_DOCUMENT_BYTES,
  MAX_ROOM_DOCUMENT_BYTES,
  MAX_ROOM_IMAGES_BYTES,
  compressAvatarImageFile,
  compressMapImageFile,
  estimateDataUrlBytes,
  estimateMapImagesBytes,
  estimateRoomImagesBytes,
  estimateSerializedDocumentBytes,
  formatRoomDocumentLimitError,
  formatRoomImageBudgetError,
  isValidExternalImageUrl,
} from './mapImage';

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
  it('validates http/https URLs and rejects invalid or unsafe schemes', () => {
    expect(isValidExternalImageUrl('https://example.com/map.webp')).toBe(true);
    expect(isValidExternalImageUrl('  http://cdn.example.org/a.png  ')).toBe(
      true,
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
  });

  function setupMockDom(options: {
    naturalWidth: number;
    naturalHeight: number;
    failImageLoad?: boolean;
    noCanvasContext?: boolean;
    toDataURL?: (mime: string, quality?: number) => string;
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

    const clearRect = vi.fn();
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() =>
        options.noCanvasContext ? null : { clearRect, drawImage },
      ),
      toDataURL: vi.fn((mime: string, quality?: number) =>
        options.toDataURL
          ? options.toDataURL(mime, quality)
          : `data:${mime};base64,AAAA`,
      ),
    };

    globalThis.document = {
      createElement: vi.fn(() => canvas),
    } as unknown as Document;

    return { createObjectURL, revokeObjectURL, canvas, clearRect, drawImage };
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
});
