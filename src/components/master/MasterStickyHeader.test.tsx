import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppLanguage, TranslationKey, TranslationParams } from '../../i18n';
import {
  getIntlLocale,
  resetEnMessagesForTests,
  setEnMessagesForTests,
  translate,
} from '../../i18n';
import { enMessages } from '../../i18n/en';

let mockLang: AppLanguage = 'it';

vi.mock('../../i18n/useI18n', () => ({
  useI18n: () => ({
    lang: mockLang,
    intlLocale: getIntlLocale(mockLang),
    dataOverlayVersion: 0,
    setLanguage: vi.fn(),
    toggleLanguage: vi.fn(),
    t: (key: TranslationKey, params?: TranslationParams) =>
      translate(key, params, mockLang),
  }),
}));

import {
  MasterStickyHeader,
  type MasterStickyHeaderProps,
} from './MasterStickyHeader';
import masterStickyHeaderSource from './MasterStickyHeader.tsx?raw';

function makeProps(
  overrides: Partial<MasterStickyHeaderProps> = {},
): MasterStickyHeaderProps {
  return {
    collapseAllAccordions: vi.fn(),
    expandAllAccordions: vi.fn(),
    getLiveError: (fallback: string) => fallback,
    isActionBusy: () => false,
    isLive: true,
    masterToast: null,
    openHelpDialog: vi.fn(),
    roomCode: 'PIKA-7K9M-2X4Q-8N3V',
    roomHideEnemyDetails: false,
    roomParticipantsCount: 3,
    runBusyAction: async (_key, fn) => fn(),
    setMasterToast: vi.fn(),
    setRoomDialogOpen: vi.fn(),
    setRoomHideEnemyDetails: vi.fn(async () => true),
    showMasterToast: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  mockLang = 'it';
  resetEnMessagesForTests();
  setEnMessagesForTests(enMessages);
});

afterEach(() => {
  resetEnMessagesForTests();
});

describe('MasterStickyHeader interactive LIVE badge and copy-invite button', () => {
  it('renders the active LIVE badge as an interactive button paired with a copy-invite button (IT & EN)', () => {
    mockLang = 'it';
    const itHtml = renderToStaticMarkup(<MasterStickyHeader {...makeProps()} />);
    expect(itHtml).toContain('<button type="button" title="Gestisci Stanza Live"');
    expect(itHtml).toContain('PIKA-7K9M-2X4Q-8N3V');
    expect(itHtml).toContain('aria-label="Copia link invito"');

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(<MasterStickyHeader {...makeProps()} />);
    expect(enHtml).toContain('<button type="button" title="Manage Live Room"');
    expect(enHtml).toContain('aria-label="Copy invite link"');
    expect(enHtml).not.toContain('Copia link invito');
  });

  it('wires badge click to setRoomDialogOpen(true) and copy button to buildRoomInviteUrl + showMasterToast', () => {
    expect(masterStickyHeaderSource).toContain('onClick={() => setRoomDialogOpen(true)}');
    expect(masterStickyHeaderSource).toContain('buildRoomInviteUrl(roomCode)');
    expect(masterStickyHeaderSource).toContain('showMasterToast(');
  });
});
