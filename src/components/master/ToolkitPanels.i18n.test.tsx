import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
    ) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import { enMessages } from '../../i18n/en';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type { GameData } from '../../hooks/useGameData';
import type { ItemData, MasterActionRequest } from '../../types';
import {
  ToolkitBackupPanel,
  type ToolkitBackupPanelProps,
} from './ToolkitBackupPanel';
import {
  ToolkitGeneratorsPanel,
  type ToolkitGeneratorsPanelProps,
} from './ToolkitGeneratorsPanel';
import {
  ToolkitRequestsPanel,
  type ToolkitRequestsPanelProps,
} from './ToolkitRequestsPanel';

const POTION_ITEM: ItemData = {
  id: 'potion',
  nameIt: 'Pozione',
  category: 'healing',
  price: 200,
  effectIt: 'Cura 2 PS.',
  descriptionIt: 'Uno spray curativo.',
};

const TEST_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [POTION_ITEM],
  itemsMap: { potion: POTION_ITEM },
};

function collectButtons(
  node: ReactNode,
  out: ReactElement<{ children?: ReactNode; onClick?: () => void }>[] = [],
): ReactElement<{ children?: ReactNode; onClick?: () => void }>[] {
  if (Array.isArray(node)) {
    for (const child of node) collectButtons(child, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: ReactNode; onClick?: () => void }>;
  if (el.type === 'button') {
    out.push(el);
  }
  if (el.props?.children) {
    collectButtons(el.props.children, out);
  }
  return out;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    return extractText(el.props?.children);
  }
  return '';
}

function makeRequestsProps(
  overrides: Partial<ToolkitRequestsPanelProps> = {},
): ToolkitRequestsPanelProps {
  const activeReq: MasterActionRequest = {
    id: 'req-1',
    kind: 'skill_check',
    targetPlayerIds: 'all',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'alert',
    reason: 'Suspicious sound',
    createdAt: 1,
    completedBy: ['p1'],
  };
  return {
    activeBattleStatus: 'idle',
    activeMasterRequest: activeReq,
    activeRequestTargetCount: 2,
    data: TEST_GAME_DATA,
    defaultRewardTargets: ['p1', 'p2'],
    handleClearMasterRequest: vi.fn(async () => {}),
    handleSendMasterRequest: vi.fn(async () => {}),
    isActionBusy: () => false,
    isLive: true,
    parsedReqModifier: 0,
    reqAttr: 'insight',
    reqItemId: '',
    reqModifierDraft: '0',
    reqOpposed: true,
    reqOpposedLabel: '',
    reqReason: '',
    reqSkill: 'alert',
    reqSubject: 'pokemon',
    reqTargetIds: [],
    reqTargetMode: 'all',
    resolveReqTargets: () => 'all',
    roomParticipants: [],
    setReqAttr: vi.fn(),
    setReqItemId: vi.fn(),
    setReqModifierDraft: vi.fn(),
    setReqOpposed: vi.fn(),
    setReqOpposedLabel: vi.fn(),
    setReqReason: vi.fn(),
    setReqSkill: vi.fn(),
    setReqSubject: vi.fn(),
    setReqTargetMode: vi.fn(),
    toggleReqTarget: vi.fn(),
    validReqTargetIds: [],
    ...overrides,
  };
}

function makeGeneratorsProps(
  overrides: Partial<ToolkitGeneratorsPanelProps> = {},
): ToolkitGeneratorsPanelProps {
  return {
    activeSceneClock: {
      day: 2,
      timeOfDay: 'day',
      environment: 'cave',
      sceneCount: 1,
    },
    appendCombatLog: vi.fn(),
    appendRoomLog: vi.fn(async () => true),
    data: TEST_GAME_DATA,
    getLiveError: (fallback) => fallback,
    handleExecuteGroupReward: vi.fn(async () => {}),
    handleResetNpcEditor: vi.fn(),
    isActionBusy: () => false,
    isLive: false,
    lootRank: 'advanced',
    lootResult: {
      rank: 'advanced',
      rankNameIt: 'Avanzato',
      money: 1500,
      itemId: 'potion',
      itemNameIt: 'Pozione',
      itemQty: 2,
      summaryIt: '🎁 Bottino (Avanzato): ₽1.500 + 2× Pozione',
    },
    openMasterSection: vi.fn(),
    quickNpcCat: 'any',
    quickNpcResult: {
      category: 'leader',
      fullName: 'Elena Costa',
      roleIt: 'Capopalestra Locale',
      traitIt: 'Annota tutto su un taccuino logoro.',
      summaryIt:
        '👤 PNG: Elena Costa (Capopalestra Locale) — Annota tutto su un taccuino logoro.',
    },
    runBusyAction: vi.fn(async (_k, fn) => fn()),
    secretLabel: '',
    secretPool: 4,
    secretRolls: [
      {
        id: 'sec-1',
        timestamp: '10:00:00',
        label: 'Tiro Segreto Master',
        dicePool: 4,
        dice: [6, 5, 2, 1],
        successes: 2,
        revealed: false,
      },
    ],
    setLootRank: vi.fn(),
    setLootResult: vi.fn(),
    setNpcName: vi.fn(),
    setNpcNotes: vi.fn(),
    setNpcTitle: vi.fn(),
    setQuickNpcCat: vi.fn(),
    setQuickNpcResult: vi.fn(),
    setSecretLabel: vi.fn(),
    setSecretPool: vi.fn(),
    setSecretRolls: vi.fn(),
    setTravelEnvFilter: vi.fn(),
    setTravelResult: vi.fn(),
    showMasterToast: vi.fn(),
    travelEnvFilter: 'any',
    travelResult: {
      id: 'cave-rockfall',
      environment: 'cave',
      titleIt: 'Crollo in Galleria',
      descriptionIt:
        'Massi instabili ostruiscono il tunnel principale; rumori forti potrebbero causare altre frane.',
      suggestedCheckIt: 'Forza + Atletica o Percezione + Natura',
      difficulty: 3,
      summaryIt: 'summary',
    },
    ...overrides,
  };
}

function makeBackupProps(
  overrides: Partial<ToolkitBackupPanelProps> = {},
): ToolkitBackupPanelProps {
  return {
    handleConfirmRestoreSnapshot: vi.fn(async () => {}),
    handleExportRoomSnapshot: vi.fn(async () => {}),
    handleSelectSnapshotFile: vi.fn(),
    isLive: true,
    pendingSnapshot: {
      rawJson: '{}',
      snapshot: {
        format: 'pokerole-live-room-snapshot',
        version: '3.0',
        exportedAt: Date.parse('2026-04-15T14:30:00.000Z'),
        sourceRoomCode: 'PIKA-99',
        roomData: {
          players: { p1: {} as never },
          wildRoster: [],
          npcRoster: [],
          campaignJournal: {
            pinnedSummary: 'Pewter City',
            objectives: [],
            entries: [],
          },
          activeContest: null,
        } as never,
      },
    },
    roomCode: 'LIVE-42',
    setPendingSnapshot: vi.fn(),
    snapshotExporting: false,
    snapshotRestoring: false,
    snapshotStatusMsg: null,
    ...overrides,
  };
}

describe('Master Toolkit panels i18n (IT / EN)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {},
      abilities: {},
      items: { potion: { name: 'Potion' } },
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('renders ToolkitRequestsPanel in Italian and English with localized presets, labels, and items', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      <ToolkitRequestsPanel {...makeRequestsProps()} />,
    );
    expect(itHtml).toContain('Richiedi Azione / Tiro');
    expect(itHtml).toContain('Tiro Pokémon: Percezione + Allerta');
    expect(itHtml).toContain('1/2 completati');
    expect(itHtml).toContain('Chiudi Richiesta');
    expect(itHtml).toContain('Allerta (Perc. + Allerta)');
    expect(itHtml).toContain('Qualsiasi oggetto');
    expect(itHtml).toContain('Schivata');
    expect(itHtml).toContain('Cambia Pokémon');
    const itSelectedItemHtml = renderToStaticMarkup(
      <ToolkitRequestsPanel {...makeRequestsProps({ reqItemId: 'potion' })} />,
    );
    expect(itSelectedItemHtml).toContain('Pozione');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      <ToolkitRequestsPanel {...makeRequestsProps()} />,
    );
    expect(enHtml).toContain('Request Action / Roll');
    expect(enHtml).toContain('Pokémon Roll: Insight + Alert');
    expect(enHtml).toContain('1/2 completed');
    expect(enHtml).toContain('Close Request');
    expect(enHtml).toContain('Alert (Ins. + Alert)');
    expect(enHtml).toContain('— Attribute/Trait Only —');
    expect(enHtml).toContain('Any item');
    expect(enHtml).toContain('Dodge');
    expect(enHtml).toContain('Use Item');
    expect(enHtml).toContain('Switch Pokémon');
    expect(enHtml).not.toContain('Richiedi Azione / Tiro');
    expect(enHtml).not.toContain('Chiudi Richiesta');
    expect(enHtml).not.toContain('Pozione');
    expect(enHtml).not.toContain('Contrapposta');
    const enSelectedItemHtml = renderToStaticMarkup(
      <ToolkitRequestsPanel {...makeRequestsProps({ reqItemId: 'potion' })} />,
    );
    expect(enSelectedItemHtml).toContain('>Potion<');
    expect(enSelectedItemHtml).not.toContain('Pozione');
  });

  it('renders ToolkitGeneratorsPanel in Italian and English with localized generators, currency, ranks, and reveal logs', () => {
    const itMoney = formatLocalizedNumber(1500, undefined, 'it');
    const enMoney = formatLocalizedNumber(1500, undefined, 'en');

    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      <ToolkitGeneratorsPanel {...makeGeneratorsProps()} />,
    );
    expect(itHtml).toContain('Toolkit Rapido del Master — Generatori al Volo');
    expect(itHtml).toContain('Capopalestra Locale');
    expect(itHtml).toContain('Da Scena (Caverna) / Tutti');
    expect(itHtml).toContain('Crollo in Galleria');
    expect(itHtml).toContain(`₽${itMoney}`);
    expect(itHtml).toContain('Pozione');
    expect(itHtml).toContain('Fascia Rango: Avanzato');
    expect(itHtml).toContain('Rivela ai Giocatori');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      <ToolkitGeneratorsPanel {...makeGeneratorsProps()} />,
    );
    expect(enHtml).toContain('Master Quick Toolkit — On-the-Fly Generators');
    expect(enHtml).toContain('Local Gym Leader');
    expect(enHtml).toContain('Jots everything down in a worn notebook.');
    expect(enHtml).toContain('From Scene (Cave) / Any');
    expect(enHtml).toContain('Tunnel Rockfall');
    expect(enHtml).toContain('Check: Strength + Athletic or Insight + Nature (Diff. 3)');
    expect(enHtml).toContain(`₽${enMoney}`);
    expect(enHtml).toContain('2× Potion');
    expect(enHtml).toContain('Rank Tier: Advanced');
    expect(enHtml).toContain('Master Secret Roll');
    expect(enHtml).toContain('Reveal to Players');
    expect(enHtml).not.toContain('Capopalestra Locale');
    expect(enHtml).not.toContain('Crollo in Galleria');
    expect(enHtml).not.toContain('Fascia Rango:');
    expect(enHtml).not.toContain('Pozione');

    // Verify localized secret roll reveal log message in English
    const appendCombatLog = vi.fn();
    const tree = ToolkitGeneratorsPanel(
      makeGeneratorsProps({ appendCombatLog }),
    );
    const buttons = collectButtons(tree);
    const revealBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Reveal to Players'),
    );
    expect(revealBtn).toBeDefined();
    revealBtn?.props.onClick?.();
    expect(appendCombatLog).toHaveBeenCalledWith(
      'info',
      '🎲 [Master Roll Revealed] Master Secret Roll: 4d6 → 2 successes [6, 5, 2, 1]',
    );
  });

  it('renders ToolkitBackupPanel in Italian and English with localized dates and notices', () => {
    const exportedAt = '2026-04-15T14:30:00.000Z';
    const itDate = formatLocalizedDate(
      exportedAt,
      { dateStyle: 'short', timeStyle: 'medium' },
      'it',
    );
    const enDate = formatLocalizedDate(
      exportedAt,
      { dateStyle: 'short', timeStyle: 'medium' },
      'en',
    );

    setLanguage('it');
    const itLiveHtml = renderToStaticMarkup(
      <ToolkitBackupPanel {...makeBackupProps()} />,
    );
    expect(itLiveHtml).toContain('Backup Campagna — Snapshot Stanza Live');
    expect(itLiveHtml).toContain('Importa / Ripristina Snapshot (.json)');
    expect(itLiveHtml).toContain(itDate);
    expect(itLiveHtml).toContain('Conferma Ripristino Snapshot');

    setLanguage('en');
    const enLiveHtml = renderToStaticMarkup(
      <ToolkitBackupPanel {...makeBackupProps()} />,
    );
    expect(enLiveHtml).toContain('Campaign Backup — Live Room Snapshot');
    expect(enLiveHtml).toContain('Room: LIVE-42');
    expect(enLiveHtml).toContain('Export Live Room Snapshot (.json)');
    expect(enLiveHtml).toContain('Import / Restore Snapshot (.json)');
    expect(enLiveHtml).toContain('Snapshot preview ready for restore');
    expect(enLiveHtml).toContain(enDate);
    expect(enLiveHtml).toContain('Confirm Snapshot Restore');
    expect(enLiveHtml).toContain('Cancel');
    expect(enLiveHtml).not.toContain('Stanza origine:');
    expect(enLiveHtml).not.toContain('Data export:');
    expect(enLiveHtml).not.toContain('Annulla');

    const enLocalHtml = renderToStaticMarkup(
      <ToolkitBackupPanel {...makeBackupProps({ isLive: false })} />,
    );
    expect(enLocalHtml).toContain('You are in');
    expect(enLocalHtml).toContain('Export / Import JSON');
    expect(enLocalHtml).not.toContain('Sei in modalità');
  });
});
