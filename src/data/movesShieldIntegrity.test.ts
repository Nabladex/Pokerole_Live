import { describe, expect, it } from 'vitest';
import movesData from '../../public/data/moves.json';
import type { MoveData } from '../types';

const moves = movesData as MoveData[];
const movesById = new Map<string, MoveData>(moves.map((m) => [m.id, m]));

const STANDALONE_SHIELD_TAG_RE = /^(?:tipo|mossa)\s+scudo[.!;]?$/i;
const FLAT_DAMAGE_REDUCTION_RE =
  /riduce\s+(?:i\s+danni\s+di\s+(\d+)|(?:di\s+)?(\d+)\s+dann[oi])/i;
const SHIELD_BYPASS_OR_STEAL_RE =
  /(?:ignora[^.]*(?:tipo|mossa)\s+scudo|azzera[^.]*(?:tipo|mossa)\s+scudo)/i;

function splitSentences(effectIt: string): string[] {
  return effectIt
    .split(/(?<=[.!;])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasStandaloneShieldTag(effectIt: string): boolean {
  return splitSentences(effectIt).some((sent) => STANDALONE_SHIELD_TAG_RE.test(sent));
}

function extractFlatDamageReduction(effectIt: string): number | undefined {
  const match = FLAT_DAMAGE_REDUCTION_RE.exec(effectIt);
  if (!match) return undefined;
  const raw = match[1] ?? match[2];
  return raw ? Number.parseInt(raw, 10) : undefined;
}

const EXPECTED_SHIELD_IDS_WITH_REDUCTION_3 = [
  'agodifesa',
  'anticipo',
  'bodyguard',
  'egida-ignea',
  'fortino',
  'individua',
  'protect',
  'ribaltappeto',
  'sbarramento',
  'scudo-reale',
  'telatrappola',
];

const EXPECTED_SHIELD_IDS_WITHOUT_REDUCTION = ['resistenza', 'truccodifesa'];

const EXPECTED_NON_SHIELD_IDS = [
  'astrocarica',
  'colpo-maestoso',
  'desiderio-fatale',
  'divinazione',
  'fintoattacco',
  'forodimensionale',
  'ipertrapano',
  'oscurotuffo',
  'palla-gelo',
  'raggio-dombra',
  'rotolamento',
  'scippo',
  'sonicboom',
  'spettrotuffo',
  'taglio-poderoso',
  'urtodimensionale',
];

describe('public/data/moves.json shield metadata integrity', () => {
  it('flags only Support moves with a standalone Tipo Scudo / Mossa Scudo tag and never shield-bypassing or stealing moves', () => {
    const shieldMoves = moves.filter((m) => m.isShield === true);

    expect(shieldMoves.map((m) => m.id).toSorted()).toEqual(
      [
        ...EXPECTED_SHIELD_IDS_WITH_REDUCTION_3,
        ...EXPECTED_SHIELD_IDS_WITHOUT_REDUCTION,
      ].toSorted(),
    );

    for (const move of shieldMoves) {
      expect(move.category, `${move.id} must be a Support move`).toBe('Support');
      expect(
        hasStandaloneShieldTag(move.effectIt),
        `${move.id} must contain a standalone Tipo Scudo / Mossa Scudo tag`,
      ).toBe(true);
      expect(
        SHIELD_BYPASS_OR_STEAL_RE.test(move.effectIt),
        `${move.id} must not be a shield-ignoring or shield-stealing move`,
      ).toBe(false);
    }

    for (const move of moves) {
      if (move.category === 'Support' && hasStandaloneShieldTag(move.effectIt)) {
        expect(move.isShield, `${move.id} has standalone Shield tag and should set isShield: true`).toBe(
          true,
        );
      }
    }
  });

  it('does not flag shield-ignoring, shield-stealing, flavor-only, or Ricciolscudo-referencing moves as Shield moves', () => {
    for (const id of EXPECTED_NON_SHIELD_IDS) {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist in moves.json`).toBeDefined();
      expect(move?.isShield, `${id} must not have isShield`).toBeUndefined();
      expect(move?.shieldReduction, `${id} must not have shieldReduction`).toBeUndefined();
    }
  });

  it('sets shieldReduction only on Shield moves with explicit flat damage reduction text', () => {
    for (const move of moves) {
      if (move.shieldReduction !== undefined) {
        expect(
          move.isShield,
          `${move.id} sets shieldReduction without isShield: true`,
        ).toBe(true);
      }

      if (move.isShield) {
        const expectedReduction = extractFlatDamageReduction(move.effectIt);
        expect(
          move.shieldReduction,
          `${move.id} shieldReduction must match explicit damage reduction text`,
        ).toBe(expectedReduction);
      }
    }

    for (const id of EXPECTED_SHIELD_IDS_WITH_REDUCTION_3) {
      const move = movesById.get(id);
      expect(move?.isShield, `${id} must be a Shield move`).toBe(true);
      expect(move?.shieldReduction, `${id} must have shieldReduction: 3`).toBe(3);
    }

    for (const id of EXPECTED_SHIELD_IDS_WITHOUT_REDUCTION) {
      const move = movesById.get(id);
      expect(move?.isShield, `${id} must be a Shield move`).toBe(true);
      expect(
        move?.shieldReduction,
        `${id} must not set shieldReduction`,
      ).toBeUndefined();
    }
  });

  it('never attaches bogus special: -1 statChanges from damage-reduction clauses on Shield moves', () => {
    const REPAIRED_SHIELD_IDS = [
      'anticipo',
      'bodyguard',
      'individua',
      'protect',
      'ribaltappeto',
    ] as const;

    for (const id of REPAIRED_SHIELD_IDS) {
      const move = movesById.get(id);
      expect(move, `Expected Shield move ${id} to exist`).toBeDefined();
      expect(move?.isShield, `${id} must keep isShield: true`).toBe(true);
      expect(move?.shieldReduction, `${id} must keep shieldReduction: 3`).toBe(3);
      expect(move?.reaction, `${id} must keep reaction priority`).toBeGreaterThan(0);
      expect(
        move?.statChanges,
        `${id} must not carry bogus statChanges from damage-reduction text`,
      ).toBeUndefined();
    }

    const shieldMovesWithBogusSpecialDebuff = moves
      .filter((move) => move.isShield === true)
      .filter((move) =>
        (move.statChanges ?? []).some(
          (sc) => sc.stat === 'special' && sc.delta < 0,
        ),
      )
      .map((move) => move.id);

    expect(shieldMovesWithBogusSpecialDebuff).toEqual([]);

    // Conditional melee-retaliation Shield moves remain intact without unconditional statChanges
    for (const id of ['scudo-reale', 'sbarramento', 'telatrappola'] as const) {
      const move = movesById.get(id);
      expect(move?.isShield, `${id} must remain a Shield move`).toBe(true);
      expect(move?.shieldReduction, `${id} must keep shieldReduction: 3`).toBe(3);
      expect(move?.statChanges, `${id} conditional retaliation must not be unconditional statChanges`).toBeUndefined();
    }
  });
});
