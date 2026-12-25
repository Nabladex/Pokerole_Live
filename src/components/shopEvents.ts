import type { ItemCategory } from '../types';

export const SHOP_OPEN_EVENT = 'pokerole:open-shop';

export interface ShopOpenEventDetail {
  tab?: 'bag' | 'shop' | 'craft';
  category?: ItemCategory | 'all';
  contextTitle?: string | null;
}
