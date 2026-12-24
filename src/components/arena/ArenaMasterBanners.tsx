import {
  Play,
  SkipForward,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  HAZARD_LABELS_IT,
  RANK_CONFIGS,
  SCREEN_LABELS_IT,
  TERRAIN_LABELS_IT,
  calculateDerivedStats,
} from '../../engine';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import type { MasterUiCtx } from './masterUiTypes';

export function ArenaMasterBanners({ ctx }: { ctx: MasterUiCtx }) {
  const {
    data,
    trainer,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeArena,
    activeBattlefield,
    setMasterArenaTab,
    activeTurnTracker,
    pendingEntryAbilities,
    victoryFormOverrides,
    setVictoryFormOverrides,
    koNpcPrompt,
    roomPlayersList,
    defaultVictoryPlayerIds,
    victoryCandidate,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    canAdvanceCurrentTurn,
    selectedMove,
    terrainRoundsLeft,
    setMultiKoSelections,
    resolveHitBusy,
    victoryBusy,
    entryAbilityBusyId,
    multiKoBusy,
    combatantsById,
    battleSides,
    multiKoQueue,
    effectiveMultiKoSelections,
    handleStartBattleRollInitiatives,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleDeployNpcReplacement,
    handleCompleteBattleWithRewards,
    handleSelectSlotAsAttacker,
    handleDeployAllMultiKoReplacements,
    handleResolveHitOneTap,
    handleToggleFreeplayPause,
    handleEndRound,
    handleCompleteTurn,
    handleConsumeBlockingStatusAndAdvance,
    masterTurnBanner,
    masterBannerTone,
  } = ctx;

  return (
    <>
      {/* Barra Fissa Regia Turno Master — A chi tocca adesso? */}
      <section
        aria-label="Regia Turno Master"
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition-colors ${masterBannerTone.container}`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${masterBannerTone.dot}`}
              aria-hidden="true"
            />
            <span className="font-display font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Regia Turno
            </span>
            <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-bold text-[var(--pr-text)]">
              Round{' '}
              {activeTurnTracker.active
                ? activeTurnTracker.round
                : activeArena.round}
            </span>
            {masterTurnBanner.ownerLabel && (
              <span
                className={`rounded-md border px-2 py-0.5 font-bold ${masterBannerTone.badge}`}
              >
                {masterTurnBanner.ownerLabel}
              </span>
            )}
            {activeTurnTracker.active && masterTurnBanner.actorName && (
              <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-semibold text-[var(--pr-text)]">
                Azioni {masterTurnBanner.actionsUsed}/
                {masterTurnBanner.maxActions}
              </span>
            )}
            {activeTurnTracker.active &&
              masterTurnBanner.actionPenaltyDice > 0 && (
                <span className="font-mono-num rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-2 py-0.5 font-bold text-[var(--pr-accent-gold)]">
                  Penalità −{masterTurnBanner.actionPenaltyDice}d6
                </span>
              )}
          </div>
          <div className="font-display text-sm font-bold text-[var(--pr-text)]">
            {masterTurnBanner.headlineIt}
          </div>
          {masterTurnBanner.subtextIt && (
            <p className="text-xs text-[var(--pr-text-muted)]">
              {masterTurnBanner.subtextIt}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {masterTurnBanner.phase === 'initiative_needed' && (
            <button
              type="button"
              onClick={handleStartBattleRollInitiatives}
              className="pr-btn-primary text-xs"
            >
              <span>🎲 Avvia Turni (Tira Iniziativa)</span>
            </button>
          )}

          {masterTurnBanner.phase === 'resolve_hit' && (
            <button
              type="button"
              disabled={resolveHitBusy}
              onClick={() => {
                void handleResolveHitOneTap();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                selectedMove?.category === 'Support'
                  ? 'bg-[var(--pr-accent-emerald)]'
                  : 'bg-[var(--pr-accent-crimson)]'
              }`}
            >
              <span>
                {selectedMove?.category === 'Support'
                  ? '✨ Risolvi Mossa'
                  : '⚡ Risolvi Colpo'}
              </span>
            </button>
          )}

          {masterTurnBanner.phase === 'blocking_status' && (
            <button
              type="button"
              disabled={!canAdvanceCurrentTurn}
              onClick={handleConsumeBlockingStatusAndAdvance}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              <span>⚡ Consuma stato e passa turno</span>
            </button>
          )}

          {masterTurnBanner.phase === 'end_round' && (
            <button
              type="button"
              onClick={handleEndRound}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
            >
              <span>🏁 Chiudi Round → Round {activeArena.round + 1}</span>
            </button>
          )}

          {masterTurnBanner.phase === 'active_turn' &&
            (masterTurnBanner.needsAttackerSync &&
            masterTurnBanner.actorRefId ? (
              <button
                type="button"
                onClick={() => {
                  if (masterTurnBanner.actorRefId) {
                    handleSelectSlotAsAttacker(masterTurnBanner.actorRefId);
                    setMasterArenaTab('fight');
                  }
                }}
                className="pr-btn-primary text-xs"
              >
                <span>
                  🎯 Metti in azione{' '}
                  {masterTurnBanner.actorName ?? 'combattente'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!canAdvanceCurrentTurn}
                onClick={handleCompleteTurn}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Concludi Turno →</span>
              </button>
            ))}

          {masterTurnBanner.phase === 'paused' && (
            <button
              type="button"
              onClick={handleToggleFreeplayPause}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/30"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Riprendi Tracker</span>
            </button>
          )}
        </div>
      </section>

      {/* Barra Effetti di Campo attivi (Terreno, Ventoincoda, Barriere, Trappole) */}
      {(activeBattlefield.terrain !== 'none' ||
        (activeBattlefield.attackerTailwindRounds ?? 0) > 0 ||
        (activeBattlefield.defenderTailwindRounds ?? 0) > 0 ||
        activeBattlefield.attackerScreens.length > 0 ||
        activeBattlefield.defenderScreens.length > 0 ||
        activeBattlefield.defenderHazards.length > 0) && (
        <div
          aria-label="Effetti di Campo attivi"
          className="pr-panel-inset flex flex-wrap items-center gap-1.5 px-3.5 py-2 text-[11px]"
        >
          <span className="font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
            Campo:
          </span>
          {activeBattlefield.terrain !== 'none' && (
            <span className="rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-emerald)]">
              {TERRAIN_LABELS_IT[activeBattlefield.terrain]}
              {terrainRoundsLeft > 0 ? ` (${terrainRoundsLeft} Rnd)` : ''}
            </span>
          )}
          {(activeBattlefield.attackerTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-teal)]">
              🍃 Ventoincoda Att. ({activeBattlefield.attackerTailwindRounds} Rnd)
            </span>
          )}
          {(activeBattlefield.defenderTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-teal)]">
              🍃 Ventoincoda Dif. ({activeBattlefield.defenderTailwindRounds} Rnd)
            </span>
          )}
          {activeBattlefield.attackerScreens.map((sc) => (
            <span
              key={`bar-atk-sc-${sc}`}
              className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/10 px-2 py-0.5 font-semibold text-[var(--pr-accent-emerald)]"
            >
              Att: {SCREEN_LABELS_IT[sc]}
            </span>
          ))}
          {activeBattlefield.defenderScreens.map((sc) => (
            <span
              key={`bar-def-sc-${sc}`}
              className="rounded-md border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/10 px-2 py-0.5 font-semibold text-[var(--pr-accent-sky)]"
            >
              Dif: {SCREEN_LABELS_IT[sc]}
            </span>
          ))}
          {activeBattlefield.defenderHazards.map((hz) => (
            <span
              key={`bar-def-hz-${hz}`}
              className="rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/10 px-2 py-0.5 font-semibold text-[var(--pr-accent-gold)]"
            >
              {HAZARD_LABELS_IT[hz]}
            </span>
          ))}
        </div>
      )}

      {/* Toast 1-clic Abilità d'Ingresso (Blocco 2.2-D & 2.4-C Multi-Nemico) */}
      {pendingEntryAbilities.length > 0 && (
        <section
          aria-label="Abilità d'ingresso in campo"
          className="space-y-2"
        >
          {pendingEntryAbilities.map((prompt) => {
            const multiTargetNames =
              prompt.targetRefIds && prompt.targetRefIds.length > 1
                ? prompt.targetRefIds
                    .map((id) => combatantsById[id]?.nickname ?? id)
                    .join(', ')
                : null;
            return (
              <div
                key={prompt.id}
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-4 py-2.5 text-xs text-[var(--pr-accent-gold)] shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>
                    ✨ <strong>{prompt.pokemonName}</strong> entra in campo con{' '}
                    <strong>{prompt.abilityNameIt}</strong> → {prompt.summaryIt}
                    {multiTargetNames && (
                      <span className="ml-1.5 inline-flex items-center rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/20 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                        su {multiTargetNames}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={entryAbilityBusyId !== null}
                    onClick={() => void handleApplyPendingEntryAbility(prompt.id)}
                    className="rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-xs font-bold text-[var(--pr-on-accent)] transition-colors hover:bg-[var(--pr-accent-gold)]/90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Applica
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissPendingEntryAbility(prompt.id)}
                    className="rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/20"
                  >
                    Ignora
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Banner non bloccante 1-Clic Subentro Multi-KO (Blocco 2.4-C) */}
      {(multiKoQueue.length >= 2 ||
        (battleSides.format !== '1v1' &&
          multiKoQueue.some((slot) => slot.candidateRefIds.length > 0))) && (
        <section
          aria-label="Subentro Multi-KO"
          className="space-y-3 rounded-2xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 p-4 text-xs text-[var(--pr-accent-crimson)] shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-accent-crimson)]">
              🔄 Subentro Multi-KO ({multiKoQueue.length} Pokémon a 0 PS)
            </div>
            <button
              type="button"
              disabled={
                multiKoBusy ||
                !multiKoQueue.some(
                  (slot) =>
                    effectiveMultiKoSelections[slot.koRefId] &&
                    effectiveMultiKoSelections[slot.koRefId] !== '__none__',
                )
              }
              onClick={() => void handleDeployAllMultiKoReplacements()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>⚡ Schiera Tutti i Sostituti</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {multiKoQueue.map((slot) => {
              const selectedVal =
                effectiveMultiKoSelections[slot.koRefId] ?? '__none__';
              const usedByOtherSlots = new Set<string>();
              for (const other of multiKoQueue) {
                if (other.koRefId === slot.koRefId || other.side !== slot.side) {
                  continue;
                }
                const otherVal = effectiveMultiKoSelections[other.koRefId];
                if (otherVal && otherVal !== '__none__') {
                  usedByOtherSlots.add(otherVal);
                }
              }
              return (
                <div
                  key={`mko-slot-${slot.koRefId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/35 bg-[var(--pr-surface-inset)]/90 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        slot.side === 'ally'
                          ? 'bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                          : 'bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]'
                      }`}
                    >
                      {slot.side === 'ally' ? 'Alleato' : 'Avversario'}
                    </span>
                    <span className="font-semibold text-[var(--pr-accent-crimson)]">
                      💀 {slot.koName}
                    </span>
                  </div>
                  <select
                    aria-label={`Sostituto per ${slot.koName}`}
                    value={selectedVal}
                    onChange={(e) =>
                      setMultiKoSelections((prev) => ({
                        ...prev,
                        [slot.koRefId]: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)]"
                  >
                    {slot.candidateRefIds.map((candId) => {
                      const candMon = combatantsById[candId];
                      const isTakenByOther = usedByOtherSlots.has(candId);
                      return (
                        <option
                          key={candId}
                          value={candId}
                          disabled={isTakenByOther}
                        >
                          {candMon
                            ? `${candMon.nickname} (${candMon.currentHp} PS)`
                            : candId}
                          {isTakenByOther ? ' (già selezionato)' : ''}
                        </option>
                      );
                    })}
                    <option value="__none__">
                      Lascia vuoto / non sostituire
                    </option>
                  </select>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Banner non bloccante: KO Squadra PNG → Cambio 1-clic (Blocco 2.2-D) */}
      {koNpcPrompt && (
        <section
          aria-label="Cambio 1-clic squadra PNG"
          className="space-y-2.5 rounded-2xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 p-4 text-xs text-[var(--pr-accent-crimson)] shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-accent-crimson)]">
              🔴 {koNpcPrompt.koPokemon.nickname} di{' '}
              {koNpcPrompt.npcTrainer.name} è KO! Manda il prossimo (
              {koNpcPrompt.aliveMembers.length}/{koNpcPrompt.totalCount}{' '}
              disponibili)
            </div>
            <RankBadge rank={koNpcPrompt.npcTrainer.rank} />
          </div>
          <div className="flex flex-wrap gap-2">
            {koNpcPrompt.aliveMembers.map((member) => {
              const memberSp = data.speciesMap[member.speciesId];
              const memberDerived = memberSp
                ? calculateDerivedStats(member, memberSp, activeDefenseMode, undefined, {
                    weather: activeWeather,
                    terrain: activeBattlefield.terrain,
                    tailwindActive:
                      koNpcPrompt.side === 'attacker'
                        ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                        : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
                  })
                : null;
              const maxHp = memberDerived?.maxHp ?? Math.max(member.currentHp, 1);
              return (
                <button
                  key={member.instanceId}
                  type="button"
                  onClick={() =>
                    void handleDeployNpcReplacement(
                      koNpcPrompt.npcTrainer,
                      member,
                      koNpcPrompt.side,
                      koNpcPrompt.koRefId,
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-left text-xs text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/20"
                >
                  {memberSp && (
                    <PokemonSprite
                      species={memberSp}
                      typeChart={data.typeChart}
                      size="sm"
                    />
                  )}
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold">{member.nickname}</span>
                      <RankBadge rank={member.rank} />
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--pr-accent-emerald)]">
                      PS {member.currentHp}/{maxHp}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Card non bloccante: Fine Lotta & Ricompense (Blocco 2.2-D) */}
      {victoryCandidate &&
        victoryCandidate.key !== dismissedVictoryKey &&
        (() => {
          const isMatchingForm =
            victoryFormOverrides?.key === victoryCandidate.key;
          const moneyVal = isMatchingForm
            ? victoryFormOverrides.money
            : victoryCandidate.summary.suggestedMoney;
          const tpVal = isMatchingForm
            ? victoryFormOverrides.tp
            : victoryCandidate.summary.suggestedTrainingPoints;
          const cleanArenaVal = isMatchingForm
            ? victoryFormOverrides.cleanArena
            : true;
          const selectedPlayerIds = isMatchingForm
            ? victoryFormOverrides.selectedPlayerIds
            : defaultVictoryPlayerIds;

          const updateVictoryForm = (
            patch: Partial<{
              money: number;
              tp: number;
              cleanArena: boolean;
              selectedPlayerIds: string[];
            }>,
          ) => {
            setVictoryFormOverrides({
              key: victoryCandidate.key,
              money: patch.money ?? moneyVal,
              tp: patch.tp ?? tpVal,
              cleanArena: patch.cleanArena ?? cleanArenaVal,
              selectedPlayerIds: patch.selectedPlayerIds ?? selectedPlayerIds,
            });
          };

          const toggleRecipientPlayer = (pid: string) => {
            const exists = selectedPlayerIds.includes(pid);
            const next = exists
              ? selectedPlayerIds.filter((id) => id !== pid)
              : [...selectedPlayerIds, pid];
            updateVictoryForm({ selectedPlayerIds: next });
          };

          return (
            <section
              aria-label="Fine Lotta e Ricompense"
              className="space-y-3 rounded-2xl border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/10 p-4 text-xs text-[var(--pr-accent-emerald)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--pr-accent-emerald)]">
                    🏆 Fine Lotta &amp; Ricompense
                  </h2>
                  <p className="text-[11px] text-[var(--pr-accent-emerald)]/80">
                    {victoryCandidate.reasonLabel}
                    {victoryCandidate.summary.npcRank
                      ? ` • Rango PNG: ${RANK_CONFIGS[victoryCandidate.summary.npcRank].nameIt}`
                      : ''}
                  </p>
                </div>
                <span className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/20 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                  {victoryCandidate.summary.encounterKind === 'npc'
                    ? 'Lotta Allenatore PNG'
                    : 'Incontro Selvatico'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    ₽ Pokédollari
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={moneyVal}
                    onChange={(e) =>
                      updateVictoryForm({
                        money: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    +PA (Punti Allenamento)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={1}
                    value={tpVal}
                    onChange={(e) =>
                      updateVictoryForm({
                        tp: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)]"
                  />
                </label>

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    Destinatari
                  </span>
                  {isLive && roomPlayersList.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {roomPlayersList.map((p) => {
                        const checked = selectedPlayerIds.includes(p.playerId);
                        return (
                          <button
                            key={p.playerId}
                            type="button"
                            onClick={() => toggleRecipientPlayer(p.playerId)}
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              checked
                                ? 'border-[var(--pr-accent-emerald)]/70 bg-[var(--pr-accent-emerald)]/25 text-[var(--pr-accent-emerald)]'
                                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {p.trainerName}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]">
                      {trainer.name || 'Allenatore'} (
                      {victoryCandidate.summary.participantPokemonIds.length}{' '}
                      Pokémon partecipanti)
                    </div>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-[var(--pr-text)]">
                <input
                  type="checkbox"
                  checked={cleanArenaVal}
                  onChange={(e) =>
                    updateVictoryForm({ cleanArena: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-emerald)]"
                />
                <span>
                  Pulisci Turn Tracker, stati volatili, trasformazioni
                  temporanee e modificatori di scena (preserva PS, PV e stati
                  persistenti)
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={victoryBusy || (isLive && selectedPlayerIds.length === 0)}
                  onClick={() =>
                    void handleCompleteBattleWithRewards(
                      {
                        grantRewards: true,
                        moneyDelta: moneyVal,
                        trainingPointsDelta: tpVal,
                        grantVictory: victoryCandidate.summary.grantVictory,
                        ...(isLive
                          ? { targetPlayerIds: selectedPlayerIds }
                          : {}),
                        participantPokemonIds:
                          victoryCandidate.summary.participantPokemonIds,
                        cleanArena: cleanArenaVal,
                        logMessage: `🏆 Vittoria! ${victoryCandidate.reasonLabel} (+₽${moneyVal}, +${tpVal} PA).`,
                      },
                      victoryCandidate.key,
                    )
                  }
                  className="rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] transition-colors hover:bg-[var(--pr-accent-emerald)]/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  🏆 Assegna Ricompense &amp; Chiudi Lotta
                </button>
                <button
                  type="button"
                  disabled={victoryBusy}
                  onClick={() =>
                    void handleCompleteBattleWithRewards(
                      {
                        grantRewards: false,
                        cleanArena: true,
                        logMessage: '🧹 Arena pulita al termine della lotta.',
                      },
                      victoryCandidate.key,
                    )
                  }
                  className="rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  🧹 Solo Pulisci Arena
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedVictoryKey(victoryCandidate.key)}
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                >
                  Continua Scena (Ignora)
                </button>
              </div>
            </section>
          );
        })()}
    </>
  );
}
