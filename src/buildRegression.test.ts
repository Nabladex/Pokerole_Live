import { describe, expect, it } from 'vitest';
import appSrc from './App.tsx?raw';
import itemsSrc from './engine/items.ts?raw';
import rankConfigsSrc from './engine/rankConfigs.ts?raw';
import sceneClockSrc from './engine/sceneClock.ts?raw';
import trainerNormalizeSrc from './engine/trainerNormalize.ts?raw';
import turnTrackerDefaultsSrc from './engine/turnTrackerDefaults.ts?raw';
import navbarSrc from './components/Navbar.tsx?raw';
import liveDialogSrc from './components/LiveRoomDialog.tsx?raw';
import gameStoreSrc from './store/useGameStore.ts?raw';
import roomStoreSrc from './store/useRoomStore.ts?raw';
import liveRoomRuntimeSrc from './store/liveRoomRuntime.ts?raw';
import roomSnapshotCoordinatorSrc from './store/roomSnapshotCoordinator.ts?raw';
import roomClientServiceSrc from './services/roomClientService.ts?raw';

const distIndexFiles = import.meta.glob<string>('../dist/index.html', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('Eager bundle & direct-import regression guard', () => {
  it('keeps eager shell modules free of static firebase, roomService, engine barrel, and roomHelpers barrel imports', () => {
    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/Navbar.tsx', navbarSrc],
      ['src/components/LiveRoomDialog.tsx', liveDialogSrc],
      ['src/store/useGameStore.ts', gameStoreSrc],
    ] as const) {
      expect(src, `${label} must not import roomService`).not.toMatch(
        /from\s+['"][^'"]*services\/roomService['"]/,
      );
      expect(src, `${label} must not import firebase`).not.toMatch(
        /from\s+['"][^'"]*services\/firebase['"]/,
      );
      expect(
        src,
        `${label} must not use barrel import from services/roomHelpers`,
      ).not.toMatch(/from\s+['"][^'"]*services\/roomHelpers['"]/);
    }

    // Eager entry shell modules must not import from the src/engine barrel
    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/Navbar.tsx', navbarSrc],
      ['src/store/useGameStore.ts', gameStoreSrc],
      ['src/store/useRoomStore.ts', roomStoreSrc],
    ] as const) {
      expect(
        src,
        `${label} must not use barrel import from engine`,
      ).not.toMatch(/from\s+['"]\.\.?\/engine['"]/);
    }

    // useRoomStore shell may only use type-only imports from roomService and must never import firebase or barrel roomHelpers
    expect(roomStoreSrc).not.toMatch(
      /from\s+['"][^'"]*services\/firebase['"]/,
    );
    expect(roomStoreSrc).not.toMatch(
      /from\s+['"][^'"]*services\/roomHelpers['"]/,
    );
    expect(roomStoreSrc).not.toMatch(
      /import\s+(?!type\b)[^;]*?from\s+['"][^'"]*services\/roomService['"]/,
    );
    expect(roomStoreSrc).toMatch(/import\(['"]\.\/liveRoomRuntime['"]\)/);

    // Navbar must lazy-load LiveRoomDialog instead of statically importing it
    expect(navbarSrc).not.toMatch(
      /import\s+\{[^}]*LiveRoomDialog[^}]*\}\s+from\s+['"]\.\/LiveRoomDialog['"]/,
    );
    expect(navbarSrc).toMatch(/import\(['"]\.\/LiveRoomDialog['"]\)/);

    // App.tsx must lazy-load MasterItemRestDialog instead of statically importing it
    expect(appSrc).not.toMatch(
      /import\s+\{[^}]*MasterItemRestDialog[^}]*\}\s+from\s+['"]\.\/components\/MasterItemRestDialog['"]/,
    );
    expect(appSrc).toMatch(
      /import\(['"]\.\/components\/MasterItemRestDialog['"]\)/,
    );

    // items.ts must import STATUS_LABELS_IT from ./statuses rather than ./combat
    expect(itemsSrc).toMatch(
      /import\s+\{\s*STATUS_LABELS_IT\s*\}\s+from\s+['"]\.\/statuses['"]/,
    );
    expect(itemsSrc).not.toMatch(/from\s+['"]\.\/combat['"]/);
  });

  it('keeps Player live-room runtime and roomClientService free of static roomMasterService, roomService, engine barrel, and roomHelpers barrel imports', () => {
    for (const [label, src] of [
      ['src/services/roomClientService.ts', roomClientServiceSrc],
      ['src/store/liveRoomRuntime.ts', liveRoomRuntimeSrc],
      ['src/store/roomSnapshotCoordinator.ts', roomSnapshotCoordinatorSrc],
    ] as const) {
      expect(
        src,
        `${label} must not statically import roomMasterService`,
      ).not.toMatch(
        /import\s+(?!type\b)[^;]*?from\s+['"][^'"]*roomMasterService['"]/,
      );
      expect(
        src,
        `${label} must not statically import roomService facade`,
      ).not.toMatch(
        /import\s+(?!type\b)[^;]*?from\s+['"][^'"]*roomService['"]/,
      );
      expect(
        src,
        `${label} must not use barrel import from engine`,
      ).not.toMatch(/from\s+['"]\.\.?\/engine['"]/);
      expect(
        src,
        `${label} must not use barrel import from roomHelpers`,
      ).not.toMatch(
        /from\s+['"](?:\.\.?\/services\/roomHelpers|\.\/roomHelpers)['"]/,
      );
    }

    // roomClientService must never depend on roomMasterService
    expect(roomClientServiceSrc).not.toMatch(/roomMasterService/);

    // liveRoomRuntime must lazy-load roomMasterService on demand
    expect(liveRoomRuntimeSrc).toMatch(
      /import\(['"]\.\.\/services\/roomMasterService['"]\)/,
    );
  });

  it('keeps engine-shared modules free of static imports from non-shared src/engine/ modules', () => {
    const allowedEngineSharedSpecifiers = new Set([
      './rankConfigs',
      './trainerNormalize',
      './sceneClock',
      './turnTrackerDefaults',
    ]);
    const staticModuleRefRe =
      /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;

    for (const [label, src] of [
      ['src/engine/rankConfigs.ts', rankConfigsSrc],
      ['src/engine/trainerNormalize.ts', trainerNormalizeSrc],
      ['src/engine/sceneClock.ts', sceneClockSrc],
      ['src/engine/turnTrackerDefaults.ts', turnTrackerDefaultsSrc],
    ] as const) {
      const staticSpecifiers = [...src.matchAll(staticModuleRefRe)]
        .map((match) => match[1] ?? match[2])
        .filter((specifier): specifier is string => Boolean(specifier));

      for (const specifier of staticSpecifiers) {
        const normalized = specifier.replace(/\.ts$/, '');
        const isEngineInternal =
          normalized === '.' ||
          normalized.startsWith('./') ||
          normalized === '../engine' ||
          normalized.startsWith('../engine/');

        if (isEngineInternal) {
          expect(
            allowedEngineSharedSpecifiers.has(normalized),
            `${label} must not statically import non-shared engine module "${specifier}"`,
          ).toBe(true);
        }
      }
    }
  });

  it('verifies dist/index.html has no eager script or modulepreload for forbidden domain or Firebase chunks', () => {
    const html = Object.values(distIndexFiles)[0];
    if (!html) {
      // Allow `npm test` to pass on fresh checkouts before `npm run build` runs;
      // `npm run build` always runs scripts/check-eager-bundle.mjs unconditionally.
      return;
    }

    const eagerRefs = [
      ...html.matchAll(
        /<(?:script\b[^>]*\bsrc|link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref)=["']([^"']+)["'][^>]*>/gi,
      ),
    ].map((m) => m[1]);

    expect(eagerRefs.length).toBeGreaterThan(0);
    const forbidden = [
      /vendor-firebase/i,
      /roomService/i,
      /roomClientService/i,
      /roomMasterService/i,
      /liveRoomRuntime/i,
      /LiveRoomDialog/i,
      /MasterItemRestDialog/i,
      /ArenaTab/i,
      /MasterTab/i,
      /TeamTab/i,
      /MapTab/i,
      /ContestView/i,
      /arenaActions/i,
      /progressionActions/i,
      /contestActions/i,
      /pcBoxActions/i,
      /multiBattle/i,
      /outOfCombat/i,
    ];
    for (const ref of eagerRefs) {
      for (const pattern of forbidden) {
        expect(ref).not.toMatch(pattern);
      }
    }
  });
});
