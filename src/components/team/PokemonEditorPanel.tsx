import { makeCombatantRef } from '../../services/roomHelpers';
import { AlertTriangle, Archive, RotateCcw, Sparkles, Swords, Trash2, X } from 'lucide-react';
import { POKEROLE_NATURES_IT, RANK_CONFIGS, getInventoryCount, getRetrainTpCost } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { getLocalizedNatureLabel, useI18n } from '../../i18n';
import { RankIcon } from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { StatusMessage } from '../ui/StatusMessage';
import { normalizeEvolutionItemKey } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';
import { EditorIdentitySection } from './EditorIdentitySection';
import { EditorMovesSection } from './EditorMovesSection';
import { EditorProgressionSection } from './EditorProgressionSection';
import { EditorStatsSection } from './EditorStatsSection';

interface PokemonEditorPanelProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function PokemonEditorPanel({ ctx, data }: PokemonEditorPanelProps) {
  const { lang } = useI18n();
  const {
    derived,
    effectiveMasterRankCeilingOverride,
    effectiveSubTab,
    evolveBusy,
    handleDeleteSelectedPokemon,
    handleDepositToBox,
    handleOneClickStoneEvolve,
    handleOpenEvolveModal,
    handleOpenMovesModal,
    handleRankUp,
    handleRetrain,
    isDeleteArmed,
    isDisobedient,
    isArenaIdleForLivePlayer,
    isEditMode,
    isLive,
    isMasterControl,
    isSelectedInArena,
    nextRankConfig,
    normalizedTrainer,
    pcBoxBusy,
    progressionNotice,
    rankUpBanner,
    roomPlayerId,
    selectedEvolutionReadiness,
    selectedPokemon,
    selectedSpecies,
    sendPokemonToArenaAsAttacker,
    setActiveTab,
    setMasterRankCeilingOverride,
    setProgressionNotice,
    setRankUpBanner,
    setRoomAttacker,
    setSpendTpOnRankUp,
    spendTpOnRankUp,
    spending,
    team,
    trainer,
    uiRole,
    updatePokemon,
    wouldExceedTrainerRank,
  } = ctx;

  return (
    <>
      {/* Detailed Sheet */}
      {effectiveSubTab === 'squadra' &&
        (uiRole !== 'player' || isEditMode) &&
        selectedPokemon &&
        selectedSpecies &&
        derived &&
        spending && (
        <section
          aria-label={`Scheda di ${selectedPokemon.nickname}`}
          className="pr-pokedex-chassis overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="h-5 w-5 rounded-full border-2 border-white bg-[#38B6C9] shadow-inner" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FF5A5A]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#FFDD00]" />
              <span className="h-2.5 w-2.5 rounded-full border border-black/25 bg-[#4ADE80]" />
            </div>
            <span className="font-display text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#F9EAC7]">
              Scheda Pokémon — {selectedPokemon.nickname}
            </span>
          </div>
          <div className="m-1.5 mt-0 space-y-5 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-4 text-[var(--pr-text)] sm:m-2 sm:mt-0 sm:p-5">
          {rankUpBanner && (
            <div
              role="status"
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] p-4 text-sm text-[var(--pr-text)]"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold text-[var(--pr-accent-emerald-text)]">
                  <RankIcon rank={rankUpBanner.newRank} size={18} />
                  <span>
                    Passaggio di Rango completato:{' '}
                    {(RANK_CONFIGS[rankUpBanner.previousRank] ?? RANK_CONFIGS.starter).nameIt} →{' '}
                    {(RANK_CONFIGS[rankUpBanner.newRank] ?? RANK_CONFIGS.starter).nameIt}!
                  </span>
                </div>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Sbloccati: +{rankUpBanner.gainedAttributePoints} Punti
                  Attributo, +{rankUpBanner.gainedSocialPoints} Punti Sociali, +
                  {rankUpBanner.gainedSkillPoints} Punti Abilità (Limite Abilità{' '}
                  {rankUpBanner.newSkillLimit}).
                  {rankUpBanner.newlyUnlockedMoveIds.length > 0 &&
                    ` Nuove mosse disponibili: ${rankUpBanner.newlyUnlockedMoveIds
                      .map((id) => data.movesMap[id]?.nameIt ?? id)
                      .join(', ')}.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {rankUpBanner.newlyUnlockedMoveIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenMovesModal}
                    className="rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                  >
                    Scegli Nuove Mosse
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRankUpBanner(null)}
                  aria-label="Chiudi notifica Rank Up"
                  className="pr-btn-compact rounded-md p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-emerald)]/15"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Header Bar */}
          <div className="flex flex-col justify-between gap-4 border-b border-[var(--pr-border)] pb-5 lg:flex-row lg:items-center">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <PokemonSprite
                species={selectedSpecies}
                typeChart={data.typeChart}
                size="xl"
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
                <div>
                  <label
                    htmlFor="pkmn-nickname"
                    className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                  >
                    Soprannome ({selectedSpecies.name} #
                    {String(selectedSpecies.dexNumber).padStart(3, '0')})
                  </label>
                  <input
                    id="pkmn-nickname"
                    type="text"
                    value={selectedPokemon.nickname}
                    onChange={(e) =>
                      updatePokemon(selectedPokemon.instanceId, {
                        nickname: e.target.value,
                      })
                    }
                    className="pr-input font-display py-1.5 text-lg font-bold sm:w-52"
                  />
                </div>

              <div>
                <label
                  htmlFor="pkmn-ability"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  Abilità
                </label>
                <select
                  id="pkmn-ability"
                  value={selectedPokemon.abilityId}
                  onChange={(e) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      abilityId: e.target.value,
                    })
                  }
                  className="pr-input"
                >
                  {selectedSpecies.abilities.map((abId) => (
                    <option key={abId} value={abId}>
                      {data.abilitiesMap[abId]?.nameIt ?? abId}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pkmn-nature"
                  className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                >
                  Natura
                </label>
                <select
                  id="pkmn-nature"
                  value={selectedPokemon.nature}
                  onChange={(e) =>
                    updatePokemon(selectedPokemon.instanceId, {
                      nature: e.target.value,
                    })
                  }
                  className="pr-input"
                >
                  {POKEROLE_NATURES_IT.map((n) => (
                    <option key={n} value={n}>
                      {getLocalizedNatureLabel(n, lang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-end pb-1">
                {selectedSpecies.types.map((t) => (
                  <TypeBadge key={t} type={t} typeChart={data.typeChart} />
                ))}
                <RankBadge rank={selectedPokemon.rank} showTier />
                {selectedPokemon.canGigamax && (
                  <span
                    title="Fattore Gigamax attivo"
                    className="inline-flex items-center rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-2 py-0.5 text-xs font-extrabold tracking-wider text-[var(--pr-accent-crimson-text)]"
                  >
                    G-MAX
                  </span>
                )}
                {selectedEvolutionReadiness?.isReady && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-violet-text)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Pronto ad evolversi
                  </span>
                )}
              </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextRankConfig && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 text-xs text-[var(--pr-text-muted)]">
                    <input
                      type="checkbox"
                      checked={spendTpOnRankUp}
                      onChange={(e) => setSpendTpOnRankUp(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>Scala PA ({nextRankConfig.rankUpTpCost})</span>
                  </label>
                  {wouldExceedTrainerRank && (
                    <span
                      title={`Corebook pag. 31 / 111: il Rango massimo allenabile è quello dell'Allenatore (${(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).nameIt}).`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Oltre Rango Allenatore (
                        {(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).nameIt})
                      </span>
                    </span>
                  )}
                  {wouldExceedTrainerRank && isMasterControl && (
                    <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                      <input
                        type="checkbox"
                        checked={effectiveMasterRankCeilingOverride}
                        onChange={(e) =>
                          setMasterRankCeilingOverride(e.target.checked)
                        }
                        className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                      />
                      <span>Override Master</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handleRankUp}
                    disabled={
                      (spendTpOnRankUp &&
                        selectedPokemon.trainingPoints < nextRankConfig.rankUpTpCost) ||
                      (wouldExceedTrainerRank && !effectiveMasterRankCeilingOverride)
                    }
                    title={
                      wouldExceedTrainerRank && !effectiveMasterRankCeilingOverride
                        ? `Promozione oltre il Rango Allenatore (${(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).nameIt}): richiede Override Master.`
                        : undefined
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-2 text-xs font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RankIcon rank={nextRankConfig.id} size={15} />
                    <span>Sali a {nextRankConfig.nameIt}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenEvolveModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Evolvi</span>
              </button>

              <button
                type="button"
                onClick={() => handleRetrain(true)}
                disabled={
                  selectedPokemon.trainingPoints <
                  getRetrainTpCost(selectedPokemon.rank)
                }
                title={`Riallena (pag. 116): resetta i punti spesi di Rango per ${getRetrainTpCost(selectedPokemon.rank)} PA`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/22 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Riallena ({getRetrainTpCost(selectedPokemon.rank)} PA)
                </span>
              </button>

              <button
                type="button"
                disabled={isArenaIdleForLivePlayer}
                title={
                  isArenaIdleForLivePlayer
                    ? 'Attendi che il Master avvii una battaglia'
                    : undefined
                }
                onClick={() => {
                  if (isLive) {
                    void setRoomAttacker(
                      makeCombatantRef(roomPlayerId, selectedPokemon.instanceId),
                    );
                    setActiveTab('arena');
                  } else {
                    sendPokemonToArenaAsAttacker(selectedPokemon.instanceId);
                  }
                }}
                className="pr-btn-secondary px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Swords className="h-4 w-4 text-[var(--pr-accent-crimson-text)]" aria-hidden="true" />
                <span>Invia in Arena</span>
              </button>

              <div className="flex flex-col items-start gap-0.5">
                <button
                  type="button"
                  disabled={team.length <= 1 || isSelectedInArena || pcBoxBusy}
                  title={
                    isSelectedInArena
                      ? 'In campo in Arena'
                      : team.length <= 1
                        ? 'Devi mantenere almeno 1 Pokémon in squadra'
                        : 'Deposita nel Box PC'
                  }
                  onClick={() =>
                    void handleDepositToBox(
                      selectedPokemon.instanceId,
                      selectedPokemon.nickname,
                    )
                  }
                  className="pr-btn-secondary px-2.5 py-2 text-xs"
                >
                  <Archive className="h-3.5 w-3.5 text-[var(--pr-text-muted)]" aria-hidden="true" />
                  <span>Deposita nel Box</span>
                </button>
                {isSelectedInArena && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    In campo in Arena
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isSelectedInArena}
                onClick={handleDeleteSelectedPokemon}
                title={
                  isSelectedInArena
                    ? 'Impossibile rimuovere un Pokémon attualmente in campo in Arena'
                    : isDeleteArmed
                      ? 'Clicca di nuovo entro 5 secondi per confermare la rimozione'
                      : `Rimuovi ${selectedPokemon.nickname} dalla squadra`
                }
                aria-label={
                  isDeleteArmed
                    ? `Conferma rimozione di ${selectedPokemon.nickname} dalla squadra`
                    : `Rimuovi ${selectedPokemon.nickname} dalla squadra`
                }
                className={
                  isDeleteArmed
                    ? 'inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] px-2.5 py-2 text-xs font-bold text-[var(--pr-on-crimson)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40'
                    : 'pr-btn-secondary px-2.5 py-2 text-xs text-[var(--pr-text-muted)] hover:border-[var(--pr-accent-crimson)]/60 hover:text-[var(--pr-accent-crimson-text)] disabled:cursor-not-allowed disabled:opacity-40'
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleteArmed && <span>Conferma?</span>}
              </button>
            </div>
          </div>

          {selectedEvolutionReadiness?.isReady && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-bold text-[var(--pr-accent-violet-text)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pronto ad evolversi</span>
                </div>
                <p className="text-[var(--pr-text-muted)]">
                  {selectedEvolutionReadiness.summaryIt}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedEvolutionReadiness.readyOptions
                  .filter(
                    (opt) =>
                      Boolean(opt.requiredStoneItemId) &&
                      (normalizeEvolutionItemKey(selectedPokemon.heldItem) ===
                        normalizeEvolutionItemKey(opt.requiredStoneItemId) ||
                        getInventoryCount(
                          normalizedTrainer,
                          opt.requiredStoneItemId!,
                        ) > 0),
                  )
                  .map((opt) => {
                    const stoneId = opt.requiredStoneItemId!;
                    const stoneName =
                      data.itemsMap[stoneId]?.nameIt ?? stoneId;
                    return (
                      <button
                        key={`${opt.targetSpecies.id}-${stoneId}`}
                        type="button"
                        disabled={evolveBusy}
                        onClick={() =>
                          void handleOneClickStoneEvolve(
                            opt.targetSpecies,
                            stoneId,
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Usa {stoneName} → Evolvi in {opt.targetSpecies.name}
                        </span>
                      </button>
                    );
                  })}
                <button
                  type="button"
                  onClick={handleOpenEvolveModal}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/25"
                >
                  Apri Evoluzione
                </button>
              </div>
            </div>
          )}

          {isDisobedient && (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Disobbedienza (pag. 29):</strong> questo Pokémon ha un
                Rango superiore all&apos;Allenatore ({(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).nameIt}).
              </span>
            </div>
          )}

          <StatusMessage
            as="div"
            variant="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-3 py-2 text-xs text-[var(--pr-text)]"
            action={
              <button
                type="button"
                onClick={() => setProgressionNotice(null)}
                aria-label="Chiudi notifica progressione"
                className="pr-btn-compact rounded p-0.5 text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            }
          >
            {progressionNotice}
          </StatusMessage>

          <EditorIdentitySection
            ctx={ctx}
            data={data}
            selectedPokemon={selectedPokemon}
            selectedSpecies={selectedSpecies}
            derived={derived}
          />
          <EditorStatsSection
            ctx={ctx}
            selectedPokemon={selectedPokemon}
            selectedSpecies={selectedSpecies}
            spending={spending}
          />
          <EditorMovesSection
            ctx={ctx}
            data={data}
            selectedPokemon={selectedPokemon}
            derived={derived}
          />
          <EditorProgressionSection
            ctx={ctx}
            data={data}
            selectedPokemon={selectedPokemon}
            selectedSpecies={selectedSpecies}
          />
          </div>
        </section>
      )}

    </>
  );
}
