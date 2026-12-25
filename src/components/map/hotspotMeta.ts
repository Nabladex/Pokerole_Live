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

export const HOTSPOT_KIND_META: Record<
  MapHotspotActionKind,
  { label: string; color: string; icon: typeof Info }
> = {
  shop: { label: 'Shop / Market', color: '#D99B26', icon: ShoppingBag },
  map_link: { label: 'Collegamento Mappa', color: '#267D73', icon: Signpost },
  arena: { label: 'Campo di Lotta', color: '#B82525', icon: Swords },
  pokecenter: { label: 'Centro Pokémon', color: '#1E6B40', icon: Heart },
  skill_check: { label: 'Prova Abilità', color: '#844294', icon: Dices },
  info: { label: 'Luogo / Info', color: '#43669E', icon: Info },
  npc: { label: 'PNG / Incontro', color: '#5D732D', icon: User },
};
