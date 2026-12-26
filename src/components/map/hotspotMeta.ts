import {
  Dices,
  Heart,
  Info,
  ShoppingBag,
  Signpost,
  Swords,
  User,
} from 'lucide-react';
import type { MapHotspotActionKind } from '../../types';
import { getContrastTextForHex } from '../icons/iconTypes';

export const HOTSPOT_KIND_META: Record<
  MapHotspotActionKind,
  {
    label: string;
    color: string;
    inkColor: '#FFFFFF' | '#111110';
    icon: typeof Info;
  }
> = {
  shop: {
    label: 'Shop / Market',
    color: '#D99B26',
    inkColor: getContrastTextForHex('#D99B26'),
    icon: ShoppingBag,
  },
  map_link: {
    label: 'Collegamento Mappa',
    color: '#267D73',
    inkColor: getContrastTextForHex('#267D73'),
    icon: Signpost,
  },
  arena: {
    label: 'Campo di Lotta',
    color: '#B82525',
    inkColor: getContrastTextForHex('#B82525'),
    icon: Swords,
  },
  pokecenter: {
    label: 'Centro Pokémon',
    color: '#1E6B40',
    inkColor: getContrastTextForHex('#1E6B40'),
    icon: Heart,
  },
  skill_check: {
    label: 'Prova Abilità',
    color: '#844294',
    inkColor: getContrastTextForHex('#844294'),
    icon: Dices,
  },
  info: {
    label: 'Luogo / Info',
    color: '#43669E',
    inkColor: getContrastTextForHex('#43669E'),
    icon: Info,
  },
  npc: {
    label: 'PNG / Incontro',
    color: '#5D732D',
    inkColor: getContrastTextForHex('#5D732D'),
    icon: User,
  },
};
