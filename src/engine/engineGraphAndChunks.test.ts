import { describe, expect, it } from 'vitest';
import { calculateBaseStats } from './baseStats';
import { calculateDerivedStats } from './ranks';
import type { DefenseRuleMode, PokemonInstance, PokemonSpecies } from '../types';

const engineSourceFiles = import.meta.glob<string>('./*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const distAssetJsFiles = import.meta.glob<string>('../../dist/assets/*.js', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const RUNTIME_ENGINE_REF_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\b)[\s\S]*?from\s+['"](\.\/[^'"]+)['"]/g;

const STATIC_DIST_IMPORT_RE =
  /(?:^|[;\n}])\s*(?:import|export)\s*(?:(?:\*\s*(?:as\s+[\w$]+\s*)?|\{[^}]*\}|[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s*as\s+[\w$]+))?)\s*from\s*)?["'](\.\/[^"']+\.js)["']/g;

function basename(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx >= 0 ? filePath.slice(idx + 1) : filePath;
}

function getEngineRuntimeImportGraph(): Map<string, string[]> {
  const entries = Object.entries(engineSourceFiles)
    .map(([key, src]) => [basename(key), src] as const)
    .filter(
      ([file]) =>
        file.endsWith('.ts') && !file.endsWith('.test.ts') && file !== 'index.ts',
    )
    .sort(([a], [b]) => a.localeCompare(b));

  const fileSet = new Set(entries.map(([file]) => file));
  const graph = new Map<string, string[]>();

  for (const [file, src] of entries) {
    const deps = new Set<string>();
    for (const match of src.matchAll(RUNTIME_ENGINE_REF_RE)) {
      const target = `${match[1].replace(/^\.\//, '').replace(/\.ts$/, '')}.ts`;
      if (fileSet.has(target)) {
        deps.add(target);
      }
    }
    graph.set(file, [...deps].sort());
  }

  return graph;
}

function findStronglyConnectedComponents(
  graph: Map<string, string[]>,
): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function strongConnect(node: string) {
    indices.set(node, index);
    lowlink.set(node, index);
    index += 1;
    stack.push(node);
    onStack.add(node);

    for (const neighbor of graph.get(node) ?? []) {
      if (!indices.has(neighbor)) {
        strongConnect(neighbor);
        lowlink.set(
          node,
          Math.min(lowlink.get(node)!, lowlink.get(neighbor)!),
        );
      } else if (onStack.has(neighbor)) {
        lowlink.set(
          node,
          Math.min(lowlink.get(node)!, indices.get(neighbor)!),
        );
      }
    }

    if (lowlink.get(node) === indices.get(node)) {
      const component: string[] = [];
      let current: string;
      do {
        current = stack.pop()!;
        onStack.delete(current);
        component.push(current);
      } while (current !== node);

      if (component.length > 1 || (graph.get(node) ?? []).includes(node)) {
        cycles.push(component.sort());
      }
    }
  }

  for (const node of graph.keys()) {
    if (!indices.has(node)) {
      strongConnect(node);
    }
  }

  return cycles;
}

function computeStaticImportClosure(
  entryFile: string,
  importGraph: Map<string, string[]>,
): Set<string> {
  const visited = new Set<string>();
  const stack = [entryFile];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    visited.add(current);
    for (const dep of importGraph.get(current) ?? []) {
      if (!visited.has(dep)) {
        stack.push(dep);
      }
    }
  }
  return visited;
}

function makeTestSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'lucario',
    dexNumber: 448,
    name: 'Lucario',
    types: ['Fight', 'Steel'],
    baseHp: 4,
    suggestedRank: 'standard',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1.2,
    weightKg: 54,
    attributes: {
      strength: { min: 2, max: 6 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 2, max: 4 },
      special: { min: 2, max: 6 },
      insight: { min: 2, max: 5 },
    },
    abilities: ['forza-interiore'],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makeTestPokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'lucario',
    nickname: 'Lucario',
    rank: 'standard',
    nature: 'Decisa',
    abilityId: 'forza-interiore',
    currentHp: 5,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 4,
      dexterity: 3,
      vitality: 3,
      special: 5,
      insight: 4,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 2,
      cute: 2,
      clever: 2,
    },
    skills: {
      brawl: 2,
      channel: 1,
      clash: 2,
      evasion: 1,
      alert: 2,
      athletic: 1,
      nature: 0,
      stealth: 0,
      charm: 0,
      etiquette: 0,
      intimidate: 1,
      perform: 0,
    },
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

describe('src/engine acyclic module graph & chunk isolation guards', () => {
  it('has zero circular import cycles among all src/engine/ modules', () => {
    const graph = getEngineRuntimeImportGraph();
    expect(graph.size).toBeGreaterThan(20);
    const cycles = findStronglyConnectedComponents(graph);
    expect(
      cycles,
      `Detected circular dependency cycle(s) in src/engine/: ${JSON.stringify(cycles)}`,
    ).toEqual([]);
  });

  it('keeps extracted leaf modules free of combat and heavy domain imports', () => {
    const graph = getEngineRuntimeImportGraph();
    const forbiddenLeafDeps = new Set([
      'abilities.ts',
      'weather.ts',
      'heldItems.ts',
      'items.ts',
      'ranks.ts',
      'statuses.ts',
      'transformations.ts',
      'combat.ts',
      'combatEffects.ts',
      'multiBattle.ts',
      'outOfCombat.ts',
      'leveling.ts',
      'trainer.ts',
    ]);

    for (const leaf of [
      'rankConfigs.ts',
      'baseStats.ts',
      'inventory.ts',
      'abilityWeatherCore.ts',
    ]) {
      const deps = graph.get(leaf) ?? [];
      for (const dep of deps) {
        expect(
          forbiddenLeafDeps.has(dep),
          `${leaf} must remain a lightweight leaf module and not import ${dep}`,
        ).toBe(false);
      }
    }
  });

  it('keeps calculateBaseStats in exact parity with calculateDerivedStats base fields', () => {
    const species = makeTestSpecies();
    const cases: Array<{
      label: string;
      pokemon: PokemonInstance;
      mode: DefenseRuleMode;
    }> = [
      {
        label: 'inner-focus (English alias) + tabletop mode',
        pokemon: makeTestPokemon({ abilityId: 'inner-focus', currentHp: 4 }),
        mode: 'tabletop',
      },
      {
        label:
          'forza-interiore + Option 2 insight HP + alpha + vitamins + master rank',
        pokemon: makeTestPokemon({
          abilityId: 'forza-interiore',
          rank: 'master',
          isAlpha: true,
          option2HpAttribute: 'insight',
          vitaminHpBonus: 2,
          vitaminDefenseBonus: 1,
          vitaminSpDefenseBonus: 1,
          vitaminWillBonus: 2,
          currentHp: 1,
        }),
        mode: 'videogame',
      },
      {
        label: 'stance-change Blade Forme swaps defense attributes',
        pokemon: makeTestPokemon({
          abilityId: 'stance-change',
          bladeFormeActive: true,
          currentHp: 7,
        }),
        mode: 'videogame',
      },
    ];

    for (const testCase of cases) {
      const base = calculateBaseStats(testCase.pokemon, species, testCase.mode);
      const derived = calculateDerivedStats(
        testCase.pokemon,
        species,
        testCase.mode,
      );
      expect(base.maxHp, testCase.label).toBe(derived.maxHp);
      expect(base.maxWill, testCase.label).toBe(derived.maxWill);
      expect(base.baseDefense, testCase.label).toBe(derived.baseDefense);
      expect(base.baseSpDefense, testCase.label).toBe(derived.baseSpDefense);
      expect(base.maxKnownMoves, testCase.label).toBe(derived.maxKnownMoves);
      expect(base.pain, testCase.label).toEqual(derived.pain);
    }
  });

  it('keeps engine-shared lightweight and non-combat chunks detached from combat abilities mega-chunk when dist/assets exists', () => {
    const entries = Object.entries(distAssetJsFiles).map(
      ([key, code]) => [basename(key), code] as const,
    );
    if (entries.length === 0) {
      // Allow `npm test` on fresh checkouts before `npm run build` runs.
      return;
    }

    const codeByFile = new Map<string, string>(entries);
    const jsFiles = [...codeByFile.keys()].sort();
    const importGraph = new Map<string, string[]>();

    for (const [file, code] of entries) {
      const deps = new Set<string>();
      for (const match of code.matchAll(STATIC_DIST_IMPORT_RE)) {
        deps.add(basename(match[1]));
      }
      importGraph.set(file, [...deps]);
    }

    const engineSharedChunk = jsFiles.find((file) =>
      file.startsWith('engine-shared-'),
    );
    expect(
      engineSharedChunk,
      'Expected engine-shared-*.js in dist/assets/',
    ).toBeDefined();
    if (engineSharedChunk) {
      const sharedContent = codeByFile.get(engineSharedChunk) ?? '';
      expect(
        sharedContent.length,
        `engine-shared (${engineSharedChunk}) must stay lightweight (<= 25 kB raw)`,
      ).toBeLessThanOrEqual(25 * 1024);
      expect(sharedContent).not.toMatch(
        /ritmo-doricalco|scudoprisma|terascoppio/,
      );
    }

    // None of the non-combat lazy views may import an `abilities-*` mega-chunk.
    const nonCombatChunks = [
      'TrainerDialog',
      'ShopBagDialog',
      'SkillCheckDialog',
      'MapTab',
      'MasterItemRestDialog',
      'MasterPlayerInspectorDialog',
      'PokedexDialog',
      'TeamTab',
      'MasterTab',
    ];
    for (const prefix of nonCombatChunks) {
      const chunkFile = jsFiles.find((file) => file.startsWith(`${prefix}-`));
      expect(chunkFile, `Missing chunk ${prefix}-*.js`).toBeDefined();
      if (!chunkFile) continue;
      const closure = [...computeStaticImportClosure(chunkFile, importGraph)];
      const abilitiesDeps = closure.filter((dep) => /^abilities-/i.test(dep));
      expect(
        abilitiesDeps,
        `${chunkFile} must not statically import a combat abilities chunk`,
      ).toEqual([]);
    }

    // TrainerDialog and PokedexDialog must stay completely detached from combat engine chunks.
    const combatChunkRe =
      /^(?:abilities|weather|transformations|ranks|statuses|engine-combat)-/i;
    for (const prefix of ['TrainerDialog', 'PokedexDialog']) {
      const chunkFile = jsFiles.find((file) => file.startsWith(`${prefix}-`));
      if (!chunkFile) continue;
      const closure = [...computeStaticImportClosure(chunkFile, importGraph)];
      const combatDeps = closure.filter((dep) => combatChunkRe.test(dep));
      expect(
        combatDeps,
        `${chunkFile} must not statically import combat engine chunks`,
      ).toEqual([]);
    }

    // TeamTab, ShopBagDialog, and SkillCheckDialog must stay detached from combat, encounter, map, and room-players chunks.
    const nonCombatDetachedChunkRe =
      /^(?:engine-combat|room-combat|room-players|encounters|moveFormulas|combatItemStancePipeline|map|mapImage)-/i;
    for (const prefix of ['TeamTab', 'ShopBagDialog', 'SkillCheckDialog']) {
      const chunkFile = jsFiles.find((file) => file.startsWith(`${prefix}-`));
      expect(chunkFile, `Missing chunk ${prefix}-*.js`).toBeDefined();
      if (!chunkFile) continue;
      const closure = [...computeStaticImportClosure(chunkFile, importGraph)];
      const forbiddenDeps = closure.filter((dep) =>
        nonCombatDetachedChunkRe.test(dep),
      );
      expect(
        forbiddenDeps,
        `${chunkFile} must not statically import combat, encounter, map, or room-players chunks`,
      ).toEqual([]);
    }
  });
});
