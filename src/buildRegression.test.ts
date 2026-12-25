import { describe, expect, it } from 'vitest';
import appSrc from './App.tsx?raw';
import navbarSrc from './components/Navbar.tsx?raw';
import liveDialogSrc from './components/LiveRoomDialog.tsx?raw';
import roomStoreSrc from './store/useRoomStore.ts?raw';

const distIndexFiles = import.meta.glob<string>('../dist/index.html', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('Live Room eager bundle regression guard', () => {
  it('keeps eager shell modules free of static firebase, roomService, and barrel roomHelpers imports', () => {
    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/Navbar.tsx', navbarSrc],
      ['src/components/LiveRoomDialog.tsx', liveDialogSrc],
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
  });

  it('verifies dist/index.html has no eager script or modulepreload for vendor-firebase, roomService, liveRoomRuntime, or LiveRoomDialog', () => {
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
    for (const ref of eagerRefs) {
      expect(ref).not.toMatch(/vendor-firebase/i);
      expect(ref).not.toMatch(/roomService/i);
      expect(ref).not.toMatch(/liveRoomRuntime/i);
      expect(ref).not.toMatch(/LiveRoomDialog/i);
    }
  });
});
