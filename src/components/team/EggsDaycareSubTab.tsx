import { useMemo } from 'react';
import { ChevronDown, Plus, Sparkles, X } from 'lucide-react';
import {
  getInventoryCount,
  runDaycareStay,
  runTrainingSession,
  type TrainerTrainingAttributeKey,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  getLocalizedAttributeLabel,
  getLocalizedSkillLabel,
  useI18n,
} from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import type {
  PhysicalAttributeKey,
  PokemonSkillKey,
  TrainerSkillKey,
} from '../../types';
import { D6SuccessIcon, HpHeartIcon } from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { SpeciesPicker } from '../SpeciesPicker';
import { CheckboxField } from '../ui/CheckboxField';
import { FormField } from '../ui/FormField';
import { StatusMessage } from '../ui/StatusMessage';
import {
  clampInt,
  getLocalizedPhysicalAttrs,
  getLocalizedSkillGroups,
} from './helpers';
import type { TeamTabCtx } from './useTeamTabController';

const TRAINER_TRAINING_ATTR_KEYS: readonly TrainerTrainingAttributeKey[] = [
  'clever',
  'insight',
  'tough',
  'cool',
  'beauty',
  'cute',
  'strength',
  'dexterity',
  'vitality',
];

const TRAINER_TRAINING_SKILL_KEYS: readonly TrainerSkillKey[] = [
  'brawl',
  'throw',
  'weapons',
  'evasion',
  'alert',
  'athletic',
  'nature',
  'stealth',
  'empathy',
  'etiquette',
  'intimidate',
  'perform',
  'crafts',
  'lore',
  'medicine',
  'science',
];

const TRAINING_DIFFICULTIES = [1, 2, 3, 4, 5] as const;

interface EggsDaycareSubTabProps {
  ctx: TeamTabCtx;
  data: GameData;
}

export function EggsDaycareSubTab({ ctx, data }: EggsDaycareSubTabProps) {
  const {
    activeDefenseMode,
    addEggFormOpen,
    appendCombatLog,
    appendRoomLog,
    box,
    campRestBusy,
    centerBusy,
    centerIncludePcBox,
    centerRechargeKeyStone,
    consumeCampFood,
    daycareDays,
    daycareDaysDraft,
    effectiveSubTab,
    eggBusy = false,
    eggLabel,
    eggNotes,
    eggNotice,
    eggSpeciesId,
    eggSpeciesPickerOpen,
    eggTotalDaysDraft,
    eggs,
    eggsSectionRef,
    handleAddEgg,
    handleAdjustEggDays,
    handleCampRest,
    handleExecuteHatch,
    handlePokemonCenterHeal,
    handleRemoveEgg,
    handleStartHatchEgg,
    hatchSpeciesId,
    hatchingEggId,
    injuredPokemonCount,
    isEggsPanelOpen,
    isLive,
    isLiveNonMaster,
    isPokedexAddLocked,
    normalizedTrainer,
    outOfCombatNotice,
    readyEggsCount,
    selectedPokemon,
    selectedSpecies,
    setAddEggFormOpen,
    setCenterIncludePcBox,
    setCenterRechargeKeyStone,
    setConsumeCampFood,
    setDaycareDays,
    setDaycareDaysDraft,
    setEggLabel,
    setEggNotes,
    setEggNotice,
    setEggSpeciesId,
    setEggSpeciesPickerOpen,
    setEggTotalDays,
    setEggTotalDaysDraft,
    setEggsPanelOpen,
    setHatchSpeciesId,
    setHatchingEggId,
    setOutOfCombatNotice,
    setTrainAttr,
    setTrainDifficulty,
    setTrainSkill,
    setTrainTrainerAttr,
    setTrainTrainerSkill,
    team,
    trainAttr,
    trainDifficulty,
    trainSkill,
    trainTrainerAttr,
    trainTrainerSkill,
    updateTrainer,
  } = ctx;
  const { t, lang } = useI18n();
  const physicalAttrs = useMemo(
    () => getLocalizedPhysicalAttrs(lang),
    [lang],
  );
  const skillGroups = useMemo(
    () => getLocalizedSkillGroups(lang),
    [lang],
  );
  const replacePokemon = useGameStore((s) => s.replacePokemon);

  return (
    <>
      {/* Uova Pokémon & Schiusa 1-clic (opzionale: aperto auto se eggs.length > 0, compatto altrimenti) */}
      {effectiveSubTab === 'uova' && (
      <section
        ref={eggsSectionRef}
        aria-label={t('team.eggs.sectionAria')}
        className="pr-card-editorial"
      >
        <div className="pr-sheet-header min-h-11 flex-wrap">
          <button
            type="button"
            onClick={() => setEggsPanelOpen(!isEggsPanelOpen)}
            aria-expanded={isEggsPanelOpen}
            className="pr-target-min flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left text-sm font-bold text-[var(--pr-text)] hover:text-[var(--pr-accent-gold)]"
          >
            <span aria-hidden="true">🥚</span>
            <span>{t('team.eggs.header', { count: eggs.length })}</span>
            {readyEggsCount > 0 && (
              <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
                {t(
                  readyEggsCount === 1
                    ? 'team.eggs.readyOne'
                    : 'team.eggs.readyMany',
                  { count: readyEggsCount },
                )}
              </span>
            )}
            {eggs.length === 0 && !isEggsPanelOpen && (
              <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
                {t('team.eggs.optional')}
              </span>
            )}
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isPokedexAddLocked}
              title={
                isPokedexAddLocked
                  ? t('team.eggs.addLockedTitle')
                  : undefined
              }
              onClick={() => {
                if (isPokedexAddLocked) return;
                setEggsPanelOpen(true);
                setAddEggFormOpen((prev) => !prev);
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/22 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t(
                  isPokedexAddLocked
                    ? 'team.eggs.addLockedButton'
                    : 'team.eggs.addButton',
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setEggsPanelOpen(!isEggsPanelOpen)}
              aria-label={t(
                isEggsPanelOpen
                  ? 'team.eggs.collapseAria'
                  : 'team.eggs.expandAria',
              )}
              className="pr-btn-compact rounded p-1 text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${isEggsPanelOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {isEggsPanelOpen && (
          <div className="space-y-3 p-4">
            {isPokedexAddLocked && (
              <div
                role="status"
                className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-text)]"
              >
                {t('team.eggs.addLockedBanner')}
              </div>
            )}

            {eggNotice && (
              <div
                role="status"
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  eggNotice.ok
                    ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-text)]'
                    : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                }`}
              >
                <span>{eggNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setEggNotice(null)}
                  aria-label={t('team.eggs.closeNoticeAria')}
                  className="pr-btn-compact rounded p-0.5 opacity-75 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {addEggFormOpen && !isPokedexAddLocked && (
              <form
                onSubmit={(e) => void handleAddEgg(e)}
                className="pr-panel-inset space-y-3 border-[var(--pr-accent-gold)]/40 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-gold)]">
                    {t('team.eggs.newEggTitle')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAddEggFormOpen(false);
                      setEggSpeciesPickerOpen(false);
                    }}
                    className="pr-btn-compact rounded p-1 text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                    aria-label={t('team.eggs.closeNewFormAria')}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <label className="space-y-1 text-xs text-[var(--pr-text-muted)] sm:col-span-2">
                    <span>{t('team.eggs.labelField')}</span>
                    <input
                      type="text"
                      value={eggLabel}
                      onChange={(e) => setEggLabel(e.target.value)}
                      placeholder={t('team.eggs.labelPlaceholder')}
                      className="pr-input py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[var(--pr-text-muted)]">
                    <span>{t('team.eggs.daysToHatchField')}</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={eggTotalDaysDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setEggTotalDaysDraft(raw);
                        if (raw.trim() !== '') {
                          setEggTotalDays(clampInt(raw, 1, 60, 5));
                        }
                      }}
                      onBlur={() => {
                        const clamped = clampInt(eggTotalDaysDraft, 1, 60, 5);
                        setEggTotalDays(clamped);
                        setEggTotalDaysDraft(String(clamped));
                      }}
                      className="pr-input font-mono-num py-1.5 text-xs"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--pr-text-muted)]">
                      {t('team.eggs.speciesOptionalLabel')}{' '}
                      <strong className="text-[var(--pr-text)]">
                        {eggSpeciesId && data.speciesMap[eggSpeciesId]
                          ? data.speciesMap[eggSpeciesId].name
                          : t('team.eggs.mysteryChooseAtHatch')}
                      </strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setEggSpeciesPickerOpen((prev) => !prev)
                        }
                        className="pr-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {t(
                          eggSpeciesPickerOpen
                            ? 'team.eggs.closePicker'
                            : 'team.eggs.chooseSpecies',
                        )}
                      </button>
                      {eggSpeciesId && (
                        <button
                          type="button"
                          onClick={() => setEggSpeciesId('')}
                          className="pr-btn-secondary px-2 py-1 text-[11px] text-[var(--pr-text-muted)]"
                        >
                          {t('team.eggs.makeMystery')}
                        </button>
                      )}
                    </div>
                  </div>
                  {eggSpeciesPickerOpen && (
                    <div className="pr-card p-2.5">
                      <SpeciesPicker
                        pokedex={data.pokedex}
                        typeChart={data.typeChart}
                        selectedSpeciesId={
                          eggSpeciesId || data.pokedex[0]?.id || 'bulbasaur'
                        }
                        onSelect={(sp) => {
                          setEggSpeciesId(sp.id);
                          setEggSpeciesPickerOpen(false);
                        }}
                        idPrefix="new-egg-species"
                        label={t('team.eggs.speciesPickerLabel')}
                      />
                    </div>
                  )}
                </div>

                <label className="block space-y-1 text-xs text-[var(--pr-text-muted)]">
                  <span>{t('team.eggs.notesField')}</span>
                  <input
                    type="text"
                    value={eggNotes}
                    onChange={(e) => setEggNotes(e.target.value)}
                    placeholder={t('team.eggs.notesPlaceholder')}
                    className="pr-input py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                  />
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddEggFormOpen(false);
                      setEggSpeciesPickerOpen(false);
                    }}
                    className="pr-btn-secondary px-3 py-1.5 text-xs"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={eggBusy}
                    className="rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {t(eggBusy ? 'team.eggs.savingEgg' : 'team.eggs.saveEgg')}
                  </button>
                </div>
              </form>
            )}

            {eggs.length === 0 ? (
              <p className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-4 text-center text-xs text-[var(--pr-text-muted)]">
                {isPokedexAddLocked ? (
                  t('team.eggs.emptyLocked')
                ) : (
                  <>
                    {t('team.eggs.emptyBeforeAdd')}
                    <strong>{t('team.eggs.addButtonInline')}</strong>
                    {t('team.eggs.emptyAfterAdd')}
                  </>
                )}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {eggs.map((egg) => {
                  const linkedSpecies = egg.speciesId
                    ? data.speciesMap[egg.speciesId]
                    : undefined;
                  const safeTotal = Math.max(1, egg.totalDays);
                  const elapsed = Math.max(0, safeTotal - egg.daysRemaining);
                  const progressPct = Math.min(
                    100,
                    Math.round((elapsed / safeTotal) * 100),
                  );
                  const isReady = egg.daysRemaining <= 0;
                  const isMysteryBlocked =
                    isLiveNonMaster && !linkedSpecies && isPokedexAddLocked;
                  const isHatchBlocked =
                    isLiveNonMaster && (!isReady || isMysteryBlocked);
                  const isPickingHatchSpecies =
                    hatchingEggId === egg.id && !isMysteryBlocked;
                  const chosenHatchSpecies =
                    data.speciesMap[hatchSpeciesId] ?? data.pokedex[0];

                  return (
                    <div
                      key={egg.id}
                      className={`pr-panel-inset flex flex-col justify-between gap-2.5 p-3 ${
                        isReady
                          ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)]'
                          : ''
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            {linkedSpecies ? (
                              <PokemonSprite
                                species={linkedSpecies}
                                typeChart={data.typeChart}
                                size="sm"
                              />
                            ) : (
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-chip-gold-bg)] text-xl">
                                <span aria-hidden="true">🥚</span>
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                                {egg.label}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                {linkedSpecies ? (
                                  <span className="rounded border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)]">
                                    {linkedSpecies.name}
                                  </span>
                                ) : (
                                  <span className="rounded border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet-text)]">
                                    {t('team.eggs.mysterySpeciesBadge')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={eggBusy}
                            onClick={() => void handleRemoveEgg(egg)}
                            aria-label={t('team.eggs.removeEggAria', {
                              label: egg.label,
                            })}
                            title={t('team.eggs.removeEggTitle')}
                            className="pr-btn-compact rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-crimson)]/15 hover:text-[var(--pr-accent-crimson-text)] disabled:opacity-40"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {egg.notes && (
                          <p className="text-[11px] text-[var(--pr-text-muted)]">
                            {egg.notes}
                          </p>
                        )}

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={
                                isReady
                                  ? 'font-bold text-[var(--pr-accent-gold-text)]'
                                  : 'text-[var(--pr-text-muted)]'
                              }
                            >
                              {isReady
                                ? t('team.eggs.readyToHatch')
                                : t(
                                    egg.daysRemaining === 1
                                      ? 'team.eggs.daysRemainingOne'
                                      : 'team.eggs.daysRemainingMany',
                                    { count: egg.daysRemaining },
                                  )}
                            </span>
                            <span className="font-mono-num text-[var(--pr-text-muted)]">
                              {t('team.eggs.daysProgressShort', {
                                elapsed,
                                total: safeTotal,
                              })}
                            </span>
                          </div>
                          <div className="pr-hp-track h-1.5">
                            <div
                              className="pr-hp-fill"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor: isReady
                                  ? 'var(--pr-accent-gold)'
                                  : 'var(--pr-accent-sky)',
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5">
                          {!isLiveNonMaster && (
                            <>
                              <button
                                type="button"
                                disabled={eggBusy || egg.daysRemaining <= 0}
                                onClick={() =>
                                  void handleAdjustEggDays(egg.id, -1)
                                }
                                title={t('team.eggs.decreaseDayTitle')}
                                className="pr-btn-secondary font-mono-num min-h-8 px-2 py-1 text-xs"
                              >
                                {t('team.eggs.minusOneDay')}
                              </button>
                              <button
                                type="button"
                                disabled={eggBusy || egg.daysRemaining >= 60}
                                onClick={() =>
                                  void handleAdjustEggDays(egg.id, 1)
                                }
                                title={t('team.eggs.increaseDayTitle')}
                                className="pr-btn-secondary font-mono-num min-h-8 px-2 py-1 text-xs"
                              >
                                {t('team.eggs.plusOneDay')}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={eggBusy || isHatchBlocked}
                            onClick={() => handleStartHatchEgg(egg)}
                            className={`inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              isReady && !isMysteryBlocked
                                ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] hover:opacity-90'
                                : 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                            }`}
                            title={
                              isMysteryBlocked
                                ? t('team.eggs.hatchMysteryBlockedTitle')
                                : isLiveNonMaster && !isReady
                                  ? t('team.eggs.hatchNotReadyTitle')
                                  : isReady
                                    ? t('team.eggs.hatchReadyTitle')
                                    : t('team.eggs.hatchOverrideTitle')
                            }
                          >
                            <span aria-hidden="true">🐣</span>
                            <span>{t('team.eggs.hatchButton')}</span>
                          </button>
                        </div>

                        {isPickingHatchSpecies && (
                          <div className="pr-card space-y-2 border-[var(--pr-accent-gold)]/50 p-2.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                              <span>{t('team.eggs.chooseHatchSpecies')}</span>
                              <button
                                type="button"
                                onClick={() => setHatchingEggId(null)}
                                className="pr-btn-compact rounded p-0.5 text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                                aria-label={t('team.eggs.cancelHatchChoiceAria')}
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <SpeciesPicker
                              pokedex={data.pokedex}
                              typeChart={data.typeChart}
                              selectedSpeciesId={
                                chosenHatchSpecies?.id ?? 'bulbasaur'
                              }
                              onSelect={(sp) => setHatchSpeciesId(sp.id)}
                              idPrefix={`hatch-egg-${egg.id}`}
                              label={t('team.eggs.hatchlingSpeciesLabel')}
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setHatchingEggId(null)}
                                className="pr-btn-secondary px-2.5 py-1 text-xs"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="button"
                                disabled={eggBusy || !chosenHatchSpecies}
                                onClick={() => {
                                  if (chosenHatchSpecies) {
                                    void handleExecuteHatch(
                                      egg,
                                      chosenHatchSpecies,
                                    );
                                  }
                                }}
                                className="pr-btn-compact rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-xs font-bold text-[var(--pr-on-gold)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {t('team.eggs.confirmHatch')}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {/* Blocco 3 (alpha-1.0.S + v3.0-H): Fuori-Lotta — Centro Pokémon, Allenamento, Riposo/Accampamento & Pensione */}
      {effectiveSubTab === 'uova' && (
      <details open className="pr-card-editorial group">
        <summary className="pr-sheet-header flex-wrap cursor-pointer list-none transition-colors hover:bg-[var(--pr-surface-hover)] [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <Sparkles className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
            {t('team.ooc.summaryTitle')}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-[11px] font-normal text-[var(--pr-text-muted)]">
            {injuredPokemonCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 font-semibold text-[var(--pr-accent-crimson-text)]">
                <HpHeartIcon size={11} className="shrink-0" />
                {t(
                  injuredPokemonCount === 1
                    ? 'team.ooc.injuredOne'
                    : 'team.ooc.injuredMany',
                  { count: injuredPokemonCount },
                )}
              </span>
            )}
            {readyEggsCount > 0 && (
              <span className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 font-semibold text-[var(--pr-accent-gold-text)]">
                {t(
                  readyEggsCount === 1
                    ? 'team.ooc.readyEggOne'
                    : 'team.ooc.readyEggMany',
                  { count: readyEggsCount },
                )}
              </span>
            )}
            <span className="font-mono-num">
              {t('team.ooc.foodRations', {
                count: getInventoryCount(normalizedTrainer, 'cibo-pokemon'),
              })}
            </span>
          </span>
        </summary>

        <div className="space-y-3 p-4">
          <StatusMessage
            variant="status"
            className="rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs text-[var(--pr-text)]"
          >
            {outOfCombatNotice}
          </StatusMessage>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* Centro Pokémon 1-clic */}
            <div className="pr-panel-inset space-y-2 border-[var(--pr-accent-emerald)]/35 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald)]">
                <HpHeartIcon size={13} className="shrink-0" />
                <span>{t('team.ooc.centerTitle')}</span>
              </div>
              <div className="space-y-1.5 text-xs text-[var(--pr-text-muted)]">
                <CheckboxField
                  checked={centerIncludePcBox}
                  onChange={(e) => setCenterIncludePcBox(e.target.checked)}
                  accentClassName="accent-[var(--pr-accent-emerald)]"
                >
                  <span>
                    {t('team.shell.centerIncludePcBox', { count: box.length })}
                  </span>
                </CheckboxField>
                <CheckboxField
                  checked={centerRechargeKeyStone}
                  onChange={(e) =>
                    setCenterRechargeKeyStone(e.target.checked)
                  }
                  accentClassName="accent-[var(--pr-accent-emerald)]"
                >
                  <span>{t('team.shell.centerRechargeKeyStone')}</span>
                </CheckboxField>
              </div>
              <button
                type="button"
                disabled={
                  centerBusy ||
                  (team.length === 0 &&
                    (!centerIncludePcBox || box.length === 0))
                }
                onClick={() => void handlePokemonCenterHeal()}
                className="w-full rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
              >
                {t(
                  centerBusy
                    ? 'team.shell.pokemonCenterHealing'
                    : 'team.ooc.centerHealButton',
                )}
              </button>
            </div>

            {/* Sessione di Allenamento */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-gold)]">
                <D6SuccessIcon size={14} className="shrink-0" />
                <span>{t('team.ooc.trainingTitle')}</span>
              </div>
              {selectedPokemon ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label={t('team.ooc.trainingAttrAria')}
                      value={trainAttr}
                      onChange={(e) =>
                        setTrainAttr(e.target.value as PhysicalAttributeKey)
                      }
                      className="pr-input px-2 py-1 text-xs"
                    >
                      {physicalAttrs.map((a) => (
                        <option key={a.key} value={a.key}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t('team.ooc.trainingSkillAria')}
                      value={trainSkill}
                      onChange={(e) =>
                        setTrainSkill(e.target.value as PokemonSkillKey)
                      }
                      className="pr-input px-2 py-1 text-xs"
                    >
                      {skillGroups.flatMap((g) => g.items).map((sk) => (
                        <option key={sk.key} value={sk.key}>
                          {sk.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label={t('team.ooc.trainerAttrAria')}
                      value={trainTrainerAttr}
                      onChange={(e) =>
                        setTrainTrainerAttr(
                          e.target.value as TrainerTrainingAttributeKey,
                        )
                      }
                      className="pr-input px-2 py-1 text-xs"
                    >
                      {TRAINER_TRAINING_ATTR_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {t('team.ooc.trainerPrefix', {
                            label: getLocalizedAttributeLabel(key, lang),
                          })}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={t('team.ooc.trainerSkillAria')}
                      value={trainTrainerSkill}
                      onChange={(e) =>
                        setTrainTrainerSkill(
                          e.target.value as TrainerSkillKey | 'none',
                        )
                      }
                      className="pr-input px-2 py-1 text-xs"
                    >
                      <option value="none">
                        {t('team.ooc.trainerSkillNone')}
                      </option>
                      {TRAINER_TRAINING_SKILL_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {t('team.ooc.trainerPrefix', {
                            label: getLocalizedSkillLabel(key, lang),
                          })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <select
                    aria-label={t('team.ooc.trainingDifficultyAria')}
                    value={trainDifficulty}
                    onChange={(e) =>
                      setTrainDifficulty(
                        clampInt(e.target.value, 1, 5, 2),
                      )
                    }
                    className="pr-input w-full px-2 py-1 text-xs"
                  >
                    {TRAINING_DIFFICULTIES.map((diff) => (
                      <option key={diff} value={diff}>
                        {t('team.ooc.trainingDifficultyOption', { diff })}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const res = runTrainingSession(
                        selectedPokemon,
                        trainAttr,
                        trainSkill,
                        trainDifficulty,
                        Math.random,
                        {
                          species: selectedSpecies,
                          defenseMode: activeDefenseMode,
                          trainer: normalizedTrainer,
                          trainerAttribute: trainTrainerAttr,
                          trainerSkill: trainTrainerSkill,
                        },
                      );
                      replacePokemon(
                        selectedPokemon.instanceId,
                        res.updatedPokemon,
                      );
                      if (res.updatedTrainer) {
                        updateTrainer(res.updatedTrainer);
                      }
                      const warningSuffix =
                        res.warningsIt && res.warningsIt.length > 0
                          ? ` ⚠️ ${res.warningsIt.join(' ')}`
                          : '';
                      const noticeText = `${res.summaryText}${warningSuffix}`;
                      setOutOfCombatNotice(noticeText);
                      if (isLive) void appendRoomLog('info', noticeText);
                      else appendCombatLog('info', noticeText);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25"
                  >
                    <D6SuccessIcon size={13} className="shrink-0" />
                    <span>
                      {t('team.ooc.trainButton', {
                        name: selectedPokemon.nickname,
                      })}
                    </span>
                  </button>
                </>
              ) : (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  {t('team.ooc.selectPokemonPrompt')}
                </p>
              )}
            </div>

            {/* Riposo / Accampamento */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald)]">
                {t('team.ooc.campTitle')}
              </div>
              <CheckboxField
                checked={consumeCampFood}
                onChange={(e) => setConsumeCampFood(e.target.checked)}
                accentClassName="accent-[var(--pr-accent-emerald)]"
                className="text-xs text-[var(--pr-text-muted)]"
              >
                <span>
                  {t('team.ooc.consumeCampFood', {
                    count: getInventoryCount(normalizedTrainer, 'cibo-pokemon'),
                  })}
                </span>
              </CheckboxField>
              <button
                type="button"
                disabled={campRestBusy || team.length === 0}
                onClick={() => void handleCampRest()}
                className="w-full rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t(
                  campRestBusy
                    ? 'team.ooc.campRestBusy'
                    : 'team.ooc.campRestButton',
                )}
              </button>
            </div>

            {/* Pensione Pokémon */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                {t('team.ooc.daycareTitle')}
              </div>
              {selectedPokemon ? (
                <div className="flex items-center gap-2">
                  <FormField
                    label={t('team.ooc.daycareDaysLabel')}
                    labelMode="sr-only"
                    noWrapper
                  >
                    {({ id }) => (
                      <input
                        id={id}
                        type="number"
                        min={1}
                        max={14}
                        value={daycareDaysDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setDaycareDaysDraft(raw);
                          if (raw.trim() !== '') {
                            setDaycareDays(clampInt(raw, 1, 14, 1));
                          }
                        }}
                        onBlur={() => {
                          const clamped = clampInt(daycareDaysDraft, 1, 14, 1);
                          setDaycareDays(clamped);
                          setDaycareDaysDraft(String(clamped));
                        }}
                        className="pr-input font-mono-num w-16 px-2 py-1 text-xs"
                      />
                    )}
                  </FormField>
                  <button
                    type="button"
                    onClick={() => {
                      const safeDays = Math.min(
                        14,
                        Math.max(1, Math.trunc(daycareDays) || 1),
                      );
                      const res = runDaycareStay(
                        selectedPokemon,
                        safeDays,
                        undefined,
                        { resetAfterWithdraw: true },
                      );
                      replacePokemon(
                        selectedPokemon.instanceId,
                        res.updatedPokemon,
                      );
                      setOutOfCombatNotice(res.summaryText);
                      if (isLive) void appendRoomLog('info', res.summaryText);
                      else appendCombatLog('info', res.summaryText);
                    }}
                    className="flex-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/25"
                  >
                    {t('team.ooc.daycareWithdrawButton', {
                      days: daycareDays,
                    })}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  {t('team.ooc.selectPokemonPrompt')}
                </p>
              )}
            </div>
          </div>
        </div>
      </details>
      )}

    </>
  );
}
