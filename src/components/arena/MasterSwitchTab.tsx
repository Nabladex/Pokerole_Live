import { memo, useMemo } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import {
  RANK_CONFIGS,
  STATUS_LABELS_IT,
} from '../../engine';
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
          aria-label="Cambio rapido squadre"
          className="pr-card space-y-4 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                <PokeballIcon size={15} className="text-[var(--pr-accent-crimson-text)]" />
                <span>Cambio Rapido &amp; Squadre Schierabili</span>
              </h2>
              <p className="text-[11px] text-[var(--pr-text-muted)]">
                Seleziona con 1 clic qualsiasi Pokémon di PNG, Giocatori o
                Selvatici come Pokémon in azione o come bersaglio.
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
              <span>Scambia In azione ↔ Bersaglio</span>
            </button>
          </div>

          {activeNpcRoster.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                🎭 Squadre Allenatori PNG (Subentro 1-clic)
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
                        {
                          npc.team.filter((p) => {
                            const npRefId = isLive
                              ? makeCombatantRef('wild', p.instanceId)
                              : p.instanceId;
                            return (combatantsById[npRefId] ?? p).currentHp > 0;
                          }).length
                        }
                        /{npc.team.length} vivi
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
                        return (
                          <div
                            key={`switch-npc-mon-${np.instanceId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[var(--pr-text)]">
                                {formatCombatantDisplayName(liveMon, true)}
                              </span>
                              <span className="font-mono-num inline-flex items-center gap-0.5 text-[10px] text-[var(--pr-text-muted)]">
                                <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson-text)]" />
                                {liveMon.currentHp} PS ·{' '}
                                {RANK_CONFIGS[liveMon.rank].nameIt}
                              </span>
                              {liveMon.statuses.slice(0, 2).map((st) => (
                                <span
                                  key={st.id}
                                  title={STATUS_LABELS_IT[st.id]}
                                  className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                                >
                                  <StatusIcon status={st.id} size={10} />
                                  {STATUS_LABELS_IT[st.id]}
                                </span>
                              ))}
                              {liveMon.statuses.length > 2 && (
                                <span
                                  title={liveMon.statuses
                                    .map((s) => STATUS_LABELS_IT[s.id])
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
                                    ? 'Già selezionato come Bersaglio'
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
                                {isInAction ? 'In azione' : '🎯 In azione'}
                              </button>
                              <button
                                type="button"
                                disabled={isTarget || isInAction}
                                title={
                                  isInAction
                                    ? 'Già selezionato In azione'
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
                                  ? 'Bersaglio'
                                  : isKo
                                    ? 'Schiera (KO)'
                                    : '⊕ Bersaglio'}
                              </button>
                              {canQuickAddNpc && canAddAlly && (
                                <button
                                  type="button"
                                  aria-label={`Aggiungi ${formatCombatantDisplayName(liveMon, true)} come Alleato`}
                                  onClick={() =>
                                    handleAddSlotToSide('ally', npRefId)
                                  }
                                  className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)] hover:text-[var(--pr-on-emerald)]"
                                >
                                  + Alleato
                                </button>
                              )}
                              {canQuickAddNpc && canAddFoe && (
                                <button
                                  type="button"
                                  aria-label={`Aggiungi ${formatCombatantDisplayName(liveMon, true)} come Avversario`}
                                  onClick={() =>
                                    handleAddSlotToSide('foe', npRefId)
                                  }
                                  className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)] hover:text-[var(--pr-on-crimson)]"
                                >
                                  + Avversario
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
                  {group.key === 'wild' ? '🌿 Selvatici' : `👤 ${group.label}`}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const mon = 'pokemon' in item ? item.pokemon : item;
                    const refId = 'refId' in item ? item.refId : item.instanceId;
                    const isInAction = attackerRefId === refId;
                    const isTarget = defenderRefId === refId;
                    const canQuickAdd =
                      isMultiFormat && !activeFieldIds.has(refId);
                    return (
                      <div
                        key={`switch-item-${refId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--pr-text)]">
                            {formatCombatantDisplayName(mon)}
                          </span>
                          <span className="font-mono-num inline-flex items-center gap-0.5 text-[10px] text-[var(--pr-text-muted)]">
                            <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson-text)]" />
                            {mon.currentHp} PS
                          </span>
                          {mon.statuses.slice(0, 2).map((st) => (
                            <span
                              key={st.id}
                              title={STATUS_LABELS_IT[st.id]}
                              className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                            >
                              <StatusIcon status={st.id} size={10} />
                              {STATUS_LABELS_IT[st.id]}
                            </span>
                          ))}
                          {mon.statuses.length > 2 && (
                            <span
                              title={mon.statuses
                                .map((s) => STATUS_LABELS_IT[s.id])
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
                                ? 'Già selezionato come Bersaglio'
                                : undefined
                            }
                            onClick={() =>
                              handleSwitchCombatant('attacker', refId)
                            }
                            className="pr-btn-compact rounded bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/90 hover:text-[var(--pr-on-gold)] disabled:opacity-45"
                          >
                            {isInAction ? 'In azione' : '🎯 In azione'}
                          </button>
                          <button
                            type="button"
                            disabled={isTarget || isInAction}
                            title={
                              isInAction
                                ? 'Già selezionato In azione'
                                : undefined
                            }
                            onClick={() =>
                              handleSwitchCombatant('defender', refId)
                            }
                            className="pr-btn-compact rounded bg-[var(--pr-chip-sky-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/90 hover:text-[var(--pr-on-sky)] disabled:opacity-45"
                          >
                            {isTarget ? 'Bersaglio' : '⊕ Bersaglio'}
                          </button>
                          {canQuickAdd && canAddAlly && (
                            <button
                              type="button"
                              aria-label={`Aggiungi ${formatCombatantDisplayName(mon)} come Alleato`}
                              onClick={() => handleAddSlotToSide('ally', refId)}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)] hover:text-[var(--pr-on-emerald)]"
                            >
                              + Alleato
                            </button>
                          )}
                          {canQuickAdd && canAddFoe && (
                            <button
                              type="button"
                              aria-label={`Aggiungi ${formatCombatantDisplayName(mon)} come Avversario`}
                              onClick={() => handleAddSlotToSide('foe', refId)}
                              className="pr-btn-compact rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)] hover:text-[var(--pr-on-crimson)]"
                            >
                              + Avversario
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
