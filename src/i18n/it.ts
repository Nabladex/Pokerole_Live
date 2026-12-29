import { shellItMessages } from './namespaces/it/shell';
import { sharedItMessages } from './namespaces/it/shared';
import { arenaItMessages } from './namespaces/it/arena';
import { playerArenaItMessages } from './namespaces/it/playerArena';
import { masterArenaItMessages } from './namespaces/it/masterArena';
import { mapItMessages } from './namespaces/it/map';
import { contestItMessages } from './namespaces/it/contest';
import { masterItMessages } from './namespaces/it/master';
import { teamItMessages } from './namespaces/it/team';
import { skillCheckItMessages } from './namespaces/it/skillCheck';
import { privacyItMessages } from './namespaces/it/privacy';
import { trainerItMessages } from './namespaces/it/trainer';
import { pokedexItMessages } from './namespaces/it/pokedex';
import { journalItMessages } from './namespaces/it/journal';
import { shopBagItMessages } from './namespaces/it/shopBag';
import { helpItMessages } from './namespaces/it/help';

export const itMessages = {
  ...shellItMessages,
  ...sharedItMessages,
  ...arenaItMessages,
  ...playerArenaItMessages,
  ...masterArenaItMessages,
  ...mapItMessages,
  ...contestItMessages,
  ...masterItMessages,
  ...teamItMessages,
  ...skillCheckItMessages,
  ...privacyItMessages,
  ...trainerItMessages,
  ...pokedexItMessages,
  ...journalItMessages,
  ...shopBagItMessages,
  ...helpItMessages,
} as const;

export type TranslationKey = keyof typeof itMessages;
