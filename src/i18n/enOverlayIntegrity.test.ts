import { describe, expect, it } from 'vitest';
import baseAbilitiesJson from '../../public/data/abilities.json';
import baseItemsJson from '../../public/data/items.json';
import baseMovesJson from '../../public/data/moves.json';
import basePokedexJson from '../../public/data/pokedex.json';
import enAbilitiesJson from '../../public/data/en/abilities.json';
import enItemsJson from '../../public/data/en/items.json';
import enMovesJson from '../../public/data/en/moves.json';
import enPokedexJson from '../../public/data/en/pokedex.json';
import type {
  AbilityEnOverlayEntry,
  GameDataEnOverlay,
  ItemEnOverlayEntry,
  MoveEnOverlayEntry,
  SpeciesEnOverlayEntry,
} from './dataOverlay';
import {
  getLocalizedAbilityEffect,
  getLocalizedAbilityName,
  getLocalizedItemDescription,
  getLocalizedItemEffect,
  getLocalizedItemName,
  getLocalizedMoveEffect,
  getLocalizedMoveName,
  getLocalizedSpeciesDescription,
  getLocalizedSpeciesEvolutionInfo,
  getLocalizedSpeciesName,
} from './gameData';

interface BaseEntry {
  id: string;
  name?: string;
  nameIt?: string;
  effectIt?: string;
  descriptionIt?: string;
  evolutionInfoIt?: string;
}

const baseAbilities = baseAbilitiesJson as BaseEntry[];
const baseMoves = baseMovesJson as BaseEntry[];
const baseItems = baseItemsJson as BaseEntry[];
const basePokedex = basePokedexJson as BaseEntry[];

const enAbilities = enAbilitiesJson as Record<string, AbilityEnOverlayEntry>;
const enMoves = enMovesJson as Record<string, MoveEnOverlayEntry>;
const enItems = enItemsJson as Record<string, ItemEnOverlayEntry>;
const enPokedex = enPokedexJson as Record<string, SpeciesEnOverlayEntry>;

const realOverlay: GameDataEnOverlay = {
  abilities: enAbilities,
  moves: enMoves,
  items: enItems,
  species: enPokedex,
};

const EXPECTED_COUNTS = {
  abilities: 314,
  moves: 852,
  items: 160,
  pokedex: 1239,
} as const;

const PDF_LAYOUT_MARKERS = [
  'Type:',
  'Category:',
  'Damage Pool:',
  'Added Effect:',
  'Move Description',
] as const;

const POKEDEX_LAYOUT_MARKERS = [
  'HEIGHT',
  'WEIGHT',
  'Type:',
  'STRENGTH',
  'DEXTERITY',
] as const;

function diffIds(base: BaseEntry[], overlay: Record<string, unknown>) {
  const baseIds = new Set(base.map((entry) => entry.id));
  const overlayIds = new Set(Object.keys(overlay));
  const missing = [...baseIds].filter((id) => !overlayIds.has(id));
  const orphans = [...overlayIds].filter((id) => !baseIds.has(id));
  return { baseCount: baseIds.size, overlayCount: overlayIds.size, missing, orphans };
}

function findNonEmptyViolations(
  overlay: Record<string, Record<string, unknown>>,
  requiredFields: readonly string[],
): string[] {
  const issues: string[] = [];
  for (const [id, entry] of Object.entries(overlay)) {
    for (const field of requiredFields) {
      const value = entry[field];
      if (typeof value !== 'string' || value.trim().length === 0) {
        issues.push(`${id}.${field}`);
      }
    }
  }
  return issues;
}

describe('EN Corebook 3.0 data overlay integrity', () => {
  it('maintains 1:1 key parity with zero orphan or missing keys', () => {
    const datasets = [
      ['abilities', baseAbilities, enAbilities, EXPECTED_COUNTS.abilities],
      ['moves', baseMoves, enMoves, EXPECTED_COUNTS.moves],
      ['items', baseItems, enItems, EXPECTED_COUNTS.items],
      ['pokedex', basePokedex, enPokedex, EXPECTED_COUNTS.pokedex],
    ] as const;

    for (const [name, base, overlay, expectedCount] of datasets) {
      const { baseCount, overlayCount, missing, orphans } = diffIds(base, overlay);
      expect(baseCount, `${name} base dataset count`).toBe(expectedCount);
      expect(overlayCount, `${name} EN overlay count`).toBe(expectedCount);
      expect(missing, `${name} missing EN keys`).toEqual([]);
      expect(orphans, `${name} orphan EN keys`).toEqual([]);
    }
  });

  it('has non-empty required fields and no PDF layout artifacts in abilities', () => {
    expect(
      findNonEmptyViolations(
        enAbilities as Record<string, Record<string, unknown>>,
        ['name', 'description', 'effect'],
      ),
    ).toEqual([]);

    const markerHits: string[] = [];
    for (const [id, entry] of Object.entries(enAbilities)) {
      for (const field of ['name', 'description', 'effect'] as const) {
        const text = entry[field] ?? '';
        for (const marker of PDF_LAYOUT_MARKERS) {
          if (text.includes(marker)) {
            markerHits.push(`${id}.${field} contains "${marker}"`);
          }
        }
      }
    }
    expect(markerHits).toEqual([]);
  });

  it('has non-empty required fields and no PDF layout artifacts in moves', () => {
    expect(
      findNonEmptyViolations(
        enMoves as Record<string, Record<string, unknown>>,
        ['name', 'effect'],
      ),
    ).toEqual([]);

    const markerHits: string[] = [];
    for (const [id, entry] of Object.entries(enMoves)) {
      for (const field of ['name', 'effect', 'description'] as const) {
        const text = entry[field] ?? '';
        for (const marker of PDF_LAYOUT_MARKERS) {
          if (text.includes(marker)) {
            markerHits.push(`${id}.${field} contains "${marker}"`);
          }
        }
      }
    }
    expect(markerHits).toEqual([]);
  });

  it('has non-empty required fields in items', () => {
    expect(
      findNonEmptyViolations(
        enItems as Record<string, Record<string, unknown>>,
        ['name', 'effect'],
      ),
    ).toEqual([]);
  });

  it('has clean, non-empty dexEntry and evolutionInfo in pokedex without layout artifacts', () => {
    expect(
      findNonEmptyViolations(
        enPokedex as Record<string, Record<string, unknown>>,
        ['dexEntry', 'evolutionInfo'],
      ),
    ).toEqual([]);

    const issues: string[] = [];
    for (const [id, entry] of Object.entries(enPokedex)) {
      for (const field of ['dexEntry', 'evolutionInfo'] as const) {
        const text = entry[field] ?? '';
        // Ignore the literal Pokémon name "Type: Null" inside prose.
        const sanitized = text.replaceAll('Type: Null', '');
        for (const marker of POKEDEX_LAYOUT_MARKERS) {
          if (sanitized.includes(marker)) {
            issues.push(`${id}.${field} contains "${marker}"`);
          }
        }
        if (/ {2,}/.test(text)) {
          issues.push(`${id}.${field} contains double spaces`);
        }
        if (/^\s/.test(text)) {
          issues.push(`${id}.${field} has leading whitespace`);
        }
      }
    }
    expect(issues).toEqual([]);
  });

  it('contains zero ASCII control characters across all EN overlays', () => {
    const hasControlChar = (text: string): boolean => {
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (
          (code >= 0x00 && code <= 0x08) ||
          code === 0x0b ||
          code === 0x0c ||
          (code >= 0x0e && code <= 0x1f) ||
          code === 0x7f
        ) {
          return true;
        }
      }
      return false;
    };
    const datasets = [
      ['abilities', enAbilities],
      ['moves', enMoves],
      ['items', enItems],
      ['pokedex', enPokedex],
    ] as const;

    const hits: string[] = [];
    for (const [name, overlay] of datasets) {
      for (const [id, entry] of Object.entries(overlay)) {
        for (const [field, value] of Object.entries(entry)) {
          if (typeof value === 'string' && hasControlChar(value)) {
            hits.push(`${name}.${id}.${field}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('integrates with gameData pure localization helpers for EN and preserves IT', () => {
    const flameBodyBase = baseAbilities.find((a) => a.id === 'corpodifuoco');
    const knockOffBase = baseMoves.find((m) => m.id === 'privazione');
    const sitrusBerryBase = baseItems.find((i) => i.id === 'baccacedro');
    const greatTuskBase = basePokedex.find((p) => p.id === 'grandizanne');
    const bulbasaurBase = basePokedex.find((p) => p.id === 'bulbasaur');

    expect(flameBodyBase).toBeDefined();
    expect(knockOffBase).toBeDefined();
    expect(sitrusBerryBase).toBeDefined();
    expect(greatTuskBase).toBeDefined();
    expect(bulbasaurBase).toBeDefined();

    // Abilities
    expect(
      getLocalizedAbilityName(
        { id: 'corpodifuoco', name: flameBodyBase!.name ?? '', nameIt: flameBodyBase!.nameIt ?? '' },
        'en',
        realOverlay,
      ),
    ).toBe('Flame Body');
    expect(
      getLocalizedAbilityEffect(
        {
          id: 'corpodifuoco',
          name: flameBodyBase!.name ?? '',
          nameIt: flameBodyBase!.nameIt ?? '',
          effectIt: flameBodyBase!.effectIt,
          descriptionIt: flameBodyBase!.descriptionIt,
        },
        'en',
        realOverlay,
      ),
    ).toContain('Non-Ranged Physical Move');
    expect(
      getLocalizedAbilityName(
        { id: 'corpodifuoco', name: flameBodyBase!.name ?? '', nameIt: flameBodyBase!.nameIt ?? '' },
        'it',
        realOverlay,
      ),
    ).toBe(flameBodyBase!.nameIt ?? flameBodyBase!.name);

    // Moves
    expect(
      getLocalizedMoveName(
        { id: 'privazione', name: knockOffBase!.name ?? '', nameIt: knockOffBase!.nameIt ?? '' },
        'en',
        realOverlay,
      ),
    ).toBe('Knock Off');
    expect(
      getLocalizedMoveEffect(
        {
          id: 'privazione',
          name: knockOffBase!.name ?? '',
          nameIt: knockOffBase!.nameIt ?? '',
          effectIt: knockOffBase!.effectIt,
        },
        'en',
        realOverlay,
      ),
    ).toContain('Held Item');
    expect(
      getLocalizedMoveName(
        { id: 'privazione', name: knockOffBase!.name ?? '', nameIt: knockOffBase!.nameIt ?? '' },
        'it',
        realOverlay,
      ),
    ).toBe(knockOffBase!.nameIt ?? knockOffBase!.name);

    // Items
    expect(
      getLocalizedItemName(
        { id: 'baccacedro', nameIt: sitrusBerryBase!.nameIt ?? '' },
        'en',
        realOverlay,
      ),
    ).toBe('Sitrus Berry');
    expect(
      getLocalizedItemEffect(
        {
          id: 'baccacedro',
          nameIt: sitrusBerryBase!.nameIt ?? '',
          effectIt: sitrusBerryBase!.effectIt,
          descriptionIt: sitrusBerryBase!.descriptionIt,
        },
        'en',
        realOverlay,
      ),
    ).toContain('Heal 3 Damage');
    expect(
      getLocalizedItemDescription(
        {
          id: 'baccacedro',
          nameIt: sitrusBerryBase!.nameIt ?? '',
          descriptionIt: sitrusBerryBase!.descriptionIt,
        },
        'en',
        realOverlay,
      ),
    ).toContain('Oran family');
    expect(
      getLocalizedItemName(
        { id: 'baccacedro', nameIt: sitrusBerryBase!.nameIt ?? '' },
        'it',
        realOverlay,
      ),
    ).toBe(sitrusBerryBase!.nameIt);

    // Pokédex
    expect(
      getLocalizedSpeciesName(
        { id: 'grandizanne', name: greatTuskBase!.name ?? '', nameIt: greatTuskBase!.nameIt },
        'en',
        realOverlay,
      ),
    ).toBe('Great Tusk');
    expect(
      getLocalizedSpeciesName(
        { id: 'grandizanne', name: greatTuskBase!.name ?? '', nameIt: greatTuskBase!.nameIt },
        'it',
        realOverlay,
      ),
    ).toBe(greatTuskBase!.nameIt ?? greatTuskBase!.name);
    expect(
      getLocalizedSpeciesDescription(
        {
          id: 'bulbasaur',
          name: bulbasaurBase!.name ?? 'Bulbasaur',
          descriptionIt: bulbasaurBase!.descriptionIt,
        },
        'en',
        realOverlay,
      ),
    ).toContain('carries a seed on its back');
    expect(
      getLocalizedSpeciesEvolutionInfo(
        {
          id: 'bulbasaur',
          name: bulbasaurBase!.name ?? 'Bulbasaur',
          evolutionInfoIt: bulbasaurBase!.evolutionInfoIt,
        },
        'en',
        realOverlay,
      ),
    ).toBe('Evolutive Stage: First. Evolution Time: Medium.');
    expect(
      getLocalizedSpeciesDescription(
        {
          id: 'bulbasaur',
          name: bulbasaurBase!.name ?? 'Bulbasaur',
          descriptionIt: bulbasaurBase!.descriptionIt,
        },
        'it',
        realOverlay,
      ),
    ).toBe(bulbasaurBase!.descriptionIt ?? '');
    expect(
      getLocalizedSpeciesEvolutionInfo(
        {
          id: 'bulbasaur',
          name: bulbasaurBase!.name ?? 'Bulbasaur',
          evolutionInfoIt: bulbasaurBase!.evolutionInfoIt,
        },
        'it',
        realOverlay,
      ),
    ).toBe(bulbasaurBase!.evolutionInfoIt ?? '');
  });
});
