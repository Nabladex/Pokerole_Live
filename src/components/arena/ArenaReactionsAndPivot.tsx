import { memo } from 'react';
import {
  Clock,
  Shield,
} from 'lucide-react';
import {
  canUseMoveAsPriorityReaction,
  canUserRespondToPendingReaction,
} from '../../engine';
import {
  getItalianFallbackLangProps,
  getLocalizedMoveName,
  useI18n,
} from '../../i18n';
import type {
  MoveData,
  PendingReactionPrompt,
  PokemonType,
} from '../../types';
import type { ArenaReactionsAndPivotCtx } from './masterUiTypes';

export const ArenaReactionsAndPivot = memo(function ArenaReactionsAndPivot({
  ctx,
}: {
  ctx: ArenaReactionsAndPivotCtx;
}) {
  const {
    data,
    roomPlayerId,
    isLive,
    activeArena,
    activeBattlefield,
    groupedRoomCombatants,
    groupedLocalCombatants,
    attacker,
    defender,
    attackerSpecies,
    combatDisobedienceInfo,
    effectiveReactionResult,
    selectedMove,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    resolveHitBusy,
    battleSides,
    activePendingReactions,
    defenderDerived,
    emergencyPivotCandidates,
    resolveCombatantByRef,
    resolveActivePendingReaction,
    handleQuickResolveParallelReaction,
    handlePlayerResolvePendingReactionById,
    handleClearParallelReactions,
    handleSwitchCombatant,
    handleCompleteEmergencyPivot,
    handleReaction,
    handleUseDefenderReactionMove,
    handleRollCombatDisobedience,
    isMasterViewAdmin,
    isMasterPromptDefenderNpcOrWild,
    resolveMasterOwnerLabel,
  } = ctx;

  const { lang, t } = useI18n();
  const italianFallbackLangProps = getItalianFallbackLangProps(lang);

  const resolvePromptMoveName = (
    moveId: string,
    fallbackName: string,
  ): string => {
    const move = data.movesMap[moveId];
    return move ? getLocalizedMoveName(move, lang) : fallbackName;
  };

  const resolvePivotMoveName = (moveNameIt: string): string => {
    if (
      selectedMove &&
      (selectedMove.nameIt === moveNameIt || selectedMove.name === moveNameIt)
    ) {
      return getLocalizedMoveName(selectedMove, lang);
    }
    const matchedMove = Object.values(data.movesMap).find(
      (m) => m.nameIt === moveNameIt || m.name === moveNameIt,
    );
    return matchedMove ? getLocalizedMoveName(matchedMove, lang) : moveNameIt;
  };

  return (
    <>
      {/* Pannello Master Reazioni Parallele (Blocco 2.4-C) */}
      {(activePendingReactions.length >= 2 ||
        (activePendingReactions.length >= 1 &&
          battleSides.format !== '1v1')) &&
        (() => {
          const resolvedCount = activePendingReactions.filter(
            (r) => r.status !== 'pending',
          ).length;
          const totalCount = activePendingReactions.length;
          const pendingCount = totalCount - resolvedCount;
          const firstPrompt = activePendingReactions[0];

          const renderReactionOutcome = (r: PendingReactionPrompt) => {
            if (r.status === 'pending') {
              return t('masterArena.reactions.outcomePending');
            }
            if (r.reactionChoice === 'clash') {
              if (r.reactionSummary) {
                return (
                  <>
                    ⚔️{' '}
                    <span {...italianFallbackLangProps}>
                      {r.reactionSummary}
                    </span>
                  </>
                );
              }
              return `⚔️ ${
                r.reactionNegatedHit
                  ? t('masterArena.reactions.outcomeClashSuccess')
                  : t('masterArena.reactions.outcomeClashFail')
              }`;
            }
            if (
              r.reactionChoice === 'shield' ||
              (r.reactionDamageReduction ?? 0) > 0
            ) {
              return t('masterArena.reactions.outcomeShield', {
                reduction: r.reactionDamageReduction ?? 3,
              });
            }
            if (r.reactionChoice === 'reaction_move') {
              if (r.reactionSummary) {
                return (
                  <>
                    ⚡{' '}
                    <span {...italianFallbackLangProps}>
                      {r.reactionSummary}
                    </span>
                  </>
                );
              }
              return `⚡ ${t('masterArena.reactions.outcomeReactionMove')}`;
            }
            if (r.reactionChoice === 'dodge' || r.reactionNegatedHit) {
              if (r.reactionNegatedHit) {
                return t('masterArena.reactions.outcomeDodged');
              }
              if (r.reactionSummary) {
                return (
                  <>
                    💨{' '}
                    <span {...italianFallbackLangProps}>
                      {r.reactionSummary}
                    </span>
                  </>
                );
              }
              return `💨 ${t('masterArena.reactions.outcomeDodgeFail')}`;
            }
            if (r.reactionSummary) {
              return (
                <>
                  💥{' '}
                  <span {...italianFallbackLangProps}>{r.reactionSummary}</span>
                </>
              );
            }
            return `💥 ${t('masterArena.reactions.outcomeTakeHit')}`;
          };

          return (
            <section
              aria-label={t('masterArena.reactions.parallelAria')}
              role="status"
              className="space-y-2.5 rounded-2xl border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] px-4 py-3 text-xs text-[var(--pr-accent-sky-text)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <Shield
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-sky)]"
                    aria-hidden="true"
                  />
                  <span>
                    {t('masterArena.reactions.parallelTitle', {
                      resolved: resolvedCount,
                      total: totalCount,
                    })}
                  </span>
                  {firstPrompt && (
                    <span className="font-normal text-[var(--pr-accent-sky-text)]">
                      {t('masterArena.reactions.parallelUsesMove', {
                        attacker: firstPrompt.attackerName,
                        move: resolvePromptMoveName(
                          firstPrompt.moveId,
                          firstPrompt.moveName,
                        ),
                        hit: firstPrompt.isNeverMiss
                          ? t('masterArena.reactions.neverMiss')
                          : t('masterArena.reactions.accuracySuccesses', {
                              count: firstPrompt.accuracySuccesses,
                            }),
                      })}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {pendingCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                      {t('masterArena.reactions.pendingWaitingNote', {
                        count: pendingCount,
                      })}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClearParallelReactions}
                    className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/20"
                  >
                    {t('masterArena.reactions.clearReactions')}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                {activePendingReactions.map((pr) => {
                  const isPending = pr.status === 'pending';
                  const perm = canUserRespondToPendingReaction({
                    prompt: pr,
                    isLive,
                    isMaster: isMasterViewAdmin,
                    localPlayerId: roomPlayerId,
                    isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild(pr),
                    defenderOwnerName: resolveMasterOwnerLabel(
                      pr.defenderOwnerId,
                      pr.defenderRefId,
                    ),
                  });

                  const promptDefender =
                    resolveCombatantByRef?.(pr.defenderRefId) ??
                    (pr.defenderRefId === defender?.instanceId
                      ? defender
                      : null);
                  const promptAttacker =
                    resolveCombatantByRef?.(pr.attackerRefId) ??
                    (pr.attackerRefId === attacker?.instanceId
                      ? attacker
                      : null);
                  const promptAttackerSpecies = promptAttacker
                    ? data.speciesMap[promptAttacker.speciesId]
                    : attackerSpecies;
                  const promptMove = data.movesMap[pr.moveId] ?? selectedMove;
                  const promptAttackerTransform =
                    activeBattlefield.transformsByRefId?.[pr.attackerRefId] ??
                    (pr.attackerRefId === activeArena.attackerId ||
                    pr.attackerRefId === attacker?.instanceId
                      ? activeBattlefield.attackerTransform
                      : pr.attackerRefId === activeArena.defenderId ||
                          pr.attackerRefId === defender?.instanceId
                        ? activeBattlefield.defenderTransform
                        : undefined);
                  const promptAttackerEffectiveTypes: PokemonType[] =
                    promptAttackerTransform?.kind === 'terastallize' &&
                    promptAttackerTransform.teraType
                      ? [promptAttackerTransform.teraType]
                      : promptAttacker?.transformedState?.copiedTypes?.length
                        ? promptAttacker.transformedState.copiedTypes
                        : (promptAttackerSpecies?.types ?? []);
                  const promptDefenderMaxHp =
                    promptDefender && promptDefender === defender
                      ? defenderDerived?.maxHp
                      : undefined;
                  const promptReactionEntries = promptDefender
                    ? Array.from(new Set(promptDefender.knownMoveIds))
                        .map((id) => data.movesMap[id])
                        .filter((m): m is MoveData => Boolean(m))
                        .map((m) => {
                          const prCheck = canUseMoveAsPriorityReaction(
                            { ...promptDefender, maxHp: promptDefenderMaxHp },
                            m,
                            promptAttackerEffectiveTypes,
                          );
                          return { move: m, pr: prCheck };
                        })
                        .filter(
                          ({ move: m, pr: prCheck }) =>
                            Boolean(
                              m.reaction ||
                                m.lateReaction ||
                                m.isShield ||
                                prCheck.canReact ||
                                prCheck.targetImmune,
                            ),
                        )
                    : [];
                  const hasKnownShieldMove = promptReactionEntries.some(
                    ({ move: m }) => Boolean(m.isShield),
                  );
                  const defenderHasOffensiveMove = promptDefender
                    ? promptDefender.knownMoveIds.some((id) => {
                        const mv = data.movesMap[id];
                        return Boolean(mv && mv.category !== 'Support');
                      })
                    : false;
                  const canClashPrompt =
                    defenderHasOffensiveMove &&
                    promptMove?.category !== 'Support' &&
                    !pr.isNeverMiss;
                  const isPromptDefenderFlinched = Boolean(
                    promptDefender?.flinched,
                  );

                  const actionButtons = (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(pr.isNeverMiss) || resolveHitBusy}
                        onClick={() =>
                          handlePlayerResolvePendingReactionById
                            ? handlePlayerResolvePendingReactionById(
                                pr,
                                'dodge',
                                undefined,
                                { masterOverride: true },
                              )
                            : handleQuickResolveParallelReaction(
                                pr,
                                'evasion',
                                { masterOverride: true },
                              )
                        }
                        className="pr-btn-compact rounded-lg bg-[var(--pr-accent-sky)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-40"
                      >
                        {t('masterArena.reactions.btnDodge')}
                      </button>
                      <button
                        type="button"
                        disabled={!canClashPrompt || resolveHitBusy}
                        onClick={() =>
                          handlePlayerResolvePendingReactionById?.(
                            pr,
                            'clash',
                            undefined,
                            { masterOverride: true },
                          )
                        }
                        className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                      >
                        {t('masterArena.reactions.btnClash')}
                      </button>
                      {promptReactionEntries.map(({ move: rm, pr: prCheck }) => {
                        const hasNativeReaction = Boolean(
                          rm.reaction || rm.lateReaction,
                        );
                        const priorityTag =
                          !hasNativeReaction && prCheck.abilityId === 'burla'
                            ? t('masterArena.reactions.abilityPranksterTag')
                            : !hasNativeReaction &&
                                prCheck.abilityId === 'aliraffica'
                              ? t('masterArena.reactions.abilityGaleWingsTag')
                              : null;
                        const isSoftWarning = Boolean(
                          prCheck.targetImmune || isPromptDefenderFlinched,
                        );
                        const tooltipParts = [
                          prCheck.reasonIt,
                          isPromptDefenderFlinched
                            ? `${t('masterArena.blocking.flinched')} (${t('masterArena.reactions.masterOverrideSummary')})`
                            : undefined,
                        ].filter(Boolean);
                        return (
                          <button
                            key={`parallel-rm-${pr.id}-${rm.id}`}
                            type="button"
                            disabled={resolveHitBusy}
                            title={
                              tooltipParts.length > 0
                                ? tooltipParts.join(' • ')
                                : undefined
                            }
                            onClick={() =>
                              handlePlayerResolvePendingReactionById?.(
                                pr,
                                'reaction_move',
                                rm,
                                { masterOverride: true },
                              )
                            }
                            className={`pr-btn-compact rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-40 ${
                              isSoftWarning
                                ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                                : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20'
                            }`}
                          >
                            {getLocalizedMoveName(rm, lang)}
                            {priorityTag ? ` ${priorityTag}` : ''}
                            {prCheck.targetImmune
                              ? ` ${t('masterArena.reactions.darkImmuneTag')}`
                              : ''}
                          </button>
                        );
                      })}
                      {!hasKnownShieldMove && (
                        <button
                          type="button"
                          disabled={resolveHitBusy}
                          onClick={() =>
                            handleQuickResolveParallelReaction(pr, 'shield', {
                              masterOverride: true,
                            })
                          }
                          className={`pr-btn-compact rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-40 ${
                            isPromptDefenderFlinched
                              ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                              : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20'
                          }`}
                        >
                          {t('masterArena.reactions.btnShield')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={resolveHitBusy}
                        onClick={() =>
                          handlePlayerResolvePendingReactionById
                            ? handlePlayerResolvePendingReactionById(
                                pr,
                                'take_hit',
                                undefined,
                                {
                                  masterOverride: true,
                                  summary: perm.isMasterOverride
                                    ? t(
                                        'masterArena.reactions.summaryProceedNoReaction',
                                      )
                                    : t('masterArena.reactions.summaryTakeHit'),
                                },
                              )
                            : handleQuickResolveParallelReaction(
                                pr,
                                'take_hit',
                                { masterOverride: true },
                              )
                        }
                        className="pr-btn-compact rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                      >
                        {perm.isMasterOverride
                          ? t('masterArena.reactions.btnProceedNoReaction')
                          : t('masterArena.reactions.btnTakeHit')}
                      </button>
                    </div>
                  );

                  return (
                    <div
                      key={pr.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                        isPending && perm.isPrimaryResponder
                          ? 'border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12'
                          : 'border-[var(--pr-accent-sky)]/30 bg-[var(--pr-surface-inset)]/90'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {isPending && perm.isPrimaryResponder ? (
                          <>
                            <span className="font-bold text-[var(--pr-accent-crimson-text)]">
                              {t('masterArena.reactions.yourTurnMaster')}{' '}
                              <span className="text-[var(--pr-text)]">
                                {pr.defenderName}
                              </span>
                            </span>
                            {isPromptDefenderFlinched && (
                              <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                                ⚠️ {t('masterArena.blocking.flinched')}
                              </span>
                            )}
                          </>
                        ) : isPending && perm.isMasterOverride ? (
                          <>
                            <span className="font-medium text-[var(--pr-text)]">
                              {t(
                                'masterArena.reactions.waitingForPlayerBefore',
                              )}{' '}
                              <strong>{perm.waitingForLabel}</strong>{' '}
                              {t('masterArena.reactions.waitingForPlayerFor')}{' '}
                              <strong>{pr.defenderName}</strong>...
                            </span>
                            {isPromptDefenderFlinched && (
                              <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                                ⚠️ {t('masterArena.blocking.flinched')}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="font-bold text-[var(--pr-text)]">
                              {pr.defenderName}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                isPending
                                  ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                  : pr.reactionNegatedHit
                                    ? 'bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                    : 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                              }`}
                            >
                              {renderReactionOutcome(pr)}
                            </span>
                          </>
                        )}
                      </div>

                      {isPending && perm.isPrimaryResponder ? (
                        actionButtons
                      ) : isPending && perm.isMasterOverride ? (
                        <details className="text-[11px]">
                          <summary className="cursor-pointer select-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                            {t('masterArena.reactions.masterOverrideSummary')}
                          </summary>
                          <div className="mt-1.5">{actionButtons}</div>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

      {/* Finestra di Reazione Automatica (PendingReactionPrompt 1v1 singolo) */}
      {activePendingReactions.length <= 1 &&
        battleSides.format === '1v1' &&
        activeArena.pendingReaction?.status === 'pending' &&
        (() => {
          const pending = activeArena.pendingReaction;
          const pendingMoveLabel = resolvePromptMoveName(
            pending.moveId,
            pending.moveName,
          );
          const perm = canUserRespondToPendingReaction({
            prompt: pending,
            isLive,
            isMaster: isMasterViewAdmin,
            localPlayerId: roomPlayerId,
            isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild(pending),
            defenderOwnerName: resolveMasterOwnerLabel(
              pending.defenderOwnerId,
              pending.defenderRefId,
            ),
          });
          const attackerEffectiveTypes: PokemonType[] =
            activeBattlefield.attackerTransform?.kind === 'terastallize' &&
            activeBattlefield.attackerTransform.teraType
              ? [activeBattlefield.attackerTransform.teraType]
              : attacker?.transformedState?.copiedTypes?.length
                ? attacker.transformedState.copiedTypes
                : (attackerSpecies?.types ?? []);
          const defenderReactionEntries = defender
            ? defender.knownMoveIds
                .map((id) => data.movesMap[id])
                .filter((m): m is MoveData => Boolean(m))
                .map((m) => {
                  const pr = canUseMoveAsPriorityReaction(
                    { ...defender, maxHp: defenderDerived?.maxHp },
                    m,
                    attackerEffectiveTypes,
                  );
                  return { move: m, pr };
                })
                .filter(
                  ({ move: m, pr }) =>
                    Boolean(
                      m.reaction ||
                        m.lateReaction ||
                        pr.canReact ||
                        pr.targetImmune,
                    ),
                )
            : [];

          const reactionActionControls = (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={
                  Boolean(effectiveReactionResult) ||
                  Boolean(pending.isNeverMiss) ||
                  Boolean(selectedMove?.neverMiss) ||
                  resolveHitBusy
                }
                onClick={() => handleReaction('evasion')}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-40"
              >
                <span>{t('masterArena.reactions.btnDodge')}</span>
              </button>
              <button
                type="button"
                disabled={
                  Boolean(effectiveReactionResult) ||
                  selectedMove?.category === 'Support' ||
                  !defender?.knownMoveIds.some(
                    (id) => data.movesMap[id]?.category !== 'Support',
                  ) ||
                  resolveHitBusy
                }
                onClick={() => handleReaction('clash')}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
              >
                <span>{t('masterArena.reactions.btnClash')}</span>
              </button>
              {defenderReactionEntries.map(({ move: rm, pr }) => {
                const hasNativeReaction = Boolean(
                  rm.reaction || rm.lateReaction,
                );
                const priorityTag =
                  !hasNativeReaction && pr.abilityId === 'burla'
                    ? t('masterArena.reactions.abilityPranksterTag')
                    : !hasNativeReaction && pr.abilityId === 'aliraffica'
                      ? t('masterArena.reactions.abilityGaleWingsTag')
                      : null;
                return (
                  <button
                    key={`pending-rm-${rm.id}`}
                    type="button"
                    title={pr.reasonIt}
                    onClick={() => handleUseDefenderReactionMove(rm)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                      pr.targetImmune
                        ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                        : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20'
                    }`}
                  >
                    {getLocalizedMoveName(rm, lang)}
                    {priorityTag ? ` ${priorityTag}` : ''}
                    {pr.targetImmune
                      ? ` ${t('masterArena.reactions.darkImmuneTag')}`
                      : ''}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  resolveActivePendingReaction({
                    status: 'resolved',
                    choice: 'take_hit',
                    summary: perm.isMasterOverride
                      ? t('masterArena.reactions.summaryProceedNoReaction')
                      : t('masterArena.reactions.summaryTakeHit'),
                  })
                }
                className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                {perm.isMasterOverride
                  ? t('masterArena.reactions.btnProceedNoReaction')
                  : t('masterArena.reactions.btnTakeHit')}
              </button>
            </div>
          );

          return (
            <section
              aria-label={t('masterArena.reactions.autoWindowAria')}
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-sm ${
                perm.isPrimaryResponder
                  ? 'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-text)]'
                  : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/10 text-[var(--pr-text)]'
              }`}
            >
              {perm.isPrimaryResponder ? (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    <Shield
                      className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-[var(--pr-accent-crimson-text)]">
                        {t('masterArena.reactions.yourTurnMaster')}{' '}
                        {pending.defenderName}
                      </strong>{' '}
                      — <strong>{pending.attackerName}</strong>{' '}
                      {t('masterArena.reactions.usesVerb')}{' '}
                      <strong>{pendingMoveLabel}</strong> (
                      {pending.isNeverMiss
                        ? t('masterArena.reactions.neverMiss')
                        : t('masterArena.reactions.accuracySuccesses', {
                            count: pending.accuracySuccesses,
                          })}
                      )
                    </span>
                  </div>
                  {reactionActionControls}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    <Clock
                      className="h-4 w-4 shrink-0 pr-pulse-once text-[var(--pr-accent-sky)]"
                      aria-hidden="true"
                    />
                    <span>
                      {t('masterArena.reactions.waitingForPlayerBefore')}{' '}
                      <strong>{perm.waitingForLabel}</strong>{' '}
                      {t('masterArena.reactions.waitingForPlayerFor')}{' '}
                      <strong>{pending.defenderName}</strong>{' '}
                      {t('masterArena.reactions.waitingForPlayerOnMove')}{' '}
                      <strong>{pendingMoveLabel}</strong> (
                      {pending.isNeverMiss
                        ? t('masterArena.reactions.neverMiss')
                        : t('masterArena.reactions.accuracySuccesses', {
                            count: pending.accuracySuccesses,
                          })}
                      )...
                    </span>
                  </div>
                  {perm.isMasterOverride && (
                    <details className="text-xs">
                      <summary className="cursor-pointer select-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                        {t('masterArena.reactions.masterOverrideSummary')}
                      </summary>
                      <div className="mt-2">{reactionActionControls}</div>
                    </details>
                  )}
                </>
              )}
            </section>
          );
        })()}

      {/* Banner Cambio Pivot Pendente (Retromarcia / Invertivolt / Virata / Staffetta) */}
      {pendingPivotSwitch &&
        (() => {
          const pivotMoveLabel = resolvePivotMoveName(
            pendingPivotSwitch.moveNameIt,
          );
          return (
            <section
              aria-label={t('masterArena.reactions.pivotAria')}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-4 py-3 text-xs text-[var(--pr-accent-sky-text)]"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--pr-accent-sky-text)]">
                  <span>
                    {t('masterArena.reactions.pivotTitle', {
                      move: pivotMoveLabel,
                      name: pendingPivotSwitch.fromNickname,
                    })}
                  </span>
                  {pendingPivotSwitch.isBatonPass && (
                    <span className="inline-flex items-center rounded-md border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                      {t('masterArena.reactions.batonPassBadge')}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--pr-accent-sky-text)]">
                  {t('masterArena.reactions.pivotInstructionsBase', {
                    action: pendingPivotSwitch.savedActionNumber,
                  })}
                  {pendingPivotSwitch.isBatonPass &&
                  pendingPivotSwitch.batonPassPayload?.summaryNotesIt.length ? (
                    <>
                      {' — '}
                      <span {...italianFallbackLangProps}>
                        {pendingPivotSwitch.batonPassPayload.summaryNotesIt.join(
                          '; ',
                        )}
                      </span>
                      .
                    </>
                  ) : pendingPivotSwitch.passesStatBoosts ? (
                    ` ${t('masterArena.reactions.pivotInstructionsStatBoosts')}`
                  ) : (
                    '.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t('masterArena.reactions.pivotSelectAria')}
                  value=""
                  onChange={(e) => {
                    const nextId = e.target.value;
                    if (!nextId) return;
                    handleSwitchCombatant('attacker', nextId, {
                      isPivot: true,
                      passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
                      savedActionNumber: pendingPivotSwitch.savedActionNumber,
                      savedModifiers: pendingPivotSwitch.savedModifiers,
                      savedInit: pendingPivotSwitch.savedInit,
                      pivotMoveNameIt: pendingPivotSwitch.moveNameIt,
                      isBatonPass: pendingPivotSwitch.isBatonPass,
                      batonPassPayload: pendingPivotSwitch.batonPassPayload,
                      outgoingPokemonId: pendingPivotSwitch.outgoingPokemonId,
                    });
                  }}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)]"
                >
                  <option value="">
                    {t('masterArena.reactions.pivotSelectPlaceholder')}
                  </option>
                  {isLive
                    ? (() => {
                        const fromGroup = groupedRoomCombatants.find((g) =>
                          g.items.some(
                            (c) => c.refId === pendingPivotSwitch.fromRefId,
                          ),
                        );
                        const fromIsNpcOrWild = fromGroup
                          ? fromGroup.key === 'wild' ||
                            fromGroup.key.startsWith('npc:')
                          : pendingPivotSwitch.fromRefId.startsWith('wild:');
                        return groupedRoomCombatants
                          .filter((g) =>
                            fromIsNpcOrWild
                              ? g.key === fromGroup?.key
                              : g.key !== 'wild' && !g.key.startsWith('npc:'),
                          )
                          .map((group) => {
                            const candidates = group.items.filter(
                              (c) =>
                                c.refId !== pendingPivotSwitch.fromRefId &&
                                c.pokemon.currentHp > 0,
                            );
                            if (candidates.length === 0) return null;
                            return (
                              <optgroup key={group.key} label={group.label}>
                                {candidates.map((c) => (
                                  <option key={c.refId} value={c.refId}>
                                    {t(
                                      'masterArena.reactions.pivotCandidateHp',
                                      {
                                        name: c.pokemon.nickname,
                                        hp: c.pokemon.currentHp,
                                      },
                                    )}
                                  </option>
                                ))}
                              </optgroup>
                            );
                          });
                      })()
                    : (() => {
                        const fromGroup = groupedLocalCombatants.find((g) =>
                          g.items.some(
                            (p) => p.instanceId === pendingPivotSwitch.fromRefId,
                          ),
                        );
                        const fromIsNpcOrWild = fromGroup
                          ? fromGroup.key === 'wild' ||
                            fromGroup.key.startsWith('npc:')
                          : false;
                        return groupedLocalCombatants
                          .filter((g) =>
                            fromIsNpcOrWild
                              ? g.key === fromGroup?.key
                              : g.key !== 'wild' && !g.key.startsWith('npc:'),
                          )
                          .flatMap((g) => g.items)
                          .filter(
                            (p) =>
                              p.instanceId !== pendingPivotSwitch.fromRefId &&
                              p.currentHp > 0,
                          )
                          .map((p) => (
                            <option key={p.instanceId} value={p.instanceId}>
                              {t('masterArena.reactions.pivotCandidateHp', {
                                name: p.nickname,
                                hp: p.currentHp,
                              })}
                            </option>
                          ));
                      })()}
                </select>
                <button
                  type="button"
                  onClick={() => setPendingPivotSwitch(null)}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/20"
                >
                  {t('masterArena.reactions.skipButton')}
                </button>
              </div>
            </section>
          );
        })()}

      {/* Banner Uscita d'Emergenza (Fuggifuggi / Passoindietro) */}
      {pendingEmergencyPivot && (
        <section
          aria-label={t('masterArena.reactions.emergencyPivotAria')}
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] px-4 py-3 text-xs text-[var(--pr-accent-gold-text)]"
        >
          <div className="space-y-0.5">
            <div className="font-bold text-[var(--pr-accent-gold-text)]">
              {t('masterArena.reactions.emergencyPivotTitle', {
                name: pendingEmergencyPivot.fromNickname,
              })}
            </div>
            {emergencyPivotCandidates.length === 0 && (
              <p className="text-[11px] text-[var(--pr-accent-gold-text)]">
                {t('masterArena.reactions.emergencyPivotNoCandidates')}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {emergencyPivotCandidates.map((cand) => (
              <button
                key={`emerg-pivot-${cand.refId}`}
                type="button"
                onClick={() => handleCompleteEmergencyPivot(cand.refId)}
                className="rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90"
              >
                {t('masterArena.reactions.emergencyPivotSend', {
                  name: cand.pokemon.nickname,
                  hp: cand.pokemon.currentHp,
                })}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingEmergencyPivot(null)}
              className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
            >
              {t('masterArena.reactions.emergencyPivotIgnore')}
            </button>
          </div>
        </section>
      )}

      {/* Disobbedienza non bloccante (visibile in alto quando rilevante) */}
      {combatDisobedienceInfo?.requiresCheck && (
        <section
          aria-label={t('masterArena.reactions.disobedienceAria')}
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-4 py-2.5 text-xs text-[var(--pr-accent-gold-text)]"
        >
          <div>
            <span className="font-bold">
              {t('masterArena.reactions.disobedienceHeading')}
            </span>{' '}
            <span {...italianFallbackLangProps}>
              {combatDisobedienceInfo.reasonIt}
            </span>{' '}
            {t('masterArena.reactions.disobedienceDifficulty', {
              difficulty: combatDisobedienceInfo.difficulty,
            })}
          </div>
          <button
            type="button"
            onClick={handleRollCombatDisobedience}
            className="pr-btn-compact rounded-lg bg-[var(--pr-chip-gold-bg)] px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
          >
            {t('masterArena.reactions.rollObedienceButton')}
          </button>
        </section>
      )}
    </>
  );
});
