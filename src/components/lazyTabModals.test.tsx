import { afterEach, describe, expect, it } from 'vitest';
import mapTabSource from './MapTab.tsx?raw';
import masterTabSource from './MasterTab.tsx?raw';
import teamTabSource from './TeamTab.tsx?raw';
import masterArenaShellSource from './arena/MasterArenaShell.tsx?raw';
import addPokemonModalSource from './team/AddPokemonModal.tsx?raw';
import evolutionModalSource from './team/EvolutionModal.tsx?raw';
import manageMovesModalSource from './team/ManageMovesModal.tsx?raw';
import teamControllerSource from './team/useTeamTabController.ts?raw';

const fsSpecifier: string = 'node:fs';
const osSpecifier: string = 'node:os';
const pathSpecifier: string = 'node:path';
const checkerSpecifier: string = '../../scripts/check-eager-bundle.mjs';

const fs = (await import(/* @vite-ignore */ fsSpecifier)) as {
  existsSync: (p: string) => boolean;
  mkdirSync: (p: string, opts?: { recursive?: boolean }) => void;
  mkdtempSync: (prefix: string) => string;
  rmSync: (p: string, opts?: { recursive?: boolean; force?: boolean }) => void;
  writeFileSync: (p: string, data: string, encoding?: 'utf8') => void;
};

const os = (await import(/* @vite-ignore */ osSpecifier)) as {
  tmpdir: () => string;
};

const path = (await import(/* @vite-ignore */ pathSpecifier)) as {
  join: (...paths: string[]) => string;
};

const checker = (await import(/* @vite-ignore */ checkerSpecifier)) as {
  LAZY_CLOSURE_RULES: Array<{
    chunkPrefix: string;
    maxExtraGzipBytes?: number;
    forbiddenChunks?: RegExp[];
  }>;
  checkLazyChunkClosures: (
    distDir: string,
    eagerFileNames: Set<string>,
    rules?: unknown,
  ) => { checked: boolean; errors: string[] };
};

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Lazy-loaded tab modals, editors, and inactive sub-tabs', () => {
  it('MasterTab lazy-loads MasterPlayerInspectorDialog and all 15 accordion sub-panels with prefetching', () => {
    const deferredModules = [
      './MasterPlayerInspectorDialog',
      './master/SceneClockPanel',
      './master/SceneExtendedPanel',
      './master/SceneJournalPanel',
      './master/WildManualPanel',
      './master/WildHabitatPanel',
      './master/WildSavedPanel',
      './master/NpcRosterPanel',
      './master/NpcEditorPanel',
      './master/ToolkitRequestsPanel',
      './master/ToolkitGeneratorsPanel',
      './master/ToolkitBackupPanel',
      './master/PlayersRosterPanel',
      './master/PlayersGiftPanel',
      './master/PlayersRewardsPanel',
      './master/LiveTradeSection',
    ];

    for (const mod of deferredModules) {
      expect(masterTabSource).not.toMatch(
        new RegExp(`^import\\s+.*from\\s+['"]${mod.replace('.', '\\.')}['"]`, 'm'),
      );
      expect(masterTabSource).toContain(`import('${mod}')`);
    }
    expect(masterTabSource).toContain('onMouseEnter=');
    expect(masterTabSource).toContain('onFocus=');
    expect(masterTabSource).toContain("t('common.loading')");
  });

  it('TeamTab lazy-loads 3 modals and 3 inactive sub-tabs, keeps SquadraSubTab and PokemonEditorPanel synchronous, and owns useModalDialog inside each modal', () => {
    const deferredModules = [
      './team/AddPokemonModal',
      './team/ManageMovesModal',
      './team/EvolutionModal',
      './team/PcBoxSubTab',
      './team/EggsDaycareSubTab',
      './team/LiveCompanionsSubTab',
    ];

    for (const mod of deferredModules) {
      expect(teamTabSource).not.toMatch(
        new RegExp(`^import\\s+.*from\\s+['"]${mod.replace('.', '\\.')}['"]`, 'm'),
      );
      expect(teamTabSource).toContain(`import('${mod}')`);
    }

    expect(teamTabSource).toContain("import { SquadraSubTab } from './team/SquadraSubTab'");
    expect(teamTabSource).toContain("import { PokemonEditorPanel } from './team/PokemonEditorPanel'");
    expect(teamTabSource).toContain('{addModalOpen && (');
    expect(teamTabSource).toContain('{isMovesDialogOpen && (');
    expect(teamTabSource).toContain('{isEvolveDialogOpen && (');
    expect(teamTabSource).toContain('onMouseEnter={prefetchAddPokemonModal}');
    expect(teamTabSource).toContain('onFocus={prefetchAddPokemonModal}');
    expect(teamTabSource).toContain('onMouseEnter={prefetchPcBoxSubTab}');
    expect(teamTabSource).toContain('onFocus={prefetchPcBoxSubTab}');
    expect(teamTabSource).toContain('onMouseEnter={prefetchEggsDaycareSubTab}');
    expect(teamTabSource).toContain('onFocus={prefetchEggsDaycareSubTab}');
    expect(teamTabSource).toContain('onMouseEnter={prefetchLiveCompanionsSubTab}');
    expect(teamTabSource).toContain('onFocus={prefetchLiveCompanionsSubTab}');

    expect(teamControllerSource).not.toContain('useModalDialog');
    expect(addPokemonModalSource).toContain('useModalDialog');
    expect(manageMovesModalSource).toContain('useModalDialog');
    expect(evolutionModalSource).toContain('useModalDialog');
    expect(evolutionModalSource).toContain('busy: evolveBusy');
  });

  it('MasterArenaShell lazy-loads MasterSwitchTab, MasterActionsTab, and MasterControlsTab while keeping MasterFightTab synchronous', () => {
    expect(masterArenaShellSource).toContain(
      "import { MasterFightTab } from './MasterFightTab'",
    );
    for (const mod of [
      './MasterSwitchTab',
      './MasterActionsTab',
      './MasterControlsTab',
    ]) {
      expect(masterArenaShellSource).not.toMatch(
        new RegExp(`^import\\s+.*from\\s+['"]${mod.replace('.', '\\.')}['"]`, 'm'),
      );
      expect(masterArenaShellSource).toContain(`import('${mod}')`);
    }
    expect(masterArenaShellSource).toContain('onMouseEnter={() => prefetchMasterArenaTab(tab.id)}');
    expect(masterArenaShellSource).toContain('onFocus={() => prefetchMasterArenaTab(tab.id)}');
  });

  it('MapTab lazy-loads MapEditorModal and HotspotEditorModal gated on open state with prefetching', () => {
    for (const mod of ['./map/HotspotEditorModal', './map/MapEditorModal']) {
      expect(mapTabSource).not.toMatch(
        new RegExp(`^import\\s+.*from\\s+['"]${mod.replace('.', '\\.')}['"]`, 'm'),
      );
      expect(mapTabSource).toContain(`import('${mod}')`);
    }
    expect(mapTabSource).toContain('{mapEditorOpen && (');
    expect(mapTabSource).toContain('{hotspotEditorOpen && (');
    expect(mapTabSource).toContain('onMouseEnter={prefetchMapEditorModal}');
    expect(mapTabSource).toContain('onFocus={prefetchMapEditorModal}');
    expect(mapTabSource).toContain('onMouseEnter={prefetchHotspotEditorModal}');
    expect(mapTabSource).toContain('onFocus={prefetchHotspotEditorModal}');
  });

  it('checkLazyChunkClosures enforces forbidden split-chunk rules for MasterTab, TeamTab, MasterArenaShell, and MapTab', () => {
    const requiredPrefixes = ['MasterTab', 'TeamTab', 'MasterArenaShell', 'MapTab'];
    for (const prefix of requiredPrefixes) {
      expect(
        checker.LAZY_CLOSURE_RULES.find((r) => r.chunkPrefix === prefix),
        `Missing LAZY_CLOSURE_RULES entry for ${prefix}`,
      ).toBeDefined();
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lazy-tab-closure-'));
    tempDirs.push(tmpDir);
    const assetsDir = path.join(tmpDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });

    fs.writeFileSync(path.join(assetsDir, 'index-abc.js'), 'console.log(1);');
    fs.writeFileSync(
      path.join(assetsDir, 'MasterPlayerInspectorDialog-abc.js'),
      'export const x = 1;',
    );
    fs.writeFileSync(
      path.join(assetsDir, 'ManageMovesModal-abc.js'),
      'export const y = 2;',
    );
    fs.writeFileSync(
      path.join(assetsDir, 'MasterActionsTab-abc.js'),
      'export const z = 3;',
    );
    fs.writeFileSync(
      path.join(assetsDir, 'MapEditorModal-abc.js'),
      'export const w = 4;',
    );

    fs.writeFileSync(
      path.join(assetsDir, 'MasterTab-abc.js'),
      'import { x } from "./MasterPlayerInspectorDialog-abc.js"; console.log(x);',
    );
    fs.writeFileSync(
      path.join(assetsDir, 'TeamTab-abc.js'),
      'import { y } from "./ManageMovesModal-abc.js"; console.log(y);',
    );
    fs.writeFileSync(
      path.join(assetsDir, 'MasterArenaShell-abc.js'),
      'import { z } from "./MasterActionsTab-abc.js"; console.log(z);',
    );
    fs.writeFileSync(
      path.join(assetsDir, 'MapTab-abc.js'),
      'import { w } from "./MapEditorModal-abc.js"; console.log(w);',
    );

    const rules = checker.LAZY_CLOSURE_RULES.filter((r) =>
      requiredPrefixes.includes(r.chunkPrefix),
    );
    const result = checker.checkLazyChunkClosures(
      tmpDir,
      new Set(['index-abc.js']),
      rules,
    );

    expect(result.checked).toBe(true);
    expect(result.errors).toHaveLength(4);
    expect(result.errors.join('\n')).toContain('MasterPlayerInspectorDialog-abc.js');
    expect(result.errors.join('\n')).toContain('ManageMovesModal-abc.js');
    expect(result.errors.join('\n')).toContain('MasterActionsTab-abc.js');
    expect(result.errors.join('\n')).toContain('MapEditorModal-abc.js');
  });
});
