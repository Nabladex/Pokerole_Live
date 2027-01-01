import { memo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  SOFT_MAX_ACTIONS_PER_ROUND,
  calculateTrainerDerivedStats,
  isOverRoundActionLimit,
  normalizeTrainer,
} from '../../engine';
import {
  getLocalizedMoveName,
  useI18n,
} from '../../i18n';
import { D6SuccessIcon } from '../icons';
import { AccessibleIconBadge } from '../icons/CorebookSymbols';
import { PokemonSprite } from '../PokemonSprite';
import { formatLocalizedTurnBanner } from './arenaTurnTrackerI18n';
import type { ArenaTurnTrackerBarCtx } from './masterUiTypes';

export const ArenaTurnTrackerBar = memo(function ArenaTurnTrackerBar({
  ctx,
}: {
  ctx: ArenaTurnTrackerBarCtx;
}) {
  const {
    data,
    trainer,
    normalizedTrainer,
    roomPlayerId,
    isLive,
    activeDefenseMode,
    activeArena,
    activeBattlefield,
    activeNpcRoster,
    roomCombatants,
    allLocalCombatants,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    activeTurnTracker,
    isTrackerAutoCounting,
    sortedTurnEntries,
    activeTurnEntry,
    attackerTurnEntry,
    activeNpcTrainer,
    roomPlayersList,
    canAdvanceCurrentTurn,
    scheduleBannerScroll,
    resolveTrainerEntryHp,
    resolveCombatantByRef,
    handleStartBattleRollInitiatives,
    addCombatantRefId,
    setAddCombatantRefId,
    switchLimitWarning,
    setSwitchLimitWarning,
    hpByRefId,
    nextTurnPreview,
    handleToggleTrickRoom,
    handleToggleFreeplayPause,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleAdjustTrackerActions,
    handleUpdateCombatantInitiative,
    handleDelayActiveTurn,
    handleJumpToTurn,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
    handleEndRound,
    handleResolveHitOneTap,
    handleSelectSlotAsAttacker,
    setMasterArenaTab,
    resolveMasterOwnerLabel,
    selectedMove,
    resolveHitBusy,
    masterTurnBanner,
    masterBannerTone,
    trickRoomActive,
  } = ctx;

  const { lang, t } = useI18n();

  const [editingInitRefId, setEditingInitRefId] = useState<string | null>(null);
  const [editingInitDraft, setEditingInitDraft] = useState<{
    refId: string;
    baseTotal: number;
    value: string;
  } | null>(null);

  const handleToggleInitEditor = (refId: string) => {
    setEditingInitRefId((prev) => (prev === refId ? null : refId));
    setEditingInitDraft(null);
  };

  const handleSelectInitiativeDie = (refId: string, die: number) => {
    setEditingInitDraft(null);
    handleUpdateCombatantInitiative(refId, { initiativeDie: die });
  };

  const handleStepInitiativeTotal = (
    refId: string,
    currentTotal: number,
    delta: number,
  ) => {
    setEditingInitDraft(null);
    handleUpdateCombatantInitiative(refId, {
      initiativeTotal: currentTotal + delta,
    });
  };

  const handleCommitInitiativeInput = (refId: string, rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setEditingInitDraft(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setEditingInitDraft(null);
      return;
    }
    setEditingInitDraft(null);
    handleUpdateCombatantInitiative(refId, {
      initiativeTotal: Math.trunc(parsed),
    });
  };

  const handleCloseInitEditor = (refId: string) => {
    if (editingInitDraft && editingInitDraft.refId === refId) {
      handleCommitInitiativeInput(refId, editingInitDraft.value);
    }
    setEditingInitRefId(null);
  };

  const nextTurnEntry = nextTurnPreview?.nextActiveRefId
    ? sortedTurnEntries.find((e) => e.refId === nextTurnPreview.nextActiveRefId) ??
      null
    : null;
  const nextTurnOwnerLabel = nextTurnEntry
    ? resolveMasterOwnerLabel(nextTurnEntry.ownerId, nextTurnEntry.refId)
    : null;

  const activeBlockingStatusLabel = (() => {
    if (
      !activeTurnTracker.active ||
      !activeTurnEntry ||
      activeTurnEntry.entityKind === 'trainer'
    ) {
      return null;
    }
    const activePkmn = resolveCombatantByRef(activeTurnEntry.refId);
    const isFlinched = Boolean(activePkmn?.flinched);
    const isRecharging =
      (activeTurnEntry.refId === attackerRefId &&
        Boolean(activeBattlefield.attackerMustRecharge)) ||
      (activeTurnEntry.refId === defenderRefId &&
        Boolean(activeBattlefield.defenderMustRecharge));
    if (!isFlinched && !isRecharging) return null;
    return [
      isFlinched ? t('masterArena.blocking.flinched') : null,
      isRecharging ? t('masterArena.blocking.recharging') : null,
    ]
      .filter(Boolean)
      .join(t('masterArena.blocking.joinAnd'));
  })();

  const localizedTurnBanner = formatLocalizedTurnBanner({
    banner: masterTurnBanner,
    round: activeTurnTracker.round || activeArena.round,
    isLive,
    isMaster: true,
    blockingStatusLabel: activeBlockingStatusLabel,
    fallbackAttackerName: attacker?.nickname ?? null,
    fallbackMove: selectedMove ?? null,
    movesMap: data.movesMap,
    lang,
    t,
  });

  return (
    <>
      {/* Regia Turno & Ordine di Iniziativa unificati */}
      <section
        aria-label={t('masterArena.turnTracker.sectionAria')}
        role="status"
        className={`rounded-2xl border shadow-sm transition-colors ${masterBannerTone.container}`}
      >
        <div className="space-y-2 p-2.5 sm:space-y-2.5 sm:p-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
            {/* Sinistra: Stato turno attuale + Dopo */}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1 text-[10px] sm:gap-1.5 sm:text-[11px]">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${masterBannerTone.dot}`}
                  aria-hidden="true"
                />
                <span className="font-display hidden font-bold uppercase tracking-wider text-[var(--pr-text-muted)] sm:inline">
                  {t('masterArena.turnTracker.title')}
                </span>
                {masterTurnBanner.ownerLabel && (
                  <span
                    className={`hidden rounded-md border px-2 py-0.5 font-bold sm:inline-flex ${masterBannerTone.badge}`}
                  >
                    {masterTurnBanner.ownerLabel}
                  </span>
                )}
                {activeTurnTracker.active && masterTurnBanner.actorName && (
                  <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 font-semibold text-[var(--pr-text)] sm:px-2">
                    {t('masterArena.turnTracker.actionsCount', {
                      used: masterTurnBanner.actionsUsed,
                      max: masterTurnBanner.maxActions,
                    })}
                  </span>
                )}
                {activeTurnTracker.active &&
                  masterTurnBanner.nextActionRequiredSuccesses > 1 && (
                    <span className="font-mono-num hidden rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-gold-text)] sm:inline-flex">
                      {t('masterArena.turnTracker.actionDifficulty', {
                        successes: masterTurnBanner.nextActionRequiredSuccesses,
                      })}
                    </span>
                  )}
                {trickRoomActive && (
                  <span className="rounded border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                    {t('masterArena.turnTracker.trickRoomBadge')}
                  </span>
                )}
                {activeTurnTracker.freeplayPaused && (
                  <span className="rounded border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                    {t('masterArena.turnTracker.freeplayPauseBadge')}
                  </span>
                )}
              </div>

              <div className="font-display text-sm font-extrabold text-[var(--pr-text)]">
                {localizedTurnBanner.headline}
              </div>

              {(localizedTurnBanner.subtext || activeTurnTracker.active) && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--pr-text-muted)]">
                  {localizedTurnBanner.subtext && (
                    <span className="hidden sm:inline">
                      {localizedTurnBanner.subtext}
                    </span>
                  )}
                  {activeTurnTracker.active && (
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--pr-surface)]/80 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pr-text)]">
                      <span className="text-[var(--pr-text-muted)]">
                        {t('masterArena.turnTracker.nextLabel')}
                      </span>
                      {nextTurnPreview?.shouldEndRound
                        ? t('masterArena.turnTracker.endRoundLabel', {
                            round: activeArena.round,
                          })
                        : nextTurnEntry
                          ? `${nextTurnEntry.displayName}${nextTurnOwnerLabel ? ` (${nextTurnOwnerLabel})` : ''}`
                          : '—'}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Destra: UNA sola CTA contestuale + Strumenti turno */}
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:shrink-0">
              {masterTurnBanner.phase === 'initiative_needed' && (
                <button
                  type="button"
                  onClick={handleStartBattleRollInitiatives}
                  className="pr-btn-primary text-xs"
                >
                  <D6SuccessIcon size={14} />
                  <span>
                    {t('masterArena.turnTracker.rollInitiativeAndStart')}
                  </span>
                </button>
              )}

              {masterTurnBanner.phase === 'resolve_hit' && (
                <button
                  type="button"
                  disabled={resolveHitBusy}
                  onClick={() => {
                    void handleResolveHitOneTap();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                    selectedMove?.category === 'Support'
                      ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                      : 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                  }`}
                >
                  <span>
                    {selectedMove?.category === 'Support'
                      ? t('masterArena.turnTracker.resolveSupportMove')
                      : t('masterArena.turnTracker.resolveHit')}
                  </span>
                </button>
              )}

              {masterTurnBanner.phase === 'blocking_status' && (
                <button
                  type="button"
                  disabled={!canAdvanceCurrentTurn}
                  onClick={handleConsumeBlockingStatusAndAdvance}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3.5 py-2 text-xs font-bold text-[var(--pr-on-crimson)] transition-opacity hover:opacity-90 disabled:opacity-45"
                >
                  <span>
                    {t('masterArena.turnTracker.consumeBlockingAndAdvance')}
                  </span>
                </button>
              )}

              {masterTurnBanner.phase === 'end_round' && (
                <button
                  type="button"
                  onClick={handleEndRound}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-bold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                >
                  <span>
                    {t('masterArena.turnTracker.closeRoundNext', {
                      round: activeArena.round + 1,
                    })}
                  </span>
                </button>
              )}

              {masterTurnBanner.phase === 'active_turn' && (
                <>
                  {masterTurnBanner.needsAttackerSync &&
                  masterTurnBanner.actorRefId ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (masterTurnBanner.actorRefId) {
                          handleSelectSlotAsAttacker(
                            masterTurnBanner.actorRefId,
                          );
                          setMasterArenaTab('fight');
                        }
                      }}
                      className="pr-btn-primary text-xs"
                    >
                      <span>
                        {t('masterArena.turnTracker.returnToActor', {
                          name:
                            masterTurnBanner.actorName ??
                            t('masterArena.turnTracker.combatantFallback'),
                        })}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAdvanceCurrentTurn}
                      onClick={handleCompleteTurn}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-45 ${
                        nextTurnPreview?.shouldEndRound
                          ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                          : 'bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
                      }`}
                    >
                      <SkipForward
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>
                        {nextTurnPreview?.shouldEndRound
                          ? t('masterArena.turnTracker.closeRoundArrow', {
                              round: activeArena.round,
                            })
                          : nextTurnEntry
                            ? t('masterArena.turnTracker.passToNextArrow', {
                                name: nextTurnEntry.displayName,
                              })
                            : t('masterArena.turnTracker.endTurnArrow')}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDelayActiveTurn}
                    disabled={!activeTurnTracker.activeTurnRefId}
                    className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-45"
                  >
                    <Clock
                      className="h-3.5 w-3.5 text-[var(--pr-accent-gold-text)]"
                      aria-hidden="true"
                    />
                    <span>{t('masterArena.turnTracker.delayTurn')}</span>
                  </button>
                </>
              )}

              {masterTurnBanner.phase === 'paused' && (
                <button
                  type="button"
                  onClick={handleToggleFreeplayPause}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('masterArena.turnTracker.resumeTurns')}</span>
                </button>
              )}

              <details className="relative max-w-full min-w-0">
                <summary className="cursor-pointer list-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] [&::-webkit-details-marker]:hidden">
                  {t('masterArena.turnTracker.toolsSummary')}
                </summary>
                <div className="mt-1.5 flex max-w-full min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2 shadow-md sm:absolute sm:right-0 sm:z-20 sm:min-w-[300px]">
                  {activeTurnTracker.active && (
                    <button
                      type="button"
                      onClick={handleStartBattleRollInitiatives}
                      className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-2 py-1 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/25"
                    >
                      <D6SuccessIcon size={12} />
                      <span>
                        {t('masterArena.turnTracker.rerollInitiatives')}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleTrickRoom}
                    aria-pressed={trickRoomActive}
                    title={t('masterArena.turnTracker.trickRoomTitle')}
                    className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition-colors ${
                      trickRoomActive
                        ? 'border-[var(--pr-accent-violet)]/70 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    <span>{t('masterArena.turnTracker.trickRoomBadge')}</span>
                  </button>

                  {activeTurnTracker.active && (
                    <>
                      {masterTurnBanner.phase !== 'active_turn' && (
                        <button
                          type="button"
                          onClick={handleDelayActiveTurn}
                          disabled={!activeTurnTracker.activeTurnRefId}
                          className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-45"
                        >
                          <Clock
                            className="h-3 w-3 text-[var(--pr-accent-gold)]"
                            aria-hidden="true"
                          />
                          <span>{t('masterArena.turnTracker.delayTurn')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleToggleFreeplayPause}
                        aria-pressed={activeTurnTracker.freeplayPaused}
                        className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                          activeTurnTracker.freeplayPaused
                            ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        {activeTurnTracker.freeplayPaused ? (
                          <Play className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Pause className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>
                          {activeTurnTracker.freeplayPaused
                            ? t('masterArena.turnTracker.resumeTracker')
                            : t('masterArena.turnTracker.freeplayPauseBadge')}
                        </span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={handleEndRound}
                    className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {t('masterArena.turnTracker.closeRoundShort', {
                        round: activeArena.round,
                      })}
                    </span>
                  </button>

                  {/* Aggiungi Combattente (rinforzi & Allenatori) */}
                  {(() => {
                    const trackedIds = new Set(
                      activeTurnTracker.entries.map((e) => e.refId),
                    );
                    const availablePokemonOptions = isLive
                      ? roomCombatants
                          .filter((c) => !trackedIds.has(c.refId))
                          .map((c) => ({
                            refId: c.refId,
                            label: `${c.pokemon.nickname} (${c.ownerName || (c.ownerId === 'wild' ? t('masterArena.turnTracker.wildShort') : '')})`,
                          }))
                      : allLocalCombatants
                          .filter((p) => !trackedIds.has(p.instanceId))
                          .map((p) => ({
                            refId: p.instanceId,
                            label: `${p.nickname} (${p.isWild ? t('masterArena.turnTracker.wildShort') : t('masterArena.turnTracker.teamShort')})`,
                          }));

                    const availableTrainerOptions: Array<{
                      refId: string;
                      label: string;
                    }> = [];
                    if (isLive) {
                      for (const p of roomPlayersList) {
                        const refId = `trainer:player:${p.playerId}`;
                        if (!trackedIds.has(refId)) {
                          availableTrainerOptions.push({
                            refId,
                            label: `🧑 ${p.trainerName}${p.playerId === roomPlayerId ? t('masterArena.turnTracker.youSuffix') : ''}`,
                          });
                        }
                      }
                    } else {
                      const refId = 'trainer:local';
                      if (!trackedIds.has(refId)) {
                        availableTrainerOptions.push({
                          refId,
                          label: `🧑 ${trainer.name.trim() || t('masterArena.turnTracker.trainerFallback')} (${t('masterArena.turnTracker.localSuffix')})`,
                        });
                      }
                    }
                    for (const npc of activeNpcRoster) {
                      const refId = `trainer:npc:${npc.id}`;
                      if (!trackedIds.has(refId)) {
                        availableTrainerOptions.push({
                          refId,
                          label: `🧑 ${npc.name} (${activeNpcTrainer?.id === npc.id ? t('masterArena.turnTracker.npcActiveSuffix') : t('masterArena.turnTracker.npcSuffix')})`,
                        });
                      }
                    }

                    if (
                      availablePokemonOptions.length === 0 &&
                      availableTrainerOptions.length === 0
                    ) {
                      return null;
                    }
                    return (
                      <div className="flex w-full min-w-0 flex-wrap items-center gap-1 pt-1">
                        <select
                          aria-label={t('masterArena.turnTracker.addCombatantAria')}
                          value={addCombatantRefId}
                          onChange={(e) => setAddCombatantRefId(e.target.value)}
                          className="min-h-6 min-w-0 max-w-full flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs text-[var(--pr-text)]"
                        >
                          <option value="">
                            {t('masterArena.turnTracker.addCombatantPlaceholder')}
                          </option>
                          {availablePokemonOptions.length > 0 && (
                            <optgroup
                              label={t('masterArena.turnTracker.optgroupPokemon')}
                            >
                              {availablePokemonOptions.map((opt) => (
                                <option key={opt.refId} value={opt.refId}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {availableTrainerOptions.length > 0 && (
                            <optgroup
                              label={t(
                                'masterArena.turnTracker.optgroupTrainers',
                              )}
                            >
                              {availableTrainerOptions.map((opt) => (
                                <option key={opt.refId} value={opt.refId}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        <button
                          type="button"
                          disabled={!addCombatantRefId}
                          onClick={() =>
                            handleAddCombatantToTracker(addCombatantRefId)
                          }
                          className="pr-target-min inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/15 px-2 py-1 text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:border-[var(--pr-border-strong)] disabled:bg-[var(--pr-surface-inset)] disabled:text-[var(--pr-text-muted)] disabled:opacity-75"
                          title={t('masterArena.turnTracker.addCombatantTitle')}
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('masterArena.turnTracker.addButton')}</span>
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </details>
            </div>
          </div>

        {/* Banner compatto Turno Allenatore (Blocco 2.2-D) */}
        {activeTurnTracker.active &&
          activeTurnEntry?.entityKind === 'trainer' && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-3 py-2 text-xs text-[var(--pr-accent-sky-text)]"
            >
              <div className="flex items-center gap-2">
                <span className="text-base" aria-hidden="true">
                  🧑
                </span>
                <span>
                  <strong>
                    {t('masterArena.turnTracker.trainerTurnStrong', {
                      name: activeTurnEntry.displayName,
                    })}
                  </strong>{' '}
                  {t('masterArena.turnTracker.trainerTurnNote')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!attacker || !defender || !attackerSpecies || !defenderSpecies}
                  title={
                    !attacker || !defender || !attackerSpecies || !defenderSpecies
                      ? t('masterArena.turnTracker.captureDisabledTitle')
                      : undefined
                  }
                  onClick={() => {
                    scheduleBannerScroll('arena-capture-section');
                  }}
                  className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t('masterArena.turnTracker.captureButton')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    scheduleBannerScroll('arena-maneuvers-section');
                  }}
                  className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('masterArena.turnTracker.maneuverButton')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    scheduleBannerScroll('arena-bag-section');
                  }}
                  className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('masterArena.turnTracker.bagButton')}
                </button>
              </div>
            </div>
          )}

        {/* Banner Tentennamento / Ricarica per il combattente di turno */}
        {activeTurnTracker.active &&
          activeTurnEntry &&
          activeTurnEntry.entityKind !== 'trainer' &&
          (() => {
            const activePkmn = resolveCombatantByRef(activeTurnEntry.refId);
            const isFlinched = Boolean(activePkmn?.flinched);
            const isRecharging =
              (activeTurnEntry.refId === attackerRefId &&
                Boolean(activeBattlefield.attackerMustRecharge)) ||
              (activeTurnEntry.refId === defenderRefId &&
                Boolean(activeBattlefield.defenderMustRecharge));
            if (!isFlinched && !isRecharging) return null;
            const statusText = [
              isFlinched ? t('masterArena.blocking.flinched') : null,
              isRecharging ? t('masterArena.blocking.recharging') : null,
            ]
              .filter(Boolean)
              .join(t('masterArena.blocking.joinAnd'));
            return (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-3 py-2 text-xs text-[var(--pr-accent-crimson-text)]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{activeTurnEntry.displayName}</strong>{' '}
                    {t('masterArena.turnTracker.blockingStatusIs')}{' '}
                    <strong>{statusText}</strong>{' '}
                    {t('masterArena.turnTracker.blockingStatusThisTurn')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleConsumeBlockingStatusAndAdvance}
                  disabled={!canAdvanceCurrentTurn}
                  className="pr-target-min inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1 text-xs font-bold text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)] disabled:opacity-45"
                >
                  <span>
                    {t('masterArena.turnTracker.consumeBlockingArrow')}
                  </span>
                </button>
              </div>
            );
          })()}

        {/* Avvisi morbidi (non bloccanti) su azioni > 5 o cambi > 2 */}
        {isTrackerAutoCounting &&
          attackerTurnEntry &&
          isOverRoundActionLimit(attackerTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs text-[var(--pr-accent-gold-text)]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span>
                <strong>{attackerTurnEntry.displayName}</strong>{' '}
                {t('masterArena.turnTracker.overActionLimitAfter', {
                  used: attackerTurnEntry.actionsUsed,
                  max: SOFT_MAX_ACTIONS_PER_ROUND,
                })}
              </span>
            </div>
          )}
        {switchLimitWarning && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs text-[var(--pr-accent-gold-text)]"
          >
            <span>{switchLimitWarning}</span>
            <button
              type="button"
              onClick={() => setSwitchLimitWarning(null)}
              aria-label={t('masterArena.turnTracker.dismissSwitchWarningAria')}
              className="pr-btn-compact rounded text-[var(--pr-accent-gold-text)] hover:text-[var(--pr-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Slot ordinati dei combattenti */}
        {!activeTurnTracker.active || sortedTurnEntries.length === 0 ? null : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {sortedTurnEntries.map((entry, idx) => {
              const isTrainerEntry = entry.entityKind === 'trainer';
              const pkmn = isTrainerEntry
                ? null
                : resolveCombatantByRef(entry.refId);
              const sp = pkmn ? data.speciesMap[pkmn.speciesId] : undefined;
              const currentHp =
                hpByRefId[entry.refId] ??
                (isTrainerEntry ? resolveTrainerEntryHp(entry) : pkmn?.currentHp ?? 0);
              const isKo = currentHp <= 0;
              const isCurrent =
                entry.refId === activeTurnTracker.activeTurnRefId && !isKo;
              const isNext =
                !isCurrent && !isKo && nextTurnEntry?.refId === entry.refId;
              const entryOwnerLabel = isTrainerEntry
                ? t('masterArena.turnTracker.trainerLabel')
                : resolveMasterOwnerLabel(entry.ownerId, entry.refId);
              const isFlinched = Boolean(pkmn?.flinched);
              const isRecharging =
                !isTrainerEntry &&
                ((entry.refId === attackerRefId &&
                  Boolean(activeBattlefield.attackerMustRecharge)) ||
                  (entry.refId === defenderRefId &&
                    Boolean(activeBattlefield.defenderMustRecharge)));
              const overLimit = isOverRoundActionLimit(entry);
              const isSelfTrainerEntry =
                isTrainerEntry &&
                (entry.refId === 'trainer:local' ||
                  (isLive && roomPlayerId && entry.ownerId === roomPlayerId));
              const normSelfTrainer = isSelfTrainerEntry
                ? (normalizedTrainer ?? normalizeTrainer(trainer))
                : null;
              const chargingMoveLabel = pkmn?.chargingMove
                ? getLocalizedMoveName(
                    data.movesMap[pkmn.chargingMove.moveId],
                    lang,
                  ) || pkmn.chargingMove.moveNameIt
                : null;
              const outOfRangeMoveLabel = pkmn?.outOfRange
                ? getLocalizedMoveName(
                    data.movesMap[pkmn.outOfRange.moveId],
                    lang,
                  ) || pkmn.outOfRange.moveNameIt
                : null;

              const isEditingInit = editingInitRefId === entry.refId;
              const initEditorId = `turn-init-editor-${idx}`;
              const isStandardInitFormula =
                entry.initiativeTotal ===
                entry.baseInitiative + entry.initiativeDie;
              const initInputValue =
                editingInitDraft &&
                editingInitDraft.refId === entry.refId &&
                editingInitDraft.baseTotal === entry.initiativeTotal
                  ? editingInitDraft.value
                  : String(entry.initiativeTotal);

              return (
                <div
                  key={entry.refId}
                  className={`flex shrink-0 flex-col justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                    isEditingInit
                      ? 'min-w-[238px] max-w-[264px]'
                      : 'min-w-[205px] max-w-[240px]'
                  } ${
                    isCurrent
                      ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/15 shadow-sm shadow-[var(--pr-accent-emerald)]/10'
                      : isNext
                        ? 'border-[var(--pr-accent-sky)]/65 bg-[var(--pr-accent-sky)]/10'
                        : isKo
                          ? 'border-dashed border-[var(--pr-border)] bg-[var(--pr-bg)]'
                          : entry.turnCompleted
                            ? 'border-dashed border-[var(--pr-border)] bg-[var(--pr-surface-inset)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <div className="shrink-0">
                        {isTrainerEntry ? (
                          <AccessibleIconBadge
                            label={t('masterArena.turnTracker.trainerLabel')}
                            icon="🧑"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/20 text-base"
                          />
                        ) : sp ? (
                          <PokemonSprite
                            species={sp}
                            typeChart={data.typeChart}
                            size="sm"
                          />
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--pr-surface-alt)] text-[10px] font-bold text-[var(--pr-text-muted)]">
                            #{idx + 1}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleJumpToTurn(entry.refId)}
                          title={
                            isTrainerEntry
                              ? t('masterArena.turnTracker.jumpTrainerTitle')
                              : t('masterArena.turnTracker.jumpCombatantTitle')
                          }
                          className="pr-btn-compact flex max-w-full items-center gap-1 text-left hover:opacity-90"
                        >
                          <span className="font-mono-num text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                            #{idx + 1}
                          </span>
                          <span
                            className={`truncate font-bold ${
                              isKo || entry.turnCompleted
                                ? 'text-[var(--pr-text-muted)]'
                                : 'text-[var(--pr-text)]'
                            }`}
                          >
                            {entry.displayName}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleInitEditor(entry.refId)}
                          aria-expanded={isEditingInit}
                          aria-controls={initEditorId}
                          title={t('masterArena.turnTracker.editInitiativeTitle')}
                          className={`pr-btn-compact font-mono-num mt-0.5 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                            isEditingInit
                              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] shadow-sm'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:border-[var(--pr-accent-gold)]/70 hover:text-[var(--pr-text)]'
                          }`}
                        >
                          <span>
                            {t('masterArena.turnTracker.initShort')}{' '}
                            <strong className="text-[var(--pr-accent-gold-text)]">
                              {entry.initiativeTotal}
                            </strong>{' '}
                            {isStandardInitFormula
                              ? `(${entry.baseInitiative}+${entry.initiativeDie})`
                              : `(${t('masterArena.turnTracker.initManualShort')})`}
                          </span>
                          <Pencil
                            className="h-2.5 w-2.5 shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                        {isTrainerEntry && (
                          <div className="font-mono-num text-[10px] text-[var(--pr-accent-sky-text)]">
                            {normSelfTrainer
                              ? (() => {
                                  const tDerived = calculateTrainerDerivedStats(
                                    normSelfTrainer,
                                    activeDefenseMode,
                                  );
                                  return t(
                                    'masterArena.turnTracker.trainerHpWill',
                                    {
                                      hp:
                                        normSelfTrainer.currentHp ??
                                        tDerived.maxHp,
                                      maxHp: tDerived.maxHp,
                                      will:
                                        normSelfTrainer.currentWill ??
                                        tDerived.maxWill,
                                      maxWill: tDerived.maxWill,
                                    },
                                  );
                                })()
                              : t('masterArena.turnTracker.trainerLabel')}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveCombatantFromTracker(entry.refId)}
                      aria-label={t(
                        'masterArena.turnTracker.removeFromTrackerAria',
                        { name: entry.displayName },
                      )}
                      title={t('masterArena.turnTracker.removeFromTrackerTitle')}
                      className="pr-btn-compact rounded p-0.5 text-[var(--pr-text-subtle)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-accent-crimson-text)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Inline Initiative Editor (1d6 quick buttons + manual total override) */}
                  {isEditingInit && (
                    <section
                      id={initEditorId}
                      aria-label={t('masterArena.turnTracker.initEditorAria', {
                        name: entry.displayName,
                      })}
                      className="space-y-1.5 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-surface)] p-1.5 shadow-sm"
                    >
                      <div className="grid grid-cols-6 gap-1">
                        {([1, 2, 3, 4, 5, 6] as const).map((die) => {
                          const isSelectedDie =
                            isStandardInitFormula && entry.initiativeDie === die;
                          return (
                            <button
                              key={die}
                              type="button"
                              aria-pressed={isSelectedDie}
                              aria-label={t(
                                'masterArena.turnTracker.initDieAria',
                                { die, name: entry.displayName },
                              )}
                              onClick={() =>
                                handleSelectInitiativeDie(entry.refId, die)
                              }
                              className={`pr-btn-compact font-mono-num rounded border px-1 py-0.5 text-[11px] transition-colors ${
                                isSelectedDie
                                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] font-bold text-[var(--pr-on-gold)] shadow-sm'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              {die}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] font-bold text-[var(--pr-text)]">
                            {t('masterArena.turnTracker.initTotalLabel')}
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            value={initInputValue}
                            aria-label={t(
                              'masterArena.turnTracker.initTotalInputAria',
                              { name: entry.displayName },
                            )}
                            onChange={(e) =>
                              setEditingInitDraft({
                                refId: entry.refId,
                                baseTotal: entry.initiativeTotal,
                                value: e.target.value,
                              })
                            }
                            onBlur={(e) =>
                              handleCommitInitiativeInput(
                                entry.refId,
                                e.currentTarget.value,
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleCommitInitiativeInput(
                                  entry.refId,
                                  e.currentTarget.value,
                                );
                              } else if (e.key === 'Escape') {
                                setEditingInitDraft(null);
                                setEditingInitRefId(null);
                              }
                            }}
                            className="font-mono-num min-h-6 w-12 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-1 py-0.5 text-center text-[11px] font-bold text-[var(--pr-text)]"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleStepInitiativeTotal(
                                entry.refId,
                                entry.initiativeTotal,
                                -1,
                              )
                            }
                            aria-label={t(
                              'masterArena.turnTracker.initDecreaseAria',
                              { name: entry.displayName },
                            )}
                            className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleStepInitiativeTotal(
                                entry.refId,
                                entry.initiativeTotal,
                                1,
                              )
                            }
                            aria-label={t(
                              'masterArena.turnTracker.initIncreaseAria',
                              { name: entry.displayName },
                            )}
                            className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                          >
                            +1
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCloseInitEditor(entry.refId)}
                            className="pr-btn-compact inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-on-emerald)] hover:opacity-90"
                          >
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>
                              {t('masterArena.turnTracker.initDoneButton')}
                            </span>
                          </button>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Badge di stato */}
                  <div className="flex flex-wrap items-center gap-1">
                    {isCurrent ? (
                      <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-on-emerald)]">
                        {t('masterArena.turnTracker.badgeNow')}
                      </span>
                    ) : isNext ? (
                      <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
                        {t('masterArena.turnTracker.badgeNext')}
                      </span>
                    ) : isKo ? (
                      <span className="rounded bg-[var(--pr-accent-crimson)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-on-crimson)]">
                        KO
                      </span>
                    ) : entry.turnCompleted ? (
                      <span className="rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                        {t('masterArena.turnTracker.badgeDone')}
                      </span>
                    ) : null}
                    {entryOwnerLabel && (
                      <span className="rounded border border-[var(--pr-border-strong)]/60 bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                        {entryOwnerLabel}
                      </span>
                    )}
                    {!isKo && !entry.turnCompleted && entry.delayed && (
                      <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                        {t('masterArena.turnTracker.badgeDelayed')}
                      </span>
                    )}
                    {isFlinched && (
                      <span className="rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-crimson-text)]">
                        {t('masterArena.turnTracker.badgeFlinched')}
                      </span>
                    )}
                    {isRecharging && (
                      <span className="rounded bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet-text)]">
                        {t('masterArena.turnTracker.badgeRecharging')}
                      </span>
                    )}
                    {chargingMoveLabel && (
                      <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                        {t('masterArena.turnTracker.badgeCharging', {
                          move: chargingMoveLabel,
                        })}
                      </span>
                    )}
                    {outOfRangeMoveLabel && (
                      <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)]">
                        {t('masterArena.turnTracker.badgeOutOfRange', {
                          move: outOfRangeMoveLabel,
                        })}
                      </span>
                    )}
                  </div>

                  {/* Pallini Azioni usate (X/5) e pulsanti -1 / +1 */}
                  <div className="flex items-center justify-between gap-1 border-t border-[var(--pr-border)] pt-1.5">
                    <div
                      className="flex items-center gap-1"
                      title={t('masterArena.turnTracker.actionsUsedTitle', {
                        used: entry.actionsUsed,
                        max: SOFT_MAX_ACTIONS_PER_ROUND,
                      })}
                    >
                      <span
                        className={`text-[11px] tracking-tight ${
                          overLimit ? 'text-[var(--pr-accent-gold-text)]' : 'text-[var(--pr-accent-sky-text)]'
                        }`}
                        aria-hidden="true"
                      >
                        {Array.from({ length: SOFT_MAX_ACTIONS_PER_ROUND })
                          .map((_, pipIdx) =>
                            pipIdx < entry.actionsUsed ? '●' : '○',
                          )
                          .join('')}
                      </span>
                      <span
                        className={`font-mono-num text-[10px] font-bold ${
                          overLimit ? 'text-[var(--pr-accent-gold-text)]' : 'text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleAdjustTrackerActions(entry.refId, -1)}
                        disabled={entry.actionsUsed <= 0}
                        aria-label={t(
                          'masterArena.turnTracker.decreaseActionsAria',
                          { name: entry.displayName },
                        )}
                        className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-35"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustTrackerActions(entry.refId, 1)}
                        aria-label={t(
                          'masterArena.turnTracker.increaseActionsAria',
                          { name: entry.displayName },
                        )}
                        className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </section>
    </>
  );
});
