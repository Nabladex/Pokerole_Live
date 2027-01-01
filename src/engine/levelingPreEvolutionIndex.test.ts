import { describe, expect, it } from 'vitest';
import pokedexData from '../../public/data/pokedex.json';
import {
  findEvolutionCandidates,
  findPreEvolutionSpecies,
} from './leveling';
import type { PokemonSpecies } from '../types';

const STAGE_ORDER: Record<PokemonSpecies['evolutiveStage'], number> = {
  First: 0,
  Second: 1,
  Final: 2,
  Unknown: 2,
};

const REGIONAL_FORM_SUFFIXES = [
  '-alola',
  '-galar',
  '-hisui',
  '-paldea',
] as const;

function getRegionalFormSuffix(speciesId: string): string | null {
  for (const suffix of REGIONAL_FORM_SUFFIXES) {
    if (speciesId.endsWith(suffix)) return suffix;
  }
  return null;
}

function referenceGetEvolutionTargetCandidates(
  species: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  if (
    species.evolutiveStage === 'Final' ||
    species.evolutiveStage === 'Unknown'
  ) {
    return [];
  }
  if (Array.isArray(species.evolvesTo)) {
    const resolved: PokemonSpecies[] = [];
    const seen = new Set<string>([species.id]);
    for (const targetId of species.evolvesTo) {
      if (seen.has(targetId)) continue;
      const target = pokedex.find((p) => p.id === targetId);
      if (!target || target.id.startsWith('mega-')) continue;
      resolved.push(target);
      seen.add(target.id);
    }
    return resolved;
  }
  return findEvolutionCandidates(species, pokedex);
}

function referenceFindDirectPreEvolutions(
  target: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  if (
    target.evolutiveStage === 'First' ||
    target.evolutiveStage === 'Unknown' ||
    target.id.startsWith('mega-')
  ) {
    return [];
  }
  const targetStageIdx = STAGE_ORDER[target.evolutiveStage] ?? 0;
  const targetRegion = getRegionalFormSuffix(target.id);
  const direct: PokemonSpecies[] = [];
  const seen = new Set<string>([target.id]);

  for (const sp of pokedex) {
    if (seen.has(sp.id) || sp.id.startsWith('mega-')) continue;
    const spStageIdx = STAGE_ORDER[sp.evolutiveStage] ?? 0;
    if (spStageIdx >= targetStageIdx) continue;

    const hasExplicitTargets = Array.isArray(sp.evolvesTo);
    if (!hasExplicitTargets) {
      const spRegion = getRegionalFormSuffix(sp.id);
      if (targetRegion === null && spRegion !== null) continue;
      if (
        targetRegion !== null &&
        spRegion !== null &&
        spRegion !== targetRegion
      ) {
        continue;
      }
    }

    const evoTargets = referenceGetEvolutionTargetCandidates(sp, pokedex);
    if (evoTargets.some((cand) => cand.id === target.id)) {
      direct.push(sp);
      seen.add(sp.id);
    }
  }

  if (targetRegion !== null) {
    const sameRegion = direct.filter(
      (sp) => getRegionalFormSuffix(sp.id) === targetRegion,
    );
    if (sameRegion.length > 0) return sameRegion;
  }

  return direct;
}

function referenceFindPreEvolutionSpecies(
  species: PokemonSpecies,
  pokedex: PokemonSpecies[],
): PokemonSpecies[] {
  if (
    species.evolutiveStage === 'First' ||
    species.evolutiveStage === 'Unknown' ||
    species.id.startsWith('mega-')
  ) {
    return [];
  }

  const result: PokemonSpecies[] = [];
  const seen = new Set<string>([species.id]);

  const directPre = referenceFindDirectPreEvolutions(species, pokedex);
  for (const pre of directPre) {
    if (!seen.has(pre.id)) {
      seen.add(pre.id);
      result.push(pre);
    }
  }

  for (const pre of directPre) {
    if (pre.evolutiveStage === 'First') continue;
    const grandPre = referenceFindDirectPreEvolutions(pre, pokedex);
    for (const gp of grandPre) {
      if (!seen.has(gp.id)) {
        seen.add(gp.id);
        result.push(gp);
      }
    }
  }

  return result;
}

function makeSpecies(
  overrides: Partial<PokemonSpecies> & Pick<PokemonSpecies, 'id' | 'dexNumber' | 'name' | 'evolutiveStage'>,
): PokemonSpecies {
  return {
    types: ['Normal'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 1, max: 3 },
      vitality: { min: 1, max: 3 },
      special: { min: 1, max: 3 },
      insight: { min: 1, max: 3 },
    },
    suggestedRank: 'starter',
    evolutionInfoIt: '',
    heightM: 0.6,
    weightKg: 10,
    abilities: ['run-away'],
    descriptionIt: 'Synthetic test species.',
    learnset: [],
    ...overrides,
  };
}

describe('findPreEvolutionSpecies lazy reverse index', () => {
  const pokedex = pokedexData as PokemonSpecies[];

  it('produces identical findPreEvolutionSpecies output to unindexed scan across all 1,239 species in pokedex.json', () => {
    expect(pokedex.length).toBe(1239);

    const sharedPokedex = [...pokedex];
    const referencePokedex = [...pokedex];

    for (const sp of sharedPokedex) {
      const expectedIds = referenceFindPreEvolutionSpecies(sp, referencePokedex).map(
        (c) => c.id,
      );
      const firstCallIds = findPreEvolutionSpecies(sp, sharedPokedex).map((c) => c.id);
      const secondCallIds = findPreEvolutionSpecies(sp, sharedPokedex).map((c) => c.id);

      expect(firstCallIds).toEqual(expectedIds);
      expect(secondCallIds).toEqual(expectedIds);
    }
  });

  it('performs 0 indexed Proxy array reads on warm findPreEvolutionSpecies(charizard) and keeps forward index lazy', () => {
    const charizard = pokedex.find((sp) => sp.id === 'charizard');
    const charmander = pokedex.find((sp) => sp.id === 'charmander');
    expect(charizard).toBeDefined();
    expect(charmander).toBeDefined();
    if (!charizard || !charmander) return;

    let elementReads = 0;
    const trackedPokedex = new Proxy([...pokedex], {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop)) {
          elementReads += 1;
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    // Forward lookup builds only the forward index (one pass)
    const forwardCold = findEvolutionCandidates(charmander, trackedPokedex);
    expect(forwardCold.map((sp) => sp.id)).toEqual(['charmeleon-tipo']);
    expect(elementReads).toBe(pokedex.length);

    // Warm forward lookup performs 0 array reads
    elementReads = 0;
    const forwardWarm = findEvolutionCandidates(charmander, trackedPokedex);
    expect(forwardWarm.map((sp) => sp.id)).toEqual(['charmeleon-tipo']);
    expect(elementReads).toBe(0);

    // First reverse lookup lazily builds the reverse index (single pass over pokedex)
    elementReads = 0;
    const preCold = findPreEvolutionSpecies(charizard, trackedPokedex);
    expect(preCold.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);
    expect(elementReads).toBe(pokedex.length);

    // Warm reverse lookup performs 0 indexed array reads (down from 2,478)
    elementReads = 0;
    const preWarm = findPreEvolutionSpecies(charizard, trackedPokedex);
    expect(preWarm.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);
    expect(elementReads).toBe(0);
  });

  it('returns defensive copies so caller mutations cannot corrupt cached arrays', () => {
    const sharedPokedex = [...pokedex];
    const charizard = sharedPokedex.find((sp) => sp.id === 'charizard');
    const ivysaur = sharedPokedex.find((sp) => sp.id === 'ivysaur');
    expect(charizard).toBeDefined();
    expect(ivysaur).toBeDefined();
    if (!charizard || !ivysaur) return;

    const first = findPreEvolutionSpecies(charizard, sharedPokedex);
    expect(first.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);
    first.pop();
    first.push(ivysaur);

    const second = findPreEvolutionSpecies(charizard, sharedPokedex);
    expect(second.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);
  });

  it('returns [] for First, Unknown, mega, absent synthetic, and prototype-key targets', () => {
    const sharedPokedex = [...pokedex];
    const firstStage = makeSpecies({
      id: 'synth-first',
      dexNumber: 9001,
      name: 'SynthFirst',
      evolutiveStage: 'First',
    });
    const unknownStage = makeSpecies({
      id: 'synth-unknown',
      dexNumber: 9002,
      name: 'SynthUnknown',
      evolutiveStage: 'Unknown',
    });
    const megaTarget = makeSpecies({
      id: 'mega-charizard-x',
      dexNumber: 6,
      name: 'Mega Charizard X',
      evolutiveStage: 'Final',
    });
    const absentTarget = makeSpecies({
      id: 'absent-final-species',
      dexNumber: 9003,
      name: 'AbsentFinal',
      evolutiveStage: 'Final',
    });

    expect(findPreEvolutionSpecies(firstStage, sharedPokedex)).toEqual([]);
    expect(findPreEvolutionSpecies(unknownStage, sharedPokedex)).toEqual([]);
    expect(findPreEvolutionSpecies(megaTarget, sharedPokedex)).toEqual([]);
    expect(findPreEvolutionSpecies(absentTarget, sharedPokedex)).toEqual([]);

    for (const protoKey of ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
      const protoTarget = makeSpecies({
        id: protoKey,
        dexNumber: 9004,
        name: protoKey,
        evolutiveStage: 'Final',
      });
      expect(findPreEvolutionSpecies(protoTarget, sharedPokedex)).toEqual([]);
    }
  });

  it('deduplicates repeated species IDs, respects regional form rules, and invalidates cache when pokedex.length changes', () => {
    const baseFirst = makeSpecies({
      id: 'vulpix',
      dexNumber: 37,
      name: 'Vulpix',
      evolutiveStage: 'First',
      evolutionInfoIt: '',
    });
    const duplicateBaseFirst = makeSpecies({
      id: 'vulpix',
      dexNumber: 37,
      name: 'Vulpix',
      evolutiveStage: 'First',
      evolutionInfoIt: '',
    });
    const alolaFirst = makeSpecies({
      id: 'vulpix-alola',
      dexNumber: 37,
      name: 'Vulpix di Alola',
      evolutiveStage: 'First',
      evolutionInfoIt: 'Evolve in Ninetales di Alola.',
    });
    const baseFinal = makeSpecies({
      id: 'ninetales',
      dexNumber: 38,
      name: 'Ninetales',
      evolutiveStage: 'Final',
    });
    const alolaFinal = makeSpecies({
      id: 'ninetales-alola',
      dexNumber: 38,
      name: 'Ninetales di Alola',
      evolutiveStage: 'Final',
    });

    const mutablePokedex: PokemonSpecies[] = [
      baseFirst,
      duplicateBaseFirst,
      baseFinal,
      alolaFinal,
    ];

    // Base form gets deduplicated base pre-evolution; Alola form falls back to base when alolaFirst is absent
    expect(findPreEvolutionSpecies(baseFinal, mutablePokedex).map((sp) => sp.id)).toEqual([
      'vulpix',
    ]);
    expect(findPreEvolutionSpecies(alolaFinal, mutablePokedex).map((sp) => sp.id)).toEqual([
      'vulpix',
    ]);

    // Pushing alolaFirst mutates mutablePokedex.length, invalidating the cached index
    mutablePokedex.push(alolaFirst);
    expect(findPreEvolutionSpecies(alolaFinal, mutablePokedex).map((sp) => sp.id)).toEqual([
      'vulpix-alola',
    ]);
    expect(findPreEvolutionSpecies(baseFinal, mutablePokedex).map((sp) => sp.id)).toEqual([
      'vulpix',
    ]);
  });

  it('matches multi-word names, punctuation, and accented Unicode names via 3-char prefix index', () => {
    const source = makeSpecies({
      id: 'synth-source',
      dexNumber: 9100,
      name: 'SynthSource',
      evolutiveStage: 'First',
      evolutionInfoIt:
        "Evolve in Ho-Oh, Farfetch'd, Mr. Mime, Flabébé, Nidoran♀ o Ninetales di Alola.",
    });
    const ninetalesAlola = makeSpecies({
      id: 'ninetales-alola',
      dexNumber: 9101,
      name: 'Ninetales di Alola',
      evolutiveStage: 'Final',
    });
    const mrMime = makeSpecies({
      id: 'mr-mime',
      dexNumber: 9102,
      name: 'Mr. Mime',
      evolutiveStage: 'Final',
    });
    const farfetchd = makeSpecies({
      id: 'farfetchd',
      dexNumber: 9103,
      name: "Farfetch'd",
      evolutiveStage: 'Final',
    });
    const hoOh = makeSpecies({
      id: 'ho-oh',
      dexNumber: 9104,
      name: 'Ho-Oh',
      evolutiveStage: 'Final',
    });
    const flabebe = makeSpecies({
      id: 'flabebe',
      dexNumber: 9105,
      name: 'Flabébé',
      evolutiveStage: 'Final',
    });
    const nidoranF = makeSpecies({
      id: 'nidoran-f',
      dexNumber: 9106,
      name: 'Nidoran♀',
      evolutiveStage: 'Final',
    });
    const shortName = makeSpecies({
      id: 'ab-short',
      dexNumber: 9107,
      name: 'Ab',
      evolutiveStage: 'Final',
    });

    const syntheticPokedex: PokemonSpecies[] = [
      source,
      ninetalesAlola,
      mrMime,
      farfetchd,
      hoOh,
      flabebe,
      nidoranF,
      shortName,
    ];

    // Results must preserve exact pokedex order regardless of order inside evolutionInfoIt
    expect(findEvolutionCandidates(source, syntheticPokedex).map((sp) => sp.id)).toEqual([
      'ninetales-alola',
      'mr-mime',
      'farfetchd',
      'ho-oh',
      'flabebe',
      'nidoran-f',
    ]);
  });

  it('handles overlapping substrings, duplicate IDs, and the 8-candidate cap in exact pokedex order', () => {
    const overlapSource = makeSpecies({
      id: 'overlap-source',
      dexNumber: 9200,
      name: 'OverlapSource',
      evolutiveStage: 'First',
      evolutionInfoIt: 'Può evolvere in Mewtwo o in Beta oppure Alpha.',
    });
    const mew = makeSpecies({
      id: 'mew',
      dexNumber: 9201,
      name: 'Mew',
      evolutiveStage: 'Final',
    });
    const mewtwo = makeSpecies({
      id: 'mewtwo',
      dexNumber: 9202,
      name: 'Mewtwo',
      evolutiveStage: 'Final',
    });
    const dupFirst = makeSpecies({
      id: 'dup-species',
      dexNumber: 9203,
      name: 'Alpha',
      evolutiveStage: 'Final',
    });
    const dupSecond = makeSpecies({
      id: 'dup-species',
      dexNumber: 9204,
      name: 'Beta',
      evolutiveStage: 'Final',
    });

    const overlapPokedex: PokemonSpecies[] = [
      overlapSource,
      mew,
      mewtwo,
      dupFirst,
      dupSecond,
    ];

    // Mew is a substring of Mewtwo, and dupFirst (Alpha) must win over dupSecond (Beta)
    // even though Beta appears earlier in evolutionInfoIt.
    const overlapResult = findEvolutionCandidates(overlapSource, overlapPokedex);
    expect(overlapResult.map((sp) => sp.name)).toEqual(['Mew', 'Mewtwo', 'Alpha']);

    // 8-candidate cap: 10 matching names listed in reverse order in evolutionInfoIt
    // must still return the first 8 entries in pokedex order.
    const tenTargets = Array.from({ length: 10 }, (_, idx) =>
      makeSpecies({
        id: `cap-target-${idx}`,
        dexNumber: 9301 + idx,
        name: `Target${idx}Mon`,
        evolutiveStage: 'Final',
      }),
    );
    const capSource = makeSpecies({
      id: 'cap-source',
      dexNumber: 9300,
      name: 'CapSource',
      evolutiveStage: 'First',
      evolutionInfoIt: [...tenTargets]
        .reverse()
        .map((sp) => sp.name)
        .join(', '),
    });
    const capPokedex: PokemonSpecies[] = [capSource, ...tenTargets];

    expect(findEvolutionCandidates(capSource, capPokedex).map((sp) => sp.id)).toEqual(
      tenTargets.slice(0, 8).map((sp) => sp.id),
    );
  });

  it('produces identical findEvolutionCandidates output to linear substring scan across all 1,239 species', () => {
    const sharedPokedex = [...pokedex];
    const nonMegaEntries = sharedPokedex
      .filter((sp) => !sp.id.startsWith('mega-') && sp.name.length >= 3)
      .map((sp) => ({ species: sp, nameLower: sp.name.toLowerCase() }));

    for (const sp of sharedPokedex) {
      if (sp.evolutiveStage === 'Unknown') continue;
      const infoLower = (sp.evolutionInfoIt ?? '').toLowerCase();
      if (infoLower.length < 3) continue;

      const expectedDirectIds: string[] = [];
      const seen = new Set<string>([sp.id]);
      for (const entry of nonMegaEntries) {
        if (seen.has(entry.species.id)) continue;
        if (infoLower.includes(entry.nameLower)) {
          expectedDirectIds.push(entry.species.id);
          seen.add(entry.species.id);
        }
      }
      if (expectedDirectIds.length === 0) continue;

      const actualIds = findEvolutionCandidates(sp, sharedPokedex).map((c) => c.id);
      expect(actualIds).toEqual(expectedDirectIds.slice(0, 8));
    }
  });

  it('builds the cold reverse index quickly with linear scaling across 1x, 2x, and 3x datasets', () => {
    const charizard = pokedex.find((sp) => sp.id === 'charizard');
    expect(charizard).toBeDefined();
    if (!charizard) return;

    const buildScaled = (factor: number): PokemonSpecies[] => {
      const scaled: PokemonSpecies[] = [];
      for (let copy = 0; copy < factor; copy++) {
        for (const sp of pokedex) {
          scaled.push(
            copy === 0
              ? { ...sp }
              : {
                  ...sp,
                  id: `${sp.id}-copy${copy}`,
                  name: `${sp.name} Copy${copy}`,
                  dexNumber: sp.dexNumber + copy * 10000,
                  evolvesTo: sp.evolvesTo?.map((targetId) => `${targetId}-copy${copy}`),
                },
          );
        }
      }
      return scaled;
    };

    const oneX = buildScaled(1);
    const twoX = buildScaled(2);
    const threeX = buildScaled(3);

    const start1 = performance.now();
    const res1 = findPreEvolutionSpecies(charizard, oneX);
    const elapsed1 = performance.now() - start1;

    const start2 = performance.now();
    const res2 = findPreEvolutionSpecies(charizard, twoX);
    const elapsed2 = performance.now() - start2;

    const start3 = performance.now();
    const res3 = findPreEvolutionSpecies(charizard, threeX);
    const elapsed3 = performance.now() - start3;

    expect(res1.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);
    expect(res2.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);
    expect(res3.map((sp) => sp.id)).toEqual(['charmeleon-tipo', 'charmander']);

    // Generous ceiling to avoid CI flakiness while catching O(N^2) regressions
    expect(elapsed1).toBeLessThan(250);
    expect(elapsed2).toBeLessThan(500);
    expect(elapsed3).toBeLessThan(750);
  });

  it('resolves canonical forward and reverse evolutions for cross-gen, branching, regional, Trapinch, and unrelated Final species', () => {
    const byId = new Map(pokedex.map((sp) => [sp.id, sp]));
    const forwardIds = (id: string): string[] => {
      const sp = byId.get(id);
      expect(sp, `missing species ${id}`).toBeDefined();
      return sp ? findEvolutionCandidates(sp, pokedex).map((c) => c.id) : [];
    };
    const preIds = (id: string): string[] => {
      const sp = byId.get(id);
      expect(sp, `missing species ${id}`).toBeDefined();
      return sp ? findPreEvolutionSpecies(sp, pokedex).map((c) => c.id) : [];
    };

    // Previously dead-end & misrouted cross-gen lines
    expect(forwardIds('rhydon')).toEqual(['rhyperior']);
    expect(preIds('rhyperior')).toEqual(['rhydon', 'rhyhorn']);
    expect(forwardIds('scyther')).toEqual(['scizor', 'kleavor']);
    expect(preIds('scizor')).toEqual(['scyther']);
    expect(preIds('kleavor')).toEqual(['scyther']);
    expect(forwardIds('tangela')).toEqual(['tangrowth']);
    expect(forwardIds('dusclops')).toEqual(['dusknoir']);
    expect(forwardIds('bisharp')).toEqual(['kingambit']);
    expect(forwardIds('porygon')).toEqual(['porygon-2']);
    expect(forwardIds('porygon-2')).toEqual(['porygon-z']);
    expect(preIds('porygon-z')).toEqual(['porygon-2', 'porygon']);

    // Trapinch -> Vibrava (Second) -> Flygon
    expect(byId.get('vibrava')?.evolutiveStage).toBe('Second');
    expect(forwardIds('trapinch')).toEqual(['vibrava']);
    expect(forwardIds('vibrava')).toEqual(['flygon']);
    expect(preIds('vibrava')).toEqual(['trapinch']);
    expect(preIds('flygon')).toEqual(['vibrava', 'trapinch']);

    // Branching lines
    expect(forwardIds('wurmple')).toEqual(['silcoon', 'cascoon']);
    expect(forwardIds('applin')).toEqual(['flapple', 'appletun', 'dipplin']);
    expect(forwardIds('dipplin')).toEqual(['hydrapple']);
    expect(preIds('hydrapple')).toEqual(['dipplin', 'applin']);
    expect(forwardIds('tyrogue')).toEqual(['hitmonlee', 'hitmonchan', 'hitmontop']);
    expect(forwardIds('kirlia')).toEqual(['gardevoir', 'gallade']);
    expect(forwardIds('eevee')).toEqual([
      'vaporeon',
      'jolteon',
      'flareon',
      'espeon',
      'umbreon',
      'leafeon',
      'glaceon',
      'sylveon',
    ]);

    // Regional & regional-exclusive lines
    expect(forwardIds('zigzagoon')).toEqual(['linoone']);
    expect(forwardIds('zigzagoon-galar')).toEqual(['linoone-galar']);
    expect(forwardIds('linoone-galar')).toEqual(['obstagoon']);
    expect(preIds('linoone')).toEqual(['zigzagoon']);
    expect(preIds('obstagoon')).toEqual(['linoone-galar', 'zigzagoon-galar']);
    expect(forwardIds('wooper')).toEqual(['quagsire']);
    expect(forwardIds('wooper-paldea')).toEqual(['clodsire']);
    expect(preIds('clodsire')).toEqual(['wooper-paldea']);
    expect(preIds('quagsire')).toEqual(['wooper']);

    // Previously polluted Final-stage species have no bogus pre-evolutions
    expect(preIds('kangaskhan-tipo')).toEqual([]);
    expect(preIds('tropius')).toEqual([]);
    expect(preIds('bouffalant')).toEqual([]);
    expect(preIds('jynx')).toEqual(['smoochum']);
  });
});
