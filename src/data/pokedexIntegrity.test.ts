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
 * Valid Corebook abilities currently defined in `public/data/abilities.json`
 * without a species reference in `public/data/pokedex.json`, explicitly
 * allowlisted until Corebook species ownership is confirmed.
 */
const ALLOWED_UNREFERENCED_ABILITY_IDS: readonly string[] = ['ondascudo'];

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
});
