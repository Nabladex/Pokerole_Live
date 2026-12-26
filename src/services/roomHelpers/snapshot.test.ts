import { describe, expect, it } from 'vitest';
import type { RoomMapState } from '../../types';
import { makeTestRoomDoc } from '../firestoreTestHarness';
import type { RoomPlayerEntry } from './shared';
import {
  exportLiveRoomSnapshotJson,
  isSafeSnapshotPlayerKey,
  stripSnapshotPlayerAuthUid,
  type LiveRoomCampaignSnapshot,
} from './snapshot';

function makeImageMapState(imageAssetId: string): RoomMapState {
  return {
    activeMapId: 'map-1',
    round: 1,
    updatedAt: 1700000000000,
    maps: [
      {
        id: 'map-1',
        name: 'Bosco Smeraldo',
        mode: 'tactical',
        backgroundKind: 'image',
        imageAssetId,
        aspectRatio: 16 / 9,
        showGrid: true,
        snapToGrid: true,
        gridCols: 20,
        gridRows: 15,
        metersPerCell: 2,
        terrain: {},
        fogEnabled: false,
        fogCells: [],
        tokens: [],
        hotspots: [],
        updatedAt: 1700000000000,
      },
    ],
  };
}

describe('roomHelpers/snapshot', () => {
  describe('isSafeSnapshotPlayerKey', () => {
    it('accepts valid player keys', () => {
      expect(isSafeSnapshotPlayerKey('plr_alice')).toBe(true);
      expect(isSafeSnapshotPlayerKey('player-123')).toBe(true);
      expect(isSafeSnapshotPlayerKey('p1')).toBe(true);
    });

    it('rejects slash characters', () => {
      expect(isSafeSnapshotPlayerKey('a/b')).toBe(false);
      expect(isSafeSnapshotPlayerKey('/')).toBe(false);
      expect(isSafeSnapshotPlayerKey('plr_alice/sub')).toBe(false);
    });

    it('rejects dots, prototype keys, empty strings, and non-strings', () => {
      expect(isSafeSnapshotPlayerKey('a.b')).toBe(false);
      expect(isSafeSnapshotPlayerKey('..')).toBe(false);
      expect(isSafeSnapshotPlayerKey('__proto__')).toBe(false);
      expect(isSafeSnapshotPlayerKey('constructor')).toBe(false);
      expect(isSafeSnapshotPlayerKey('prototype')).toBe(false);
      expect(isSafeSnapshotPlayerKey('')).toBe(false);
      expect(isSafeSnapshotPlayerKey('   ')).toBe(false);
      expect(isSafeSnapshotPlayerKey(null as unknown as string)).toBe(false);
    });
  });

  describe('stripSnapshotPlayerAuthUid', () => {
    it('removes authUid without mutating the original entry', () => {
      const original: RoomPlayerEntry = {
        playerId: 'plr_alice',
        authUid: 'uid-secret-123',
        trainerName: 'Alice',
        trainerRank: 'starter',
        role: 'player',
        team: [],
        money: 1500,
        badges: 0,
        joinedAt: 1700000000000,
        updatedAt: 1700000000000,
        lastPatchId: 'patch-1',
      };

      const stripped = stripSnapshotPlayerAuthUid(original);

      expect(stripped).not.toBe(original);
      expect('authUid' in stripped).toBe(false);
      expect(stripped.authUid).toBeUndefined();
      expect(stripped.playerId).toBe('plr_alice');
      expect(stripped.trainerName).toBe('Alice');
      // Original remains intact
      expect(original.authUid).toBe('uid-secret-123');
    });
  });

  describe('exportLiveRoomSnapshotJson', () => {
    it('filters unsafe slash player keys and strips authUid from exported players', () => {
      const room = makeTestRoomDoc();
      room.players['plr_alice'].authUid = 'secret-uid';
      room.players['bad/key'] = {
        ...room.players['plr_alice'],
        playerId: 'bad/key',
        trainerName: 'Slash Player',
      };

      const parsed = JSON.parse(
        exportLiveRoomSnapshotJson(room),
      ) as LiveRoomCampaignSnapshot;

      expect(Object.keys(parsed.roomData.players)).toEqual([
        'plr_master',
        'plr_alice',
        'plr_bob',
      ]);
      expect(parsed.roomData.players['plr_alice'].authUid).toBeUndefined();
      expect(parsed.roomData.players['bad/key']).toBeUndefined();
    });

    it('inlines valid image data URLs from plain objects and Maps, including uppercase DATA:IMAGE/ URLs', () => {
      const roomPlain = makeTestRoomDoc();
      roomPlain.mapState = makeImageMapState('asset-1');
      const pngUrl = 'data:image/png;base64,iVBORw0KGgo=';

      const parsedPlain = JSON.parse(
        exportLiveRoomSnapshotJson(roomPlain, null, {
          'asset-1': pngUrl,
        }),
      ) as LiveRoomCampaignSnapshot;
      const plainScene = parsedPlain.roomData.mapState?.maps[0];
      expect(plainScene?.imageUrl).toBe(pngUrl);
      expect(plainScene?.imageAssetId).toBeUndefined();

      const roomUpper = makeTestRoomDoc();
      roomUpper.mapState = makeImageMapState('asset-upper');
      const upperUrl = 'DATA:IMAGE/PNG;base64,AAAA';

      const parsedUpper = JSON.parse(
        exportLiveRoomSnapshotJson(roomUpper, null, {
          'asset-upper': upperUrl,
        }),
      ) as LiveRoomCampaignSnapshot;
      const upperScene = parsedUpper.roomData.mapState?.maps[0];
      expect(upperScene?.imageUrl).toBe(upperUrl);
      expect(upperScene?.imageAssetId).toBeUndefined();

      const roomMap = makeTestRoomDoc();
      roomMap.mapState = makeImageMapState('asset-map');
      const webpUrl = 'data:image/webp;base64,UklGRg==';

      const parsedMap = JSON.parse(
        exportLiveRoomSnapshotJson(
          roomMap,
          null,
          new Map([['asset-map', webpUrl]]),
        ),
      ) as LiveRoomCampaignSnapshot;
      const mapScene = parsedMap.roomData.mapState?.maps[0];
      expect(mapScene?.imageUrl).toBe(webpUrl);
      expect(mapScene?.imageAssetId).toBeUndefined();
    });

    it('rejects prototype-inherited keys on plain objects and preserves imageAssetId', () => {
      const proto = {
        inheritedAsset: 'data:image/png;base64,INHERITED',
      };
      const assetsWithProto = Object.create(proto) as Record<string, string>;

      const roomInherited = makeTestRoomDoc();
      roomInherited.mapState = makeImageMapState('inheritedAsset');
      const parsedInherited = JSON.parse(
        exportLiveRoomSnapshotJson(roomInherited, null, assetsWithProto),
      ) as LiveRoomCampaignSnapshot;
      const inheritedScene = parsedInherited.roomData.mapState?.maps[0];
      expect(inheritedScene?.imageUrl).toBeUndefined();
      expect(inheritedScene?.imageAssetId).toBe('inheritedAsset');

      const roomToString = makeTestRoomDoc();
      roomToString.mapState = makeImageMapState('toString');
      const parsedToString = JSON.parse(
        exportLiveRoomSnapshotJson(roomToString, null, {}),
      ) as LiveRoomCampaignSnapshot;
      const toStringScene = parsedToString.roomData.mapState?.maps[0];
      expect(toStringScene?.imageUrl).toBeUndefined();
      expect(toStringScene?.imageAssetId).toBe('toString');
    });

    it('rejects non-image data: URLs and preserves imageAssetId', () => {
      const roomHtml = makeTestRoomDoc();
      roomHtml.mapState = makeImageMapState('asset-html');

      const parsedHtml = JSON.parse(
        exportLiveRoomSnapshotJson(roomHtml, null, {
          'asset-html': 'data:text/html,<script>alert(1)</script>',
        }),
      ) as LiveRoomCampaignSnapshot;
      const htmlScene = parsedHtml.roomData.mapState?.maps[0];
      expect(htmlScene?.imageUrl).toBeUndefined();
      expect(htmlScene?.imageAssetId).toBe('asset-html');

      const roomJson = makeTestRoomDoc();
      roomJson.mapState = makeImageMapState('asset-json');

      const parsedJson = JSON.parse(
        exportLiveRoomSnapshotJson(
          roomJson,
          null,
          new Map([['asset-json', 'DATA:application/json,{}']]),
        ),
      ) as LiveRoomCampaignSnapshot;
      const jsonScene = parsedJson.roomData.mapState?.maps[0];
      expect(jsonScene?.imageUrl).toBeUndefined();
      expect(jsonScene?.imageAssetId).toBe('asset-json');
    });
  });
});
