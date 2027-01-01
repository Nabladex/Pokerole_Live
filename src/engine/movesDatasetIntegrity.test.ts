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
  isShield?: boolean;
  shieldReduction?: number;
  reaction?: number;
  isSound?: boolean;
  isRanged?: boolean;
  healHp?: number;
  costsWillPoint?: boolean;
  guaranteedStatus?: string;
  statChanges?: Array<{ target: string; stat: string; delta: number }>;
  chanceEffects?: Array<{
    dice: number;
    descriptionIt: string;
    status?: string;
  }>;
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

function runParseStatChangePhrase(
  phrases: readonly string[],
): Array<Array<{ target: string; stat: string; delta: number }>> {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'phrases = json.loads(sys.argv[2])',
    'results = [ext.parse_stat_change_phrase(p) for p in phrases]',
    'print(json.dumps(results))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(phrases)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as Array<
    Array<{ target: string; stat: string; delta: number }>
  >;
}

function runExtractEffectText(
  cases: ReadonlyArray<{ nameIt: string; joined: string }>,
): Array<{ ok: boolean; value?: string; error?: string }> {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import io, json, sys, contextlib',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'cases = json.loads(sys.argv[2])',
    'out = []',
    'for c in cases:',
    '    err_buf = io.StringIO()',
    '    try:',
    '        with contextlib.redirect_stderr(err_buf):',
    '            val = ext.extract_effect_text(c["nameIt"], c["joined"])',
    '        out.append({"ok": True, "value": val})',
    '    except ValueError as exc:',
    '        out.append({"ok": False, "error": str(exc)})',
    'print(json.dumps(out))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(cases)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as Array<{
    ok: boolean;
    value?: string;
    error?: string;
  }>;
}

function runRebalanceEffectAndFlavor(
  cases: ReadonlyArray<{ effectIt: string; flavorIt: string }>,
): Array<{ effectIt: string; flavorIt: string }> {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'cases = json.loads(sys.argv[2])',
    'out = []',
    'for c in cases:',
    '    eff, flv = ext.rebalance_effect_and_flavor(c["effectIt"], c["flavorIt"])',
    '    out.append({"effectIt": eff, "flavorIt": flv})',
    'print(json.dumps(out))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(cases)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as Array<{ effectIt: string; flavorIt: string }>;
}

function runParseAccuracyField(
  inputs: readonly string[],
): Array<{
  attrs: string[];
  skills: string[];
  mode: string | null;
}> {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'inputs = json.loads(sys.argv[2])',
    'out = []',
    'for raw in inputs:',
    '    attrs, skills, mode = ext.parse_accuracy_field(raw)',
    '    out.append({"attrs": attrs, "skills": skills, "mode": mode})',
    'print(json.dumps(out))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(inputs)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as Array<{
    attrs: string[];
    skills: string[];
    mode: string | null;
  }>;
}

function runParseDamageAttributes(
  cases: ReadonlyArray<{ dmgRaw: string; category: string }>,
): Array<string[] | null> {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'cases = json.loads(sys.argv[2])',
    'out = [ext.parse_damage_attributes(c["dmgRaw"], c["category"]) for c in cases]',
    'print(json.dumps(out))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(cases)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as Array<string[] | null>;
}

function runParseMoveCategory(inputs: readonly string[]): string[] {
  const scriptDir = urlModule.fileURLToPath(
    new URL('../../scripts', import.meta.url),
  );
  const pythonScript = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import extract_pokerole_ita as ext',
    'inputs = json.loads(sys.argv[2])',
    'out = [ext.parse_move_category(raw) for raw in inputs]',
    'print(json.dumps(out))',
  ].join('\n');

  const stdout = childProcessModule.execFileSync(
    'python3',
    ['-c', pythonScript, scriptDir, JSON.stringify(inputs)],
    { encoding: 'utf8' },
  );
  return JSON.parse(stdout) as string[];
}

describe('moves.json repaired Corebook v3.0 ITA entries and stub guard', () => {
  it('restores cantoantico, granfisico, and lucelunare with full Italian rules, flavor, and mechanics', () => {
    const cantoantico = movesById.get('cantoantico');
    expect(cantoantico).toBeDefined();
    expect(cantoantico?.target).toBe('allFoes');
    expect(cantoantico?.isSound).toBe(true);
    expect(cantoantico?.isRanged).toBe(true);
    expect(cantoantico?.effectIt).not.toBe('Bersaglio Singolo.');
    expect(cantoantico?.flavorIt).toBeTruthy();
    expect(cantoantico?.chanceEffects).toEqual([
      {
        dice: 1,
        descriptionIt: '1 Dado Opp.: Addormentare il bersaglio',
        status: 'sleep',
      },
    ]);

    const granfisico = movesById.get('granfisico');
    expect(granfisico).toBeDefined();
    expect(granfisico?.target).toBe('self');
    expect(granfisico?.effectIt).not.toBe('Bersaglio Singolo.');
    expect(granfisico?.flavorIt).toBeTruthy();
    expect(granfisico?.statChanges).toEqual(
      expect.arrayContaining([
        { target: 'self', stat: 'strength', delta: 1 },
        { target: 'self', stat: 'defense', delta: 1 },
      ]),
    );
    expect(granfisico?.statChanges).toHaveLength(2);

    const lucelunare = movesById.get('lucelunare');
    expect(lucelunare).toBeDefined();
    expect(lucelunare?.target).toBe('self');
    expect(lucelunare?.healHp).toBe(3);
    expect(lucelunare?.costsWillPoint).toBe(true);
    expect(lucelunare?.effectIt).not.toBe('Bersaglio Singolo.');
    expect(lucelunare?.flavorIt).toBeTruthy();
  });

  it('flags any move that collapses to a "Bersaglio Singolo." stub without flavorIt or with Support category', () => {
    const collapsedStubs = allMoves
      .filter((move) => move.effectIt.trim() === 'Bersaglio Singolo.')
      .filter(
        (move) =>
          !move.flavorIt ||
          move.flavorIt.trim().length === 0 ||
          move.category === 'Support',
      )
      .map((move) => move.id);

    expect(collapsedStubs).toEqual([]);
  });

  it('preserves repaired guaranteedStatus, fielepunte chanceEffects, and accuracy statChanges in public/data/moves.json', () => {
    const expectedGuaranteedStatus: ReadonlyArray<readonly [string, string]> = [
      ['fuocofatuo', 'burn1'],
      ['marchiatura', 'burn3'],
      ['fiammabam', 'burn1'],
      ['stordiraggio', 'confusion'],
      ['attrazione', 'infatuation'],
    ];

    for (const [id, status] of expectedGuaranteedStatus) {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      expect(
        move?.guaranteedStatus,
        `${id} must have guaranteedStatus "${status}"`,
      ).toBe(status);
    }

    const fielepunte = movesById.get('fielepunte');
    expect(fielepunte).toBeDefined();
    expect(fielepunte?.chanceEffects).toEqual([
      {
        dice: 1,
        descriptionIt:
          '1 Dado Opp.: Se ha successo, sono invece gravemente avvelenati',
        status: 'badlyPoisoned',
      },
    ]);

    for (const id of [
      'sand-attack',
      'smokescreen',
      'flash',
      'cinesi',
      'fangata',
    ] as const) {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      expect(move?.statChanges, `${id} must apply -1 foe accuracy`).toEqual([
        { target: 'foe', stat: 'accuracy', delta: -1 },
      ]);
    }
  });
});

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

  it('produces zero statChanges for all 5 Shield damage-reduction moves while preserving Shield metadata', () => {
    const shieldIds = [
      'anticipo',
      'bodyguard',
      'individua',
      'protect',
      'ribaltappeto',
    ] as const;

    const inputs: ExtractorTestInput[] = shieldIds.map((id) => {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      return {
        nameIt: move!.nameIt,
        moveType: move!.type,
        category: move!.category,
        effectIt: move!.effectIt,
        iconLines: [],
      };
    });

    const results = runParseMoveMechanics(inputs);

    for (let i = 0; i < shieldIds.length; i++) {
      const id = shieldIds[i];
      const res = results[i];
      expect(res.isShield, `${id} should parse isShield: true`).toBe(true);
      expect(res.shieldReduction, `${id} should parse shieldReduction: 3`).toBe(
        3,
      );
      expect(
        res.statChanges,
        `${id} must not emit statChanges from damage-reduction text`,
      ).toBeUndefined();
    }
  });

  it('ignores flat damage-reduction and move-category phrases in parse_stat_change_phrase while keeping real Special debuffs', () => {
    const results = runParseStatChangePhrase([
      "Riduce 3 Danni che l'Utilizzatore riceverebbe da una Mossa Fisica o Speciale.",
      "Riduce i Danni di 3 da una Mossa Speciale dell'Avversario.",
      "Riduce di 2 lo Speciale dell'Utilizzatore.",
    ]);

    expect(results[0]).toEqual([]);
    expect(results[1]).toEqual([]);
    expect(results[2]).toEqual([
      { target: 'self', stat: 'special', delta: -2 },
    ]);
  });

  it('reproduces structured mechanics from restored effectIt of cantoantico, granfisico, and lucelunare', () => {
    const cantoantico = movesById.get('cantoantico')!;
    const granfisico = movesById.get('granfisico')!;
    const lucelunare = movesById.get('lucelunare')!;

    const [cantoRes, granRes, luceRes] = runParseMoveMechanics([
      {
        nameIt: cantoantico.nameIt,
        moveType: cantoantico.type,
        category: cantoantico.category,
        effectIt: cantoantico.effectIt,
        iconLines: [],
      },
      {
        nameIt: granfisico.nameIt,
        moveType: granfisico.type,
        category: granfisico.category,
        effectIt: granfisico.effectIt,
        iconLines: [],
      },
      {
        nameIt: lucelunare.nameIt,
        moveType: lucelunare.type,
        category: lucelunare.category,
        effectIt: lucelunare.effectIt,
        iconLines: [],
      },
    ]);

    expect(cantoRes.target).toBe('allFoes');
    expect(cantoRes.isSound).toBe(true);
    expect(cantoRes.isRanged).toBe(true);
    expect(cantoRes.chanceEffects).toEqual([
      {
        dice: 1,
        descriptionIt: '1 Dado Opp.: Addormentare il bersaglio',
        status: 'sleep',
      },
    ]);

    expect(granRes.target).toBe('self');
    expect(granRes.statChanges).toEqual(
      expect.arrayContaining([
        { target: 'self', stat: 'strength', delta: 1 },
        { target: 'self', stat: 'defense', delta: 1 },
      ]),
    );
    expect(granRes.statChanges).toHaveLength(2);

    expect(luceRes.target).toBe('self');
    expect(luceRes.healHp).toBe(3);
    expect(luceRes.costsWillPoint).toBe(true);
  });

  it('fails loudly in extract_effect_text instead of silently substituting "Bersaglio Singolo."', () => {
    const [okStandard, okTypo, okPlural, missingHeader] = runExtractEffectText([
      {
        nameIt: 'Granfisico',
        joined:
          "Tipo: Lotta Categoria: Supporto Effetto Aggiuntivo: Su Sé Stesso. Aumenta di 1 la Forza e la Difesa dell'Utilizzatore.",
      },
      {
        nameIt: 'Granfisico',
        joined:
          "Tipo: Lotta Categoria: Supporto Effeto Aggiuntivo: Su Sé Stesso.",
      },
      {
        nameIt: 'Lucelunare',
        joined:
          "Tipo: Folletto Categoria: Supporto Effetti Aggiuntivi: Su Sé Stesso. Cura Semplice.",
      },
      {
        nameIt: 'Cantoantico',
        joined: 'Tipo: Normale Categoria: Speciale Riserva di Danno: Speciale + 2',
      },
    ]);

    expect(okStandard).toEqual({
      ok: true,
      value:
        "Su Sé Stesso. Aumenta di 1 la Forza e la Difesa dell'Utilizzatore.",
    });
    expect(okTypo).toEqual({ ok: true, value: 'Su Sé Stesso.' });
    expect(okPlural).toEqual({
      ok: true,
      value: 'Su Sé Stesso. Cura Semplice.',
    });
    expect(missingHeader.ok).toBe(false);
    expect(missingHeader.error).toContain('Cantoantico');
  });

  it('extracts guaranteedStatus, fielepunte badlyPoisoned chanceEffects, and accuracy statChanges for all 11 repaired moves', () => {
    const guaranteedStatusCases: ReadonlyArray<readonly [string, string]> = [
      ['fuocofatuo', 'burn1'],
      ['marchiatura', 'burn3'],
      ['fiammabam', 'burn1'],
      ['stordiraggio', 'confusion'],
      ['attrazione', 'infatuation'],
    ];
    const accuracyDebuffIds = [
      'sand-attack',
      'smokescreen',
      'flash',
      'cinesi',
      'fangata',
    ] as const;

    const allIds = [
      ...guaranteedStatusCases.map(([id]) => id),
      'fielepunte',
      ...accuracyDebuffIds,
      'fiamminvidia',
    ];

    const inputs: ExtractorTestInput[] = allIds.map((id) => {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      return {
        nameIt: move!.nameIt,
        moveType: move!.type,
        category: move!.category,
        effectIt: move!.effectIt,
        iconLines: [],
      };
    });

    const results = runParseMoveMechanics(inputs);

    for (let i = 0; i < guaranteedStatusCases.length; i++) {
      const entry = guaranteedStatusCases[i];
      const res = results[i];
      expect(entry).toBeDefined();
      expect(res).toBeDefined();
      expect(
        res?.guaranteedStatus,
        `${entry![0]} must parse guaranteedStatus "${entry![1]}"`,
      ).toBe(entry![1]);
    }

    const fielepunteRes = results[guaranteedStatusCases.length];
    expect(fielepunteRes).toBeDefined();
    expect(fielepunteRes?.target).toBe('battlefield');
    expect(fielepunteRes?.chanceEffects).toEqual([
      {
        dice: 1,
        descriptionIt:
          '1 Dado Opp.: Se ha successo, sono invece gravemente avvelenati',
        status: 'badlyPoisoned',
      },
    ]);

    const accStartIdx = guaranteedStatusCases.length + 1;
    for (let i = 0; i < accuracyDebuffIds.length; i++) {
      const id = accuracyDebuffIds[i];
      const res = results[accStartIdx + i];
      expect(res).toBeDefined();
      expect(
        res?.statChanges,
        `${id} must parse -1 foe accuracy statChange`,
      ).toEqual([{ target: 'foe', stat: 'accuracy', delta: -1 }]);
    }

    // Conditional status clause (*Infliggi Bruciatura ... con Attributi Aumentati) must not become guaranteedStatus
    const fiamminvidiaRes = results[accStartIdx + accuracyDebuffIds.length];
    expect(fiamminvidiaRes).toBeDefined();
    expect(fiamminvidiaRes?.guaranteedStatus).toBeUndefined();
  });

  it('parses opening single-target clauses as single even with secondary field/ally/intrappolato text while preserving legitimate battlefield and ally targets', () => {
    const targetCases: ReadonlyArray<readonly [string, string]> = [
      ['tuono', 'single'],
      ['fragortempo', 'single'],
      ['baraonda', 'single'],
      ['coro', 'single'],
      ['sferapolline', 'single'],
      ['pioggiadanza', 'battlefield'],
      ['fielepunte', 'battlefield'],
      ['altruismo', 'ally'],
    ];

    const inputs: ExtractorTestInput[] = targetCases.map(([id]) => {
      const move = movesById.get(id);
      expect(move, `Expected move ${id} to exist`).toBeDefined();
      return {
        nameIt: move!.nameIt,
        moveType: move!.type,
        category: move!.category,
        effectIt: move!.effectIt,
        iconLines: [],
      };
    });

    const results = runParseMoveMechanics(inputs);

    for (let i = 0; i < targetCases.length; i++) {
      const entry = targetCases[i];
      const res = results[i];
      expect(entry).toBeDefined();
      expect(res).toBeDefined();
      expect(res?.target, `${entry![0]} must parse target "${entry![1]}"`).toBe(
        entry![1],
      );
    }
  });

  it('rebalances multi-paragraph rules, tightly spaced cards, typos, and stub entries in rebalance_effect_and_flavor', () => {
    const [
      multiParagraphRes,
      outOfBattleRes,
      poltergeistRes,
      tightBoraRes,
      tightCampoRes,
      stubRes,
    ] = runRebalanceEffectAndFlavor([
      {
        effectIt: "Su Sé Stesso. Aumenta di 1 la Forza dell'Utilizzatore.",
        flavorIt:
          '*Questo effetto si può accumulare fino a 3 volte. Questo Pokémon non smussa gli spigoli, li rende sempre più affilati.',
      },
      {
        effectIt: 'Bersaglio Singolo. Reazione 1.',
        flavorIt:
          'Fuori dalla Lotta, raddoppia la velocità di movimento del Pokémon. Un attacco veloce come il fulmine.',
      },
      {
        effectIt: 'Bersaglio Singolo.',
        flavorIt:
          'Questa Mossa piò essere utilizzata solo se il Bersaglio sta Tenendo uno Strumento. Lo spirito del Pokémon si impossessa di un oggetto.',
      },
      {
        effectIt:
          "Bersaglia Tutti gli Avversari a Portata. Bassa Precisione 2. **Il Meteo Bufera/Neve rimuove Bassa Precisione and aggiunge l'effetto “Inevitabile”. L'Utilizzatore evoca un vento gelido e turbolento.",
        flavorIt: '',
      },
      {
        effectIt:
          "Bersaglia il Campo di Lotta. Durata 4 Round. L'intero campo di battaglia è investito da fluttuazioni psichiche.",
        flavorIt: '',
      },
      {
        effectIt: 'Bersaglio Singolo.',
        flavorIt: '',
      },
    ]);

    expect(multiParagraphRes).toEqual({
      effectIt:
        "Su Sé Stesso. Aumenta di 1 la Forza dell'Utilizzatore. *Questo effetto si può accumulare fino a 3 volte.",
      flavorIt:
        'Questo Pokémon non smussa gli spigoli, li rende sempre più affilati.',
    });
    expect(outOfBattleRes).toEqual({
      effectIt:
        'Bersaglio Singolo. Reazione 1. Fuori dalla Lotta, raddoppia la velocità di movimento del Pokémon.',
      flavorIt: 'Un attacco veloce come il fulmine.',
    });
    expect(poltergeistRes).toEqual({
      effectIt:
        'Bersaglio Singolo. Questa Mossa può essere utilizzata solo se il Bersaglio sta Tenendo uno Strumento.',
      flavorIt: 'Lo spirito del Pokémon si impossessa di un oggetto.',
    });
    expect(tightBoraRes).toEqual({
      effectIt:
        "Bersaglia Tutti gli Avversari a Portata. Bassa Precisione 2. **Il Meteo Bufera/Neve rimuove Bassa Precisione e aggiunge l'effetto “Inevitabile”.",
      flavorIt: "L'Utilizzatore evoca un vento gelido e turbolento.",
    });
    expect(tightCampoRes).toEqual({
      effectIt: 'Bersaglia il Campo di Lotta. Durata 4 Round.',
      flavorIt:
        "L'intero campo di battaglia è investito da fluttuazioni psichiche.",
    });
    expect(stubRes).toEqual({
      effectIt: 'Bersaglio Singolo.',
      flavorIt: '',
    });
  });

  it('handles per-stat deltas, random-stat exclusion, and imperative accuracy penalties up to 5 in parse_stat_change_phrase', () => {
    const [cambioRes, acupressioneRes, fendispazioRes] =
      runParseStatChangePhrase([
        "Aumenta di 1 la Forza e di 2 la Destrezza dell'Utilizzatore.",
        "Aumenta casualmente di 1 un'Attributo o un Tratto dell'Utilizzatore (Forza, Destrezza, Speciale, Difesa, Difesa Speciale, Precisione, Elusione).",
        'Se ha successo, rimuovi 5 Successi da tutti i Tiri di Precisione del Bersaglio.',
      ]);

    expect(cambioRes).toEqual([
      { target: 'self', stat: 'strength', delta: 1 },
      { target: 'self', stat: 'dexterity', delta: 2 },
    ]);
    expect(acupressioneRes).toEqual([]);
    expect(fendispazioRes).toEqual([
      { target: 'foe', stat: 'accuracy', delta: -5 },
    ]);
  });

  it('produces zero mechanical diffs when parse_move_mechanics runs over all 852 moves in public/data/moves.json', () => {
    const scriptDir = urlModule.fileURLToPath(
      new URL('../../scripts', import.meta.url),
    );
    const movesJsonPath = urlModule.fileURLToPath(
      new URL('../../public/data/moves.json', import.meta.url),
    );
    const pythonScript = [
      'import json, sys',
      'sys.path.insert(0, sys.argv[1])',
      'import extract_pokerole_ita as ext',
      'MECH_KEYS = (',
      '    "target", "lowAccuracy", "highCritical", "alwaysCritical", "neverMiss",',
      '    "isRanged", "isBite", "isCutter", "isSound", "isPunch", "isBullet",',
      '    "isPowder", "isWind", "isLethal", "reaction", "lateReaction",',
      '    "isShield", "shieldReduction", "healHp", "costsWillPoint",',
      '    "guaranteedStatus", "statChanges", "chanceEffects",',
      ')',
      'with open(sys.argv[2], "r", encoding="utf-8") as fh:',
      '    moves = json.load(fh)',
      'diffs = []',
      'for m in moves:',
      '    parsed = ext.parse_move_mechanics(m["nameIt"], m["type"], m["category"], m["effectIt"], [])',
      '    m_mech = {k: m[k] for k in MECH_KEYS if k in m}',
      '    p_mech = {k: parsed[k] for k in MECH_KEYS if k in parsed}',
      '    if m_mech != p_mech:',
      '        diffs.append({',
      '            "id": m["id"],',
      '            "fields": {',
      '                k: {"json": m_mech.get(k), "extracted": p_mech.get(k)}',
      '                for k in MECH_KEYS',
      '                if m_mech.get(k) != p_mech.get(k)',
      '            },',
      '        })',
      'print(json.dumps({"total": len(moves), "diffs": diffs}))',
    ].join('\n');

    const stdout = childProcessModule.execFileSync(
      'python3',
      ['-c', pythonScript, scriptDir, movesJsonPath],
      { encoding: 'utf8' },
    );
    const report = JSON.parse(stdout) as {
      total: number;
      diffs: Array<{ id: string; fields: Record<string, unknown> }>;
    };

    expect(report.total).toBe(allMoves.length);
    expect(report.diffs).toEqual([]);
  });
});

describe('moves.json mechanical defect fixes and global invariants', () => {
  it('fixes all 10 Corebook v3.0 ITA mechanical defects across status severity, statChanges, and Support flags', () => {
    const tossina = movesById.get('tossina');
    expect(tossina?.guaranteedStatus).toBe('badlyPoisoned');

    const intossicatena = movesById.get('intossicatena');
    expect(intossicatena?.chanceEffects?.[0]?.status).toBe('badlyPoisoned');

    const velenodenti = movesById.get('velenodenti');
    expect(velenodenti?.chanceEffects?.[0]?.status).toBe('badlyPoisoned');

    const cambiomarcia = movesById.get('cambiomarcia');
    expect(cambiomarcia?.statChanges).toEqual([
      { target: 'self', stat: 'strength', delta: 1 },
      { target: 'self', stat: 'dexterity', delta: 2 },
    ]);

    const acupressione = movesById.get('acupressione');
    expect(acupressione?.statChanges).toBeUndefined();

    const fendispazio = movesById.get('fendispazio');
    expect(fendispazio?.statChanges).toEqual([
      { target: 'foe', stat: 'accuracy', delta: -5 },
    ]);

    const invocaluna = movesById.get('invocaluna');
    expect(invocaluna?.statChanges).toEqual([
      { target: 'foe', stat: 'accuracy', delta: -1 },
    ]);

    const stabilizzare = movesById.get('stabilizzare-un-alleato');
    expect(stabilizzare?.isLethal).toBeUndefined();

    const focusEnergy = movesById.get('focus-energy');
    expect(focusEnergy?.highCritical).toBeUndefined();

    const gridoDelDrago = movesById.get('grido-del-drago');
    expect(gridoDelDrago?.highCritical).toBeUndefined();
  });

  it('never sets isLethal or highCritical on any Support move', () => {
    const invalidSupportFlags = allMoves
      .filter(
        (move) =>
          move.category === 'Support' &&
          (move.isLethal === true || move.highCritical === true),
      )
      .map((move) => move.id);

    expect(invalidSupportFlags).toEqual([]);
  });

  it('never maps Avvelena(re) Gravemente moves to regular poison status', () => {
    const badlyPoisonedTextRe = /avvelen\w*\s+gravemente/i;
    const downgradedPoison = allMoves
      .filter((move) => badlyPoisonedTextRe.test(move.effectIt ?? ''))
      .filter(
        (move) =>
          move.guaranteedStatus === 'poison' ||
          (move.chanceEffects ?? []).some((ce) => ce.status === 'poison'),
      )
      .map((move) => move.id);

    expect(downgradedPoison).toEqual([]);
  });

  it('never emits multi-stat or static statChanges on Aumenta casualmente moves', () => {
    const randomStatRe = /aument\w*\s+casualmente/i;
    const invalidRandomStatMoves = allMoves
      .filter((move) => randomStatRe.test(move.effectIt ?? ''))
      .filter((move) => (move.statChanges?.length ?? 0) > 0)
      .map((move) => move.id);

    expect(invalidRandomStatMoves).toEqual([]);
  });

  it('stores dual-category Special accuracy/range on armaguscio and fixed self-heal on assorbiforza while preserving edge cases', () => {
    const armaguscio = movesById.get('armaguscio');
    expect(armaguscio).toBeDefined();
    expect(armaguscio?.category).toBe('Special');
    expect(armaguscio?.accuracyAttributes).toEqual(['special', 'strength']);
    expect(armaguscio?.accuracySkills).toEqual(['channel', 'brawl']);
    expect(armaguscio?.damageAttributes).toEqual(['special', 'strength']);
    expect(armaguscio?.isRanged).toBe(true);

    for (const physicalFirstId of [
      'geyser-fotonico',
      'teracluster',
      'terascoppio',
    ] as const) {
      const move = movesById.get(physicalFirstId);
      expect(move, `Expected move ${physicalFirstId} to exist`).toBeDefined();
      expect(move?.category).toBe('Physical');
    }

    const assorbiforza = movesById.get('assorbiforza');
    expect(assorbiforza).toBeDefined();
    expect(assorbiforza?.target).toBe('single');
    expect(assorbiforza?.healHp).toBe(1);
    expect(assorbiforza?.costsWillPoint).toBe(true);
    expect(assorbiforza?.statChanges).toEqual([
      { target: 'foe', stat: 'strength', delta: -1 },
    ]);

    for (const nonFixedHealId of [
      'bombafrush',
      'malcomune',
      'radicamento',
      'sferapolline',
    ] as const) {
      const move = movesById.get(nonFixedHealId);
      expect(move, `Expected move ${nonFixedHealId} to exist`).toBeDefined();
      expect(
        move?.healHp,
        `${nonFixedHealId} must omit healHp`,
      ).toBeUndefined();
    }
  });

  it('extracts multi-branch accuracy, primary category precedence, dual-category Special damage, and unconditional self-heal in extract_pokerole_ita.py', () => {
    const [armaguscioAcc, dualAttrAcc, dedupAcc] = runParseAccuracyField([
      'Speciale + Incanalare / Forza + Rissa*',
      'Forza/Speciale + Incanalare',
      'Speciale + Incanalare / Speciale + Rissa',
    ]);
    expect(armaguscioAcc).toEqual({
      attrs: ['special', 'strength'],
      skills: ['channel', 'brawl'],
      mode: null,
    });
    expect(dualAttrAcc).toEqual({
      attrs: ['strength', 'special'],
      skills: ['channel'],
      mode: null,
    });
    expect(dedupAcc).toEqual({
      attrs: ['special'],
      skills: ['channel', 'brawl'],
      mode: null,
    });

    const categories = runParseMoveCategory([
      'Speciale/Fisica',
      'Fisica/Speciale',
      'Fisica',
      'Speciale',
      'Supporto',
    ]);
    expect(categories).toEqual([
      'Special',
      'Physical',
      'Physical',
      'Special',
      'Support',
    ]);

    const damageAttrs = runParseDamageAttributes([
      { dmgRaw: 'Speciale/Forza + 3', category: 'Special' },
      { dmgRaw: 'Speciale + 3', category: 'Special' },
      { dmgRaw: 'Forza + 3', category: 'Special' },
      { dmgRaw: 'Forza/Speciale + 3', category: 'Physical' },
      { dmgRaw: '-', category: 'Support' },
    ]);
    expect(damageAttrs).toEqual([
      ['special', 'strength'],
      null,
      ['strength'],
      ['strength', 'special'],
      null,
    ]);

    const mechIds = [
      'armaguscio',
      'assorbiforza',
      'bombafrush',
      'malcomune',
      'radicamento',
      'sferapolline',
    ] as const;
    const mechResults = runParseMoveMechanics(
      mechIds.map((id) => {
        const move = movesById.get(id)!;
        return {
          nameIt: move.nameIt,
          moveType: move.type,
          category: move.category,
          effectIt: move.effectIt,
          iconLines: [],
        };
      }),
    );

    const [
      armaguscioRes,
      assorbiforzaRes,
      bombafrushRes,
      malcomuneRes,
      radicamentoRes,
      sferapollineRes,
    ] = mechResults;

    expect(armaguscioRes?.isRanged).toBe(true);
    expect(assorbiforzaRes?.target).toBe('single');
    expect(assorbiforzaRes?.healHp).toBe(1);
    expect(assorbiforzaRes?.costsWillPoint).toBe(true);
    expect(bombafrushRes?.healHp).toBeUndefined();
    expect(malcomuneRes?.healHp).toBeUndefined();
    expect(radicamentoRes?.healHp).toBeUndefined();
    expect(sferapollineRes?.healHp).toBeUndefined();
  });
});
