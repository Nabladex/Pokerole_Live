import { describe, expect, it } from 'vitest';
import movesData from '../../public/data/moves.json';
import type { MoveData, MoveStatChange, StatModifiers } from '../types';

const moves = movesData as MoveData[];
const movesById = new Map<string, MoveData>(moves.map((m) => [m.id, m]));

const VALID_STATS = new Set<keyof StatModifiers>([
  'strength',
  'dexterity',
  'special',
  'defense',
  'spDefense',
  'accuracy',
]);

const STAT_VERB_RE =
  /\b(aumenta|aumentano|aumentare|incrementa|incrementare|riduce|riducono|ridurre|diminuisce|diminuiscono|diminuire|abbassa|abbassare|cala|calare)\b/i;

const STAT_NAME_RE =
  /(?:dif(?:esa)?\.?\s*sp(?:eciale)?\.?|\bdifesa\b|\bforza\b|\bdestrezza\b|\bspeciale\b|\bprecisione\b)/i;

const ACCURACY_PENALTY_RE =
  /\brimuov(?:e|ono|ere)\s+\d+\s+success[oi]\s+da\s+tutti\s+i\s+tiri\s+di\s+precisione\b/i;

function isStatModifyingChanceDescription(descriptionIt: string): boolean {
  if (ACCURACY_PENALTY_RE.test(descriptionIt)) {
    return true;
  }
  return STAT_VERB_RE.test(descriptionIt) && STAT_NAME_RE.test(descriptionIt);
}

function assertValidStatChange(sc: MoveStatChange, label: string): void {
  expect(['self', 'foe'], `${label}: invalid target`).toContain(sc.target);
  expect(VALID_STATS.has(sc.stat), `${label}: invalid stat ${sc.stat}`).toBe(true);
  expect(Number.isInteger(sc.delta), `${label}: delta must be an integer`).toBe(true);
  expect(sc.delta, `${label}: delta must be non-zero`).not.toBe(0);
  expect(Math.abs(sc.delta), `${label}: |delta| must be within 1..3`).toBeLessThanOrEqual(3);
}

describe('public/data/moves.json chanceEffects statChange/statChanges integrity', () => {
  it('populates statChange or statChanges on every stat-modifying chanceEffects entry', () => {
    const missing: string[] = [];

    for (const move of moves) {
      for (const [idx, ce] of (move.chanceEffects ?? []).entries()) {
        if (ce.status) continue;
        if (isStatModifyingChanceDescription(ce.descriptionIt)) {
          if (!ce.statChange && !(ce.statChanges && ce.statChanges.length > 0)) {
            missing.push(`${move.id}[${idx}]: ${ce.descriptionIt}`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it('keeps statChange and statChanges mutually exclusive and structurally valid', () => {
    let singleStatCount = 0;
    let accuracyPenaltyCount = 0;
    const multiStatEntries: Array<{ moveId: string; index: number; count: number }> = [];

    for (const move of moves) {
      for (const [idx, ce] of (move.chanceEffects ?? []).entries()) {
        const label = `${move.id}[${idx}]`;

        if (ce.statChange && ce.statChanges) {
          throw new Error(`${label} must not define both statChange and statChanges`);
        }

        if (ce.statChange) {
          singleStatCount += 1;
          assertValidStatChange(ce.statChange, label);
          if (ce.statChange.stat === 'accuracy' && ce.statChange.delta < 0) {
            accuracyPenaltyCount += 1;
          }
        }

        if (ce.statChanges) {
          expect(
            ce.statChanges.length,
            `${label}: statChanges must contain more than 1 stat change`,
          ).toBeGreaterThan(1);
          for (const sc of ce.statChanges) {
            assertValidStatChange(sc, label);
          }
          multiStatEntries.push({
            moveId: move.id,
            index: idx,
            count: ce.statChanges.length,
          });
        }
      }
    }

    expect(singleStatCount).toBe(35);
    expect(accuracyPenaltyCount).toBe(5);
    expect(multiStatEntries).toEqual([
      { moveId: 'barrierassalto', index: 0, count: 2 },
      { moveId: 'forzantica', index: 0, count: 5 },
      { moveId: 'funestovento', index: 0, count: 5 },
      { moveId: 'tempesta-zefirea', index: 0, count: 5 },
      { moveId: 'tempesta-zefirea', index: 1, count: 2 },
      { moveId: 'ventargenteo', index: 0, count: 5 },
    ]);
  });

  it('matches expected structured payloads on key single-stat and multi-stat chance moves', () => {
    const singleCases: Array<{
      id: string;
      expected: MoveStatChange;
    }> = [
      { id: 'psichico', expected: { target: 'foe', stat: 'spDefense', delta: -1 } },
      { id: 'palla-ombra', expected: { target: 'foe', stat: 'spDefense', delta: -1 } },
      { id: 'energipalla', expected: { target: 'foe', stat: 'spDefense', delta: -1 } },
      { id: 'forza-lunare', expected: { target: 'foe', stat: 'special', delta: -1 } },
      { id: 'meteorpugno', expected: { target: 'self', stat: 'strength', delta: 1 } },
      { id: 'diamantempesta', expected: { target: 'self', stat: 'defense', delta: 2 } },
      { id: 'fangosberla', expected: { target: 'foe', stat: 'accuracy', delta: -1 } },
    ];

    for (const { id, expected } of singleCases) {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      const ce = move?.chanceEffects?.[0];
      expect(ce?.statChange, `${id} should populate statChange`).toEqual(expected);
      expect(ce?.statChanges, `${id} should omit statChanges`).toBeUndefined();
    }

    const fiveStatSelfBoost: MoveStatChange[] = [
      { target: 'self', stat: 'spDefense', delta: 1 },
      { target: 'self', stat: 'defense', delta: 1 },
      { target: 'self', stat: 'strength', delta: 1 },
      { target: 'self', stat: 'dexterity', delta: 1 },
      { target: 'self', stat: 'special', delta: 1 },
    ];

    for (const id of ['forzantica', 'funestovento', 'ventargenteo']) {
      const move = movesById.get(id);
      expect(move?.chanceEffects).toHaveLength(1);
      expect(move?.chanceEffects?.[0]?.statChange).toBeUndefined();
      expect(move?.chanceEffects?.[0]?.statChanges).toEqual(fiveStatSelfBoost);
    }

    const barrierassalto = movesById.get('barrierassalto');
    expect(barrierassalto?.chanceEffects).toHaveLength(1);
    expect(barrierassalto?.chanceEffects?.[0]?.statChange).toBeUndefined();
    expect(barrierassalto?.chanceEffects?.[0]?.statChanges).toEqual([
      { target: 'self', stat: 'spDefense', delta: 1 },
      { target: 'self', stat: 'defense', delta: 1 },
    ]);

    const tempestaZefirea = movesById.get('tempesta-zefirea');
    expect(tempestaZefirea?.chanceEffects).toHaveLength(2);
    expect(tempestaZefirea?.chanceEffects?.[0]?.statChange).toBeUndefined();
    expect(tempestaZefirea?.chanceEffects?.[0]?.statChanges).toEqual(fiveStatSelfBoost);
    expect(tempestaZefirea?.chanceEffects?.[1]?.statChange).toBeUndefined();
    expect(tempestaZefirea?.chanceEffects?.[1]?.statChanges).toEqual([
      { target: 'foe', stat: 'spDefense', delta: -2 },
      { target: 'foe', stat: 'defense', delta: -2 },
    ]);
  });
});
