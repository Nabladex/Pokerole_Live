import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

import {
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  normalizeTrainer,
} from '../engine';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ExtendedCheckState,
  MasterSkillCheckRequest,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import { SkillCheckDialog } from './SkillCheckDialog';
import {
  computeOpposedSidePoolPreview,
  computePrefillTokenUpdate,
  resolvePrefillSelection,
} from './skillCheckHelpers';

function getSelectedOptionValue(html: string, selectId: string): string | null {
  const selectRe = new RegExp(
    `<select[^>]*id="${selectId}"[^>]*>([\\s\\S]*?)<\\/select>`,
  );
  const selectMatch = html.match(selectRe);
  if (!selectMatch) return null;
  const optionMatch = selectMatch[1].match(
    /<option[^>]*value="([^"]+)"[^>]*selected(?:="")?[^>]*>/,
  );
  return optionMatch ? optionMatch[1] : null;
}

function isAttachToExtendedChecked(html: string): boolean | null {
  const labelMatch = html.match(
    /<input[^>]*type="checkbox"[^>]*><span>Somma questo tiro alla Prova Estesa attiva<\/span>/,
  );
  if (!labelMatch) return null;
  return /\bchecked(?:="")?/.test(labelMatch[0]);
}

const activeExtendedCheck: ExtendedCheckState = {
  id: 'ext-1',
  title: 'Scalare la scogliera',
  description: 'Raggiungi la cima prima della tempesta.',
  targetSuccesses: 6,
  currentSuccesses: 1,
  currentRound: 1,
  maxRounds: 4,
  suggestedAttribute: 'strength',
  suggestedSkill: 'athletic',
  status: 'active',
  contributions: [],
  createdAt: 1000,
};

const initialGameState = useGameStore.getState();

describe('SkillCheckDialog prefill and token transitions', () => {
  beforeEach(() => {
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  it('prefills configured attribute and skill on mount for Extended Check and checks attachToExtended', () => {
    useGameStore.setState({ extendedCheck: activeExtendedCheck });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'extended',
        extendedPrefillToken: 1,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('strength');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('athletic');
    expect(isAttachToExtendedChecked(html)).toBe(true);
  });

  it('prefills configured attribute and skill on mount for map hotspot in standard mode without checking attachToExtended', () => {
    useGameStore.setState({ extendedCheck: activeExtendedCheck });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('strength');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('athletic');
    expect(isAttachToExtendedChecked(html)).toBe(false);
  });

  it('uses default insight and alert values on manual open mount', () => {
    useGameStore.setState({ extendedCheck: activeExtendedCheck });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('insight');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('alert');
    expect(isAttachToExtendedChecked(html)).toBe(false);
  });

  it('normalizes casing/whitespace and falls back to defaults for invalid or actor-incompatible keys', () => {
    expect(resolvePrefillSelection('  STRENGTH  ', '  ATHLETIC ')).toEqual({
      trainerAttr: 'strength',
      trainerSkill: 'athletic',
      pokemonAttr: 'strength',
      pokemonSkill: 'athletic',
    });

    expect(resolvePrefillSelection('invalid-attr', 'invalid-skill')).toEqual({
      trainerAttr: 'insight',
      trainerSkill: 'alert',
      pokemonAttr: 'vitality',
      pokemonSkill: 'athletic',
    });

    // Pokemon-only attribute ('special') and Trainer-only skill ('medicine')
    expect(resolvePrefillSelection('special', 'medicine')).toEqual({
      trainerAttr: 'insight',
      trainerSkill: 'medicine',
      pokemonAttr: 'special',
      pokemonSkill: 'athletic',
    });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillAttribute: '  not_real  ',
        prefillSkill: '  also_not_real ',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('insight');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('alert');
  });

  it('gives masterRequest precedence over prefillAttribute and prefillSkill on mount', () => {
    const masterRequest: MasterSkillCheckRequest = {
      id: 'req-1',
      kind: 'skill_check',
      targetPlayerIds: ['player-1'],
      subject: 'trainer',
      attribute: 'dexterity',
      skill: 'stealth',
      modifier: 1,
      reason: 'Muoviti senza fare rumore',
      completedBy: [],
      createdAt: 2000,
    };

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        masterRequest,
        masterRequestPending: true,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-attr')).toBe('dexterity');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('stealth');
  });

  it('computes in-place token transitions across extended, hotspot, manual, invalid, and masterRequest states', () => {
    // Extended Check open
    expect(
      computePrefillTokenUpdate({
        initialMode: 'extended',
        hasMasterRequest: false,
        prefillAttribute: ' Strength ',
        prefillSkill: ' Athletic ',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: true,
      clearExtendedFeedback: true,
      selection: {
        trainerAttr: 'strength',
        trainerSkill: 'athletic',
        pokemonAttr: 'strength',
        pokemonSkill: 'athletic',
      },
    });

    // Map hotspot open in standard mode disables attachToExtended and applies hotspot prefill
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: false,
        prefillAttribute: 'clever',
        prefillSkill: 'medicine',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: {
        trainerAttr: 'clever',
        trainerSkill: 'medicine',
        pokemonAttr: 'clever',
        pokemonSkill: 'athletic',
      },
    });

    // Manual open resets to default values
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: false,
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: {
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemonAttr: 'vitality',
        pokemonSkill: 'athletic',
      },
    });

    // Invalid prefill falls back cleanly
    expect(
      computePrefillTokenUpdate({
        initialMode: 'extended',
        hasMasterRequest: false,
        prefillAttribute: 'bogus',
        prefillSkill: 'bogus',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: true,
      clearExtendedFeedback: true,
      selection: {
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemonAttr: 'vitality',
        pokemonSkill: 'athletic',
      },
    });

    // Active masterRequest prevents token prefill from overwriting request fields
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: true,
        prefillAttribute: 'strength',
        prefillSkill: 'athletic',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: null,
    });
  });

  it('increments extendedDialogToken on all non-request open paths in App.tsx while preserving lazy mounting', () => {
    const tokenIncrements =
      appSource.match(/setExtendedDialogToken\(\(t\)\s*=>\s*t\s*\+\s*1\)/g) ??
      [];
    expect(tokenIncrements.length).toBeGreaterThanOrEqual(3);
    expect(appSource).toMatch(/const\s+SkillCheckDialog\s*=\s*lazy\(/);
    expect(appSource).toMatch(
      /\{\(manualSkillCheckOpen\s*\|\|\s*skillRequestOpen\s*\|\|\s*extendedDialogOpen\)\s*&&\s*\(\s*<Suspense/,
    );
  });

  it('prefills pokemon actorKind, pokemonId, and pure attribute (skill: none) on mount', () => {
    const pkmnA = {
      instanceId: 'pkmn-a',
      speciesId: 'bulbasaur',
      nickname: 'Sprout',
      rank: 'starter',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: { athletic: 1 },
      currentHp: 5,
      currentWill: 3,
      statuses: [],
      knownMoveIds: [],
    } as unknown as PokemonInstance;
    const pkmnB = {
      instanceId: 'pkmn-b',
      speciesId: 'charmander',
      nickname: 'Pyro',
      rank: 'rookie',
      attributes: { strength: 3, dexterity: 3, vitality: 2, special: 3, insight: 2 },
      socialAttributes: { tough: 3, cool: 2, beauty: 1, cute: 1, clever: 1 },
      skills: { brawl: 2, evasion: 1 },
      currentHp: 5,
      currentWill: 4,
      statuses: [],
      knownMoveIds: [],
    } as unknown as PokemonInstance;
    useGameStore.setState({ team: [pkmnA, pkmnB] });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillActorKind: 'pokemon',
        prefillPokemonId: 'pkmn-b',
        prefillAttribute: 'special',
        prefillSkill: 'none',
      }),
    );

    expect(getSelectedOptionValue(html, 'check-pkmn')).toBe('pkmn-b');
    expect(getSelectedOptionValue(html, 'check-attr')).toBe('special');
    expect(getSelectedOptionValue(html, 'check-skill')).toBe('none');
  });

  it('opens in medicine view and auto-selects the first injured Pokemon', () => {
    const healthy = {
      instanceId: 'pkmn-healthy',
      speciesId: 'bulbasaur',
      nickname: 'Sprout',
      rank: 'starter',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {},
      currentHp: 5,
      currentWill: 3,
      lethalDamage: 0,
      statuses: [],
      knownMoveIds: [],
    } as unknown as PokemonInstance;
    const injured = {
      instanceId: 'pkmn-injured',
      speciesId: 'charmander',
      nickname: 'Pyro',
      rank: 'rookie',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
      skills: {},
      currentHp: 2,
      currentWill: 3,
      lethalDamage: 1,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
      knownMoveIds: [],
    } as unknown as PokemonInstance;
    useGameStore.setState({ team: [healthy, injured] });

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'medicine',
        extendedPrefillToken: 1,
      }),
    );

    expect(getSelectedOptionValue(html, 'med-target')).toBe('pkmn-injured');
  });

  it('supports actorKind, pokemonId, medicine mode, none skill, and extra skills in prefill helpers', () => {
    expect(resolvePrefillSelection('tough', 'none')).toEqual({
      trainerAttr: 'tough',
      trainerSkill: 'none',
      pokemonAttr: 'tough',
      pokemonSkill: 'none',
    });

    expect(resolvePrefillSelection('insight', 'extra:Cooking_1')).toEqual({
      trainerAttr: 'insight',
      trainerSkill: 'extra:Cooking_1',
      pokemonAttr: 'insight',
      pokemonSkill: 'athletic',
    });

    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: false,
        prefillActorKind: 'pokemon',
        prefillPokemonId: '  pkmn-2  ',
        prefillAttribute: 'dexterity',
        prefillSkill: 'evasion',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      actorKind: 'pokemon',
      pokemonId: 'pkmn-2',
      selection: {
        trainerAttr: 'dexterity',
        trainerSkill: 'evasion',
        pokemonAttr: 'dexterity',
        pokemonSkill: 'evasion',
      },
    });

    expect(
      computePrefillTokenUpdate({
        initialMode: 'medicine',
        hasMasterRequest: false,
      }),
    ).toEqual({
      dialogView: 'medicine',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: null,
    });

    // masterRequest still blocks actorKind / pokemonId override
    expect(
      computePrefillTokenUpdate({
        initialMode: 'standard',
        hasMasterRequest: true,
        prefillActorKind: 'pokemon',
        prefillPokemonId: 'pkmn-2',
        prefillAttribute: 'strength',
      }),
    ).toEqual({
      dialogView: 'skill',
      checkMode: 'standard',
      attachToExtended: false,
      clearExtendedFeedback: false,
      selection: null,
    });
  });

  it('computes opposed dice pool previews for trainer, paralyzed trainer, pokemon, and clamped custom sides', () => {
    const baseTrainer = normalizeTrainer({
      ...useGameStore.getState().trainer,
      rank: 'master', // +2 skillRollBonusDice
      strength: 3,
      dexterity: 4,
      skills: { athletic: 2, stealth: 2 },
      extraSkills: [{ id: 'cook', name: 'Cucina', value: 3 }],
      statuses: [],
    });
    const baseTrainerDerived = calculateTrainerDerivedStats(
      baseTrainer,
      'videogame',
    );

    const paralyzedTrainer = normalizeTrainer({
      ...baseTrainer,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const paralyzedTrainerDerived = calculateTrainerDerivedStats(
      paralyzedTrainer,
      'videogame',
    );

    const species = {
      id: 'charmander',
      dexNumber: 4,
      name: 'Charmander',
      types: ['Fire'],
      baseHp: 3,
      attributes: {
        strength: { min: 2, max: 4 },
        dexterity: { min: 2, max: 4 },
        vitality: { min: 1, max: 3 },
        special: { min: 2, max: 4 },
        insight: { min: 1, max: 3 },
      },
      abilities: ['blaze'],
      learnset: [],
    } as unknown as PokemonSpecies;

    const pokemon = {
      instanceId: 'pkmn-1',
      speciesId: 'charmander',
      nickname: 'Pyro',
      rank: 'master', // +2 skillRollBonusDice
      attributes: { strength: 3, dexterity: 3, vitality: 2, special: 4, insight: 2 },
      socialAttributes: { tough: 2, cool: 3, beauty: 1, cute: 1, clever: 1 },
      skills: { brawl: 2, evasion: 1 },
      currentHp: 5,
      currentWill: 4,
      statuses: [],
      knownMoveIds: [],
    } as unknown as PokemonInstance;
    const pokemonDerived = calculateDerivedStats(pokemon, species, 'videogame');

    const baseSide = {
      source: 'trainer' as const,
      trainerAttr: 'strength' as const,
      trainerSkill: 'athletic',
      pokemonAttr: 'special' as const,
      pokemonSkill: 'brawl' as const,
      extraDice: 1,
      customPool: 6,
    };

    // Trainer: strength(3) + athletic(2) + rankBonus(2) + extraDice(1) = 8
    expect(
      computeOpposedSidePoolPreview({
        side: baseSide,
        trainer: baseTrainer,
        trainerDerived: baseTrainerDerived,
        pokemon,
        pokemonDerived,
      }),
    ).toBe(8);

    // Paralyzed Trainer Dexterity: max(0, 4 - 2) + stealth(2) + rankBonus(2) + extraDice(0) = 6
    expect(
      computeOpposedSidePoolPreview({
        side: {
          ...baseSide,
          trainerAttr: 'dexterity',
          trainerSkill: 'stealth',
          extraDice: 0,
        },
        trainer: paralyzedTrainer,
        trainerDerived: paralyzedTrainerDerived,
        pokemon,
        pokemonDerived,
      }),
    ).toBe(6);

    // Pokemon: special(4) + brawl(2) + rankBonus(2) + extraDice(1) = 9
    expect(
      computeOpposedSidePoolPreview({
        side: { ...baseSide, source: 'pokemon' },
        trainer: baseTrainer,
        trainerDerived: baseTrainerDerived,
        pokemon,
        pokemonDerived,
        pokemonSpeciesId: species.id,
      }),
    ).toBe(9);

    // Custom side clamps to [0, 30] and handles NaN
    expect(
      computeOpposedSidePoolPreview({
        side: { ...baseSide, source: 'custom', customPool: 99 },
        trainer: baseTrainer,
        trainerDerived: baseTrainerDerived,
        pokemon: null,
        pokemonDerived: null,
      }),
    ).toBe(30);

    expect(
      computeOpposedSidePoolPreview({
        side: { ...baseSide, source: 'custom', customPool: -4 },
        trainer: baseTrainer,
        trainerDerived: baseTrainerDerived,
        pokemon: null,
        pokemonDerived: null,
      }),
    ).toBe(0);

    expect(
      computeOpposedSidePoolPreview({
        side: { ...baseSide, source: 'custom', customPool: Number.NaN },
        trainer: baseTrainer,
        trainerDerived: baseTrainerDerived,
        pokemon: null,
        pokemonDerived: null,
      }),
    ).toBe(0);
  });
});
