import { describe, expect, it } from 'vitest';
import type { MoveData } from '../types/data';

const fsSpecifier: string = 'node:fs';
const childProcessSpecifier: string = 'node:child_process';
const urlSpecifier: string = 'node:url';

const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const childProcessModule = (await import(/* @vite-ignore */ childProcessSpecifier)) as {
  execFileSync: (
    file: string,
    args: readonly string[],
    options: { encoding: 'utf8' },
  ) => string;
};
const urlModule = (await import(/* @vite-ignore */ urlSpecifier)) as {
  fileURLToPath: (url: URL) => string;
};

const rawMovesJson = fsModule.readFileSync(
  new URL('../../public/data/moves.json', import.meta.url),
  'utf8',
);
const allMoves = JSON.parse(rawMovesJson) as MoveData[];
const movesById = new Map<string, MoveData>(allMoves.map((m) => [m.id, m]));

const FALSE_LOW_ACCURACY_IDS = [
  'arrotola',
  'cinesi',
  'fangata',
  'flash',
  'invocaluna',
  'sand-attack',
  'smokescreen',
  'thunder-wave',
  'unghiaguzze',
  'urtoscuro',
] as const;

const BASSA_PRECISIONE_RE = /bassa\s+precisione\s+(\d+)/i;
const STANDALONE_NEVER_MISS_RE =
  /^(?:inevitabile|non sbaglia mai|infallibile)[.!;]?$/i;

function splitSentences(effectIt: string): string[] {
  return effectIt
    .trim()
    .split(/(?<=[.!;])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

describe('moves.json accuracy flag integrity', () => {
  it('only sets lowAccuracy when effectIt explicitly contains "Bassa Precisione <N>" with the same value', () => {
    const mismatches: Array<{
      id: string;
      lowAccuracy: number | undefined;
      parsedFromText: number | null;
      effectIt: string;
    }> = [];

    for (const move of allMoves) {
      const match = BASSA_PRECISIONE_RE.exec(move.effectIt ?? '');
      const parsedFromText = match ? Number(match[1]) : null;
      const actualLowAccuracy = move.lowAccuracy ?? 0;

      if (actualLowAccuracy > 0) {
        if (parsedFromText !== actualLowAccuracy) {
          mismatches.push({
            id: move.id,
            lowAccuracy: move.lowAccuracy,
            parsedFromText,
            effectIt: move.effectIt,
          });
        }
      } else if (parsedFromText !== null) {
        mismatches.push({
          id: move.id,
          lowAccuracy: move.lowAccuracy,
          parsedFromText,
          effectIt: move.effectIt,
        });
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('never combines lowAccuracy > 0 with neverMiss: true', () => {
    const conflicting = allMoves
      .filter((move) => (move.lowAccuracy ?? 0) > 0 && move.neverMiss === true)
      .map((move) => move.id);

    expect(conflicting).toEqual([]);
  });

  it('only sets neverMiss: true on moves with a standalone unconditional infallibility clause', () => {
    const invalidNeverMiss = allMoves
      .filter((move) => move.neverMiss === true)
      .filter((move) => {
        const sentences = splitSentences(move.effectIt ?? '');
        return !sentences.some((sentence) =>
          STANDALONE_NEVER_MISS_RE.test(sentence),
        );
      })
      .map((move) => move.id);

    expect(invalidNeverMiss).toEqual([]);
  });

  it('omits lowAccuracy from all 10 previously misclassified accuracy-modifying moves', () => {
    for (const moveId of FALSE_LOW_ACCURACY_IDS) {
      const move = movesById.get(moveId);
      expect(move, `Expected move ${moveId} to exist`).toBeDefined();
      expect(move?.lowAccuracy).toBeUndefined();
    }
  });

  it('retains lowAccuracy: 2 on bora without unconditional neverMiss', () => {
    const bora = movesById.get('bora');
    expect(bora).toBeDefined();
    expect(bora?.lowAccuracy).toBe(2);
    expect(bora?.neverMiss).toBeUndefined();
  });
});

interface ExtractorTestInput {
  nameIt: string;
  moveType: string;
  category: string;
  effectIt: string;
  iconLines: Array<[number, string]>;
}

interface ExtractorTestResult {
  lowAccuracy?: number;
  neverMiss?: boolean;
  target?: string;
}

function runParseMoveMechanics(
  cases: readonly ExtractorTestInput[],
): ExtractorTestResult[] {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'cases = json.loads(sys.argv[2])',
    'results = [',
    '    ext.parse_move_mechanics(',
    '        c["nameIt"], c["moveType"], c["category"], c["effectIt"],',
    '        [(float(y), txt) for y, txt in c["iconLines"]],',
    '    )',
    '    for c in cases',
    ']',
    'print(json.dumps(results))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(cases)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as ExtractorTestResult[];
}

describe('scripts/extract_pokerole_ita.py parse_move_mechanics regression tests', () => {
  it('ignores Precisione icon_lines fallback and skips weather-conditional Inevitabile clauses', () => {
    const bora = movesById.get('bora');
    const aerialAce = movesById.get('aerial-ace');
    const unghiaguzze = movesById.get('unghiaguzze');
    expect(bora).toBeDefined();
    expect(aerialAce).toBeDefined();
    expect(unghiaguzze).toBeDefined();

    const results = runParseMoveMechanics([
      {
        nameIt: 'Unghiaguzze',
        moveType: 'Dark',
        category: 'Support',
        effectIt: unghiaguzze!.effectIt,
        iconLines: [
          [100, 'Precisione'],
          [115, '1'],
        ],
      },
      {
        nameIt: 'Bora',
        moveType: 'Ice',
        category: 'Special',
        effectIt: bora!.effectIt,
        iconLines: [
          [100, 'Precisione'],
          [115, '2'],
        ],
      },
      {
        nameIt: 'Mossa Meteo Condizionale',
        moveType: 'Water',
        category: 'Special',
        effectIt:
          'Bersaglio Singolo. *Il Meteo Pioggia aggiunge l\'effetto "Inevitabile".',
        iconLines: [],
      },
      {
        nameIt: 'Aeroassalto',
        moveType: 'Flying',
        category: 'Physical',
        effectIt: aerialAce!.effectIt,
        iconLines: [],
      },
    ]);

    const [unghiaguzzeRes, boraRes, conditionalWeatherRes, aerialAceRes] =
      results;

    // Right-side "Precisione" + "1" icon must NOT emit false lowAccuracy
    expect(unghiaguzzeRes.lowAccuracy).toBeUndefined();
    expect(unghiaguzzeRes.neverMiss).toBeUndefined();

    // Bora keeps lowAccuracy: 2 from explicit text and omits neverMiss
    expect(boraRes.lowAccuracy).toBe(2);
    expect(boraRes.neverMiss).toBeUndefined();

    // Weather-conditional "Inevitabile" clause must NOT emit neverMiss even without lowAccuracy
    expect(conditionalWeatherRes.lowAccuracy).toBeUndefined();
    expect(conditionalWeatherRes.neverMiss).toBeUndefined();

    // Standalone unconditional "Inevitabile." sentence still emits neverMiss: true
    expect(aerialAceRes.lowAccuracy).toBeUndefined();
    expect(aerialAceRes.neverMiss).toBe(true);
  });
});
