import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  RefreshCw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  FREE_SWITCHES_PER_ROUND,
  SOFT_MAX_ACTIONS_PER_ROUND,
  getNextActionNumberForEntry,
  isOverRoundActionLimit,
  isOverRoundSwitchLimit,
} from '../../engine';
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
  resolvePlayerViewOwnerBadge,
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
          aria-label="Vittoria incontro"
          className="pr-card-editorial border-2 border-[var(--pr-accent-emerald)]/65"
        >
          <div className="space-y-2.5 p-3.5 text-xs text-[var(--pr-text)]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-display text-sm font-extrabold text-[var(--pr-accent-emerald)]">
                  🏆 Vittoria! Incontro concluso
                </p>
                <p className="mt-0.5 text-[var(--pr-text-muted)]">
                  {p.victoryBanner.reasonLabel}
                </p>
              </div>
              {!p.isLive && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/14 px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-gold)]">
                    +₽{p.victoryBanner.summary.suggestedMoney}
                  </span>
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-sky)]">
                    +{p.victoryBanner.summary.suggestedTrainingPoints} PA
                  </span>
                </div>
              )}
            </div>

            {p.isLive ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--pr-text)]">
                  🏆 Vittoria! In attesa della chiusura lotta e ricompense del
                  Master...
                </p>
                {p.onDismissVictoryBanner && (
                  <button
                    type="button"
                    onClick={p.onDismissVictoryBanner}
                    className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                  >
                    Nascondi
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
                    🏆 Riscuoti Ricompense &amp; Pulisci Arena
                  </button>
                )}
                {p.onDismissVictoryBanner && (
                  <button
                    type="button"
                    onClick={p.onDismissVictoryBanner}
                    className="pr-btn-secondary min-h-10 px-3 py-2 text-xs"
                  >
                    Continua Scena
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
          aria-label="Abilità d'ingresso in attesa"
          className="space-y-2"
        >
          {pendingEntryAbilities.map((prompt) => (
            <div
              key={prompt.id}
              className="pr-card-editorial border-2 border-[var(--pr-accent-teal)]/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
                <div className="min-w-0 flex-1">
                  <p className="font-display font-extrabold text-[var(--pr-accent-teal)]">
                    ✨ Abilità d&apos;Ingresso — {prompt.pokemonName} (
                    {prompt.abilityNameIt})
                  </p>
                  <p className="mt-0.5 text-[var(--pr-text-muted)]">
                    {prompt.summaryIt}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {p.onApplyEntryAbility && (
                    <button
                      type="button"
                      onClick={() => p.onApplyEntryAbility?.(prompt.id)}
                      className="min-h-9 rounded-lg bg-[var(--pr-accent-teal)] px-3 text-xs font-extrabold text-[var(--pr-on-teal)] transition-opacity hover:opacity-90"
                    >
                      Applica
                    </button>
                  )}
                  {p.onDismissEntryAbility && (
                    <button
                      type="button"
                      onClick={() => p.onDismissEntryAbility?.(prompt.id)}
                      className="pr-btn-secondary min-h-9 px-2.5 py-1 text-xs"
                    >
                      Ignora
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {masterReq && (
        <section
          role="region"
          aria-label="Richiesta del Master in Arena"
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
                    Richiesta del Master — {masterReqLabel} (
                    {masterReq.subject === 'trainer' ? 'Allenatore' : 'Pokémon'})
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
                  aria-label="Chiudi richiesta del Master"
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
                      Schiva ora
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
                        Contrasta ora
                      </button>
                    )}
                  {masterReq.reaction === 'arena_action' &&
                    panel !== 'fight' && (
                      <button
                        type="button"
                        onClick={() => setPanel('fight')}
                        className="pr-btn-primary min-h-10 px-3.5 py-1.5 text-xs"
                      >
                        Apri LOTTA
                      </button>
                    )}
                  {p.onCompleteMasterRequest &&
                    (() => {
                      const actorName =
                        masterReq.subject === 'trainer'
                          ? p.trainer.name.trim() || 'Allenatore'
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
                                ? 'Il Pokémon attivo è KO'
                                : 'Non controlli il Pokémon attivo'
                              : undefined
                          }
                          onClick={() =>
                            p.onCompleteMasterRequest?.(
                              `${masterReqLabel} eseguita${actorName ? ` (${actorName})` : ''}`,
                            )
                          }
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Conferma {masterReqLabel}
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
                      Apri SQUADRA
                    </button>
                  )}
                  <span className="text-[11px] text-[var(--pr-text-muted)]">
                    Scegli un Pokémon in SQUADRA per completare automaticamente.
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
                                ? 'Il Pokémon selezionato è KO'
                                : 'Non controlli il Pokémon attivo'
                              : undefined
                          }
                          onClick={() =>
                            p.onCompleteMasterRequest?.(
                              `${masterReqLabel}: ${attackerDisplay}`,
                            )
                          }
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/14 px-3 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Conferma {attackerDisplay}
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
        );
        const currentRoundNumber = turnTracker?.round ?? p.arena.round;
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
            aria-label="Regia Turno — A chi tocca adesso?"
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
                      Round {currentRoundNumber}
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
                      title={`Azioni usate nel round: ${turnBanner.actionsUsed}/${turnBanner.maxActions}`}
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
                        className="font-mono-num rounded bg-[var(--pr-accent-gold)]/16 px-1 text-[var(--pr-accent-gold)]"
                        title={`Difficoltà prossima azione (Corebook v3.0): ${turnBanner.nextActionRequiredSuccesses} successi`}
                      >
                        Diff. {turnBanner.nextActionRequiredSuccesses} succ.
                      </span>
                    )}
                  </span>
                )}
              </div>

              {turnBanner.actionRequiredByMe && (
                <div className="flex shrink-0 items-center">
                  {turnBanner.phase === 'initiative_needed' &&
                    !isLiveNonMaster &&
                    p.onStartBattleTurnTracker && (
                      <button
                        type="button"
                        onClick={p.onStartBattleTurnTracker}
                        className="pr-btn-primary min-h-9 px-3 py-1.5 text-xs"
                      >
                        🎲 Avvia Turni (Iniziativa)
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
                          ? '✨ Risolvi Mossa'
                          : '⚡ Risolvi Colpo'}
                      </button>
                    )}

                  {turnBanner.phase === 'blocking_status' &&
                    p.onConsumeBlockingStatusAndAdvance && (
                      <button
                        type="button"
                        onClick={p.onConsumeBlockingStatusAndAdvance}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-crimson)] transition-opacity hover:opacity-90"
                      >
                        ⚡ Consuma stato e passa turno
                      </button>
                    )}

                  {turnBanner.phase === 'end_round' && canAdvanceTurn && (
                    <button
                      type="button"
                      onClick={p.onEndRound}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-teal)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-teal)] transition-opacity hover:opacity-90"
                    >
                      🏁 Chiudi Round → Round {currentRoundNumber + 1}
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
                        🎯 Metti in azione{' '}
                        {turnBanner.actorName
                          ? formatDisplayName(turnBanner.actorName)
                          : 'Attivo'}
                      </button>
                    ) : (
                      canAdvanceTurn &&
                      p.onCompleteTurn &&
                      !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
                        <button
                          type="button"
                          onClick={p.onCompleteTurn}
                          className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs font-bold"
                        >
                          {nextTurnEntry
                            ? `Passa a ${formatDisplayName(nextTurnEntry.displayName)} →`
                            : 'Concludi Turno →'}
                        </button>
                      )
                    ))}
                </div>
              )}
            </div>

            <div className="space-y-0.5">
              <p className="font-display text-sm font-extrabold leading-snug text-[var(--pr-text)] sm:text-[15px]">
                {turnBanner.headlineIt}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-snug text-[var(--pr-text-muted)]">
                <span>{turnBanner.subtextIt}</span>
                {turnTracker?.active && (
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--pr-surface)]/80 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]">
                    <span className="text-[var(--pr-text-muted)]">Dopo:</span>
                    {nextTurnPreview?.shouldEndRound
                      ? `Fine Round ${currentRoundNumber}`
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
          aria-label="Striscia Turni"
          className="overflow-hidden rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-1.5 text-white">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#B82525] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                Tracker Turni
              </span>
              <span className="font-mono-num text-xs font-extrabold text-white">
                Round {turnTracker.round}
              </span>
              {trickRoomActive && (
                <span className="rounded border border-[#A76EC2]/60 bg-[#A76EC2]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#F3E8FF]">
                  Distortozona ⇅
                </span>
              )}
              {turnTracker.freeplayPaused && (
                <span className="rounded border border-[#E8B13E]/60 bg-[#E8B13E]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#F9EAC7]">
                  Pausa Roleplay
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
                ? 'KO'
                : isCurrent
                  ? 'DI TURNO'
                  : entry.turnCompleted
                    ? 'Ha agito'
                    : entry.delayed
                      ? 'Ritardato'
                      : null;
              const entryDisplayName = isTrainerEntry
                ? entry.displayName
                : formatDisplayName(entry.displayName);
              const entryOwnerBadge = isTrainerEntry
                ? null
                : resolvePlayerViewOwnerBadge(entry.refId, p.groups);

              return (
                <div
                  key={entry.refId}
                  className={`flex min-w-[148px] shrink-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-xs transition-colors ${
                    isCurrent
                      ? 'border-2 border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12'
                      : isKo
                        ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-55'
                        : entry.turnCompleted
                          ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-75'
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
                      <span className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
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
                        title={`Azioni nel Round: ${entry.actionsUsed}/${SOFT_MAX_ACTIONS_PER_ROUND}`}
                        className={`text-[10px] leading-none tracking-tight ${
                          overLimit
                            ? 'text-[var(--pr-accent-gold)]'
                            : 'text-[var(--pr-accent-teal)]'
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
                            ? 'text-[var(--pr-accent-gold)]'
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
                                  : 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      )}
                      {pkmn?.chargingMove && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]">
                          ⚡ Carica: {pkmn.chargingMove.moveNameIt}
                        </span>
                      )}
                      {pkmn?.outOfRange && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky)]">
                          🕳️ Fuori Tiro: {pkmn.outOfRange.moveNameIt}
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
              aria-label="Azioni rapide turno Allenatore"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/12 px-3 py-2 text-xs text-[var(--pr-text)]"
            >
              <span className="font-display font-extrabold text-[var(--pr-accent-emerald)]">
                🎯 È IL TURNO DEL TUO ALLENATORE! ({activeTurnEntry.displayName})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBagFeedbackState(null);
                    setPanel('bag');
                  }}
                  className="min-h-8 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/22"
                >
                  BORSA
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('capture')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-accent-sky)]/14 px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/22"
                >
                  <PokeballIcon size={12} className="shrink-0" />
                  CATTURA
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('actions')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-teal)]/55 bg-[var(--pr-accent-teal)]/14 px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-teal)] hover:bg-[var(--pr-accent-teal)]/22"
                >
                  <D6SuccessIcon size={12} className="shrink-0" />
                  AZIONI
                </button>
                {canAdvanceTurn &&
                  p.onCompleteTurn &&
                  !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
                    <button
                    type="button"
                    onClick={p.onCompleteTurn}
                    className="min-h-8 rounded-lg bg-[var(--pr-accent-emerald)] px-2.5 text-[11px] font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                  >
                    Concludi Turno →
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
                <strong>{activeTurnEntry.displayName}</strong> ha già raggiunto{' '}
                <span className="font-mono-num font-bold">
                  {activeTurnEntry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                </span>{' '}
                azioni in questo Round (limite morbido — puoi comunque
                proseguire).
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
                <strong>{activeTurnEntry.displayName}</strong> ha superato i{' '}
                <span className="font-mono-num font-bold">
                  {FREE_SWITCHES_PER_ROUND}
                </span>{' '}
                cambi gratuiti nel Round (
                <span className="font-mono-num font-bold">
                  {activeTurnEntry.switchesUsedThisRound}
                </span>{' '}
                cambi — avviso morbido).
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
            aria-label="Subentro rapido Multi-KO"
            className="pr-card-editorial border-2 border-[var(--pr-accent-crimson)]/65"
          >
            <div className="space-y-2.5 px-3.5 py-3 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-sm font-extrabold text-[var(--pr-accent-crimson-text)]">
                  🔄 Scegli i sostituti ({playerMultiKoSlots.length} Pokémon KO)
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
                        Sostituisci {slot.koName} (KO)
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
                                ? `${mon.nickname} (${mon.currentHp} PS)`
                                : candId}
                            </option>
                          );
                        })}
                        <option value="__none__">Lascia vuoto</option>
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
                Manda in campo i sostituti
              </button>
            </div>
          </section>
        )}

      {/* Banner Pivot d'Emergenza (Fuggifuggi / Passoindietro) */}
      {isLocalEmergencyPivot && p.pendingEmergencyPivot && (
        <section
          role="region"
          aria-label="Uscita d'Emergenza"
          className="pr-card-editorial border-2 border-[var(--pr-accent-gold)]/65"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
            <div className="space-y-0.5">
              <p className="font-display text-sm font-extrabold text-[var(--pr-accent-gold)]">
                🏃 Uscita d&apos;Emergenza! {p.pendingEmergencyPivot.fromNickname}{' '}
                è sceso ≤ 50% PS: scegli un sostituto gratuito (Pivot)
              </p>
              {emergencyPivotCandidates.length === 0 && (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Nessun compagno vivo disponibile per il cambio.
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
                    Manda {cand.pokemon.nickname} ({cand.pokemon.currentHp} PS)
                  </button>
                ))}
              {p.onDismissEmergencyPivot && (
                <button
                  type="button"
                  onClick={p.onDismissEmergencyPivot}
                  className="pr-btn-secondary min-h-9 px-2.5 py-1.5 text-xs"
                >
                  Resta in campo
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
                      <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-violet)]">
                        🔄 Staffetta pronta!
                      </span>
                      <span>Chi mandi in campo?</span>
                    </>
                  ) : (
                    <span>
                      {ownsPivotSource && p.pendingPivotSwitch
                        ? `Cambio Pivot (${p.pendingPivotSwitch.moveNameIt}) — Chi mandi in campo?`
                        : `${p.attacker?.nickname ?? 'Il tuo Pokémon'} è KO (0 PS) — Chi mandi in campo?`}
                    </span>
                  )}
                </div>
                {ownsPivotSource && p.pendingPivotSwitch?.isBatonPass && (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {p.pendingPivotSwitch.batonPassSummaryNotes &&
                  p.pendingPivotSwitch.batonPassSummaryNotes.length > 0
                    ? `Trasferisce: ${p.pendingPivotSwitch.batonPassSummaryNotes.join(' • ')}`
                    : 'Trasferisce modificatori e stati compatibili al subentrante.'}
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
              Scegli sostituto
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
  const {
    setPanel,
    setRolledMoveMeta,
    isLiveNonMaster,
    hideCombatBreakdownDetails,
    isAttackerKo,
    turnTracker,
    combatantByRefId,
    activeTurnEntry,
    canAdvanceTurn,
    nextTurnPreview,
    nextTurnCombatantName,
    activeTurnBlockingLabel,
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
      {/* Banner 1-tocco Tentennamento / Ricarica e pulsante assistito Concludi Turno */}
      {canAdvanceTurn && activeTurnEntry && (
        <div className="space-y-2">
          {activeTurnBlockingLabel && p.onConsumeBlockingStatusAndAdvance && (
            <button
              type="button"
              onClick={p.onConsumeBlockingStatusAndAdvance}
              className="pr-card-editorial flex min-h-12 w-full items-center justify-between gap-2 border-2 border-[var(--pr-accent-crimson)]/70 px-4 py-2.5 text-left text-xs font-extrabold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span>
                ⚡ {activeTurnEntry.displayName} non può agire (
                {activeTurnBlockingLabel}) → Consuma stato e passa turno
              </span>
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          )}

          {p.onCompleteTurn &&
            !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
              <button
              type="button"
              onClick={p.onCompleteTurn}
              className={`font-display flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold transition-opacity hover:opacity-90 ${
                p.hitResolved || nextTurnPreview?.shouldEndRound
                  ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)] ring-2 ring-[var(--pr-accent-emerald)]/40 shadow-sm'
                  : 'bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
              }`}
            >
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {nextTurnPreview?.shouldEndRound
                  ? `Chiudi Round ${turnTracker?.round ?? p.arena.round} → Round ${(turnTracker?.round ?? p.arena.round) + 1}`
                  : `Concludi Turno → ${nextTurnCombatantName ?? 'Prossimo Combattente'}`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Finestra di Reazione Automatica Live 1-tocco (parallela, non bloccante) */}
      {evaluatedPendingReactions.length > 0 && (
        <div className="space-y-2.5">
          {evaluatedPendingReactions.map(({ prompt, permission }) => {
            const succText = prompt.isNeverMiss
              ? 'colpo sicuro'
              : `${prompt.accuracySuccesses} ${
                  prompt.accuracySuccesses === 1 ? 'successo' : 'successi'
                }`;
            const succShortText = prompt.isNeverMiss
              ? 'colpo sicuro'
              : `${prompt.accuracySuccesses} succ.`;

            if (!permission.canRespond) {
              return (
                <div
                  key={`pending-react-wait-${prompt.id}`}
                  role="status"
                  aria-label={`In attesa della reazione per ${prompt.defenderName}`}
                  className="pr-card flex items-start gap-2 border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5 text-xs text-[var(--pr-text-muted)]"
                >
                  <span aria-hidden="true" className="shrink-0">
                    ⏳
                  </span>
                  <p className="leading-snug">
                    <strong className="font-semibold text-[var(--pr-text)]">
                      Attacco dichiarato ({prompt.moveName} · {succShortText})
                    </strong>{' '}
                    — In attesa della reazione di{' '}
                    <strong className="font-semibold text-[var(--pr-text)]">
                      {permission.waitingForLabel || 'Difensore'}
                    </strong>{' '}
                    per{' '}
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
                aria-label={`Finestra di Reazione Live per ${prompt.defenderName}`}
                className="pr-card-editorial border-2 border-[var(--pr-accent-crimson)]/75"
              >
                <div className="space-y-3 p-3.5 text-[var(--pr-text)]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--pr-accent-crimson)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[var(--pr-on-crimson)]">
                        🛡️ TOCCA A TE REAGIRE!
                      </span>
                      {permission.isMasterOverride && (
                        <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                          Override Master ({permission.waitingForLabel})
                        </span>
                      )}
                    </div>
                    <p className="font-display text-sm font-extrabold leading-snug text-[var(--pr-text)]">
                      {prompt.defenderName} sotto attacco da{' '}
                      {prompt.attackerName} con {prompt.moveName} · {succText}
                    </p>
                    {redirectedFromName && (
                      <p className="text-[11px] font-bold text-[var(--pr-accent-gold)]">
                        🔀 Rediretto da {redirectedFromName}
                      </p>
                    )}
                    <p className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      Azioni nel Round: {defActionsUsed}/
                      {SOFT_MAX_ACTIONS_PER_ROUND}
                      {' • Schivata/Contrasto ignorano Azioni Multiple'}
                      {nextDefRequiredSuccesses > 1
                        ? ` • Mosse di Reazione: ${nextDefRequiredSuccesses} successi richiesti`
                        : ' • Mosse di Reazione: 1 successo richiesto'}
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
                        Schiva
                      </span>
                      {prompt.isNeverMiss && (
                        <span className="text-[10px] font-bold opacity-90">
                          Infallibile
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
                      className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-[var(--pr-accent-violet)]/70 bg-[var(--pr-accent-violet)]/16 px-4 py-2 text-sm font-extrabold text-[var(--pr-accent-violet)] transition-colors hover:bg-[var(--pr-accent-violet)]/24 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <D6SuccessIcon size={15} className="shrink-0" />
                        Contrasta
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
                            ? 'cursor-not-allowed border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] opacity-65'
                            : 'border-[var(--pr-accent-teal)]/70 bg-[var(--pr-accent-teal)]/14 text-[var(--pr-accent-teal)] hover:bg-[var(--pr-accent-teal)]/22'
                        }`}
                      >
                        <span className="flex flex-wrap items-center justify-center gap-1">
                          <MoveCategoryIcon
                            category={entry.move.category}
                            size={13}
                            className="shrink-0"
                          />
                          <span>{entry.move.nameIt}</span>
                          {entry.priorityTag && (
                            <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]">
                              [{entry.priorityTag}]
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          {entry.targetImmune
                            ? 'Buio immune a Burla'
                            : entry.move.reaction
                              ? `Reazione ${entry.move.reaction}`
                              : entry.move.lateReaction
                                ? `Tardiva ${entry.move.lateReaction}`
                                : 'Reazione 1'}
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
                        <span>💥 Incassa</span>
                        <span className="text-[10px] font-normal text-[var(--pr-text-muted)]">
                          0 azioni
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
            aria-label="Riepilogo colpo multi-bersaglio"
            className="pr-card-editorial border border-[var(--pr-accent-emerald)]/55"
          >
            <div className="space-y-2 p-3 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display font-extrabold text-[var(--pr-accent-emerald)]">
                  📊 Esito {p.lastMultiTargetSummary.moveName}
                </p>
                {p.lastMultiTargetSummary.moxieGain > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-[10px] font-black text-[var(--pr-accent-gold)]">
                    🔥 Arroganza +{p.lastMultiTargetSummary.moxieGain} Forza!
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
                          <span className="rounded border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-accent-teal)]/14 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-teal)]">
                            {row.badgeText}
                          </span>
                        )}
                        {row.isKo && (
                          <span className="rounded bg-[var(--pr-accent-crimson)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-crimson)]">
                            💀 KO!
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
      {attackerPendingTwoTurn && p.attacker && (
        <section
          role="region"
          aria-label="Mossa a 2 turni pronta"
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
              {attackerIsOutOfRange ? '🕳️' : '⚡'} {p.attacker.nickname} è
              pronto:{' '}
              <span className="underline">
                {attackerPendingTwoTurn.moveNameIt}
              </span>{' '}
              (Turno 2/2)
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
                            ? 'Il Pokémon è KO'
                            : 'Seleziona un bersaglio valido'
                          : undefined
                      }
                      onClick={() => {
                        setRolledMoveMeta({ resultKey: null, moveLabel: '' });
                        p.onReleaseTwoTurnMove?.();
                        setPanel(null);
                      }}
                      className="pr-btn-primary min-h-11 flex-1 px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                    >
                      <D6SuccessIcon size={14} className="shrink-0" />
                      Rilascia {attackerPendingTwoTurn.moveNameIt}!
                    </button>
                  );
                })()}
              {p.onCancelTwoTurnMove && (
                <button
                  type="button"
                  onClick={p.onCancelTwoTurnMove}
                  className="pr-btn-secondary min-h-11 px-3 py-2 text-xs"
                >
                  Annulla carica
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
