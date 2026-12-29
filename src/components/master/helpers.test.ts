import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enMessages } from '../../i18n/en';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type { MasterActionRequest } from '../../types';
import { formatMasterRequestSummary, hpFillColor } from './helpers';

describe('master/helpers', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('computes hpFillColor thresholds', () => {
    expect(hpFillColor(75)).toBe('var(--pr-hp-high)');
    expect(hpFillColor(50)).toBe('var(--pr-hp-mid)');
    expect(hpFillColor(20)).toBe('var(--pr-hp-low)');
  });

  it('formats all four MasterActionRequest kinds in Italian and English', () => {
    const skillCheckReq: MasterActionRequest = {
      id: 'req-1',
      kind: 'skill_check',
      targetPlayerIds: 'all',
      subject: 'pokemon',
      attribute: 'insight',
      skill: 'alert',
      modifier: 2,
      opposed: true,
      opposedLabel: 'Stealth',
      reason: 'Rustling',
      createdAt: 1,
      completedBy: [],
    };
    expect(formatMasterRequestSummary(skillCheckReq, 'it')).toBe(
      'Tiro Pokémon: Percezione + Allerta (+2) • Contrapposta: Stealth',
    );
    expect(formatMasterRequestSummary(skillCheckReq, 'en')).toBe(
      'Pokémon Roll: Insight + Alert (+2) • Opposed: Stealth',
    );

    const skillCheckFallback: MasterActionRequest = {
      id: 'req-1b',
      kind: 'skill_check',
      targetPlayerIds: 'all',
      subject: 'trainer',
      modifier: -1,
      opposed: true,
      reason: '',
      createdAt: 1,
      completedBy: [],
    };
    expect(formatMasterRequestSummary(skillCheckFallback, 'it')).toBe(
      'Tiro Allenatore: Prova (-1) • Contrapposta',
    );
    expect(formatMasterRequestSummary(skillCheckFallback, 'en')).toBe(
      'Trainer Roll: Check (-1) • Opposed',
    );

    const arenaReq: MasterActionRequest = {
      id: 'req-2',
      kind: 'arena_reaction',
      targetPlayerIds: 'all',
      subject: 'pokemon',
      reaction: 'dodge',
      reason: '',
      createdAt: 2,
      completedBy: [],
    };
    expect(formatMasterRequestSummary(arenaReq, 'it')).toBe(
      'Arena (Pokémon): Schivata',
    );
    expect(formatMasterRequestSummary(arenaReq, 'en')).toBe(
      'Arena (Pokémon): Dodge',
    );

    const itemReq: MasterActionRequest = {
      id: 'req-3',
      kind: 'item_or_rest',
      targetPlayerIds: 'all',
      subject: 'trainer',
      action: 'rest',
      reason: '',
      createdAt: 3,
      completedBy: [],
    };
    expect(formatMasterRequestSummary(itemReq, 'it')).toBe(
      'Oggetto/Cura (Allenatore): Riposo',
    );
    expect(formatMasterRequestSummary(itemReq, 'en')).toBe(
      'Item/Heal (Trainer): Rest',
    );

    const switchReq: MasterActionRequest = {
      id: 'req-4',
      kind: 'switch_pokemon',
      targetPlayerIds: 'all',
      subject: 'pokemon',
      action: 'deploy',
      reason: '',
      createdAt: 4,
      completedBy: [],
    };
    expect(formatMasterRequestSummary(switchReq, 'it')).toBe(
      'Squadra (Pokémon): Schiera Pokémon',
    );
    expect(formatMasterRequestSummary(switchReq, 'en')).toBe(
      'Team (Pokémon): Deploy Pokémon',
    );
  });

  it('defaults formatMasterRequestSummary to the active store language', () => {
    const req: MasterActionRequest = {
      id: 'req-default',
      kind: 'item_or_rest',
      targetPlayerIds: 'all',
      subject: 'trainer',
      action: 'heal',
      reason: '',
      createdAt: 5,
      completedBy: [],
    };

    setLanguage('it');
    expect(formatMasterRequestSummary(req)).toBe(
      'Oggetto/Cura (Allenatore): Cura',
    );

    setLanguage('en');
    expect(formatMasterRequestSummary(req)).toBe(
      'Item/Heal (Trainer): Heal',
    );
  });
});
