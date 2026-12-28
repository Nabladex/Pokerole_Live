import { memo, useMemo } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import {
  getLocalizedRankLabel,
  getLocalizedStatusLabel,
  useI18n,
} from '../../i18n';
import { makeCombatantRef } from '../../services/roomHelpers';
import {
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
} from '../icons';
import { formatCombatantDisplayName } from './helpers';
import type { MasterSwitchTabCtx } from './masterUiTypes';

export const MasterSwitchTab = memo(function MasterSwitchTab({
  ctx,
}: {
  ctx: MasterSwitchTabCtx;
}) {
  const { lang, t } = useI18n();
  const {
    swapArenaCombatants,
    swapRoomCombatants,
    isLive,
    activeNpcRoster,
    groupedRoomCombatants,
    groupedLocalCombatants,
    attackerRefId,
    defenderRefId,
    setHitResolved,
    setWillSpentForRoll,
    setOverrideOutOfRange,
    combatantsById,
    battleSides,
    handleDeployNpcReplacement,
    handleAddSlotToSide,
    handleSwitchCombatant,
  } = ctx;

  const isMultiFormat = battleSides.format !== '1v1';
  const canAddAlly = battleSides.allySideIds.length < 4;
  const canAddFoe = battleSides.foeSideIds.length < 5;
  const activeFieldIds = useMemo(
    () =>
      new Set<string>([
        ...battleSides.allySideIds,
        ...battleSides.foeSideIds,
      ]),
    [battleSides.allySideIds, battleSides.foeSideIds],
  );

  return (
    <>
      {/* TAB 2 — Cambio Rapido Squadre PNG, Giocatori & Selvatici */}
        <section
          aria-label={t('masterArena.switch.sectionAria')}
          className="pr-card space-y-4 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                <PokeballIcon size={15} className="text-[var(--pr-accent-crimson-text)]" />
                <span>{t('masterArena.switch.title')}</span>
              </h2>
              <p className="text-[11px] text-[var(--pr-text-muted)]">
                {t('masterArena.switch.subtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setHitResolved(false);
                setWillSpentForRoll(false);
                setOverrideOutOfRange(false);
                if (isLive) void swapRoomCombatants();
                else swapArenaCombatants();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('masterArena.switch.swapButton')}</span>
            </button>
          </div>

          {activeNpcRoster.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                {t('masterArena.switch.npcTeamsHeading')}
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {activeNpcRoster.map((npc) => (
                  <div
                    key={`switch-npc-${npc.id}`}
                    className="space-y-2 rounded-xl border border-[var(--pr-accent-violet)]/35 bg-[var(--pr-surface-inset)] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-[var(--pr-accent-violet)]">
                        {npc.name}
                      </span>
                      <span className="font-mono-num text-[10px] text-[var(--pr-text-muted)]">
                        {t('masterArena.switch.aliveCount', {
                          alive: npc.team.filter((p) => {
                            const npRefId = isLive
                              ? makeCombatantRef('wild', p.instanceId)
                              : p.instanceId;
                            return (combatantsById[npRefId] ?? p).currentHp > 0;
                          }).length,
                          total: npc.team.length,
                        })}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {npc.team.map((np) => {
                        const npRefId = isLive
                          ? makeCombatantRef('wild', np.instanceId)
                          : np.instanceId;
                        const liveMon = combatantsById[npRefId] ?? np;
                        const isKo = liveMon.currentHp <= 0;
                        const isInAction = attackerRefId === npRefId;
                        const isTarget = defenderRefId === npRefId;
                        const canQuickAddNpc =
                          isMultiFormat &&
                          !activeFieldIds.has(npRefId) &&
                          Boolean(combatantsById[npRefId]);
                        const displayName = formatCombatantDisplayName(
                          liveMon,
                          true,
                        );
                        return (
                          <div
                            key={`switch-npc-mon-${np.instanceId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[var(--pr-text)]">
                                {displayName}
                              </span>
                              <span className="font-mono-num inline-flex items-center gap-0.5 text-[10px] text-[var(--pr-text-muted)]">
                                <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson-text)]" />
                                {t('masterArena.switch.hpShort', {
                                  hp: liveMon.currentHp,
                                })}{' '}
                                · {getLocalizedRankLabel(liveMon.rank, lang)}
                              </span>
                              {liveMon.statuses.slice(0, 2).map((st) => (
                                <span
                                  key={st.id}
                                  title={getLocalizedStatusLabel(st.id, lang)}
                                  className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                                >
                                  <StatusIcon status={st.id} size={10} />
                                  {getLocalizedStatusLabel(st.id, lang)}
                                </span>
                              ))}
                              {liveMon.statuses.length > 2 && (
                                <span
                                  title={liveMon.statuses
                                    .map((s) =>
                                      getLocalizedStatusLabel(s.id, lang),
                                    )
                                    .join(', ')}
                                  className="inline-flex items-center rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                                >
                                  +{liveMon.statuses.length - 2}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                disabled={isInAction || isTarget}
                                title={
                                  isTarget
                                    ? t('masterArena.switch.alreadyTargetTitle')
                                    : undefined
                                }
                                onClick={() => {
                                  void handleDeployNpcReplacement(
                                    npc,
                                    liveMon,
                                    'attacker',
                                  );
                                }}
                                className="pr-btn-compact rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/90 hover:text-[var(--pr-on-gold)] disabled:opacity-45"
                              >
                                {isInAction
                                  ? t('masterArena.switch.actingActive')
                                  : t('masterArena.switch.setActing')}
                              </button>
                              <button
                                type="button"
                                disabled={isTarget || isInAction}
                                title={
                                  isInAction
                                    ? t('masterArena.switch.alreadyActingTitle')
                                    : undefined
                                }
                                onClick={() => {
                                  void handleDeployNpcReplacement(
                                    npc,
                                    liveMon,
                                    'defender',
                                  );
                                }}
                                className="pr-btn-compact rounded bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/90 hover:text-[var(--pr-on-sky)] disabled:opacity-45"
                              >
                                {isTarget
                                  ? t('masterArena.switch.targetActive')
                                  : isKo
                                    ? t('masterArena.switch.deployKo')
                                    : t('masterArena.switch.setTarget')}
                              </button>
                              {canQuickAddNpc && canAddAlly && (
                                <button
                                  type="button"
                                  aria-label={t('masterArena.switch.addAllyAria', {
                                    name: displayName,
                                  })}
                                  onClick={() =>
                                    handleAddSlotToSide('ally', npRefId)
                                  }
                                  className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)] hover:text-[var(--pr-on-emerald)]"
                                >
                                  {t('masterArena.switch.addAllyButton')}
                                </button>
                              )}
                              {canQuickAddNpc && canAddFoe && (
                                <button
                                  type="button"
                                  aria-label={t('masterArena.switch.addFoeAria', {
                                    name: displayName,
                                  })}
                                  onClick={() =>
                                    handleAddSlotToSide('foe', npRefId)
                                  }
                                  className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)] hover:text-[var(--pr-on-crimson)]"
                                >
                                  {t('masterArena.switch.addFoeButton')}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(isLive
              ? groupedRoomCombatants.filter((g) => !g.key.startsWith('npc:'))
              : groupedLocalCombatants.filter((g) => !g.key.startsWith('npc:'))
            ).map((group) => (
              <div
                key={`switch-grp-${group.key}`}
                className="pr-panel-inset space-y-1.5 p-3"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {group.key === 'wild'
                    ? t('masterArena.switch.wildGroupHeading')
                    : `👤 ${group.label}`}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const mon = 'pokemon' in item ? item.pokemon : item;
                    const refId = 'refId' in item ? item.refId : item.instanceId;
                    const isInAction = attackerRefId === refId;
                    const isTarget = defenderRefId === refId;
                    const canQuickAdd =
                      isMultiFormat && !activeFieldIds.has(refId);
                    const displayName = formatCombatantDisplayName(mon);
                    return (
                      <div
                        key={`switch-item-${refId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--pr-text)]">
                            {displayName}
                          </span>
                          <span className="font-mono-num inline-flex items-center gap-0.5 text-[10px] text-[var(--pr-text-muted)]">
                            <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson-text)]" />
                            {t('masterArena.switch.hpShort', {
                              hp: mon.currentHp,
                            })}
                          </span>
                          {mon.statuses.slice(0, 2).map((st) => (
                            <span
                              key={st.id}
                              title={getLocalizedStatusLabel(st.id, lang)}
                              className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                            >
                              <StatusIcon status={st.id} size={10} />
                              {getLocalizedStatusLabel(st.id, lang)}
                            </span>
                          ))}
                          {mon.statuses.length > 2 && (
                            <span
                              title={mon.statuses
                                .map((s) => getLocalizedStatusLabel(s.id, lang))
                                .join(', ')}
                              className="inline-flex items-center rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                            >
                              +{mon.statuses.length - 2}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={isInAction || isTarget}
                            title={
                              isTarget
                                ? t('masterArena.switch.alreadyTargetTitle')
                                : undefined
                            }
                            onClick={() =>
                              handleSwitchCombatant('attacker', refId)
                            }
                            className="pr-btn-compact rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/90 hover:text-[var(--pr-on-gold)] disabled:opacity-45"
                          >
                            {isInAction
                              ? t('masterArena.switch.actingActive')
                              : t('masterArena.switch.setActing')}
                          </button>
                          <button
                            type="button"
                            disabled={isTarget || isInAction}
                            title={
                              isInAction
                                ? t('masterArena.switch.alreadyActingTitle')
                                : undefined
                            }
                            onClick={() =>
                              handleSwitchCombatant('defender', refId)
                            }
                            className="pr-btn-compact rounded bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/90 hover:text-[var(--pr-on-sky)] disabled:opacity-45"
                          >
                            {isTarget
                              ? t('masterArena.switch.targetActive')
                              : t('masterArena.switch.setTarget')}
                          </button>
                          {canQuickAdd && canAddAlly && (
                            <button
                              type="button"
                              aria-label={t('masterArena.switch.addAllyAria', {
                                name: displayName,
                              })}
                              onClick={() => handleAddSlotToSide('ally', refId)}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)] hover:text-[var(--pr-on-emerald)]"
                            >
                              {t('masterArena.switch.addAllyButton')}
                            </button>
                          )}
                          {canQuickAdd && canAddFoe && (
                            <button
                              type="button"
                              aria-label={t('masterArena.switch.addFoeAria', {
                                name: displayName,
                              })}
                              onClick={() => handleAddSlotToSide('foe', refId)}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)] hover:text-[var(--pr-on-crimson)]"
                            >
                              {t('masterArena.switch.addFoeButton')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
    </>
  );
});
