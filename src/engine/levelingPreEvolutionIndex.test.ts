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

const CROSS_GEN_EVOLUTION_IDS: Record<string, string[]> = {
  pichu: ['pikachu'],
  cleffa: ['clefairy'],
  igglybuff: ['jigglypuff'],
  golbat: ['crobat'],
  happiny: ['chansey'],
  chansey: ['blissey'],
  togepi: ['togetic'],
  feebas: ['milotic'],
  riolu: ['lucario'],
  eevee: [
    'vaporeon',
    'jolteon',
    'flareon',
    'espeon',
    'umbreon',
    'leafeon',
    'glaceon',
    'sylveon',
  ],
};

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
  if (Object.prototype.hasOwnProperty.call(CROSS_GEN_EVOLUTION_IDS, species.id)) {
    const crossIds = CROSS_GEN_EVOLUTION_IDS[species.id];
    if (crossIds) {
      const mapped = crossIds
        .map((id) => pokedex.find((p) => p.id === id))
        .filter((p): p is PokemonSpecies => Boolean(p));
      if (mapped.length > 0) return mapped;
    }
  }
  const raw = findEvolutionCandidates(species, pokedex);
  if (species.evolutiveStage === 'First') {
    const secondStage = raw.filter((sp) => sp.evolutiveStage === 'Second');
    return secondStage.length > 0 ? secondStage : raw;
  }
  return raw;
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
  const targetNameLower = target.name.toLowerCase();
  const direct: PokemonSpecies[] = [];
  const seen = new Set<string>([target.id]);

  for (const sp of pokedex) {
    if (seen.has(sp.id) || sp.id.startsWith('mega-')) continue;
    const spStageIdx = STAGE_ORDER[sp.evolutiveStage] ?? 0;
    if (spStageIdx >= targetStageIdx) continue;

    const spRegion = getRegionalFormSuffix(sp.id);
    if (targetRegion === null && spRegion !== null) continue;
    if (
      targetRegion !== null &&
      spRegion !== null &&
      spRegion !== targetRegion
    ) {
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(CROSS_GEN_EVOLUTION_IDS, sp.id)) {
      const crossIds = CROSS_GEN_EVOLUTION_IDS[sp.id];
      if (crossIds && crossIds.includes(target.id)) {
        direct.push(sp);
        seen.add(sp.id);
      }
      continue;
    }

    const infoLower = (sp.evolutionInfoIt ?? '').toLowerCase();
    const mentionsTarget =
      targetNameLower.length >= 3 && infoLower.includes(targetNameLower);
    const isNearbyLowerDex =
      sp.dexNumber < target.dexNumber && sp.dexNumber >= target.dexNumber - 3;

    if (!mentionsTarget && !isNearbyLowerDex) continue;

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
});
