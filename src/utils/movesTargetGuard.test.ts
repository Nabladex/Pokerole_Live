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

export interface MoveTargetMismatch {
  id: string;
  nameIt: string;
  actualTarget: MoveTarget;
  expectedTarget: 'allFoes' | 'allies';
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

  it('aligns every explicit Italian multi-foe and ally-group effectIt prefix with allFoes or allies', () => {
    const mismatches = findMoveTargetMismatches(allMoves);
    expect(mismatches).toEqual([]);
  });

  it('preserves expected allFoes and allies counts and key regression moves', () => {
    const byId = new Map(allMoves.map((move) => [move.id, move]));

    const allFoesCount = allMoves.filter((m) => m.target === 'allFoes').length;
    const alliesCount = allMoves.filter((m) => m.target === 'allies').length;
    expect(allFoesCount).toBe(53);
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

  it('detects regressions if multi-foe or ally-group moves are reverted to single, self, ally, or battlefield', () => {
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
    ];

    const mismatches = findMoveTargetMismatches(sampleMoves);
    expect(mismatches).toHaveLength(5);
    expect(
      mismatches.map((m) => [m.id, m.actualTarget, m.expectedTarget]),
    ).toEqual([
      ['frana', 'single', 'allFoes'],
      ['bora', 'battlefield', 'allFoes'],
      ['bruciatutto', 'single', 'allFoes'],
      ['aromaterapia', 'self', 'allies'],
      ['grido-del-drago', 'ally', 'allies'],
    ]);
  });
});
