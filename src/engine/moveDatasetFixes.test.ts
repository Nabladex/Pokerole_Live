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
});
