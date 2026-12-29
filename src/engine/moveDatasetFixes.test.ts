import { describe, expect, it } from 'vitest';
import movesData from '../../public/data/moves.json';
import type { MoveData } from '../types/data';

const moves = movesData as MoveData[];
const movesMap: Record<string, MoveData> = Object.fromEntries(
  moves.map((mv) => [mv.id, mv]),
);

describe('Corebook v3.0 move dataset extraction fixes', () => {
  it('enforces power === 0 on all Support moves', () => {
    const invalidSupportMoves = moves.filter(
      (mv) => mv.category === 'Support' && mv.power !== 0,
    );
    expect(invalidSupportMoves.map((mv) => mv.id)).toEqual([]);
  });

  it('preserves both reaction and lateReaction on all dual-reaction moves', () => {
    for (const mv of moves) {
      const effLow = mv.effectIt.toLowerCase();
      const lateMatch = /reazione tardiva\s*(\d+)/.exec(effLow);
      const reactionMatch = /reazione\s*(\d+)/.exec(effLow);

      if (lateMatch && reactionMatch) {
        expect(mv.lateReaction, `${mv.id} lateReaction`).toBe(
          Number(lateMatch[1]),
        );
        expect(mv.reaction, `${mv.id} reaction`).toBe(Number(reactionMatch[1]));
      }
    }

    // Late-reaction-only moves must not gain a spurious priority reaction
    for (const lateOnlyId of ['boato', 'contrattacco']) {
      const mv = movesMap[lateOnlyId];
      expect(mv).toBeDefined();
      expect(mv.lateReaction).toBeGreaterThan(0);
      expect(mv.reaction).toBeUndefined();
    }
  });

  it('repairs precedenza (Support power 0)', () => {
    const precedenza = movesMap.precedenza;
    expect(precedenza).toBeDefined();
    expect(precedenza.category).toBe('Support');
    expect(precedenza.power).toBe(0);
    expect(precedenza.reaction).toBe(1);
  });

  it('repairs fintoattacco and sbigoattacco dual reaction metadata', () => {
    for (const id of ['fintoattacco', 'sbigoattacco'] as const) {
      const mv = movesMap[id];
      expect(mv).toBeDefined();
      expect(mv.reaction).toBe(6);
      expect(mv.lateReaction).toBe(1);
    }
  });

  it('repairs magivelo truncated effectIt ending', () => {
    const magivelo = movesMap.magivelo;
    expect(magivelo).toBeDefined();
    expect(magivelo.effectIt.endsWith('del campo.')).toBe(true);
    expect(magivelo.effectIt.endsWith('del cam')).toBe(false);
  });

  it('repairs alta-cucina garbled OCR tokens in effectIt', () => {
    const altaCucina = movesMap['alta-cucina'];
    expect(altaCucina).toBeDefined();
    expect(altaCucina.effectIt).toContain(
      "Se l'Utilizzatore sta fornendo Riparo ad un Tatsugiri alleato, Aumenta di 1 un Attributo a seconda del colore dell'Alleato",
    );
    expect(altaCucina.effectIt).not.toContain('*');
    expect(altaCucina.effectIt).not.toContain('Riparo a ad un');
    expect(altaCucina.effectIt).not.toContain('un Forza Attributo');
  });

  it('repairs irregolaser by moving the variable-power rule from flavorIt into effectIt', () => {
    const irregolaser = movesMap.irregolaser;
    expect(irregolaser).toBeDefined();
    expect(irregolaser.effectIt).toBe(
      'Bersaglio Singolo. Prima di tirare i danni, Tira 1 Dado per determinare la Potenza di questa Mossa.',
    );
    expect(irregolaser.flavorIt).toBe(
      "Il Pokémon è formato da multiple teste distinte che raramente vanno d'accordo, ma quando lo sono, la loro potenza combinata è devastante.",
    );
  });

  it('repairs scontro English placeholder with Italian Corebook v3.0 text', () => {
    const scontro = movesMap.scontro;
    expect(scontro).toBeDefined();
    expect(scontro.effectIt.startsWith('Bersaglio Singolo.')).toBe(true);
    expect(scontro.effectIt).not.toContain('Single Target');
  });

  it('contains no untranslated English bleed fragments in effectIt or flavorIt across all moves', () => {
    const englishBleedRe =
      /(?:\b(?:Single Target|Projectile Move|Successive Actions|Duration\s+\d+\s+Rounds?|The battlefield|Reaction\.)\b|\.the Target\b|\bthe Target\.)/i;

    const offenders = moves
      .filter(
        (mv) =>
          englishBleedRe.test(mv.effectIt) ||
          (mv.flavorIt !== undefined && englishBleedRe.test(mv.flavorIt)),
      )
      .map((mv) => mv.id);

    expect(offenders).toEqual([]);
  });

  it('contains no right-column PDF token splices in effectIt across all moves', () => {
    const splicePatterns: RegExp[] = [
      /\b(Stato|Reazione|Speciale|Fuoco)\s+\1\b/i,
      /Azioni\s+(?:Destrezza|Forza|Speciale|Difesa)\s+Successive/i,
      /a\s+se\s+(?:Speciale|Forza|Destrezza|Difesa)\s+stesso/i,
      /\.\s+(?:Forza|Difesa|Destrezza)\s+(?:Aumenta|Riduce)\b/,
      /\.\s+Mossa\s+(?:Erba|Fuoco|Acqua|Elettro|Ghiaccio|Psico|Drago|Folletto)\s*$/,
      /\*\s*Forza\s+e\s+Speciali/,
      /\bTipo\s+era\s+Mossa\s+/i,
      /\be\s+la\s+\d+\s+Difesa\b/i,
      /\bpossiedono\s+\d+\s+l['’]Effetto\b/i,
      /\btutte\s+le\s+Reazione\b/i,
    ];

    const offenders = moves
      .filter((mv) => splicePatterns.some((re) => re.test(mv.effectIt)))
      .map((mv) => mv.id);

    expect(offenders).toEqual([]);
  });

  it('sets costsWillPoint on every move stating Consuma 1 Punto Volontà', () => {
    const missing = moves
      .filter(
        (mv) =>
          /consuma\s+1\s+punto\s+volont[aà]/i.test(mv.effectIt) &&
          mv.costsWillPoint !== true,
      )
      .map((mv) => mv.id);

    expect(missing).toEqual([]);
    expect(movesMap.acquanello?.costsWillPoint).toBe(true);
  });

  it('sets isBullet on every Tipo Proiettile / Mossa Proiettile move', () => {
    const missing = moves
      .filter(
        (mv) =>
          /(?:tipo|mossa)\s+proiettil/i.test(mv.effectIt) &&
          mv.isBullet !== true,
      )
      .map((mv) => mv.id);

    expect(missing).toEqual([]);
    expect(movesMap.sparalance?.isBullet).toBe(true);
    expect(movesMap.sparalance?.isRanged).toBe(true);
  });

  it('sets alwaysCritical on all and only Brutto Colpo moves', () => {
    const expectedAlwaysCritIds = [
      'alitogelido',
      'idroraffica',
      'prestigiafiore',
      'pugnotenebra',
      'sprintaboom',
      'tempestretta',
    ];

    const actualAlwaysCritIds = moves
      .filter((mv) => mv.alwaysCritical === true)
      .map((mv) => mv.id)
      .toSorted();

    expect(actualAlwaysCritIds).toEqual(expectedAlwaysCritIds);

    for (const mv of moves) {
      const hasBruttoColpo = /\bbrutto\s+colpo\b/i.test(mv.effectIt);
      expect(Boolean(mv.alwaysCritical), `${mv.id} alwaysCritical`).toBe(
        hasBruttoColpo,
      );
    }
  });

  it('repairs all 13 PDF text-bleed moves with clean Italian Corebook v3.0 text', () => {
    expect(movesMap.sparalance?.effectIt).toBe(
      'Bersaglio Singolo. A Distanza. Azioni Successive. Tipo Proiettile.',
    );
    expect(movesMap.elettrogelo?.effectIt.endsWith(
      'Tira 3 Dadi Opportunità per Paralizzare il Bersaglio.',
    )).toBe(true);
    expect(movesMap.elettrogelo?.flavorIt).toContain(
      "L'Utilizzatore si ricopre di ghiaccio",
    );
    expect(movesMap['campo-nebbioso']?.effectIt).toBe(
      'Bersaglia il Campo di Lotta. Tutti i Problemi e Condizioni di Stato sono curati e non possono più essere inflitte. Le Mosse di Tipo Drago Fisiche e Speciali hanno Potenza 0. Durata 4 Round.',
    );
    expect(movesMap['campo-nebbioso']?.flavorIt).toContain(
      'Il campo di battaglia è avvolto da una nebbia rosa',
    );
    expect(movesMap['campo-psichico']?.effectIt).toContain(
      'Aggiungi 1 Dado Extra di Danno a tutte le Mosse Fisiche & Speciali di Tipo Psico.',
    );
    expect(movesMap['campo-psichico']?.effectIt.endsWith('Durata 4 Round.')).toBe(
      true,
    );
    expect(movesMap['campo-psichico']?.flavorIt).toContain(
      "L'intero campo di battaglia",
    );
    expect(movesMap.alleggerimento?.effectIt).toBe(
      "Su Sé Stesso. Infliggi 2 Danni all'Utilizzatore. Aumenta di 2 la Forza, Destrezza e Speciale dell'Utilizzatore.",
    );
    expect(movesMap.aracampo?.effectIt).toBe(
      'Bersaglia il Campo di Lotta. Aumenta di 1 la Forza e lo Speciale di Tutti i Pokémon di Tipo Erba.',
    );
    expect(movesMap.dracofonia?.effectIt).toContain(
      'infligge Dadi Offensivi a se stesso pari a Metà dei propri PS Totali',
    );
    expect(movesMap.fiordifesa?.effectIt).toBe(
      'Bersaglia il Campo di Lotta. Aumenta di 1 la Difesa di tutti i Pokémon di Tipo Erba.',
    );
    expect(movesMap['generatore-v']?.effectIt).toBe(
      "Bersaglio Singolo. Mossa Esclusiva. Riduce di 1 la Destrezza, la Difesa e la Difesa Speciale dell'Utilizzatore.",
    );
    expect(movesMap.geocontrollo?.effectIt).toBe(
      "Su Sé Stesso. Mossa Caricata. Mossa Esclusiva. Aumenta di 2 la Destrezza, lo Speciale e la Difesa Speciale dell'Utilizzatore.",
    );
    expect(movesMap['grido-del-drago']?.effectIt).toBe(
      "Bersaglia gli Alleati a Portata. Tutte le Mosse Fisiche e Speciali degli Alleati ora possiedono l'Effetto Aggiuntivo “Critico Elevato”. *Se un Alleato è di Tipo Drago, Aumenta di 1 i suoi Forza e Speciale.",
    );
    expect(movesMap.squamacolpo?.effectIt).toContain(
      'A Distanza. Azioni Successive. *Se Tutte 5 le azioni colpiscono con successo',
    );
    expect(movesMap['ultima-fiamma']?.effectIt).toContain(
      "Se il suo unico Tipo era Fuoco, ora è Tipo Neutrale. Le Mosse di Tipo Fuoco dell'Utilizzatore",
    );
  });

  it('repairs statChanges on barricata, corsa-alloro, erbapatto, pulizie, raggiometeora, and elettroraggio while preserving edge cases', () => {
    expect(movesMap.barricata?.statChanges).toEqual([
      { target: 'self', stat: 'spDefense', delta: 1 },
      { target: 'self', stat: 'defense', delta: 1 },
    ]);
    expect(movesMap['corsa-alloro']?.statChanges).toEqual([
      { target: 'self', stat: 'special', delta: -2 },
    ]);
    expect(movesMap.erbapatto?.statChanges).toEqual([
      { target: 'foe', stat: 'dexterity', delta: -1 },
    ]);
    expect(movesMap.pulizie?.statChanges).toEqual([
      { target: 'self', stat: 'strength', delta: 1 },
      { target: 'self', stat: 'dexterity', delta: 1 },
    ]);
    expect(movesMap.raggiometeora?.statChanges).toEqual([
      { target: 'self', stat: 'special', delta: 1 },
    ]);
    expect(movesMap.elettroraggio?.statChanges).toEqual([
      { target: 'self', stat: 'special', delta: 1 },
    ]);

    // Type-conditional battlefield buffs must not emit unconditional statChanges
    expect(movesMap.aracampo?.statChanges).toBeUndefined();
    expect(movesMap.fiordifesa?.statChanges).toBeUndefined();

    // Forzasegreta intentionally keeps a descriptor-only chanceEffects[0] (Corebook p. 546)
    const forzasegreta = movesMap.forzasegreta;
    expect(forzasegreta?.chanceEffects).toHaveLength(1);
    expect(forzasegreta?.chanceEffects?.[0]).toEqual({
      dice: 3,
      descriptionIt:
        '3 Dadi Opp.: Infliggere uno stato, determinato dal tipo di ambiente o campo attivo',
    });
  });

  it('keeps mechanical rules out of flavorIt across all 852 moves', () => {
    const leakedRuleInFlavorRe =
      /^\*|\bFuori dalla Lotta\b|\bPer l['’]Intera Durata\b|\bper [lL]['’]Intera Scena\b|\bSe (?:il|un) Bersaglio\b|^Non ha effetto\.|\bIgnora\b|\bI Pokémon Tipo (?:Buio|Acciaio|Acqua|Fuoco|Erba|Elettro|Ghiaccio|Terra|Roccia|Volante|Psico|Coleottero|Veleno|Spettro|Drago|Folletto|Lotta|Normale)\b|\bQuesta Mossa (?:può|piò) essere utilizzata solo se\b|\bnon viene curat[oa] tramite questo effetto\b|\bAumenta di \d+ la Potenza\b/;

    const offenders = moves
      .filter((mv) => mv.flavorIt && leakedRuleInFlavorRe.test(mv.flavorIt))
      .map((mv) => mv.id);

    expect(offenders).toEqual([]);

    // Spot-check repaired multi-paragraph rule moves
    expect(movesMap.affilatore?.effectIt).toContain(
      '*Questo effetto si può accumulare fino a 3 volte.',
    );
    expect(movesMap['quick-attack']?.effectIt).toContain(
      'Fuori dalla Lotta, raddoppia la velocità di movimento del Pokémon.',
    );
    expect(movesMap.splash?.effectIt).toBe('Su Sé Stesso. Non ha effetto.');
    expect(movesMap.splash?.flavorIt).toBe("Oh, per l'amor di Arceus...");
    expect(movesMap.tiromirato?.effectIt).toContain('Ignora di effetti');
  });

  it('ensures every non-stub move has a distinct non-empty flavorIt', () => {
    const missingFlavor = moves
      .filter((mv) => !mv.flavorIt || mv.flavorIt.trim().length === 0)
      .map((mv) => mv.id);
    expect(missingFlavor).toEqual([]);

    const seen = new Map<string, string[]>();
    for (const mv of moves) {
      const fl = mv.flavorIt?.trim() ?? '';
      const ids = seen.get(fl) ?? [];
      ids.push(mv.id);
      seen.set(fl, ids);
    }
    const duplicates = [...seen.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([, ids]) => ids);
    expect(duplicates).toEqual([]);

    expect(movesMap.marteldrago?.flavorIt).not.toBe(
      movesMap.dragartigli?.flavorIt,
    );
    expect(movesMap.elettrogelo?.flavorIt).not.toBe(
      movesMap.vampagelida?.flavorIt,
    );
  });

  it('fixes the poltergeist "piò" typo and English "and" bleed in bora across all moves', () => {
    const pioOffenders = moves
      .filter(
        (mv) =>
          /\bpiò\b/i.test(mv.effectIt) ||
          (mv.flavorIt !== undefined && /\bpiò\b/i.test(mv.flavorIt)),
      )
      .map((mv) => mv.id);
    expect(pioOffenders).toEqual([]);

    const englishAndOffenders = moves
      .filter(
        (mv) =>
          /\band\b/.test(mv.effectIt) ||
          (mv.flavorIt !== undefined && /\band\b/.test(mv.flavorIt)),
      )
      .map((mv) => mv.id);
    expect(englishAndOffenders).toEqual([]);

    expect(movesMap.poltergeist?.effectIt).toContain(
      'Questa Mossa può essere utilizzata solo se il Bersaglio sta Tenendo uno Strumento',
    );
    expect(movesMap.bora?.effectIt).toContain(
      "rimuove Bassa Precisione e aggiunge l'effetto",
    );
    expect(movesMap.bora?.flavorIt).toContain(
      "L'Utilizzatore evoca un vento gelido e turbolento",
    );
  });
});
