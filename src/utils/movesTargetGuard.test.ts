import { describe, expect, it } from 'vitest';
import type { MoveData, MoveTarget } from '../types/data';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

const rawMovesJson = fsModule.readFileSync(
  new URL('../../public/data/moves.json', import.meta.url),
  'utf8',
);
const allMoves = JSON.parse(rawMovesJson) as MoveData[];

const VALID_MOVE_TARGETS: ReadonlySet<MoveTarget> = new Set([
  'single',
  'allFoes',
  'self',
  'ally',
  'allies',
  'area',
  'battlefield',
]);

const MULTI_FOE_EFFECT_RE =
  /tutti\s+i\s+nemici|bersagli[ao]?\s+tutti\s+gli\s+avversari/i;
const ALLY_GROUP_EFFECT_RE =
  /tutti\s+gli\s+alleati|bersagli[ao]\s+(?:l['’]utilizzatore\s+e\s+)?(?:tutti\s+)?gli\s+alleati/i;
const SINGLE_TARGET_PREFIX_RE =
  /^(?:bersaglio\s+singolo|bersaglia\s+avversario\s+casuale)\b/i;

const REPAIRED_SINGLE_TARGET_IDS = [
  'tuono',
  'tifone',
  'solarraggio',
  'lama-solare',
  'palla-clima',
  'idrovapore',
  'slavina',
  'elettroraggio',
  'astrocarica',
  'auraswoosh',
  'ferrorullo',
  'fragortempo',
  'raggio-dombra',
  'vortighiaccio',
  'zona-buiabuia',
  'baraonda',
  'coro',
  'nemesi',
  'sferapolline',
] as const;

export interface MoveTargetMismatch {
  id: string;
  nameIt: string;
  actualTarget: MoveTarget;
  expectedTarget: 'single' | 'allFoes' | 'allies';
  effectPrefix: string;
}

export function findMoveTargetMismatches(
  moves: readonly Pick<MoveData, 'id' | 'nameIt' | 'target' | 'effectIt'>[],
): MoveTargetMismatch[] {
  const mismatches: MoveTargetMismatch[] = [];
  for (const move of moves) {
    const effect = move.effectIt ?? '';
    if (MULTI_FOE_EFFECT_RE.test(effect)) {
      if (move.target !== 'allFoes') {
        mismatches.push({
          id: move.id,
          nameIt: move.nameIt,
          actualTarget: move.target,
          expectedTarget: 'allFoes',
          effectPrefix: effect.slice(0, 80),
        });
      }
    } else if (ALLY_GROUP_EFFECT_RE.test(effect)) {
      if (move.target !== 'allies') {
        mismatches.push({
          id: move.id,
          nameIt: move.nameIt,
          actualTarget: move.target,
          expectedTarget: 'allies',
          effectPrefix: effect.slice(0, 80),
        });
      }
    } else if (SINGLE_TARGET_PREFIX_RE.test(effect.trim())) {
      if (move.target !== 'single') {
        mismatches.push({
          id: move.id,
          nameIt: move.nameIt,
          actualTarget: move.target,
          expectedTarget: 'single',
          effectPrefix: effect.slice(0, 80),
        });
      }
    }
  }
  return mismatches;
}

describe('Move dataset target integrity guard (public/data/moves.json)', () => {
  it('contains all 852 moves with valid MoveTarget values', () => {
    expect(allMoves).toHaveLength(852);
    for (const move of allMoves) {
      expect(
        VALID_MOVE_TARGETS.has(move.target),
        `Move "${move.id}" has invalid target "${String(move.target)}"`,
      ).toBe(true);
    }
  });

  it('aligns every explicit Italian single-target, multi-foe, and ally-group effectIt prefix with its MoveTarget', () => {
    const mismatches = findMoveTargetMismatches(allMoves);
    expect(mismatches).toEqual([]);
  });

  it('pins all 19 repaired single-target attacks to target "single"', () => {
    const byId = new Map(allMoves.map((move) => [move.id, move]));

    for (const id of REPAIRED_SINGLE_TARGET_IDS) {
      const move = byId.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      expect(move?.target, `${id} must target single`).toBe('single');
    }
  });

  it('preserves expected allFoes and allies counts and key regression moves', () => {
    const byId = new Map(allMoves.map((move) => [move.id, move]));

    const allFoesCount = allMoves.filter((m) => m.target === 'allFoes').length;
    const alliesCount = allMoves.filter((m) => m.target === 'allies').length;
    expect(allFoesCount).toBe(54);
    expect(alliesCount).toBe(14);

    for (const id of [
      'bora',
      'teracluster',
      'bruciatutto',
      'frana',
      'ondacalda',
      'granvoce',
      'magibrillio',
    ]) {
      expect(byId.get(id)?.target, `${id} must target allFoes`).toBe('allFoes');
    }

    for (const id of [
      'aromaterapia',
      'anticipo',
      'bodyguard',
      'grido-del-drago',
      'coaching',
    ]) {
      expect(byId.get(id)?.target, `${id} must target allies`).toBe('allies');
    }
  });

  it('detects regressions if single-target, multi-foe, or ally-group moves are misclassified', () => {
    const sampleMoves: Pick<
      MoveData,
      'id' | 'nameIt' | 'target' | 'effectIt'
    >[] = [
      {
        id: 'frana',
        nameIt: 'Frana',
        target: 'single',
        effectIt: 'Bersaglia Tutti gli Avversari a Portata. Bassa Precisione 1.',
      },
      {
        id: 'bora',
        nameIt: 'Bora',
        target: 'battlefield',
        effectIt: 'Bersaglia Tutti gli Avversari a Portata. Bassa Precisione 2.',
      },
      {
        id: 'bruciatutto',
        nameIt: 'Bruciatutto',
        target: 'single',
        effectIt: 'Bersaglio Tutti gli Avversari a Portata.',
      },
      {
        id: 'aromaterapia',
        nameIt: 'Aromaterapia',
        target: 'self',
        effectIt: "Bersaglia l'Utilizzatore e gli Alleati entro Portata.",
      },
      {
        id: 'grido-del-drago',
        nameIt: 'Grido del Drago',
        target: 'ally',
        effectIt: 'Bersaglia gli Alleati a Portata.',
      },
      {
        id: 'tuono',
        nameIt: 'Tuono',
        target: 'battlefield',
        effectIt:
          'Bersaglio Singolo. Bassa Precisione 2. Il Meteo Pioggia rende questa Mossa Inevitabile.',
      },
      {
        id: 'baraonda',
        nameIt: 'Baraonda',
        target: 'battlefield',
        effectIt:
          'Bersaglia Avversario Casuale. Tipo Suono. Questo Effetto Bersaglia il Campo di Lotta.',
      },
      {
        id: 'coro',
        nameIt: 'Coro',
        target: 'ally',
        effectIt:
          "Bersaglio Singolo. Tipo Suono. *Se l'Utilizzatore e un Alleato usano Coro.",
      },
    ];

    const mismatches = findMoveTargetMismatches(sampleMoves);
    expect(mismatches).toHaveLength(8);
    expect(
      mismatches.map((m) => [m.id, m.actualTarget, m.expectedTarget]),
    ).toEqual([
      ['frana', 'single', 'allFoes'],
      ['bora', 'battlefield', 'allFoes'],
      ['bruciatutto', 'single', 'allFoes'],
      ['aromaterapia', 'self', 'allies'],
      ['grido-del-drago', 'ally', 'allies'],
      ['tuono', 'battlefield', 'single'],
      ['baraonda', 'battlefield', 'single'],
      ['coro', 'ally', 'single'],
    ]);
  });
});
