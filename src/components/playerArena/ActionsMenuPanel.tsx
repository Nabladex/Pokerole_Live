import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  calculateDerivedStats,
  checkEnvChallengeSwitchBlock,
  hasAbility,
  resolveHealingZoneAction,
} from '../../engine';
import { getHeldItemBattleMetadata } from '../../engine/heldItems';
import {
  getItalianFallbackLangProps,
  getLocalizedMoveName,
  getLocalizedStatModifierShortLabel,
  getLocalizedStatusLabel,
  getLocalizedWeatherLabel,
  useI18n,
} from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { StatusAilmentId, WeatherId } from '../../types';
import {
  D6SuccessIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  WillShieldIcon,
} from '../icons';
import { replaceCombatantPokemonByMode } from '../arena/useArenaDerivedState';
import type { PlayerArenaViewProps } from './types';
import { MODIFIER_KEYS } from './helpers';
import type { PlayerArenaCtx } from './usePlayerArenaController';

const WEATHER_OPTIONS: readonly WeatherId[] = [
  'none',
  'sunny',
  'rain',
  'sandstorm',
  'hail',
];

export function ActionsMenuPanel({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const italianFallbackLangProps = getItalianFallbackLangProps(lang);
  const [healingZoneCustomHp, setHealingZoneCustomHp] = useState<string>('');
  const [healingZoneStatusId, setHealingZoneStatusId] = useState<string>('');
  const [healingZoneFeedback, setHealingZoneFeedback] = useState<string | null>(
    null,
  );
  const {
    panel,
    isLiveNonMaster,
    controlsAttacker,
    isSelectedMoveNeverMiss,
    reactionMoveEntries,
    pain,
    canReact,
    hasParallelPendingReactionsToResolve,
  } = ctx;

  const activeEnvChallenge =
    p.battlefield?.envChallenge ?? p.arena.battlefield?.envChallenge;
  const isHealingZonesActive = activeEnvChallenge === 'healing-zones';
  const attackerStatuses = p.attacker?.statuses ?? [];
  const selectedHealingStatusId: StatusAilmentId | undefined =
    (attackerStatuses.find((s) => s.id === healingZoneStatusId)?.id ??
      attackerStatuses[0]?.id) as StatusAilmentId | undefined;

  const handleUseHealingZone = (mode: 'heal_hp' | 'cure_status') => {
    if (!p.attacker || !p.attackerRefId || !p.attackerSpecies) return;
    const defenseMode = p.isLive
      ? (useRoomStore.getState().roomDoc?.defenseMode ??
        useGameStore.getState().defenseMode)
      : useGameStore.getState().defenseMode;
    const res = resolveHealingZoneAction(
      activeEnvChallenge,
      p.attacker,
      p.attackerSpecies,
      mode,
      {
        defenseMode,
        statusIdToCure:
          mode === 'cure_status' ? selectedHealingStatusId : undefined,
        masterOverride: !isLiveNonMaster,
      },
    );
    if (!res.ok) {
      setHealingZoneFeedback(res.messageIt);
      return;
    }

    let nextPokemon = res.updatedPokemon;
    let finalMessage = res.messageIt;
    if (mode === 'heal_hp' && !isLiveNonMaster) {
      const trimmed = healingZoneCustomHp.trim();
      if (trimmed.length > 0) {
        const parsed = Math.trunc(Number(trimmed));
        if (Number.isFinite(parsed) && parsed > 0 && parsed !== 2) {
          const maxHp =
            p.attackerDerived?.maxHp ??
            calculateDerivedStats(p.attacker, p.attackerSpecies, defenseMode)
              .maxHp;
          const customNextHp = Math.min(maxHp, p.attacker.currentHp + parsed);
          const customHealed = Math.max(0, customNextHp - p.attacker.currentHp);
          nextPokemon = {
            ...p.attacker,
            currentHp: customNextHp,
          };
          finalMessage = t('playerArena.actions.healingZoneOverrideLog', {
            parsed,
            name: p.attacker.nickname,
            healed: customHealed,
            current: customNextHp,
            max: maxHp,
          });
        }
      }
    }

    const deactivationReminder = t(
      'playerArena.actions.healingZoneDeactivationReminder',
    );
    const fullLogMessage = `${finalMessage} • ${deactivationReminder}`;

    replaceCombatantPokemonByMode(p.isLive, p.attackerRefId, nextPokemon);
    p.onActionNumber(
      'attacker',
      Math.min(5, (p.arena.attackerActionNumber ?? 1) + 1),
    );
    if (p.isLive) {
      void useRoomStore.getState().appendRoomLog('info', fullLogMessage);
    } else {
      useGameStore.getState().appendCombatLog('info', fullLogMessage);
    }
    setHealingZoneFeedback(fullLogMessage);
  };

  return (
    <>
        {panel === 'actions' && (
          <div
            {...italianFallbackLangProps}
            className="pr-card space-y-2.5 p-3"
          >
            <div className="grid grid-cols-2 gap-2">
              {!hasParallelPendingReactionsToResolve && (
                <>
                  <button
                    type="button"
                    disabled={!canReact || isSelectedMoveNeverMiss}
                    onClick={() => p.onReaction('evasion')}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] px-2 text-sm font-bold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-accent-sky)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <D6SuccessIcon size={15} className="shrink-0" />
                    {t('playerArena.dialogue.dodgeButton')}
                  </button>
                  <button
                    type="button"
                    disabled={
                      !canReact || !p.hasClashMove || isSelectedMoveNeverMiss
                    }
                    onClick={() => p.onReaction('clash')}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] px-2 text-sm font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <D6SuccessIcon size={15} className="shrink-0" />
                    {t('playerArena.dialogue.clashButton')}
                  </button>
                </>
              )}
              {reactionMoveEntries.map((entry) => (
                <button
                  key={`${entry.side}:${entry.move.id}`}
                  type="button"
                  disabled={Boolean(entry.targetImmune)}
                  title={entry.immuneReason}
                  onClick={() => p.onUseReactionMove(entry.side, entry.move)}
                  className={`min-h-12 rounded-xl border-2 px-2 text-xs font-bold transition-colors ${
                    entry.targetImmune
                      ? 'cursor-not-allowed border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] opacity-65'
                      : 'border-[var(--pr-accent-teal)]/55 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)] hover:bg-[var(--pr-accent-teal)]/20'
                  }`}
                >
                  <span className="inline-flex flex-wrap items-center justify-center gap-1">
                    <MoveCategoryIcon
                      category={entry.move.category}
                      size={13}
                      className="shrink-0"
                    />
                    <span>
                      {t('playerArena.actions.reactionMoveLabel', {
                        move: getLocalizedMoveName(entry.move, lang),
                      })}
                    </span>
                    {entry.priorityTag && (
                      <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]">
                        [{entry.priorityTag}]
                      </span>
                    )}
                  </span>
                  {entry.targetImmune ? (
                    <span className="block truncate text-[10px] font-normal text-[var(--pr-accent-gold-text)]">
                      {t('playerArena.actions.darkImmunePrankster')}
                    </span>
                  ) : (
                    p.attacker &&
                    p.defender &&
                    p.attackerRefId !== p.defenderRefId && (
                      <span className="block truncate text-[10px] font-normal text-[var(--pr-text-muted)]">
                        {entry.ownerName}
                      </span>
                    )
                  )}
                </button>
              ))}
              <button
                type="button"
                disabled={
                  !controlsAttacker ||
                  pain === 0 ||
                  !p.attacker ||
                  p.attacker.currentWill <= 0
                }
                onClick={p.onSpendWill}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] px-2 text-sm font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <WillShieldIcon size={15} className="shrink-0" />
                {t('playerArena.actions.endurePainWill')}
              </button>
              <button
                type="button"
                disabled={!controlsAttacker || !p.attacker}
                onClick={() => p.onRollInitiative('attacker')}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2 text-sm font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <D6SuccessIcon size={15} className="shrink-0" />
                {t('playerArena.actions.rollInitiative')}
                {p.attackerInit ? (
                  <span className="font-mono-num">
                    ({p.attackerInit.total})
                  </span>
                ) : (
                  ''
                )}
              </button>
              {!isLiveNonMaster && (
                <button
                  type="button"
                  onClick={p.onEndRound}
                  className="pr-btn-secondary font-display col-span-2 min-h-12 text-sm font-extrabold"
                >
                  {t('playerArena.actions.endRoundPrefix')}{' '}
                  <span className="font-mono-num">{p.arena.round}</span>
                </button>
              )}
            </div>

            {isHealingZonesActive && (
              <div className="pr-panel-inset space-y-2 border border-[var(--pr-accent-emerald)]/40 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald-text)]">
                    <HpHeartIcon size={13} className="shrink-0" />
                    <span>{t('playerArena.actions.healingZonesTitle')}</span>
                  </div>
                  {!isLiveNonMaster && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                      <span>{t('playerArena.actions.healingZoneOverrideHp')}</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        placeholder="2"
                        value={healingZoneCustomHp}
                        onChange={(e) => setHealingZoneCustomHp(e.target.value)}
                        className="pr-input font-mono-num min-h-9 !w-16 py-1.5 text-xs"
                      />
                    </label>
                  )}
                </div>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {t('playerArena.actions.healingZonesHelp')}
                </p>
                {attackerStatuses.length > 1 && (
                  <label className="flex items-center justify-between gap-2 text-[11px] text-[var(--pr-text-muted)]">
                    <span>{t('playerArena.actions.statusToCure')}</span>
                    <select
                      value={selectedHealingStatusId ?? ''}
                      onChange={(e) => setHealingZoneStatusId(e.target.value)}
                      className="pr-input min-h-9 !w-auto min-w-[140px] py-1.5 text-xs"
                    >
                      {attackerStatuses.map((st) => (
                        <option key={st.id} value={st.id}>
                          {getLocalizedStatusLabel(st.id, lang)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={
                      !controlsAttacker ||
                      !p.attacker ||
                      !p.attackerSpecies ||
                      p.attacker.currentHp <= 0
                    }
                    onClick={() => handleUseHealingZone('heal_hp')}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] px-2 text-xs font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <HpHeartIcon size={14} className="shrink-0" />
                    <span>{t('playerArena.actions.healingZoneHealHp')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      !controlsAttacker ||
                      !p.attacker ||
                      !p.attackerSpecies ||
                      p.attacker.currentHp <= 0 ||
                      attackerStatuses.length === 0
                    }
                    onClick={() => handleUseHealingZone('cure_status')}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-teal)]/55 bg-[var(--pr-chip-teal-bg)] px-2 text-xs font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:bg-[var(--pr-accent-teal)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span>{t('playerArena.actions.healingZoneCureStatus')}</span>
                  </button>
                </div>
                {healingZoneFeedback && (
                  <output className="block rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)]">
                    {healingZoneFeedback}
                  </output>
                )}
              </div>
            )}

            {p.onAttemptWildEscape &&
              (() => {
                const hasRunAway = Boolean(
                  p.attacker &&
                    hasAbility(p.attacker, 'run-away', 'fugafacile'),
                );
                const hasSmokeBall = Boolean(
                  p.attacker &&
                    !p.attacker.itemKnockedOff &&
                    getHeldItemBattleMetadata(
                      p.attacker.heldItem,
                      p.data.itemsMap,
                    ).smokeBallGuaranteedEscape,
                );
                const trappedRounds = p.attacker?.trappedRounds ?? 0;
                const isTrappedBlocked = trappedRounds > 0 && !hasRunAway;
                const attackerTypes =
                  p.arena.battlefield?.attackerTransform?.kind === 'terastallize' &&
                  p.arena.battlefield.attackerTransform.teraType
                    ? [p.arena.battlefield.attackerTransform.teraType]
                    : (p.attackerSpecies?.types ?? []);
                const mudSwitchBlock = p.attacker
                  ? checkEnvChallengeSwitchBlock(
                      p.arena.battlefield?.envChallenge,
                      attackerTypes,
                      {
                        pokemon: p.attacker,
                        itemsMap: p.data.itemsMap,
                        fieldContext: p.defender
                          ? { opponents: [p.defender] }
                          : undefined,
                        masterOverride:
                          !isLiveNonMaster &&
                          Boolean(p.arena.battlefield?.allowFreeTransformations),
                      },
                    )
                  : { blocked: false };

                return (
                  <div className="pr-panel-inset space-y-2 p-3 text-xs">
                    {p.isNpcBattle ? (
                      <div className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                        🚫 {t('playerArena.actions.escapeDisabledNpc')}
                      </div>
                    ) : (
                      <>
                        {(hasRunAway || (hasSmokeBall && !isTrappedBlocked && !mudSwitchBlock.blocked)) && (
                          <div className="rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                            ✨{' '}
                            {t('playerArena.actions.autoEscapeActive', {
                              source: hasRunAway
                                ? t('playerArena.actions.runAwayAbility')
                                : t('playerArena.actions.smokeBallItem'),
                            })}
                          </div>
                        )}
                        {trappedRounds > 0 && (
                          <div className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                            ⚠️{' '}
                            {t(
                              hasRunAway
                                ? 'playerArena.actions.trappedRunAway'
                                : 'playerArena.actions.trappedBlocked',
                              {
                                name:
                                  p.attacker?.nickname ??
                                  t('playerArena.actions.pokemonFallback'),
                                rounds: trappedRounds,
                              },
                            )}
                          </div>
                        )}
                        {mudSwitchBlock.blocked && mudSwitchBlock.blockedReason && (
                          <div className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                            ⚠️ {mudSwitchBlock.blockedReason}
                          </div>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      disabled={
                        !controlsAttacker ||
                        Boolean(p.isNpcBattle) ||
                        !p.attacker ||
                        !p.defender ||
                        isTrappedBlocked ||
                        mudSwitchBlock.blocked
                      }
                      onClick={p.onAttemptWildEscape}
                      className="pr-btn-secondary min-h-11 w-full px-3 text-sm font-bold"
                    >
                      <D6SuccessIcon size={15} className="shrink-0" />
                      🏃 {t('playerArena.actions.attemptEscape')}
                    </button>

                    {p.lastWildEscapeResult && !p.isNpcBattle && (
                      <div
                        role="region"
                        aria-label={t('playerArena.actions.escapeResultAria')}
                        className={`space-y-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                          p.lastWildEscapeResult.escaped
                            ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson-text)]'
                        }`}
                      >
                        <p>{p.lastWildEscapeResult.summaryText}</p>
                        {!p.isLive &&
                          p.lastWildEscapeResult.escaped &&
                          p.onCleanArenaAfterEscape && (
                            <button
                              type="button"
                              onClick={p.onCleanArenaAfterEscape}
                              className="min-h-9 w-full rounded-lg bg-[var(--pr-accent-emerald)] px-3 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                            >
                              🧹 {t('playerArena.actions.cleanArenaAfterEscape')}
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        )}
    </>
  );
}

export function AdvancedOptionsDisclosure({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const { t, lang } = useI18n();
  const italianFallbackLangProps = getItalianFallbackLangProps(lang);
  const {
    isLiveNonMaster,
    isRefOwnedByLocalPlayer,
    attackerSlotLabel,
    defenderSlotLabel,
  } = ctx;

  const liveUseSheerForce = useRoomStore(
    (s) => s.roomDoc?.liveBattle?.useSheerForce,
  );
  const [localUseSheerForce, setLocalUseSheerForce] = useState(true);
  const effectiveUseSheerForce =
    liveUseSheerForce !== undefined ? liveUseSheerForce : localUseSheerForce;
  const attackerHasSheerForce = Boolean(
    p.attacker && hasAbility(p.attacker, 'forzabruta', 'sheer-force'),
  );
  const canToggleSheerForce =
    attackerHasSheerForce &&
    (!isLiveNonMaster || isRefOwnedByLocalPlayer(p.attackerRefId));

  // Modificatori & Opzioni Avanzate: chiuso di default
  return (
    <details
      {...italianFallbackLangProps}
      className="advanced-disclosure pr-card"
    >
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-semibold text-[var(--pr-text)]">
            <Sparkles
              className="h-4 w-4 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            {t('playerArena.advanced.title')}
          </summary>
          <div className="space-y-4 border-t border-[var(--pr-border)] p-4 text-xs">
            {!isLiveNonMaster && (
              <>
                <label className="flex items-center justify-between gap-3 text-[var(--pr-text-muted)]">
                  <span className="font-semibold text-[var(--pr-text)]">
                    {t('playerArena.advanced.weatherLabel')}
                  </span>
                  <select
                    value={p.activeWeather}
                    onChange={(e) => p.onWeather(e.target.value as WeatherId)}
                    className="pr-input min-h-10 !w-auto min-w-[140px]"
                  >
                    {WEATHER_OPTIONS.map((weatherId) => (
                      <option key={weatherId} value={weatherId}>
                        {getLocalizedWeatherLabel(weatherId, lang)}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-4 text-[var(--pr-text)]">
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={p.holdBackHalf}
                      onChange={(e) =>
                        p.onPatchBattle({ holdBackHalf: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                    />
                    {t('playerArena.advanced.holdBack')}
                  </label>
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={p.shieldActive}
                      onChange={(e) =>
                        p.onPatchBattle({ shieldActive: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                    />
                    {t('playerArena.advanced.shieldActive')}
                  </label>
                  <label className="flex items-center gap-2">
                    {t('playerArena.advanced.extraDice')}
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={p.extraDice}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        const clamped = Number.isFinite(parsed)
                          ? Math.max(0, Math.min(10, Math.trunc(parsed)))
                          : 0;
                        p.onPatchBattle({ extraDice: clamped });
                      }}
                      className="pr-input font-mono-num min-h-10 !w-16"
                    />
                  </label>
                </div>
              </>
            )}

            {canToggleSheerForce && (
              <div className="flex flex-wrap items-center gap-4 text-[var(--pr-text)]">
                <label className="flex min-h-10 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={effectiveUseSheerForce}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setLocalUseSheerForce(next);
                      p.onPatchBattle({ useSheerForce: next });
                    }}
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  {t('playerArena.advanced.sheerForceToggle')}
                </label>
              </div>
            )}

            {(() => {
              const editableSides = (['attacker', 'defender'] as const).filter(
                (side) =>
                  !isLiveNonMaster ||
                  (side === 'attacker'
                    ? isRefOwnedByLocalPlayer(p.attackerRefId)
                    : isRefOwnedByLocalPlayer(p.defenderRefId)),
              );
              if (editableSides.length === 0) {
                return (
                  <p className="text-[var(--pr-text-muted)]">
                    {t('playerArena.advanced.noEditableModifiers')}
                  </p>
                );
              }
              return editableSides.map((side) => {
                const mods =
                  side === 'attacker'
                    ? p.arena.attackerModifiers
                    : p.arena.defenderModifiers;
                const actionNumber =
                  side === 'attacker'
                    ? p.arena.attackerActionNumber
                    : p.arena.defenderActionNumber;
                const sideLabel =
                  side === 'attacker' ? attackerSlotLabel : defenderSlotLabel;
                return (
                  <div key={side} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display font-bold text-[var(--pr-text)]">
                        {sideLabel}
                      </h3>
                      <button
                        type="button"
                        onClick={() => p.onResetModifiers(side)}
                        className="min-h-8 px-2 text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                      >
                        {t('playerArena.advanced.resetModifiers')}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-1 text-[var(--pr-text-muted)]">
                        {t('playerArena.advanced.actionLabel')}
                      </span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={actionNumber === n}
                          onClick={() => p.onActionNumber(side, n)}
                          className={`font-mono-num min-h-9 min-w-9 rounded-md border text-xs font-semibold transition-colors ${
                            actionNumber === n
                              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          {t('playerArena.advanced.actionOrdinal', { n })}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {MODIFIER_KEYS.map(({ key }) => {
                        const statLabel = getLocalizedStatModifierShortLabel(
                          key,
                          lang,
                        );
                        const val = mods[key] ?? 0;
                        return (
                          <div
                            key={key}
                            className="pr-panel-inset flex min-w-0 flex-col items-center py-1"
                          >
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              {statLabel}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={val <= -6}
                                aria-label={t(
                                  'playerArena.advanced.decreaseModifierAria',
                                  { stat: statLabel, side: sideLabel },
                                )}
                                onClick={() =>
                                  p.onModifier(
                                    side,
                                    key,
                                    Math.max(-6, Math.min(6, val - 1)),
                                  )
                                }
                                className="h-8 w-8 rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                −
                              </button>
                              <span className="font-mono-num w-6 text-center font-bold text-[var(--pr-text)]">
                                {val > 0 ? `+${val}` : val}
                              </span>
                              <button
                                type="button"
                                disabled={val >= 6}
                                aria-label={t(
                                  'playerArena.advanced.increaseModifierAria',
                                  { stat: statLabel, side: sideLabel },
                                )}
                                onClick={() =>
                                  p.onModifier(
                                    side,
                                    key,
                                    Math.max(-6, Math.min(6, val + 1)),
                                  )
                                }
                                className="h-8 w-8 rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </details>
  );
}
