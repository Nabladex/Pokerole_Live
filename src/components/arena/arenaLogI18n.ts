import {
  getPokeBallConfig,
  isImmuneToStatus,
  type BatonPassPayload,
  type CaptureAttemptResult,
  type CombatDisobedienceInfo,
  type EvaluateWildEscapeResult,
  type PriorityReactionCheckResult,
  type ResolveBallFetchResult,
  type processEndOfRoundStatuses,
} from '../../engine';
import {
  getLocalizedItemName,
  getLocalizedRankLabel,
  getLocalizedStatModifierLabel,
  getLocalizedStatusLabel,
  getLocalizedTerrainLabel,
  type AppLanguage,
} from '../../i18n';
import type {
  ActiveTransformation,
  ItemData,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  StatusAilmentId,
  TerrainId,
  TransformationKind,
} from '../../types';
import type { ArenaTranslateFn } from './arenaTurnTrackerI18n';

export function formatLocalizedReactionOutcome(
  prompt: PendingReactionPrompt,
  lang: AppLanguage,
  t: ArenaTranslateFn,
): string {
  if (prompt.status === 'pending') {
    return t('masterArena.reactions.outcomePending');
  }

  if (prompt.reactionChoice === 'clash') {
    if (lang === 'it' && prompt.reactionSummary) {
      return `⚔️ ${prompt.reactionSummary}`;
    }
    if (prompt.reactionNegatedHit) {
      return `⚔️ ${
        typeof prompt.reactionSuccesses === 'number'
          ? t('masterArena.reactions.outcomeClashSuccessWithSucc', {
              successes: prompt.reactionSuccesses,
            })
          : t('masterArena.reactions.outcomeClashSuccess')
      }`;
    }
    return `⚔️ ${
      typeof prompt.reactionSuccesses === 'number'
        ? t('masterArena.reactions.outcomeClashFailWithSucc', {
            successes: prompt.reactionSuccesses,
          })
        : t('masterArena.reactions.outcomeClashFail')
    }`;
  }

  if (
    prompt.reactionChoice === 'shield' ||
    (prompt.reactionDamageReduction ?? 0) > 0
  ) {
    return t('masterArena.reactions.outcomeShield', {
      reduction: prompt.reactionDamageReduction ?? 3,
    });
  }

  if (prompt.reactionChoice === 'reaction_move') {
    if (lang === 'it' && prompt.reactionSummary) {
      return `⚡ ${prompt.reactionSummary}`;
    }
    if (prompt.reactionNegatedHit) {
      return `⚡ ${t('masterArena.reactions.outcomeReactionMoveNegated')}`;
    }
    if ((prompt.reactionDamageReduction ?? 0) > 0) {
      return `⚡ ${t('masterArena.reactions.outcomeReactionMoveReduced', {
        reduction: prompt.reactionDamageReduction ?? 0,
      })}`;
    }
    return `⚡ ${t('masterArena.reactions.outcomeReactionMove')}`;
  }

  if (prompt.reactionChoice === 'dodge' || prompt.reactionNegatedHit) {
    if (prompt.reactionNegatedHit) {
      return t('masterArena.reactions.outcomeDodged');
    }
    if (lang === 'it' && prompt.reactionSummary) {
      return `💨 ${prompt.reactionSummary}`;
    }
    return `💨 ${
      typeof prompt.reactionSuccesses === 'number'
        ? t('masterArena.reactions.outcomeDodgeFailWithSucc', {
            successes: prompt.reactionSuccesses,
          })
        : t('masterArena.reactions.outcomeDodgeFail')
    }`;
  }

  if (lang === 'it' && prompt.reactionSummary) {
    return `💥 ${prompt.reactionSummary}`;
  }
  return `💥 ${t('masterArena.reactions.outcomeTakeHit')}`;
}

export function formatPriorityReactionTooltip(
  prCheck: PriorityReactionCheckResult,
  t: ArenaTranslateFn,
): string | undefined {
  if (!prCheck.canReact) return undefined;
  if (prCheck.itemId === 'stolascelta') {
    return t('masterArena.reactions.priorityTooltipChoiceScarf');
  }
  if (prCheck.abilityId === 'burla') {
    return t('masterArena.reactions.priorityTooltipPrankster');
  }
  if (prCheck.abilityId === 'aliraffica') {
    return t('masterArena.reactions.priorityTooltipGaleWings');
  }
  return undefined;
}

export function formatBatonPassNotes(
  payload: BatonPassPayload | undefined,
  lang: AppLanguage,
  t: ArenaTranslateFn,
): string[] {
  if (!payload) return [];
  const notes: string[] = [];

  const modEntries = (
    Object.entries(payload.statModifiers ?? {}) as Array<
      [keyof StatModifiers, number | undefined]
    >
  ).filter(([, value]) => typeof value === 'number' && value > 0);

  if (modEntries.length > 0) {
    const boosts = modEntries
      .map(
        ([stat, value]) =>
          `${getLocalizedStatModifierLabel(stat, lang)} +${value}`,
      )
      .join(', ');
    notes.push(t('masterArena.reactions.batonPassStatBoosts', { boosts }));
  }

  if (typeof payload.substituteHp === 'number' && payload.substituteHp > 0) {
    notes.push(
      t('masterArena.reactions.batonPassSubstitute', {
        hp: payload.substituteHp,
      }),
    );
  }

  if (payload.isSeeded) {
    notes.push(t('masterArena.reactions.batonPassLeechSeed'));
  }

  if (
    typeof payload.perishSongRounds === 'number' &&
    payload.perishSongRounds > 0
  ) {
    notes.push(
      t('masterArena.reactions.batonPassPerishSong', {
        rounds: payload.perishSongRounds,
      }),
    );
  }

  return notes;
}

export function formatDisobedienceReason(
  info: CombatDisobedienceInfo,
  t: ArenaTranslateFn,
): string {
  if (!info.requiresCheck) {
    return t('masterArena.reactions.disobedienceReasonNormal');
  }
  if (info.rankGap >= 2 || info.difficulty <= 0) {
    return t('masterArena.reactions.disobedienceReasonHigh', {
      gap: Math.max(2, info.rankGap || 2),
    });
  }
  return t('masterArena.reactions.disobedienceReasonLow', {
    difficulty: info.difficulty,
  });
}

export function formatStatusBlockedLog(params: {
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  statusId: StatusAilmentId;
  blockedReason?: string;
  terrain?: TerrainId;
  activeTransform?: ActiveTransformation | null;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string {
  const {
    pokemon,
    species,
    statusId,
    blockedReason,
    terrain,
    activeTransform,
    lang,
    t,
  } = params;

  if (lang === 'it' && blockedReason) {
    return blockedReason;
  }

  const status = getLocalizedStatusLabel(statusId, lang);
  if (pokemon.currentHp <= 0) {
    return t('arena.endRound.statusBlockedKo', {
      name: pokemon.nickname,
      status,
    });
  }
  if (pokemon.statuses.some((s) => s.id === statusId)) {
    return t('arena.endRound.statusBlockedAlready', {
      name: pokemon.nickname,
      status,
    });
  }
  if (isImmuneToStatus(species, statusId, activeTransform ?? undefined)) {
    return t('arena.endRound.statusBlockedType', {
      name: pokemon.nickname,
      status,
    });
  }
  if (
    terrain === 'misty' ||
    (terrain === 'electric' && statusId === 'sleep')
  ) {
    return t('arena.endRound.statusBlockedTerrain', {
      terrain: getLocalizedTerrainLabel(terrain, lang),
      name: pokemon.nickname,
      status,
    });
  }
  return t('arena.endRound.statusBlockedGeneric', {
    name: pokemon.nickname,
    status,
  });
}

export function formatVolatileTickEvents(params: {
  before: PokemonInstance;
  after: PokemonInstance;
  eventsIt: readonly string[];
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string[] {
  const { before, after, eventsIt, lang, t } = params;
  if (eventsIt.length === 0) return [];
  if (lang === 'it') return [...eventsIt];

  const events: string[] = [];
  if (
    (before.trappedRounds ?? 0) > 0 &&
    (before.trappedRounds ?? 0) < 99 &&
    (after.trappedRounds ?? 0) === 0
  ) {
    events.push(
      t('arena.endRound.trappedFreed', { name: before.nickname }),
    );
  }
  return events;
}

export function formatHeldBerryLog(params: {
  before: PokemonInstance;
  after: PokemonInstance;
  logTextIt: string | null;
  itemsMap: Record<string, ItemData>;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string | null {
  const { before, after, logTextIt, itemsMap, lang, t } = params;
  if (!logTextIt) return null;
  if (lang === 'it') return logTextIt;

  const heldId = before.heldItem;
  const berryName = heldId
    ? getLocalizedItemName(itemsMap[heldId], lang) || heldId
    : '';
  const wasConsumed =
    Boolean(heldId) &&
    (after.heldItem !== heldId || Boolean(after.itemConsumedInBattle));

  if (!wasConsumed) {
    return t('arena.endRound.berrySuppressed', {
      name: before.nickname,
      berry: berryName,
    });
  }

  const hpDelta = after.currentHp - before.currentHp;
  if (hpDelta > 0) {
    return t('arena.endRound.berryHeal', {
      name: before.nickname,
      berry: berryName,
      hp: hpDelta,
    });
  }

  const curedStatuses = before.statuses.filter(
    (s) => !after.statuses.some((nextS) => nextS.id === s.id),
  );
  if (curedStatuses.length > 0) {
    return t('arena.endRound.berryCure', {
      name: before.nickname,
      berry: berryName,
      statuses: curedStatuses
        .map((s) => getLocalizedStatusLabel(s.id, lang))
        .join(', '),
    });
  }

  return t('arena.endRound.berryConsumed', {
    name: before.nickname,
    berry: berryName,
  });
}

export function formatTransformationFaintLog(params: {
  pokemonName: string;
  endedMaxKind?: 'dynamax' | 'gigamax';
  eventIt: string | null;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string | null {
  const { pokemonName, endedMaxKind, eventIt, lang, t } = params;
  if (!eventIt) return null;
  if (lang === 'it') return eventIt;
  const kind = endedMaxKind === 'gigamax' ? 'Gigantamax' : 'Dynamax';
  return t('arena.endRound.transformFaintEnded', {
    name: pokemonName,
    kind,
  });
}

export function formatTransformationTickLog(params: {
  pokemonName: string;
  prevKind?: TransformationKind;
  nextTransform: ActiveTransformation;
  eventIt: string | null;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string | null {
  const { pokemonName, prevKind, nextTransform, eventIt, lang, t } = params;
  if (!eventIt) return null;
  if (lang === 'it') return eventIt;

  const effectiveKind =
    nextTransform.kind === 'gigamax' || prevKind === 'gigamax'
      ? 'Gigantamax'
      : 'Dynamax';
  if (nextTransform.kind === 'none') {
    return t('arena.endRound.transformExpired', {
      name: pokemonName,
      kind: effectiveKind,
    });
  }
  return t('arena.endRound.transformRemaining', {
    name: pokemonName,
    kind: effectiveKind,
    rounds: nextTransform.roundsRemaining ?? 1,
  });
}

export function formatEndOfRoundStatusEvents(params: {
  before: PokemonInstance;
  res: ReturnType<typeof processEndOfRoundStatuses>;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string[] {
  const { before, res, lang, t } = params;
  if (res.events.length === 0) return [];
  if (lang === 'it') return [...res.events];

  const after = res.updatedPokemon;
  const name = before.nickname;
  const out: string[] = [];

  if ((res.leechSeedHealForOpponent ?? 0) > 0) {
    out.push(
      t('arena.endRound.extraLeechSeed', {
        name,
        damage: res.leechSeedHealForOpponent ?? 0,
      }),
    );
  }

  const nonLeechDamage = Math.max(
    0,
    res.totalDamage - (res.leechSeedHealForOpponent ?? 0),
  );
  if (nonLeechDamage > 0 && !res.perishSongFainted) {
    out.push(
      t('arena.endRound.extraDamage', {
        name,
        damage: nonLeechDamage,
      }),
    );
  }

  const hpGain = after.currentHp - Math.max(0, before.currentHp - res.totalDamage);
  if (hpGain > 0) {
    out.push(
      t('arena.endRound.extraHeal', {
        name,
        hp: hpGain,
      }),
    );
  }

  if (res.shedSkinCuredStatus) {
    out.push(
      t('arena.endRound.extraShedSkin', {
        name,
        status: getLocalizedStatusLabel(res.shedSkinCuredStatus, lang),
      }),
    );
  }

  const addedStatuses = after.statuses.filter(
    (s) => !before.statuses.some((prev) => prev.id === s.id),
  );
  for (const s of addedStatuses) {
    out.push(
      t('arena.endRound.extraStatusApplied', {
        name,
        status: getLocalizedStatusLabel(s.id, lang),
      }),
    );
  }

  const curedOtherStatuses = before.statuses.filter(
    (s) =>
      s.id !== res.shedSkinCuredStatus &&
      !after.statuses.some((next) => next.id === s.id),
  );
  if (curedOtherStatuses.length > 0) {
    out.push(
      t('arena.endRound.extraStatusCured', {
        name,
        statuses: curedOtherStatuses
          .map((s) => getLocalizedStatusLabel(s.id, lang))
          .join(', '),
      }),
    );
  }

  if (res.speedBoostTriggered) {
    out.push(t('arena.endRound.extraSpeedBoost', { name }));
  }

  if (res.perishSongFainted) {
    out.push(t('arena.endRound.extraPerishSongFainted', { name }));
  } else if (
    (before.perishSongRounds ?? 0) > 0 &&
    (after.perishSongRounds ?? 0) > 0 &&
    after.perishSongRounds !== before.perishSongRounds
  ) {
    out.push(
      t('arena.endRound.extraPerishSongCountdown', {
        name,
        rounds: after.perishSongRounds ?? 0,
      }),
    );
  }

  return out;
}

export function formatWildEscapeLog(params: {
  runner: PokemonInstance;
  opponent: PokemonInstance;
  result: EvaluateWildEscapeResult;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string {
  const { runner, opponent, result, lang, t } = params;
  if (lang === 'it') {
    return result.summaryText;
  }

  if (result.autoEscapeSource === 'run-away') {
    const trapped = (runner.trappedRounds ?? 0) > 0;
    return trapped
      ? t('arena.capture.escapeRunAwayTrapped', { name: runner.nickname })
      : t('arena.capture.escapeRunAway', { name: runner.nickname });
  }

  if (result.autoEscapeSource === 'master-override') {
    return t('arena.capture.escapeMasterOverride', { name: runner.nickname });
  }

  if (result.blockedByTrap) {
    return t('arena.capture.escapeBlockedTrap', {
      name: runner.nickname,
      rounds: runner.trappedRounds ?? 1,
    });
  }

  if (result.autoEscapeSource === 'smoke-ball') {
    return t('arena.capture.escapeSmokeBall', { name: runner.nickname });
  }

  const fleeRoll = result.fleeRoll;
  if (fleeRoll?.blockedReason) {
    return t('arena.capture.escapeBlockedMud', { name: runner.nickname });
  }

  const runnerSucc =
    fleeRoll?.runnerNetSuccesses ?? fleeRoll?.runnerRoll.successes ?? 0;
  const opponentSucc =
    fleeRoll?.opponentNetSuccesses ?? fleeRoll?.opponentRoll.successes ?? 0;

  return result.escaped
    ? t('arena.capture.escapeRollSuccess', {
        runner: runner.nickname,
        opponent: opponent.nickname,
        runnerSucc,
        opponentSucc,
      })
    : t('arena.capture.escapeRollFail', {
        runner: runner.nickname,
        opponent: opponent.nickname,
        runnerSucc,
        opponentSucc,
      });
}

const POKEBALL_EN_FALLBACK_NAMES: Partial<Record<PokeBallId, string>> = {
  'poke-ball': 'Poké Ball',
  'great-ball': 'Great Ball',
  'ultra-ball': 'Ultra Ball',
  'master-ball': 'Master Ball',
  'quick-ball': 'Quick Ball',
  'dusk-ball': 'Dusk Ball',
  'net-ball': 'Net Ball',
  'timer-ball': 'Timer Ball',
  'luxury-ball': 'Luxury Ball',
  'heal-ball': 'Heal Ball',
  'heavy-ball': 'Heavy Ball',
  'nest-ball': 'Nest Ball',
  'fast-ball': 'Fast Ball',
  'dive-ball': 'Dive Ball',
  'repeat-ball': 'Repeat Ball',
  'premier-ball': 'Premier Ball',
};

function resolveBallDisplayName(
  ballId: string,
  itemsMap: Record<string, ItemData> | undefined,
  lang: AppLanguage,
): string {
  const item = itemsMap?.[ballId];
  if (item) {
    const localized = getLocalizedItemName(item, lang);
    if (localized) return localized;
  }
  const config = getPokeBallConfig(ballId as PokeBallId);
  const enFallback =
    POKEBALL_EN_FALLBACK_NAMES[config.id] ?? config.nameIt;
  return getLocalizedItemName(
    { id: config.id, name: enFallback, nameIt: config.nameIt },
    lang,
  );
}

export function formatCaptureAttemptLog(params: {
  wildPokemonName: string;
  result: CaptureAttemptResult;
  itemsMap?: Record<string, ItemData>;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string {
  const { wildPokemonName, result, itemsMap, lang, t } = params;
  if (lang === 'it') {
    return result.summaryText;
  }

  const ballName = resolveBallDisplayName(
    result.parameters.ball.id,
    itemsMap,
    lang,
  );

  if (result.parameters.uncatchable) {
    return t('arena.capture.uncatchableLog', { name: wildPokemonName });
  }

  if (result.parameters.ball.isAutomatic) {
    return t('arena.capture.masterBallCaughtLog', {
      name: wildPokemonName,
      ball: ballName,
    });
  }

  if (result.outcome === 'caught') {
    return t('arena.capture.caughtLog', {
      successes: result.totalSuccesses,
      required: result.parameters.requiredSuccesses,
    });
  }

  if (result.outcome === 'critical_failure') {
    return t('arena.capture.criticalFailureLog', {
      name: wildPokemonName,
      ball: ballName,
      successes: result.totalSuccesses,
      required: result.parameters.requiredSuccesses,
    });
  }

  return t('arena.capture.escapedLog', {
    name: wildPokemonName,
    ball: ballName,
    successes: result.totalSuccesses,
    required: result.parameters.requiredSuccesses,
  });
}

export function formatBallFetchLog(params: {
  ballFetch: ResolveBallFetchResult;
  ballFetchNote: string | null;
  thrownBallId: PokeBallId;
  itemsMap?: Record<string, ItemData>;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}): string | null {
  const { ballFetch, ballFetchNote, thrownBallId, itemsMap, lang, t } = params;
  if (!ballFetchNote) return null;
  if (lang === 'it') return ballFetchNote;

  const recoveredBallId = ballFetch.recoveredBallId ?? thrownBallId;
  const ballName = resolveBallDisplayName(recoveredBallId, itemsMap, lang);

  if (!ballFetch.allyName) {
    return t('arena.capture.ballFetchGeneric', { ball: ballName });
  }

  if (ballFetch.postBattleBallId && ballFetch.postBattleBallRank) {
    const postBall = resolveBallDisplayName(
      ballFetch.postBattleBallId,
      itemsMap,
      lang,
    );
    const rank = getLocalizedRankLabel(ballFetch.postBattleBallRank, lang);
    return t('arena.capture.ballFetchRecoveredWithPostBattle', {
      ally: ballFetch.allyName,
      ball: ballName,
      postBall,
      rank,
    });
  }

  return t('arena.capture.ballFetchRecovered', {
    ally: ballFetch.allyName,
    ball: ballName,
  });
}
