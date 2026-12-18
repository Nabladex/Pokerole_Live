import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Backpack,
  Coins,
  Dices,
  Plus,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  CRAFTING_RECIPES,
  FREE_EXPENSE_PRESETS,
  ITEM_CATEGORY_LABELS_IT,
  MAX_TOTAL_VITAMINS_PER_POKEMON,
  MAX_VITAMIN_BOOST_PER_ATTRIBUTE,
  MAX_VITAMIN_HP_BONUS,
  adjustInventory,
  applyItemToPokemon,
  applyTmItemToPokemon,
  buyItem,
  canCraftRecipe,
  executeCraftingRecipe,
  getEffectiveAttributeMax,
  getInventoryCount,
  getSellPrice,
  getTotalVitaminsUsed,
  normalizeTrainer,
  rollDicePool,
  sellItem,
  spendFreeMoney,
} from '../engine';
import { isEquippableHeldItem } from '../engine/heldItems';
import type { GameData } from '../hooks/useGameData';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ItemCategory, ItemData, PhysicalAttributeKey } from '../types';

interface ShopBagDialogProps {
  open: boolean;
  onClose: () => void;
  data: GameData | null;
}

const CATEGORIES: Array<{ id: ItemCategory | 'all'; label: string }> = [
  { id: 'all', label: 'Tutti' },
  { id: 'pokeball', label: 'Poké Ball' },
  { id: 'healing', label: 'Cure PS' },
  { id: 'status', label: 'Cure Stato' },
  { id: 'berry', label: 'Bacche' },
  { id: 'drink', label: 'Bevande' },
  { id: 'care', label: 'Cura' },
  { id: 'vitamin', label: 'Vitamine' },
  { id: 'evolution', label: 'Evolutivi' },
  { id: 'held', label: 'Tenuti' },
  { id: 'tm', label: 'MT / DT' },
];

const VITAMIN_TARGET_LABELS_IT: Record<PhysicalAttributeKey | 'hp', string> = {
  hp: 'PS Max',
  strength: 'Forza',
  dexterity: 'Destrezza',
  vitality: 'Vitalità',
  special: 'Speciale',
  insight: 'Percezione',
};

function getVitaminTarget(item: ItemData): PhysicalAttributeKey | 'hp' | undefined {
  return item.vitaminAttribute ?? item.heldEffect?.vitaminAttribute;
}

function isVitaminItem(item: ItemData): boolean {
  return item.category === 'vitamin' || Boolean(getVitaminTarget(item));
}

export function ShopBagDialog({ open, onClose, data }: ShopBagDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const uiRole = useGameStore((s) => s.uiRole);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const applyVitaminOnPokemon = useGameStore((s) => s.applyVitaminOnPokemon);
  const craftLocalRecipe = useGameStore((s) => s.craftLocalRecipe);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const tradeRoomItem = useRoomStore((s) => s.tradeRoomItem);
  const tradeRoomMoney = useRoomStore((s) => s.tradeRoomMoney);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const applyRoomVitaminOnPokemon = useRoomStore((s) => s.applyRoomVitaminOnPokemon);

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;

  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);

  const [tab, setTab] = useState<'bag' | 'shop' | 'craft'>('bag');
  const [category, setCategory] = useState<ItemCategory | 'all'>('all');
  const [targetPokemonId, setTargetPokemonId] = useState<string>(
    team[0]?.instanceId ?? '',
  );
  const [expenseReason, setExpenseReason] = useState<string>(
    FREE_EXPENSE_PRESETS[0].labelIt,
  );
  const [expenseAmount, setExpenseAmount] = useState<number>(
    FREE_EXPENSE_PRESETS[0].defaultCost,
  );
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const [transferMoneyAmount, setTransferMoneyAmount] = useState<number>(100);
  const [transferItemId, setTransferItemId] = useState<string>('');
  const [transferItemQty, setTransferItemQty] = useState<number>(1);
  const [masterVitaminOverride, setMasterVitaminOverride] = useState(false);
  const [vitaminBusy, setVitaminBusy] = useState(false);
  const [craftingSuccessesByRecipe, setCraftingSuccessesByRecipe] = useState<
    Record<string, number | undefined>
  >({});
  const [craftingDiceByRecipe, setCraftingDiceByRecipe] = useState<
    Record<string, string>
  >({});
  const [craftMasterOverride, setCraftMasterOverride] = useState(false);
  const [notice, setNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const otherRoomPlayers = useMemo(() => {
    if (!isLive || !roomDoc) return [];
    return Object.values(roomDoc.players ?? {})
      .filter((p) => p.playerId !== roomPlayerId)
      .sort((a, b) => a.trainerName.localeCompare(b.trainerName, 'it'));
  }, [isLive, roomDoc, roomPlayerId]);

  const selectedPokemon = useMemo(
    () => team.find((p) => p.instanceId === targetPokemonId) ?? team[0] ?? null,
    [team, targetPokemonId],
  );

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  const allItems = useMemo(() => data?.items ?? [], [data?.items]);

  const bagItems = useMemo(() => {
    return allItems.filter((item) => {
      const qty = getInventoryCount(trainer, item.id);
      if (qty <= 0) return false;
      if (category !== 'all' && item.category !== category) return false;
      return true;
    });
  }, [allItems, trainer, category]);

  const shopItems = useMemo(() => {
    return allItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      return uiRole === 'master' ? true : item.price !== null;
    });
  }, [allItems, category, uiRole]);

  const handleBuy = (item: ItemData, qty = 1) => {
    const res = buyItem(trainer, item, qty);
    if (res.ok) {
      updateTrainer({
        money: res.updatedTrainer.money,
        inventory: res.updatedTrainer.inventory,
      });
    }
    setNotice({ ok: res.ok, text: res.messageIt });
  };

  const handleSell = (item: ItemData, qty = 1) => {
    const res = sellItem(trainer, item, qty);
    if (res.ok) {
      updateTrainer({
        money: res.updatedTrainer.money,
        inventory: res.updatedTrainer.inventory,
      });
    }
    setNotice({ ok: res.ok, text: res.messageIt });
  };

  const handleMasterGrant = (item: ItemData) => {
    const next = adjustInventory(trainer, item.id, 1);
    updateTrainer({ inventory: next.inventory });
    setNotice({
      ok: true,
      text: `+1 ${item.nameIt} aggiunto allo Zaino (Master).`,
    });
  };

  const handleUseOnPokemon = async (item: ItemData) => {
    if (!selectedPokemon || !data) return;
    const sp = data.speciesMap[selectedPokemon.speciesId];
    if (!sp) return;

    if (isVitaminItem(item)) {
      if (vitaminBusy) return;
      const allowOverride = uiRole === 'master' && masterVitaminOverride;
      if (isLive) {
        setVitaminBusy(true);
        try {
          const res = await applyRoomVitaminOnPokemon({
            targetPlayerId: roomPlayerId,
            pokemonId: selectedPokemon.instanceId,
            item,
            species: sp,
            defenseMode: activeDefenseMode,
            allowMasterOverride: allowOverride,
            consumeFromBag: true,
          });
          setNotice({ ok: res.ok, text: res.messageIt });
        } finally {
          setVitaminBusy(false);
        }
      } else {
        const res = applyVitaminOnPokemon({
          pokemonId: selectedPokemon.instanceId,
          item,
          species: sp,
          allowMasterOverride: allowOverride,
          consumeFromBag: true,
        });
        setNotice({ ok: res.ok, text: res.messageIt });
      }
      return;
    }

    if (isEquippableHeldItem(item) && !item.healHp && !item.curesStatuses) {
      const prevHeld = selectedPokemon.heldItem;
      let nextTrainer = adjustInventory(trainer, item.id, -1);
      if (prevHeld) {
        nextTrainer = adjustInventory(nextTrainer, prevHeld, 1);
      }
      updateTrainer({ inventory: nextTrainer.inventory });
      updatePokemon(selectedPokemon.instanceId, { heldItem: item.id });
      setNotice({
        ok: true,
        text: `${item.nameIt} equipaggiato su ${selectedPokemon.nickname}.`,
      });
      return;
    }

    if (item.category === 'tm') {
      const res = applyTmItemToPokemon(trainer, selectedPokemon, item);
      if (res.ok) {
        updateTrainer({ inventory: res.updatedTrainer.inventory });
        updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
        const msg = res.summaryIt ?? `${selectedPokemon.nickname} impara da ${item.nameIt}!`;
        if (isLive) {
          void appendRoomLog('info', msg);
        } else {
          appendCombatLog('info', msg);
        }
        setNotice({ ok: true, text: msg });
      } else {
        setNotice({ ok: false, text: res.errorIt ?? 'Impossibile usare questa MT.' });
      }
      return;
    }

    const res = applyItemToPokemon(
      trainer,
      selectedPokemon,
      sp,
      item,
      activeDefenseMode,
      { inBattle: false, consumeFromBag: true },
    );
    if (res.ok) {
      updateTrainer({ inventory: res.updatedTrainer.inventory });
      updatePokemon(selectedPokemon.instanceId, res.updatedPokemon);
      if (isLive) {
        void appendRoomLog('info', res.messageIt);
      } else {
        appendCombatLog('info', res.messageIt);
      }
    }
    setNotice({ ok: res.ok, text: res.messageIt });
  };

  const handleFreeExpense = (e?: React.FormEvent) => {
    e?.preventDefault();
    const res = spendFreeMoney(trainer, expenseAmount, expenseReason);
    if (res.ok) {
      updateTrainer({ money: res.updatedTrainer.money });
      const logMsg = `🧾 ${trainer.name}: ${res.messageIt}`;
      if (isLive) void appendRoomLog('info', logMsg);
      else appendCombatLog('info', logMsg);
    }
    setNotice({ ok: res.ok, text: res.messageIt });
  };

  const ownedBagItemsAll = useMemo(
    () => allItems.filter((it) => getInventoryCount(trainer, it.id) > 0),
    [allItems, trainer],
  );

  const effectiveTransferTarget =
    otherRoomPlayers.find((p) => p.playerId === transferTargetId) ??
    otherRoomPlayers[0] ??
    null;

  const effectiveTransferItem =
    ownedBagItemsAll.find((it) => it.id === transferItemId) ??
    ownedBagItemsAll[0] ??
    null;

  const handleQuickMoneyTransfer = async () => {
    if (!effectiveTransferTarget) return;
    const res = await tradeRoomMoney(
      roomPlayerId,
      effectiveTransferTarget.playerId,
      transferMoneyAmount,
    );
    if (res.ok) {
      const msg = `💸 ${trainer.name} trasferisce ₽${transferMoneyAmount.toLocaleString('it-IT')} a ${effectiveTransferTarget.trainerName}.`;
      void appendRoomLog('info', msg);
      setNotice({ ok: true, text: msg });
    } else {
      setNotice({
        ok: false,
        text: res.errorIt ?? 'Trasferimento Pokédollari fallito.',
      });
    }
  };

  const handleQuickItemTransfer = async () => {
    if (!effectiveTransferTarget || !effectiveTransferItem) return;
    const res = await tradeRoomItem(
      roomPlayerId,
      effectiveTransferTarget.playerId,
      effectiveTransferItem.id,
      transferItemQty,
    );
    if (res.ok) {
      const msg = `🎒 ${trainer.name} trasferisce ${transferItemQty}× ${effectiveTransferItem.nameIt} a ${effectiveTransferTarget.trainerName}.`;
      void appendRoomLog('info', msg);
      setNotice({ ok: true, text: msg });
    } else {
      setNotice({
        ok: false,
        text: res.errorIt ?? 'Trasferimento oggetto fallito.',
      });
    }
  };

  const canOverrideCraft = !isLive || uiRole === 'master';

  const handleRollCraftCheck = (recipeId: string, skillLabelIt: string) => {
    const lower = skillLabelIt.toLowerCase();
    const skillVal = lower.includes('medicina')
      ? trainer.skills?.medicine ?? 0
      : lower.includes('natura')
        ? trainer.skills?.nature ?? 0
        : trainer.skills?.crafts ?? 0;
    const baseAttr = trainer.socialAttributes?.clever ?? trainer.insight ?? 1;
    const pool = Math.max(2, baseAttr + skillVal);
    const rolled = rollDicePool(pool);
    setCraftingSuccessesByRecipe((prev) => ({
      ...prev,
      [recipeId]: rolled.successes,
    }));
    setCraftingDiceByRecipe((prev) => ({
      ...prev,
      [recipeId]: `${pool}d6 → [${rolled.dice.join(', ')}] = ${rolled.successes} succ.`,
    }));
  };

  const handleCraftRecipe = (recipeId: string) => {
    const successes = craftingSuccessesByRecipe[recipeId];
    const allowOverride = canOverrideCraft && craftMasterOverride;
    if (isLive) {
      const res = executeCraftingRecipe({
        trainer,
        recipeId,
        craftingSuccesses: successes,
        allowMasterOverride: allowOverride,
      });
      if (res.ok) {
        updateTrainer({
          money: res.trainer.money,
          inventory: res.trainer.inventory,
        });
        const logText = `🛠️ ${trainer.name}: ${res.summaryIt}`;
        void appendRoomLog('info', logText);
      }
      setNotice({ ok: res.ok, text: res.summaryIt });
      return;
    }

    const res = craftLocalRecipe(recipeId, successes, allowOverride);
    if (res.ok) {
      appendCombatLog('info', `🛠️ ${trainer.name}: ${res.summaryIt}`);
    }
    setNotice({ ok: res.ok, text: res.summaryIt });
  };

  const isUsableItem = (item: ItemData) =>
    Boolean(
      item.healHp ||
        item.healFull ||
        item.revive ||
        item.curesStatuses ||
        item.curesLethal ||
        item.happinessDelta ||
        item.grantsGigamax ||
        item.id === 'funghi-dynamax' ||
        isVitaminItem(item) ||
        isEquippableHeldItem(item) ||
        item.category === 'held' ||
        item.category === 'tm',
    );

  const selectedSpecies =
    selectedPokemon && data ? data.speciesMap[selectedPokemon.speciesId] : null;
  const selectedVitaminsUsed = selectedPokemon
    ? getTotalVitaminsUsed(selectedPokemon)
    : 0;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="max-h-[92dvh] w-[min(96vw,52rem)] overflow-y-auto"
    >
      <div className="sticky top-0 z-10 border-b border-[#283142] bg-[#1c222e]">
        <div className="flex items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-3">
            <ShoppingBag className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <h2 id={titleId} className="text-lg font-bold text-slate-100">
              Zaino &amp; Pokémarket
            </h2>
            <span className="font-mono-num inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-200">
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              ₽{trainer.money.toLocaleString('it-IT')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Zaino e Pokémarket"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#262f40] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 border-t border-[#283142] bg-[#151922] p-1.5">
          <button
            type="button"
            onClick={() => setTab('bag')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'bag'
                ? 'bg-[#e5484d] text-white'
                : 'text-slate-300 hover:bg-[#1c222e]'
            }`}
          >
            <Backpack className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Zaino</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('shop')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'shop'
                ? 'bg-[#e5484d] text-white'
                : 'text-slate-300 hover:bg-[#1c222e]'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pokémarket</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('craft')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'craft'
                ? 'bg-[#e5484d] text-white'
                : 'text-slate-300 hover:bg-[#1c222e]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Crafting</span>
          </button>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Spesa Libera / Servizio (Locanda, Traghetto, Cura, Rifornimenti) */}
        <form
          onSubmit={handleFreeExpense}
          className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
              <Coins className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Spesa Libera / Servizio
            </span>
            <div className="flex flex-wrap gap-1">
              {FREE_EXPENSE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setExpenseReason(preset.labelIt);
                    setExpenseAmount(preset.defaultCost);
                  }}
                  className="rounded border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] text-slate-300 hover:bg-[#1c222e]"
                >
                  {preset.labelIt} (₽{preset.defaultCost})
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={expenseReason}
              onChange={(e) => setExpenseReason(e.target.value)}
              placeholder="Causale (es. Locanda, Traghetto, Riparazione...)"
              aria-label="Causale spesa libera"
              className="min-w-40 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
            />
            <input
              type="number"
              min={1}
              step={50}
              value={expenseAmount}
              onChange={(e) =>
                setExpenseAmount(Math.max(1, Math.trunc(Number(e.target.value) || 1)))
              }
              aria-label="Importo spesa libera in Pokédollari"
              className="font-mono-num w-24 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={trainer.money < expenseAmount || expenseAmount <= 0}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Paga ₽{expenseAmount}
            </button>
          </div>
        </form>

        {/* Trasferimento Rapido in Stanza Live (₽ & qty Oggetti) */}
        {isLive && otherRoomPlayers.length > 0 && effectiveTransferTarget && (
          <div className="space-y-2 rounded-xl border border-sky-500/30 bg-[#10141c] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-sky-200">
                <ArrowRightLeft className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                Trasferimento Rapido nella Stanza Live
              </span>
              <div className="flex items-center gap-1.5">
                <label htmlFor="bag-transfer-target" className="text-slate-400">
                  Invia a:
                </label>
                <select
                  id="bag-transfer-target"
                  value={effectiveTransferTarget.playerId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                >
                  {otherRoomPlayers.map((p) => (
                    <option key={p.playerId} value={p.playerId}>
                      {p.trainerName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  step={50}
                  value={transferMoneyAmount}
                  onChange={(e) =>
                    setTransferMoneyAmount(
                      Math.max(1, Math.trunc(Number(e.target.value) || 1)),
                    )
                  }
                  aria-label="Pokédollari da inviare"
                  className="font-mono-num min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1 text-xs text-slate-100"
                />
                <button
                  type="button"
                  disabled={trainer.money < transferMoneyAmount}
                  onClick={() => void handleQuickMoneyTransfer()}
                  className="rounded-lg bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
                >
                  Invia ₽{transferMoneyAmount}
                </button>
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Oggetto dello Zaino da inviare"
                  value={effectiveTransferItem?.id ?? ''}
                  disabled={ownedBagItemsAll.length === 0}
                  onChange={(e) => setTransferItemId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100 disabled:opacity-40"
                >
                  {ownedBagItemsAll.length === 0 ? (
                    <option value="">Zaino vuoto</option>
                  ) : (
                    ownedBagItemsAll.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.nameIt} (×{getInventoryCount(trainer, it.id)})
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={transferItemQty}
                  onChange={(e) =>
                    setTransferItemQty(
                      Math.max(
                        1,
                        Math.min(99, Math.trunc(Number(e.target.value) || 1)),
                      ),
                    )
                  }
                  aria-label="Quantità oggetto da inviare"
                  className="font-mono-num w-14 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                />
                <button
                  type="button"
                  disabled={
                    !effectiveTransferItem ||
                    getInventoryCount(trainer, effectiveTransferItem.id) <
                      transferItemQty
                  }
                  onClick={() => void handleQuickItemTransfer()}
                  className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  Invia ×{transferItemQty}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Category pills */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                category === c.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-[#303a4f] bg-[#10141c] text-slate-300 hover:bg-[#1c222e]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {notice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              notice.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-red-500/40 bg-red-500/10 text-red-200'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {tab === 'bag' && (
          <div className="space-y-3">
            {team.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#283142] bg-[#10141c] px-3 py-2 text-xs">
                <label
                  htmlFor="bag-target-pkmn"
                  className="font-semibold text-slate-300"
                >
                  Usa / Equipaggia su:
                </label>
                <select
                  id="bag-target-pkmn"
                  value={selectedPokemon?.instanceId ?? ''}
                  onChange={(e) => setTargetPokemonId(e.target.value)}
                  className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1 text-xs text-slate-100"
                >
                  {team.map((p) => (
                    <option key={p.instanceId} value={p.instanceId}>
                      {p.nickname} (PS {p.currentHp})
                    </option>
                  ))}
                </select>
                {selectedPokemon && (
                  <span
                    className={`font-mono-num rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      selectedVitaminsUsed >= MAX_TOTAL_VITAMINS_PER_POKEMON
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    }`}
                  >
                    💊 Vitamine: {selectedVitaminsUsed}/{MAX_TOTAL_VITAMINS_PER_POKEMON}
                  </span>
                )}
                {uiRole === 'master' && (
                  <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] text-amber-200">
                    <input
                      type="checkbox"
                      checked={masterVitaminOverride}
                      onChange={(e) => setMasterVitaminOverride(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-amber-400"
                    />
                    <span>Override Master (ignora limite Vitamine)</span>
                  </label>
                )}
              </div>
            )}

            {bagItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] p-6 text-center text-sm text-slate-400">
                Nessun oggetto nello Zaino per questa categoria. Apri il{' '}
                <strong>Pokémarket</strong> per fare scorta!
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {bagItems.map((item) => {
                  const qty = getInventoryCount(trainer, item.id);
                  const sellPrice = getSellPrice(item);
                  const vitTarget = getVitaminTarget(item);
                  const isVit = isVitaminItem(item);
                  const isEquip =
                    isEquippableHeldItem(item) &&
                    !item.healHp &&
                    !item.curesStatuses;
                  let vitaminHint: string | null = null;
                  let vitaminBlocked = false;
                  if (isVit && selectedPokemon && vitTarget) {
                    const label = VITAMIN_TARGET_LABELS_IT[vitTarget];
                    if (vitTarget === 'hp') {
                      const curBonus = selectedPokemon.vitaminHpBonus ?? 0;
                      vitaminHint = `Anteprima: +1 ${label} (${curBonus}/${MAX_VITAMIN_HP_BONUS} usati)`;
                      vitaminBlocked =
                        selectedVitaminsUsed >= MAX_TOTAL_VITAMINS_PER_POKEMON ||
                        curBonus >= MAX_VITAMIN_HP_BONUS;
                    } else {
                      const curBoost = selectedPokemon.vitaminBoosts?.[vitTarget] ?? 0;
                      const curVal = selectedPokemon.attributes[vitTarget];
                      const maxVal = selectedSpecies
                        ? getEffectiveAttributeMax(
                            selectedSpecies,
                            selectedPokemon.rank,
                            vitTarget,
                          )
                        : curVal + 1;
                      vitaminHint = `Anteprima: +1 ${label} (${curVal}→${curVal + 1}/${maxVal} • ${curBoost}/${MAX_VITAMIN_BOOST_PER_ATTRIBUTE})`;
                      vitaminBlocked =
                        selectedVitaminsUsed >= MAX_TOTAL_VITAMINS_PER_POKEMON ||
                        curBoost >= MAX_VITAMIN_BOOST_PER_ATTRIBUTE ||
                        curVal >= maxVal;
                    }
                  }
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-100">
                            {item.nameIt}
                          </span>
                          <span className="font-mono-num rounded bg-[#1c222e] px-2 py-0.5 text-xs font-bold text-amber-300">
                            ×{qty}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {ITEM_CATEGORY_LABELS_IT[item.category]} •{' '}
                          {item.effectIt}
                        </p>
                        {vitaminHint && (
                          <p
                            className={`mt-1 text-[11px] font-medium ${
                              vitaminBlocked && !(uiRole === 'master' && masterVitaminOverride)
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            💊 {vitaminHint}
                            {vitaminBlocked && !(uiRole === 'master' && masterVitaminOverride)
                              ? ' • Limite raggiunto'
                              : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedPokemon && isUsableItem(item) && (
                          <button
                            type="button"
                            disabled={isVit && vitaminBusy}
                            onClick={() => void handleUseOnPokemon(item)}
                            className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                          >
                            {isVit
                              ? 'Somministra'
                              : isEquip
                                ? 'Equipaggia'
                                : 'Usa'}
                          </button>
                        )}
                        {sellPrice > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSell(item, 1)}
                            className="rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-[#262f40]"
                          >
                            Vendi (+₽{sellPrice})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'shop' && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {shopItems.map((item) => {
              const owned = getInventoryCount(trainer, item.id);
              const canAfford =
                item.price !== null && trainer.money >= item.price;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-100">
                        {item.nameIt}
                      </span>
                      <span className="font-mono-num text-xs font-bold text-amber-300">
                        {item.price !== null
                          ? `₽${item.price}`
                          : (item.rarity ?? 'Raro')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-300">
                      {item.effectIt}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      In Zaino: {owned}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.price !== null ? (
                      <>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => handleBuy(item, 1)}
                          className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Compra ×1
                        </button>
                        <button
                          type="button"
                          disabled={trainer.money < item.price * 5}
                          onClick={() => handleBuy(item, 5)}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ×5
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-purple-300">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Solo Loot / Master
                      </span>
                    )}
                    {uiRole === 'master' && (
                      <button
                        type="button"
                        onClick={() => handleMasterGrant(item)}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Master +1
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'craft' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
              <div>
                <h3 className="flex items-center gap-1.5 font-bold text-slate-100">
                  <Wrench className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  Crafting Rapido (Corebook 3.0 ITA)
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Crea Poké Ball, Pozioni e Razioni usando materiali e prove di
                  abilità.
                </p>
              </div>
              {canOverrideCraft && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                  <input
                    type="checkbox"
                    checked={craftMasterOverride}
                    onChange={(e) => setCraftMasterOverride(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>Override Master</span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {CRAFTING_RECIPES.map((recipe) => {
                const check = canCraftRecipe(
                  trainer.inventory,
                  trainer.money,
                  recipe.id,
                );
                const outputItem = data?.itemsMap[recipe.outputItemId];
                const successes = craftingSuccessesByRecipe[recipe.id];
                const lastRollText = craftingDiceByRecipe[recipe.id];
                const moneyOk = trainer.money >= recipe.pokedollarCost;
                const allowOverride = canOverrideCraft && craftMasterOverride;
                const checkFailed =
                  typeof successes === 'number' &&
                  successes < recipe.difficulty &&
                  !allowOverride;
                const canClickCreate =
                  allowOverride || (check.ok && !checkFailed);

                return (
                  <div
                    key={recipe.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-100">
                            {recipe.nameIt}
                          </h4>
                          <span className="text-[11px] text-sky-300">
                            Output: {recipe.outputQuantity}×{' '}
                            {outputItem?.nameIt ?? recipe.outputItemId}
                          </span>
                        </div>
                        <span
                          className={`font-mono-num rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            moneyOk
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                              : 'border-red-500/40 bg-red-500/15 text-red-200'
                          }`}
                        >
                          ₽{recipe.pokedollarCost}
                        </span>
                      </div>

                      <p className="text-[11px] leading-relaxed text-slate-400">
                        {recipe.descriptionIt}
                      </p>

                      {recipe.ingredients.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {recipe.ingredients.map((ing) => {
                            const have = getInventoryCount(trainer, ing.itemId);
                            const ok = have >= ing.quantity;
                            const ingName =
                              data?.itemsMap[ing.itemId]?.nameIt ?? ing.itemId;
                            return (
                              <span
                                key={ing.itemId}
                                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                                  ok
                                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                                    : 'border-red-500/35 bg-red-500/10 text-red-200'
                                }`}
                              >
                                {ingName}: {have}/{ing.quantity}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-[10px] font-medium text-emerald-300/90">
                          Nessun ingrediente extra richiesto.
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 border-t border-[#283142]/70 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-300">
                          Prova: <strong className="text-slate-100">{recipe.skillLabelIt}</strong>{' '}
                          (Diff. {recipe.difficulty})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleRollCraftCheck(recipe.id, recipe.skillLabelIt)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                        >
                          <Dices className="h-3 w-3" aria-hidden="true" />
                          Tira Prova
                        </button>
                      </div>

                      {lastRollText && (
                        <p className="font-mono-num rounded bg-[#151922] px-2 py-1 text-[10px] text-sky-200">
                          {lastRollText}
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span>Successi:</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={successes ?? ''}
                            placeholder="opz."
                            onChange={(e) => {
                              const raw = e.target.value;
                              setCraftingSuccessesByRecipe((prev) => ({
                                ...prev,
                                [recipe.id]:
                                  raw === '' ? undefined : Math.max(0, Number(raw) || 0),
                              }));
                            }}
                            aria-label={`Successi prova per ${recipe.nameIt}`}
                            className="font-mono-num w-14 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => handleCraftRecipe(recipe.id)}
                          disabled={!canClickCreate}
                          className={`ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                            canClickCreate
                              ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                              : 'cursor-not-allowed border border-[#303a4f] bg-[#1c222e] text-slate-500'
                          }`}
                        >
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Crea</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
