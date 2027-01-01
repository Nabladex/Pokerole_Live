import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  FREE_SWITCHES_PER_ROUND,
  SOFT_MAX_ACTIONS_PER_ROUND,
  getNextActionNumberForEntry,
  isOverRoundActionLimit,
  isOverRoundSwitchLimit,
} from '../../engine';
import { getLocalizedMoveName, useI18n } from '../../i18n';
import {
  D6SuccessIcon,
  MoveCategoryIcon,
  PokeballIcon,
} from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import type {
  PlayerMultiKoConfirmedEntry,
  PlayerArenaViewProps,
} from './types';
import {
  formatDisplayName,
  resolvePlayerArenaEntryAbilityCopy,
  resolvePlayerArenaTurnBannerCopy,
  resolvePlayerViewOwnerBadge,
  resolvePivotMoveName,
  resolvePromptMoveName,
  resolveTrackedMoveName,
  ownerBadgeIcon,
  ownerBadgeClass,
  turnBannerToneMeta,
} from './helpers';
import type { PlayerArenaCtx } from './usePlayerArenaController';

export function TurnBannerTopSection({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const {
    panel,
    setPanel,
    setTeamSide,
    setBagFeedbackState,
    isLiveNonMaster,
    controlsAttacker,
    isAttackerKo,
    isSelectedMoveNeverMiss,
    masterReq,
    masterReqLabel,
    turnTracker,
    trickRoomActive,
    combatantByRefId,
    hpByRefId,
    sortedTurnEntries,
    activeTurnEntry,
    canAdvanceTurn,
    nextTurnPreview,
    activeTurnBlockingLabel,
    allBatchReactions,
    showGlobalReactionButtons,
    turnBanner,
    isSupportOrZeroPowerMove,
    isLocalTrainerTurn,
    pendingEntryAbilities,
  } = ctx;

  return (
    <>
      {/* Banner celebrativo Vittoria! Incontro concluso */}
      {p.victoryBanner && (
        <section
          role="region"
          aria-label={t('playerArena.victory.regionAria')}
          className="pr-card-editorial border-2 border-[var(--pr-accent-emerald)]/65"
        >
          <div className="space-y-2.5 p-3.5 text-xs text-[var(--pr-text)]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-display text-sm font-extrabold text-[var(--pr-accent-emerald)]">
                  {t('playerArena.victory.title')}
                </p>
                <p className="mt-0.5 text-[var(--pr-text-muted)]">
                  {p.victoryBanner.reasonLabel}
                </p>
              </div>
              {!p.isLive && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-gold-text)]">
                    +₽{p.victoryBanner.summary.suggestedMoney}
                  </span>
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-sky-text)]">
                    {t('playerArena.victory.tpBadge', {
                      tp: p.victoryBanner.summary.suggestedTrainingPoints,
                    })}
                  </span>
                </div>
              )}
            </div>

            {p.isLive ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--pr-text)]">
                  {t('playerArena.victory.waitingMaster')}
                </p>
                {p.onDismissVictoryBanner && (
                  <button
                    type="button"
                    onClick={p.onDismissVictoryBanner}
                    className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                  >
                    {t('playerArena.victory.hide')}
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {p.onClaimVictoryRewards && (
                  <button
                    type="button"
                    onClick={p.onClaimVictoryRewards}
                    className="min-h-10 flex-1 rounded-xl bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 sm:flex-none"
                  >
                    {t('playerArena.victory.claimAndClean')}
                  </button>
                )}
                {p.onDismissVictoryBanner && (
                  <button
                    type="button"
                    onClick={p.onDismissVictoryBanner}
                    className="pr-btn-secondary min-h-10 px-3 py-2 text-xs"
                  >
                    {t('playerArena.victory.continueScene')}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Toast 1-clic Abilità d'Ingresso */}
      {pendingEntryAbilities.length > 0 && (
        <section
          role="region"
          aria-label={t('playerArena.entryAbility.regionAria')}
          className="space-y-2"
        >
          {pendingEntryAbilities.map((prompt) => {
            const entryAbilityCopy = resolvePlayerArenaEntryAbilityCopy(
              prompt,
              p.data,
              lang,
            );
            return (
              <div
                key={prompt.id}
                className="pr-card-editorial border-2 border-[var(--pr-accent-teal)]/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-extrabold text-[var(--pr-accent-teal)]">
                      {t('playerArena.entryAbility.title', {
                        pokemon: prompt.pokemonName,
                        ability: entryAbilityCopy.abilityName,
                      })}
                    </p>
                    <p className="mt-0.5 text-[var(--pr-text-muted)]">
                      {entryAbilityCopy.summary}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {p.onApplyEntryAbility && (
                      <button
                        type="button"
                        onClick={() => p.onApplyEntryAbility?.(prompt.id)}
                        className="min-h-9 rounded-lg bg-[var(--pr-accent-teal)] px-3 text-xs font-extrabold text-[var(--pr-on-teal)] transition-opacity hover:opacity-90"
                      >
                        {t('playerArena.entryAbility.apply')}
                      </button>
                    )}
                    {p.onDismissEntryAbility && (
                      <button
                        type="button"
                        onClick={() => p.onDismissEntryAbility?.(prompt.id)}
                        className="pr-btn-secondary min-h-9 px-2.5 py-1 text-xs"
                      >
                        {t('playerArena.entryAbility.dismiss')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {masterReq && (
        <section
          role="region"
          aria-label={t('playerArena.masterReq.regionAria')}
          className="pr-card-editorial border-2 border-[var(--pr-accent-gold)]/65"
        >
          <div className="p-3.5 text-xs text-[var(--pr-text)]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <BellRing
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[var(--pr-accent-gold)]">
                    {t('playerArena.masterReq.title', {
                      label: masterReqLabel,
                      subject:
                        masterReq.subject === 'trainer'
                          ? t('playerArena.masterReq.subjectTrainer')
                          : t('playerArena.masterReq.subjectPokemon'),
                    })}
                  </p>
                  {masterReq.reason.trim() && (
                    <p className="mt-0.5 text-[var(--pr-text)]">
                      {masterReq.reason.trim()}
                    </p>
                  )}
                </div>
              </div>
              {p.onDismissMasterRequest && (
                <button
                  type="button"
                  onClick={() => {
                    setPanel(null);
                    p.onDismissMasterRequest?.();
                  }}
                  aria-label={t('playerArena.masterReq.dismissAria')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {masterReq.kind === 'arena_reaction' && (
                <>
                  {masterReq.reaction === 'dodge' && showGlobalReactionButtons && (
                    <button
                      type="button"
                      disabled={isSelectedMoveNeverMiss}
                      onClick={() => p.onReaction('evasion')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3.5 text-xs font-extrabold text-[var(--pr-on-sky)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <D6SuccessIcon size={14} className="shrink-0" />
                      {t('playerArena.masterReq.dodgeNow')}
                    </button>
                  )}
                  {masterReq.reaction === 'clash' &&
                    showGlobalReactionButtons &&
                    p.hasClashMove && (
                      <button
                        type="button"
                        disabled={isSelectedMoveNeverMiss}
                        onClick={() => p.onReaction('clash')}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3.5 text-xs font-extrabold text-[var(--pr-on-violet)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <D6SuccessIcon size={14} className="shrink-0" />
                        {t('playerArena.masterReq.clashNow')}
                      </button>
                    )}
                  {masterReq.reaction === 'arena_action' &&
                    panel !== 'fight' && (
                      <button
                        type="button"
                        onClick={() => setPanel('fight')}
                        className="pr-btn-primary min-h-10 px-3.5 py-1.5 text-xs"
                      >
                        {t('playerArena.masterReq.openFight')}
                      </button>
                    )}
                  {p.onCompleteMasterRequest &&
                    (() => {
                      const actorName =
                        masterReq.subject === 'trainer'
                          ? p.trainer.name.trim() ||
                            t('playerArena.masterReq.subjectTrainer')
                          : masterReq.reaction === 'dodge' ||
                              masterReq.reaction === 'clash'
                            ? p.defender
                              ? formatDisplayName(p.defender.nickname)
                              : p.attacker
                                ? formatDisplayName(p.attacker.nickname)
                                : null
                            : p.attacker
                              ? formatDisplayName(p.attacker.nickname)
                              : null;
                      const isConfirmDisabled =
                        masterReq.reaction === 'arena_action' &&
                        masterReq.subject !== 'trainer' &&
                        (!controlsAttacker || isAttackerKo);
                      return (
                        <button
                          type="button"
                          disabled={isConfirmDisabled}
                          title={
                            isConfirmDisabled
                              ? isAttackerKo
                                ? t('playerArena.masterReq.disabledActiveKo')
                                : t(
                                    'playerArena.masterReq.disabledNotControlling',
                                  )
                              : undefined
                          }
                          onClick={() =>
                            p.onCompleteMasterRequest?.(
                              actorName
                                ? t(
                                    'playerArena.masterReq.confirmDoneWithActorPayload',
                                    { label: masterReqLabel, actor: actorName },
                                  )
                                : t(
                                    'playerArena.masterReq.confirmDonePayload',
                                    { label: masterReqLabel },
                                  ),
                            )
                          }
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {t('playerArena.masterReq.confirmButton', {
                            label: masterReqLabel,
                          })}
                        </button>
                      );
                    })()}
                </>
              )}

              {masterReq.kind === 'switch_pokemon' && (
                <>
                  {panel !== 'team' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTeamSide('attacker');
                        setPanel('team');
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                    >
                      <PokeballIcon size={14} className="shrink-0" />
                      {t('playerArena.masterReq.openTeam')}
                    </button>
                  )}
                  <span className="text-[11px] text-[var(--pr-text-muted)]">
                    {t('playerArena.masterReq.switchHint')}
                  </span>
                  {p.attacker &&
                    p.onCompleteMasterRequest &&
                    (() => {
                      const isSwitchConfirmDisabled =
                        !controlsAttacker || isAttackerKo;
                      const attackerDisplay = formatDisplayName(
                        p.attacker.nickname,
                      );
                      return (
                        <button
                          type="button"
                          disabled={isSwitchConfirmDisabled}
                          title={
                            isSwitchConfirmDisabled
                              ? isAttackerKo
                                ? t('playerArena.masterReq.disabledSelectedKo')
                                : t(
                                    'playerArena.masterReq.disabledNotControlling',
                                  )
                              : undefined
                          }
                          onClick={() =>
                            p.onCompleteMasterRequest?.(
                              `${masterReqLabel}: ${attackerDisplay}`,
                            )
                          }
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] px-3 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {t('playerArena.masterReq.confirmButton', {
                            label: attackerDisplay,
                          })}
                        </button>
                      );
                    })()}
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Barra Regia Turno — A chi tocca adesso? */}
      {(() => {
        const bannerMeta = turnBannerToneMeta(
          turnBanner.tone,
          turnBanner.phase === 'resolve_hit',
          lang,
        );
        const currentRoundNumber = turnTracker?.round ?? p.arena.round;
        const primaryReactionPrompt = turnBanner.primaryReactionPromptId
          ? ((allBatchReactions ?? []).find(
              (pr) => pr.id === turnBanner.primaryReactionPromptId,
            ) ??
            (p.arena.pendingReaction?.id === turnBanner.primaryReactionPromptId
              ? p.arena.pendingReaction
              : null))
          : null;
        const turnBannerCopy = resolvePlayerArenaTurnBannerCopy({
          turnBanner,
          round: currentRoundNumber,
          isLive: p.isLive,
          isMaster: Boolean(p.isRoomMaster),
          primaryReactionPrompt,
          blockingStatusLabel: activeTurnBlockingLabel || null,
          data: p.data,
          lang,
        });
        const clampedActionsUsed = Math.min(
          turnBanner.actionsUsed,
          turnBanner.maxActions,
        );
        const nextTurnEntry = nextTurnPreview?.nextActiveRefId
          ? sortedTurnEntries.find(
              (e) => e.refId === nextTurnPreview.nextActiveRefId,
            ) ?? null
          : null;
        return (
          <section
            role="region"
            aria-label={t('playerArena.turnBanner.regionAria')}
            className={`pr-card space-y-2 p-3 transition-colors ${bannerMeta.containerClass}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${bannerMeta.badgeClass}`}
                >
                  {bannerMeta.badgeLabel}
                </span>
                {turnTracker?.active && (
                  <span className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                    <span className="font-mono-num text-[var(--pr-accent-sky)]">
                      {t('playerArena.turnBanner.roundLabel', {
                        round: currentRoundNumber,
                      })}
                    </span>
                    {turnBanner.actorName && (
                      <>
                        <span
                          aria-hidden="true"
                          className="text-[var(--pr-text-subtle)]"
                        >
                          ·
                        </span>
                        <span className="max-w-[140px] truncate">
                          {formatDisplayName(turnBanner.actorName)}
                          {turnBanner.ownerLabel
                            ? ` (${turnBanner.ownerLabel})`
                            : ''}
                        </span>
                      </>
                    )}
                    <span
                      aria-hidden="true"
                      className="text-[var(--pr-text-subtle)]"
                    >
                      ·
                    </span>
                    <span
                      className="inline-flex items-center gap-1 font-mono-num"
                      title={t('playerArena.turnBanner.actionsUsedTitle', {
                        used: turnBanner.actionsUsed,
                        max: turnBanner.maxActions,
                      })}
                    >
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center gap-0.5"
                      >
                        {Array.from({ length: turnBanner.maxActions }).map(
                          (_, idx) => (
                            <span
                              key={`turn-dot-${idx}`}
                              className={`h-1.5 w-1.5 rounded-full ${
                                idx < clampedActionsUsed
                                  ? 'bg-[var(--pr-accent-emerald)]'
                                  : 'bg-[var(--pr-border-strong)]'
                              }`}
                            />
                          ),
                        )}
                      </span>
                      <span>
                        {turnBanner.actionsUsed}/{turnBanner.maxActions}
                      </span>
                    </span>
                    {turnBanner.nextActionRequiredSuccesses > 1 && (
                      <span
                        className="font-mono-num rounded bg-[var(--pr-chip-gold-bg)] px-1 text-[var(--pr-accent-gold-text)]"
                        title={t(
                          'playerArena.turnBanner.nextDifficultyTitle',
                          {
                            count: turnBanner.nextActionRequiredSuccesses,
                          },
                        )}
                      >
                        {t('playerArena.turnBanner.nextDifficultyBadge', {
                          count: turnBanner.nextActionRequiredSuccesses,
                        })}
                      </span>
                    )}
                  </span>
                )}
              </div>

              {(turnBanner.actionRequiredByMe ||
                (turnBanner.masterCanOverride && canAdvanceTurn)) && (
                <div className="flex shrink-0 items-center">
                  {turnBanner.phase === 'initiative_needed' &&
                    !isLiveNonMaster &&
                    p.onStartBattleTurnTracker && (
                      <button
                        type="button"
                        onClick={p.onStartBattleTurnTracker}
                        className="pr-btn-primary min-h-9 px-3 py-1.5 text-xs"
                      >
                        {t('playerArena.turnBanner.startTurnsButton')}
                      </button>
                    )}

                  {turnBanner.phase === 'resolve_hit' &&
                    p.onResolveHitOneTap &&
                    !(p.reactionResult?.succeeded ?? false) && (
                      <button
                        type="button"
                        onClick={p.onResolveHitOneTap}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold shadow-sm transition-opacity hover:opacity-90 ${
                          isSupportOrZeroPowerMove
                            ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                            : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                        }`}
                      >
                        {isSupportOrZeroPowerMove
                          ? t('playerArena.dialogue.resolveMove')
                          : t('playerArena.dialogue.resolveHit')}
                      </button>
                    )}

                  {turnBanner.phase === 'blocking_status' &&
                    p.onConsumeBlockingStatusAndAdvance && (
                      <button
                        type="button"
                        onClick={p.onConsumeBlockingStatusAndAdvance}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-crimson)] transition-opacity hover:opacity-90"
                      >
                        {t('playerArena.turnBanner.consumeStatusButton')}
                      </button>
                    )}

                  {turnBanner.phase === 'end_round' && canAdvanceTurn && (
                    <button
                      type="button"
                      onClick={p.onEndRound}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-teal)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-teal)] transition-opacity hover:opacity-90"
                    >
                      {t('playerArena.turnBanner.endRoundButton', {
                        nextRound: currentRoundNumber + 1,
                      })}
                    </button>
                  )}

                  {turnBanner.phase === 'active_turn' &&
                    (turnBanner.needsAttackerSync &&
                    turnBanner.actorRefId &&
                    turnBanner.isMyControlledActor ? (
                      <button
                        type="button"
                        onClick={() =>
                          p.onSelectCombatant(
                            'attacker',
                            turnBanner.actorRefId!,
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                      >
                        {t('playerArena.turnBanner.syncAttackerButton', {
                          name: turnBanner.actorName
                            ? formatDisplayName(turnBanner.actorName)
                            : t('playerArena.turnBanner.activeFallback'),
                        })}
                      </button>
                    ) : (
                      canAdvanceTurn &&
                      p.onCompleteTurn &&
                      !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
                        <button
                          type="button"
                          onClick={p.onCompleteTurn}
                          className={
                            p.hitResolved
                              ? 'inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] shadow-sm transition-opacity hover:opacity-90'
                              : 'pr-btn-secondary min-h-9 px-3 py-1.5 text-xs font-bold'
                          }
                        >
                          {nextTurnEntry
                            ? t('playerArena.turnBanner.passToButton', {
                                name: formatDisplayName(
                                  nextTurnEntry.displayName,
                                ),
                              })
                            : t('playerArena.turnBanner.endTurnButton')}
                        </button>
                      )
                    ))}
                </div>
              )}
            </div>

            <div className="space-y-0.5">
              <p className="font-display text-sm font-extrabold leading-snug text-[var(--pr-text)] sm:text-[15px]">
                {turnBannerCopy.headline}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-snug text-[var(--pr-text-muted)]">
                <span>{turnBannerCopy.subtext}</span>
                {turnTracker?.active && (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--pr-surface)]/80 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]">
                    <span className="text-[var(--pr-text-muted)]">
                      {t('playerArena.turnBanner.nextPrefix')}
                    </span>
                    {nextTurnPreview?.shouldEndRound
                      ? t('playerArena.turnBanner.endRoundPreview', {
                          round: currentRoundNumber,
                        })
                      : nextTurnEntry
                        ? formatDisplayName(nextTurnEntry.displayName)
                        : '—'}
                  </span>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Striscia Turni Compatta (Battle HUD) sopra il Campo */}
      {turnTracker?.active && sortedTurnEntries.length > 0 ? (
        <section
          aria-label={t('playerArena.turnStrip.regionAria')}
          className="overflow-hidden rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-1.5 text-white">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#B82525] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                {t('playerArena.turnStrip.trackerBadge')}
              </span>
              <span className="font-mono-num text-xs font-extrabold text-white">
                {t('playerArena.turnBanner.roundLabel', {
                  round: turnTracker.round,
                })}
              </span>
              {trickRoomActive && (
                <span className="rounded border border-[#A76EC2]/60 bg-[#A76EC2]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#F3E8FF]">
                  {t('playerArena.turnStrip.trickRoomBadge')}
                </span>
              )}
              {turnTracker.freeplayPaused && (
                <span className="rounded border border-[#E8B13E]/60 bg-[#E8B13E]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#F9EAC7]">
                  {t('playerArena.turnStrip.roleplayPauseBadge')}
                </span>
              )}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto p-2.5">
            {sortedTurnEntries.map((entry) => {
              const isTrainerEntry = entry.entityKind === 'trainer';
              const pkmn = isTrainerEntry
                ? undefined
                : combatantByRefId.get(entry.refId);
              const sp = pkmn ? p.data.speciesMap[pkmn.speciesId] : undefined;
              const currentHp = isTrainerEntry
                ? 1
                : (hpByRefId[entry.refId] ?? pkmn?.currentHp ?? 1);
              const isKo = !isTrainerEntry && currentHp <= 0;
              const isCurrent =
                entry.refId === turnTracker.activeTurnRefId && !isKo;
              const overLimit = isOverRoundActionLimit(entry);
              const statusLabel = isKo
                ? t('playerArena.badge.ko')
                : isCurrent
                  ? t('playerArena.turnStrip.statusCurrent')
                  : entry.turnCompleted
                    ? t('playerArena.turnStrip.statusActed')
                    : entry.delayed
                      ? t('playerArena.turnStrip.statusDelayed')
                      : null;
              const entryDisplayName = isTrainerEntry
                ? entry.displayName
                : formatDisplayName(entry.displayName);
              const entryOwnerBadge = isTrainerEntry
                ? null
                : resolvePlayerViewOwnerBadge(entry.refId, p.groups, lang);

              return (
                <div
                  key={entry.refId}
                  className={`flex min-w-[148px] shrink-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-xs transition-colors ${
                    isCurrent
                      ? 'border-2 border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12'
                      : isKo
                        ? 'border-dashed border-[var(--pr-border)] bg-[var(--pr-bg)]'
                        : entry.turnCompleted
                          ? 'border-dashed border-[var(--pr-border)] bg-[var(--pr-surface-inset)]'
                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)]'
                  }`}
                >
                  {isTrainerEntry ? (
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 text-base"
                    >
                      🧑
                    </span>
                  ) : (
                    <PokemonSprite
                      species={sp}
                      speciesId={pkmn?.speciesId}
                      name={sp?.name ?? entryDisplayName}
                      typeChart={p.data.typeChart}
                      size="xs"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span
                        className={`font-display truncate text-xs font-bold ${
                          isKo || entry.turnCompleted
                            ? 'text-[var(--pr-text-muted)]'
                            : 'text-[var(--pr-text)]'
                        }`}
                      >
                        {entryDisplayName}
                      </span>
                    </div>
                    {entryOwnerBadge && (
                      <div className="mt-0.5">
                        <span
                          className={`inline-flex max-w-full items-center gap-0.5 truncate rounded border px-1 py-0.5 text-[9px] font-bold leading-none ${ownerBadgeClass(entryOwnerBadge.kind)}`}
                        >
                          <span aria-hidden="true">
                            {ownerBadgeIcon(entryOwnerBadge.kind)}
                          </span>
                          <span className="truncate">
                            {entryOwnerBadge.label}
                          </span>
                        </span>
                      </div>
                    )}
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        title={t('playerArena.turnStrip.actionsInRoundTitle', {
                          used: entry.actionsUsed,
                          max: SOFT_MAX_ACTIONS_PER_ROUND,
                        })}
                        className={`text-[10px] leading-none tracking-tight ${
                          overLimit
                            ? 'text-[var(--pr-accent-gold-text)]'
                            : 'text-[var(--pr-accent-teal-text)]'
                        }`}
                        aria-hidden="true"
                      >
                        {Array.from({ length: SOFT_MAX_ACTIONS_PER_ROUND })
                          .map((_, idx) =>
                            idx < entry.actionsUsed ? '●' : '○',
                          )
                          .join('')}
                      </span>
                      <span
                        className={`font-mono-num text-[10px] font-bold ${
                          overLimit
                            ? 'text-[var(--pr-accent-gold-text)]'
                            : 'text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {statusLabel && (
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${
                            isKo
                              ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                              : isCurrent
                                ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                                : entry.turnCompleted
                                  ? 'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                                  : 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      )}
                      {pkmn?.chargingMove && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold-text)]">
                          {t('playerArena.hud.chargingChip', {
                            move: resolveTrackedMoveName(
                              p.data,
                              pkmn.chargingMove,
                              lang,
                            ),
                          })}
                        </span>
                      )}
                      {pkmn?.outOfRange && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky-text)]">
                          {t('playerArena.hud.outOfRangeChip', {
                            move: resolveTrackedMoveName(
                              p.data,
                              pkmn.outOfRange,
                              lang,
                            ),
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {isLocalTrainerTurn && activeTurnEntry && (
            <div
              role="region"
              aria-label={t('playerArena.turnStrip.trainerTurnAria')}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs text-[var(--pr-text)]"
            >
              <span className="font-display font-extrabold text-[var(--pr-accent-emerald-text)]">
                {t('playerArena.turnStrip.trainerTurnHeadline', {
                  name: activeTurnEntry.displayName,
                })}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBagFeedbackState(null);
                    setPanel('bag');
                  }}
                  className="min-h-8 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/22"
                >
                  {t('playerArena.menu.bag')}
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('capture')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/22"
                >
                  <PokeballIcon size={12} className="shrink-0" />
                  {t('playerArena.menu.capture')}
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('actions')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-teal)]/55 bg-[var(--pr-chip-teal-bg)] px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-teal-text)] hover:bg-[var(--pr-accent-teal)]/22"
                >
                  <D6SuccessIcon size={12} className="shrink-0" />
                  {t('playerArena.menu.actions')}
                </button>
                {canAdvanceTurn &&
                  p.onCompleteTurn &&
                  !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
                    <button
                      type="button"
                      onClick={p.onCompleteTurn}
                      className="min-h-8 rounded-lg bg-[var(--pr-accent-emerald)] px-2.5 text-[11px] font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                    >
                      {t('playerArena.turnBanner.endTurnButton')}
                    </button>
                  )}
              </div>
            </div>
          )}

          {activeTurnEntry && isOverRoundActionLimit(activeTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]"
            >
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>
                <strong>{activeTurnEntry.displayName}</strong>{' '}
                {t('playerArena.turnStrip.overActionLimitBefore')}{' '}
                <span className="font-mono-num font-bold">
                  {activeTurnEntry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                </span>{' '}
                {t('playerArena.turnStrip.overActionLimitAfter')}
              </span>
            </div>
          )}

          {activeTurnEntry && isOverRoundSwitchLimit(activeTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]"
            >
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>
                <strong>{activeTurnEntry.displayName}</strong>{' '}
                {t('playerArena.turnStrip.overSwitchLimitBefore')}{' '}
                <span className="font-mono-num font-bold">
                  {FREE_SWITCHES_PER_ROUND}
                </span>{' '}
                {t('playerArena.turnStrip.overSwitchLimitMid')}
                <span className="font-mono-num font-bold">
                  {activeTurnEntry.switchesUsedThisRound}
                </span>{' '}
                {t('playerArena.turnStrip.overSwitchLimitAfter')}
              </span>
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}

export function KoPivotAlertsSection({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const {
    panel,
    setPanel,
    setTeamSide,
    setPlayerMultiKoSelectionState,
    ownsPivotSource,
    ownsKoAttacker,
    combatantByRefId,
    isMultiBattle,
    playerMultiKoSlots,
    playerMultiKoScopeKey,
    effectivePlayerMultiKoSelections,
    hasAnyPlayerMultiKoReplacement,
    isLocalEmergencyPivot,
    emergencyPivotCandidates,
  } = ctx;

  return (
    <>
      {/* Subentro Rapido Multi-KO lato Giocatore (2v2 / Orda) */}
      {isMultiBattle &&
        playerMultiKoSlots.length > 0 &&
        p.onDeployMultiKoReplacements && (
          <section
            role="region"
            aria-label={t('playerArena.multiKo.regionAria')}
            className="pr-card-editorial border-2 border-[var(--pr-accent-crimson)]/65"
          >
            <div className="space-y-2.5 px-3.5 py-3 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-sm font-extrabold text-[var(--pr-accent-crimson-text)]">
                  {t('playerArena.multiKo.title', {
                    count: playerMultiKoSlots.length,
                  })}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {playerMultiKoSlots.map((slot) => {
                  const chosen =
                    effectivePlayerMultiKoSelections[slot.koRefId] ?? '__none__';
                  return (
                    <label
                      key={`p-mko-${slot.koRefId}`}
                      className="pr-panel-inset flex flex-col gap-1 p-2"
                    >
                      <span className="text-[11px] font-bold text-[var(--pr-accent-crimson-text)]">
                        {t('playerArena.multiKo.replaceLabel', {
                          name: slot.koName,
                        })}
                      </span>
                      <select
                        value={chosen}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPlayerMultiKoSelectionState((prev) => ({
                            scopeKey: playerMultiKoScopeKey,
                            selections: {
                              ...(prev.scopeKey === playerMultiKoScopeKey
                                ? prev.selections
                                : {}),
                              [slot.koRefId]: val,
                            },
                          }));
                        }}
                        className="pr-input min-h-9 text-xs font-semibold"
                      >
                        {slot.candidateRefIds.map((candId) => {
                          const mon = combatantByRefId.get(candId);
                          return (
                            <option key={candId} value={candId}>
                              {mon
                                ? t('playerArena.multiKo.candidateHpOption', {
                                    name: mon.nickname,
                                    hp: mon.currentHp,
                                  })
                                : candId}
                            </option>
                          );
                        })}
                        <option value="__none__">
                          {t('playerArena.multiKo.leaveEmptyOption')}
                        </option>
                      </select>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={!hasAnyPlayerMultiKoReplacement}
                onClick={() => {
                  const confirmed: PlayerMultiKoConfirmedEntry[] = [];
                  for (const slot of playerMultiKoSlots) {
                    const chosen =
                      effectivePlayerMultiKoSelections[slot.koRefId];
                    if (!chosen || chosen === '__none__') continue;
                    confirmed.push({
                      side: slot.side,
                      koRefId: slot.koRefId,
                      koName: slot.koName,
                      replacementRefId: chosen,
                    });
                  }
                  if (confirmed.length === 0) return;
                  setPlayerMultiKoSelectionState({
                    scopeKey: '',
                    selections: {},
                  });
                  p.onDeployMultiKoReplacements?.(confirmed);
                }}
                className="pr-btn-primary min-h-10 w-full px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
              >
                <PokeballIcon size={14} className="shrink-0" />
                {t('playerArena.multiKo.deployButton')}
              </button>
            </div>
          </section>
        )}

      {/* Banner Pivot d'Emergenza (Fuggifuggi / Passoindietro) */}
      {isLocalEmergencyPivot && p.pendingEmergencyPivot && (
        <section
          role="region"
          aria-label={t('playerArena.emergencyPivot.regionAria')}
          className="pr-card-editorial border-2 border-[var(--pr-accent-gold)]/65"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
            <div className="space-y-0.5">
              <p className="font-display text-sm font-extrabold text-[var(--pr-accent-gold)]">
                {t('playerArena.emergencyPivot.title', {
                  name: p.pendingEmergencyPivot.fromNickname,
                })}
              </p>
              {emergencyPivotCandidates.length === 0 && (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {t('playerArena.emergencyPivot.noCandidates')}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {p.onCompleteEmergencyPivot &&
                emergencyPivotCandidates.map((cand) => (
                  <button
                    key={`player-emerg-pivot-${cand.refId}`}
                    type="button"
                    onClick={() => p.onCompleteEmergencyPivot?.(cand.refId)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                  >
                    <PokeballIcon size={13} className="shrink-0" />
                    {t('playerArena.emergencyPivot.sendCandidate', {
                      name: cand.pokemon.nickname,
                      hp: cand.pokemon.currentHp,
                    })}
                  </button>
                ))}
              {p.onDismissEmergencyPivot && (
                <button
                  type="button"
                  onClick={p.onDismissEmergencyPivot}
                  className="pr-btn-secondary min-h-9 px-2.5 py-1.5 text-xs"
                >
                  {t('playerArena.emergencyPivot.stayOnField')}
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Banner rapido KO / Pivot se il pannello SQUADRA è chiuso */}
      {(ownsPivotSource || ownsKoAttacker) &&
        playerMultiKoSlots.length === 0 &&
        panel !== 'team' && (
          <div
            className={`pr-card-editorial border-2 ${
              ownsPivotSource && p.pendingPivotSwitch?.isBatonPass
                ? 'border-[var(--pr-accent-violet)]/65'
                : 'border-[var(--pr-accent-sky)]/65'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <RefreshCw
                    className={`h-4 w-4 shrink-0 ${
                      ownsPivotSource && p.pendingPivotSwitch?.isBatonPass
                        ? 'text-[var(--pr-accent-violet)]'
                        : 'text-[var(--pr-accent-sky)]'
                    }`}
                    aria-hidden="true"
                  />
                  {ownsPivotSource && p.pendingPivotSwitch?.isBatonPass ? (
                    <>
                      <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-violet-text)]">
                        {t('playerArena.team.batonPassReadyBadge')}
                      </span>
                      <span>{t('playerArena.team.whoToSendOut')}</span>
                    </>
                  ) : (
                    <span>
                      {ownsPivotSource && p.pendingPivotSwitch
                        ? t('playerArena.team.pivotHeader', {
                            move: resolvePivotMoveName(
                              p.data,
                              p.pendingPivotSwitch,
                              lang,
                            ),
                          })
                        : t('playerArena.quickSwitch.koPrompt', {
                            name:
                              p.attacker?.nickname ??
                              t('playerArena.quickSwitch.yourPokemonFallback'),
                          })}
                    </span>
                  )}
                </div>
                {ownsPivotSource && p.pendingPivotSwitch?.isBatonPass && (
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    {p.pendingPivotSwitch.batonPassSummaryNotes &&
                    p.pendingPivotSwitch.batonPassSummaryNotes.length > 0
                      ? t('playerArena.quickSwitch.batonPassTransfersList', {
                          notes:
                            p.pendingPivotSwitch.batonPassSummaryNotes.join(
                              ' • ',
                            ),
                        })
                      : t('playerArena.quickSwitch.batonPassTransfersDefault')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setTeamSide('attacker');
                  setPanel('team');
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
              >
                <PokeballIcon size={14} className="shrink-0" />
                {t('playerArena.quickSwitch.chooseReplacement')}
              </button>
            </div>
          </div>
        )}
    </>
  );
}

export function ReactionAndTurnAlertsSection({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const {
    setPanel,
    setRolledMoveMeta,
    hideCombatBreakdownDetails,
    isAttackerKo,
    turnTracker,
    combatantByRefId,
    pendingDefenderReactionMoves,
    evaluatedPendingReactions,
    getDefenderReactionMovesForPrompt,
    attackerPendingTwoTurn,
    attackerIsOutOfRange,
    moveRequiresTarget,
    hasValidTarget,
  } = ctx;

  return (
    <>
      {/* Finestra di Reazione Automatica Live 1-tocco (parallela, non bloccante) */}
      {evaluatedPendingReactions.length > 0 && (
        <div className="space-y-2.5">
          {evaluatedPendingReactions.map(({ prompt, permission }) => {
            const promptMoveLabel = resolvePromptMoveName(p.data, prompt, lang);
            const succText = prompt.isNeverMiss
              ? t('playerArena.liveReaction.neverMiss')
              : prompt.accuracySuccesses === 1
                ? t('playerArena.message.successOne', {
                    count: prompt.accuracySuccesses,
                  })
                : t('playerArena.message.successMany', {
                    count: prompt.accuracySuccesses,
                  });
            const succShortText = prompt.isNeverMiss
              ? t('playerArena.liveReaction.neverMiss')
              : t('playerArena.liveReaction.successShort', {
                  count: prompt.accuracySuccesses,
                });

            if (!permission.canRespond) {
              return (
                <div
                  key={`pending-react-wait-${prompt.id}`}
                  role="status"
                  aria-label={t('playerArena.liveReaction.waitingAria', {
                    defender: prompt.defenderName,
                  })}
                  className="pr-card flex items-start gap-2 border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5 text-xs text-[var(--pr-text-muted)]"
                >
                  <span aria-hidden="true" className="shrink-0">
                    ⏳
                  </span>
                  <p className="leading-snug">
                    <strong className="font-semibold text-[var(--pr-text)]">
                      {t('playerArena.liveReaction.attackDeclared', {
                        move: promptMoveLabel,
                        accuracy: succShortText,
                      })}
                    </strong>{' '}
                    {t('playerArena.liveReaction.waitingOf')}{' '}
                    <strong className="font-semibold text-[var(--pr-text)]">
                      {permission.waitingForLabel ||
                        t('playerArena.shell.defenderFallback')}
                    </strong>{' '}
                    {t('playerArena.liveReaction.waitingFor')}{' '}
                    <strong className="font-semibold text-[var(--pr-text)]">
                      {prompt.defenderName}
                    </strong>
                    ...
                  </p>
                </div>
              );
            }

            const defTurnEntry = turnTracker?.active
              ? (turnTracker.entries.find(
                  (e) => e.refId === prompt.defenderRefId,
                ) ?? null)
              : null;
            const defActionsUsed = defTurnEntry?.actionsUsed ?? 0;
            const nextDefAction = defTurnEntry
              ? getNextActionNumberForEntry(defTurnEntry)
              : prompt.defenderRefId === p.defenderRefId
                ? p.arena.defenderActionNumber
                : 1;
            const nextDefRequiredSuccesses = Math.min(
              SOFT_MAX_ACTIONS_PER_ROUND,
              Math.max(1, nextDefAction),
            );
            const promptMove = p.data.movesMap[prompt.moveId] ?? p.selectedMove;
            const promptDefender =
              combatantByRefId.get(prompt.defenderRefId) ?? null;
            const defenderHasOffensiveMove = promptDefender
              ? promptDefender.knownMoveIds.some((moveId) => {
                  const mv = p.data.movesMap[moveId];
                  return Boolean(mv && mv.category !== 'Support');
                })
              : false;
            const canClashPending =
              defenderHasOffensiveMove &&
              promptMove?.category !== 'Support' &&
              !prompt.isNeverMiss;
            const reactionMoves = p.onResolvePendingReactionById
              ? getDefenderReactionMovesForPrompt(prompt)
              : pendingDefenderReactionMoves;
            const redirectedFromName = prompt.redirectedFromRefId
              ? (combatantByRefId.get(prompt.redirectedFromRefId)?.nickname ??
                prompt.redirectedFromRefId)
              : null;
            const useById = Boolean(p.onResolvePendingReactionById);

            return (
              <section
                key={`pending-react-card-${prompt.id}`}
                role="region"
                aria-label={t('playerArena.liveReaction.regionAria', {
                  defender: prompt.defenderName,
                })}
                className="pr-card-editorial border-2 border-[var(--pr-accent-crimson)]/75"
              >
                <div className="space-y-3 p-3.5 text-[var(--pr-text)]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--pr-accent-crimson)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[var(--pr-on-crimson)]">
                        {t('playerArena.banner.reactionYou')}
                      </span>
                      {permission.isMasterOverride && (
                        <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                          {t('playerArena.liveReaction.masterOverrideBadge', {
                            owner: permission.waitingForLabel,
                          })}
                        </span>
                      )}
                    </div>
                    <p className="font-display text-sm font-extrabold leading-snug text-[var(--pr-text)]">
                      {t('playerArena.liveReaction.underAttack', {
                        defender: prompt.defenderName,
                        attacker: prompt.attackerName,
                        move: promptMoveLabel,
                        accuracy: succText,
                      })}
                    </p>
                    {redirectedFromName && (
                      <p className="text-[11px] font-bold text-[var(--pr-accent-gold)]">
                        {t('playerArena.liveReaction.redirectedFrom', {
                          name: redirectedFromName,
                        })}
                      </p>
                    )}
                    <p className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      {t('playerArena.liveReaction.actionsInRound', {
                        used: defActionsUsed,
                        max: SOFT_MAX_ACTIONS_PER_ROUND,
                      })}
                      {t('playerArena.liveReaction.ignoreMultiActions')}
                      {nextDefRequiredSuccesses > 1
                        ? t(
                            'playerArena.liveReaction.reactionMovesRequiredMany',
                            { count: nextDefRequiredSuccesses },
                          )
                        : t(
                            'playerArena.liveReaction.reactionMovesRequiredOne',
                          )}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    <button
                      type="button"
                      disabled={Boolean(prompt.isNeverMiss)}
                      onClick={() =>
                        useById
                          ? p.onResolvePendingReactionById?.(prompt, 'dodge')
                          : p.onReaction('evasion')
                      }
                      className="flex min-h-12 flex-col items-center justify-center rounded-xl bg-[var(--pr-accent-sky)] px-4 py-2 text-sm font-extrabold text-[var(--pr-on-sky)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <D6SuccessIcon size={15} className="shrink-0" />
                        {t('playerArena.dialogue.dodgeButton')}
                      </span>
                      {prompt.isNeverMiss && (
                        <span className="text-[10px] font-bold">
                          {t('playerArena.liveReaction.neverMissSub')}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!canClashPending}
                      onClick={() =>
                        useById
                          ? p.onResolvePendingReactionById?.(prompt, 'clash')
                          : p.onReaction('clash')
                      }
                      className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-[var(--pr-accent-violet)]/70 bg-[var(--pr-chip-violet-bg)] px-4 py-2 text-sm font-extrabold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/24 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <D6SuccessIcon size={15} className="shrink-0" />
                        {t('playerArena.dialogue.clashButton')}
                      </span>
                    </button>

                    {reactionMoves.map((entry) => (
                      <button
                        key={`live-react-${prompt.id}-${entry.move.id}`}
                        type="button"
                        disabled={Boolean(entry.targetImmune)}
                        title={entry.immuneReason}
                        onClick={() =>
                          useById
                            ? p.onResolvePendingReactionById?.(
                                prompt,
                                'reaction_move',
                                entry.move,
                              )
                            : p.onUseReactionMove('defender', entry.move)
                        }
                        className={`flex min-h-12 flex-col items-center justify-center rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition-colors ${
                          entry.targetImmune
                            ? 'cursor-not-allowed border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] disabled:opacity-65'
                            : 'border-[var(--pr-accent-teal)]/70 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)] hover:bg-[var(--pr-accent-teal)]/22'
                        }`}
                      >
                        <span className="flex flex-wrap items-center justify-center gap-1">
                          <MoveCategoryIcon
                            category={entry.move.category}
                            size={13}
                            className="shrink-0"
                          />
                          <span>{getLocalizedMoveName(entry.move, lang)}</span>
                          {entry.priorityTag && (
                            <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]">
                              [{entry.priorityTag}]
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          {entry.targetImmune
                            ? t('playerArena.actions.darkImmunePrankster')
                            : entry.move.reaction
                              ? t('playerArena.liveReaction.reactionPriority', {
                                  priority: entry.move.reaction,
                                })
                              : entry.move.lateReaction
                                ? t(
                                    'playerArena.liveReaction.lateReactionPriority',
                                    { priority: entry.move.lateReaction },
                                  )
                                : t('playerArena.liveReaction.reactionDefault')}
                        </span>
                      </button>
                    ))}

                    {(useById || p.onResolvePendingReactionTakeHit) && (
                      <button
                        type="button"
                        onClick={() =>
                          useById
                            ? p.onResolvePendingReactionById?.(
                                prompt,
                                'take_hit',
                              )
                            : p.onResolvePendingReactionTakeHit?.()
                        }
                        className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-4 py-2 text-sm font-bold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                      >
                        <span>
                          {t('playerArena.liveReaction.takeHitButton')}
                        </span>
                        <span className="text-[10px] font-normal text-[var(--pr-text-muted)]">
                          {t('playerArena.liveReaction.zeroActions')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Mini-card riepilogativa post-colpo multi-bersaglio */}
      {p.lastMultiTargetSummary &&
        (p.lastMultiTargetSummary.rows.length > 0 ||
          p.lastMultiTargetSummary.redirectionNote) && (
          <section
            role="status"
            aria-label={t('playerArena.multiTargetSummary.regionAria')}
            className="pr-card-editorial border border-[var(--pr-accent-emerald)]/55"
          >
            <div className="space-y-2 p-3 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display font-extrabold text-[var(--pr-accent-emerald)]">
                  {t('playerArena.multiTargetSummary.title', {
                    move: p.lastMultiTargetSummary.moveName,
                  })}
                </p>
                {p.lastMultiTargetSummary.moxieGain > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--pr-accent-gold-text)]">
                    {t('playerArena.multiTargetSummary.moxieGain', {
                      gain: p.lastMultiTargetSummary.moxieGain,
                    })}
                  </span>
                )}
              </div>
              {p.lastMultiTargetSummary.redirectionNote && (
                <p className="text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                  {p.lastMultiTargetSummary.redirectionNote}
                </p>
              )}
              {p.lastMultiTargetSummary.rows.length > 0 && (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {p.lastMultiTargetSummary.rows.map((row) => (
                    <div
                      key={`p-mts-${row.targetRefId}`}
                      className={`flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        row.isKo
                          ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/12'
                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-bold text-[var(--pr-text)]">
                          {row.targetName}
                        </span>
                        {row.effectivenessLabel && !hideCombatBreakdownDetails && (
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                              row.effectivenessClass ??
                              'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                            }`}
                          >
                            {row.effectivenessLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                          {row.outcomeText}
                        </span>
                        {row.badgeText && (
                          <span className="rounded border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-teal-text)]">
                            {row.badgeText}
                          </span>
                        )}
                        {row.isKo && (
                          <span className="rounded bg-[var(--pr-accent-crimson)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-crimson)]">
                            {t('playerArena.multiTargetSummary.koBadge')}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

      {/* Banner 1-tocco Mossa a 2 Turni pronta (Turno 2/2) */}
      {attackerPendingTwoTurn &&
        p.attacker &&
        (() => {
          const twoTurnMoveName = resolveTrackedMoveName(
            p.data,
            attackerPendingTwoTurn,
            lang,
          );
          return (
            <section
              role="region"
              aria-label={t('playerArena.twoTurn.regionAria')}
              className={`pr-card-editorial border-2 ${
                attackerIsOutOfRange
                  ? 'border-[var(--pr-accent-sky)]/70'
                  : 'border-[var(--pr-accent-gold)]/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
                <div
                  className={`font-display text-sm font-extrabold ${
                    attackerIsOutOfRange
                      ? 'text-[var(--pr-accent-sky)]'
                      : 'text-[var(--pr-accent-gold)]'
                  }`}
                >
                  {attackerIsOutOfRange ? '🕳️' : '⚡'}{' '}
                  {t('playerArena.twoTurn.readyPrefix', {
                    name: p.attacker.nickname,
                  })}{' '}
                  <span className="underline">{twoTurnMoveName}</span>{' '}
                  {t('playerArena.twoTurn.turnTwoOfTwo')}
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  {p.onReleaseTwoTurnMove &&
                    (() => {
                      const pendingTwoTurnMove =
                        p.data.movesMap[attackerPendingTwoTurn.moveId];
                      const twoTurnNeedsTarget = pendingTwoTurnMove
                        ? moveRequiresTarget(pendingTwoTurnMove)
                        : true;
                      const canReleaseTwoTurn = Boolean(
                        !isAttackerKo && (!twoTurnNeedsTarget || hasValidTarget),
                      );
                      return (
                        <button
                          type="button"
                          disabled={!canReleaseTwoTurn}
                          title={
                            !canReleaseTwoTurn
                              ? isAttackerKo
                                ? t('playerArena.fight.disabledKo')
                                : t('playerArena.fight.disabledNoTarget')
                              : undefined
                          }
                          onClick={() => {
                            setRolledMoveMeta({
                              resultKey: null,
                              moveLabel: '',
                            });
                            p.onReleaseTwoTurnMove?.();
                            setPanel(null);
                          }}
                          className="pr-btn-primary min-h-11 flex-1 px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                        >
                          <D6SuccessIcon size={14} className="shrink-0" />
                          {t('playerArena.twoTurn.releaseButton', {
                            move: twoTurnMoveName,
                          })}
                        </button>
                      );
                    })()}
                  {p.onCancelTwoTurnMove && (
                    <button
                      type="button"
                      onClick={p.onCancelTwoTurnMove}
                      className="pr-btn-secondary min-h-11 px-3 py-2 text-xs"
                    >
                      {t('playerArena.twoTurn.cancelCharge')}
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })()}
    </>
  );
}
