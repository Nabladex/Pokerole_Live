import { markSpeciesCaught } from '../../engine/trainer';
import { formatLocalizedTime } from '../../i18n/locale';
import {
  addCaughtOrObtainedPokemonToLists,
  depositPokemonToPcBox as depositPokemonToPcBoxHelper,
  removePokemonFromPcBox,
  swapTeamAndPcBoxPokemon,
  withdrawPokemonFromPcBox as withdrawPokemonFromPcBoxHelper,
  type CaughtPokemonDestination,
} from '../../services/roomHelpers/pcBoxLists';
import type { CombatLogEntry, PokemonInstance } from '../../types';
import { useGameStore } from '../useGameStore';

export function addCaughtOrObtainedPokemon(
  pokemon: PokemonInstance,
): {
  ok: boolean;
  reason?: string;
  destination: CaughtPokemonDestination;
} {
  const state = useGameStore.getState();
  const res = addCaughtOrObtainedPokemonToLists(state.team, state.box, pokemon);
  if (res.ok === false) {
    return {
      ok: false,
      reason: res.reason,
      destination: res.destination,
    };
  }
  useGameStore.setState({
    team: res.team,
    box: res.pcBox,
    trainer: {
      ...state.trainer,
      pcBox: res.pcBox,
      pokedex: markSpeciesCaught(state.trainer.pokedex, pokemon.speciesId),
    },
    ...(res.destination === 'added_to_team'
      ? { selectedTeamId: pokemon.instanceId }
      : {}),
  });
  return { ok: true, destination: res.destination };
}

export function giftLocalPokemon(
  pokemon: PokemonInstance,
  sourceLabel?: string,
): {
  ok: boolean;
  reason?: string;
  destination: CaughtPokemonDestination;
} {
  const state = useGameStore.getState();
  const giftedPokemon: PokemonInstance = { ...pokemon, isWild: false };
  const res = addCaughtOrObtainedPokemonToLists(
    state.team,
    state.box,
    giftedPokemon,
  );
  if (res.ok === false) {
    return {
      ok: false,
      reason: res.reason,
      destination: res.destination,
    };
  }
  const destLabel =
    res.destination === 'added_to_team' ? 'in Squadra' : 'nel Box PC';
  const sourceSuffix = sourceLabel?.trim() ? ` (${sourceLabel.trim()})` : '';
  const logEntry: CombatLogEntry = {
    id: `log-gift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: formatLocalizedTime(new Date(), {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round: state.arena.round,
    kind: 'info',
    text: `🎁 Il Master ha consegnato ${giftedPokemon.nickname} a ${state.trainer.name} (${destLabel})${sourceSuffix}.`,
  };
  useGameStore.setState({
    team: res.team,
    box: res.pcBox,
    trainer: {
      ...state.trainer,
      pcBox: res.pcBox,
      pokedex: markSpeciesCaught(
        state.trainer.pokedex,
        giftedPokemon.speciesId,
      ),
    },
    arena: {
      ...state.arena,
      combatLog: [logEntry, ...state.arena.combatLog].slice(0, 40),
    },
    ...(res.destination === 'added_to_team'
      ? { selectedTeamId: giftedPokemon.instanceId }
      : {}),
  });
  return { ok: true, destination: res.destination };
}

export function removePokemonFromBox(instanceId: string): void {
  useGameStore.setState((state) => {
    const nextBox = removePokemonFromPcBox(state.box, instanceId);
    return {
      box: nextBox,
      trainer: { ...state.trainer, pcBox: nextBox },
    };
  });
}

export function depositPokemonToPcBox(
  instanceId: string,
): { ok: boolean; reason?: string } {
  const state = useGameStore.getState();
  const res = depositPokemonToPcBoxHelper(state.team, state.box, instanceId);
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const nextSelected =
    state.selectedTeamId === instanceId
      ? (res.team[0]?.instanceId ?? null)
      : state.selectedTeamId;
  useGameStore.setState({
    team: res.team,
    box: res.pcBox,
    trainer: { ...state.trainer, pcBox: res.pcBox },
    selectedTeamId: nextSelected,
  });
  return { ok: true };
}

export function withdrawPokemonFromPcBox(
  instanceId: string,
): { ok: boolean; reason?: string } {
  const state = useGameStore.getState();
  const res = withdrawPokemonFromPcBoxHelper(state.team, state.box, instanceId);
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  useGameStore.setState({
    box: res.pcBox,
    team: res.team,
    trainer: { ...state.trainer, pcBox: res.pcBox },
    selectedTeamId: instanceId,
  });
  return { ok: true };
}

export function swapTeamAndPcBox(
  teamInstanceId: string,
  pcBoxInstanceId: string,
): { ok: boolean; reason?: string } {
  const state = useGameStore.getState();
  const res = swapTeamAndPcBoxPokemon(
    state.team,
    state.box,
    teamInstanceId,
    pcBoxInstanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  useGameStore.setState({
    team: res.team,
    box: res.pcBox,
    trainer: { ...state.trainer, pcBox: res.pcBox },
    selectedTeamId:
      state.selectedTeamId === teamInstanceId
        ? pcBoxInstanceId
        : state.selectedTeamId,
  });
  return { ok: true };
}
