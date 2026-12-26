import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  HelpReferenceDialog,
  type HelpCheatSection,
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
    .replace(/\s+/g, ' ')
    .trim();
}

describe('HelpReferenceDialog Corebook v3.0 rules reference', () => {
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
    expect(paralysis).toContain('velocità di movimento dimezzata');
    expect(paralysis).not.toContain('tiro fallisce');
    expect(paralysis).not.toContain('sforzo extra');

    // 3. Veleno / Gravemente Avvelenato
    const poison = stripTags(
      getRenderedArticle(html, 'Veleno / Gravemente Avvelenato'),
    );
    expect(poison).toContain('2 Danni all’applicazione e a fine round');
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
