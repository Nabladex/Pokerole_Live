import { describe, expect, it } from 'vitest';
import abilitiesData from '../../public/data/abilities.json';
import pokedexData from '../../public/data/pokedex.json';
import type { AbilityData, PokemonSpecies } from '../types';
import { resolvePokemonSpriteSync } from '../utils/pokemonSprite';

const pokedex = pokedexData as unknown as PokemonSpecies[];
const abilities = abilitiesData as unknown as AbilityData[];

const pokedexById = new Map<string, PokemonSpecies>(
  pokedex.map((sp) => [sp.id, sp]),
);
const abilitiesById = new Map<string, AbilityData>(
  abilities.map((ab) => [ab.id, ab]),
);

const EXPECTED_CORRECTED_DEX_NUMBERS: Readonly<Record<string, number>> = {
  'mega-sableye': 302,
  beartic: 614,
  'uc-01-parasitus': 793,
  'uc-02-expansio': 794,
  'uc-02-elegantia': 795,
  'uc-03-lumen': 796,
  'uc-04-propulsus': 797,
  'uc-04-sectio': 798,
  'uc-05-voracitas': 799,
  'necrozma-ultra': 800,
  'uc-06-viscosus': 803,
  'uc-07-aculeus': 804,
  ucstructura: 805,
  ucfragor: 806,
};

const REQUIRED_NATIONAL_DEX_NUMBERS: readonly number[] = [
  614, 793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806,
];

/**
 * Backward-compatibility alias entries retained in `public/data/abilities.json`
 * for legacy room saves and EN overlay parity, without direct species references
 * in `public/data/pokedex.json` (e.g. `mega-lucario-z` now references `ondascudo`).
 */
const ALLOWED_UNREFERENCED_ABILITY_IDS: readonly string[] = ['aura-guard'];

const GOLDEN_STANDARD_MOVES: Readonly<Record<string, readonly string[]>> = {
  bulbasaur: [
    'poison-powder',
    'semebomba',
    'profumino',
    'razor-leaf',
    'sleep-powder',
    'riduttore',
  ],
  charmander: [
    'dragospiro',
    'fire-fang',
    'ferrartigli',
    'pirolancio',
    'ira-di-drago',
    'bite',
  ],
  squirtle: [
    'bubble',
    'water-pulse',
    'idrondata',
    'bite',
    'protect',
    'pioggiadanza',
  ],
  pikachu: [
    'doppioteam',
    'elettrococcola',
    'fintoattacco',
    'agilita',
    'energisfera',
    'spark',
    'schianto',
    'schermoluce',
  ],
  eevee: [
    'altruismo',
    'bite',
    'copione',
    'occhioni-teneri',
    'comete',
    'supplica',
  ],
  'mega-magearna': ['ferroscudo', 'sonicboom', 'marciainpiu', 'psicoraggio'],
};

describe('public/data/pokedex.json data and sprite integrity', () => {
  it('assigns authoritative National Dex numbers to all 14 previously collided/headerless species', () => {
    for (const [speciesId, expectedDex] of Object.entries(
      EXPECTED_CORRECTED_DEX_NUMBERS,
    )) {
      const species = pokedexById.get(speciesId);
      expect(
        species,
        `Expected species "${speciesId}" to exist in pokedex.json`,
      ).toBeDefined();
      expect(
        species?.dexNumber,
        `Expected "${speciesId}" to have dexNumber ${expectedDex}`,
      ).toBe(expectedDex);
    }
  });

  it('covers National Dex numbers 614, 793–799, and 803–806', () => {
    const presentDexNumbers = new Set(pokedex.map((sp) => sp.dexNumber));
    for (const dex of REQUIRED_NATIONAL_DEX_NUMBERS) {
      expect(
        presentDexNumbers.has(dex),
        `Expected National Dex #${dex} to be present in pokedex.json`,
      ).toBe(true);
    }
  });

  it('keeps mega-dampa ID stable with Mega-Drampa display name and drampa-mega sprite resolution', () => {
    const megaDrampa = pokedexById.get('mega-dampa');
    expect(megaDrampa).toBeDefined();
    expect(megaDrampa?.id).toBe('mega-dampa');
    expect(megaDrampa?.name).toBe('Mega-Drampa');
    expect(megaDrampa?.dexNumber).toBe(780);
    expect(pokedexById.has('mega-drampa')).toBe(false);

    const sprite = resolvePokemonSpriteSync(megaDrampa!);
    expect(sprite.baseDexNumber).toBe(780);
    expect(sprite.formSlug).toBe('drampa-mega');
    expect(sprite.needsAsyncLookup).toBe(false);
  });

  it('keeps legacy -tipo IDs stable with clean display names and base sprite resolution', () => {
    const legacyTipoCases = [
      {
        id: 'charmeleon-tipo',
        cleanId: 'charmeleon',
        expectedName: 'Charmeleon',
        expectedDex: 5,
      },
      {
        id: 'kangaskhan-tipo',
        cleanId: 'kangaskhan',
        expectedName: 'Kangaskhan',
        expectedDex: 115,
      },
      {
        id: 'chandelure-tipo',
        cleanId: 'chandelure',
        expectedName: 'Chandelure',
        expectedDex: 609,
      },
    ] as const;

    for (const { id, cleanId, expectedName, expectedDex } of legacyTipoCases) {
      const species = pokedexById.get(id);
      expect(species, `Expected "${id}" to exist in pokedex.json`).toBeDefined();
      expect(species?.id).toBe(id);
      expect(species?.name).toBe(expectedName);
      expect(species?.dexNumber).toBe(expectedDex);
      expect(pokedexById.has(cleanId)).toBe(false);

      const sprite = resolvePokemonSpriteSync(species!);
      expect(sprite.baseDexNumber).toBe(expectedDex);
      expect(sprite.formSlug).toBeNull();
      expect(sprite.needsAsyncLookup).toBe(false);
    }
  });

  it('keeps all species display names free of PDF header bleed tokens and unexpected colons', () => {
    const headerBleedPattern =
      /Tipo:|Abilit[àa]|Categoria|Rango|Stadio|Altezza|Peso|Pok[ée]dex/i;
    const allowedColonIds = new Set(['type-null']);

    const offendingNames: string[] = [];
    for (const sp of pokedex) {
      if (headerBleedPattern.test(sp.name)) {
        offendingNames.push(`${sp.id}:${sp.name}`);
        continue;
      }
      if (sp.name.includes(':') && !allowedColonIds.has(sp.id)) {
        offendingNames.push(`${sp.id}:${sp.name}`);
      }
    }

    expect(offendingNames).toEqual([]);
    expect(pokedexById.get('type-null')?.name).toBe('Type: Null');
  });

  it('has clean zubat.descriptionIt without leading ability text bleed', () => {
    const zubat = pokedexById.get('zubat');
    expect(zubat).toBeDefined();
    expect(zubat?.descriptionIt).not.toMatch(/^Forza Interiore/i);
    expect(zubat?.descriptionIt).toMatch(/^Vive in caverne oscure/);
  });

  it('stores accurate heightM and weightKg dimensions on smoliv', () => {
    const smoliv = pokedexById.get('smoliv');
    expect(smoliv).toBeDefined();
    expect(smoliv?.heightM).toBe(0.3);
    expect(smoliv?.weightKg).toBe(6.5);
  });

  it('stores canonical Corebook weightKg on all 13 repaired heavy species and heightM on eternatus-poison-dragon-2', () => {
    const expectedRepairedWeights: Readonly<Record<string, number>> = {
      steelix: 400.0,
      'mega-steelix': 740.0,
      wailord: 398.0,
      kyogre: 352.0,
      archeokyogre: 430.0,
      groudon: 950.0,
      archeogroudon: 999.7,
      regigigas: 420.0,
      cosmoem: 999.9,
      'uc-04-propulsus': 999.9,
      copperajah: 650.0,
      grandizanne: 320.0,
      'eternatus-poison-dragon-2': 999.9,
    };

    for (const [speciesId, expectedWeightKg] of Object.entries(
      expectedRepairedWeights,
    )) {
      const species = pokedexById.get(speciesId);
      expect(
        species,
        `Expected species "${speciesId}" to exist in pokedex.json`,
      ).toBeDefined();
      expect(species?.id).toBe(speciesId);
      expect(
        species?.weightKg,
        `Expected "${speciesId}" to have weightKg ${expectedWeightKg}`,
      ).toBe(expectedWeightKg);
    }

    const eternamax = pokedexById.get('eternatus-poison-dragon-2');
    expect(eternamax?.heightM).toBe(100.0);
    expect(eternamax?.weightKg).toBe(999.9);

    // Keep all 22 genuinely light 10.0 kg species unchanged
    const weight10Species = pokedex.filter((sp) => sp.weightKg === 10.0);
    expect(weight10Species).toHaveLength(22);
    expect(pokedexById.get('metapod')?.weightKg).toBe(10.0);
    expect(pokedexById.get('vulpix')?.weightKg).toBe(10.0);
    expect(pokedexById.get('magikarp')?.weightKg).toBe(10.0);
  });

  it('prevents tall species from storing fallback weightKg 10.0 and forbids unknown dimension placeholders in descriptionIt', () => {
    const tallFallbackOffenders = pokedex
      .filter((sp) => sp.heightM >= 2.0 && sp.weightKg === 10.0)
      .map((sp) => `${sp.id}(heightM=${sp.heightM},weightKg=${sp.weightKg})`);
    expect(tallFallbackOffenders).toEqual([]);

    const unknownDimensionPlaceholderOffenders = pokedex
      .filter((sp) => /\?\?\?kg|\?\?\?\s*lbs/i.test(sp.descriptionIt))
      .map((sp) => sp.id);
    expect(unknownDimensionPlaceholderOffenders).toEqual([]);
  });

  it('marks all Mega forms (including mega-zygarde) as evolutiveStage Final', () => {
    const megaForms = pokedex.filter((sp) => sp.id.startsWith('mega-'));
    expect(megaForms.length).toBeGreaterThanOrEqual(93);

    const megaZygarde = pokedexById.get('mega-zygarde');
    expect(megaZygarde).toBeDefined();
    expect(megaZygarde?.evolutiveStage).toBe('Final');

    const nonFinalMegas = megaForms.filter(
      (sp) => sp.evolutiveStage !== 'Final',
    );
    expect(
      nonFinalMegas.map((sp) => `${sp.id}:${sp.evolutiveStage}`),
    ).toEqual([]);
  });

  it('maintains ability referential integrity with an explicit allowlist for unreferenced abilities', () => {
    const referencedAbilityIds = new Set<string>();
    for (const sp of pokedex) {
      for (const abId of sp.abilities) {
        expect(
          abilitiesById.has(abId),
          `Species "${sp.id}" references unknown ability "${abId}"`,
        ).toBe(true);
        referencedAbilityIds.add(abId);
      }
    }

    const unreferencedAbilities = abilities
      .filter((ab) => !referencedAbilityIds.has(ab.id))
      .map((ab) => ab.id)
      .toSorted();

    expect(unreferencedAbilities).toEqual(
      [...ALLOWED_UNREFERENCED_ABILITY_IDS].toSorted(),
    );
    expect(pokedexById.get('mega-lucario-z')?.abilities).toEqual(['ondascudo']);
  });

  it('includes Standard-rank learnset entries and keeps Champion moves restricted to Champion-suggested species', () => {
    let standardEntryCount = 0;
    let speciesWithStandardCount = 0;
    let championEntryCount = 0;
    const championSuggestedWithChampionMoves: string[] = [];
    const invalidChampionAssignments: string[] = [];

    for (const sp of pokedex) {
      let hasStandard = false;
      let hasChampion = false;
      for (const entry of sp.learnset) {
        if (entry.rank === 'standard') {
          standardEntryCount += 1;
          hasStandard = true;
        } else if (entry.rank === 'champion') {
          championEntryCount += 1;
          hasChampion = true;
          if (sp.suggestedRank !== 'champion') {
            invalidChampionAssignments.push(`${sp.id}:${entry.moveId}`);
          }
        }
      }
      if (hasStandard) {
        speciesWithStandardCount += 1;
      }
      if (sp.suggestedRank === 'champion' && hasChampion) {
        championSuggestedWithChampionMoves.push(sp.id);
      }
    }

    expect(standardEntryCount).toBe(5205);
    expect(speciesWithStandardCount).toBe(1094);
    expect(invalidChampionAssignments).toEqual([]);
    expect(championEntryCount).toBe(279);
    expect(championSuggestedWithChampionMoves).toHaveLength(11);
  });

  it('assigns expected golden Standard moves and zero Champion moves on key non-Champion species', () => {
    for (const [speciesId, expectedMoves] of Object.entries(
      GOLDEN_STANDARD_MOVES,
    )) {
      const species = pokedexById.get(speciesId);
      expect(
        species,
        `Expected species "${speciesId}" to exist in pokedex.json`,
      ).toBeDefined();

      const standardMoves = species!.learnset
        .filter((entry) => entry.rank === 'standard')
        .map((entry) => entry.moveId);
      const championMoves = species!.learnset
        .filter((entry) => entry.rank === 'champion')
        .map((entry) => entry.moveId);

      expect(
        standardMoves,
        `Expected "${speciesId}" Standard learnset moves to match`,
      ).toEqual([...expectedMoves]);
      expect(
        championMoves,
        `Expected "${speciesId}" to have no Champion learnset moves`,
      ).toEqual([]);
    }
  });

  it('keeps all species descriptions free of PDF column bleed, ability prefixes, unknown weight lines, and orphaned lowercase fragments', () => {
    const columnBleedPattern =
      /Stadio Evolutiv|Tempo di Evoluzione|Evolve con|Evolve tramite|Evolve per|Evolves by|\?\?\?kg|\?\?\?\s*lbs/i;
    const noDataLowercasePattern =
      /Il Pokédex non contiene dati\.\s+[a-zàèéìòù]/;

    const bleedOffenders: string[] = [];
    const abilityPrefixOffenders: string[] = [];
    const lowercaseFragmentOffenders: string[] = [];

    for (const sp of pokedex) {
      const desc = sp.descriptionIt;
      if (columnBleedPattern.test(desc)) {
        bleedOffenders.push(sp.id);
      }
      if (noDataLowercasePattern.test(desc)) {
        lowercaseFragmentOffenders.push(sp.id);
      }
      for (const abId of sp.abilities) {
        const abName = abilitiesById.get(abId)?.nameIt;
        if (!abName) {
          continue;
        }
        const escaped = abName.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`^${escaped}(?:\\s+|$)`, 'i').test(desc)) {
          abilityPrefixOffenders.push(`${sp.id}:${abName}`);
        }
      }
    }

    expect(bleedOffenders).toEqual([]);
    expect(abilityPrefixOffenders).toEqual([]);
    expect(lowercaseFragmentOffenders).toEqual([]);

    expect(pokedexById.get('tentacruel')?.descriptionIt).toContain('tentacoli');
    expect(pokedexById.get('tinkatuff')?.descriptionIt).toContain('costruzione');
    expect(pokedexById.get('surskit')?.descriptionIt).toContain('città');
    expect(pokedexById.get('carvanha')?.descriptionIt).toContain('assalita');
    expect(pokedexById.get('riolu')?.descriptionIt).toContain('in grado');
    expect(pokedexById.get('oshawott')?.descriptionIt).toContain('strumento');
    expect(pokedexById.get('purrloin')?.descriptionIt).toContain('divertimento');
    expect(pokedexById.get('eternatus-poison-dragon-2')?.descriptionIt).toMatch(
      /^Il Pokédex non contiene dati\. Alcuni indizi/,
    );
    expect(pokedexById.get('zapdos-galar')?.descriptionIt).toBe(
      'Il Pokédex non contiene dati. Alcuni parlano di aver sentito un boato assordante prima di essere travolti.',
    );
    expect(pokedexById.get('cellula-di-zygarde')?.descriptionIt).toBe(
      'Il Pokédex non contiene dati. Si uniscono in gran numero per dare forma e potenza',
    );
  });

  it('marks metagross and greninja-morfosintonia as evolutiveStage Final', () => {
    const metagross = pokedexById.get('metagross');
    expect(metagross).toBeDefined();
    expect(metagross?.evolutiveStage).toBe('Final');
    expect(metagross?.evolutionInfoIt).toBe('Stadio Evolutivo: Finale.');

    const ashGreninja = pokedexById.get('greninja-morfosintonia');
    expect(ashGreninja).toBeDefined();
    expect(ashGreninja?.evolutiveStage).toBe('Final');
  });

  it('preserves complete Italian evolution requirements across all previously truncated species', () => {
    const truncatedEvolutionPattern =
      /(?:tenendo(?:\s+un)?|Solo se|Bacca ed|Evolve con:?)\s*\.?$/i;

    const truncatedOffenders = pokedex
      .filter((sp) => truncatedEvolutionPattern.test(sp.evolutionInfoIt))
      .map((sp) => `${sp.id}:${sp.evolutionInfoIt}`);
    expect(truncatedOffenders).toEqual([]);

    const tradeItemSpecies = [
      'onix',
      'rhydon',
      'electabuzz',
      'magmar',
      'porygon-2',
      'dusclops',
      'clamperl',
      'spritzee',
      'swirlix',
    ] as const;

    for (const speciesId of tradeItemSpecies) {
      const species = pokedexById.get(speciesId);
      expect(species, `Expected "${speciesId}" to exist`).toBeDefined();
      expect(species?.evolutionInfoIt).toContain(
        'Evolve con: Scambio tenendo un Oggetto.',
      );
    }

    expect(pokedexById.get('milcery')?.evolutionInfoIt).toBe(
      "Stadio Evolutivo: Base. Evolve con l'oggetto: Bacca ed una Frusta.",
    );
    expect(pokedexById.get('combee')?.evolutionInfoIt).toBe(
      'Stadio Evolutivo: Base. Tempo di Evoluzione: Lento. Solo se Femmina.',
    );
    expect(pokedexById.get('salandit')?.evolutionInfoIt).toBe(
      'Stadio Evolutivo: Base. Tempo di Evoluzione: Medio. Solo se Femmina.',
    );
  });

  it('normalizes residual English evolution tokens to Italian Corebook v3.0 wording', () => {
    const englishEvolutionPattern =
      /\b(?:First|Second|Final)\b|Sun Stone|Leaf\/Sun Stone|Thunder Stone|Evolve con a\b/i;

    const englishOffenders = pokedex
      .filter((sp) => englishEvolutionPattern.test(sp.evolutionInfoIt))
      .map((sp) => `${sp.id}:${sp.evolutionInfoIt}`);
    expect(englishOffenders).toEqual([]);

    const expectedItalianEvolutions: Readonly<Record<string, string>> = {
      pikachu: 'Stadio Evolutivo: Intermedio. Evolve con: Pietratuono.',
      gloom:
        'Stadio Evolutivo: Intermedio. Evolve con: Pietrafoglia/Pietrasolare.',
      sunkern: 'Stadio Evolutivo: Base. Evolve con: Pietrasolare.',
      aggron: 'Stadio Evolutivo: Finale.',
      skeledirge: 'Stadio Evolutivo: Finale.',
      floragato:
        'Stadio Evolutivo: Intermedio. Tempo di Evoluzione: Medio.',
      dolliv: 'Stadio Evolutivo: Intermedio. Tempo di Evoluzione: Rapido.',
      poltchageist: 'Stadio Evolutivo: Base. Tempo di Evoluzione: Medio.',
    };

    for (const [speciesId, expectedEvolution] of Object.entries(
      expectedItalianEvolutions,
    )) {
      expect(pokedexById.get(speciesId)?.evolutionInfoIt).toBe(
        expectedEvolution,
      );
    }
  });
});
