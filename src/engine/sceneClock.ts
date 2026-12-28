import { getOwnRecordValue } from '../utils/recordGuards';
import type {
  PokemonInstance,
  SceneClock,
  SceneEnvironmentId,
  TimeOfDayId,
} from '../types';

export const DEFAULT_SCENE_CLOCK: SceneClock = {
  day: 1,
  timeOfDay: 'day',
  environment: 'open',
  sceneCount: 1,
};

export const TIME_OF_DAY_LABELS_IT: Record<TimeOfDayId, string> = {
  day: 'Giorno',
  night: 'Notte',
};

export const SCENE_ENVIRONMENT_LABELS_IT: Record<SceneEnvironmentId, string> = {
  open: 'Aperto',
  cave: 'Caverna',
  water: 'Acqua',
};

export function normalizeSceneClock(
  raw?: Partial<SceneClock> | null,
): SceneClock {
  const day =
    typeof raw?.day === 'number' && Number.isFinite(raw.day)
      ? Math.max(1, Math.floor(raw.day))
      : DEFAULT_SCENE_CLOCK.day;
  const timeOfDay: TimeOfDayId =
    raw?.timeOfDay === 'night' ? 'night' : 'day';
  const environment: SceneEnvironmentId =
    raw?.environment === 'cave' || raw?.environment === 'water'
      ? raw.environment
      : 'open';
  const sceneCount =
    typeof raw?.sceneCount === 'number' && Number.isFinite(raw.sceneCount)
      ? Math.max(1, Math.floor(raw.sceneCount))
      : DEFAULT_SCENE_CLOCK.sceneCount;

  return {
    day,
    timeOfDay,
    environment,
    sceneCount,
  };
}

export interface NarrativeAbilityReminder {
  ownerName?: string;
  pokemonId: string;
  pokemonNickname: string;
  abilityId: string;
  abilityNameIt: string;
  trigger: 'scene' | 'day';
  noteIt: string;
}

interface NarrativeAbilityMeta {
  nameIt: string;
  trigger: 'scene' | 'day';
  noteIt: string;
}

const NARRATIVE_ABILITY_REMINDERS: Record<string, NarrativeAbilityMeta> = {
  raccolta: {
    nameIt: 'Raccolta',
    trigger: 'scene',
    noteIt: 'Può aver trovato un oggetto a fine scena (a discrezione del Master).',
  },
  pickup: {
    nameIt: 'Raccolta',
    trigger: 'scene',
    noteIt: 'Può aver trovato un oggetto a fine scena (a discrezione del Master).',
  },
  raccattapalle: {
    nameIt: 'Raccattapalle',
    trigger: 'scene',
    noteIt: 'Può recuperare una Poké Ball fallita durante la scena.',
  },
  'ball-fetch': {
    nameIt: 'Raccattapalle',
    trigger: 'scene',
    noteIt: 'Può recuperare una Poké Ball fallita durante la scena.',
  },
  mielincetta: {
    nameIt: 'Mielincetta',
    trigger: 'day',
    noteIt: 'Ottiene 1 vasetto di Miele di qualità oggi (vendibile anche a ₽200).',
  },
  'honey-gather': {
    nameIt: 'Mielincetta',
    trigger: 'day',
    noteIt: 'Ottiene 1 vasetto di Miele di qualità oggi (vendibile anche a ₽200).',
  },
  rigenergia: {
    nameIt: 'Rigenergia',
    trigger: 'day',
    noteIt: 'Cura autonomamente fino a 4 PS o 2 Danni Letali fuori lotta oggi.',
  },
  regenerator: {
    nameIt: 'Rigenergia',
    trigger: 'day',
    noteIt: 'Cura autonomamente fino a 4 PS o 2 Danni Letali fuori lotta oggi.',
  },
  'forza-chimica': {
    nameIt: 'Forza Chimica',
    trigger: 'day',
    noteIt: 'Ricaricata la copia abilità giornaliera (1 volta ogni 24 ore).',
  },
  'power-of-alchemy': {
    nameIt: 'Forza Chimica',
    trigger: 'day',
    noteIt: 'Ricaricata la copia abilità giornaliera (1 volta ogni 24 ore).',
  },
};

/**
 * Collects lightweight reminders for narrative/daily/scene abilities (e.g. Raccolta, Mielincetta)
 * present across one or more Pokémon teams when the scene or day advances.
 */
export function getNarrativeAbilityReminders(
  roster: Array<{ ownerName?: string; pokemon: PokemonInstance }>,
  event: 'scene' | 'day' | 'all',
): NarrativeAbilityReminder[] {
  const reminders: NarrativeAbilityReminder[] = [];
  for (const entry of roster) {
    const rawId = (entry.pokemon.abilityId ?? '').trim().toLowerCase();
    const meta = getOwnRecordValue(NARRATIVE_ABILITY_REMINDERS, rawId);
    if (!meta) continue;
    if (event === 'scene' && meta.trigger !== 'scene') continue;
    reminders.push({
      ownerName: entry.ownerName,
      pokemonId: entry.pokemon.instanceId,
      pokemonNickname: entry.pokemon.nickname,
      abilityId: entry.pokemon.abilityId,
      abilityNameIt: meta.nameIt,
      trigger: meta.trigger,
      noteIt: meta.noteIt,
    });
  }
  return reminders;
}
