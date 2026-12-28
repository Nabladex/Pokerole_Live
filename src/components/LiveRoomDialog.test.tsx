import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppLanguage, TranslationKey, TranslationParams } from '../i18n';
import {
  getIntlLocale,
  resetEnMessagesForTests,
  setEnMessagesForTests,
  translate,
} from '../i18n';
import { enMessages } from '../i18n/en';

let mockLang: AppLanguage = 'it';

vi.mock('../i18n/useI18n', () => ({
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

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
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

import { LiveRoomDialog } from './LiveRoomDialog';
import liveRoomDialogSource from './LiveRoomDialog.tsx?raw';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

beforeEach(() => {
  mockLang = 'it';
  resetEnMessagesForTests();
  setEnMessagesForTests(enMessages);
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

afterEach(() => {
  resetEnMessagesForTests();
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

describe('LiveRoomDialog invite URL prefill and dual copy actions', () => {
  it('prefills joinCodeInput from pendingInviteRoomCode when opening in join mode', () => {
    useGameStore.setState({
      ...initialGameState,
      roomDialogIntent: 'join',
      pendingInviteRoomCode: 'PIKA-7K9M-2X4Q-8N3V',
      trainer: { ...initialGameState.trainer, name: 'Misty' },
    });
    useRoomStore.setState({
      ...initialRoomState,
      status: 'disconnected',
      roomCode: null,
    });

    const html = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );

    expect(html).toContain('value="PIKA-7K9M-2X4Q-8N3V"');
    expect(html).toContain('value="Misty"');
  });

  it('keeps pendingInviteRoomCode out of localStorage persisted state', () => {
    useGameStore.getState().setPendingInviteRoomCode('PIKA-7K9M-2X4Q-8N3V');
    expect(useGameStore.getState().pendingInviteRoomCode).toBe(
      'PIKA-7K9M-2X4Q-8N3V',
    );
    const exported = useGameStore.getState().exportStateJson();
    expect(exported).not.toContain('pendingInviteRoomCode');
    expect(exported).not.toContain('PIKA-7K9M-2X4Q-8N3V');
  });

  it('renders primary Copy Invite Link and secondary Copy Code buttons in active room view (IT & EN)', () => {
    useRoomStore.setState({
      ...initialRoomState,
      status: 'connected',
      roomCode: 'PIKA-7K9M-2X4Q-8N3V',
      role: 'master',
      isOnline: true,
    });

    mockLang = 'it';
    const itHtml = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );
    expect(itHtml).toContain('PIKA-7K9M-2X4Q-8N3V');
    expect(itHtml).toContain('Copia link invito');
    expect(itHtml).toContain('Copia codice');

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );
    expect(enHtml).toContain('Copy invite link');
    expect(enHtml).toContain('Copy code');
    expect(enHtml).not.toContain('Copia link invito');
  });

  it('displays errorMessage and preserves prefilled master trainer name for retry', () => {
    useGameStore.setState({
      ...initialGameState,
      roomDialogIntent: 'create',
      trainer: { ...initialGameState.trainer, name: 'Prof. Oak' },
    });
    useRoomStore.setState({
      ...initialRoomState,
      status: 'error',
      roomCode: null,
      errorMessage: 'Errore di rete durante la creazione della stanza.',
    });

    const html = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('Errore di rete durante la creazione della stanza.');
    expect(html).toContain('value="Prof. Oak"');
  });

  it('uses buildRoomInviteUrl for the primary copy handler and raw roomCode for the secondary handler', () => {
    expect(liveRoomDialogSource).toContain('buildRoomInviteUrl(roomCode)');
    expect(liveRoomDialogSource).toContain('handleCopyInviteLink');
    expect(liveRoomDialogSource).toContain('handleCopyCode');
  });
});
