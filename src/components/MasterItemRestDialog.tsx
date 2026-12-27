import { useId, useMemo, useState } from 'react';
import { Backpack, CheckCircle2, Heart, Moon, X } from 'lucide-react';
import { CheckboxField } from './ui/CheckboxField';
import { useModalDialog } from './ui/useModalDialog';
import {
  MULTI_DOSE_POTION_UNITS,
  applyItemToPokemon,
  formatItemStockLabel,
  getInventoryCount,
  getOpenPotionUnits,
  hasUsableItemStock,
  isConsumableItem,
  isTieredFoodItem,
} from '../engine/items';
import { runPartyRest } from '../engine/outOfCombat';
import { normalizeTrainer } from '../engine/trainer';
import type { GameData } from '../hooks/useGameData';
import { useItalianFallbackLangProps } from '../i18n';
import {
  applyTrainerItemToPokemon,
  useGameStore,
} from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  DefenseRuleMode,
  GroupRestMode,
  MasterItemOrRestRequest,
} from '../types';

export interface MasterItemRestDialogProps {
  open: boolean;
  request: MasterItemOrRestRequest | null;
  data: GameData | null;
  isLive: boolean;
  isRoomMaster: boolean;
  activeDefenseMode: DefenseRuleMode;
  onClose: () => void;
  onComplete: (outcome: string) => void | Promise<void>;
}

export function MasterItemRestDialog({
  open,
  request,
  data,
  isLive,
  isRoomMaster,
  activeDefenseMode,
  onClose: onCloseProp,
  onComplete,
}: MasterItemRestDialogProps) {
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const isLiveNonMaster = isLive && !isRoomMaster;
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const selectedTeamId = useGameStore((s) => s.selectedTeamId);
  const uiRole = useGameStore((s) => s.uiRole);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const isMaster = isLive ? isRoomMaster : uiRole === 'master';
  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);

  const requestItemId = request?.itemId;
  const usableItems = useMemo(() => {
    if (!data) return [];
    const list = data.items.filter((it) => {
      const matchesCategory =
        ((it.category === 'healing' ||
          it.category === 'status' ||
          it.category === 'berry' ||
          it.category === 'drink' ||
          isTieredFoodItem(it)) &&
          isConsumableItem(it)) ||
        Boolean(requestItemId && it.id === requestItemId);
      if (!matchesCategory) return false;
      if (isLiveNonMaster) {
        return hasUsableItemStock(trainer, it.id);
      }
      return true;
    });
    return list.sort((a, b) => {
      if (requestItemId && a.id === requestItemId) return -1;
      if (requestItemId && b.id === requestItemId) return 1;
      const hasA = hasUsableItemStock(trainer, a.id);
      const hasB = hasUsableItemStock(trainer, b.id);
      if (hasA && !hasB) return -1;
      if (hasB && !hasA) return 1;
      return a.nameIt.localeCompare(b.nameIt, 'it');
    });
  }, [data, trainer, requestItemId, isLiveNonMaster]);

  const [targetPokemonId, setTargetPokemonId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [consumeFromBag, setConsumeFromBag] = useState<boolean>(true);
  const [masterConsumableOverride, setMasterConsumableOverride] =
    useState<boolean>(false);
  const [masterRestOverride, setMasterRestOverride] = useState<boolean>(false);
  const [restMode, setRestMode] = useState<GroupRestMode>('camp');
  const [consumeFood, setConsumeFood] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [lastInitReqId, setLastInitReqId] = useState<string | null>(null);

  const activeInitKey = open && request ? request.id : null;
  if (activeInitKey && request && lastInitReqId !== activeInitKey) {
    setLastInitReqId(activeInitKey);
    setFeedbackMsg(null);
    setMasterConsumableOverride(false);
    setMasterRestOverride(false);
    const defaultPkmn =
      team.find((p) => p.instanceId === selectedTeamId)?.instanceId ??
      team[0]?.instanceId ??
      '';
    setTargetPokemonId(defaultPkmn);

    if (
      request.itemId &&
      data?.itemsMap[request.itemId] &&
      (!isLiveNonMaster || hasUsableItemStock(trainer, request.itemId))
    ) {
      setSelectedItemId(request.itemId);
      setConsumeFromBag(
        isLiveNonMaster ? true : hasUsableItemStock(trainer, request.itemId),
      );
    } else {
      const firstOwned = usableItems.find((it) =>
        hasUsableItemStock(trainer, it.id),
      );
      const fallback = firstOwned ?? (isLiveNonMaster ? undefined : usableItems[0]);
      setSelectedItemId(fallback?.id ?? '');
      setConsumeFromBag(isLiveNonMaster ? true : Boolean(firstOwned));
    }
  } else if (!activeInitKey && lastInitReqId !== null) {
    setLastInitReqId(null);
    setMasterConsumableOverride(false);
    setMasterRestOverride(false);
  }

  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp, busy });

  const effectiveSelectedItemId = usableItems.some(
    (it) => it.id === selectedItemId,
  )
    ? selectedItemId
    : (usableItems[0]?.id ?? '');
  const selectedItem = effectiveSelectedItemId
    ? data?.itemsMap[effectiveSelectedItemId]
    : undefined;
  const ownedQty = selectedItem ? getInventoryCount(trainer, selectedItem.id) : 0;
  const openUnits = selectedItem
    ? getOpenPotionUnits(trainer, selectedItem.id)
    : 0;
  const openCapacity = selectedItem
    ? (MULTI_DOSE_POTION_UNITS[selectedItem.id] ?? 0)
    : 0;
  const hasUsableStock = selectedItem
    ? hasUsableItemStock(trainer, selectedItem.id)
    : false;
  const selectedStockSummary =
    openUnits > 0 && openCapacity > 0
      ? ownedQty > 0
        ? `×${ownedQty} chiuse + ${openUnits}/${openCapacity} unità aperte`
        : `${openUnits}/${openCapacity} unità nella boccetta aperta`
      : String(ownedQty);
  const targetPokemon =
    team.find((p) => p.instanceId === targetPokemonId) ?? team[0] ?? null;

  const logEvent = (text: string) => {
    if (isLive) {
      void appendRoomLog('info', text);
    } else {
      appendCombatLog('info', text);
    }
  };

  const handleApplyItem = async () => {
    if (busy || !data || !selectedItem || !targetPokemon) return;
    if (isLiveNonMaster && !hasUsableStock) {
      setFeedbackMsg(
        'Non possiedi questo oggetto nello Zaino: seleziona un oggetto disponibile oppure conferma senza consumare oggetti.',
      );
      return;
    }
    const sp = data.speciesMap[targetPokemon.speciesId];
    if (!sp) return;
    const shouldConsume = isLiveNonMaster
      ? true
      : consumeFromBag && hasUsableStock;
    const res = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: targetPokemon,
      species: sp,
      item: selectedItem,
      defenseMode: activeDefenseMode,
      inBattle: false,
      consumeFromBag: shouldConsume,
      allowMasterOverride: isMaster && masterConsumableOverride,
      commitPokemon: true,
    });
    if (!res.ok) {
      setFeedbackMsg(res.messageIt);
      return;
    }
    const outcomeText =
      res.warningIt && !res.messageIt.includes(res.warningIt)
        ? `${res.messageIt} • ${res.warningIt}`
        : res.messageIt;
    setBusy(true);
    setFeedbackMsg(null);
    try {
      if (isLive) {
        const flushRes = await useRoomStore.getState().flushPendingSync();
        if (!flushRes.ok) {
          setFeedbackMsg(
            flushRes.errorMessage ??
              'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
          );
          return;
        }
      }
      logEvent(outcomeText);
      await onComplete(outcomeText);
    } catch {
      setFeedbackMsg(
        'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRest = async () => {
    if (busy || !data) return;
    setBusy(true);
    setFeedbackMsg(null);
    try {
      const res = runPartyRest(
        trainer,
        team,
        data.speciesMap,
        activeDefenseMode,
        {
          mode: restMode,
          consumeFood: restMode === 'camp' ? consumeFood : false,
          allowMasterOverride:
            restMode === 'pokecenter' && isMaster && masterRestOverride,
        },
      );
      useGameStore.setState((state) => ({
        trainer: {
          ...state.trainer,
          currentHp: res.updatedTrainer.currentHp,
          currentWill: res.updatedTrainer.currentWill,
          statuses: res.updatedTrainer.statuses,
          megaCharges: res.updatedTrainer.megaCharges,
          ...(res.foodConsumed > 0
            ? { inventory: res.updatedTrainer.inventory }
            : {}),
        },
        team: res.updatedTeam,
      }));
      if (isLive) {
        const flushRes = await useRoomStore.getState().flushPendingSync();
        if (!flushRes.ok) {
          setFeedbackMsg(
            flushRes.errorMessage ??
              'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
          );
          return;
        }
      }
      const warnings = res.warningsIt ?? [];
      const outcomeText =
        warnings.length > 0
          ? `${res.summaryText} • ${warnings.join(' • ')}`
          : res.summaryText;
      if (warnings.length > 0) {
        setFeedbackMsg(warnings.join(' '));
      }
      logEvent(outcomeText);
      await onComplete(outcomeText);
    } catch {
      setFeedbackMsg(
        'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmWithoutItem = async () => {
    if (busy) return;
    setBusy(true);
    setFeedbackMsg(null);
    try {
      await onComplete(
        `${request?.action === 'heal' ? 'Cura' : 'Oggetto'} confermata${selectedItem ? ` (${selectedItem.nameIt})` : ''}`,
      );
    } catch {
      setFeedbackMsg(
        'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
      );
    } finally {
      setBusy(false);
    }
  };

  const isRest = request?.action === 'rest';
  const headingLabel = isRest
    ? 'Riposo richiesto dal Master'
    : request?.action === 'heal'
      ? 'Cura richiesta dal Master'
      : 'Uso Oggetto richiesto dal Master';

  return (
    <dialog
      {...italianFallbackLangProps}
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
      className="pr-dialog max-h-[90dvh] w-[min(95vw,32rem)] overflow-y-auto"
    >
      <div className="pr-sheet-header">
        <div className="flex items-center gap-2">
          {isRest ? (
            <Moon
              className="h-5 w-5 shrink-0 text-[var(--pr-accent-violet)]"
              aria-hidden="true"
            />
          ) : request?.action === 'heal' ? (
            <Heart
              className="h-5 w-5 shrink-0 text-[var(--pr-accent-emerald)]"
              aria-hidden="true"
            />
          ) : (
            <Backpack
              className="h-5 w-5 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
          )}
          <h2 id={titleId} className="font-display text-base font-bold text-[var(--pr-text)]">
            {headingLabel}
          </h2>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Chiudi richiesta oggetto o riposo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-4 text-xs">
        {request?.reason.trim() && (
          <div
            className="rounded-xl border px-3 py-2 text-[var(--pr-text)]"
            style={{
              borderColor:
                'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface-inset))',
            }}
          >
            <span className="font-bold">Nota del Master:</span>{' '}
            {request.reason.trim()}
          </div>
        )}

        {isRest ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                aria-pressed={restMode === 'camp'}
                onClick={() => setRestMode('camp')}
                className="min-h-11 rounded-xl border px-3 py-2 font-bold text-[var(--pr-text)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={
                  restMode === 'camp'
                    ? {
                        borderColor: 'var(--pr-accent-violet)',
                        backgroundColor:
                          'color-mix(in oklab, var(--pr-accent-violet) 16%, var(--pr-surface))',
                      }
                    : {
                        borderColor: 'var(--pr-border-strong)',
                        backgroundColor: 'var(--pr-surface-inset)',
                      }
                }
              >
                Riposo al Campo
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={restMode === 'pokecenter'}
                onClick={() => setRestMode('pokecenter')}
                className="min-h-11 rounded-xl border px-3 py-2 font-bold text-[var(--pr-text)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={
                  restMode === 'pokecenter'
                    ? {
                        borderColor: 'var(--pr-accent-emerald)',
                        backgroundColor:
                          'color-mix(in oklab, var(--pr-accent-emerald) 16%, var(--pr-surface))',
                      }
                    : {
                        borderColor: 'var(--pr-border-strong)',
                        backgroundColor: 'var(--pr-surface-inset)',
                      }
                }
              >
                Centro Pokémon
              </button>
            </div>

            {restMode === 'camp' && (
              <label className="flex items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={consumeFood}
                  onChange={(e) => setConsumeFood(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--pr-accent-violet)]"
                />
                <span>Consuma razioni dallo Zaino (se disponibili)</span>
              </label>
            )}

            {restMode === 'pokecenter' && isMaster && (
              <CheckboxField
                checked={masterRestOverride}
                disabled={busy}
                onChange={(e) => setMasterRestOverride(e.target.checked)}
                gap="1.5"
                accentClassName="accent-[var(--pr-accent-gold)]"
                className="rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-surface-inset)] px-3 py-2 text-[11px] font-semibold text-[var(--pr-accent-gold)]"
              >
                <span>Override Master (ignora blocco cure giornaliero)</span>
              </CheckboxField>
            )}

            <div role="alert" className="empty:mb-0">
              {feedbackMsg && (
                <p
                  className="rounded-lg border px-3 py-2 text-[var(--pr-text)]"
                  style={{
                    borderColor:
                      'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
                    backgroundColor:
                      'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface-inset))',
                  }}
                >
                  {feedbackMsg}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApplyRest()}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {busy
                ? 'Sincronizzazione...'
                : `Esegui ${restMode === 'camp' ? 'Riposo al Campo' : 'Cura al Centro Pokémon'}`}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {team.length > 0 ? (
              <>
                <div>
                  <label
                    htmlFor="mreq-item-pkmn"
                    className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                  >
                    Pokémon bersaglio
                  </label>
                  <select
                    id="mreq-item-pkmn"
                    disabled={busy}
                    value={targetPokemon?.instanceId ?? ''}
                    onChange={(e) => setTargetPokemonId(e.target.value)}
                    className="pr-input disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {team.map((p) => (
                      <option key={p.instanceId} value={p.instanceId}>
                        {p.nickname} (PS {p.currentHp})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="mreq-item-select"
                    className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                  >
                    Oggetto / Cura
                  </label>
                  {usableItems.length > 0 ? (
                    <>
                      <select
                        id="mreq-item-select"
                        disabled={busy}
                        value={effectiveSelectedItemId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedItemId(nextId);
                          setConsumeFromBag(
                            isLiveNonMaster
                              ? true
                              : hasUsableItemStock(trainer, nextId),
                          );
                          setFeedbackMsg(null);
                        }}
                        className="pr-input disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {usableItems.map((it) => {
                          const hasStock = hasUsableItemStock(trainer, it.id);
                          const stockLabel = formatItemStockLabel(
                            trainer,
                            it.id,
                          );
                          return (
                            <option key={it.id} value={it.id}>
                              {it.nameIt}{' '}
                              {hasStock
                                ? `(${stockLabel} nello Zaino)`
                                : '(non in Zaino)'}
                            </option>
                          );
                        })}
                      </select>
                      {selectedItem && (
                        <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                          {selectedItem.effectIt}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text-muted)]">
                      Nessun oggetto curativo disponibile nello Zaino. Puoi
                      confermare senza consumare oggetti.
                    </p>
                  )}
                </div>

                {hasUsableStock &&
                  (isLiveNonMaster ? (
                    <p className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                      Consumo automatico dallo Zaino (disponibili:{' '}
                      {selectedStockSummary}).
                    </p>
                  ) : (
                    <label className="flex items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={consumeFromBag}
                        onChange={(e) => setConsumeFromBag(e.target.checked)}
                        className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                      />
                      <span>
                        Scala dallo Zaino (disponibili: {selectedStockSummary})
                      </span>
                    </label>
                  ))}

                {isMaster && (
                  <CheckboxField
                    checked={masterConsumableOverride}
                    disabled={busy}
                    onChange={(e) =>
                      setMasterConsumableOverride(e.target.checked)
                    }
                    gap="1.5"
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-surface-inset)] px-3 py-2 text-[11px] font-semibold text-[var(--pr-accent-gold)]"
                  >
                    <span>Override Master (ignora limiti consumabili)</span>
                  </CheckboxField>
                )}

                <div role="alert" className="empty:mb-0">
                  {feedbackMsg && (
                    <p
                      className="rounded-lg border px-3 py-2 text-[var(--pr-text)]"
                      style={{
                        borderColor:
                          'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
                        backgroundColor:
                          'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface-inset))',
                      }}
                    >
                      {feedbackMsg}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={
                    busy ||
                    !selectedItem ||
                    !targetPokemon ||
                    (isLiveNonMaster && !hasUsableStock)
                  }
                  onClick={() => void handleApplyItem()}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {busy
                    ? 'Sincronizzazione...'
                    : `Usa ${selectedItem?.nameIt ?? 'Oggetto'} su ${targetPokemon?.nickname ?? 'Pokémon'}`}
                </button>
              </>
            ) : (
              <p className="text-[var(--pr-text-muted)]">
                Nessun Pokémon in squadra su cui applicare un oggetto.
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmWithoutItem()}
              className="min-h-10 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Conferma senza consumare oggetti
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
