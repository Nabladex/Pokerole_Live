import {
  POKEBALL_CONFIGS,
  RANK_CONFIGS,
  SCENE_ENVIRONMENT_LABELS_IT,
  STATUS_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  getInventoryCount,
} from '../../engine';
import { formatItemStockLabel } from '../../engine/items';
import {
  getItalianFallbackLangProps,
  getLanguage,
  useItalianFallbackLangProps,
} from '../../i18n';
import {
  D6SuccessIcon,
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
} from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import type {
  Side,
  PlayerCombatantGroup,
  PlayerArenaViewProps,
} from './types';
import {
  BALL_IDS,
  resolveEffectiveMaxHpForPokemon,
  resolveItemStatusIconId,
  hpFillVar,
  hpTextClass,
  formatDisplayName,
} from './helpers';
import type { PlayerArenaCtx } from './usePlayerArenaController';

export function BagMenuPanel({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const {
    panel,
    setBagTargetRefId,
    setBagFeedbackState,
    effectiveBagTargetRefId,
    bagFeedbackScopeKey,
    bagFeedback,
    usableBagItems,
  } = ctx;

  return (
    <>
        {panel === 'bag' && (
          <div
            {...italianFallbackLangProps}
            className="pr-card space-y-3 p-3"
          >
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Scegli bersaglio nella tua squadra
              </p>
              {p.ownTeam.length === 0 ? (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Nessun Pokémon nella tua squadra.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {p.ownTeam.map((it) => {
                    const selected = it.refId === effectiveBagTargetRefId;
                    const isKo = it.pokemon.currentHp <= 0;
                    return (
                      <button
                        key={it.refId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setBagTargetRefId(it.refId)}
                        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        <HpHeartIcon
                          size={12}
                          className={`shrink-0 ${
                            isKo
                              ? 'text-[var(--pr-hp-low)]'
                              : 'text-[var(--pr-hp-high)]'
                          }`}
                        />
                        <span>{it.pokemon.nickname}</span>
                        <span
                          className={`font-mono-num text-[11px] ${
                            isKo
                              ? 'text-[var(--pr-accent-crimson-text)]'
                              : selected
                                ? 'text-[var(--pr-accent-gold-text)]'
                                : ''
                          }`}
                        >
                          ({isKo ? 'KO' : `${it.pokemon.currentHp} PS`})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {bagFeedback && (
              <p
                role="status"
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                  bagFeedback.kind === 'error'
                    ? 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson-text)]'
                    : 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                }`}
              >
                {bagFeedback.message}
              </p>
            )}

            {usableBagItems.length === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Nessun oggetto utilizzabile in lotta disponibile nello Zaino
                (Pozioni, Cure Stato, Revitalizzanti, Bacche).
              </p>
            ) : (
              <ul className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {usableBagItems.map((item) => {
                  const stockLabel = formatItemStockLabel(p.trainer, item.id);
                  const statusMatch = resolveItemStatusIconId(item);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={!effectiveBagTargetRefId}
                        onClick={() => {
                          if (!effectiveBagTargetRefId) return;
                          const result = p.onUseBagItem(
                            item,
                            effectiveBagTargetRefId,
                          );
                          if (result) {
                            setBagFeedbackState({
                              scopeKey: bagFeedbackScopeKey,
                              kind: result.kind,
                              message: result.message,
                            });
                          }
                        }}
                        className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2 text-left transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {statusMatch ? (
                            <StatusIcon
                              status={statusMatch}
                              size={16}
                              className="shrink-0 text-[var(--pr-accent-gold)]"
                            />
                          ) : (
                            <HpHeartIcon
                              size={16}
                              className="shrink-0 text-[var(--pr-accent-emerald)]"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                              {item.nameIt}
                            </p>
                            <p className="truncate text-[11px] text-[var(--pr-text-muted)]">
                              {item.effectIt}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-num shrink-0 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-xs font-extrabold text-[var(--pr-accent-gold-text)]">
                          {stockLabel}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
    </>
  );
}

export function CaptureMenuPanel({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const {
    panel,
  } = ctx;

  return (
    <>
        {panel === 'capture' &&
          (() => {
            const freeBalls = Boolean(p.masterBattleOptions.freePokeballs);
            const selectedOwned = getInventoryCount(p.trainer, p.ballId);
            const canThrowSelected = freeBalls || selectedOwned > 0;
            const wildCaptureTargets: Array<{
              refId: string;
              pokemon: NonNullable<PlayerArenaViewProps['defender']>;
              maxHp: number;
            }> = [];
            const seenWildRefs = new Set<string>();
            for (const slot of p.combatantSlots ?? []) {
              if (slot.side !== 'foe' || !slot.pokemon.isWild) continue;
              if (seenWildRefs.has(slot.refId)) continue;
              seenWildRefs.add(slot.refId);
              wildCaptureTargets.push({
                refId: slot.refId,
                pokemon: slot.pokemon,
                maxHp: Math.max(1, slot.maxHp, slot.pokemon.currentHp),
              });
            }
            if (p.defender?.isWild) {
              const fallbackRef =
                p.defenderRefId ?? `wild:${p.defender.instanceId}`;
              const alreadyIncluded =
                seenWildRefs.has(fallbackRef) ||
                wildCaptureTargets.some(
                  (entry) => entry.pokemon.instanceId === p.defender?.instanceId,
                );
              if (!alreadyIncluded) {
                const resolvedMaxHp = resolveEffectiveMaxHpForPokemon(
                  p.defender,
                  p.defenderSpecies,
                  p.defenderDerived?.maxHp,
                  p.battlefield.defenderTransform,
                );
                wildCaptureTargets.push({
                  refId: fallbackRef,
                  pokemon: p.defender,
                  maxHp: Math.max(1, p.defender.currentHp, resolvedMaxHp ?? 0),
                });
              }
            }
            const resolvedWildEntry =
              (p.captureTargetRefId
                ? wildCaptureTargets.find(
                    (entry) => entry.refId === p.captureTargetRefId,
                  )
                : undefined) ??
              (p.defenderRefId
                ? wildCaptureTargets.find(
                    (entry) => entry.refId === p.defenderRefId,
                  )
                : undefined) ??
              wildCaptureTargets.find(
                (entry) =>
                  entry.pokemon.currentHp > 0 &&
                  entry.pokemon.specialWildTag !== 'uncatchable',
              ) ??
              wildCaptureTargets.find((entry) => entry.pokemon.currentHp > 0) ??
              wildCaptureTargets[0] ??
              null;
            const resolvedCaptureTarget =
              resolvedWildEntry?.pokemon ?? p.defender;

            return (
              <div
                {...italianFallbackLangProps}
                className="pr-card space-y-3 p-3"
              >
                {p.sceneClock && (
                  <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-[var(--pr-text-muted)]">
                    <span>
                      Scena:{' '}
                      <strong className="text-[var(--pr-text)]">
                        <span className="font-mono-num">
                          G{p.sceneClock.day}
                        </span>{' '}
                        • {TIME_OF_DAY_LABELS_IT[p.sceneClock.timeOfDay]} •{' '}
                        {SCENE_ENVIRONMENT_LABELS_IT[p.sceneClock.environment]}
                      </strong>
                    </span>
                    {p.hasCaptureEnvOverride && p.onResetCaptureFlags && (
                      <button
                        type="button"
                        onClick={p.onResetCaptureFlags}
                        className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/22"
                      >
                        Ripristina da Scena
                      </button>
                    )}
                  </div>
                )}
                {!p.isNpcBattle && wildCaptureTargets.length >= 2 && (
                  <fieldset
                    aria-label="Bersaglio cattura"
                    className="m-0 space-y-1.5 border-0 p-0"
                  >
                    <legend className="text-xs font-bold text-[var(--pr-text)]">
                      Bersaglio cattura
                    </legend>
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {wildCaptureTargets.map((entry) => {
                        const isSelected =
                          entry.refId === resolvedWildEntry?.refId;
                        const isKo = entry.pokemon.currentHp <= 0;
                        const isUncatchable =
                          entry.pokemon.specialWildTag === 'uncatchable';
                        const hideHp = ctx.isEnemyDetailsHiddenForRef(
                          entry.refId,
                          entry.pokemon,
                        );
                        const displayName = formatDisplayName(
                          entry.pokemon.nickname,
                        );
                        const hpLabel = isKo
                          ? 'KO'
                          : hideHp
                            ? '???'
                            : `${entry.pokemon.currentHp}/${entry.maxHp} PS`;
                        const statuses = entry.pokemon.statuses ?? [];
                        return (
                          <button
                            key={entry.refId}
                            type="button"
                            aria-pressed={isSelected}
                            disabled={isUncatchable}
                            title={
                              isUncatchable
                                ? 'Non catturabile (flag del Master)'
                                : undefined
                            }
                            onClick={() => {
                              if (!isUncatchable) {
                                p.onSelectCaptureTarget?.(entry.refId);
                              }
                            }}
                            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-3 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                              isSelected && !isUncatchable
                                ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)]/14 font-bold text-[var(--pr-text)]'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                            }`}
                          >
                            {isUncatchable ? (
                              <span aria-hidden="true">🚫</span>
                            ) : isSelected ? (
                              <PokeballIcon
                                size={14}
                                className="shrink-0 text-[var(--pr-accent-sky-text)]"
                              />
                            ) : null}
                            <span>{displayName}</span>
                            <span
                              className={`font-mono-num text-[11px] ${
                                isKo
                                  ? 'text-[var(--pr-accent-crimson-text)]'
                                  : ''
                              }`}
                            >
                              ({hpLabel})
                            </span>
                            {!isKo && statuses.length > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                {statuses.slice(0, 2).map((st) => (
                                  <StatusIcon
                                    key={st.id}
                                    status={st.id}
                                    size={12}
                                    className="shrink-0 text-[var(--pr-accent-gold-text)]"
                                    title={STATUS_LABELS_IT[st.id] ?? st.id}
                                  />
                                ))}
                                {statuses.length > 2 && (
                                  <span className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1 text-[9px] font-bold text-[var(--pr-accent-gold-text)]">
                                    +{statuses.length - 2}
                                  </span>
                                )}
                              </span>
                            )}
                            {isUncatchable && (
                              <span className="rounded bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                                Non catturabile
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
                {!p.isNpcBattle &&
                  wildCaptureTargets.length === 1 &&
                  resolvedWildEntry &&
                  (() => {
                    const entry = resolvedWildEntry;
                    const isKo = entry.pokemon.currentHp <= 0;
                    const isUncatchable =
                      entry.pokemon.specialWildTag === 'uncatchable';
                    const hideHp = ctx.isEnemyDetailsHiddenForRef(
                      entry.refId,
                      entry.pokemon,
                    );
                    const hpLabel = isKo
                      ? 'KO'
                      : hideHp
                        ? '???'
                        : `${entry.pokemon.currentHp}/${entry.maxHp} PS`;
                    const statuses = entry.pokemon.statuses ?? [];
                    return (
                      <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
                        <span className="text-[var(--pr-text-muted)]">
                          Bersaglio cattura:
                        </span>
                        <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                          <span>
                            {formatDisplayName(entry.pokemon.nickname)}
                          </span>
                          <span
                            className={`font-mono-num text-[11px] ${
                              isKo
                                ? 'text-[var(--pr-accent-crimson-text)]'
                                : 'text-[var(--pr-text-muted)]'
                            }`}
                          >
                            ({hpLabel})
                          </span>
                          {!isKo && statuses.length > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              {statuses.slice(0, 2).map((st) => (
                                <StatusIcon
                                  key={st.id}
                                  status={st.id}
                                  size={12}
                                  className="shrink-0 text-[var(--pr-accent-gold)]"
                                  title={STATUS_LABELS_IT[st.id] ?? st.id}
                                />
                              ))}
                              {statuses.length > 2 && (
                                <span className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1 text-[9px] font-bold text-[var(--pr-accent-gold-text)]">
                                  +{statuses.length - 2}
                                </span>
                              )}
                            </span>
                          )}
                          {isUncatchable && (
                            <span className="rounded bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                              🚫 Non catturabile
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })()}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BALL_IDS.map((id) => {
                    const owned = getInventoryCount(p.trainer, id);
                    const disabled = !freeBalls && owned <= 0;
                    const isSelectedBall = p.ballId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={isSelectedBall}
                        disabled={disabled}
                        onClick={() => p.onSelectBall(id)}
                        className={`flex min-h-11 items-center justify-between gap-1.5 rounded-lg border-2 px-2.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          isSelectedBall
                            ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)]/14 text-[var(--pr-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                          <PokeballIcon
                            size={14}
                            className={`shrink-0 ${
                              isSelectedBall
                                ? 'text-[var(--pr-accent-sky-text)]'
                                : 'text-[var(--pr-text-subtle)]'
                            }`}
                          />
                          <span className="truncate">
                            {POKEBALL_CONFIGS[id]?.nameIt ?? id}
                          </span>
                        </span>
                        <span
                          className={`font-mono-num shrink-0 rounded px-1 py-0.5 text-[10px] font-bold ${
                            isSelectedBall
                              ? 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                              : 'text-[var(--pr-text-muted)]'
                          }`}
                        >
                          {freeBalls ? '∞' : `×${owned}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {p.onSetCaptureFlag &&
                  (p.ballId === 'dusk-ball' || p.ballId === 'dive-ball') && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--pr-text)]">
                      {p.ballId === 'dusk-ball' && (
                        <>
                          <label className="inline-flex min-h-6 items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(p.inCave)}
                              onChange={(e) =>
                                p.onSetCaptureFlag?.('inCave', e.target.checked)
                              }
                              className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                            />
                            <span>
                              Caverna (
                              <span className="font-mono-num">+4</span>)
                            </span>
                          </label>
                          <label className="inline-flex min-h-6 items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(p.isNight)}
                              onChange={(e) =>
                                p.onSetCaptureFlag?.('isNight', e.target.checked)
                              }
                              className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                            />
                            <span>
                              Notte (
                              <span className="font-mono-num">+5</span>)
                            </span>
                          </label>
                        </>
                      )}
                      {p.ballId === 'dive-ball' && (
                        <label className="inline-flex min-h-6 items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(p.inWater)}
                            onChange={(e) =>
                              p.onSetCaptureFlag?.('inWater', e.target.checked)
                            }
                            className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                          />
                          <span>
                            In Acqua (
                            <span className="font-mono-num">+4</span> dadi)
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                {(() => {
                  const isWildCatchTarget =
                    !p.isNpcBattle && Boolean(resolvedCaptureTarget?.isWild);
                  const isUncatchableTarget =
                    resolvedCaptureTarget?.specialWildTag === 'uncatchable';
                  const hasPendingCatch = Boolean(
                    p.captureResult &&
                      (Boolean(p.captureResult.caughtPokemon) ||
                        p.captureResult.outcome === 'caught'),
                  );
                  const isTurnLocked = Boolean(
                    ctx.turnTracker?.active && !ctx.turnTracker.freeplayPaused,
                  );
                  const activeTurnRef =
                    ctx.turnTracker?.activeTurnRefId ?? p.attackerRefId ?? null;
                  const isOwnActiveTurn = Boolean(
                    activeTurnRef &&
                      (ctx.isRefOwnedByLocalPlayer(activeTurnRef) ||
                        p.ownTeam.some(
                          (it) => it.pokemon.instanceId === activeTurnRef,
                        ) ||
                        (ctx.activeTurnEntry?.entityKind === 'trainer' &&
                          Boolean(p.roomPlayerId) &&
                          ctx.activeTurnEntry.ownerId === p.roomPlayerId)),
                  );
                  const isOffTurnForPlayer = Boolean(
                    ctx.isLiveNonMaster && isTurnLocked && !isOwnActiveTurn,
                  );
                  const canAttemptCaptureNow =
                    isWildCatchTarget &&
                    !isUncatchableTarget &&
                    !hasPendingCatch &&
                    !isOffTurnForPlayer;
                  const catchDisabledReason = p.isNpcBattle
                    ? 'Non puoi catturare il Pokémon di un Allenatore PNG.'
                    : !resolvedCaptureTarget
                      ? 'Seleziona un Pokémon selvatico come bersaglio per lanciare una Poké Ball.'
                      : !resolvedCaptureTarget.isWild
                        ? 'Puoi lanciare una Poké Ball solo contro un Pokémon selvatico.'
                        : isUncatchableTarget
                          ? 'Questo Pokémon selvatico non è catturabile (flag del Master).'
                          : hasPendingCatch
                            ? "C'è già un Pokémon selvatico catturato in attesa di essere riscattato."
                            : isOffTurnForPlayer
                              ? ctx.activeTurnEntry
                                ? `Non è il tuo turno (turno attivo: ${ctx.activeTurnEntry.displayName}). Attendi il tuo turno per lanciare una Poké Ball.`
                                : 'Non è il tuo turno. Attendi il tuo turno per lanciare una Poké Ball.'
                              : null;
                  const selectedBallLabel =
                    POKEBALL_CONFIGS[p.ballId]?.nameIt ?? p.ballId;
                  const throwAriaLabel = resolvedCaptureTarget
                    ? `Lancia ${selectedBallLabel} su ${formatDisplayName(resolvedCaptureTarget.nickname)}`
                    : `Lancia ${selectedBallLabel}`;
                  return (
                    <>
                      {catchDisabledReason && (
                        <div
                          role="status"
                          className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
                        >
                          🚫 {catchDisabledReason}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={p.onRollThrow}
                          disabled={!isWildCatchTarget || isUncatchableTarget}
                          className="pr-btn-secondary min-h-11 flex-1 px-3 text-sm disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <D6SuccessIcon size={16} className="shrink-0" />
                          Tira il lancio
                        </button>
                        <button
                          type="button"
                          aria-label={throwAriaLabel}
                          onClick={p.onAttemptCapture}
                          disabled={!canAttemptCaptureNow || !canThrowSelected}
                          className="font-display inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3 text-sm font-extrabold text-[var(--pr-on-sky)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <PokeballIcon size={16} className="shrink-0" />
                          Lancia {selectedBallLabel}!
                        </button>
                      </div>
                      {canAttemptCaptureNow && !canThrowSelected && (
                        <p className="text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                          Nessuna {selectedBallLabel} nello Zaino. Seleziona
                          un&apos;altra Ball disponibile.
                        </p>
                      )}
                    </>
                  );
                })()}
                {p.throwResult && (
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Lancio di{' '}
                    <strong className="text-[var(--pr-text)]">
                      {p.throwResult.throwerName}
                    </strong>
                    :{' '}
                    <span className="font-mono-num font-bold text-[var(--pr-text)]">
                      {p.throwResult.pool} d6 → {p.throwResult.successes}
                    </span>{' '}
                    successi
                  </p>
                )}
                {p.ballFetchMsg && (
                  <div
                    role="status"
                    className="rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    🎾 {p.ballFetchMsg.replace(/^[🐾🎾]\s*/u, '')}
                  </div>
                )}
                {p.addedCaughtMsg && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      p.addedCaughtDestination === 'sent_to_pc'
                        ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    }`}
                  >
                    {p.addedCaughtMsg}
                  </div>
                )}
              </div>
            );
          })()}
    </>
  );
}

export function TeamMenuPanel({
  p,
  ctx,
}: {
  p: PlayerArenaViewProps;
  ctx: PlayerArenaCtx;
}) {
  const italianFallbackLangProps = getItalianFallbackLangProps(getLanguage());
  const {
    panel,
    setPanel,
    teamSide,
    setTeamSide,
    isLiveNonMaster,
    isRefOwnedByLocalPlayer,
    isEnemyDetailsHiddenForRef,
    isAttackerKo,
    hasPivot,
    attackerShortName,
    defenderShortName,
    attackerSlotLabel,
    defenderSlotLabel,
  } = ctx;

  return (
    <>
        {panel === 'team' && (
          <div
            {...italianFallbackLangProps}
            className="pr-card space-y-3 p-3"
          >
            {hasPivot && p.pendingPivotSwitch && (
              <div
                role="region"
                aria-label={
                  p.pendingPivotSwitch.isBatonPass
                    ? 'Staffetta pronta'
                    : 'Cambio Pivot'
                }
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-xs text-[var(--pr-text)] ${
                  p.pendingPivotSwitch.isBatonPass
                    ? 'border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/12'
                    : 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/12'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  {p.pendingPivotSwitch.isBatonPass ? (
                    <>
                      <p className="flex flex-wrap items-center gap-1.5 font-extrabold text-[var(--pr-accent-violet-text)]">
                        <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                          🔄 Staffetta pronta!
                        </span>
                        <span className="text-[var(--pr-text)]">
                          Chi mandi in campo?
                        </span>
                      </p>
                      <p className="text-[11px] text-[var(--pr-text)]">
                        Mantiene Iniziativa e Azione #
                        <span className="font-mono-num">
                          {p.pendingPivotSwitch.savedActionNumber}
                        </span>
                        {p.pendingPivotSwitch.batonPassSummaryNotes &&
                        p.pendingPivotSwitch.batonPassSummaryNotes.length > 0
                          ? ` — Trasferisce: ${p.pendingPivotSwitch.batonPassSummaryNotes.join(' • ')}`
                          : ' e trasferisce modificatori e stati compatibili!'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-extrabold text-[var(--pr-accent-sky-text)]">
                        Cambio Pivot ({p.pendingPivotSwitch.moveNameIt}) — Chi
                        mandi in campo?
                      </p>
                      <p className="text-[11px] text-[var(--pr-text)]">
                        Mantiene Iniziativa e Azione #
                        <span className="font-mono-num">
                          {p.pendingPivotSwitch.savedActionNumber}
                        </span>
                        {p.pendingPivotSwitch.passesStatBoosts
                          ? ' e trasferisce i Modificatori!'
                          : '.'}
                      </p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={p.onSkipPivotSwitch}
                  className="pr-btn-secondary min-h-8 px-2.5 py-1 text-[11px]"
                >
                  Salta
                </button>
              </div>
            )}
            {!hasPivot && isAttackerKo && p.attacker && (
              <div
                role="region"
                aria-label="Cambio su KO"
                className="rounded-xl border-2 border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12 px-3 py-2 text-xs text-[var(--pr-text)]"
              >
                <p className="font-display font-extrabold text-[var(--pr-accent-crimson-text)]">
                  Chi mandi in campo?
                </p>
                <p className="text-[11px] text-[var(--pr-text)]">
                  {formatDisplayName(p.attacker.nickname)} è sceso a 0 PS (KO).
                  Tocca un sostituto per schierarlo subito.
                </p>
              </div>
            )}

            {(() => {
              const effectiveTeamSide: Side = isLiveNonMaster
                ? 'attacker'
                : teamSide;
              const visibleTeamGroups: PlayerCombatantGroup[] = isLiveNonMaster
                ? p.ownTeam.length > 0
                  ? [
                      {
                        key: 'own-team',
                        label: p.trainer.name?.trim() || 'La tua squadra',
                        items: p.ownTeam,
                      },
                    ]
                  : []
                : p.groups;

              return (
                <>
                  {!isLiveNonMaster && (
                    <div
                      role="group"
                      aria-label="Slot da cambiare"
                      className="pr-panel-inset grid grid-cols-2 gap-1 p-1"
                    >
                      {(['attacker', 'defender'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={teamSide === s}
                          onClick={() => setTeamSide(s)}
                          className={`min-h-10 truncate rounded-md px-2 text-xs font-bold transition-colors ${
                            teamSide === s
                              ? 'bg-[var(--pr-surface)] text-[var(--pr-text)] shadow-sm ring-1 ring-[var(--pr-border-strong)]'
                              : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                          }`}
                        >
                          {s === 'attacker'
                            ? attackerSlotLabel
                            : defenderSlotLabel}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                    {visibleTeamGroups.length === 0 && (
                      <p className="text-sm text-[var(--pr-text-muted)]">
                        Nessun Pokémon disponibile.
                      </p>
                    )}
                    {(() => {
                      const isForcedAttackerSwitch = Boolean(
                        effectiveTeamSide === 'attacker' &&
                          (hasPivot || isAttackerKo),
                      );
                      const forcedSwitchSourceRefId = hasPivot
                        ? (p.pendingPivotSwitch?.fromRefId ?? null)
                        : isAttackerKo
                          ? p.attackerRefId
                          : null;
                      const forcedSwitchOwnerGroupKey =
                        isForcedAttackerSwitch && forcedSwitchSourceRefId
                          ? (visibleTeamGroups.find((grp) =>
                              grp.items.some(
                                (item) =>
                                  item.refId === forcedSwitchSourceRefId,
                              ),
                            )?.key ?? null)
                          : null;
                      return visibleTeamGroups.map((g) => {
                        const isForeignGroupBlocked = Boolean(
                          isForcedAttackerSwitch &&
                            ((forcedSwitchOwnerGroupKey &&
                              g.key !== forcedSwitchOwnerGroupKey) ||
                              (!forcedSwitchOwnerGroupKey &&
                                !g.items.some((item) =>
                                  isRefOwnedByLocalPlayer(item.refId),
                                ))),
                        );
                        return (
                          <div key={g.key}>
                            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                              {g.label}
                            </h3>
                            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {g.items.map((it) => {
                                const current =
                                  effectiveTeamSide === 'attacker'
                                    ? p.attackerRefId
                                    : p.defenderRefId;
                                const sp =
                                  p.data.speciesMap[it.pokemon.speciesId];
                                const cleanNickname = formatDisplayName(
                                  it.pokemon.nickname,
                                );
                                const isKo = it.pokemon.currentHp <= 0;
                                const hideItemHp = isEnemyDetailsHiddenForRef(
                                  it.refId,
                                  it.pokemon,
                                );
                                const knownBaseMaxHp =
                                  it.refId === p.attackerRefId
                                    ? p.attackerDerived?.maxHp
                                    : it.refId === p.defenderRefId
                                      ? p.defenderDerived?.maxHp
                                      : undefined;
                                const activeTransform =
                                  it.refId === p.attackerRefId
                                    ? p.battlefield.attackerTransform
                                    : it.refId === p.defenderRefId
                                      ? p.battlefield.defenderTransform
                                      : undefined;
                                const resolvedMaxHp =
                                  resolveEffectiveMaxHpForPokemon(
                                    it.pokemon,
                                    sp,
                                    knownBaseMaxHp,
                                    activeTransform,
                                  );
                                const estMaxHp = Math.max(
                                  1,
                                  it.pokemon.currentHp,
                                  resolvedMaxHp ?? 0,
                                );
                                const hpRatio = Math.max(
                                  0,
                                  Math.min(1, it.pokemon.currentHp / estMaxHp),
                                );
                                const itemStatuses = it.pokemon.statuses ?? [];
                                const isPivotSelf = Boolean(
                                  hasPivot &&
                                    effectiveTeamSide === 'attacker' &&
                                    p.pendingPivotSwitch?.fromRefId ===
                                      it.refId,
                                );
                                const isKoBlocked = Boolean(
                                  isForcedAttackerSwitch && isKo,
                                );
                                const isDisabledForSwitch =
                                  isPivotSelf ||
                                  isKoBlocked ||
                                  isForeignGroupBlocked;
                                const disabledSwitchTitle = isPivotSelf
                                  ? 'Già in campo'
                                  : isKoBlocked
                                    ? 'Pokémon KO non selezionabile'
                                    : isForeignGroupBlocked
                                      ? 'Gruppo altrui non selezionabile durante il cambio forzato'
                                      : undefined;
                                return (
                                  <li key={it.refId}>
                                    <button
                                      type="button"
                                      aria-pressed={current === it.refId}
                                      disabled={isDisabledForSwitch}
                                      title={disabledSwitchTitle}
                                      onClick={() => {
                                        if (isDisabledForSwitch) return;
                                        if (
                                          hasPivot &&
                                          effectiveTeamSide === 'attacker'
                                        ) {
                                          p.onCompletePivotSwitch(it.refId);
                                          setPanel(null);
                                        } else {
                                          p.onSelectCombatant(
                                            effectiveTeamSide,
                                            it.refId,
                                          );
                                          if (effectiveTeamSide === 'attacker') {
                                            setPanel(null);
                                          }
                                        }
                                      }}
                                      className={`flex min-h-14 w-full items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                                        current === it.refId
                                          ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:border-[var(--pr-border-strong)] hover:bg-[var(--pr-surface-hover)]'
                                      }`}
                                    >
                                      <PokemonSprite
                                        species={sp}
                                        speciesId={it.pokemon.speciesId}
                                        name={sp?.name ?? cleanNickname}
                                        typeChart={p.data.typeChart}
                                        size="xs"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                                            {cleanNickname}
                                          </span>
                                          <span className="flex shrink-0 items-center gap-1">
                                            {!isKo &&
                                              itemStatuses.length > 0 && (
                                                <>
                                                  {itemStatuses
                                                    .slice(0, 2)
                                                    .map((st) => (
                                                      <StatusIcon
                                                        key={st.id}
                                                        status={st.id}
                                                        size={12}
                                                        className="text-[var(--pr-accent-gold-text)]"
                                                        title={
                                                          STATUS_LABELS_IT[
                                                            st.id
                                                          ] ?? st.id
                                                        }
                                                      />
                                                    ))}
                                                  {itemStatuses.length > 2 && (
                                                    <span
                                                      title={itemStatuses
                                                        .map(
                                                          (s) =>
                                                            STATUS_LABELS_IT[
                                                              s.id
                                                            ] ?? s.id,
                                                        )
                                                        .join(', ')}
                                                      className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1 text-[9px] font-bold text-[var(--pr-accent-gold-text)]"
                                                    >
                                                      +{itemStatuses.length - 2}
                                                    </span>
                                                  )}
                                                </>
                                              )}
                                            <span className="inline-flex items-center gap-0.5 font-mono-num text-[10px] font-bold">
                                              <HpHeartIcon
                                                size={10}
                                                className={`shrink-0 ${
                                                  hideItemHp
                                                    ? 'text-[var(--pr-text-subtle)]'
                                                    : hpTextClass(hpRatio)
                                                }`}
                                              />
                                              <span
                                                className={
                                                  isKo
                                                    ? 'text-[var(--pr-accent-crimson-text)]'
                                                    : 'text-[var(--pr-text)]'
                                                }
                                              >
                                                {isKo
                                                  ? 'KO'
                                                  : hideItemHp
                                                    ? '???'
                                                    : `${it.pokemon.currentHp} PS`}
                                              </span>
                                            </span>
                                          </span>
                                        </div>
                                        <div className="mt-1 flex items-center gap-2">
                                          <div className="pr-hp-track !h-1.5 flex-1">
                                            <div
                                              className="pr-hp-fill"
                                              style={{
                                                width: hideItemHp
                                                  ? isKo
                                                    ? '0%'
                                                    : '100%'
                                                  : `${hpRatio * 100}%`,
                                                backgroundColor: hideItemHp
                                                  ? 'var(--pr-text-subtle)'
                                                  : hpFillVar(hpRatio),
                                              }}
                                            />
                                          </div>
                                          <span className="shrink-0 text-[9px] font-semibold text-[var(--pr-text)]">
                                            {(
                                              RANK_CONFIGS[it.pokemon.rank] ??
                                              RANK_CONFIGS.starter
                                            ).nameIt}
                                          </span>
                                        </div>
                                      </div>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      });
                    })()}
                  </div>
                  {!isLiveNonMaster && (
                    <button
                      type="button"
                      onClick={p.onSwap}
                      className="pr-btn-secondary min-h-10 w-full truncate px-2 text-sm"
                    >
                      {attackerShortName && defenderShortName
                        ? `Scambia ${attackerShortName} ↔ ${defenderShortName}`
                        : 'Scambia slot in campo'}
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}
    </>
  );
}
