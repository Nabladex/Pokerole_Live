import { useId, useMemo, useRef, useState } from 'react';
import { CheckboxField } from './ui/CheckboxField';
import { useModalDialog } from './ui/useModalDialog';
import { resolveCraftingSkillKey } from './shopBagHelpers';
import {
  ArrowRightLeft,
  Backpack,
  ChevronDown,
  Coins,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  CRAFTING_RECIPES,
  FREE_EXPENSE_PRESETS,
  MAX_RARE_CANDY_PER_POKEMON,
  MAX_TOTAL_VITAMINS_PER_POKEMON,
  MAX_VITAMIN_BOOST_PER_ATTRIBUTE,
  adjustInventory,
  applyTmItemToPokemon,
  buyItem,
  calculateDerivedStats,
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
  type RareCandyTargetAttribute,
} from '../engine';
import {
  MULTI_DOSE_POTION_UNITS,
  applyItemToPokemon,
  getOpenPotionUnits,
  hasUsableItemStock,
  isConsumableItem,
} from '../engine/items';
import {
  getLocalizedAttributeLabel,
  getLocalizedItemCategoryLabel,
  getLocalizedStatusLabel,
  getLocalizedVitaminTargetLabel,
  useI18n,
} from '../i18n';
import {
  isEquippableHeldItem,
  syncPokemonHeldItem,
} from '../engine/heldItems';
import type { GameData } from '../hooks/useGameData';
import {
  applyVitaminOnPokemon,
  craftLocalRecipe,
} from '../store/actions/progressionActions';
import {
  applyTrainerItemToPokemon,
  useGameStore,
} from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ItemCategory,
  ItemData,
  PhysicalAttributeKey,
  PokemonInstance,
  VitaminTarget,
} from '../types';
import {
  D6SuccessIcon,
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
} from './icons';

import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './shopEvents';

export { SHOP_OPEN_EVENT, type ShopOpenEventDetail };

interface ShopBagDialogProps {
  open: boolean;
  onClose: () => void;
  data: GameData | null;
  initialTab?: 'bag' | 'shop' | 'craft';
  initialCategory?: ItemCategory | 'all';
  shopContextTitle?: string | null;
  openToken?: number;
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

const RARE_CANDY_ATTR_OPTIONS: ReadonlyArray<{
  key: RareCandyTargetAttribute;
  label: string;
}> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
];

function isPhysicalAttrKey(
  key: RareCandyTargetAttribute,
): key is PhysicalAttributeKey {
  return (
    key === 'strength' ||
    key === 'dexterity' ||
    key === 'vitality' ||
    key === 'special' ||
    key === 'insight'
  );
}

function getRareCandyAttrValue(
  pokemon: PokemonInstance,
  key: RareCandyTargetAttribute,
): number {
  return isPhysicalAttrKey(key)
    ? (pokemon.attributes[key] ?? 1)
    : (pokemon.socialAttributes?.[key] ?? 1);
}

function isRareCandyItem(item: ItemData): boolean {
  return Boolean(item.isRareCandy || item.id === 'caramella-rara');
}

function getVitaminTarget(item: ItemData): VitaminTarget | undefined {
  return item.vitaminAttribute ?? item.heldEffect?.vitaminAttribute;
}

function isVitaminItem(item: ItemData): boolean {
  return (
    item.category === 'vitamin' ||
    isRareCandyItem(item) ||
    Boolean(getVitaminTarget(item))
  );
}

const MAX_MONEY_AMOUNT = 99_999_999;

function clampInt(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(parsed)));
}

function ItemCategoryBadgeIcon({
  category,
  size = 13,
}: {
  category: ItemCategory | 'all';
  size?: number;
}) {
  switch (category) {
    case 'pokeball':
      return (
        <PokeballIcon
          size={size}
          className="shrink-0 text-[var(--pr-accent-crimson-text)]"
        />
      );
    case 'healing':
    case 'drink':
    case 'care':
      return (
        <HpHeartIcon
          size={size}
          className="shrink-0 text-[var(--pr-accent-emerald)]"
        />
      );
    case 'status':
      return (
        <StatusIcon
          status="poison"
          size={size}
          className="shrink-0 text-[var(--pr-accent-violet)]"
        />
      );
    default:
      return null;
  }
}

export function ShopBagDialog({
  open,
  onClose: onCloseProp,
  data,
  initialTab,
  initialCategory,
  shopContextTitle,
  openToken,
}: ShopBagDialogProps) {
  const { lang } = useI18n();
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp });
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const selectedTeamId = useGameStore((s) => s.selectedTeamId);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const uiRole = useGameStore((s) => s.uiRole);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const replacePokemon = useGameStore((s) => s.replacePokemon);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const tradeRoomItem = useRoomStore((s) => s.tradeRoomItem);
  const tradeRoomMoney = useRoomStore((s) => s.tradeRoomMoney);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const applyRoomVitaminOnPokemon = useRoomStore((s) => s.applyRoomVitaminOnPokemon);

  const isRoomActive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isLive = Boolean(isRoomActive && hasRoomDoc);
  const isMaster = isRoomActive ? roomRole === 'master' : uiRole === 'master';
  const activeDefenseMode =
    isLive && roomDefenseMode ? roomDefenseMode : defenseMode;

  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);

  const resolveDefaultTargetPokemonId = () => {
    if (selectedTeamId && team.some((p) => p.instanceId === selectedTeamId)) {
      return selectedTeamId;
    }
    return team[0]?.instanceId ?? '';
  };

  const [tab, setTab] = useState<'bag' | 'shop' | 'craft'>(initialTab ?? 'bag');
  const [category, setCategory] = useState<ItemCategory | 'all'>(
    initialCategory ?? 'all',
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showFreeExpense, setShowFreeExpense] = useState<boolean>(false);
  const [showQuickTransfer, setShowQuickTransfer] = useState<boolean>(false);
  const [masterConsumableOverride, setMasterConsumableOverride] =
    useState(false);
  const [targetPokemonId, setTargetPokemonId] = useState<string>(
    resolveDefaultTargetPokemonId,
  );
  const [lastOpenToken, setLastOpenToken] = useState<number | undefined>(
    openToken,
  );
  const [wasOpen, setWasOpen] = useState<boolean>(open);
  if (open && !wasOpen) {
    setWasOpen(true);
    setTargetPokemonId(resolveDefaultTargetPokemonId());
    setShowFreeExpense(false);
    setShowQuickTransfer(false);
    setMasterConsumableOverride(false);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }
  if (open && openToken !== undefined && openToken !== lastOpenToken) {
    setLastOpenToken(openToken);
    if (initialTab) setTab(initialTab);
    if (initialCategory) setCategory(initialCategory);
    setTargetPokemonId(resolveDefaultTargetPokemonId());
    setShowFreeExpense(false);
    setShowQuickTransfer(false);
    setMasterConsumableOverride(false);
  }
  const defaultExpensePreset = FREE_EXPENSE_PRESETS[0];
  const [expenseReason, setExpenseReason] = useState<string>(
    defaultExpensePreset?.labelIt ?? '',
  );
  const [expenseAmount, setExpenseAmount] = useState<number>(
    defaultExpensePreset?.defaultCost ?? 0,
  );
  const [expenseAmountDraft, setExpenseAmountDraft] = useState<string>(
    String(defaultExpensePreset?.defaultCost ?? 0),
  );
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const [transferMoneyAmount, setTransferMoneyAmount] = useState<number>(100);
  const [transferMoneyAmountDraft, setTransferMoneyAmountDraft] =
    useState<string>('100');
  const [transferItemId, setTransferItemId] = useState<string>('');
  const [transferItemQty, setTransferItemQty] = useState<number>(1);
  const [transferItemQtyDraft, setTransferItemQtyDraft] = useState<string>('1');
  const [transferBusy, setTransferBusy] = useState(false);
  const transferBusyRef = useRef(false);
  const [vitaminBusy, setVitaminBusy] = useState(false);
  const [rareCandyAttr, setRareCandyAttr] =
    useState<RareCandyTargetAttribute>('strength');
  const [craftingSuccessesByRecipe, setCraftingSuccessesByRecipe] = useState<
    Record<string, number | undefined>
  >({});
  const [craftingSuccessesDraftByRecipe, setCraftingSuccessesDraftByRecipe] =
    useState<Record<string, string>>({});
  const [craftingDiceByRecipe, setCraftingDiceByRecipe] = useState<
    Record<string, string>
  >({});
  const [craftMasterOverride, setCraftMasterOverride] = useState(false);
  const [notice, setNotice] = useState<{
    ok: boolean;
    text: string;
    quickItemId?: string;
  } | null>(null);

  const otherRoomPlayers = useMemo(() => {
    if (!isLive || !roomPlayers) return [];
    return Object.values(roomPlayers)
      .filter((p) => p.playerId !== roomPlayerId)
      .sort((a, b) => a.trainerName.localeCompare(b.trainerName, 'it'));
  }, [isLive, roomPlayers, roomPlayerId]);

  const selectedPokemon = useMemo(
    () => team.find((p) => p.instanceId === targetPokemonId) ?? team[0] ?? null,
    [team, targetPokemonId],
  );

  const allItems = useMemo(() => data?.items ?? [], [data?.items]);
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const bagItems = useMemo(() => {
    return allItems.filter((item) => {
      if (!hasUsableItemStock(trainer, item.id)) return false;
      if (category !== 'all' && item.category !== category) return false;
      if (
        normalizedSearchQuery &&
        !item.nameIt.toLowerCase().includes(normalizedSearchQuery) &&
        !item.effectIt.toLowerCase().includes(normalizedSearchQuery)
      ) {
        return false;
      }
      return true;
    });
  }, [allItems, trainer, category, normalizedSearchQuery]);

  const shopItems = useMemo(() => {
    return allItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!(isMaster ? true : item.price !== null)) return false;
      if (
        normalizedSearchQuery &&
        !item.nameIt.toLowerCase().includes(normalizedSearchQuery) &&
        !item.effectIt.toLowerCase().includes(normalizedSearchQuery)
      ) {
        return false;
      }
      return true;
    });
  }, [allItems, category, isMaster, normalizedSearchQuery]);

  const canApplyItemToSelectedPokemon = (item: ItemData): boolean => {
    if (!selectedPokemon) return false;
    const canConsume = isConsumableItem(item);
    const canEquip =
      isEquippableHeldItem(item) &&
      !isVitaminItem(item) &&
      item.category !== 'tm';
    return canConsume || canEquip;
  };

  const handleBuy = (item: ItemData, qty = 1) => {
    const res = buyItem(trainer, item, qty);
    if (res.ok) {
      updateTrainer({
        money: res.updatedTrainer.money,
        inventory: res.updatedTrainer.inventory,
      });
    }
    setNotice({
      ok: res.ok,
      text: res.messageIt,
      ...(res.ok && canApplyItemToSelectedPokemon(item)
        ? { quickItemId: item.id }
        : {}),
    });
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
    if (!isMaster) return;
    const next = adjustInventory(trainer, item.id, 1);
    updateTrainer({ inventory: next.inventory });
    setNotice({
      ok: true,
      text: `+1 ${item.nameIt} aggiunto allo Zaino (Master).`,
      ...(canApplyItemToSelectedPokemon(item)
        ? { quickItemId: item.id }
        : {}),
    });
  };

  const handleUnequipHeldItem = () => {
    if (!selectedPokemon || !selectedPokemon.heldItem) return;
    const res = syncPokemonHeldItem(trainer, selectedPokemon, undefined, {
      itemsMap: data?.itemsMap,
    });
    if (res.ok) {
      if (res.inventoryChanged) {
        updateTrainer({ inventory: res.updatedTrainer.inventory });
      }
      updatePokemon(selectedPokemon.instanceId, { heldItem: res.nextHeldItem });
    }
    setNotice({ ok: res.ok, text: res.messageIt });
  };

  const handleUseOnPokemon = async (
    item: ItemData,
    actionMode?: 'use' | 'equip',
  ) => {
    if (!selectedPokemon || !data) return;
    const sp = data.speciesMap[selectedPokemon.speciesId];
    if (!sp) return;

    const canEquip =
      isEquippableHeldItem(item) &&
      !isVitaminItem(item) &&
      item.category !== 'tm';
    const shouldEquip =
      actionMode === 'equip'
        ? canEquip
        : actionMode === 'use'
          ? false
          : canEquip && !isConsumableItem(item);

    if (shouldEquip) {
      const res = syncPokemonHeldItem(trainer, selectedPokemon, item.id, {
        itemsMap: data.itemsMap,
      });
      if (res.ok) {
        if (res.inventoryChanged) {
          updateTrainer({ inventory: res.updatedTrainer.inventory });
        }
        updatePokemon(selectedPokemon.instanceId, {
          heldItem: res.nextHeldItem,
        });
      }
      setNotice({ ok: res.ok, text: res.messageIt });
      return;
    }

    if (isVitaminItem(item)) {
      if (vitaminBusy) return;
      const allowOverride = isMaster && masterConsumableOverride;
      const targetAttribute = isRareCandyItem(item) ? rareCandyAttr : undefined;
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
            ...(targetAttribute ? { targetAttribute } : {}),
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
          ...(targetAttribute ? { targetAttribute } : {}),
        });
        setNotice({ ok: res.ok, text: res.messageIt });
      }
      return;
    }

    if (item.category === 'tm') {
      const res = applyTmItemToPokemon(trainer, selectedPokemon, item);
      if (res.ok) {
        updateTrainer({ inventory: res.updatedTrainer.inventory });
        replacePokemon(selectedPokemon.instanceId, res.updatedPokemon);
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

    const res = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: selectedPokemon,
      species: sp,
      item,
      defenseMode: activeDefenseMode,
      inBattle: false,
      consumeFromBag: true,
      allowMasterOverride: isMaster && masterConsumableOverride,
      commitPokemon: true,
    });
    const displayText =
      res.ok && res.warningIt && !res.messageIt.includes(res.warningIt)
        ? `${res.messageIt} • ${res.warningIt}`
        : res.messageIt;
    if (res.ok) {
      if (isLive) {
        void appendRoomLog('info', displayText);
      } else {
        appendCombatLog('info', displayText);
      }
    }
    setNotice({ ok: res.ok, text: displayText });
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
    if (transferBusyRef.current) return;
    if (!effectiveTransferTarget) return;
    const safeAmount = clampInt(
      transferMoneyAmountDraft,
      1,
      MAX_MONEY_AMOUNT,
      transferMoneyAmount,
    );
    setTransferMoneyAmount(safeAmount);
    setTransferMoneyAmountDraft(String(safeAmount));
    transferBusyRef.current = true;
    setTransferBusy(true);
    try {
      const res = await tradeRoomMoney(
        roomPlayerId,
        effectiveTransferTarget.playerId,
        safeAmount,
      );
      if (res.ok) {
        const msg = `💸 ${trainer.name} trasferisce ₽${safeAmount.toLocaleString('it-IT')} a ${effectiveTransferTarget.trainerName}.`;
        void appendRoomLog('info', msg);
        setNotice({ ok: true, text: msg });
      } else {
        setNotice({
          ok: false,
          text: res.errorIt ?? 'Trasferimento Pokédollari fallito.',
        });
      }
    } finally {
      transferBusyRef.current = false;
      setTransferBusy(false);
    }
  };

  const handleQuickItemTransfer = async () => {
    if (transferBusyRef.current) return;
    if (!effectiveTransferTarget || !effectiveTransferItem) return;
    const safeQty = clampInt(transferItemQtyDraft, 1, 99, transferItemQty);
    setTransferItemQty(safeQty);
    setTransferItemQtyDraft(String(safeQty));
    transferBusyRef.current = true;
    setTransferBusy(true);
    try {
      const res = await tradeRoomItem(
        roomPlayerId,
        effectiveTransferTarget.playerId,
        effectiveTransferItem.id,
        safeQty,
      );
      if (res.ok) {
        const msg = `🎒 ${trainer.name} trasferisce ${safeQty}× ${effectiveTransferItem.nameIt} a ${effectiveTransferTarget.trainerName}.`;
        void appendRoomLog('info', msg);
        setNotice({ ok: true, text: msg });
      } else {
        setNotice({
          ok: false,
          text: res.errorIt ?? 'Trasferimento oggetto fallito.',
        });
      }
    } finally {
      transferBusyRef.current = false;
      setTransferBusy(false);
    }
  };

  const canOverrideCraft = !isRoomActive || isMaster;

  const handleRollCraftCheck = (recipeId: string) => {
    const skillKey = resolveCraftingSkillKey(recipeId);
    const skillVal = trainer.skills?.[skillKey] ?? 0;
    const baseAttr = trainer.socialAttributes?.clever ?? trainer.insight ?? 1;
    const pool = Math.max(2, baseAttr + skillVal);
    const rolled = rollDicePool(pool);
    const clampedSuccesses = Math.max(0, Math.min(20, Math.trunc(rolled.successes)));
    setCraftingSuccessesByRecipe((prev) => ({
      ...prev,
      [recipeId]: clampedSuccesses,
    }));
    setCraftingSuccessesDraftByRecipe((prev) => ({
      ...prev,
      [recipeId]: String(clampedSuccesses),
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

  const teamMaxHpById = useMemo(() => {
    const map: Record<string, number> = {};
    if (!data) return map;
    for (const pkmn of team) {
      const sp = data.speciesMap[pkmn.speciesId];
      if (!sp) continue;
      map[pkmn.instanceId] = calculateDerivedStats(
        pkmn,
        sp,
        activeDefenseMode,
        data.itemsMap,
      ).maxHp;
    }
    return map;
  }, [team, data, activeDefenseMode]);

  const selectedSpecies =
    selectedPokemon && data ? data.speciesMap[selectedPokemon.speciesId] : null;
  const selectedMaxHp = selectedPokemon
    ? teamMaxHpById[selectedPokemon.instanceId]
    : undefined;
  const selectedHeldItemLabel = selectedPokemon?.heldItem
    ? (data?.itemsMap[selectedPokemon.heldItem]?.nameIt ??
      selectedPokemon.heldItem)
    : null;
  const selectedVitaminsUsed = selectedPokemon
    ? getTotalVitaminsUsed(selectedPokemon)
    : 0;
  const quickNoticeItem =
    notice?.ok && notice.quickItemId && data
      ? data.itemsMap[notice.quickItemId]
      : undefined;
  const quickNoticeHasStock = quickNoticeItem
    ? getInventoryCount(trainer, quickNoticeItem.id) > 0
    : false;
  const quickNoticeCanConsume = Boolean(
    quickNoticeItem &&
      quickNoticeHasStock &&
      selectedPokemon &&
      isConsumableItem(quickNoticeItem),
  );
  const quickNoticeCanEquip = Boolean(
    quickNoticeItem &&
      quickNoticeHasStock &&
      selectedPokemon &&
      isEquippableHeldItem(quickNoticeItem) &&
      !isVitaminItem(quickNoticeItem) &&
      quickNoticeItem.category !== 'tm',
  );
  const canShowQuickTransfer = Boolean(
    isLive && otherRoomPlayers.length > 0 && effectiveTransferTarget,
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="pr-dialog max-h-[92dvh] w-[min(96vw,52rem)] max-w-[min(96vw,52rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="shrink-0 border-b border-[#232323] bg-[#3C3C3B] text-white">
        {/* Corebook 3.0 Gold / Crimson Header Ribbon */}
        <div
          className="h-[3px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #D99B26 0%, #B82525 55%, #1E6B40 100%)',
          }}
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <ShoppingBag
              className="h-5 w-5 shrink-0 text-[#4ADE80]"
              aria-hidden="true"
            />
            <span className="rounded-md bg-[#A84E7D] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
              Strumenti
            </span>
            <h2
              id={titleId}
              className="font-display text-base font-extrabold text-white sm:text-lg"
            >
              {shopContextTitle?.trim()
                ? `${shopContextTitle.trim()} • Zaino`
                : 'Zaino & Pokémarket'}
            </h2>
            <span className="font-mono-num inline-flex items-center gap-1 rounded-lg border border-[#D99B26]/60 bg-[#D99B26]/22 px-2.5 py-0.5 text-xs font-bold text-[#F9EAC7]">
              <Coins className="h-3.5 w-3.5 text-[#E8B13E]" aria-hidden="true" />
              ₽{trainer.money.toLocaleString('it-IT')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Zaino e Pokémarket"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 border-t border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1.5">
          <button
            type="button"
            onClick={() => setTab('bag')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              tab === 'bag'
                ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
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
                ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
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
                ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Crafting</span>
          </button>
        </div>

        {/* Sticky Target & Feedback Bar */}
        {((team.length > 0 && (tab === 'bag' || tab === 'shop')) || notice) && (
          <div className="space-y-1.5 border-t border-[var(--pr-border)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)] sm:px-4">
            {team.length > 0 && (tab === 'bag' || tab === 'shop') && (
              <div className="flex flex-wrap items-center gap-1.5">
                <label
                  htmlFor="bag-target-pkmn"
                  className="sr-only"
                >
                  Pokémon bersaglio per usa o equipaggia
                </label>
                <select
                  id="bag-target-pkmn"
                  value={selectedPokemon?.instanceId ?? ''}
                  onChange={(e) => setTargetPokemonId(e.target.value)}
                  className="pr-input min-w-0 max-w-[13rem] py-1 pl-2 pr-6 text-xs font-semibold"
                >
                  {team.map((p) => {
                    const maxHp = teamMaxHpById[p.instanceId];
                    const hpLabel =
                      maxHp !== undefined
                        ? `${p.currentHp}/${maxHp} PS`
                        : `PS ${p.currentHp}`;
                    return (
                      <option key={p.instanceId} value={p.instanceId}>
                        {p.nickname} ({hpLabel})
                      </option>
                    );
                  })}
                </select>
                {selectedPokemon && (
                  <>
                    <span className="font-mono-num inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-text)]">
                      <HpHeartIcon
                        size={11}
                        className="shrink-0 text-[var(--pr-accent-crimson-text)]"
                      />
                      <span>
                        {selectedPokemon.currentHp}/
                        {selectedMaxHp ?? selectedPokemon.currentHp}
                      </span>
                    </span>
                    {(selectedPokemon.statuses ?? []).map((st, idx) => (
                      <span
                        key={`${st.id}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]"
                      >
                        <StatusIcon
                          status={st.id}
                          size={11}
                          className="shrink-0"
                        />
                        <span>{getLocalizedStatusLabel(st.id, lang)}</span>
                      </span>
                    ))}
                    {selectedPokemon.heldItem && selectedHeldItemLabel ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] pl-2 pr-1 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-sky-text)]">
                        <span className="max-w-[9rem] truncate">
                          {selectedHeldItemLabel}
                        </span>
                        <button
                          type="button"
                          onClick={handleUnequipHeldItem}
                          className="pr-btn-compact rounded px-1.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)] underline-offset-2 hover:underline"
                        >
                          Rimuovi
                        </button>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--pr-text-muted)]">
                        Nessuno strumento
                      </span>
                    )}
                  </>
                )}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                  notice.ok
                    ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                }`}
              >
                <span className="min-w-0 flex-1">{notice.text}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {quickNoticeCanConsume && quickNoticeItem && (
                    <button
                      type="button"
                      disabled={isVitaminItem(quickNoticeItem) && vitaminBusy}
                      onClick={() => void handleUseOnPokemon(quickNoticeItem, 'use')}
                      className="pr-btn-compact rounded-md bg-[var(--pr-accent-emerald)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      Usa ora
                    </button>
                  )}
                  {quickNoticeCanEquip && quickNoticeItem && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUseOnPokemon(quickNoticeItem, 'equip')
                      }
                      className="pr-btn-compact rounded-md border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                    >
                      Equipaggia ora
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    aria-label="Chiudi notifica"
                    className="pr-btn-compact opacity-75 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5 sm:p-5">
        {/* Compact search (bag/shop) & collapsible secondary tool toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(tab === 'bag' || tab === 'shop') && (
            <div className="relative min-w-[11rem] flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca per nome o effetto..."
                aria-label="Cerca oggetti per nome o effetto"
                className="pr-input w-full py-1.5 pl-8 pr-7 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Cancella ricerca oggetti"
                  className="pr-btn-compact absolute right-1 top-1/2 -translate-y-1/2 rounded text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            aria-expanded={showFreeExpense}
            onClick={() => setShowFreeExpense((prev) => !prev)}
            className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              showFreeExpense
                ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Spesa Libera</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showFreeExpense ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
          {canShowQuickTransfer && (
            <button
              type="button"
              aria-expanded={showQuickTransfer}
              onClick={() => setShowQuickTransfer((prev) => !prev)}
              className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                showQuickTransfer
                  ? 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
              }`}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trasferisci</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  showQuickTransfer ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {/* Spesa Libera / Servizio (collapsible, closed by default) */}
        {showFreeExpense && (
          <form
            onSubmit={handleFreeExpense}
            className="pr-panel-inset space-y-2.5 p-3.5 text-xs"
          >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
              <Coins
                className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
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
                    setExpenseAmountDraft(String(preset.defaultCost));
                  }}
                  className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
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
              className="pr-input min-w-40 flex-1 py-1.5 text-xs"
            />
            <input
              type="number"
              min={1}
              max={MAX_MONEY_AMOUNT}
              step={50}
              value={expenseAmountDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setExpenseAmountDraft(raw);
                if (raw.trim() !== '') {
                  setExpenseAmount(
                    clampInt(raw, 1, MAX_MONEY_AMOUNT, expenseAmount),
                  );
                }
              }}
              onBlur={() => {
                const next = clampInt(
                  expenseAmountDraft,
                  1,
                  MAX_MONEY_AMOUNT,
                  1,
                );
                setExpenseAmount(next);
                setExpenseAmountDraft(String(next));
              }}
              aria-label="Importo spesa libera in Pokédollari"
              className="pr-input font-mono-num w-24 py-1.5 text-xs font-bold"
            />
            <button
              type="submit"
              disabled={trainer.money < expenseAmount || expenseAmount <= 0}
              className="rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Paga ₽{expenseAmount}
            </button>
          </div>
        </form>
        )}

        {/* Trasferimento Rapido in Stanza Live (collapsible, closed by default) */}
        {showQuickTransfer &&
          isLive &&
          otherRoomPlayers.length > 0 &&
          effectiveTransferTarget && (
          <div className="pr-panel-inset space-y-2.5 border-[var(--pr-accent-sky)]/45 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--pr-accent-sky)]">
                <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Trasferimento Rapido nella Stanza Live
              </span>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="bag-transfer-target"
                  className="text-[var(--pr-text-muted)]"
                >
                  Invia a:
                </label>
                <select
                  id="bag-transfer-target"
                  value={effectiveTransferTarget.playerId}
                  disabled={transferBusy}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="pr-input w-auto px-2 py-1 text-xs disabled:opacity-40"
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
                  max={MAX_MONEY_AMOUNT}
                  step={50}
                  value={transferMoneyAmountDraft}
                  disabled={transferBusy}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setTransferMoneyAmountDraft(raw);
                    if (raw.trim() !== '') {
                      setTransferMoneyAmount(
                        clampInt(
                          raw,
                          1,
                          MAX_MONEY_AMOUNT,
                          transferMoneyAmount,
                        ),
                      );
                    }
                  }}
                  onBlur={() => {
                    const next = clampInt(
                      transferMoneyAmountDraft,
                      1,
                      MAX_MONEY_AMOUNT,
                      1,
                    );
                    setTransferMoneyAmount(next);
                    setTransferMoneyAmountDraft(String(next));
                  }}
                  aria-label="Pokédollari da inviare"
                  className="pr-input font-mono-num min-w-0 flex-1 py-1 text-xs disabled:opacity-40"
                />
                <button
                  type="button"
                  disabled={transferBusy || trainer.money < transferMoneyAmount}
                  onClick={() => void handleQuickMoneyTransfer()}
                  className="pr-btn-compact shrink-0 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
                >
                  {transferBusy ? 'Invio...' : `Invia ₽${transferMoneyAmount}`}
                </button>
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Oggetto dello Zaino da inviare"
                  value={effectiveTransferItem?.id ?? ''}
                  disabled={transferBusy || ownedBagItemsAll.length === 0}
                  onChange={(e) => setTransferItemId(e.target.value)}
                  className="pr-input min-w-0 flex-1 px-2 py-1 text-xs disabled:opacity-40"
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
                  value={transferItemQtyDraft}
                  disabled={transferBusy}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setTransferItemQtyDraft(raw);
                    if (raw.trim() !== '') {
                      setTransferItemQty(
                        clampInt(raw, 1, 99, transferItemQty),
                      );
                    }
                  }}
                  onBlur={() => {
                    const next = clampInt(transferItemQtyDraft, 1, 99, 1);
                    setTransferItemQty(next);
                    setTransferItemQtyDraft(String(next));
                  }}
                  aria-label="Quantità oggetto da inviare"
                  className="pr-input font-mono-num w-14 px-2 py-1 text-xs disabled:opacity-40"
                />
                <button
                  type="button"
                  disabled={
                    transferBusy ||
                    !effectiveTransferItem ||
                    getInventoryCount(trainer, effectiveTransferItem.id) <
                      transferItemQty
                  }
                  onClick={() => void handleQuickItemTransfer()}
                  className="pr-btn-compact shrink-0 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-40"
                >
                  {transferBusy ? 'Invio...' : `Invia ×${transferItemQty}`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Horizontal scrollable category chip strip (bag & shop) */}
        {(tab === 'bag' || tab === 'shop') && (
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] shadow-sm'
                      : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  <ItemCategoryBadgeIcon category={c.id} size={13} />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {tab === 'bag' && (
          <div className="space-y-3">
            {selectedPokemon && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    selectedVitaminsUsed >= MAX_TOTAL_VITAMINS_PER_POKEMON
                      ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                      : 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                  }`}
                >
                  <HpHeartIcon size={12} />
                  Vitamine: {selectedVitaminsUsed}/{MAX_TOTAL_VITAMINS_PER_POKEMON}
                </span>
                {isMaster && (
                  <CheckboxField
                    checked={masterConsumableOverride}
                    onChange={(e) =>
                      setMasterConsumableOverride(e.target.checked)
                    }
                    gap="1.5"
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="ml-auto text-[11px] font-semibold text-[var(--pr-accent-gold)]"
                  >
                    <span>Override Master (ignora limiti consumabili)</span>
                  </CheckboxField>
                )}
              </div>
            )}

            {bagItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-6 text-center text-sm text-[var(--pr-text-muted)]">
                {normalizedSearchQuery ? (
                  <p>
                    Nessun oggetto nello Zaino corrisponde a{' '}
                    <strong className="text-[var(--pr-text)]">
                      “{searchQuery.trim()}”
                    </strong>
                    .
                  </p>
                ) : (
                  <>
                    <p>
                      Nessun oggetto nello Zaino per questa categoria. Apri il{' '}
                      <strong className="text-[var(--pr-text)]">
                        Pokémarket
                      </strong>{' '}
                      per fare scorta!
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('shop')}
                      className="pr-btn-primary mt-3 inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Apri Pokémarket</span>
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {bagItems.map((item) => {
                  const qty = getInventoryCount(trainer, item.id);
                  const openUnits = getOpenPotionUnits(trainer, item.id);
                  const openCapacity = MULTI_DOSE_POTION_UNITS[item.id] ?? 0;
                  const sellPrice = getSellPrice(item);
                  const vitTarget = getVitaminTarget(item);
                  const isRareCandy = isRareCandyItem(item);
                  const isVit = isVitaminItem(item);
                  const canEquip =
                    isEquippableHeldItem(item) &&
                    !isVit &&
                    item.category !== 'tm';
                  const canConsume = isConsumableItem(item);
                  let vitaminHint: string | null = null;
                  let vitaminBlocked = false;
                  if (isRareCandy && selectedPokemon) {
                    const label = getLocalizedAttributeLabel(rareCandyAttr, lang);
                    const curVal = getRareCandyAttrValue(
                      selectedPokemon,
                      rareCandyAttr,
                    );
                    const usedCount = selectedPokemon.rareCandyUsedCount ?? 0;
                    vitaminHint = `Anteprima: +1 ${label} permanente (${curVal}→${curVal + 1}) • Usate: ${usedCount}/${MAX_RARE_CANDY_PER_POKEMON}`;
                    vitaminBlocked = usedCount >= MAX_RARE_CANDY_PER_POKEMON;
                  } else if (isVit && selectedPokemon && vitTarget) {
                    const label = getLocalizedVitaminTargetLabel(vitTarget, lang);
                    if (vitTarget === 'hp') {
                      const curBonus = selectedPokemon.vitaminHpBonus ?? 0;
                      vitaminHint = `Anteprima: +2 ${label} (30 gg • attuale +${curBonus})`;
                      vitaminBlocked = curBonus > 0;
                    } else if (vitTarget === 'defense') {
                      const curBonus = selectedPokemon.vitaminDefenseBonus ?? 0;
                      vitaminHint = `Anteprima: +1 ${label} (30 gg • attuale +${curBonus})`;
                      vitaminBlocked = curBonus > 0;
                    } else if (vitTarget === 'spDefense') {
                      const curBonus = selectedPokemon.vitaminSpDefenseBonus ?? 0;
                      vitaminHint = `Anteprima: +1 ${label} (30 gg • attuale +${curBonus})`;
                      vitaminBlocked = curBonus > 0;
                    } else if (vitTarget === 'will') {
                      const curBonus = selectedPokemon.vitaminWillBonus ?? 0;
                      vitaminHint = `Anteprima: +2 ${label} (30 gg • attuale +${curBonus})`;
                      vitaminBlocked = curBonus > 0;
                    } else {
                      const curBoost = selectedPokemon.vitaminBoosts?.[vitTarget] ?? 0;
                      const curVal = selectedPokemon.attributes[vitTarget];
                      const maxVal = selectedSpecies
                        ? getEffectiveAttributeMax(
                            selectedSpecies,
                            selectedPokemon.rank,
                            vitTarget,
                            selectedPokemon,
                          )
                        : curVal + 1;
                      vitaminHint = `Anteprima: +1 ${label} (${curVal}→${curVal + 1}/${maxVal} • ${curBoost}/${MAX_VITAMIN_BOOST_PER_ATTRIBUTE})`;
                      vitaminBlocked =
                        curBoost >= MAX_VITAMIN_BOOST_PER_ATTRIBUTE ||
                        curVal >= maxVal;
                    }
                  }
                  return (
                    <div
                      key={item.id}
                      className="pr-card flex flex-col justify-between gap-2.5 p-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-display text-sm font-bold text-[var(--pr-text)]">
                            <ItemCategoryBadgeIcon
                              category={item.category}
                              size={14}
                            />
                            <span className="truncate">{item.nameIt}</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {openUnits > 0 && openCapacity > 0 && (
                              <span
                                title={`Boccetta aperta: ${openUnits} di ${openCapacity} unità rimanenti`}
                                className="font-mono-num shrink-0 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]"
                              >
                                Aperta {openUnits}/{openCapacity}u
                              </span>
                            )}
                            <span className="font-mono-num shrink-0 rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface-alt)] px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-gold)]">
                              ×{qty}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                          {getLocalizedItemCategoryLabel(item.category, lang)} •{' '}
                          {item.effectIt}
                        </p>
                        {vitaminHint && (
                          <p
                            className={`mt-1 text-[11px] font-semibold ${
                              vitaminBlocked &&
                              !(isMaster && masterConsumableOverride)
                                ? 'text-[var(--pr-accent-gold)]'
                                : 'text-[var(--pr-accent-emerald)]'
                            }`}
                          >
                            {vitaminHint}
                            {vitaminBlocked &&
                            !(isMaster && masterConsumableOverride)
                              ? ' • Limite raggiunto'
                              : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedPokemon && isRareCandy && (
                          <select
                            aria-label="Attributo per Caramella Rara"
                            value={rareCandyAttr}
                            onChange={(e) =>
                              setRareCandyAttr(
                                e.target.value as RareCandyTargetAttribute,
                              )
                            }
                            disabled={vitaminBusy}
                            className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1.5 text-xs font-semibold text-[var(--pr-text)] focus:border-[var(--pr-accent-emerald)] disabled:opacity-40"
                          >
                            {RARE_CANDY_ATTR_OPTIONS.map((opt) => {
                              const curVal = getRareCandyAttrValue(
                                selectedPokemon,
                                opt.key,
                              );
                              return (
                                <option key={opt.key} value={opt.key}>
                                  {getLocalizedAttributeLabel(opt.key, lang)} (
                                  {curVal}→{curVal + 1})
                                </option>
                              );
                            })}
                          </select>
                        )}
                        {selectedPokemon && canConsume && (
                          <button
                            type="button"
                            disabled={isVit && vitaminBusy}
                            onClick={() => void handleUseOnPokemon(item, 'use')}
                            className="rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-40"
                          >
                            {isVit ? 'Somministra' : 'Usa'}
                          </button>
                        )}
                        {selectedPokemon && canEquip && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleUseOnPokemon(item, 'equip')
                            }
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              canConsume
                                ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25'
                                : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25'
                            }`}
                          >
                            Equipaggia
                          </button>
                        )}
                        {sellPrice > 0 && qty > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSell(item, 1)}
                            className="pr-btn-secondary px-2.5 py-1.5 text-xs"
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

        {tab === 'shop' &&
          (shopItems.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-6 text-center text-sm text-[var(--pr-text-muted)]">
              {normalizedSearchQuery ? (
                <>
                  Nessun oggetto in Pokémarket corrisponde a{' '}
                  <strong className="text-[var(--pr-text)]">
                    “{searchQuery.trim()}”
                  </strong>
                  .
                </>
              ) : (
                'Nessun oggetto disponibile in questa categoria.'
              )}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {shopItems.map((item) => {
              const owned = getInventoryCount(trainer, item.id);
              const canAfford =
                item.price !== null && trainer.money >= item.price;
              return (
                <div
                  key={item.id}
                  className="pr-card flex flex-col justify-between gap-2.5 p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-display text-sm font-bold text-[var(--pr-text)]">
                        <ItemCategoryBadgeIcon
                          category={item.category}
                          size={14}
                        />
                        <span className="truncate">{item.nameIt}</span>
                      </span>
                      <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--pr-accent-gold)]">
                        {item.price !== null
                          ? `₽${item.price}`
                          : (item.rarity ?? 'Raro')}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                      {item.effectIt}
                    </p>
                    <p className="mt-0.5 font-mono-num text-[10px] text-[var(--pr-text-subtle)]">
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
                          className="rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Compra ×1
                        </button>
                        <button
                          type="button"
                          disabled={trainer.money < item.price * 5}
                          onClick={() => handleBuy(item, 5)}
                          className="rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ×5
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pr-accent-violet)]">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Solo Loot / Master
                      </span>
                    )}
                    {isMaster && (
                      <button
                        type="button"
                        onClick={() => handleMasterGrant(item)}
                        className="pr-target-min ml-auto inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25"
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
          ))}

        {tab === 'craft' && (
          <div className="space-y-3">
            <div className="pr-card-editorial">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 text-xs">
                <div>
                  <h3 className="font-display flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
                    <Wrench
                      className="h-4 w-4 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    Crafting Rapido (Corebook 3.0 ITA)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    Crea Poké Ball, Pozioni e Razioni usando materiali e prove di
                    abilità.
                  </p>
                </div>
                {canOverrideCraft && (
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                    <input
                      type="checkbox"
                      checked={craftMasterOverride}
                      onChange={(e) => setCraftMasterOverride(e.target.checked)}
                      className="accent-[var(--pr-accent-gold)]"
                    />
                    <span>Override Master</span>
                  </label>
                )}
              </div>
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
                    className="pr-card flex flex-col justify-between gap-3 p-3.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                            {outputItem && (
                              <ItemCategoryBadgeIcon
                                category={outputItem.category}
                                size={14}
                              />
                            )}
                            <span className="truncate">{recipe.nameIt}</span>
                          </h4>
                          <span className="text-[11px] font-medium text-[var(--pr-accent-sky)]">
                            Output: {recipe.outputQuantity}×{' '}
                            {outputItem?.nameIt ?? recipe.outputItemId}
                          </span>
                        </div>
                        <span
                          className={`font-mono-num shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            moneyOk
                              ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                              : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                          }`}
                        >
                          ₽{recipe.pokedollarCost}
                        </span>
                      </div>

                      <p className="text-[11px] leading-relaxed text-[var(--pr-text-muted)]">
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
                                    ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                    : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                                }`}
                              >
                                {ingName}: {have}/{ing.quantity}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-[10px] font-semibold text-[var(--pr-accent-emerald)]">
                          Nessun ingrediente extra richiesto.
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 border-t border-[var(--pr-border)] pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[var(--pr-text-muted)]">
                          Prova:{' '}
                          <strong className="text-[var(--pr-text)]">
                            {recipe.skillLabelIt}
                          </strong>{' '}
                          (Diff. {recipe.difficulty})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRollCraftCheck(recipe.id)}
                          className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-teal-text)] transition-colors hover:bg-[var(--pr-accent-teal)]/25"
                        >
                          <D6SuccessIcon size={13} />
                          Tira Prova
                        </button>
                      </div>

                      {lastRollText && (
                        <p className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[10px] text-[var(--pr-accent-teal)]">
                          {lastRollText}
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                          <span>Successi:</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={
                              craftingSuccessesDraftByRecipe[recipe.id] ??
                              (successes !== undefined ? String(successes) : '')
                            }
                            placeholder="opz."
                            onChange={(e) => {
                              const raw = e.target.value;
                              setCraftingSuccessesDraftByRecipe((prev) => ({
                                ...prev,
                                [recipe.id]: raw,
                              }));
                              const trimmed = raw.trim();
                              setCraftingSuccessesByRecipe((prev) => ({
                                ...prev,
                                [recipe.id]:
                                  trimmed === ''
                                    ? undefined
                                    : clampInt(trimmed, 0, 20, 0),
                              }));
                            }}
                            onBlur={() => {
                              const draft =
                                craftingSuccessesDraftByRecipe[recipe.id] ?? '';
                              const trimmed = draft.trim();
                              if (!trimmed) {
                                setCraftingSuccessesDraftByRecipe((prev) => ({
                                  ...prev,
                                  [recipe.id]: '',
                                }));
                                setCraftingSuccessesByRecipe((prev) => ({
                                  ...prev,
                                  [recipe.id]: undefined,
                                }));
                                return;
                              }
                              const next = clampInt(trimmed, 0, 20, 0);
                              setCraftingSuccessesDraftByRecipe((prev) => ({
                                ...prev,
                                [recipe.id]: String(next),
                              }));
                              setCraftingSuccessesByRecipe((prev) => ({
                                ...prev,
                                [recipe.id]: next,
                              }));
                            }}
                            aria-label={`Successi prova per ${recipe.nameIt}`}
                            className="pr-input font-mono-num w-14 px-2 py-1 text-xs"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => handleCraftRecipe(recipe.id)}
                          disabled={!canClickCreate}
                          className={`ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-opacity ${
                            canClickCreate
                              ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)] hover:opacity-90'
                              : 'cursor-not-allowed border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-subtle)]'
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
      </div>
    </dialog>
  );
}
