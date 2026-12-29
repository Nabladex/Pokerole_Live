import { memo } from 'react';
import { MAX_MANUAL_NEW_DAY_DAYS } from '../../engine/outOfCombat';
import {
  formatLocalizedNumber,
  getLocalizedAbilityName,
  getLocalizedItemName,
  getLocalizedSceneEnvironmentLabel,
  getLocalizedTimeOfDayLabel,
  useI18n,
} from '../../i18n';
import { useRoomStore } from '../../store/useRoomStore';
import { DEFAULT_MANUAL_NEW_DAY_OPTIONS, type SceneEnvironmentId, type TimeOfDayId } from '../../types';
import { HpHeartIcon } from '../icons';
import { Moon, Sparkles, Sun } from 'lucide-react';
import {
  useMasterParticipantDerivations,
  type MasterTabCtx,
} from './useMasterTabController';

const MANUAL_NEW_DAY_OPTION_ITEMS = [
  ['applyLongRest', 'master.scene.clock.opt.applyLongRest'],
  ['rechargeKeyStone', 'master.scene.clock.opt.rechargeKeyStone'],
  ['advanceDaycare', 'master.scene.clock.opt.advanceDaycare'],
  ['healLethalDamage', 'master.scene.clock.opt.healLethalDamage'],
  ['consumeRations', 'master.scene.clock.opt.consumeRations'],
  ['advanceEggs', 'master.scene.clock.opt.advanceEggs'],
  ['triggerHoneyGather', 'master.scene.clock.opt.triggerHoneyGather'],
  ['triggerRegenerator', 'master.scene.clock.opt.triggerRegenerator'],
  ['triggerPickup', 'master.scene.clock.opt.triggerPickup'],
] as const;

export type SceneClockPanelProps = Pick<
  MasterTabCtx,
  | 'activeLastNewDayReport'
  | 'activeSceneClock'
  | 'allRoomPlayerIds'
  | 'clearDaycareSelection'
  | 'consumeRestFood'
  | 'data'
  | 'dayAdvanceMode'
  | 'defaultRewardTargets'
  | 'effectiveTickTargetIds'
  | 'handleAdvanceSceneAction'
  | 'handleExecuteGroupRest'
  | 'handlePrimaryNewDayAction'
  | 'handleUpdateSceneClock'
  | 'isActionBusy'
  | 'isLive'
  | 'liveDaycareByPlayer'
  | 'localBox'
  | 'localDaycareIds'
  | 'newDayPanelOpen'
  | 'pokeCenterIncludePcBox'
  | 'pokeCenterRechargeKeyStone'
  | 'roomParticipants'
  | 'sceneReminders'
  | 'selectAllBoxForDaycare'
  | 'setConsumeRestFood'
  | 'setDayAdvanceMode'
  | 'setNewDayPanelOpen'
  | 'setPokeCenterIncludePcBox'
  | 'setPokeCenterRechargeKeyStone'
  | 'setSceneReminders'
  | 'setTickOptions'
  | 'setTickSelectedPlayerIds'
  | 'team'
  | 'tickBusy'
  | 'tickOptions'
  | 'toggleLiveDaycarePokemon'
  | 'toggleLocalDaycarePokemon'
  | 'toggleTickTarget'
> & {
  tickSelectedPlayerIds?: MasterTabCtx['tickSelectedPlayerIds'];
  pokeCenterMasterOverride?: MasterTabCtx['pokeCenterMasterOverride'];
  setPokeCenterMasterOverride?: MasterTabCtx['setPokeCenterMasterOverride'];
};

export const SceneClockPanel = memo(function SceneClockPanel({
  activeLastNewDayReport,
  activeSceneClock,
  allRoomPlayerIds: propAllRoomPlayerIds,
  clearDaycareSelection,
  consumeRestFood,
  data,
  dayAdvanceMode,
  defaultRewardTargets: propDefaultRewardTargets,
  effectiveTickTargetIds: propEffectiveTickTargetIds,
  handleAdvanceSceneAction,
  handleExecuteGroupRest,
  handlePrimaryNewDayAction,
  handleUpdateSceneClock,
  isActionBusy,
  isLive,
  liveDaycareByPlayer,
  localBox,
  localDaycareIds,
  newDayPanelOpen,
  pokeCenterIncludePcBox,
  pokeCenterMasterOverride = false,
  pokeCenterRechargeKeyStone,
  roomParticipants: propRoomParticipants,
  sceneReminders,
  selectAllBoxForDaycare,
  setConsumeRestFood,
  setDayAdvanceMode,
  setNewDayPanelOpen,
  setPokeCenterIncludePcBox,
  setPokeCenterMasterOverride,
  setPokeCenterRechargeKeyStone,
  setSceneReminders,
  setTickOptions,
  setTickSelectedPlayerIds,
  team,
  tickBusy,
  tickOptions,
  tickSelectedPlayerIds = null,
  toggleLiveDaycarePokemon,
  toggleLocalDaycarePokemon,
  toggleTickTarget,
}: SceneClockPanelProps) {
  const { lang, t } = useI18n();
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const liveDerived = useMasterParticipantDerivations({
    roomPlayers: isLive ? roomPlayers : undefined,
    isLive,
    team,
    selectedRewardPlayerIds: null,
    tickSelectedPlayerIds,
    reqTargetIds: [],
    awardTargetId: 'all',
  });
  const hasLivePlayers = Boolean(isLive && roomPlayers);
  const roomParticipants = hasLivePlayers
    ? liveDerived.roomParticipants
    : propRoomParticipants;
  const allRoomPlayerIds = hasLivePlayers
    ? liveDerived.allRoomPlayerIds
    : propAllRoomPlayerIds;
  const defaultRewardTargets = hasLivePlayers
    ? liveDerived.defaultRewardTargets
    : propDefaultRewardTargets;
  const effectiveTickTargetIds = hasLivePlayers
    ? liveDerived.effectiveTickTargetIds
    : propEffectiveTickTargetIds;
  const activeTickOptionCount = MANUAL_NEW_DAY_OPTION_ITEMS.reduce(
    (count, [key]) => count + (tickOptions[key] ? 1 : 0),
    0,
  );
  const totalTickOptionCount = MANUAL_NEW_DAY_OPTION_ITEMS.length;
  const isNarrativeDayMode = dayAdvanceMode === 'narrative';
  const primaryNewDayDisabled = isNarrativeDayMode
    ? isActionBusy('scene-clock')
    : tickBusy || isActionBusy('new-day-tick');

  return (
    <>
      {/* Blocco 3 (alpha-1.1.S): Stato Scena, Ambiente Condiviso & Riposo di Gruppo */}
      <section
        aria-label={t('master.scene.clock.sectionAria')}
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              {activeSceneClock.timeOfDay === 'night' ? (
                <Moon className="h-4 w-4 text-[var(--pr-accent-violet)]" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              )}
              <span>{t('master.scene.clock.title')}</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              {t('master.scene.clock.subtitleStart')}
              <strong>{t('master.scene.clock.duskBall')}</strong>
              {t('master.scene.clock.subtitleAnd')}
              <strong>{t('master.scene.clock.diveBall')}</strong>
              {t('master.scene.clock.subtitleEnd')}
            </p>
          </div>
          <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]">
            <span>
              {t('master.scene.clock.statusPill', {
                day: formatLocalizedNumber(activeSceneClock.day, undefined, lang),
                timeOfDay: getLocalizedTimeOfDayLabel(activeSceneClock.timeOfDay, lang),
                environment: getLocalizedSceneEnvironmentLabel(
                  activeSceneClock.environment,
                  lang,
                ),
                sceneCount: formatLocalizedNumber(
                  activeSceneClock.sceneCount,
                  undefined,
                  lang,
                ),
              })}
            </span>
          </span>
        </div>

        {/* Fascia unica bersagli scena (Live): condivisa tra Riposo, Centro Pokémon, Tick e Pensione */}
        {isLive && roomParticipants.length > 0 && (
          <div
            role="group"
            aria-label={t('master.scene.clock.targetsAria')}
            className="space-y-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[var(--pr-text)]">
                  {t('master.scene.clock.targetsTitle', {
                    selected: formatLocalizedNumber(
                      effectiveTickTargetIds.length,
                      undefined,
                      lang,
                    ),
                    total: formatLocalizedNumber(
                      roomParticipants.length,
                      undefined,
                      lang,
                    ),
                  })}
                </span>
                <span className="text-[11px] text-[var(--pr-text-muted)]">
                  {t('master.scene.clock.targetsHint')}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setTickSelectedPlayerIds(defaultRewardTargets)
                  }
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('master.players.rewards.playersOnly')}
                </button>
                <button
                  type="button"
                  onClick={() => setTickSelectedPlayerIds(allRoomPlayerIds)}
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('master.scene.clock.allBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setTickSelectedPlayerIds([])}
                  className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                >
                  {t('common.none')}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roomParticipants.map((p) => {
                const checked = effectiveTickTargetIds.includes(p.playerId);
                return (
                  <button
                    key={`scene-target-${p.playerId}`}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleTickTarget(p.playerId)}
                    className={`pr-target-min inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      checked
                        ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    <span>{checked ? '✓' : '○'}</span>
                    <span>{p.trainerName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {sceneReminders.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs text-[var(--pr-accent-gold-text)]"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-[var(--pr-accent-gold-text)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('master.scene.clock.remindersTitle')}</span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                {sceneReminders.map((rem) => {
                  const normalizedAbilityId = rem.abilityId.trim().toLowerCase();
                  const abilityRecord =
                    data.abilitiesMap[rem.abilityId] ??
                    data.abilities.find(
                      (a) => a.id.toLowerCase() === normalizedAbilityId,
                    );
                  const abilityLabel =
                    getLocalizedAbilityName(
                      abilityRecord ?? {
                        id: rem.abilityId,
                        name: rem.abilityNameIt,
                        nameIt: rem.abilityNameIt,
                      },
                      lang,
                    ) || rem.abilityNameIt;
                  return (
                    <li key={`${rem.pokemonId}-${rem.abilityId}`}>
                      <strong>{rem.pokemonNickname}</strong>
                      {rem.ownerName ? ` (${rem.ownerName})` : ''} —{' '}
                      <span className="font-semibold text-[var(--pr-accent-gold-text)]">
                        {abilityLabel}
                      </span>
                      : {rem.noteIt}
                    </li>
                  );
                })}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setSceneReminders([])}
              className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/35 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
            >
              {t('common.close')}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Orologio di Scena & Ambiente Condiviso */}
          <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--pr-text)]">
                {t('master.scene.clock.timeHeading')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeSceneClock.day <= 1 || isActionBusy('scene-clock')}
                  aria-label={t('master.scene.clock.prevDayAria')}
                  onClick={() =>
                    void handleUpdateSceneClock(
                      {
                        ...activeSceneClock,
                        day: Math.max(1, activeSceneClock.day - 1),
                      },
                      undefined,
                      t('master.scene.clock.prevDayLog'),
                    )
                  }
                  className="pr-btn-compact font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                >
                  {t('master.scene.clock.prevDayBtn')}
                </button>
                <span className="font-mono-num px-1.5 font-bold text-[var(--pr-accent-gold-text)]">
                  {t('nav.dayShort', {
                    day: formatLocalizedNumber(activeSceneClock.day, undefined, lang),
                  })}
                </span>
              </div>
            </div>

            {/* Azione primaria Nuovo Giorno con selettore esplicito Meccanico / Narrativo */}
            <div className="space-y-2 rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-surface)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  {t('master.scene.clock.modeLabel')}
                </span>
                <div
                  role="group"
                  aria-label={t('master.scene.clock.modeGroupAria')}
                  className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={!isNarrativeDayMode}
                    onClick={() => setDayAdvanceMode('mechanical')}
                    className={`pr-btn-compact rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      !isNarrativeDayMode
                        ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {t('master.scene.clock.modeMechanical')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={isNarrativeDayMode}
                    onClick={() => setDayAdvanceMode('narrative')}
                    className={`pr-btn-compact rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      isNarrativeDayMode
                        ? 'bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {t('master.scene.clock.modeNarrative')}
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={primaryNewDayDisabled}
                onClick={() => void handlePrimaryNewDayAction()}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors disabled:opacity-50 ${
                  isNarrativeDayMode
                    ? 'border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/18'
                    : 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] hover:opacity-90'
                }`}
              >
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isNarrativeDayMode
                    ? t('master.scene.clock.newDayNarrativeBtn')
                    : t('master.scene.clock.newDayMechanicalBtn', {
                        days: formatLocalizedNumber(tickOptions.days, undefined, lang),
                      })}
                </span>
              </button>

              <p className="text-[11px] text-[var(--pr-text-muted)]">
                {isNarrativeDayMode
                  ? t('master.scene.clock.newDayNarrativeHint')
                  : t('master.scene.clock.newDayMechanicalHint', {
                      days: formatLocalizedNumber(tickOptions.days, undefined, lang),
                      active: formatLocalizedNumber(
                        activeTickOptionCount,
                        undefined,
                        lang,
                      ),
                      total: formatLocalizedNumber(
                        totalTickOptionCount,
                        undefined,
                        lang,
                      ),
                    })}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('next-scene')}
                className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/18 disabled:opacity-40"
              >
                {t('master.scene.clock.nextSceneBtn')}
              </button>
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('toggle-time')}
                className="rounded-lg border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/18 disabled:opacity-40"
              >
                {activeSceneClock.timeOfDay === 'day'
                  ? t('master.scene.clock.toNightBtn')
                  : t('master.scene.clock.toDayBtn')}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  {t('master.scene.clock.timeOfDayLabel')}
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(['day', 'night'] as TimeOfDayId[]).map((tod) => {
                    const active = activeSceneClock.timeOfDay === tod;
                    return (
                      <button
                        key={tod}
                        type="button"
                        disabled={isActionBusy('scene-clock')}
                        aria-pressed={active}
                        onClick={() =>
                          void handleUpdateSceneClock(
                            { ...activeSceneClock, timeOfDay: tod },
                            'scene',
                            t('master.scene.clock.timeOfDayLog', {
                              timeOfDay: getLocalizedTimeOfDayLabel(tod, lang),
                            }),
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                          active
                            ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        {tod === 'night' ? (
                          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{getLocalizedTimeOfDayLabel(tod, lang)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  {t('master.scene.clock.environmentLabel')}
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['open', 'cave', 'water'] as SceneEnvironmentId[]).map(
                    (env) => {
                      const active = activeSceneClock.environment === env;
                      return (
                        <button
                          key={env}
                          type="button"
                          disabled={isActionBusy('scene-clock')}
                          aria-pressed={active}
                          onClick={() =>
                            void handleUpdateSceneClock({
                              ...activeSceneClock,
                              environment: env,
                            })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                            active
                              ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          {getLocalizedSceneEnvironmentLabel(env, lang)}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Riposo / Centro Pokémon di Gruppo */}
          <div className="pr-panel-inset space-y-3 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
                <HpHeartIcon
                  size={15}
                  className="text-[var(--pr-accent-emerald)]"
                />
                <span>{t('master.scene.clock.restHeading')}</span>
              </span>
              <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                {isLive
                  ? t('master.scene.clock.activeTargets', {
                      selected: formatLocalizedNumber(
                        effectiveTickTargetIds.length,
                        undefined,
                        lang,
                      ),
                      total: formatLocalizedNumber(
                        roomParticipants.length,
                        undefined,
                        lang,
                      ),
                    })
                  : t('master.scene.clock.localTeam', {
                      count: formatLocalizedNumber(team.length, undefined, lang),
                    })}
              </span>
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
              <label className="inline-flex min-h-6 cursor-pointer items-center gap-2 text-xs text-[var(--pr-text-muted)]">
                <input
                  type="checkbox"
                  checked={consumeRestFood}
                  onChange={(e) => setConsumeRestFood(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--pr-accent-emerald)]"
                />
                <span>
                  {t('master.scene.clock.consumeFoodStart')}
                  <strong className="text-[var(--pr-text)]">
                    {t('master.scene.clock.pokemonFood')}
                  </strong>
                  {t('master.scene.clock.consumeFoodEnd')}
                </span>
              </label>
              <button
                type="button"
                disabled={tickBusy || isActionBusy('group-rest')}
                onClick={() => void handleExecuteGroupRest('camp')}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/18 disabled:opacity-50"
              >
                <span>{t('master.scene.clock.campBtn')}</span>
              </button>
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-chip-emerald-bg)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--pr-accent-emerald-text)]">
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={pokeCenterIncludePcBox}
                      onChange={(e) =>
                        setPokeCenterIncludePcBox(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-emerald)]"
                    />
                    <span>{t('master.scene.clock.includePcBox')}</span>
                  </label>
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={pokeCenterRechargeKeyStone}
                      onChange={(e) =>
                        setPokeCenterRechargeKeyStone(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-emerald)]"
                    />
                    <span>{t('master.scene.clock.rechargeKeyStone')}</span>
                  </label>
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-1.5 font-semibold text-[var(--pr-accent-gold-text)]">
                    <input
                      type="checkbox"
                      checked={pokeCenterMasterOverride}
                      onChange={(e) =>
                        setPokeCenterMasterOverride?.(e.target.checked)
                      }
                      className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>{t('master.scene.clock.masterOverride')}</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={tickBusy || isActionBusy('pokecenter-heal')}
                  onClick={() => void handleExecuteGroupRest('pokecenter')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] bg-[var(--pr-accent-emerald)] px-3 py-2 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <HpHeartIcon size={14} />
                  <span>{t('master.scene.clock.pokeCenterBtn')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (A): Opzioni Avanzate Tick Nuovo Giorno (collassato di default) */}
        <div className="space-y-3 rounded-xl border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-surface-inset)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sun className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span className="font-bold text-[var(--pr-accent-gold-text)]">
                {t('master.scene.clock.tickOptionsTitle')}
              </span>
              <span className="font-mono-num rounded-full border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                {t('master.scene.clock.tickSummaryPill', {
                  active: formatLocalizedNumber(
                    activeTickOptionCount,
                    undefined,
                    lang,
                  ),
                  total: formatLocalizedNumber(
                    totalTickOptionCount,
                    undefined,
                    lang,
                  ),
                  days: formatLocalizedNumber(tickOptions.days, undefined, lang),
                })}
              </span>
            </div>
            <button
              type="button"
              aria-expanded={newDayPanelOpen}
              onClick={() => setNewDayPanelOpen((v) => !v)}
              className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
            >
              {newDayPanelOpen
                ? t('master.scene.clock.hideOptions')
                : t('master.scene.clock.showOptions')}
            </button>
          </div>

          {newDayPanelOpen && (
            <div className="space-y-3">
              {/* Giorni + preset rapidi opzioni */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--pr-text-muted)]">
                    {t('master.scene.clock.daysLabel')}
                  </span>
                  {[1, 2, 3, 7].map((d) => {
                    const active = tickOptions.days === d;
                    return (
                      <button
                        key={`tick-days-${d}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setTickOptions((prev) => ({ ...prev, days: d }))
                        }
                        className={`pr-btn-compact font-mono-num rounded border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                          active
                            ? 'border-[var(--pr-accent-gold)]/70 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        +{d}
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={1}
                    max={MAX_MANUAL_NEW_DAY_DAYS}
                    aria-label={t('master.scene.clock.daysInputAria')}
                    value={tickOptions.days}
                    onChange={(e) =>
                      setTickOptions((prev) => ({
                        ...prev,
                        days: Math.max(
                          1,
                          Math.min(
                            MAX_MANUAL_NEW_DAY_DAYS,
                            Math.trunc(Number(e.target.value) || 1),
                          ),
                        ),
                      }))
                    }
                    className="font-mono-num min-h-6 w-16 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-xs text-[var(--pr-text)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setTickOptions((prev) => ({
                        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
                        days: prev.days,
                      }))
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/18"
                  >
                    {t('master.scene.clock.selectAll')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTickOptions((prev) => ({
                        days: prev.days,
                        applyLongRest: true,
                        rechargeKeyStone: false,
                        advanceDaycare: false,
                        healLethalDamage: false,
                        consumeRations: false,
                        advanceEggs: false,
                        triggerHoneyGather: false,
                        triggerRegenerator: false,
                        triggerPickup: false,
                      }))
                    }
                    className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    {t('master.scene.clock.restOnly')}
                  </button>
                </div>
              </div>

              {/* Checklist spunte ManualNewDayOptions */}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {MANUAL_NEW_DAY_OPTION_ITEMS.map(([key, labelKey]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px] text-[var(--pr-text)] hover:border-[var(--pr-border-strong)]"
                  >
                    <input
                      type="checkbox"
                      checked={tickOptions[key]}
                      onChange={(e) =>
                        setTickOptions((prev) => ({
                          ...prev,
                          [key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>{t(labelKey)}</span>
                  </label>
                ))}
              </div>

              {/* P7-C03: Selettore esplicito Pokémon in Pensione */}
              {tickOptions.advanceDaycare && (
                <div className="space-y-2 rounded-lg border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-surface)] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--pr-accent-sky-text)]">
                      {t('master.scene.clock.daycareTitle')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={selectAllBoxForDaycare}
                        className="pr-btn-compact rounded border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/18"
                      >
                        {t('master.scene.clock.selectPcBox')}
                      </button>
                      <button
                        type="button"
                        onClick={clearDaycareSelection}
                        className="pr-btn-compact rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        {t('master.scene.clock.clearBtn')}
                      </button>
                    </div>
                  </div>
                  {isLive ? (
                    effectiveTickTargetIds.length === 0 ? (
                      <p className="text-[11px] text-[var(--pr-text-muted)]">
                        {t('master.scene.clock.daycareNoTargets')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {effectiveTickTargetIds.map((pid) => {
                          const p = roomParticipants.find(
                            (x) => x.playerId === pid,
                          );
                          if (!p) return null;
                          const teamLocationLabel = t('master.scene.clock.locTeam');
                          const boxLocationLabel = t('master.scene.clock.locBox');
                          const candidates = [
                            ...(p.team ?? []).map((pkmn) => ({
                              pkmn,
                              location: teamLocationLabel,
                            })),
                            ...(p.pcBox ?? []).map((pkmn) => ({
                              pkmn,
                              location: boxLocationLabel,
                            })),
                          ];
                          const selectedIds = liveDaycareByPlayer[pid] ?? [];
                          return (
                            <div key={`daycare-p-${pid}`} className="space-y-1">
                              <div className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                                {t('master.scene.clock.daycareSelected', {
                                  trainer: p.trainerName,
                                  count: formatLocalizedNumber(
                                    selectedIds.length,
                                    undefined,
                                    lang,
                                  ),
                                })}
                              </div>
                              {candidates.length === 0 ? (
                                <p className="text-[10px] text-[var(--pr-text-subtle)]">
                                  {t('master.scene.clock.daycareEmpty')}
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {candidates.map(({ pkmn, location }) => {
                                    const checked = selectedIds.includes(
                                      pkmn.instanceId,
                                    );
                                    return (
                                      <button
                                        key={`dc-${pid}-${pkmn.instanceId}`}
                                        type="button"
                                        aria-pressed={checked}
                                        onClick={() =>
                                          toggleLiveDaycarePokemon(
                                            pid,
                                            pkmn.instanceId,
                                          )
                                        }
                                        className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                          checked
                                            ? 'border-[var(--pr-accent-sky)]/70 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                                        }`}
                                      >
                                        <span>{checked ? '✓' : '○'}</span>
                                        <span>
                                          {pkmn.nickname} ({location})
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : (() => {
                    const teamLocationLabel = t('master.scene.clock.locTeam');
                    const boxLocationLabel = t('master.scene.clock.locBox');
                    const localCandidates = [
                      ...team.map((pkmn) => ({
                        pkmn,
                        location: teamLocationLabel,
                      })),
                      ...localBox.map((pkmn) => ({
                        pkmn,
                        location: boxLocationLabel,
                      })),
                    ];
                    if (localCandidates.length === 0) {
                      return (
                        <p className="text-[11px] text-[var(--pr-text-muted)]">
                          {t('master.scene.clock.daycareEmpty')}
                        </p>
                      );
                    }
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {localCandidates.map(({ pkmn, location }) => {
                          const checked = localDaycareIds.includes(
                            pkmn.instanceId,
                          );
                          return (
                            <button
                              key={`dc-local-${pkmn.instanceId}`}
                              type="button"
                              aria-pressed={checked}
                              onClick={() =>
                                toggleLocalDaycarePokemon(pkmn.instanceId)
                              }
                              className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                checked
                                  ? 'border-[var(--pr-accent-sky)]/70 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                              }`}
                            >
                              <span>{checked ? '✓' : '○'}</span>
                              <span>
                                {pkmn.nickname} ({location})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                  <p className="text-[10px] text-[var(--pr-text-subtle)]">
                    {t('master.scene.clock.daycareHint')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Riepilogo Ultimo Tick (lastNewDayReport): sempre visibile anche con opzioni chiuse */}
        {activeLastNewDayReport && (() => {
          const daycareTotalPa = Object.values(
            activeLastNewDayReport.daycarePaByPokemonId ?? {},
          ).reduce((acc, v) => acc + v, 0);
          return (
            <div className="space-y-2 rounded-xl border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-chip-sky-bg)] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[var(--pr-accent-sky-text)]">
                  {t('master.scene.clock.reportTitle', {
                    days: formatLocalizedNumber(
                      activeLastNewDayReport.daysAdvanced,
                      undefined,
                      lang,
                    ),
                  })}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(activeLastNewDayReport.readyToHatchEggIds ?? []).length > 0 && (
                    <span className="rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-gold-text)]">
                      {t('master.scene.clock.reportEggs', {
                        count: formatLocalizedNumber(
                          (activeLastNewDayReport.readyToHatchEggIds ?? []).length,
                          undefined,
                          lang,
                        ),
                      })}
                    </span>
                  )}
                  {activeLastNewDayReport.honeyGatherPokedollars > 0 && (
                    <span className="font-mono-num rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-semibold text-[var(--pr-accent-gold-text)]">
                      {t('master.scene.clock.reportHoney', {
                        amount: formatLocalizedNumber(
                          activeLastNewDayReport.honeyGatherPokedollars,
                          undefined,
                          lang,
                        ),
                      })}
                    </span>
                  )}
                  {daycareTotalPa > 0 && (
                    <span className="font-mono-num rounded bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 font-semibold text-[var(--pr-accent-sky-text)]">
                      {t('master.scene.clock.reportDaycare', {
                        pa: formatLocalizedNumber(daycareTotalPa, undefined, lang),
                      })}
                    </span>
                  )}
                </div>
              </div>

              {(activeLastNewDayReport.summaryLinesIt ?? []).length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--pr-text)]">
                  {(activeLastNewDayReport.summaryLinesIt ?? []).map((line, idx) => (
                    <li key={`tick-sum-${idx}`}>{line}</li>
                  ))}
                </ul>
              )}

              {(activeLastNewDayReport.pickupFinds ?? []).length > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-emerald)]/30 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-emerald-text)]">
                  <strong>{t('master.scene.clock.reportPickup')}</strong>{' '}
                  {(activeLastNewDayReport.pickupFinds ?? [])
                    .map((f) => {
                      const itemLabel =
                        getLocalizedItemName(data.itemsMap[f.itemId], lang) ||
                        f.itemId;
                      return `${f.pokemonName} → +${formatLocalizedNumber(f.quantity, undefined, lang)}× ${itemLabel}`;
                    })
                    .join(' • ')}
                </div>
              )}

              {(activeLastNewDayReport.warningsIt ?? []).length > 0 && (
                <div className="space-y-0.5 rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                  {(activeLastNewDayReport.warningsIt ?? []).map((w, idx) => (
                    <div key={`tick-warn-${idx}`}>⚠️ {w}</div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </section>
    </>
  );
});
