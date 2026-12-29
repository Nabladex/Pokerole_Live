import { useMemo } from 'react';
import { makeCombatantRef } from '../../services/roomHelpers';
import teamOneSketchImg from '../../assets/corebook/sketches/team-1.webp';
import { Pencil, Plus, Radio, Sparkles, UserRound } from 'lucide-react';
import {
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  syncPokemonHeldItem,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { getLocalizedStatusLabel, useI18n } from '../../i18n';
import { PokeballIcon, StatusIcon } from '../icons';
import { PlayerSummarySheet } from '../PlayerSummarySheet';
import type { SkillCheckPrefill } from '../SkillCheckDialog';
import type { ShopOpenEventDetail } from '../shopEvents';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import {
  getLocalizedPhysicalAttrs,
  getLocalizedSkillGroups,
  getLocalizedSocialAttrs,
  hpFillColor,
} from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

interface SquadraSubTabProps {
  ctx: TeamTabCtx;
  data: GameData;
  onOpenSkillCheck?: (prefill?: SkillCheckPrefill) => void;
  onOpenBag?: (detail: ShopOpenEventDetail) => void;
}

export function SquadraSubTab({
  ctx,
  data,
  onOpenSkillCheck,
  onOpenBag,
}: SquadraSubTabProps) {
  const {
    activeDefenseMode,
    blockedOverrideStatusId,
    clearDeleteConfirmTimer,
    derived,
    effectiveSubTab,
    evolutionReadinessById,
    handleApplyStatus,
    handleDepositToBox,
    handleOpenAddModal,
    handleOpenEvolveModal,
    handleOpenMovesModal,
    handleRemoveStatus,
    isArenaIdleForLivePlayer,
    isEditMode,
    isLive,
    isMasterControl,
    isPokedexAddLocked,
    isSelectedInArena,
    normalizedTrainer,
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
    setTrainerDialogOpen,
    spending,
    statusFeedback,
    team,
    uiRole,
    updatePokemon,
    updateTrainer,
  } = ctx;

  const { t, lang } = useI18n();
  const physicalAttrs = useMemo(
    () => getLocalizedPhysicalAttrs(lang),
    [lang],
  );
  const socialAttrs = useMemo(
    () => getLocalizedSocialAttrs(lang),
    [lang],
  );
  const skillGroups = useMemo(
    () => getLocalizedSkillGroups(lang),
    [lang],
  );

  const trainerDerived = calculateTrainerDerivedStats(
    normalizedTrainer,
    activeDefenseMode,
  );
  const trainerHp = normalizedTrainer.currentHp ?? trainerDerived.maxHp;
  const trainerWill = normalizedTrainer.currentWill ?? trainerDerived.maxWill;
  const trainerName =
    normalizedTrainer.name.trim() || t('team.squad.defaultTrainerName');
  const badgeCount = Math.max(0, normalizedTrainer.badges ?? 0);

  return (
    <>
      {/* Team Roster Strip */}
      {effectiveSubTab === 'squadra' && (
      <section aria-label={t('team.squad.activeRosterAria')}>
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
              className="mx-auto mb-3 text-[var(--pr-accent-crimson-text)] opacity-85"
            />
            <p className="text-sm text-[var(--pr-text-muted)]">
              {isPokedexAddLocked
                ? t('team.squad.emptyLocked')
                : t('team.squad.empty')}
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
                    ? t('team.squad.pokedexLockedButton')
                    : t('team.squad.chooseFirstPokemon')}
                </span>
              </button>
              {uiRole === 'player' && !isLive && (
                <button
                  type="button"
                  onClick={() => setRoomDialogOpen(true)}
                  className="pr-btn-secondary min-h-11 text-sm"
                >
                  <Radio className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
                  <span>{t('team.squad.joinLiveRoom')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[340px_1fr] lg:items-stretch">
            {/* Trainer Profile Card (interactive button opening TrainerDialog) */}
            <button
              type="button"
              onClick={() => setTrainerDialogOpen(true)}
              title={t('team.squad.openTrainerSheetTitle', { name: trainerName })}
              className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3.5 py-2.5 text-left shadow-xs transition-all hover:border-[#B82525]/60 hover:bg-[var(--pr-surface-hover)]"
            >
              <div
                className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#3C3C3B] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] shadow-inner"
              >
                {normalizedTrainer.avatarUrl ? (
                  <img
                    src={normalizedTrainer.avatarUrl}
                    alt={trainerName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full rounded-[10px] object-cover"
                  />
                ) : (
                  <UserRound className="h-7 w-7 opacity-75" aria-hidden="true" />
                )}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[var(--pr-surface)] bg-[var(--pr-pokedex-red)] text-white shadow-xs"
                >
                  <PokeballIcon size={10} />
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-display truncate text-sm font-extrabold text-[var(--pr-text)]">
                    {trainerName}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <RankBadge rank={normalizedTrainer.rank} size="sm" />
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] transition-colors group-hover:border-[#B82525]/50 group-hover:text-[var(--pr-text)]">
                      <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>{t('team.squad.sheetBadge')}</span>
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="font-mono-num rounded-md bg-[#3C3C3B] px-1.5 py-0.5 font-extrabold text-white">
                    {t('team.squad.hpShort', {
                      current: trainerHp,
                      max: trainerDerived.maxHp,
                    })}
                  </span>
                  <span className="font-mono-num rounded-md bg-[#267D73] px-1.5 py-0.5 font-extrabold text-white">
                    {t('team.squad.wpShort', {
                      current: trainerWill,
                      max: trainerDerived.maxWill,
                    })}
                  </span>
                  <span className="font-medium text-[var(--pr-text-muted)]">
                    {t(
                      badgeCount === 1
                        ? 'team.squad.badgeOne'
                        : 'team.squad.badgeMany',
                      { count: badgeCount },
                    )}
                  </span>
                </div>
              </div>
            </button>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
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
              const primaryType = sp.types[0];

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
                  className={`flex min-h-[82px] flex-col justify-between rounded-xl border-2 px-2.5 py-2 text-left transition-all ${
                    isSelected
                      ? 'border-[#8C1818] bg-[#B82525] text-white shadow-sm'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:border-[#B82525]/60 hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`font-mono-num text-[10px] font-bold ${
                        isSelected ? 'text-[#F9EAC7]' : 'text-[var(--pr-text-muted)]'
                      }`}
                    >
                      #{String(sp.dexNumber).padStart(3, '0')}
                    </span>
                    {isSelected ? (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full bg-[#38B6C9] ring-1 ring-white/80"
                      />
                    ) : (
                      <TypeBadge type={primaryType} typeChart={data.typeChart} size="xs" showIcon={false} />
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 py-0.5">
                    <PokemonSprite
                      species={sp}
                      typeChart={data.typeChart}
                      size="xs"
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <span
                        className={`font-display block truncate text-xs font-extrabold leading-tight ${
                          isSelected ? 'text-white' : 'text-[var(--pr-text)]'
                        }`}
                      >
                        {pkmn.nickname}
                      </span>
                      <span
                        className={`font-mono-num text-[10px] font-bold ${
                          isSelected ? 'text-white/90' : 'text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {t('team.squad.hpShort', {
                          current: pkmn.currentHp,
                          max: stats.maxHp,
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    {(readiness?.isReady || (pkmn.statuses ?? []).length > 0) && (
                      <div className="flex flex-wrap items-center gap-1">
                        {readiness?.isReady && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#D99B26] px-1 py-0.25 text-[8px] font-black text-[#1C1C1B]">
                            <Sparkles className="h-2 w-2" aria-hidden="true" />
                            EVO
                          </span>
                        )}
                        {(pkmn.statuses ?? []).slice(0, 2).map((st, idx) => (
                          <StatusIcon
                            key={`${st.id}-${idx}`}
                            status={st.id}
                            size={11}
                            className={isSelected ? 'text-[#F9EAC7]' : 'text-[var(--pr-accent-gold)]'}
                            title={getLocalizedStatusLabel(st.id, lang)}
                          />
                        ))}
                      </div>
                    )}
                    <div
                      className={`h-1 w-full overflow-hidden rounded-full ${
                        isSelected ? 'bg-black/25' : 'bg-[var(--pr-surface-inset)]'
                      }`}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${hpPct}%`,
                          backgroundColor: isSelected ? '#4ADE80' : hpFillColor(hpPct),
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}

            {Array.from({ length: Math.max(0, 6 - team.length) }, (_, idx) => {
              const slotNum = team.length + idx + 1;
              return (
                <button
                  key={`empty-slot-${slotNum}`}
                  type="button"
                  disabled={isPokedexAddLocked}
                  onClick={handleOpenAddModal}
                  className="flex min-h-[82px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/55 px-2 py-2 text-[var(--pr-text-muted)] transition-colors hover:border-[#B82525]/60 hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PokeballIcon size={18} className="opacity-55" />
                  <span className="font-display text-[11px] font-bold">
                    {t('team.squad.emptySlot', { slot: slotNum })}
                  </span>
                </button>
              );
            })}
            </div>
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
            physicalAttrs={physicalAttrs}
            socialAttrs={socialAttrs}
            skillGroups={skillGroups}
            evolutionReadiness={selectedEvolutionReadiness}
            onOpenEvolution={handleOpenEvolveModal}
            onOpenMoves={handleOpenMovesModal}
            trainer={normalizedTrainer}
            isMasterControl={Boolean(isMasterControl)}
            onSelectHeldItem={(nextHeldItemId, options) => {
              const res = syncPokemonHeldItem(
                normalizedTrainer,
                selectedPokemon,
                nextHeldItemId,
                {
                  allowMasterOverride: Boolean(
                    isMasterControl && options?.masterOverride,
                  ),
                  itemsMap: data.itemsMap,
                },
              );
              if (res.ok) {
                if (res.inventoryChanged) {
                  updateTrainer?.({
                    inventory: res.updatedTrainer.inventory,
                  });
                }
                updatePokemon(selectedPokemon.instanceId, {
                  heldItem: res.nextHeldItem,
                });
              }
              return { ok: res.ok, messageIt: res.messageIt };
            }}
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
                ? t('team.editor.waitMasterBattleTitle')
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
            onAdjustHp={(delta) =>
              updatePokemon(selectedPokemon.instanceId, (p) => ({
                ...p,
                currentHp: Math.min(
                  Math.max(0, derived.maxHp),
                  Math.max(0, p.currentHp + delta),
                ),
              }))
            }
            onAdjustWill={(delta) =>
              updatePokemon(selectedPokemon.instanceId, (p) => ({
                ...p,
                currentWill: Math.min(
                  Math.max(0, derived.maxWill),
                  Math.max(0, p.currentWill + delta),
                ),
              }))
            }
            onApplyStatus={handleApplyStatus}
            onRemoveStatus={handleRemoveStatus}
            statusFeedback={statusFeedback}
            blockedOverrideStatusId={blockedOverrideStatusId}
            onDismissStatusFeedback={() => setStatusFeedback(null)}
            onSetHappiness={(nextVal) =>
              updatePokemon(selectedPokemon.instanceId, {
                happiness: Math.min(5, Math.max(0, nextVal)),
              })
            }
            onSetLoyalty={(nextVal) =>
              updatePokemon(selectedPokemon.instanceId, {
                loyalty: Math.min(5, Math.max(0, nextVal)),
              })
            }
            onOpenSkillCheck={onOpenSkillCheck}
            onOpenBag={onOpenBag}
          />
        )}

      {effectiveSubTab === 'squadra' &&
        uiRole === 'player' &&
        isEditMode &&
        selectedPokemon && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/12 px-4 py-3">
          <span className="font-display text-sm font-semibold text-[var(--pr-text)]">
            {t('team.squad.editModeTitle', { name: selectedPokemon.nickname })}
          </span>
          <button
            type="button"
            onClick={() => setIsEditMode(false)}
            className="min-h-11 rounded-lg bg-[var(--pr-accent-gold)] px-4 text-sm font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90"
          >
            {t('team.squad.doneEditing')}
          </button>
        </div>
      )}

    </>
  );
}
