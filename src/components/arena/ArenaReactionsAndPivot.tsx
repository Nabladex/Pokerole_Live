import { memo } from 'react';
import {
  Clock,
  Shield,
} from 'lucide-react';
import {
  canUseMoveAsPriorityReaction,
  canUserRespondToPendingReaction,
} from '../../engine';
import type {
  MoveData,
  PendingReactionPrompt,
  PokemonType,
} from '../../types';
import type { ArenaReactionsAndPivotCtx } from './masterUiTypes';

export const ArenaReactionsAndPivot = memo(function ArenaReactionsAndPivot({
  ctx,
}: {
  ctx: ArenaReactionsAndPivotCtx;
}) {
  const {
    data,
    roomPlayerId,
    isLive,
    activeArena,
    activeBattlefield,
    groupedRoomCombatants,
    groupedLocalCombatants,
    attacker,
    defender,
    attackerSpecies,
    combatDisobedienceInfo,
    effectiveReactionResult,
    selectedMove,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    resolveHitBusy,
    battleSides,
    activePendingReactions,
    defenderDerived,
    emergencyPivotCandidates,
    resolveActivePendingReaction,
    handleQuickResolveParallelReaction,
    handleClearParallelReactions,
    handleSwitchCombatant,
    handleCompleteEmergencyPivot,
    handleReaction,
    handleUseDefenderReactionMove,
    handleRollCombatDisobedience,
    isMasterViewAdmin,
    isMasterPromptDefenderNpcOrWild,
    resolveMasterOwnerLabel,
  } = ctx;

  return (
    <>
      {/* Pannello Master Reazioni Parallele (Blocco 2.4-C) */}
      {(activePendingReactions.length >= 2 ||
        (activePendingReactions.length >= 1 &&
          battleSides.format !== '1v1')) &&
        (() => {
          const resolvedCount = activePendingReactions.filter(
            (r) => r.status !== 'pending',
          ).length;
          const totalCount = activePendingReactions.length;
          const pendingCount = totalCount - resolvedCount;
          const firstPrompt = activePendingReactions[0];

          const formatReactionOutcome = (r: PendingReactionPrompt): string => {
            if (r.status === 'pending') return '⏳ In attesa';
            if (r.reactionChoice === 'clash') {
              return r.reactionNegatedHit
                ? `⚔️ ${r.reactionSummary ?? 'Contrasto riuscito'}`
                : `⚔️ ${r.reactionSummary ?? 'Contrasto fallito'}`;
            }
            if (
              r.reactionChoice === 'shield' ||
              (r.reactionDamageReduction ?? 0) > 0
            ) {
              return `🛡️ Scudo (−${r.reactionDamageReduction ?? 3})`;
            }
            if (r.reactionChoice === 'reaction_move') {
              return `⚡ ${r.reactionSummary ?? 'Mossa Reazione'}`;
            }
            if (r.reactionChoice === 'dodge' || r.reactionNegatedHit) {
              return r.reactionNegatedHit
                ? '💨 Schivato (0 danni)'
                : `💨 ${r.reactionSummary ?? 'Schivata fallita'}`;
            }
            return `💥 ${r.reactionSummary ?? 'Incassa'}`;
          };

          return (
            <section
              aria-label="Reazioni in Parallelo"
              role="status"
              className="space-y-2.5 rounded-2xl border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] px-4 py-3 text-xs text-[var(--pr-accent-sky-text)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <Shield
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-sky)]"
                    aria-hidden="true"
                  />
                  <span>
                    🛡️ Reazioni in Parallelo ({resolvedCount}/{totalCount}{' '}
                    risolte)
                  </span>
                  {firstPrompt && (
                    <span className="font-normal text-[var(--pr-accent-sky-text)]">
                      — {firstPrompt.attackerName} usa {firstPrompt.moveName} (
                      {firstPrompt.isNeverMiss
                        ? 'colpo sicuro'
                        : `${firstPrompt.accuracySuccesses} succ.`}
                      )
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {pendingCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                      ⏳ {pendingCount} in attesa (puoi comunque risolvere)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClearParallelReactions}
                    className="pr-btn-compact rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/20"
                  >
                    Pulisci reazioni
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                {activePendingReactions.map((pr) => {
                  const isPending = pr.status === 'pending';
                  const perm = canUserRespondToPendingReaction({
                    prompt: pr,
                    isLive,
                    isMaster: isMasterViewAdmin,
                    localPlayerId: roomPlayerId,
                    isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild(pr),
                    defenderOwnerName: resolveMasterOwnerLabel(
                      pr.defenderOwnerId,
                      pr.defenderRefId,
                    ),
                  });

                  const actionButtons = (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(pr.isNeverMiss)}
                        onClick={() =>
                          handleQuickResolveParallelReaction(pr, 'evasion')
                        }
                        className="pr-btn-compact rounded-lg bg-[var(--pr-accent-sky)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-40"
                      >
                        Schiva
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickResolveParallelReaction(pr, 'shield')
                        }
                        className="pr-btn-compact rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
                      >
                        Scudo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickResolveParallelReaction(pr, 'take_hit')
                        }
                        className="pr-btn-compact rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Incassa
                      </button>
                    </div>
                  );

                  return (
                    <div
                      key={pr.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                        isPending && perm.isPrimaryResponder
                          ? 'border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12'
                          : 'border-[var(--pr-accent-sky)]/30 bg-[var(--pr-surface-inset)]/90'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {isPending && perm.isPrimaryResponder ? (
                          <span className="font-bold text-[var(--pr-accent-crimson-text)]">
                            🛡️ TOCCA A TE (Master)! Reagisci per{' '}
                            <span className="text-[var(--pr-text)]">
                              {pr.defenderName}
                            </span>
                          </span>
                        ) : isPending && perm.isMasterOverride ? (
                          <span className="font-medium text-[var(--pr-text)]">
                            ⏳ In attesa della reazione di{' '}
                            <strong>{perm.waitingForLabel}</strong> per{' '}
                            <strong>{pr.defenderName}</strong>...
                          </span>
                        ) : (
                          <>
                            <span className="font-bold text-[var(--pr-text)]">
                              {pr.defenderName}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                isPending
                                  ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                  : pr.reactionNegatedHit
                                    ? 'bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                    : 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                              }`}
                            >
                              {formatReactionOutcome(pr)}
                            </span>
                          </>
                        )}
                      </div>

                      {isPending && perm.isPrimaryResponder ? (
                        actionButtons
                      ) : isPending && perm.isMasterOverride ? (
                        <details className="text-[11px]">
                          <summary className="cursor-pointer select-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                            ⚙️ Override Master ▾
                          </summary>
                          <div className="mt-1.5">{actionButtons}</div>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

      {/* Finestra di Reazione Automatica (PendingReactionPrompt 1v1 singolo) */}
      {activePendingReactions.length <= 1 &&
        battleSides.format === '1v1' &&
        activeArena.pendingReaction?.status === 'pending' &&
        (() => {
          const pending = activeArena.pendingReaction;
          const perm = canUserRespondToPendingReaction({
            prompt: pending,
            isLive,
            isMaster: isMasterViewAdmin,
            localPlayerId: roomPlayerId,
            isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild(pending),
            defenderOwnerName: resolveMasterOwnerLabel(
              pending.defenderOwnerId,
              pending.defenderRefId,
            ),
          });
          const attackerEffectiveTypes: PokemonType[] =
            activeBattlefield.attackerTransform?.kind === 'terastallize' &&
            activeBattlefield.attackerTransform.teraType
              ? [activeBattlefield.attackerTransform.teraType]
              : attacker?.transformedState?.copiedTypes?.length
                ? attacker.transformedState.copiedTypes
                : (attackerSpecies?.types ?? []);
          const defenderReactionEntries = defender
            ? defender.knownMoveIds
                .map((id) => data.movesMap[id])
                .filter((m): m is MoveData => Boolean(m))
                .map((m) => {
                  const pr = canUseMoveAsPriorityReaction(
                    { ...defender, maxHp: defenderDerived?.maxHp },
                    m,
                    attackerEffectiveTypes,
                  );
                  return { move: m, pr };
                })
                .filter(
                  ({ move: m, pr }) =>
                    Boolean(
                      m.reaction ||
                        m.lateReaction ||
                        pr.canReact ||
                        pr.targetImmune,
                    ),
                )
            : [];

          const reactionActionControls = (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={
                  Boolean(effectiveReactionResult) ||
                  Boolean(pending.isNeverMiss) ||
                  Boolean(selectedMove?.neverMiss) ||
                  resolveHitBusy
                }
                onClick={() => handleReaction('evasion')}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-40"
              >
                <span>Schiva</span>
              </button>
              <button
                type="button"
                disabled={
                  Boolean(effectiveReactionResult) ||
                  selectedMove?.category === 'Support' ||
                  !defender?.knownMoveIds.some(
                    (id) => data.movesMap[id]?.category !== 'Support',
                  ) ||
                  resolveHitBusy
                }
                onClick={() => handleReaction('clash')}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
              >
                <span>Contrasta</span>
              </button>
              {defenderReactionEntries.map(({ move: rm, pr }) => {
                const hasNativeReaction = Boolean(
                  rm.reaction || rm.lateReaction,
                );
                const priorityTag =
                  !hasNativeReaction && pr.abilityId === 'burla'
                    ? '[Burla]'
                    : !hasNativeReaction && pr.abilityId === 'aliraffica'
                      ? '[Aliraffica]'
                      : null;
                return (
                  <button
                    key={`pending-rm-${rm.id}`}
                    type="button"
                    title={pr.reasonIt}
                    onClick={() => handleUseDefenderReactionMove(rm)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                      pr.targetImmune
                        ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                        : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20'
                    }`}
                  >
                    {rm.nameIt}
                    {priorityTag ? ` ${priorityTag}` : ''}
                    {pr.targetImmune ? ' ⚠️ Buio immune' : ''}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  resolveActivePendingReaction({
                    status: 'resolved',
                    choice: 'take_hit',
                    summary: perm.isMasterOverride
                      ? 'Procede senza reazione'
                      : 'Incassa il colpo',
                  })
                }
                className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                {perm.isMasterOverride
                  ? 'Procedi senza reazione (Incassa)'
                  : 'Incassa'}
              </button>
            </div>
          );

          return (
            <section
              aria-label="Finestra di Reazione Automatica"
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-sm ${
                perm.isPrimaryResponder
                  ? 'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-text)]'
                  : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/10 text-[var(--pr-text)]'
              }`}
            >
              {perm.isPrimaryResponder ? (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    <Shield
                      className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-[var(--pr-accent-crimson-text)]">
                        🛡️ TOCCA A TE (Master)! Reagisci per{' '}
                        {pending.defenderName}
                      </strong>{' '}
                      — <strong>{pending.attackerName}</strong> usa{' '}
                      <strong>{pending.moveName}</strong> (
                      {pending.isNeverMiss
                        ? 'colpo sicuro'
                        : `${pending.accuracySuccesses} succ.`}
                      )
                    </span>
                  </div>
                  {reactionActionControls}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    <Clock
                      className="h-4 w-4 shrink-0 pr-pulse-once text-[var(--pr-accent-sky)]"
                      aria-hidden="true"
                    />
                    <span>
                      ⏳ In attesa della reazione di{' '}
                      <strong>{perm.waitingForLabel}</strong> per{' '}
                      <strong>{pending.defenderName}</strong> su{' '}
                      <strong>{pending.moveName}</strong> (
                      {pending.isNeverMiss
                        ? 'colpo sicuro'
                        : `${pending.accuracySuccesses} succ.`}
                      )...
                    </span>
                  </div>
                  {perm.isMasterOverride && (
                    <details className="text-xs">
                      <summary className="cursor-pointer select-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                        ⚙️ Override Master ▾
                      </summary>
                      <div className="mt-2">{reactionActionControls}</div>
                    </details>
                  )}
                </>
              )}
            </section>
          );
        })()}

      {/* Banner Cambio Pivot Pendente (Retromarcia / Invertivolt / Virata / Staffetta) */}
      {pendingPivotSwitch && (
        <section
          aria-label="Cambio Pivot pendente"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-4 py-3 text-xs text-[var(--pr-accent-sky-text)]"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--pr-accent-sky-text)]">
              <span>
                🔄 Cambio Pivot pendente ({pendingPivotSwitch.moveNameIt}) —{' '}
                {pendingPivotSwitch.fromNickname}
              </span>
              {pendingPivotSwitch.isBatonPass && (
                <span className="inline-flex items-center rounded-md border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                  🔄 Staffetta: trasferisce modificatori / Sostituto / Parassiseme al subentrante
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--pr-accent-sky-text)]">
              Seleziona il sostituto per mantenere Iniziativa e Azione #
              {pendingPivotSwitch.savedActionNumber}
              {pendingPivotSwitch.isBatonPass &&
              pendingPivotSwitch.batonPassPayload?.summaryNotesIt.length
                ? ` — ${pendingPivotSwitch.batonPassPayload.summaryNotesIt.join('; ')}.`
                : pendingPivotSwitch.passesStatBoosts
                  ? ' e trasferire i Modificatori di Statistica!'
                  : '.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Scegli sostituto Pivot"
              value=""
              onChange={(e) => {
                const nextId = e.target.value;
                if (!nextId) return;
                handleSwitchCombatant('attacker', nextId, {
                  isPivot: true,
                  passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
                  savedActionNumber: pendingPivotSwitch.savedActionNumber,
                  savedModifiers: pendingPivotSwitch.savedModifiers,
                  savedInit: pendingPivotSwitch.savedInit,
                  pivotMoveNameIt: pendingPivotSwitch.moveNameIt,
                  isBatonPass: pendingPivotSwitch.isBatonPass,
                  batonPassPayload: pendingPivotSwitch.batonPassPayload,
                  outgoingPokemonId: pendingPivotSwitch.outgoingPokemonId,
                });
              }}
              className="rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)]"
            >
              <option value="">— Scegli sostituto —</option>
              {isLive
                ? (() => {
                    const fromGroup = groupedRoomCombatants.find((g) =>
                      g.items.some(
                        (c) => c.refId === pendingPivotSwitch.fromRefId,
                      ),
                    );
                    const fromIsNpcOrWild = fromGroup
                      ? fromGroup.key === 'wild' ||
                        fromGroup.key.startsWith('npc:')
                      : pendingPivotSwitch.fromRefId.startsWith('wild:');
                    return groupedRoomCombatants
                      .filter((g) =>
                        fromIsNpcOrWild
                          ? g.key === fromGroup?.key
                          : g.key !== 'wild' && !g.key.startsWith('npc:'),
                      )
                      .map((group) => {
                        const candidates = group.items.filter(
                          (c) =>
                            c.refId !== pendingPivotSwitch.fromRefId &&
                            c.pokemon.currentHp > 0,
                        );
                        if (candidates.length === 0) return null;
                        return (
                          <optgroup key={group.key} label={group.label}>
                            {candidates.map((c) => (
                              <option key={c.refId} value={c.refId}>
                                {c.pokemon.nickname} ({c.pokemon.currentHp} PS)
                              </option>
                            ))}
                          </optgroup>
                        );
                      });
                  })()
                : (() => {
                    const fromGroup = groupedLocalCombatants.find((g) =>
                      g.items.some(
                        (p) => p.instanceId === pendingPivotSwitch.fromRefId,
                      ),
                    );
                    const fromIsNpcOrWild = fromGroup
                      ? fromGroup.key === 'wild' ||
                        fromGroup.key.startsWith('npc:')
                      : false;
                    return groupedLocalCombatants
                      .filter((g) =>
                        fromIsNpcOrWild
                          ? g.key === fromGroup?.key
                          : g.key !== 'wild' && !g.key.startsWith('npc:'),
                      )
                      .flatMap((g) => g.items)
                      .filter(
                        (p) =>
                          p.instanceId !== pendingPivotSwitch.fromRefId &&
                          p.currentHp > 0,
                      )
                      .map((p) => (
                        <option key={p.instanceId} value={p.instanceId}>
                          {p.nickname} ({p.currentHp} PS)
                        </option>
                      ));
                  })()}
            </select>
            <button
              type="button"
              onClick={() => setPendingPivotSwitch(null)}
              className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/20"
            >
              Salta
            </button>
          </div>
        </section>
      )}

      {/* Banner Uscita d'Emergenza (Fuggifuggi / Passoindietro) */}
      {pendingEmergencyPivot && (
        <section
          aria-label="Uscita d'Emergenza"
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] px-4 py-3 text-xs text-[var(--pr-accent-gold-text)]"
        >
          <div className="space-y-0.5">
            <div className="font-bold text-[var(--pr-accent-gold-text)]">
              🏃 Uscita d&apos;Emergenza! {pendingEmergencyPivot.fromNickname} è
              sceso ≤ 50% PS e può ritirarsi subito (Cambio Pivot gratuito)
            </div>
            {emergencyPivotCandidates.length === 0 && (
              <p className="text-[11px] text-[var(--pr-accent-gold-text)]">
                Nessun compagno vivo disponibile per il cambio.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {emergencyPivotCandidates.map((cand) => (
              <button
                key={`emerg-pivot-${cand.refId}`}
                type="button"
                onClick={() => handleCompleteEmergencyPivot(cand.refId)}
                className="rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90"
              >
                Manda {cand.pokemon.nickname} ({cand.pokemon.currentHp} PS)
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingEmergencyPivot(null)}
              className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
            >
              Ignora / Resta in campo
            </button>
          </div>
        </section>
      )}

      {/* Disobbedienza non bloccante (visibile in alto quando rilevante) */}
      {combatDisobedienceInfo?.requiresCheck && (
        <section
          aria-label="Avviso Disobbedienza"
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-4 py-2.5 text-xs text-[var(--pr-accent-gold-text)]"
        >
          <div>
            <span className="font-bold">⚠️ Rischio Disobbedienza:</span>{' '}
            {combatDisobedienceInfo.reasonIt} (Difficoltà{' '}
            {combatDisobedienceInfo.difficulty})
          </div>
          <button
            type="button"
            onClick={handleRollCombatDisobedience}
            className="pr-btn-compact rounded-lg bg-[var(--pr-chip-gold-bg)] px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/20"
          >
            🎲 Tira Obbedienza
          </button>
        </section>
      )}
    </>
  );
});
