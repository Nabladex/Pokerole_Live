import {
  Dices,
  Heart,
  Info,
  ShoppingBag,
  Signpost,
  Swords,
  User,
} from 'lucide-react';
import {
  getLanguage,
  translate,
  type AppLanguage,
  type TranslationKey,
} from '../../i18n';
import type { MapHotspotActionKind } from '../../types';
import { getContrastTextForHex } from '../icons/iconTypes';

export interface HotspotKindMeta {
  /** @deprecated Use `getHotspotKindLabel(kind, lang)` or `t(meta.labelKey)` instead. */
  label: string;
  labelKey: TranslationKey;
  color: string;
  inkColor: '#FFFFFF' | '#111110';
  icon: typeof Info;
}

export const HOTSPOT_KIND_META: Record<MapHotspotActionKind, HotspotKindMeta> = {
  shop: {
    label: 'Shop / Market',
    labelKey: 'map.hotspot.kind.shop',
    color: '#D99B26',
    inkColor: getContrastTextForHex('#D99B26'),
    icon: ShoppingBag,
  },
  map_link: {
    label: 'Collegamento Mappa',
    labelKey: 'map.hotspot.kind.mapLink',
    color: '#267D73',
    inkColor: getContrastTextForHex('#267D73'),
    icon: Signpost,
  },
  arena: {
    label: 'Campo di Lotta',
    labelKey: 'map.hotspot.kind.arena',
    color: '#B82525',
    inkColor: getContrastTextForHex('#B82525'),
    icon: Swords,
  },
  pokecenter: {
    label: 'Centro Pokémon',
    labelKey: 'map.hotspot.kind.pokecenter',
    color: '#1E6B40',
    inkColor: getContrastTextForHex('#1E6B40'),
    icon: Heart,
  },
  skill_check: {
    label: 'Prova Abilità',
    labelKey: 'map.hotspot.kind.skillCheck',
    color: '#844294',
    inkColor: getContrastTextForHex('#844294'),
    icon: Dices,
  },
  info: {
    label: 'Luogo / Info',
    labelKey: 'map.hotspot.kind.info',
    color: '#43669E',
    inkColor: getContrastTextForHex('#43669E'),
    icon: Info,
  },
  npc: {
    label: 'PNG / Incontro',
    labelKey: 'map.hotspot.kind.npc',
    color: '#5D732D',
    inkColor: getContrastTextForHex('#5D732D'),
    icon: User,
  },
};

export function getHotspotKindMeta(
  kind: MapHotspotActionKind,
): HotspotKindMeta {
  return HOTSPOT_KIND_META[kind] ?? HOTSPOT_KIND_META.info;
}

export function getHotspotKindLabel(
  kind: MapHotspotActionKind,
  lang: AppLanguage = getLanguage(),
): string {
  const meta = getHotspotKindMeta(kind);
  return translate(meta.labelKey, undefined, lang);
}
