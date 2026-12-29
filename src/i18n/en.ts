import type { TranslationKey } from './it';
import { shellEnMessages } from './namespaces/en/shell';
import { sharedEnMessages } from './namespaces/en/shared';
import { arenaEnMessages } from './namespaces/en/arena';
import { playerArenaEnMessages } from './namespaces/en/playerArena';
import { masterArenaEnMessages } from './namespaces/en/masterArena';
import { mapEnMessages } from './namespaces/en/map';
import { contestEnMessages } from './namespaces/en/contest';
import { masterEnMessages } from './namespaces/en/master';
import { teamEnMessages } from './namespaces/en/team';
import { skillCheckEnMessages } from './namespaces/en/skillCheck';
import { privacyEnMessages } from './namespaces/en/privacy';
import { trainerEnMessages } from './namespaces/en/trainer';
import { pokedexEnMessages } from './namespaces/en/pokedex';
import { journalEnMessages } from './namespaces/en/journal';
import { shopBagEnMessages } from './namespaces/en/shopBag';
import { helpEnMessages } from './namespaces/en/help';

export const enMessages: Record<TranslationKey, string> = {
  ...shellEnMessages,
  ...sharedEnMessages,
  ...arenaEnMessages,
  ...playerArenaEnMessages,
  ...masterArenaEnMessages,
  ...mapEnMessages,
  ...contestEnMessages,
  ...masterEnMessages,
  ...teamEnMessages,
  ...skillCheckEnMessages,
  ...privacyEnMessages,
  ...trainerEnMessages,
  ...pokedexEnMessages,
  ...journalEnMessages,
  ...shopBagEnMessages,
  ...helpEnMessages,
};
