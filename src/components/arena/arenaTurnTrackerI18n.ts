import type { ArenaTurnBannerState } from '../../engine';
import {
  getLocalizedMoveName,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import type { MoveData, PendingReactionPrompt } from '../../types';

export type ArenaTranslateFn = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

export interface FormatLocalizedTurnBannerInput {
  banner: ArenaTurnBannerState;
  round: number;
  isLive: boolean;
  isMaster?: boolean;
  blockingStatusLabel?: string | null;
  pendingReactionPrompt?: PendingReactionPrompt | null;
  fallbackAttackerName?: string | null;
  fallbackMove?: MoveData | null;
  movesMap?: Record<string, MoveData>;
  lang: AppLanguage;
  t: ArenaTranslateFn;
}

export interface LocalizedTurnBannerCopy {
  headline: string;
  subtext: string;
}

export function formatLocalizedTurnBanner(
  input: FormatLocalizedTurnBannerInput,
): LocalizedTurnBannerCopy {
  const {
    banner,
    round,
    isLive,
    isMaster = true,
    blockingStatusLabel,
    pendingReactionPrompt,
    fallbackAttackerName,
    fallbackMove,
    movesMap,
    lang,
    t,
  } = input;

  const isMasterOrLocal = isMaster || !isLive;
  const safeRound = Number.isFinite(round) && round > 0 ? Math.trunc(round) : 1;

  switch (banner.phase) {
    case 'no_combatants':
      return {
        headline: t('masterArena.turnTracker.banner.noCombatantsHeadline'),
        subtext: isMasterOrLocal
          ? t('masterArena.turnTracker.banner.noCombatantsSubtextMaster')
          : t('masterArena.turnTracker.banner.noCombatantsSubtextPlayer'),
      };

    case 'initiative_needed': {
      const canStart = Boolean(banner.actionRequiredByMe);
      return {
        headline: canStart
          ? t('masterArena.turnTracker.banner.initiativeNeededHeadlineMaster')
          : t('masterArena.turnTracker.banner.initiativeNeededHeadlinePlayer'),
        subtext: canStart
          ? t('masterArena.turnTracker.banner.initiativeNeededSubtextMaster')
          : t('masterArena.turnTracker.banner.initiativeNeededSubtextPlayer'),
      };
    }

    case 'paused':
      return {
        headline: t('masterArena.turnTracker.banner.pausedHeadline'),
        subtext: isMasterOrLocal
          ? t('masterArena.turnTracker.banner.pausedSubtextMaster')
          : t('masterArena.turnTracker.banner.pausedSubtextPlayer'),
      };

    case 'reaction_pending': {
      const waitLabel =
        banner.ownerLabel ||
        t('masterArena.turnTracker.banner.defenderFallback');
      const defenderName =
        pendingReactionPrompt?.defenderName || banner.actorName || waitLabel;
      const attackerName =
        pendingReactionPrompt?.attackerName || fallbackAttackerName || '';
      const resolvedMove = pendingReactionPrompt
        ? movesMap?.[pendingReactionPrompt.moveId]
        : fallbackMove;
      const moveName = resolvedMove
        ? getLocalizedMoveName(resolvedMove, lang)
        : pendingReactionPrompt?.moveName || '';

      if (banner.actionRequiredByMe) {
        return {
          headline:
            moveName && attackerName
              ? t('masterArena.turnTracker.banner.reactionYouHeadline', {
                  move: moveName,
                  attacker: attackerName,
                })
              : t('masterArena.turnTracker.banner.reactionYouHeadlineGeneric'),
          subtext: t('masterArena.turnTracker.banner.reactionYouSubtext', {
            defender: defenderName,
          }),
        };
      }

      if (banner.masterCanOverride) {
        return {
          headline: t(
            'masterArena.turnTracker.banner.reactionWaitingHeadline',
            { owner: waitLabel },
          ),
          subtext: moveName
            ? t('masterArena.turnTracker.banner.reactionOverrideSubtext', {
                defender: defenderName,
                move: moveName,
              })
            : t(
                'masterArena.turnTracker.banner.reactionOverrideSubtextGeneric',
                { defender: defenderName },
              ),
        };
      }

      return {
        headline: t('masterArena.turnTracker.banner.reactionWaitingHeadline', {
          owner: waitLabel,
        }),
        subtext:
          moveName && attackerName
            ? t('masterArena.turnTracker.banner.reactionWaitingSubtext', {
                defender: defenderName,
                move: moveName,
                attacker: attackerName,
              })
            : t(
                'masterArena.turnTracker.banner.reactionWaitingSubtextGeneric',
                { defender: defenderName },
              ),
      };
    }

    case 'resolve_hit': {
      const canResolve = Boolean(banner.actionRequiredByMe);
      return {
        headline: canResolve
          ? t('masterArena.turnTracker.banner.resolveHitHeadlineReady')
          : t('masterArena.turnTracker.banner.resolveHitHeadlineWaiting'),
        subtext: canResolve
          ? t('masterArena.turnTracker.banner.resolveHitSubtextReady')
          : t('masterArena.turnTracker.banner.resolveHitSubtextWaiting'),
      };
    }

    case 'blocking_status': {
      const actorName =
        banner.actorName || t('masterArena.turnTracker.combatantFallback');
      const status = blockingStatusLabel?.trim();
      return {
        headline: t('masterArena.turnTracker.banner.blockingHeadline', {
          actor: actorName,
        }),
        subtext: status
          ? t('masterArena.turnTracker.banner.blockingSubtext', { status })
          : t('masterArena.turnTracker.banner.blockingSubtextGeneric'),
      };
    }

    case 'end_round': {
      const canEnd = Boolean(banner.actionRequiredByMe);
      return {
        headline: t('masterArena.turnTracker.banner.endRoundHeadline', {
          round: safeRound,
        }),
        subtext: canEnd
          ? t('masterArena.turnTracker.banner.endRoundSubtextMaster')
          : t('masterArena.turnTracker.banner.endRoundSubtextPlayer'),
      };
    }

    case 'active_turn':
    default: {
      const actorName =
        banner.actorName || t('masterArena.turnTracker.combatantFallback');
      const ownerLabel =
        banner.ownerLabel ||
        t('masterArena.turnTracker.banner.playerFallback');
      const actionsUsed = Number.isFinite(banner.actionsUsed)
        ? Math.max(0, Math.floor(banner.actionsUsed))
        : 0;
      const maxActions = Number.isFinite(banner.maxActions)
        ? Math.max(1, Math.floor(banner.maxActions))
        : 5;
      const nextRequired = Number.isFinite(banner.nextActionRequiredSuccesses)
        ? Math.max(1, Math.floor(banner.nextActionRequiredSuccesses))
        : Math.min(maxActions, actionsUsed + 1);

      const headline = banner.isMyControlledActor
        ? t('masterArena.turnTracker.banner.activeTurnYouHeadline', {
            actor: actorName,
            round: safeRound,
          })
        : t('masterArena.turnTracker.banner.activeTurnOtherHeadline', {
            actor: actorName,
            owner: ownerLabel,
          });

      if (!banner.actorName) {
        return {
          headline,
          subtext: t('masterArena.turnTracker.banner.activeTurnRoundSubtext', {
            round: safeRound,
          }),
        };
      }

      const parts = [
        t('masterArena.turnTracker.banner.activeTurnActionsSubtext', {
          used: actionsUsed,
          max: maxActions,
        }),
      ];
      if (actionsUsed > 0) {
        parts.push(
          t('masterArena.turnTracker.actionDifficulty', {
            successes: nextRequired,
          }),
        );
      }
      if (banner.needsAttackerSync) {
        parts.push(t('masterArena.turnTracker.banner.needsAttackerSync'));
      }

      return {
        headline,
        subtext: parts.join(' · '),
      };
    }
  }
}

export interface LocalizedTurnTrackerLogParams {
  event: 'roll' | 'advance' | 'next_round' | 'freeplay' | 'delay' | 'jump';
  actorName?: string;
  round?: number;
  paused?: boolean;
}

export function formatLocalizedTurnTrackerLog(
  params: LocalizedTurnTrackerLogParams,
  t: ArenaTranslateFn,
): string {
  const round = params.round ?? 1;
  const actor =
    params.actorName?.trim() || t('arena.turnTracker.combatantFallback');

  switch (params.event) {
    case 'roll':
      return params.actorName
        ? t('arena.turnTracker.log.rollWithActor', {
            round,
            actor: params.actorName,
          })
        : t('arena.turnTracker.log.roll', { round });
    case 'advance':
      return params.actorName
        ? t('arena.turnTracker.log.advance', { actor: params.actorName })
        : t('arena.turnTracker.log.advanceEndRound', { round });
    case 'next_round':
      return params.actorName
        ? t('arena.turnTracker.log.nextRoundWithActor', {
            round,
            actor: params.actorName,
          })
        : t('arena.turnTracker.log.nextRound', { round });
    case 'freeplay':
      return params.paused
        ? t('arena.turnTracker.log.freeplayPaused')
        : t('arena.turnTracker.log.freeplayResumed');
    case 'delay':
      return t('arena.turnTracker.log.delay', { actor });
    case 'jump':
      return t('arena.turnTracker.log.jump', { actor });
  }
}
