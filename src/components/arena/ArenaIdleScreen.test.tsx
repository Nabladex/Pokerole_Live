import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../i18n')>();
  return {
    ...actual,
    useI18n: () => {
      const lang = actual.getLanguage();
      return {
        lang,
        intlLocale: actual.getIntlLocale(lang),
        dataOverlayVersion: actual.getEnDataOverlayVersion(),
        setLanguage: actual.setLanguage,
        toggleLanguage: actual.toggleLanguage,
        t: (
          key: Parameters<typeof actual.translate>[0],
          params?: Parameters<typeof actual.translate>[1],
        ) => actual.translate(key, params, lang),
      };
    },
  };
});

import { enMessages } from '../../i18n/en';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type {
  MasterArenaReactionRequest,
  MasterSwitchPokemonRequest,
  PokemonInstance,
} from '../../types';
import { ArenaIdleScreen, type ArenaIdleScreenProps } from './ArenaIdleScreen';

interface ButtonElementProps {
  type?: string;
  disabled?: boolean;
  'aria-label'?: string;
  onClick?: () => void;
  children?: ReactNode;
}

function makePokemon(
  instanceId: string,
  nickname: string,
  currentHp: number,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'starter',
    currentHp,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    skills: {},
    social: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    knownMoveIds: [],
    status: null,
    secondaryStatuses: [],
    heldItemId: null,
    abilityId: null,
    abilityNameIt: '',
    loyalty: 2,
    happiness: 2,
    battlesWon: 0,
    notes: '',
  } as unknown as PokemonInstance;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function collectButtons(node: ReactNode): Array<ReactElement<ButtonElementProps>> {
  const buttons: Array<ReactElement<ButtonElementProps>> = [];
  const visit = (current: ReactNode) => {
    if (!current || typeof current === 'boolean') return;
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isValidElement<{ children?: ReactNode }>(current)) return;
    if (current.type === 'button') {
      buttons.push(current as ReactElement<ButtonElementProps>);
    }
    visit(current.props.children);
  };
  visit(node);
  return buttons;
}

function renderIdle(props: ArenaIdleScreenProps) {
  const tree = ArenaIdleScreen(props);
  const html = renderToStaticMarkup(tree);
  const buttons = collectButtons(tree);
  return { html, buttons };
}

describe('ArenaIdleScreen Master request card', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('renders only the waiting notice when no pendingMasterRequest is present for a live player', () => {
    const onStartBattle = vi.fn();
    const { html, buttons } = renderIdle({
      isLive: true,
      isMaster: false,
      onStartBattle,
    });

    expect(html).toContain('Nessuna battaglia in corso');
    expect(html).not.toContain('Richiesta del Master in Arena');
    expect(buttons).toHaveLength(0);
  });

  it('renders an actionable arena_reaction card for a live player, confirms with outcome, and supports dismissal without starting battle', () => {
    const onStartBattle = vi.fn();
    const onCompleteMasterRequest = vi.fn();
    const onDismissMasterRequest = vi.fn();
    const req: MasterArenaReactionRequest = {
      id: 'req-react-1',
      createdAt: 1000,
      targetPlayerIds: ['p1'],
      subject: 'trainer',
      reason: 'Un masso cade dal soffitto della grotta!',
      completedBy: [],
      kind: 'arena_reaction',
      reaction: 'dodge',
    };

    const { html, buttons } = renderIdle({
      isLive: true,
      isMaster: false,
      onStartBattle,
      pendingMasterRequest: req,
      onCompleteMasterRequest,
      onDismissMasterRequest,
      trainerName: 'Ash',
      ownTeam: [{ refId: 'pk-1', pokemon: makePokemon('pk-1', 'Pikachu', 5) }],
    });

    expect(html).toContain('Richiesta del Master in Arena');
    expect(html).toContain('Richiesta del Master — Schivata (Allenatore)');
    expect(html).toContain('Un masso cade dal soffitto della grotta!');
    expect(html).toContain('i tiri completi di combattimento non sono disponibili');
    // Must not expose active-combat controls while idle
    expect(html).not.toContain('Schiva ora');
    expect(html).not.toContain('Contrasta ora');
    expect(html).not.toContain('Apri LOTTA');

    const confirmBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Conferma Schivata'),
    );
    expect(confirmBtn).toBeDefined();
    confirmBtn?.props.onClick?.();
    expect(onCompleteMasterRequest).toHaveBeenCalledTimes(1);
    expect(onCompleteMasterRequest).toHaveBeenCalledWith(
      'Schivata eseguita (Ash)',
    );

    const dismissBtn = buttons.find(
      (b) => b.props['aria-label'] === 'Chiudi richiesta del Master',
    );
    expect(dismissBtn).toBeDefined();
    dismissBtn?.props.onClick?.();
    expect(onDismissMasterRequest).toHaveBeenCalledTimes(1);

    expect(onStartBattle).not.toHaveBeenCalled();
  });

  it('formats pokemon-subject arena_reaction outcomes using the first available non-KO team Pokémon', () => {
    const onCompleteMasterRequest = vi.fn();
    const req: MasterArenaReactionRequest = {
      id: 'req-react-2',
      createdAt: 1001,
      targetPlayerIds: 'all',
      subject: 'pokemon',
      reason: '   ',
      completedBy: [],
      kind: 'arena_reaction',
      reaction: 'clash',
    };

    const { html, buttons } = renderIdle({
      isLive: true,
      isMaster: false,
      onStartBattle: vi.fn(),
      pendingMasterRequest: req,
      onCompleteMasterRequest,
      ownTeam: [
        { refId: 'pk-ko', pokemon: makePokemon('pk-ko', 'Charmander', 0) },
        { refId: 'pk-ok', pokemon: makePokemon('pk-ok', 'Pikachu', 4) },
      ],
    });

    expect(html).toContain('Richiesta del Master — Contrasto (Pokémon)');
    const confirmBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Conferma Contrasto'),
    );
    expect(confirmBtn).toBeDefined();
    confirmBtn?.props.onClick?.();
    expect(onCompleteMasterRequest).toHaveBeenCalledWith(
      'Contrasto eseguita (Pikachu)',
    );
  });

  it('renders selectable non-KO Pokémon buttons for switch_pokemon requests, completes with chosen name, and supports dismissal', () => {
    const onStartBattle = vi.fn();
    const onCompleteMasterRequest = vi.fn();
    const onDismissMasterRequest = vi.fn();
    const req: MasterSwitchPokemonRequest = {
      id: 'req-switch-1',
      createdAt: 1002,
      targetPlayerIds: ['p1'],
      subject: 'pokemon',
      reason: 'Scegli chi entra per primo nella radura.',
      completedBy: [],
      kind: 'switch_pokemon',
      action: 'deploy',
    };

    const { html, buttons } = renderIdle({
      isLive: true,
      isMaster: false,
      onStartBattle,
      pendingMasterRequest: req,
      onCompleteMasterRequest,
      onDismissMasterRequest,
      ownTeam: [
        { refId: 'pk-1', pokemon: makePokemon('pk-1', 'Bulbasaur', 5) },
        { refId: 'pk-2', pokemon: makePokemon('pk-2', 'Charmander', 0) },
        { refId: 'pk-3', pokemon: makePokemon('pk-3', 'Squirtle', 3) },
      ],
    });

    expect(html).toContain('Richiesta del Master — Schiera Pokémon (Pokémon)');
    expect(html).toContain('Scegli chi entra per primo nella radura.');
    expect(html).toContain('Bulbasaur');
    expect(html).toContain('Squirtle');
    // KO Pokémon must not be selectable
    expect(html).not.toContain('Charmander');

    const squirtleBtn = buttons.find(
      (b) => extractText(b.props.children).trim() === 'Squirtle',
    );
    expect(squirtleBtn).toBeDefined();
    squirtleBtn?.props.onClick?.();
    expect(onCompleteMasterRequest).toHaveBeenCalledTimes(1);
    expect(onCompleteMasterRequest).toHaveBeenCalledWith(
      'Schiera Pokémon: Squirtle',
    );

    const dismissBtn = buttons.find(
      (b) => b.props['aria-label'] === 'Chiudi richiesta del Master',
    );
    dismissBtn?.props.onClick?.();
    expect(onDismissMasterRequest).toHaveBeenCalledTimes(1);

    expect(onStartBattle).not.toHaveBeenCalled();
  });

  it('shows an empty-state message for switch_pokemon when all team Pokémon are KO', () => {
    const req: MasterSwitchPokemonRequest = {
      id: 'req-switch-empty',
      createdAt: 1003,
      targetPlayerIds: ['p1'],
      subject: 'pokemon',
      reason: '',
      completedBy: [],
      kind: 'switch_pokemon',
      action: 'switch',
    };

    const { html, buttons } = renderIdle({
      isLive: true,
      isMaster: false,
      onStartBattle: vi.fn(),
      pendingMasterRequest: req,
      onCompleteMasterRequest: vi.fn(),
      onDismissMasterRequest: vi.fn(),
      ownTeam: [
        { refId: 'pk-ko', pokemon: makePokemon('pk-ko', 'Eevee', 0) },
      ],
    });

    expect(html).toContain('Richiesta del Master — Cambia Pokémon (Pokémon)');
    expect(html).toContain('Nessun Pokémon disponibile (non KO) in squadra al momento.');
    expect(html).not.toContain('Eevee');
    // Only the dismiss button should be present
    expect(buttons).toHaveLength(1);
    expect(buttons[0].props['aria-label']).toBe('Chiudi richiesta del Master');
  });

  it('also renders the pending request card in local mode without triggering battle start', () => {
    const onStartBattle = vi.fn();
    const onCompleteMasterRequest = vi.fn();
    const req: MasterArenaReactionRequest = {
      id: 'req-local-1',
      createdAt: 1004,
      targetPlayerIds: 'all',
      subject: 'trainer',
      reason: 'Reazione narrativa in locale',
      completedBy: [],
      kind: 'arena_reaction',
      reaction: 'reaction',
    };

    const { html, buttons } = renderIdle({
      isLive: false,
      isMaster: true,
      onStartBattle,
      pendingMasterRequest: req,
      onCompleteMasterRequest,
      onDismissMasterRequest: vi.fn(),
      trainerName: 'Red',
    });

    expect(html).toContain('Richiesta del Master — Reazione (Allenatore)');
    expect(html).toContain('Reazione narrativa in locale');

    const confirmBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Conferma Reazione'),
    );
    expect(confirmBtn).toBeDefined();
    confirmBtn?.props.onClick?.();
    expect(onCompleteMasterRequest).toHaveBeenCalledWith(
      'Reazione eseguita (Red)',
    );
    expect(onStartBattle).not.toHaveBeenCalled();
  });

  it('renders English copy for master quick-start and live player waiting views when language is en', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const masterHtml = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={true}
        isMaster={true}
        onStartBattle={vi.fn()}
      />,
    );
    expect(masterHtml).toContain('No battle in progress');
    expect(masterHtml).toContain('Auto-roll initiative on start');
    expect(masterHtml).toContain('New 1v1 Battle');
    expect(masterHtml).toContain('New 2v2 / Horde Battle');
    expect(masterHtml).toContain('Prepare Master Encounters');
    expect(masterHtml).toContain('Wild Pokémon');
    expect(masterHtml).toContain('NPC');
    expect(masterHtml).toContain(
      'Players will automatically see the battle as soon as you start it.',
    );

    const playerHtml = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={true}
        isMaster={false}
        onStartBattle={vi.fn()}
      />,
    );
    expect(playerHtml).toContain('No battle in progress');
    expect(playerHtml).toContain('Waiting for the Master to start an Arena battle');
  });

  it('renders English master request cards and localized outcomes when language is en', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const onCompleteMasterRequest = vi.fn();
    const req: MasterArenaReactionRequest = {
      id: 'req-react-en',
      createdAt: 1005,
      targetPlayerIds: ['p1'],
      subject: 'trainer',
      reason: 'A boulder falls from the ceiling!',
      completedBy: [],
      kind: 'arena_reaction',
      reaction: 'dodge',
    };

    const { html, buttons } = renderIdle({
      isLive: true,
      isMaster: false,
      onStartBattle: vi.fn(),
      pendingMasterRequest: req,
      onCompleteMasterRequest,
      onDismissMasterRequest: vi.fn(),
      trainerName: 'Ash',
    });

    expect(html).toContain('Master Arena request');
    expect(html).toContain('Master Request — Dodge (Trainer)');
    expect(html).toContain('Confirm Dodge');

    const confirmBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Confirm Dodge'),
    );
    expect(confirmBtn).toBeDefined();
    confirmBtn?.props.onClick?.();
    expect(onCompleteMasterRequest).toHaveBeenCalledWith(
      'Dodge completed (Ash)',
    );
  });
});
