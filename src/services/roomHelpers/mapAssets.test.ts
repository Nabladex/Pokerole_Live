import { describe, expect, it } from 'vitest';
import {
  MapAuthorizationError,
  assertMasterMapActor,
  generateMapAssetId,
  isValidMapAssetId,
  normalizeRoomMapAsset,
} from './map';
import {
  MAX_MAP_ASSET_DATA_URL_BYTES,
  estimateDataUrlBytes,
} from '../../utils/mapImage';

describe('roomHelpers/map — map asset & actor helpers', () => {
  describe('isValidMapAssetId', () => {
    it('accepts valid alphanumeric, underscore, and hyphen IDs up to 128 chars', () => {
      expect(isValidMapAssetId('a')).toBe(true);
      expect(isValidMapAssetId('asset_scene-1_abc123')).toBe(true);
      expect(isValidMapAssetId('A'.repeat(128))).toBe(true);
    });

    it('rejects non-strings, empty strings, invalid characters, and oversized IDs', () => {
      expect(isValidMapAssetId(null)).toBe(false);
      expect(isValidMapAssetId(undefined)).toBe(false);
      expect(isValidMapAssetId(123)).toBe(false);
      expect(isValidMapAssetId({})).toBe(false);
      expect(isValidMapAssetId(['asset_1'])).toBe(false);
      expect(isValidMapAssetId('')).toBe(false);
      expect(isValidMapAssetId('   ')).toBe(false);
      expect(isValidMapAssetId('asset 1')).toBe(false);
      expect(isValidMapAssetId('asset.png')).toBe(false);
      expect(isValidMapAssetId('../escape')).toBe(false);
      expect(isValidMapAssetId('folder/asset')).toBe(false);
      expect(isValidMapAssetId('a'.repeat(129))).toBe(false);
    });

    it('rejects dangerous prototype keys', () => {
      expect(isValidMapAssetId('__proto__')).toBe(false);
      expect(isValidMapAssetId('constructor')).toBe(false);
      expect(isValidMapAssetId('prototype')).toBe(false);
    });
  });

  describe('generateMapAssetId', () => {
    it('generates valid asset IDs with and without sceneId', () => {
      const noScene = generateMapAssetId();
      expect(isValidMapAssetId(noScene)).toBe(true);
      expect(noScene.startsWith('asset_')).toBe(true);

      const withScene = generateMapAssetId('scene_forest-1');
      expect(isValidMapAssetId(withScene)).toBe(true);
      expect(withScene.startsWith('asset_scene_forest-1_')).toBe(true);
    });

    it('sanitizes unsafe sceneId characters and caps total length to 128', () => {
      const sanitized = generateMapAssetId('../scene/bad!@# 99');
      expect(isValidMapAssetId(sanitized)).toBe(true);
      expect(sanitized.startsWith('asset_scenebad99_')).toBe(true);

      const onlyUnsafe = generateMapAssetId('///...!!!');
      expect(isValidMapAssetId(onlyUnsafe)).toBe(true);
      expect(onlyUnsafe.startsWith('asset_')).toBe(true);

      const veryLong = generateMapAssetId('s'.repeat(200));
      expect(isValidMapAssetId(veryLong)).toBe(true);
      expect(veryLong.length).toBeLessThanOrEqual(128);
      expect(veryLong.startsWith(`asset_${'s'.repeat(24)}_`)).toBe(true);
    });
  });

  describe('normalizeRoomMapAsset', () => {
    const validDataUrl = 'data:image/png;base64,AAAA';
    const expectedBytes = estimateDataUrlBytes(validDataUrl);

    it('normalizes a valid asset document and computes byteSize from sanitized dataUrl', () => {
      const normalized = normalizeRoomMapAsset({
        assetId: 'asset_scene1_abc',
        sceneId: '  scene-1  ',
        dataUrl: validDataUrl,
        contentType: 'image/png',
        byteSize: expectedBytes,
        updatedAt: 1700000000000,
      });

      expect(normalized).toEqual({
        assetId: 'asset_scene1_abc',
        sceneId: 'scene-1',
        dataUrl: validDataUrl,
        contentType: 'image/png',
        byteSize: expectedBytes,
        updatedAt: 1700000000000,
      });
    });

    it('ignores spoofed or invalid external byteSize values and always returns actualByteSize', () => {
      for (const spoofedByteSize of [
        1,
        999_999_999,
        -50,
        0,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        '42',
        undefined,
      ]) {
        const normalized = normalizeRoomMapAsset({
          assetId: 'asset_spoof_1',
          sceneId: 'scene-1',
          dataUrl: validDataUrl,
          contentType: 'image/png',
          byteSize: spoofedByteSize,
          updatedAt: 100,
        });
        expect(normalized).not.toBeNull();
        expect(normalized?.byteSize).toBe(expectedBytes);
      }
    });

    it('uses expectedAssetId when assetId is omitted and rejects mismatched assetId', () => {
      const fallback = normalizeRoomMapAsset(
        {
          sceneId: 'scene-1',
          dataUrl: validDataUrl,
        },
        'asset_expected_1',
      );
      expect(fallback?.assetId).toBe('asset_expected_1');
      expect(fallback?.contentType).toBe('image/png');
      expect(fallback?.updatedAt).toBe(0);

      const mismatch = normalizeRoomMapAsset(
        {
          assetId: 'asset_other_2',
          sceneId: 'scene-1',
          dataUrl: validDataUrl,
        },
        'asset_expected_1',
      );
      expect(mismatch).toBeNull();
    });

    it('normalizes mismatched contentType, truncates long sceneId, and sanitizes invalid updatedAt', () => {
      const longSceneId = 'x'.repeat(160);
      const normalized = normalizeRoomMapAsset({
        assetId: 'asset_norm_1',
        sceneId: longSceneId,
        dataUrl: 'data:image/webp;base64,BBBB',
        contentType: 'image/jpeg',
        updatedAt: -10,
      });

      expect(normalized).not.toBeNull();
      expect(normalized?.sceneId).toBe('x'.repeat(128));
      expect(normalized?.contentType).toBe('image/webp');
      expect(normalized?.updatedAt).toBe(0);
    });

    it('rejects non-objects, invalid assetId, missing sceneId, external https URLs, and oversized data URLs', () => {
      expect(normalizeRoomMapAsset(null)).toBeNull();
      expect(normalizeRoomMapAsset('str')).toBeNull();
      expect(normalizeRoomMapAsset([])).toBeNull();

      expect(
        normalizeRoomMapAsset({
          assetId: '__proto__',
          sceneId: 'scene-1',
          dataUrl: validDataUrl,
        }),
      ).toBeNull();

      expect(
        normalizeRoomMapAsset({
          assetId: 'asset_ok_1',
          sceneId: '   ',
          dataUrl: validDataUrl,
        }),
      ).toBeNull();

      expect(
        normalizeRoomMapAsset({
          assetId: 'asset_ok_1',
          sceneId: 'scene-1',
          dataUrl: 'https://example.com/map.png',
        }),
      ).toBeNull();

      expect(
        normalizeRoomMapAsset({
          assetId: 'asset_ok_1',
          sceneId: 'scene-1',
          dataUrl: 'data:text/plain;base64,SGVsbG8=',
        }),
      ).toBeNull();

      const oversizedBase64Len = Math.ceil((MAX_MAP_ASSET_DATA_URL_BYTES + 1024) * 1.4);
      expect(
        normalizeRoomMapAsset({
          assetId: 'asset_ok_1',
          sceneId: 'scene-1',
          dataUrl: `data:image/webp;base64,${'A'.repeat(oversizedBase64Len)}`,
        }),
      ).toBeNull();
    });
  });

  describe('assertMasterMapActor', () => {
    it('allows undefined actor and master actor', () => {
      expect(() => assertMasterMapActor(undefined)).not.toThrow();
      expect(() => assertMasterMapActor({ role: 'master' })).not.toThrow();
      expect(() =>
        assertMasterMapActor({ role: 'master', playerId: 'plr_master' }),
      ).not.toThrow();
    });

    it('throws MapAuthorizationError for player actor', () => {
      expect(() =>
        assertMasterMapActor({ role: 'player', playerId: 'plr_alice' }),
      ).toThrow(MapAuthorizationError);
      expect(() => assertMasterMapActor({ role: 'player' })).toThrow(
        'Azione consentita solo al Master della stanza.',
      );
    });
  });
});
