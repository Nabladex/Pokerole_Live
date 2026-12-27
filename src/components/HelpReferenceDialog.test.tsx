import { createElement } from 'react';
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

import { enMessages } from '../i18n/en';
import {
  getHelpContentVersion,
  getLoadedHelpContent,
  loadHelpContent,
  resetHelpContentForTests,
  subscribeHelpContent,
} from '../i18n/helpContent/loader';
import {
  itMessages,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  type TranslationKey,
} from '../i18n';
import {
  HelpReferenceDialog,
  type HelpCheatSection,
  type HelpGuideRole,
} from './HelpReferenceDialog';

function renderCheatSection(initialCheatSection: HelpCheatSection): string {
  return renderToStaticMarkup(
    createElement(HelpReferenceDialog, {
      open: true,
      onClose: () => {},
      role: 'player',
      initialTab: 'cheatsheet',
      initialCheatSection,
      onNavigate: () => {},
    }),
  );
}

function renderGuideTab(
  role: HelpGuideRole,
  initialGuideRole?: HelpGuideRole,
): string {
  return renderToStaticMarkup(
    createElement(HelpReferenceDialog, {
      open: true,
      onClose: () => {},
      role,
      initialTab: 'guide',
      initialGuideRole,
      onNavigate: () => {},
    }),
  );
}

function getRenderedArticle(html: string, title: string): string {
  const escapedTitle = title.replace(/&/g, '&amp;');
  const articles = html.match(/<article[\s\S]*?<\/article>/g) ?? [];
  const match = articles.find((article) =>
    article.includes(`<span>${escapedTitle}</span>`),
  );
  expect(match, `Rendered article "${title}" should exist`).toBeDefined();
  return match!;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

describe('HelpReferenceDialog Corebook v3.0 rules reference', () => {
  beforeEach(async () => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetHelpContentForTests();
    setLanguage('it');
    await loadHelpContent('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetHelpContentForTests();
  });

  it('accurately states all 6 status condition rules (Corebook v3.0 pp. 88-89)', () => {
    const html = renderCheatSection('statuses');

    // 1. Scottatura 1 / 2 / 3
    const burn = stripTags(getRenderedArticle(html, 'Scottatura 1 / 2 / 3'));
    expect(burn).toContain('1 Danno');
    expect(burn).toContain('2 Danni Letali');
    expect(burn).toContain('3 Danni Letali');
    expect(burn).toContain('+1 danno per ogni round successivo');
    expect(burn).not.toContain('efficacia offensiva fisica');

    // 2. Paralisi
    const paralysis = stripTags(getRenderedArticle(html, 'Paralisi'));
    expect(paralysis).toContain('2 Destrezza');
    expect(paralysis).toContain('minimo 0');
    expect(paralysis).toContain('12 ore');
    expect(paralysis).toContain('immobilizzato');
    expect(paralysis).toContain('riserva di dadi');
    expect(paralysis).not.toContain('velocità di movimento dimezzata');
    expect(paralysis).not.toContain('tiro fallisce');
    expect(paralysis).not.toContain('sforzo extra');

    // 3. Veleno / Gravemente Avvelenato
    const poison = stripTags(
      getRenderedArticle(html, 'Veleno / Gravemente Avvelenato'),
    );
    expect(poison).toContain('2 Danni all’applicazione e a fine round');
    expect(poison).toContain('2 Danni Letali');
    expect(poison).not.toContain('1 danno a fine round');

    // 4. Sonno
    const sleep = stripTags(getRenderedArticle(html, 'Sonno'));
    expect(sleep).toContain('inizio turno');
    expect(sleep).toContain('Percezione');
    expect(sleep).toContain('Azione');
    expect(sleep).toContain('5 successi complessivi');
    expect(sleep).not.toContain('Vitalità');

    // 5. Confusione
    const confusion = stripTags(getRenderedArticle(html, 'Confusione'));
    expect(confusion).toContain('−1 Iniziale–Standard');
    expect(confusion).toContain('−2 Avanzato–Asso');
    expect(confusion).toContain('−3 Maestro+');
    expect(confusion).toContain('1 Danno');
    expect(confusion).not.toContain('colpirsi da solo');

    // 6. Congelamento
    const freeze = stripTags(getRenderedArticle(html, 'Congelamento'));
    expect(freeze).toContain('5 PS');
    expect(freeze).toContain('2 Difesa');
    expect(freeze).toContain('2 Difesa Speciale');
    expect(freeze).toContain('superefficace contro Ghiaccio');
    expect(freeze).not.toContain('Forza/Vitalità');
  });

  it('accurately states combat reactions and Super Effective damage (Corebook v3.0 pp. 52, 65, 74-75)', () => {
    const html = renderCheatSection('combat');

    // 7. Schivata vs Contrasto
    const reactions = stripTags(
      getRenderedArticle(html, 'Schivata vs Contrasto'),
    );
    expect(reactions).toContain('Destrezza + Evasione');
    expect(reactions).toContain('Forza + Contrasto');
    expect(reactions).toContain('Speciale + Contrasto');
    expect(reactions).not.toContain('Elusione');
    expect(reactions).not.toContain('Forza + Rissa');

    // 8. Superefficace
    const damage = stripTags(
      getRenderedArticle(html, 'Danno, STAB, Critico & 0 Successi'),
    );
    expect(damage).toContain('Superefficace: +1 danno extra');
    expect(damage).toContain('+2');
    expect(damage).toContain('dopo il tiro');
    expect(damage).not.toContain('Superefficace: +1 dado');
  });

  it('accurately states capture throw, status bonus, and Poké Ball seal dice (Corebook v3.0 pp. 102-104)', () => {
    const html = renderCheatSection('capture');

    // 9. Tiro di Lancio
    const throwEntry = stripTags(getRenderedArticle(html, 'Tiro di Lancio'));
    expect(throwEntry).toContain('Destrezza/Forza + Lancio');
    expect(throwEntry).not.toContain('Atletica');

    // 10. Bonus PS e Bonus Stati
    const bonusArticle = getRenderedArticle(html, 'Bonus PS e Bonus Stati');
    const bonusBullets = (bonusArticle.match(/<li[\s\S]*?<\/li>/g) ?? []).map(
      stripTags,
    );
    const statusBullets = bonusBullets.filter((b) =>
      b.toLowerCase().includes('stato'),
    );
    expect(statusBullets).toHaveLength(1);
    expect(statusBullets[0]).toContain('+1');
    expect(bonusArticle).not.toContain('Stato alterato lieve');
    expect(bonusArticle).not.toContain('Stato alterato grave');

    // 10b. Fallimento Critico (Corebook v3.0 pp. 35, 103)
    const criticalFailure = stripTags(
      getRenderedArticle(html, 'Fallimento Critico'),
    );
    expect(criticalFailure).toContain('3 successi in meno di quelli richiesti');
    expect(criticalFailure).toContain('si libera');
    expect(criticalFailure).toContain('inutilizzabile');
    expect(criticalFailure).not.toContain('troppi 1');

    // 11. Principali Poké Ball & Ambiente
    const ballsArticle = getRenderedArticle(
      html,
      'Principali Poké Ball & Ambiente',
    );
    expect(ballsArticle).toContain('Poké Ball: sigillo da 4 dadi');
    expect(ballsArticle).toContain('Mega Ball: sigillo da 6 dadi');
    expect(ballsArticle).toContain('Ultra Ball: sigillo da 8 dadi');
    expect(ballsArticle).not.toContain('standard (+0)');
    expect(ballsArticle).not.toContain('+1 dado / affidabile');
    expect(ballsArticle).not.toContain('+2 dadi / alta efficacia');
  });

  it('preserves entry icons and contains searchable Corebook v3.0 terms (Evasione, Contrasto, Lancio, Percezione)', () => {
    const iconExpectedTitles: Record<
      'statuses' | 'combat' | 'capture',
      string[]
    > = {
      statuses: [
        'Scottatura 1 / 2 / 3',
        'Paralisi',
        'Veleno / Gravemente Avvelenato',
        'Sonno',
        'Confusione',
        'Congelamento',
      ],
      combat: [
        'Schivata vs Contrasto',
        'Danno, STAB, Critico & 0 Successi',
      ],
      capture: [
        'Tiro di Lancio',
        'Bonus PS e Bonus Stati',
        'Principali Poké Ball & Ambiente',
      ],
    };

    const renderedBySection: Record<'statuses' | 'combat' | 'capture', string> =
      {
        statuses: renderCheatSection('statuses'),
        combat: renderCheatSection('combat'),
        capture: renderCheatSection('capture'),
      };

    // Searchable Corebook terms appear in the expected rendered articles
    expect(
      stripTags(getRenderedArticle(renderedBySection.combat, 'Schivata vs Contrasto')).toLowerCase(),
    ).toContain('evasione');
    expect(
      stripTags(getRenderedArticle(renderedBySection.combat, 'Schivata vs Contrasto')).toLowerCase(),
    ).toContain('contrasto');
    expect(
      stripTags(getRenderedArticle(renderedBySection.capture, 'Tiro di Lancio')).toLowerCase(),
    ).toContain('lancio');
    expect(
      stripTags(getRenderedArticle(renderedBySection.statuses, 'Sonno')).toLowerCase(),
    ).toContain('percezione');

    // Every modified entry preserves its title and renders its icon (<svg> or <img>)
    for (const secId of ['statuses', 'combat', 'capture'] as const) {
      const html = renderedBySection[secId];
      for (const expectedTitle of iconExpectedTitles[secId]) {
        const article = getRenderedArticle(html, expectedTitle);
        const heading = article.match(/<h4[^>]*>[\s\S]*?<\/h4>/)?.[0] ?? '';
        expect(heading).toMatch(/<(?:svg|img)\b/);
      }
    }
  });
});

describe('HelpReferenceDialog bilingual lazy i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetHelpContentForTests();
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetHelpContentForTests();
  });

  it('maintains 1:1 help.* chrome key parity between itMessages and enMessages', () => {
    const itHelpKeys = (Object.keys(itMessages) as TranslationKey[])
      .filter((k) => k.startsWith('help.'))
      .sort();
    const enHelpKeys = (Object.keys(enMessages) as TranslationKey[])
      .filter((k) => k.startsWith('help.'))
      .sort();

    expect(itHelpKeys.length).toBeGreaterThanOrEqual(15);
    expect(enHelpKeys).toEqual(itHelpKeys);
    for (const key of itHelpKeys) {
      expect(itMessages[key].trim().length).toBeGreaterThan(0);
      expect(enMessages[key].trim().length).toBeGreaterThan(0);
    }
  });

  it('loads only the requested locale bundle and caches it by AppLanguage', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeHelpContent(listener);
    const versionBefore = getHelpContentVersion();

    try {
      expect(getLoadedHelpContent('en')).toBeNull();
      expect(getLoadedHelpContent('it')).toBeNull();

      const enBundle = await loadHelpContent('en');
      expect(enBundle).not.toBeNull();
      expect(getLoadedHelpContent('en')).toBe(enBundle);
      expect(getLoadedHelpContent('it')).toBeNull();
      expect(getHelpContentVersion()).toBe(versionBefore + 1);
      expect(listener).toHaveBeenCalledTimes(1);

      // Second call hits memory cache without incrementing version or notifying
      const cachedEn = await loadHelpContent('en');
      expect(cachedEn).toBe(enBundle);
      expect(getHelpContentVersion()).toBe(versionBefore + 1);
      expect(listener).toHaveBeenCalledTimes(1);

      // Loading Italian populates 'it' without evicting 'en'
      const itBundle = await loadHelpContent('it');
      expect(itBundle).not.toBeNull();
      expect(getLoadedHelpContent('it')).toBe(itBundle);
      expect(getLoadedHelpContent('en')).toBe(enBundle);
      expect(getHelpContentVersion()).toBe(versionBefore + 2);
    } finally {
      unsubscribe();
    }
  });

  it('renders localized loading state cleanly before the active locale module loads', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const cheatHtml = stripTags(renderCheatSection('checks'));
    expect(cheatHtml).toContain('Rules & Quick Guide');
    expect(cheatHtml).toContain('Loading guide...');
    expect(cheatHtml).not.toContain('Regole & Guida Rapida');

    const guideHtml = stripTags(renderGuideTab('master'));
    expect(guideHtml).toContain('View walkthrough for:');
    expect(guideHtml).toContain('Master Guide');
    expect(guideHtml).toContain('Player Guide');
    expect(guideHtml).toContain('Loading guide...');
  });

  it('renders full English cheatsheet, localized 8 ranks, and player/master guides with zero Italian rank labels', async () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');
    await loadHelpContent('en');

    // Checks section + chrome
    const checksHtml = renderCheatSection('checks');
    const checksText = stripTags(checksHtml);
    expect(checksText).toContain('Rules & Quick Guide');
    expect(checksText).toContain('Corebook Cheat-Sheet');
    expect(checksText).toContain('Where to Find Things');
    expect(checksText).toContain('Check Difficulty (1–5+ successes)');
    expect(checksText).toContain('Pain Penalization');
    expect(checksText).toContain('Spending Will Points (WP)');
    expect(checksText).toContain('Multiple Actions per Round');
    expect(checksText).not.toContain('Prove & Dolore');

    // Statuses section
    const statusesHtml = renderCheatSection('statuses');
    const statusesText = stripTags(statusesHtml);
    expect(statusesText).toContain('Burn 1 / 2 / 3');
    expect(statusesText).toContain('Paralysis');
    expect(statusesText).toContain('Poison / Badly Poisoned');
    expect(statusesText).toContain('Sleep');
    expect(statusesText).toContain('Insight');
    expect(statusesText).not.toContain('Scottatura');
    expect(statusesText).not.toContain('Percezione');

    const enParalysis = stripTags(getRenderedArticle(statusesHtml, 'Paralysis'));
    expect(enParalysis).toContain('2 Dexterity');
    expect(enParalysis).toContain('minimum 0');
    expect(enParalysis).toContain('12 hours');
    expect(enParalysis).toContain('immobilized');
    expect(enParalysis).toContain('dice pool');
    expect(enParalysis).not.toContain('movement speed is halved');

    const enPoison = stripTags(
      getRenderedArticle(statusesHtml, 'Poison / Badly Poisoned'),
    );
    expect(enPoison).toContain('2 Damage when applied');
    expect(enPoison).toContain('2 Lethal Damage');

    // Combat & Capture sections
    const combatText = stripTags(renderCheatSection('combat'));
    expect(combatText).toContain('Dodge vs Clash');
    expect(combatText).toContain('Dexterity + Evasion');
    expect(combatText).toContain('Strength + Clash');
    expect(combatText).toContain('Neutral Battle Maneuvers');

    const captureText = stripTags(renderCheatSection('capture'));
    expect(captureText).toContain('Throw Roll');
    expect(captureText).toContain('Great Ball: 6-dice seal');
    expect(captureText).not.toContain('Mega Ball');

    // Weather & 8 Ranks section uses getLocalizedRankLabel with zero Italian rank names
    const ranksHtml = renderCheatSection('weather_ranks');
    const ranksArticle = stripTags(
      getRenderedArticle(ranksHtml, 'The 8 Ranks of Pokérole 3.0'),
    );
    expect(ranksArticle).toContain('1. Starter');
    expect(ranksArticle).toContain('2. Rookie');
    expect(ranksArticle).toContain('3. Standard');
    expect(ranksArticle).toContain('4. Advanced');
    expect(ranksArticle).toContain('5. Expert');
    expect(ranksArticle).toContain('6. Ace');
    expect(ranksArticle).toContain('7. Master');
    expect(ranksArticle).toContain('8. Champion');
    expect(ranksArticle).not.toContain('Iniziale');
    expect(ranksArticle).not.toContain('Principiante');
    expect(ranksArticle).not.toContain('Avanzato');
    expect(ranksArticle).not.toContain('Esperto');
    expect(ranksArticle).not.toContain('Asso');
    expect(ranksArticle).not.toContain('Maestro');
    expect(ranksArticle).not.toContain('Campione');

    // Player Guide
    const playerGuideText = stripTags(renderGuideTab('player'));
    expect(playerGuideText).toContain('Team, Sheets & Progression');
    expect(playerGuideText).toContain('Team & PC Box');
    expect(playerGuideText).toContain('Arena & Live Reactions');
    expect(playerGuideText).not.toContain('Squadra & Box PC');

    // Master Guide
    const masterGuideText = stripTags(renderGuideTab('master', 'master'));
    expect(masterGuideText).toContain('1. Before the Session');
    expect(masterGuideText).toContain('Create or Manage a Live Room');
    expect(masterGuideText).toContain('Run Arena, Turns & Reactions');
    expect(masterGuideText).toContain('Award XP, Rewards & Pokémon');
    expect(masterGuideText).not.toContain('Prima della sessione');
  });

  it('restores Italian copy cleanly when switching back from en to it', async () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');
    await loadHelpContent('en');
    expect(stripTags(renderCheatSection('checks'))).toContain(
      'Pain Penalization',
    );

    setLanguage('it');
    await loadHelpContent('it');
    const itChecks = stripTags(renderCheatSection('checks'));
    expect(itChecks).toContain('Regole & Guida Rapida');
    expect(itChecks).toContain('Penalità da Dolore');
    expect(itChecks).not.toContain('Pain Penalization');

    const itRanks = stripTags(renderCheatSection('weather_ranks'));
    expect(itRanks).toContain('1. Iniziale (Starter)');
    expect(itRanks).toContain('8. Campione (Champion)');
  });
});
