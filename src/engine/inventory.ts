import type { Trainer } from '../types';

export function getInventoryCount(
  trainer: Trainer,
  itemId: string,
): number {
  const raw = trainer.inventory?.[itemId];
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function adjustInventory(
  trainer: Trainer,
  itemId: string,
  delta: number,
): Trainer {
  if (!Number.isFinite(delta)) return trainer;
  const prev = trainer.inventory ?? {};
  const currentRaw = prev[itemId];
  const currentQty =
    typeof currentRaw === 'number' && Number.isFinite(currentRaw) ? currentRaw : 0;
  const nextQty = Math.max(0, currentQty + Math.trunc(delta));
  const nextInv: Record<string, number> = { ...prev };
  if (nextQty <= 0) {
    delete nextInv[itemId];
  } else {
    nextInv[itemId] = nextQty;
  }
  return {
    ...trainer,
    inventory: nextInv,
  };
}
