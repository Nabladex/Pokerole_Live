import { makeCombatantRef } from '../../services/roomHelpers';
import teamOneSketchImg from '../../assets/corebook/sketches/team-1.webp';
import { Plus, Radio, Sparkles } from 'lucide-react';
import { STATUS_LABELS_IT, calculateDerivedStats } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { HpHeartIcon, PokeballIcon, StatusIcon, WillShieldIcon } from '../icons';
import { PlayerSummarySheet } from '../PlayerSummarySheet';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import { PHYSICAL_ATTRS, SOCIAL_ATTRS, SKILL_GROUPS, hpFillColor } from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface SquadraSubTabProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function SquadraSubTab({ ctx, data }: SquadraSubTabProps) {
  const {
    activeDefenseMode,
    clearDeleteConfirmTimer,
    derived,
    effectiveSubTab,
    evolutionReadinessById,
    handleDepositToBox,
    handleOpenAddModal,
    handleOpenEvolveModal,
    isArenaIdleForLivePlayer,
    isEditMode,
    isLive,
    isPokedexAddLocked,
    isSelectedInArena,
    pcBoxBusy,
    roomPlayerId,
    selectedEvolutionReadiness,
    selectedPokemon,
    selectedSpecies,
    sendPokemonToArenaAsAttacker,
    setActiveTab,
    setArmedDeleteScopeKey,
    setEvolveModalOpen,
    setIsEditMode,
    setMovesModalOpen,
    setRankUpBanner,
    setRoomAttacker,
    setRoomDialogOpen,
    setSelectedTeamId,
    setStatusFeedback,
    spending,
    team,
    uiRole,
  } = ctx;

  return (
    <>
      {/* Team Roster Strip */}
      {effectiveSubTab === 'squadra' && (
      <section aria-label="Elenco squadra attiva">
        {team.length === 0 ? (
          <div className="pr-card pr-sketch-container pr-paper-surface border-dashed border-[var(--pr-border-strong)] p-8 text-center">
            <img
              src={teamOneSketchImg}
              alt=""
              aria-hidden="true"
              className="pr-sketch-watermark pr-sketch-subtle right-2 top-1/2 w-56 -translate-y-1/2 object-contain"
            />
            <PokeballIcon
              size={34}
              className="mx-auto mb-3 text-[var(--pr-accent-crimson)] opacity-85"
            />
            <p className="text-sm text-[var(--pr-text-muted)]">
              {isPokedexAddLocked
                ? 'Nessun Pokémon in squadra. 🔒 Aggiunta manuale dal Pokédex bloccata dal Master in questa Stanza Live — ottieni nuovi Pokémon tramite Cattura o Regalo del Master.'
                : "Nessun Pokémon in squadra. Aggiungi un compagno dal Pokédex o catturane uno nell'Arena."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleOpenAddModal}
                disabled={isPokedexAddLocked}
                className="pr-btn-primary min-h-11 text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isPokedexAddLocked
                    ? '🔒 Aggiunta Pokédex bloccata'
                    : 'Scegli Primo Pokémon'}
                </span>
              </button>
              {uiRole === 'player' && (
                <button
                  type="button"
                  onClick={() => setRoomDialogOpen(true)}
                  className="pr-btn-secondary min-h-11 text-sm"
                >
                  <Radio className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
                  <span>Entra in una Stanza Live</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((pkmn) => {
              const sp = data.speciesMap[pkmn.speciesId];
              if (!sp) return null;
              const stats = calculateDerivedStats(pkmn, sp, activeDefenseMode);
              const isSelected = selectedPokemon?.instanceId === pkmn.instanceId;
              const readiness = evolutionReadinessById[pkmn.instanceId];
              const hpPct =
                stats.maxHp > 0
                  ? Math.min(100, Math.max(0, Math.round((pkmn.currentHp / stats.maxHp) * 100)))
                  : 0;

              return (
                <button
                  key={pkmn.instanceId}
                  type="button"
                  onClick={() => {
                    clearDeleteConfirmTimer();
                    setArmedDeleteScopeKey(null);
                    setSelectedTeamId(pkmn.instanceId);
                    setIsEditMode(false);
                    setMovesModalOpen(false);
                    setEvolveModalOpen(false);
                    setRankUpBanner(null);
                    setStatusFeedback(null);
                  }}
                  aria-pressed={isSelected}
                  className={`pr-card flex flex-col gap-2 p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-surface-alt)] ring-1 ring-[var(--pr-accent-crimson)]/40'
                      : 'hover:border-[var(--pr-accent-teal)]/60 hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <PokemonSprite
                        species={sp}
                        typeChart={data.typeChart}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display truncate text-base font-bold text-[var(--pr-text)]">
                            {pkmn.nickname}
                          </span>
                          <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                            #{String(sp.dexNumber).padStart(3, '0')}
                          </span>
                        </div>
                        <span className="block truncate text-xs text-[var(--pr-text-muted)]">
                          {sp.name}
                        </span>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {sp.types.map((t) => (
                            <TypeBadge
                              key={t}
                              type={t}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                          ))}
                          {pkmn.canGigamax && (
                            <span
                              title="Fattore Gigamax attivo"
                              className="inline-flex items-center rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--pr-accent-crimson)]"
                            >
                              G-MAX
                            </span>
                          )}
                          {readiness?.isReady && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              Pronto ad evolversi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <RankBadge rank={pkmn.rank} />
                  </div>

                  <div className="mt-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--pr-text-muted)]">
                        <HpHeartIcon size={12} className="shrink-0 text-[var(--pr-accent-crimson)]" />
                        <span>PS</span>
                        <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                          {pkmn.currentHp}/{stats.maxHp}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        {(pkmn.statuses ?? []).length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            {(pkmn.statuses ?? []).slice(0, 3).map((st, idx) => (
                              <StatusIcon
                                key={`${st.id}-${idx}`}
                                status={st.id}
                                size={13}
                                className="text-[var(--pr-accent-gold)]"
                                title={STATUS_LABELS_IT[st.id] ?? st.id}
                              />
                            ))}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--pr-text-muted)]">
                          <WillShieldIcon size={12} className="shrink-0 text-[var(--pr-accent-sky)]" />
                          <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                            {pkmn.currentWill}/{stats.maxWill}
                          </span>
                        </span>
                      </span>
                    </div>
                    <div className="pr-hp-track">
                      <div
                        className="pr-hp-fill"
                        style={{
                          width: `${hpPct}%`,
                          backgroundColor: hpFillColor(hpPct),
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Player summary (read-only) */}
      {effectiveSubTab === 'squadra' &&
        uiRole === 'player' &&
        !isEditMode &&
        selectedPokemon &&
        selectedSpecies &&
        derived &&
        spending && (
          <PlayerSummarySheet
            data={data}
            pokemon={selectedPokemon}
            species={selectedSpecies}
            derived={derived}
            skillLimit={spending.skillLimit}
            physicalAttrs={PHYSICAL_ATTRS}
            socialAttrs={SOCIAL_ATTRS}
            skillGroups={SKILL_GROUPS}
            evolutionReadiness={selectedEvolutionReadiness}
            onOpenEvolution={handleOpenEvolveModal}
            onDepositToBox={() =>
              void handleDepositToBox(
                selectedPokemon.instanceId,
                selectedPokemon.nickname,
              )
            }
            canDepositToBox={team.length > 1 && !pcBoxBusy}
            isInArena={isSelectedInArena}
            sendToArenaDisabled={isArenaIdleForLivePlayer}
            sendToArenaTitle={
              isArenaIdleForLivePlayer
                ? 'Attendi che il Master avvii una battaglia'
                : undefined
            }
            onSendToArena={() => {
              if (isLive) {
                void setRoomAttacker(
                  makeCombatantRef(roomPlayerId, selectedPokemon.instanceId),
                );
                setActiveTab('arena');
              } else {
                sendPokemonToArenaAsAttacker(selectedPokemon.instanceId);
              }
            }}
            onEdit={() => setIsEditMode(true)}
          />
        )}

      {effectiveSubTab === 'squadra' &&
        uiRole === 'player' &&
        isEditMode &&
        selectedPokemon && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/12 px-4 py-3">
          <span className="font-display text-sm font-semibold text-[var(--pr-text)]">
            Modalità Modifica: {selectedPokemon.nickname}
          </span>
          <button
            type="button"
            onClick={() => setIsEditMode(false)}
            className="min-h-11 rounded-lg bg-amber-400 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
          >
            Fine Modifica
          </button>
        </div>
      )}

    </>
  );
}
