import { describe, expect, it } from 'vitest';
import abilitiesData from '../../public/data/abilities.json';
import enAbilitiesData from '../../public/data/en/abilities.json';
import pokedexData from '../../public/data/pokedex.json';
import type { AbilityData, PokemonSpecies } from '../types';

const abilities = abilitiesData as unknown as AbilityData[];
const enAbilities = enAbilitiesData as Readonly<
  Record<string, { name: string; description: string; effect: string }>
>;
const pokedex = pokedexData as unknown as PokemonSpecies[];

const abilitiesById = new Map<string, AbilityData>(
  abilities.map((ab) => [ab.id, ab]),
);

const PREVIOUSLY_UNSPLIT_ABILITY_IDS = [
  'accendilotta',
  'torrent',
  'aiutinsetto',
  'bolladacqua',
  'forzabruta',
  'magidifesa',
  'multitipo',
  'piroturbina',
  'prestigiatore',
  'silicoforza',
  'sincrodanza',
  'supercambio',
  'teravolt',
  'vento-propizio',
  'vigore',
] as const;

const REPAIRED_ABILITY_IDS = [
  ...PREVIOUSLY_UNSPLIT_ABILITY_IDS,
  'corposgargiante',
  'anima-errante',
  'aura-guard',
  'ondascudo',
  'alternacura',
  'frangiaura',
  'zeroformazione',
  'indagine',
  'colpolesto',
  'termoscambio',
  'nullodifesa',
  'solidroccia',
  'fumochiaro',
  'splendicute',
] as const;

const ENGLISH_PROSE_PATTERN =
  /\b(?:This Pokémon|The Pokémon|At the end of the Round|Roll \d+ Chance Dice|Anyone emitting|Status Ailment|Damage Pool|Non-Ranged Physical Moves|It may confiscate)\b/i;

const CLOSING_BANNER_PATTERN =
  /(?:E questo conclude la sezione|dedicata all['’]Abilit[àa]dex!?)/i;

const PLACEHOLDER_CITATION_PATTERN = /scheda Pokédex.*pag\.\s*\d+/i;

describe('public/data/abilities.json Italian text and referential integrity', () => {
  it('preserves all 314 ability entries and stable legacy IDs aligned with en/abilities.json and pokedex.json', () => {
    expect(abilities).toHaveLength(314);

    const uniqueIds = new Set(abilities.map((ab) => ab.id));
    expect(uniqueIds.size).toBe(314);

    for (const id of [...REPAIRED_ABILITY_IDS, 'scendineve']) {
      expect(
        abilitiesById.has(id),
        `Expected ability "${id}" to remain present in abilities.json`,
      ).toBe(true);
    }

    const enIds = Object.keys(enAbilities).toSorted();
    const itIds = abilities.map((ab) => ab.id).toSorted();
    expect(itIds).toEqual(enIds);

    for (const sp of pokedex) {
      for (const abId of sp.abilities) {
        expect(
          abilitiesById.has(abId),
          `Species "${sp.id}" references missing ability "${abId}"`,
        ).toBe(true);
      }
    }
  });

  it('never duplicates descriptionIt and effectIt on any ability', () => {
    const identicalOffenders = abilities
      .filter((ab) => ab.descriptionIt.trim() === ab.effectIt.trim())
      .map((ab) => ab.id);

    expect(identicalOffenders).toEqual([]);

    for (const ab of abilities) {
      expect(ab.descriptionIt.trim().length).toBeGreaterThan(0);
      expect(ab.effectIt.trim().length).toBeGreaterThan(0);
    }
  });

  it('never shares the same descriptionIt across two distinct abilities', () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];

    for (const ab of abilities) {
      const normalized = ab.descriptionIt.trim().toLowerCase();
      const existing = seen.get(normalized);
      if (existing) {
        duplicates.push(`${existing} === ${ab.id}`);
      } else {
        seen.set(normalized, ab.id);
      }
    }

    expect(duplicates).toEqual([]);
  });

  it('splits flavor descriptions from mechanical rules on all 15 previously unsplit abilities and fixes Ventoincoda', () => {
    for (const id of PREVIOUSLY_UNSPLIT_ABILITY_IDS) {
      const ab = abilitiesById.get(id);
      expect(ab, `Expected ability "${id}" to exist`).toBeDefined();
      expect(ab!.descriptionIt).not.toBe(ab!.effectIt);
      expect(ab!.effectIt.startsWith(ab!.descriptionIt)).toBe(false);
    }

    const ventoPropizio = abilitiesById.get('vento-propizio')!;
    expect(ventoPropizio.descriptionIt).toBe(
      'Questo Pokémon può librarsi in cielo, che ci sia una brezza leggera o una tempesta furiosa: un vero maestro del cielo.',
    );
    expect(ventoPropizio.effectIt).toContain('Ventoincoda');
    expect(ventoPropizio.effectIt).not.toContain('Venotincoda');
  });

  it('stores clean Italian text on corposgargiante, anima-errante, aura-guard, alternacura, and frangiaura', () => {
    const agonismo = abilitiesById.get('agonismo')!;
    const corposgargiante = abilitiesById.get('corposgargiante')!;
    expect(corposgargiante.descriptionIt).not.toBe(agonismo.descriptionIt);
    expect(corposgargiante.descriptionIt).toContain('squame');

    const animaErrante = abilitiesById.get('anima-errante')!;
    expect(animaErrante.descriptionIt).toMatch(/^Il Pokémon è uno spettro errante/);
    expect(animaErrante.descriptionIt).not.toMatch(/^Quando colpisce/);
    expect(animaErrante.effectIt).toContain('non possono essere scambiate');
    expect(animaErrante.effectIt).not.toMatch(/\bno possono\b/i);

    const ondascudo = abilitiesById.get('ondascudo')!;
    const auraGuard = abilitiesById.get('aura-guard')!;
    expect(auraGuard.nameIt).toBe('Ondascudo');
    expect(auraGuard.effectIt).toBe(ondascudo.effectIt);
    expect(auraGuard.effectIt).toBe(
      'Riduci di 2 i Danni inflitti a questo Pokémon da tutte le Mosse Fisiche da Mischia.',
    );
    expect(auraGuard.descriptionIt).not.toBe(ondascudo.descriptionIt);
    expect(PLACEHOLDER_CITATION_PATTERN.test(auraGuard.effectIt)).toBe(false);

    const alternacura = abilitiesById.get('alternacura')!;
    expect(ENGLISH_PROSE_PATTERN.test(alternacura.descriptionIt)).toBe(false);
    expect(ENGLISH_PROSE_PATTERN.test(alternacura.effectIt)).toBe(false);
    expect(alternacura.effectIt).toContain('Dadi Opportunità');

    const frangiaura = abilitiesById.get('frangiaura')!;
    expect(ENGLISH_PROSE_PATTERN.test(frangiaura.descriptionIt)).toBe(false);
    expect(frangiaura.descriptionIt).toContain('aura');
  });

  it('repairs all 10 Italian text and formatting defects across zeroformazione, indagine, colpolesto, magidifesa, termoscambio, nullodifesa, solidroccia, fumochiaro, and splendicute', () => {
    const zeroformazione = abilitiesById.get('zeroformazione')!;
    expect(zeroformazione.effectIt).toMatch(/Abilità Unica\.$/);
    expect(CLOSING_BANNER_PATTERN.test(zeroformazione.effectIt)).toBe(false);

    const indagine = abilitiesById.get('indagine')!;
    expect(indagine.descriptionIt).not.toContain('It may confiscate');
    expect(indagine.descriptionIt).toContain('confiscarne');
    expect(indagine.effectIt).toContain('dai suoi Avversari');
    expect(indagine.effectIt).not.toContain('da suo Avversari');
    expect(indagine.effectIt).toContain('alcuno Strumento Tenuto');
    expect(indagine.effectIt).not.toContain('alcun Strumento Tenuto');

    const colpolesto = abilitiesById.get('colpolesto')!;
    expect(colpolesto.effectIt).toContain('pareggio');
    expect(colpolesto.effectIt).not.toContain('paregglio');

    const magidifesa = abilitiesById.get('magidifesa')!;
    expect(magidifesa.effectIt).toContain('infliggono');
    expect(magidifesa.effectIt).not.toContain('infiggono');

    const termoscambio = abilitiesById.get('termoscambio')!;
    expect(termoscambio.effectIt).toContain('alle Bruciature');
    expect(termoscambio.effectIt).not.toContain('alle Bruciatura');

    const nullodifesa = abilitiesById.get('nullodifesa')!;
    expect(nullodifesa.descriptionIt).toMatch(/avversari\.$/);

    const solidroccia = abilitiesById.get('solidroccia')!;
    expect(solidroccia.effectIt).toContain('Estremamente Efficace,');
    expect(solidroccia.effectIt).not.toMatch(/\s+,/);

    const fumochiaro = abilitiesById.get('fumochiaro')!;
    expect(fumochiaro.effectIt).not.toMatch(/\bPokemon\b/);
    expect(fumochiaro.effectIt).toContain('Altri Pokémon');

    const splendicute = abilitiesById.get('splendicute')!;
    expect(splendicute.effectIt).not.toMatch(/\bPokemon\b/);
    expect(splendicute.effectIt).toContain('contro questo Pokémon');
  });

  it('keeps the entire catalog free of English prose, closing banners, placeholder page citations, stray prefixes, and repaired typos', () => {
    const offenders: string[] = [];
    const typoChecks: readonly [RegExp, string][] = [
      [/\bVenotincoda\b/, 'Venotincoda'],
      [/\bno possono\b/i, 'no-possono'],
      [/\bparegglio\b/i, 'paregglio'],
      [/\binfiggono\b/i, 'infiggono'],
      [/\balle Bruciatura\b/i, 'alle-Bruciatura'],
      [/\bda suo Avversari\b/i, 'da-suo-Avversari'],
      [/\balcun Strumento\b/i, 'alcun-Strumento'],
      [/\bPokemon\b/, 'unaccented-Pokemon'],
      [/\s+,/, 'space-before-comma'],
    ];

    for (const ab of abilities) {
      if (ENGLISH_PROSE_PATTERN.test(ab.descriptionIt)) {
        offenders.push(`${ab.id}:descriptionIt:english`);
      }
      if (ENGLISH_PROSE_PATTERN.test(ab.effectIt)) {
        offenders.push(`${ab.id}:effectIt:english`);
      }
      if (CLOSING_BANNER_PATTERN.test(ab.descriptionIt)) {
        offenders.push(`${ab.id}:descriptionIt:closing-banner`);
      }
      if (CLOSING_BANNER_PATTERN.test(ab.effectIt)) {
        offenders.push(`${ab.id}:effectIt:closing-banner`);
      }
      if (PLACEHOLDER_CITATION_PATTERN.test(ab.effectIt)) {
        offenders.push(`${ab.id}:effectIt:placeholder`);
      }
      if (/^Quando colpisce\s+Il Pokémon\b/.test(ab.descriptionIt)) {
        offenders.push(`${ab.id}:descriptionIt:stray-prefix`);
      }
      for (const [pattern, label] of typoChecks) {
        if (pattern.test(ab.descriptionIt) || pattern.test(ab.effectIt)) {
          offenders.push(`${ab.id}:typo:${label}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('leaves scendineve untouched', () => {
    const scendineve = abilitiesById.get('scendineve');
    expect(scendineve).toBeDefined();
    expect(scendineve?.descriptionIt).toBe(
      'Il Pokémon è in grado di richiamare una bufera a proprio piacimento. La Neve ricoprirà il campo di lotta e schegge di ghiaccio cadranno dal cielo.',
    );
    expect(scendineve?.effectIt).toBe(
      'Mentre il Meteo Bufera/Neve è attivo, questo Pokémon può usare la Manovra di Schivata fino a 5 volte per Round. Inoltre, è immune al Danno causato dalla Bufera/Neve.',
    );
  });
});
