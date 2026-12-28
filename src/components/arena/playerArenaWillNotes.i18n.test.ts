import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getLocalizedMoveName,
  itMessages,
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { translate } from '../../i18n/translate';
import type { MoveData } from '../../types';
import playerArenaShellSource from './PlayerArenaShell.tsx?raw';

describe('PlayerArenaShell Will-point move notes i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('uses i18n keys and getLocalizedMoveName instead of hardcoded Italian PV strings or selectedMove.nameIt', () => {
    expect(playerArenaShellSource).toContain(
      "t('playerArena.shell.moveWillSpentNote'",
    );
    expect(playerArenaShellSource).toContain(
      "t('playerArena.shell.moveNoWillNote'",
    );
    expect(playerArenaShellSource).toContain(
      'getLocalizedMoveName(selectedMove, lang)',
    );
    expect(playerArenaShellSource).not.toContain('ha 0 PV per');
    expect(playerArenaShellSource).not.toContain('−1 PV (${selectedMove.nameIt})');
  });

  it('formats Will-point move notes in Italian and English with localized move names', () => {
    const move: MoveData = {
      id: 'hyper-beam',
      name: 'Hyper Beam',
      nameIt: 'Iper Raggio',
      type: 'Normal',
      category: 'Special',
      power: 6,
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
      damageAttributes: ['special'],
      target: 'single',
      effectIt: 'Raggio potentissimo.',
      costsWillPoint: true,
    };

    setEnDataOverlayForTests({
      species: {},
      moves: {
        'hyper-beam': {
          name: 'Hyper Beam',
          description: 'A powerful beam.',
        },
      },
      abilities: {},
      items: {},
    });

    expect(itMessages['playerArena.shell.moveWillSpentNote']).toBeTruthy();
    expect(enMessages['playerArena.shell.moveWillSpentNote']).toBeTruthy();
    expect(itMessages['playerArena.shell.moveNoWillNote']).toBeTruthy();
    expect(enMessages['playerArena.shell.moveNoWillNote']).toBeTruthy();

    const itSpent = translate(
      'playerArena.shell.moveWillSpentNote',
      {
        pokemon: 'Dragonite',
        move: getLocalizedMoveName(move, 'it'),
      },
      'it',
    );
    const itZero = translate(
      'playerArena.shell.moveNoWillNote',
      {
        pokemon: 'Dragonite',
        move: getLocalizedMoveName(move, 'it'),
      },
      'it',
    );
    expect(itSpent).toBe('Dragonite −1 PV (Iper Raggio)');
    expect(itZero).toBe('⚠️ Dragonite ha 0 PV per Iper Raggio');

    const enSpent = translate(
      'playerArena.shell.moveWillSpentNote',
      {
        pokemon: 'Dragonite',
        move: getLocalizedMoveName(move, 'en'),
      },
      'en',
    );
    const enZero = translate(
      'playerArena.shell.moveNoWillNote',
      {
        pokemon: 'Dragonite',
        move: getLocalizedMoveName(move, 'en'),
      },
      'en',
    );
    expect(enSpent).toBe('Dragonite −1 Will (Hyper Beam)');
    expect(enZero).toBe('⚠️ Dragonite has 0 Will for Hyper Beam');
    expect(enSpent).not.toContain('PV');
    expect(enZero).not.toContain('PV');
    expect(enSpent).not.toContain('Iper Raggio');
    expect(enZero).not.toContain('Iper Raggio');
  });
});
