import type { PokemonInstance } from '../../types';
import { MAX_ACTIVE_TEAM_SIZE, PLAYER_BOUNDS } from './shared';

export type CaughtPokemonDestination = 'added_to_team' | 'sent_to_pc';

export function addCaughtOrObtainedPokemonToLists(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  pokemon: PokemonInstance,
): {
  ok: boolean;
  reason?: string;
  destination: CaughtPokemonDestination;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length < MAX_ACTIVE_TEAM_SIZE) {
    return {
      ok: true,
      destination: 'added_to_team',
      team: [...team, pokemon],
      pcBox,
    };
  }
  if (pcBox.length >= PLAYER_BOUNDS.pcBox) {
    return {
      ok: false,
      reason: `Box PC pieno (limite: ${PLAYER_BOUNDS.pcBox} Pokémon).`,
      destination: 'sent_to_pc',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    destination: 'sent_to_pc',
    team,
    pcBox: [pokemon, ...pcBox],
  };
}

export function depositPokemonToPcBox(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  instanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length <= 1) {
    return {
      ok: false,
      reason:
        'Non puoi depositare l’ultimo Pokémon della squadra (almeno 1 deve restare attivo).',
      team,
      pcBox,
    };
  }
  if (pcBox.length >= PLAYER_BOUNDS.pcBox) {
    return {
      ok: false,
      reason: `Box PC pieno (limite: ${PLAYER_BOUNDS.pcBox} Pokémon).`,
      team,
      pcBox,
    };
  }
  const found = team.find((p) => p.instanceId === instanceId);
  if (!found) {
    return {
      ok: false,
      reason: 'Pokémon non trovato in squadra.',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    team: team.filter((p) => p.instanceId !== instanceId),
    pcBox: [found, ...pcBox],
  };
}

export function withdrawPokemonFromPcBox(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  instanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length >= MAX_ACTIVE_TEAM_SIZE) {
    return {
      ok: false,
      reason:
        'Squadra al completo (max 6 Pokémon): deposita prima qualcuno nel Box.',
      team,
      pcBox,
    };
  }
  const found = pcBox.find((p) => p.instanceId === instanceId);
  if (!found) {
    return {
      ok: false,
      reason: 'Pokémon non trovato nel Box PC.',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    team: [...team, found],
    pcBox: pcBox.filter((p) => p.instanceId !== instanceId),
  };
}

export function swapTeamAndPcBoxPokemon(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  teamInstanceId: string,
  pcBoxInstanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  const teamIdx = team.findIndex((p) => p.instanceId === teamInstanceId);
  const pcIdx = pcBox.findIndex((p) => p.instanceId === pcBoxInstanceId);
  const fromTeam = teamIdx >= 0 ? team[teamIdx] : undefined;
  const fromPc = pcIdx >= 0 ? pcBox[pcIdx] : undefined;
  if (!fromTeam || !fromPc) {
    return {
      ok: false,
      reason: 'Seleziona un Pokémon dalla squadra e uno dal Box PC.',
      team,
      pcBox,
    };
  }
  const nextTeam = [...team];
  const nextPcBox = [...pcBox];
  nextTeam[teamIdx] = fromPc;
  nextPcBox[pcIdx] = fromTeam;
  return {
    ok: true,
    team: nextTeam,
    pcBox: nextPcBox,
  };
}

export function removePokemonFromPcBox(
  pcBox: PokemonInstance[],
  instanceId: string,
): PokemonInstance[] {
  return pcBox.filter((p) => p.instanceId !== instanceId);
}
