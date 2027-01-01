import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  BatonPassPayload,
  CaptureAttemptResult,
  CombatDisobedienceInfo,
  EvaluateWildEscapeResult,
  PriorityReactionCheckResult,
  ResolveBallFetchResult,
  processEndOfRoundStatuses,
} from '../../engine';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  ItemData,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import {
  formatBallFetchLog,
  formatBatonPassNotes,
  formatCaptureAttemptLog,
  formatDisobedienceReason,
  formatEndOfRoundStatusEvents,
  formatHeldBerryLog,
  formatLocalizedReactionOutcome,
  formatPriorityReactionTooltip,
  formatStatusBlockedLog,
  formatTransformationFaintLog,
  formatTransformationTickLog,
  formatVolatileTickEvents,
  formatWildEscapeLog,
} from './arenaLogI18n';

function makeT(lang: AppLanguage) {
  return (key: TranslationKey, params?: TranslationParams) =>
    translate(key, params, lang);
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'p-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
    },
    social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    currentHp: 6,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    battlesWon: 0,
    abilityId: 'static',
    nature: 'Modesta',
    knownMoveIds: [],
    statuses: [],
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const fireSpecies = {
  id: 'charmander',
  name: 'Charmander',
  nameIt: 'Charmander',
  types: ['Fire'],
} as unknown as PokemonSpecies;

const itemsMap: Record<string, ItemData> = {
  'oran-berry': {
    id: 'oran-berry',
    name: 'Oran Berry',
    nameIt: 'Baccarancia',
    category: 'berry',
  } as unknown as ItemData,
  'poke-ball': {
    id: 'poke-ball',
    name: 'Poké Ball',
    nameIt: 'Poké Ball',
    category: 'pokeball',
  } as unknown as ItemData,
  'ultra-ball': {
    id: 'ultra-ball',
    name: 'Ultra Ball',
    nameIt: 'Ultra Ball',
    category: 'pokeball',
  } as unknown as ItemData,
  'master-ball': {
    id: 'master-ball',
    name: 'Master Ball',
    nameIt: 'Master Ball',
    category: 'pokeball',
  } as unknown as ItemData,
};

describe('arenaLogI18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('formats reaction outcomes from structured prompt fields in EN and IT', () => {
    const basePrompt: PendingReactionPrompt = {
      id: 'pr-1',
      attackerRefId: 'atk-1',
      attackerName: 'Pikachu',
      defenderRefId: 'def-1',
      defenderName: 'Bulbasaur',
      moveId: 'thunderbolt',
      moveName: 'Fulmine',
      accuracySuccesses: 3,
      status: 'resolved',
      reactionChoice: 'clash',
      reactionNegatedHit: false,
      reactionSuccesses: 2,
      reactionSummary: 'Scontro perso per 1 successo',
      createdAt: 1700000000000,
    };

    expect(formatLocalizedReactionOutcome(basePrompt, 'en', makeT('en'))).toBe(
      '⚔️ Clash failed (2 succ.)',
    );
    expect(formatLocalizedReactionOutcome(basePrompt, 'it', makeT('it'))).toBe(
      '⚔️ Scontro perso per 1 successo',
    );
    expect(
      formatLocalizedReactionOutcome(
        { ...basePrompt, reactionSummary: undefined },
        'it',
        makeT('it'),
      ),
    ).toBe('⚔️ Contrasto fallito (2 succ.)');
    expect(
      formatLocalizedReactionOutcome(
        { ...basePrompt, reactionChoice: 'shield', reactionDamageReduction: 3 },
        'en',
        makeT('en'),
      ),
    ).toBe('🛡️ Shield (−3)');
    expect(
      formatLocalizedReactionOutcome(
        {
          ...basePrompt,
          reactionChoice: 'dodge',
          reactionNegatedHit: true,
        },
        'en',
        makeT('en'),
      ),
    ).toBe('💨 Dodged (0 damage)');
  });

  it('formats priority reaction tooltips in EN and IT without reading reasonIt', () => {
    const prankster: PriorityReactionCheckResult = {
      canReact: true,
      abilityId: 'burla',
      reactionPriority: 1,
      reasonIt: 'Burla: la mossa di Supporto ottiene Reazione 1.',
    };
    const galeWings: PriorityReactionCheckResult = {
      canReact: true,
      abilityId: 'aliraffica',
      reactionPriority: 1,
      reasonIt: 'Aliraffica: la mossa di Tipo Volante ottiene Reazione 1.',
    };
    const scarf: PriorityReactionCheckResult = {
      canReact: true,
      itemId: 'stolascelta',
      reactionPriority: 5,
      reasonIt: 'Stolascelta: la mossa scelta ottiene Reazione 5.',
    };

    expect(formatPriorityReactionTooltip(prankster, makeT('en'))).toBe(
      'Prankster: Support moves gain Reaction 1.',
    );
    expect(formatPriorityReactionTooltip(galeWings, makeT('en'))).toBe(
      'Gale Wings: Flying-type moves gain Reaction 1.',
    );
    expect(formatPriorityReactionTooltip(scarf, makeT('en'))).toBe(
      'Choice Scarf: the chosen move gains Reaction 5.',
    );
    expect(formatPriorityReactionTooltip(prankster, makeT('it'))).toBe(
      'Burla: la mossa di Supporto ottiene Reazione 1.',
    );
  });

  it('formats Baton Pass notes and disobedience reasons in EN and IT', () => {
    const payload: BatonPassPayload = {
      statModifiers: { strength: 2, special: 1 },
      substituteHp: 3,
      isSeeded: true,
      perishSongRounds: 2,
      summaryNotesIt: ['Incrementi attributi trasferiti (strength +2)'],
    };

    expect(formatBatonPassNotes(payload, 'en', makeT('en'))).toEqual([
      'Transferred stat boosts (Strength +2, Special +1)',
      'Substitute (3 HP)',
      'Leech Seed',
      'Perish Song (2 rounds)',
    ]);
    expect(formatBatonPassNotes(payload, 'it', makeT('it'))).toEqual([
      'Incrementi attributi trasferiti (Forza +2, Speciale +1)',
      'Sostituto (3 PS)',
      'Parassiseme',
      'Ultimocanto (2 round)',
    ]);

    const lowDisobedience: CombatDisobedienceInfo = {
      requiresCheck: true,
      rankGap: 1,
      lowLoyalty: false,
      difficulty: 3,
      dicePool: 2,
      reasonIt: 'Bassa Disobbedienza...',
    };
    const highDisobedience: CombatDisobedienceInfo = {
      requiresCheck: true,
      rankGap: 2,
      lowLoyalty: false,
      difficulty: 0,
      dicePool: 0,
      reasonIt: 'Alta Disobbedienza...',
    };

    expect(formatDisobedienceReason(lowDisobedience, makeT('en'))).toContain(
      'Low Disobedience (+1 Rank above Trainer)',
    );
    expect(formatDisobedienceReason(highDisobedience, makeT('en'))).toContain(
      'High Disobedience (+2 Ranks above Trainer)',
    );
    expect(formatDisobedienceReason(lowDisobedience, makeT('it'))).toContain(
      'Bassa Disobbedienza (+1 Rango rispetto all’Allenatore)',
    );
  });

  it('formats end-of-round blocked status, volatile tick, held berry, transformations, and extra status events in EN', () => {
    setLanguage('en');
    const tEn = makeT('en');
    const charmander = makePokemon({ nickname: 'Charmander', speciesId: 'charmander' });

    expect(
      formatStatusBlockedLog({
        pokemon: charmander,
        species: fireSpecies,
        statusId: 'burn1',
        blockedReason: 'Charmander è immune a Bruciatura 1° per il proprio Tipo.',
        lang: 'en',
        t: tEn,
      }),
    ).toBe('Charmander is immune to Burn 1 due to its Type.');

    expect(
      formatVolatileTickEvents({
        before: makePokemon({ nickname: 'Pikachu', trappedRounds: 1 }),
        after: makePokemon({ nickname: 'Pikachu', trappedRounds: 0 }),
        eventsIt: ["Pikachu si libera dall'Intrappolamento!"],
        lang: 'en',
        t: tEn,
      }),
    ).toEqual(['Pikachu breaks free from Trapping!']);

    expect(
      formatHeldBerryLog({
        before: makePokemon({ nickname: 'Pikachu', currentHp: 2, heldItem: 'oran-berry' }),
        after: makePokemon({ nickname: 'Pikachu', currentHp: 4, heldItem: undefined }),
        logTextIt: 'Pikachu consuma Baccarancia e recupera 2 PS!',
        itemsMap,
        lang: 'en',
        t: tEn,
      }),
    ).toBe('Pikachu eats Oran Berry and recovers 2 HP!');

    expect(
      formatTransformationFaintLog({
        pokemonName: 'Pikachu',
        endedMaxKind: 'gigamax',
        eventIt: 'Pikachu torna alle dimensioni normali (svenuto, fine Gigamax).',
        lang: 'en',
        t: tEn,
      }),
    ).toBe('Pikachu returns to normal size (fainted, Gigantamax ended).');

    expect(
      formatTransformationTickLog({
        pokemonName: 'Pikachu',
        prevKind: 'dynamax',
        nextTransform: { kind: 'dynamax', roundsRemaining: 2 },
        eventIt: 'Pikachu: Dynamax ancora attivo (2 Round rimasti).',
        lang: 'en',
        t: tEn,
      }),
    ).toBe('Pikachu: Dynamax still active (2 rounds left).');

    const extraRes = {
      updatedPokemon: makePokemon({
        nickname: 'Ninjask',
        currentHp: 4,
        statuses: [],
        perishSongRounds: 2,
      }),
      totalDamage: 2,
      speedBoostTriggered: true,
      shedSkinCuredStatus: 'paralysis',
      events: ['Ninjask subisce 2 danni...'],
    } as unknown as ReturnType<typeof processEndOfRoundStatuses>;

    const extraEvents = formatEndOfRoundStatusEvents({
      before: makePokemon({
        nickname: 'Ninjask',
        currentHp: 6,
        statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
        perishSongRounds: 3,
      }),
      res: extraRes,
      lang: 'en',
      t: tEn,
    });
    expect(extraEvents).toContain('Ninjask takes 2 end-of-round damage.');
    expect(extraEvents).toContain('Ninjask cures Paralysis with Shed Skin!');
    expect(extraEvents).toContain('Ninjask gains +1 Dexterity (Speed Boost)!');
    expect(extraEvents).toContain(
      '⏳ Perish Song: 2 rounds remaining for Ninjask!',
    );
  });

  it('formats wild escape, capture, and Ball Fetch logs in EN and preserves IT', () => {
    const tEn = makeT('en');
    const tIt = makeT('it');
    const runner = makePokemon({ nickname: 'Pidgey', trappedRounds: 2 });
    const opponent = makePokemon({ nickname: 'Pikachu' });

    const trappedEscape: EvaluateWildEscapeResult = {
      canAttempt: false,
      escaped: false,
      blockedByTrap: true,
      summaryText:
        'Pidgey è intrappolato (2 round rimanenti) e non può fuggire senza Fugafacile o override del Master.',
    };
    expect(
      formatWildEscapeLog({
        runner,
        opponent,
        result: trappedEscape,
        lang: 'en',
        t: tEn,
      }),
    ).toBe(
      'Pidgey is trapped (2 rounds remaining) and cannot flee without Run Away or Master override.',
    );
    expect(
      formatWildEscapeLog({
        runner,
        opponent,
        result: trappedEscape,
        lang: 'it',
        t: tIt,
      }),
    ).toBe(trappedEscape.summaryText);

    const rollEscape: EvaluateWildEscapeResult = {
      canAttempt: true,
      escaped: true,
      fleeRoll: {
        runnerRoll: { dice: [6, 5], successes: 2, diceCount: 2 },
        opponentRoll: { dice: [4, 2], successes: 1, diceCount: 2 },
        runnerNetSuccesses: 2,
        opponentNetSuccesses: 1,
        escaped: true,
        summaryText: 'Pidgey fugge!',
      },
      summaryText: 'Pidgey fugge!',
    };
    expect(
      formatWildEscapeLog({
        runner,
        opponent,
        result: rollEscape,
        lang: 'en',
        t: tEn,
      }),
    ).toBe('Pidgey successfully escapes from Pikachu! (2 vs 1 succ.)');

    const critCapture = {
      parameters: {
        uncatchable: false,
        requiredSuccesses: 4,
        ball: { id: 'ultra-ball', name: 'Ultra Ball', nameIt: 'Ultra Ball', isAutomatic: false },
      },
      totalSuccesses: 1,
      outcome: 'critical_failure',
      ballDestroyed: true,
      caughtPokemon: null,
      summaryText:
        'Fallimento Critico! Pidgey si libera e la Ultra Ball è inutilizzabile (1/4).',
    } as unknown as CaptureAttemptResult;

    expect(
      formatCaptureAttemptLog({
        wildPokemonName: 'Pidgey',
        result: critCapture,
        itemsMap,
        lang: 'en',
        t: tEn,
      }),
    ).toBe(
      'Critical Failure! Pidgey breaks free and the Ultra Ball is destroyed (1/4).',
    );
    expect(
      formatCaptureAttemptLog({
        wildPokemonName: 'Pidgey',
        result: critCapture,
        itemsMap,
        lang: 'it',
        t: tIt,
      }),
    ).toBe(critCapture.summaryText);

    const ballFetch: ResolveBallFetchResult = {
      triggered: true,
      allyRefId: 'ally-1',
      allyName: 'Yamper',
      recoveredBallId: 'ultra-ball',
      postBattleBallId: 'poke-ball',
      postBattleBallRank: 'starter',
      noteIt: 'Raccattapalle (Yamper): recupera la ultra-ball distrutta!',
    };
    expect(
      formatBallFetchLog({
        ballFetch,
        ballFetchNote: ballFetch.noteIt ?? null,
        thrownBallId: 'ultra-ball',
        itemsMap,
        lang: 'en',
        t: tEn,
      }),
    ).toBe(
      'Ball Fetch (Yamper): recovers the destroyed Ultra Ball! Brings 1× Poké Ball after battle (Rank Starter).',
    );
  });
});
