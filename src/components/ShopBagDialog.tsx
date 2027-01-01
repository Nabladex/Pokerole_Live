import { useId, useMemo, useRef, useState } from 'react';
import { CheckboxField } from './ui/CheckboxField';
import { useModalDialog } from './ui/useModalDialog';
import {
  formatBuyOutcomeMessage,
  formatConsumableOutcomeMessage,
  formatCraftingOutcomeMessage,
  formatFreeExpenseOutcomeMessage,
  formatHeldItemOutcomeMessage,
  formatSellOutcomeMessage,
  formatStoneEvolveOutcomeMessage,
  formatTmOutcomeMessage,
  formatUndoSaleMessage,
  formatVitaminOutcomeMessage,
  getLocalizedCraftingRecipeCopy,
  getLocalizedExpensePresetLabel,
  matchesShopBagSearch,
  resolveBagStoneEvolutionOptions,
  resolveCraftingSkillKey,
} from './shopBagHelpers';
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
import { calculateBaseStats } from '../engine/baseStats';
import {
  getEvolutionReadiness,
  type EvolutionReadinessResult,
} from '../engine/leveling';
import {
  MULTI_DOSE_POTION_UNITS,
  applyItemToPokemon,
  getOpenPotionUnits,
  hasUsableItemStock,
  isConsumableItem,
} from '../engine/items';
import {
  compareLocalizedText,
  formatLocalizedNumber,
  getEnDataOverlay,
  getLocalizedAttributeLabel,
  getLocalizedItemCategoryLabel,
  getLocalizedItemEffect,
  getLocalizedItemName,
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
  evolveTeamPokemon,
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
  PokemonSpecies,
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

const CATEGORY_IDS: ReadonlyArray<ItemCategory | 'all'> = [
  'all',
  'pokeball',
  'healing',
  'status',
  'berry',
  'drink',
  'care',
  'vitamin',
  'evolution',
  'held',
  'tm',
];

const RARE_CANDY_ATTR_KEYS: ReadonlyArray<RareCandyTargetAttribute> = [
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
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
    case 'evolution':
      return (
        <Sparkles
          size={size}
          className="shrink-0 text-[var(--pr-accent-gold)]"
          aria-hidden="true"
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
  const { lang, t, dataOverlayVersion } = useI18n();
  const enOverlay = useMemo(() => {
    void dataOverlayVersion;
    return getEnDataOverlay();
  }, [dataOverlayVersion]);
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
  const evolveRoomPokemon = useRoomStore((s) => s.evolveRoomPokemon);
  const grantRoomPlayerReward = useRoomStore((s) => s.grantRoomPlayerReward);
  const grantRoomGroupReward = useRoomStore((s) => s.grantRoomGroupReward);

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
  const [notice, setNotice] = useState<{
    ok: boolean;
    text: string;
    quickItemId?: string;
    undoSale?: {
      itemId: string;
      itemName: string;
      quantity: number;
      payout: number;
    };
  } | null>(null);
  const [pendingStoneEvolve, setPendingStoneEvolve] = useState<{
    stoneItemId: string;
    pokemonId: string;
    targetSpeciesId: string;
  } | null>(null);
  const [evolveBusy, setEvolveBusy] = useState(false);

  if (open && !wasOpen) {
    setWasOpen(true);
    setTargetPokemonId(resolveDefaultTargetPokemonId());
    setShowFreeExpense(false);
    setShowQuickTransfer(false);
    setMasterConsumableOverride(false);
    setNotice(null);
    setPendingStoneEvolve(null);
  } else if (!open && wasOpen) {
    setWasOpen(false);
    setNotice(null);
    setPendingStoneEvolve(null);
  }
  if (open && openToken !== undefined && openToken !== lastOpenToken) {
    setLastOpenToken(openToken);
    if (initialTab) setTab(initialTab);
    if (initialCategory) setCategory(initialCategory);
    setTargetPokemonId(resolveDefaultTargetPokemonId());
    setShowFreeExpense(false);
    setShowQuickTransfer(false);
    setMasterConsumableOverride(false);
    setNotice(null);
    setPendingStoneEvolve(null);
  }
  const defaultExpensePreset = FREE_EXPENSE_PRESETS[0];
  const [expenseReason, setExpenseReason] = useState<string>(() =>
    defaultExpensePreset
      ? getLocalizedExpensePresetLabel(defaultExpensePreset, t)
      : '',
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
  const [masterGrantTarget, setMasterGrantTarget] = useState<string>('local');
  const [masterGrantBusy, setMasterGrantBusy] = useState(false);

  const otherRoomPlayers = useMemo(() => {
    if (!isLive || !roomPlayers) return [];
    return Object.values(roomPlayers)
      .filter((p) => p.playerId !== roomPlayerId)
      .sort((a, b) => compareLocalizedText(a.trainerName, b.trainerName, lang));
  }, [isLive, roomPlayers, roomPlayerId, lang]);

  const effectiveMasterGrantTarget = useMemo(() => {
    if (!(isMaster && isLive)) return 'local';
    if (masterGrantTarget === 'local') return 'local';
    if (masterGrantTarget === 'all') {
      return otherRoomPlayers.length > 0 ? 'all' : 'local';
    }
    return otherRoomPlayers.some((p) => p.playerId === masterGrantTarget)
      ? masterGrantTarget
      : 'local';
  }, [isMaster, isLive, masterGrantTarget, otherRoomPlayers]);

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
      return matchesShopBagSearch(item, normalizedSearchQuery, lang, enOverlay);
    });
  }, [allItems, trainer, category, normalizedSearchQuery, lang, enOverlay]);

  const shopItems = useMemo(() => {
    return allItems.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!(isMaster ? true : item.price !== null)) return false;
      return matchesShopBagSearch(item, normalizedSearchQuery, lang, enOverlay);
    });
  }, [allItems, category, isMaster, normalizedSearchQuery, lang, enOverlay]);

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
      text: formatBuyOutcomeMessage(
        res,
        item,
        qty,
        trainer.money,
        lang,
        t,
        enOverlay,
      ),
      ...(res.ok && canApplyItemToSelectedPokemon(item)
        ? { quickItemId: item.id }
        : {}),
    });
  };

  const handleSell = (item: ItemData, qty = 1) => {
    const ownedQty = getInventoryCount(trainer, item.id);
    const unitSellPrice = getSellPrice(item);
    const res = sellItem(trainer, item, qty);
    if (res.ok) {
      updateTrainer({
        money: res.updatedTrainer.money,
        inventory: res.updatedTrainer.inventory,
      });
    }
    setNotice({
      ok: res.ok,
      text: formatSellOutcomeMessage(
        res,
        item,
        qty,
        ownedQty,
        unitSellPrice,
        lang,
        t,
        enOverlay,
      ),
      ...(res.ok
        ? {
            undoSale: {
              itemId: item.id,
              itemName: getLocalizedItemName(item, lang, enOverlay),
              quantity: Math.floor(qty),
              payout: res.totalPrice,
            },
          }
        : {}),
    });
  };

  const handleUndoSale = () => {
    const undo = notice?.undoSale;
    if (!undo || trainer.money < undo.payout) return;
    const restored = adjustInventory(trainer, undo.itemId, undo.quantity);
    updateTrainer({
      money: trainer.money - undo.payout,
      inventory: restored.inventory,
    });
    setNotice({
      ok: true,
      text: formatUndoSaleMessage(
        undo.itemName,
        undo.quantity,
        undo.payout,
        lang,
        t,
      ),
    });
  };

  const handleConfirmStoneEvolve = async (
    item: ItemData,
    targetSpecies: PokemonSpecies,
  ) => {
    if (!selectedPokemon || !data || evolveBusy) return;
    const oldSpecies = data.speciesMap[selectedPokemon.speciesId];
    if (!oldSpecies) return;
    const stoneName = getLocalizedItemName(item, lang, enOverlay);
    setPendingStoneEvolve(null);

    if (isLive) {
      setEvolveBusy(true);
      try {
        const res = await evolveRoomPokemon({
          targetPlayerId: roomPlayerId,
          pokemonId: selectedPokemon.instanceId,
          oldSpecies,
          newSpecies: targetSpecies,
          defenseMode: activeDefenseMode,
          tpCost: 0,
          freeRetrain: false,
          consumeHeldItem: false,
          consumeInventoryItemId: item.id,
        });
        setNotice({
          ok: res.ok,
          text: formatStoneEvolveOutcomeMessage(
            res,
            selectedPokemon.nickname,
            targetSpecies.name,
            stoneName,
            lang,
            t,
          ),
        });
      } finally {
        setEvolveBusy(false);
      }
      return;
    }

    const res = evolveTeamPokemon({
      pokemonId: selectedPokemon.instanceId,
      oldSpecies,
      newSpecies: targetSpecies,
      tpCost: 0,
      freeRetrain: false,
      consumeHeldItem: false,
      consumeInventoryItemId: item.id,
    });
    setNotice({
      ok: res.ok,
      text: formatStoneEvolveOutcomeMessage(
        res,
        selectedPokemon.nickname,
        targetSpecies.name,
        stoneName,
        lang,
        t,
      ),
    });
  };

  const handleMasterGrant = async (item: ItemData, quantity = 1) => {
    if (!isMaster) return;
    const qty = Math.max(1, Math.trunc(quantity));
    const localizedItemName = getLocalizedItemName(item, lang, enOverlay);

    if (effectiveMasterGrantTarget === 'local' || !isLive) {
      const next = adjustInventory(trainer, item.id, qty);
      updateTrainer({ inventory: next.inventory });
      setNotice({
        ok: true,
        text:
          qty === 1
            ? t('shopBag.outcome.masterGrant', { item: localizedItemName })
            : t('shopBag.outcome.masterGrantQty', {
                qty,
                item: localizedItemName,
              }),
        ...(canApplyItemToSelectedPokemon(item)
          ? { quickItemId: item.id }
          : {}),
      });
      return;
    }

    if (masterGrantBusy) return;
    setMasterGrantBusy(true);
    try {
      if (effectiveMasterGrantTarget === 'all') {
        const targetIds = otherRoomPlayers.map((p) => p.playerId);
        if (targetIds.length === 0) return;
        const res = await grantRoomGroupReward(targetIds, {
          itemId: item.id,
          itemQty: qty,
        });
        if (res.affectedCount > 0) {
          const recipients =
            res.affectedNames.length > 0
              ? res.affectedNames.join(', ')
              : otherRoomPlayers.map((p) => p.trainerName).join(', ');
          setNotice({
            ok: true,
            text: t('shopBag.outcome.masterGrantLive', {
              qty,
              item: localizedItemName,
              recipients,
            }),
          });
        } else {
          setNotice({
            ok: false,
            text: t('shopBag.outcome.masterGrantLiveFailed', {
              item: localizedItemName,
            }),
          });
        }
        return;
      }

      const targetPlayer = otherRoomPlayers.find(
        (p) => p.playerId === effectiveMasterGrantTarget,
      );
      if (!targetPlayer) return;
      const ok = await grantRoomPlayerReward(targetPlayer.playerId, {
        itemId: item.id,
        itemQty: qty,
      });
      setNotice({
        ok,
        text: ok
          ? t('shopBag.outcome.masterGrantLive', {
              qty,
              item: localizedItemName,
              recipients: targetPlayer.trainerName,
            })
          : t('shopBag.outcome.masterGrantLiveFailed', {
              item: localizedItemName,
            }),
      });
    } finally {
      setMasterGrantBusy(false);
    }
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
    setNotice({
      ok: res.ok,
      text: formatHeldItemOutcomeMessage(
        res,
        selectedPokemon.nickname,
        data?.itemsMap,
        lang,
        t,
        enOverlay,
      ),
    });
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
      setNotice({
        ok: res.ok,
        text: formatHeldItemOutcomeMessage(
          res,
          selectedPokemon.nickname,
          data.itemsMap,
          lang,
          t,
          enOverlay,
        ),
      });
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
          setNotice({
            ok: res.ok,
            text: formatVitaminOutcomeMessage(
              res,
              selectedPokemon.nickname,
              item,
              lang,
              t,
              enOverlay,
            ),
          });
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
        setNotice({
          ok: res.ok,
          text: formatVitaminOutcomeMessage(
            res,
            selectedPokemon.nickname,
            item,
            lang,
            t,
            enOverlay,
          ),
        });
      }
      return;
    }

    if (item.category === 'tm') {
      const alreadyKnown = Boolean(
        item.teachMoveId &&
          selectedPokemon.knownMoveIds.includes(item.teachMoveId),
      );
      const atMoveLimit =
        selectedPokemon.knownMoveIds.length >=
        Math.max(4, (selectedPokemon.attributes.insight ?? 1) + 3);
      const hasEnoughTp = selectedPokemon.trainingPoints >= 5;
      const res = applyTmItemToPokemon(trainer, selectedPokemon, item, {
        masterOverride: isMaster && masterConsumableOverride,
      });
      const baseMsg = formatTmOutcomeMessage(
        res,
        selectedPokemon.nickname,
        item,
        alreadyKnown,
        atMoveLimit,
        hasEnoughTp,
        lang,
        t,
        enOverlay,
      );
      const msg =
        res.ok && res.warningsIt?.length
          ? `${baseMsg} • ${res.warningsIt.join(' • ')}`
          : baseMsg;
      if (res.ok) {
        updateTrainer({ inventory: res.updatedTrainer.inventory });
        replacePokemon(selectedPokemon.instanceId, res.updatedPokemon);
        if (isLive) {
          void appendRoomLog('info', msg);
        } else {
          appendCombatLog('info', msg);
        }
        setNotice({ ok: true, text: msg });
      } else {
        setNotice({ ok: false, text: msg });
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
    const displayText = formatConsumableOutcomeMessage(
      res,
      selectedPokemon.nickname,
      item,
      lang,
      t,
      enOverlay,
    );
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
    const localizedMessage = formatFreeExpenseOutcomeMessage(
      res,
      expenseAmount,
      expenseReason,
      trainer.money,
      lang,
      t,
    );
    if (res.ok) {
      updateTrainer({ money: res.updatedTrainer.money });
      const logMsg = `🧾 ${trainer.name}: ${localizedMessage}`;
      if (isLive) void appendRoomLog('info', logMsg);
      else appendCombatLog('info', logMsg);
    }
    setNotice({ ok: res.ok, text: localizedMessage });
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
        const msg = t('shopBag.transfer.moneyLog', {
          sender: trainer.name,
          amount: formatLocalizedNumber(safeAmount, undefined, lang),
          recipient: effectiveTransferTarget.trainerName,
        });
        void appendRoomLog('info', msg);
        setNotice({ ok: true, text: msg });
      } else {
        setNotice({
          ok: false,
          text:
            lang === 'it' && res.errorIt
              ? res.errorIt
              : t('shopBag.transfer.moneyFailed'),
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
        const msg = t('shopBag.transfer.itemLog', {
          sender: trainer.name,
          qty: safeQty,
          item: getLocalizedItemName(effectiveTransferItem, lang, enOverlay),
          recipient: effectiveTransferTarget.trainerName,
        });
        void appendRoomLog('info', msg);
        setNotice({ ok: true, text: msg });
      } else {
        setNotice({
          ok: false,
          text:
            lang === 'it' && res.errorIt
              ? res.errorIt
              : t('shopBag.transfer.itemFailed'),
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
      [recipeId]: t('shopBag.craft.rollSummary', {
        pool,
        dice: rolled.dice.join(', '),
        successes: rolled.successes,
      }),
    }));
  };

  const handleCraftRecipe = (recipeId: string) => {
    const successes = craftingSuccessesByRecipe[recipeId];
    const allowOverride = canOverrideCraft && craftMasterOverride;
    const check = canCraftRecipe(trainer.inventory, trainer.money, recipeId);
    if (isLive) {
      const res = executeCraftingRecipe({
        trainer,
        recipeId,
        craftingSuccesses: successes,
        allowMasterOverride: allowOverride,
      });
      const localizedSummary = formatCraftingOutcomeMessage(
        res,
        check,
        trainer.money,
        trainer.inventory,
        successes,
        allowOverride,
        data?.itemsMap,
        lang,
        t,
        enOverlay,
      );
      if (res.ok) {
        updateTrainer({
          money: res.trainer.money,
          inventory: res.trainer.inventory,
        });
        const logText = `🛠️ ${trainer.name}: ${localizedSummary}`;
        void appendRoomLog('info', logText);
      }
      setNotice({ ok: res.ok, text: localizedSummary });
      return;
    }

    const res = craftLocalRecipe(recipeId, successes, allowOverride);
    const localizedSummary = formatCraftingOutcomeMessage(
      res,
      check,
      trainer.money,
      trainer.inventory,
      successes,
      allowOverride,
      data?.itemsMap,
      lang,
      t,
      enOverlay,
    );
    if (res.ok) {
      appendCombatLog('info', `🛠️ ${trainer.name}: ${localizedSummary}`);
    }
    setNotice({ ok: res.ok, text: localizedSummary });
  };

  const teamMaxHpById = useMemo(() => {
    const map: Record<string, number> = {};
    if (!data) return map;
    for (const pkmn of team) {
      const sp = data.speciesMap[pkmn.speciesId];
      if (!sp) continue;
      map[pkmn.instanceId] = calculateBaseStats(
        pkmn,
        sp,
        activeDefenseMode,
      ).maxHp;
    }
    return map;
  }, [team, data, activeDefenseMode]);

  const teamEvolutionReadinessById = useMemo(() => {
    const map: Record<string, EvolutionReadinessResult> = {};
    if (!data || tab !== 'bag') return map;
    const allowOverride = isMaster && masterConsumableOverride;
    for (const pkmn of team) {
      const sp = data.speciesMap[pkmn.speciesId];
      if (!sp) continue;
      map[pkmn.instanceId] = getEvolutionReadiness(
        pkmn,
        sp,
        data.pokedex,
        trainer,
        {
          itemsMap: data.itemsMap,
          masterOverride: allowOverride,
        },
      );
    }
    return map;
  }, [team, data, tab, trainer, isMaster, masterConsumableOverride]);

  const selectedSpecies =
    selectedPokemon && data ? data.speciesMap[selectedPokemon.speciesId] : null;
  const selectedHeldItemData = selectedPokemon?.heldItem
    ? data?.itemsMap[selectedPokemon.heldItem]
    : undefined;
  const selectedHeldItemLabel = selectedPokemon?.heldItem
    ? selectedHeldItemData
      ? getLocalizedItemName(selectedHeldItemData, lang, enOverlay)
      : selectedPokemon.heldItem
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
  const canUndoSale = Boolean(
    notice?.ok && notice.undoSale && trainer.money >= notice.undoSale.payout,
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
              {t('shopBag.header.badge')}
            </span>
            <h2
              id={titleId}
              className="font-display text-base font-extrabold text-white sm:text-lg"
            >
              {shopContextTitle?.trim()
                ? t('shopBag.header.contextTitle', {
                    title: shopContextTitle.trim(),
                  })
                : t('shopBag.header.defaultTitle')}
            </h2>
            <span className="font-mono-num inline-flex items-center gap-1 rounded-lg border border-[#D99B26]/60 bg-[#D99B26]/22 px-2.5 py-0.5 text-xs font-bold text-[#F9EAC7]">
              <Coins className="h-3.5 w-3.5 text-[#E8B13E]" aria-hidden="true" />
              ₽{formatLocalizedNumber(trainer.money, undefined, lang)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('shopBag.header.closeAria')}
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
            <span>{t('shopBag.tabs.bag')}</span>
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
            <span>{t('shopBag.tabs.shop')}</span>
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
            <span>{t('shopBag.tabs.craft')}</span>
          </button>
        </div>

        {/* Sticky Target & Feedback Bar */}
        {((team.length > 0 && (tab === 'bag' || tab === 'shop')) || notice) && (
          <div className="space-y-1.5 border-t border-[var(--pr-border)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)] sm:px-4">
            {team.length > 0 && (tab === 'bag' || tab === 'shop') && (
              <div className="space-y-1.5">
                <span className="sr-only">
                  {t('shopBag.target.selectLabel')}
                </span>
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1">
                  {team.map((p) => {
                    const isSelected = p.instanceId === selectedPokemon?.instanceId;
                    const maxHp = teamMaxHpById[p.instanceId];
                    const isFainted = p.currentHp <= 0;
                    const isInjured =
                      maxHp !== undefined ? p.currentHp < maxHp : isFainted;
                    const isCritical =
                      isFainted ||
                      (maxHp !== undefined &&
                        maxHp > 0 &&
                        p.currentHp <= Math.ceil(maxHp / 2));
                    const hpToneClass = isCritical
                      ? 'text-[var(--pr-accent-crimson-text)]'
                      : isInjured
                        ? 'text-[var(--pr-accent-gold-text)]'
                        : 'text-[var(--pr-text-muted)]';
                    return (
                      <button
                        key={p.instanceId}
                        type="button"
                        aria-pressed={isSelected}
                        data-party-chip-id={p.instanceId}
                        onClick={() => {
                          setTargetPokemonId(p.instanceId);
                          setPendingStoneEvolve(null);
                        }}
                        className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs transition-colors ${
                          isSelected
                            ? 'border-2 border-[var(--pr-accent-crimson)] bg-[var(--pr-surface)] font-bold text-[var(--pr-text)] shadow-sm'
                            : isFainted
                              ? 'border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-surface-alt)] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              : isInjured
                                ? 'border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-surface-alt)] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                                : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        <span className="max-w-[7.5rem] truncate">
                          {p.nickname}
                        </span>
                        <span
                          className={`font-mono-num inline-flex items-center gap-0.5 text-[11px] font-bold ${hpToneClass}`}
                        >
                          <HpHeartIcon size={11} className="shrink-0" />
                          <span>
                            {p.currentHp}/{maxHp ?? p.currentHp}
                          </span>
                        </span>
                        {(p.statuses ?? []).map((st, idx) => (
                          <span
                            key={`${st.id}-${idx}`}
                            title={getLocalizedStatusLabel(st.id, lang)}
                            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]"
                          >
                            <StatusIcon
                              status={st.id}
                              size={10}
                              className="shrink-0"
                            />
                          </span>
                        ))}
                      </button>
                    );
                  })}
                </div>
                {selectedPokemon && (
                  <div className="flex flex-wrap items-center gap-1.5">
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
                          {t('shopBag.target.unequip')}
                        </button>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--pr-text-muted)]">
                        {t('shopBag.target.noHeldItem')}
                      </span>
                    )}
                  </div>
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
                  {canUndoSale && (
                    <button
                      type="button"
                      onClick={handleUndoSale}
                      className="pr-btn-compact rounded-md border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                    >
                      {t('shopBag.notice.undo')}
                    </button>
                  )}
                  {quickNoticeCanConsume && quickNoticeItem && (
                    <button
                      type="button"
                      disabled={isVitaminItem(quickNoticeItem) && vitaminBusy}
                      onClick={() => void handleUseOnPokemon(quickNoticeItem, 'use')}
                      className="pr-btn-compact rounded-md bg-[var(--pr-accent-emerald)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      {t('shopBag.notice.useNow')}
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
                      {t('shopBag.notice.equipNow')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    aria-label={t('shopBag.notice.closeAria')}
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
                placeholder={t('shopBag.search.placeholder')}
                aria-label={t('shopBag.search.aria')}
                className="pr-input w-full py-1.5 pl-8 pr-7 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('shopBag.search.clearAria')}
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
            <span>{t('shopBag.tools.freeExpense')}</span>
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
              <span>{t('shopBag.tools.transfer')}</span>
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
              {t('shopBag.expense.title')}
            </span>
            <div className="flex flex-wrap gap-1">
              {FREE_EXPENSE_PRESETS.map((preset) => {
                const presetLabel = getLocalizedExpensePresetLabel(preset, t);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setExpenseReason(presetLabel);
                      setExpenseAmount(preset.defaultCost);
                      setExpenseAmountDraft(String(preset.defaultCost));
                    }}
                    className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                  >
                    {presetLabel} (₽
                    {formatLocalizedNumber(preset.defaultCost, undefined, lang)})
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={expenseReason}
              onChange={(e) => setExpenseReason(e.target.value)}
              placeholder={t('shopBag.expense.reasonPlaceholder')}
              aria-label={t('shopBag.expense.reasonAria')}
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
              aria-label={t('shopBag.expense.amountAria')}
              className="pr-input font-mono-num w-24 py-1.5 text-xs font-bold"
            />
            <button
              type="submit"
              disabled={trainer.money < expenseAmount || expenseAmount <= 0}
              className="rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('shopBag.expense.payButton', {
                amount: formatLocalizedNumber(expenseAmount, undefined, lang),
              })}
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
                {t('shopBag.transfer.title')}
              </span>
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="bag-transfer-target"
                  className="text-[var(--pr-text-muted)]"
                >
                  {t('shopBag.transfer.sendTo')}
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
                  aria-label={t('shopBag.transfer.moneyAmountAria')}
                  className="pr-input font-mono-num min-w-0 flex-1 py-1 text-xs disabled:opacity-40"
                />
                <button
                  type="button"
                  disabled={transferBusy || trainer.money < transferMoneyAmount}
                  onClick={() => void handleQuickMoneyTransfer()}
                  className="pr-btn-compact shrink-0 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
                >
                  {transferBusy
                    ? t('shopBag.transfer.sending')
                    : t('shopBag.transfer.sendMoneyButton', {
                        amount: formatLocalizedNumber(
                          transferMoneyAmount,
                          undefined,
                          lang,
                        ),
                      })}
                </button>
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label={t('shopBag.transfer.itemSelectAria')}
                  value={effectiveTransferItem?.id ?? ''}
                  disabled={transferBusy || ownedBagItemsAll.length === 0}
                  onChange={(e) => setTransferItemId(e.target.value)}
                  className="pr-input min-w-0 flex-1 px-2 py-1 text-xs disabled:opacity-40"
                >
                  {ownedBagItemsAll.length === 0 ? (
                    <option value="">
                      {t('shopBag.transfer.emptyBagOption')}
                    </option>
                  ) : (
                    ownedBagItemsAll.map((it) => (
                      <option key={it.id} value={it.id}>
                        {getLocalizedItemName(it, lang, enOverlay)} (×
                        {getInventoryCount(trainer, it.id)})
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
                  aria-label={t('shopBag.transfer.itemQtyAria')}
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
                  {transferBusy
                    ? t('shopBag.transfer.sending')
                    : t('shopBag.transfer.sendItemButton', {
                        qty: transferItemQty,
                      })}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Master Live Room Grant Target Bar (shop tab only) */}
        {tab === 'shop' && isMaster && isLive && (
          <section
            aria-label={t('shopBag.shop.grantTargetAria')}
            data-master-grant-target-bar="true"
            className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5"
          >
            <span className="shrink-0 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
              {t('shopBag.shop.grantTargetLabel')}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={effectiveMasterGrantTarget === 'local'}
                data-grant-target="local"
                onClick={() => setMasterGrantTarget('local')}
                className={`min-h-6 rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                  effectiveMasterGrantTarget === 'local'
                    ? 'bg-[var(--pr-accent-gold)] font-bold text-[var(--pr-on-gold)] shadow-sm'
                    : 'border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface)] font-medium text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/15'
                }`}
              >
                {t('shopBag.shop.grantTargetLocal')}
              </button>
              {otherRoomPlayers.map((player) => {
                const active = effectiveMasterGrantTarget === player.playerId;
                return (
                  <button
                    key={player.playerId}
                    type="button"
                    aria-pressed={active}
                    data-grant-target={player.playerId}
                    onClick={() => setMasterGrantTarget(player.playerId)}
                    className={`min-h-6 rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                      active
                        ? 'bg-[var(--pr-accent-gold)] font-bold text-[var(--pr-on-gold)] shadow-sm'
                        : 'border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface)] font-medium text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/15'
                    }`}
                  >
                    {player.trainerName}
                  </button>
                );
              })}
              {otherRoomPlayers.length > 0 && (
                <button
                  type="button"
                  aria-pressed={effectiveMasterGrantTarget === 'all'}
                  data-grant-target="all"
                  onClick={() => setMasterGrantTarget('all')}
                  className={`min-h-6 rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                    effectiveMasterGrantTarget === 'all'
                      ? 'bg-[var(--pr-accent-gold)] font-bold text-[var(--pr-on-gold)] shadow-sm'
                      : 'border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface)] font-medium text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/15'
                  }`}
                >
                  {t('shopBag.shop.grantTargetAll', {
                    count: otherRoomPlayers.length,
                  })}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Horizontal scrollable category chip strip (bag & shop) */}
        {(tab === 'bag' || tab === 'shop') && (
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1">
            {CATEGORY_IDS.map((catId) => {
              const active = category === catId;
              const label =
                catId === 'all'
                  ? t('shopBag.category.all')
                  : getLocalizedItemCategoryLabel(catId, lang);
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setCategory(catId)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] shadow-sm'
                      : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  <ItemCategoryBadgeIcon category={catId} size={13} />
                  <span>{label}</span>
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
                  {t('shopBag.bag.vitaminsCount', {
                    used: selectedVitaminsUsed,
                    max: MAX_TOTAL_VITAMINS_PER_POKEMON,
                  })}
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
                    <span>{t('shopBag.bag.masterOverride')}</span>
                  </CheckboxField>
                )}
              </div>
            )}

            {bagItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-6 text-center text-sm text-[var(--pr-text-muted)]">
                {normalizedSearchQuery ? (
                  <p>
                    {t('shopBag.bag.emptySearchPrefix')}{' '}
                    <strong className="text-[var(--pr-text)]">
                      “{searchQuery.trim()}”
                    </strong>
                    .
                  </p>
                ) : (
                  <>
                    <p>
                      {t('shopBag.bag.emptyCategoryPrefix')}{' '}
                      <strong className="text-[var(--pr-text)]">
                        {t('shopBag.tabs.shop')}
                      </strong>{' '}
                      {t('shopBag.bag.emptyCategorySuffix')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('shop')}
                      className="pr-btn-primary mt-3 inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('shopBag.bag.openShopButton')}</span>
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
                  const stoneMatches =
                    item.category === 'evolution' && qty > 0
                      ? resolveBagStoneEvolutionOptions(
                          item.id,
                          team,
                          selectedPokemon?.instanceId,
                          teamEvolutionReadinessById,
                        )
                      : null;
                  const localizedItemName = getLocalizedItemName(
                    item,
                    lang,
                    enOverlay,
                  );
                  const localizedItemEffect = getLocalizedItemEffect(
                    item,
                    lang,
                    enOverlay,
                  );
                  let vitaminHint: string | null = null;
                  let vitaminBlocked = false;
                  if (isRareCandy && selectedPokemon) {
                    const label = getLocalizedAttributeLabel(rareCandyAttr, lang);
                    const curVal = getRareCandyAttrValue(
                      selectedPokemon,
                      rareCandyAttr,
                    );
                    const usedCount = selectedPokemon.rareCandyUsedCount ?? 0;
                    vitaminHint = t('shopBag.bag.rareCandyPreview', {
                      label,
                      current: curVal,
                      next: curVal + 1,
                      used: usedCount,
                      max: MAX_RARE_CANDY_PER_POKEMON,
                    });
                    vitaminBlocked = usedCount >= MAX_RARE_CANDY_PER_POKEMON;
                  } else if (isVit && selectedPokemon && vitTarget) {
                    const label = getLocalizedVitaminTargetLabel(vitTarget, lang);
                    if (vitTarget === 'hp') {
                      const curBonus = selectedPokemon.vitaminHpBonus ?? 0;
                      vitaminHint = t('shopBag.bag.vitaminTempPreview', {
                        bonus: 2,
                        label,
                        current: curBonus,
                      });
                      vitaminBlocked = curBonus > 0;
                    } else if (vitTarget === 'defense') {
                      const curBonus = selectedPokemon.vitaminDefenseBonus ?? 0;
                      vitaminHint = t('shopBag.bag.vitaminTempPreview', {
                        bonus: 1,
                        label,
                        current: curBonus,
                      });
                      vitaminBlocked = curBonus > 0;
                    } else if (vitTarget === 'spDefense') {
                      const curBonus = selectedPokemon.vitaminSpDefenseBonus ?? 0;
                      vitaminHint = t('shopBag.bag.vitaminTempPreview', {
                        bonus: 1,
                        label,
                        current: curBonus,
                      });
                      vitaminBlocked = curBonus > 0;
                    } else if (vitTarget === 'will') {
                      const curBonus = selectedPokemon.vitaminWillBonus ?? 0;
                      vitaminHint = t('shopBag.bag.vitaminTempPreview', {
                        bonus: 2,
                        label,
                        current: curBonus,
                      });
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
                      vitaminHint = t('shopBag.bag.vitaminAttrPreview', {
                        label,
                        current: curVal,
                        next: curVal + 1,
                        max: maxVal,
                        used: curBoost,
                        maxBoost: MAX_VITAMIN_BOOST_PER_ATTRIBUTE,
                      });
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
                            <span className="truncate">{localizedItemName}</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-1">
                            {openUnits > 0 && openCapacity > 0 && (
                              <span
                                title={t('shopBag.bag.openBottleTitle', {
                                  open: openUnits,
                                  capacity: openCapacity,
                                })}
                                className="font-mono-num shrink-0 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]"
                              >
                                {t('shopBag.bag.openBottleBadge', {
                                  open: openUnits,
                                  capacity: openCapacity,
                                })}
                              </span>
                            )}
                            <span className="font-mono-num shrink-0 rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface-alt)] px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-gold)]">
                              ×{qty}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                          {getLocalizedItemCategoryLabel(item.category, lang)} •{' '}
                          {localizedItemEffect}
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
                              ? t('shopBag.bag.limitReachedSuffix')
                              : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedPokemon && isRareCandy && (
                          <select
                            aria-label={t('shopBag.bag.rareCandyAttrAria')}
                            value={rareCandyAttr}
                            onChange={(e) =>
                              setRareCandyAttr(
                                e.target.value as RareCandyTargetAttribute,
                              )
                            }
                            disabled={vitaminBusy}
                            className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1.5 text-xs font-semibold text-[var(--pr-text)] focus:border-[var(--pr-accent-emerald)] disabled:opacity-40"
                          >
                            {RARE_CANDY_ATTR_KEYS.map((attrKey) => {
                              const curVal = getRareCandyAttrValue(
                                selectedPokemon,
                                attrKey,
                              );
                              return (
                                <option key={attrKey} value={attrKey}>
                                  {getLocalizedAttributeLabel(attrKey, lang)} (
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
                            {isVit
                              ? t('shopBag.bag.administerButton')
                              : t('shopBag.bag.useButton')}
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
                            {t('shopBag.bag.equipButton')}
                          </button>
                        )}
                        {selectedPokemon &&
                          stoneMatches &&
                          stoneMatches.selectedTargets.map((targetSpecies) => {
                            const isConfirming =
                              pendingStoneEvolve?.stoneItemId === item.id &&
                              pendingStoneEvolve.pokemonId ===
                                selectedPokemon.instanceId &&
                              pendingStoneEvolve.targetSpeciesId ===
                                targetSpecies.id;
                            if (isConfirming) {
                              return (
                                <div
                                  key={`${item.id}-confirm-${targetSpecies.id}`}
                                  className="flex w-full flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-violet-text)]"
                                >
                                  <span className="min-w-0 flex-1">
                                    {t('shopBag.bag.evolveConfirmPrompt', {
                                      pokemon: selectedPokemon.nickname,
                                      species: targetSpecies.name,
                                      stone: localizedItemName,
                                    })}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={evolveBusy}
                                    onClick={() =>
                                      void handleConfirmStoneEvolve(
                                        item,
                                        targetSpecies,
                                      )
                                    }
                                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--pr-accent-violet)] px-2.5 py-1 text-xs font-bold text-[var(--pr-on-violet)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    {t('shopBag.bag.evolveConfirmButton')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={evolveBusy}
                                    onClick={() => setPendingStoneEvolve(null)}
                                    className="pr-btn-secondary min-h-8 px-2.5 py-1 text-xs"
                                  >
                                    {t('shopBag.bag.evolveCancelButton')}
                                  </button>
                                </div>
                              );
                            }
                            return (
                              <button
                                key={`${item.id}-evolve-${targetSpecies.id}`}
                                type="button"
                                disabled={evolveBusy}
                                onClick={() =>
                                  setPendingStoneEvolve({
                                    stoneItemId: item.id,
                                    pokemonId: selectedPokemon.instanceId,
                                    targetSpeciesId: targetSpecies.id,
                                  })
                                }
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--pr-accent-violet)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-violet)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Sparkles
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {t('shopBag.bag.evolveButton', {
                                    species: targetSpecies.name,
                                  })}
                                </span>
                              </button>
                            );
                          })}
                        {stoneMatches &&
                          stoneMatches.selectedTargets.length === 0 &&
                          stoneMatches.otherEligible.map(
                            ({ pokemon: eligiblePkmn, targetSpecies }) => (
                              <button
                                key={`${item.id}-switch-${eligiblePkmn.instanceId}`}
                                type="button"
                                onClick={() => {
                                  setTargetPokemonId(eligiblePkmn.instanceId);
                                  setPendingStoneEvolve(null);
                                }}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/20"
                              >
                                <Sparkles
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {t('shopBag.bag.evolveSwitchChip', {
                                    pokemon: eligiblePkmn.nickname,
                                    species: targetSpecies.name,
                                  })}
                                </span>
                              </button>
                            ),
                          )}
                        {sellPrice > 0 && qty > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSell(item, 1)}
                              className="pr-btn-secondary min-h-8 px-2.5 py-1.5 text-xs"
                            >
                              {t('shopBag.bag.sellButton', {
                                price: formatLocalizedNumber(
                                  sellPrice,
                                  undefined,
                                  lang,
                                ),
                              })}
                            </button>
                            {qty >= 5 && (
                              <button
                                type="button"
                                title={t('shopBag.bag.sellFiveTitle', {
                                  price: formatLocalizedNumber(
                                    sellPrice * 5,
                                    undefined,
                                    lang,
                                  ),
                                })}
                                onClick={() => handleSell(item, 5)}
                                className="pr-btn-secondary min-h-8 px-2.5 py-1.5 text-xs"
                              >
                                ×5
                              </button>
                            )}
                            {qty >= 2 && (
                              <button
                                type="button"
                                title={t('shopBag.bag.sellAllTitle', {
                                  qty,
                                  price: formatLocalizedNumber(
                                    sellPrice * qty,
                                    undefined,
                                    lang,
                                  ),
                                })}
                                onClick={() => handleSell(item, qty)}
                                className="pr-btn-secondary min-h-8 px-2.5 py-1.5 text-xs"
                              >
                                {t('shopBag.bag.sellAllButton')}
                              </button>
                            )}
                          </>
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
                  {t('shopBag.shop.emptySearchPrefix')}{' '}
                  <strong className="text-[var(--pr-text)]">
                    “{searchQuery.trim()}”
                  </strong>
                  .
                </>
              ) : (
                t('shopBag.shop.emptyCategory')
              )}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {shopItems.map((item) => {
              const owned = getInventoryCount(trainer, item.id);
              const canAfford =
                item.price !== null && trainer.money >= item.price;
              const localizedItemName = getLocalizedItemName(
                item,
                lang,
                enOverlay,
              );
              const localizedItemEffect = getLocalizedItemEffect(
                item,
                lang,
                enOverlay,
              );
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
                        <span className="truncate">{localizedItemName}</span>
                      </span>
                      <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--pr-accent-gold)]">
                        {item.price !== null
                          ? `₽${formatLocalizedNumber(item.price, undefined, lang)}`
                          : (item.rarity ?? t('shopBag.shop.rareFallback'))}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                      {localizedItemEffect}
                    </p>
                    <p className="mt-0.5 font-mono-num text-[10px] text-[var(--pr-text-subtle)]">
                      {t('shopBag.shop.inBag', { count: owned })}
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
                          {t('shopBag.shop.buyOne')}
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
                        {t('shopBag.shop.lootOnly')}
                      </span>
                    )}
                    {isMaster && (
                      <div className="ml-auto flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={masterGrantBusy}
                          onClick={() => void handleMasterGrant(item, 1)}
                          className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          {t('shopBag.shop.masterGrant')}
                        </button>
                        <button
                          type="button"
                          disabled={masterGrantBusy}
                          title={t('shopBag.shop.masterGrantFiveTitle', {
                            item: localizedItemName,
                          })}
                          aria-label={t('shopBag.shop.masterGrantFiveTitle', {
                            item: localizedItemName,
                          })}
                          onClick={() => void handleMasterGrant(item, 5)}
                          className="pr-target-min inline-flex items-center justify-center rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          +5
                        </button>
                      </div>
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
                    {t('shopBag.craft.title')}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {t('shopBag.craft.subtitle')}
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
                    <span>{t('shopBag.craft.masterOverride')}</span>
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
                const recipeCopy = getLocalizedCraftingRecipeCopy(
                  recipe,
                  lang,
                  t,
                );
                const outputItem = data?.itemsMap[recipe.outputItemId];
                const outputItemName = outputItem
                  ? getLocalizedItemName(outputItem, lang, enOverlay)
                  : recipe.outputItemId;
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
                            <span className="truncate">{recipeCopy.name}</span>
                          </h4>
                          <span className="text-[11px] font-medium text-[var(--pr-accent-sky)]">
                            {t('shopBag.craft.output', {
                              qty: recipe.outputQuantity,
                              item: outputItemName,
                            })}
                          </span>
                        </div>
                        <span
                          className={`font-mono-num shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            moneyOk
                              ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                              : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                          }`}
                        >
                          ₽
                          {formatLocalizedNumber(
                            recipe.pokedollarCost,
                            undefined,
                            lang,
                          )}
                        </span>
                      </div>

                      <p className="text-[11px] leading-relaxed text-[var(--pr-text-muted)]">
                        {recipeCopy.description}
                      </p>

                      {recipe.ingredients.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {recipe.ingredients.map((ing) => {
                            const have = getInventoryCount(trainer, ing.itemId);
                            const ok = have >= ing.quantity;
                            const ingItem = data?.itemsMap[ing.itemId];
                            const ingName = ingItem
                              ? getLocalizedItemName(ingItem, lang, enOverlay)
                              : ing.itemId;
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
                          {t('shopBag.craft.noIngredients')}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 border-t border-[var(--pr-border)] pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[var(--pr-text-muted)]">
                          {t('shopBag.craft.checkLabel')}{' '}
                          <strong className="text-[var(--pr-text)]">
                            {recipeCopy.skillLabel}
                          </strong>{' '}
                          {t('shopBag.craft.difficultyShort', {
                            difficulty: recipe.difficulty,
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRollCraftCheck(recipe.id)}
                          className="pr-target-min inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-teal-text)] transition-colors hover:bg-[var(--pr-accent-teal)]/25"
                        >
                          <D6SuccessIcon size={13} />
                          {t('shopBag.craft.rollCheckButton')}
                        </button>
                      </div>

                      {lastRollText && (
                        <p className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[10px] text-[var(--pr-accent-teal)]">
                          {lastRollText}
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                          <span>{t('shopBag.craft.successesLabel')}</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={
                              craftingSuccessesDraftByRecipe[recipe.id] ??
                              (successes !== undefined ? String(successes) : '')
                            }
                            placeholder={t('shopBag.craft.successesPlaceholder')}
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
                            aria-label={t('shopBag.craft.successesAria', {
                              recipe: recipeCopy.name,
                            })}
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
                          <span>{t('shopBag.craft.createButton')}</span>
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
