import { memo } from 'react';
import {
  ArrowLeftRight,
  Users,
  X,
} from 'lucide-react';
import {
  COVER_CONFIGS,
  ENV_CHALLENGE_CONFIGS,
  RANK_CONFIGS,
  STATUS_LABELS_IT,
  calculateDerivedStats,
} from '../../engine';
import {
  getTypeRedirectAbility,
  hasTelepathyAbility,
} from '../../engine/abilities';
import { makeCombatantRef } from '../../services/roomHelpers';
import type {
  BattleFormat,
  BattleSide,
} from '../../types';
import {
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
} from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { formatCombatantDisplayName } from './helpers';
import type { MasterSwitchTabCtx } from './masterUiTypes';

export const MasterSwitchTab = memo(function MasterSwitchTab({
  ctx,
}: {
  ctx: MasterSwitchTabCtx;
}) {
  const {
    data,
    swapArenaCombatants,
    swapRoomCombatants,
    isLive,
    activeDefenseMode,
    activeBattlefield,
    patchBattlefield,
    activeNpcRoster,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    groupedLocalCombatants,
    attacker,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    effectiveAccuracyResult,
    selectedMove,
    setHitResolved,
    setWillSpentForRoll,
    setOverrideOutOfRange,
    addAllyRefId,
    setAddAllyRefId,
    addFoeRefId,
    setAddFoeRefId,
    resolveHitBusy,
    combatantsById,
    battleSides,
    activeRedirections,
    resolvedMoveTargets,
    allyBenchCandidates,
    foeBenchCandidates,
    handleDeployNpcReplacement,
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
    handleSwitchCombatant,
    handleResolveHitOneTap,
  } = ctx;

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
                            <div className="flex items-center gap-1">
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
                        <div className="flex items-center gap-1">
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
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

      {/* Blocco 2 (alpha-1.0.S): Bersagli Extra (2v2 / Orda) */}
      {attacker && attackerSpecies && attackerRefId && (
        <details
          open
          id="arena-maneuvers-section"
          className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[var(--pr-text)]">
            <span className="inline-flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
              Bersagli Extra (2v2 / Orda)
            </span>
            <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
              {(activeBattlefield.extraDefenderIds?.length ?? 0) > 0
                ? `+${activeBattlefield.extraDefenderIds?.length} bersagli · `
                : ''}
              {activeBattlefield.defenderCover && activeBattlefield.defenderCover !== 'none'
                ? `${COVER_CONFIGS[activeBattlefield.defenderCover].labelIt} · `
                : ''}
              {activeBattlefield.envChallenge && activeBattlefield.envChallenge !== 'none'
                ? ENV_CHALLENGE_CONFIGS[activeBattlefield.envChallenge].labelIt
                : 'Standard'}
            </span>
          </summary>

          <div className="mt-3 space-y-3 border-t border-[var(--pr-border)] pt-3">
            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  <span>Schieramento 2v2 / Orda</span>
                  <span className="font-mono-num text-[var(--pr-accent-sky)]">
                    Max {RANK_CONFIGS[attacker.rank].maxTargets} bersagli
                  </span>
                </div>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Seleziona bersagli extra sul campo per mosse ad area / Orda:
                </p>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {(isLive
                    ? roomCombatants.map((c) => ({
                        refId: c.refId,
                        pokemon: c.pokemon,
                      }))
                    : allLocalCombatants.map((p) => ({
                        refId: p.instanceId,
                        pokemon: p,
                      }))
                  )
                    .filter(
                      (c) =>
                        c.refId !== attackerRefId && c.refId !== defenderRefId,
                    )
                    .map((c) => {
                      const extras = activeBattlefield.extraDefenderIds ?? [];
                      const active = extras.includes(c.refId);
                      return (
                        <button
                          key={c.refId}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? extras.filter((id) => id !== c.refId)
                              : [...extras, c.refId].slice(
                                  0,
                                  Math.max(1, RANK_CONFIGS[attacker.rank].maxTargets - 1),
                                );
                            patchBattlefield({ extraDefenderIds: next });
                          }}
                          className={`pr-btn-compact rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {c.pokemon.nickname} ({c.pokemon.currentHp} PS)
                        </button>
                      );
                    })}
                </div>
                {(activeBattlefield.extraDefenderIds?.length ?? 0) > 0 &&
                  selectedMove &&
                  selectedMove.category !== 'Support' && (
                    <button
                      type="button"
                      disabled={!effectiveAccuracyResult?.hit || resolveHitBusy}
                      title={
                        effectiveAccuracyResult?.hit
                          ? 'Usa la pipeline unificata (precisione, reazioni, Telepatia, Fuori Tiro, Sostituto) su tutti i bersagli attivi.'
                          : 'Tira prima Precisione (o Precisione + Danno) per risolvere il colpo multi-bersaglio.'
                      }
                      onClick={() => {
                        void handleResolveHitOneTap();
                      }}
                      className="w-full rounded-lg bg-[var(--pr-accent-crimson)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-on-crimson)] hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Applica {selectedMove.nameIt} a Tutti i Bersagli (
                      {Math.min(
                        RANK_CONFIGS[attacker.rank]?.maxTargets ?? 1,
                        (defenderRefId ? 1 : 0) +
                          (activeBattlefield.extraDefenderIds?.length ?? 0),
                      )}
                      )
                    </button>
                  )}
              </div>
            </div>
          </div>
        </details>
      )}

      {/* Barra Schieramenti 1v1 / 2v2 / Orda & Campo Multi-Slot (Blocco 2.4-C) */}
      <section
        aria-label="Schieramento Lotta"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-4 py-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              <Users className="h-3.5 w-3.5 text-[var(--pr-accent-sky)]" aria-hidden="true" />
              Formato
            </span>
            <div className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-0.5">
              {(
                [
                  { id: '1v1', label: '1v1' },
                  { id: '2v2', label: '2v2' },
                  { id: 'horde', label: 'Orda (2–5)' },
                ] as Array<{ id: BattleFormat; label: string }>
              ).map((fmt) => {
                const active = battleSides.format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => handleChangeBattleFormat(fmt.id)}
                    className={`pr-btn-compact rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-[var(--pr-text-muted)]">
              {battleSides.allySideIds.length} Alleati vs{' '}
              {battleSides.foeSideIds.length} Avversari
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {battleSides.allySideIds.length < 4 && (
              <div className="inline-flex items-center gap-1">
                <select
                  aria-label="Aggiungi Alleato allo schieramento"
                  value={addAllyRefId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddSlotToSide('ally', val);
                    else setAddAllyRefId('');
                  }}
                  disabled={allyBenchCandidates.length === 0}
                  className="min-h-6 rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] disabled:opacity-45"
                >
                  <option value="">
                    + Alleato ({battleSides.allySideIds.length}/4)
                  </option>
                  {allyBenchCandidates.map((cand) => (
                    <option key={cand.refId} value={cand.refId}>
                      {cand.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {battleSides.foeSideIds.length < 5 && (
              <div className="inline-flex items-center gap-1">
                <select
                  aria-label="Aggiungi Avversario o Orda allo schieramento"
                  value={addFoeRefId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddSlotToSide('foe', val);
                    else setAddFoeRefId('');
                  }}
                  disabled={foeBenchCandidates.length === 0}
                  className="min-h-6 rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)] disabled:opacity-45"
                >
                  <option value="">
                    + Avversario / Orda ({battleSides.foeSideIds.length}/5)
                  </option>
                  {foeBenchCandidates.map((cand) => (
                    <option key={cand.refId} value={cand.refId}>
                      {cand.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {(battleSides.format !== '1v1' ||
          battleSides.allySideIds.length > 1 ||
          battleSides.foeSideIds.length > 1) && (
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-2">
            {(
              [
                {
                  side: 'ally' as BattleSide,
                  title: 'Lato Alleati',
                  ids: battleSides.allySideIds,
                  borderClass: 'border-[var(--pr-accent-sky)]/30',
                  headerClass: 'text-[var(--pr-accent-sky)]',
                },
                {
                  side: 'foe' as BattleSide,
                  title: 'Lato Avversari / Orda',
                  ids: battleSides.foeSideIds,
                  borderClass: 'border-[var(--pr-accent-crimson)]/30',
                  headerClass: 'text-[var(--pr-accent-crimson-text)]',
                },
              ] as const
            ).map((column) => (
              <div
                key={column.side}
                className={`space-y-2 rounded-xl border ${column.borderClass} bg-[var(--pr-surface-inset)]/80 p-2.5`}
              >
                <div
                  className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider ${column.headerClass}`}
                >
                  <span>{column.title}</span>
                  <span>{column.ids.length} in campo</span>
                </div>
                {column.ids.length === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    Nessun combattente schierato su questo lato.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {column.ids.map((slotRefId) => {
                      const mon = combatantsById[slotRefId];
                      if (!mon) return null;
                      const sp = data.speciesMap[mon.speciesId];
                      const derived = sp
                        ? calculateDerivedStats(mon, sp, activeDefenseMode)
                        : null;
                      const maxHp = Math.max(1, derived?.maxHp ?? mon.currentHp);
                      const hpPct = Math.max(
                        0,
                        Math.min(100, Math.round((mon.currentHp / maxHp) * 100)),
                      );
                      const isCurrentAttacker = slotRefId === attackerRefId;
                      const isCurrentTarget =
                        resolvedMoveTargets?.targetRefIds.includes(slotRefId) ??
                        false;
                      const slotRedirs = activeRedirections.filter(
                        (r) => r.refId === slotRefId,
                      );
                      const redirectAbility = getTypeRedirectAbility(mon);
                      const telepathy = hasTelepathyAbility(mon);
                      const isKo = mon.currentHp <= 0;

                      return (
                        <div
                          key={`slot-${column.side}-${slotRefId}`}
                          className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-all ${
                            isCurrentAttacker
                              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/10 ring-2 ring-[var(--pr-accent-gold)]/40'
                              : isCurrentTarget
                                ? 'border-[var(--pr-accent-teal)] bg-[var(--pr-accent-teal)]/10 ring-2 ring-[var(--pr-accent-teal)]/35'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="flex min-w-0 items-center gap-2">
                              {sp && (
                                <PokemonSprite
                                  species={
                                    mon.transformedState
                                      ? (data.speciesMap[
                                          mon.transformedState.copiedSpeciesId
                                        ] ?? sp)
                                      : sp
                                  }
                                  size="sm"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="font-display truncate font-bold text-[var(--pr-text)]">
                                  {mon.nickname}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--pr-text-muted)]">
                                  <span className="font-mono-num inline-flex items-center gap-0.5">
                                    <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson-text)]" />
                                    {mon.currentHp}/{maxHp} PS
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
                              </div>
                            </div>
                            <button
                              type="button"
                              title="Rimuovi dallo schieramento"
                              aria-label={`Rimuovi ${mon.nickname} dallo schieramento`}
                              onClick={() =>
                                handleRemoveSlotFromSide(column.side, slotRefId)
                              }
                              className="pr-btn-compact rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          {/* Barra PS */}
                          <div className="pr-hp-track">
                            <div
                              className="pr-hp-fill"
                              style={{
                                width: `${hpPct}%`,
                                backgroundColor:
                                  hpPct <= 25
                                    ? 'var(--pr-hp-low)'
                                    : hpPct <= 50
                                      ? 'var(--pr-hp-mid)'
                                      : 'var(--pr-hp-high)',
                              }}
                            />
                          </div>

                          {/* Badge stati/abilità 2v2 */}
                          <div className="flex flex-wrap gap-1">
                            {isKo && (
                              <span className="rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                                💀 KO
                              </span>
                            )}
                            {slotRedirs.map((r) => (
                              <span
                                key={`${r.refId}-${r.kind}`}
                                className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]"
                              >
                                {r.kind === 'follow_me'
                                  ? '📣 Sonoqui'
                                  : r.kind === 'rage_powder'
                                    ? '🍄 Polverabbia'
                                    : '🛡️ Fai da Scudo'}
                              </span>
                            ))}
                            {telepathy && (
                              <span className="rounded bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet-text)]">
                                🧠 Telepatia
                              </span>
                            )}
                            {redirectAbility === 'lightning-rod' && (
                              <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                                ⚡ Parafulmine
                              </span>
                            )}
                            {redirectAbility === 'storm-drain' && (
                              <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)]">
                                💧 Acquascolo
                              </span>
                            )}
                          </div>

                          {/* Azioni 1-tocco */}
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectSlotAsAttacker(slotRefId)
                              }
                              className={`pr-target-min flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentAttacker
                                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              ⚔️ Attaccante
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleManualTarget(slotRefId)
                              }
                              className={`pr-target-min flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentTarget
                                  ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              🎯 Bersaglio
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
});
