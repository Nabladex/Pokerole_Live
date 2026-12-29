import { afterEach, describe, expect, it } from 'vitest';
import { useGameStore } from './useGameStore';

const freshInitialState = useGameStore.getInitialState();

afterEach(() => {
  useGameStore.setState(freshInitialState, true);
});

describe('useGameStore clean default session and opt-in demo party', () => {
  it('initializes fresh local sessions with empty team, selectedTeamId null, and empty wildRoster', () => {
    expect(freshInitialState.team).toEqual([]);
    expect(freshInitialState.selectedTeamId).toBeNull();
    expect(freshInitialState.wildRoster).toEqual([]);
    expect(freshInitialState.uiRole).toBeNull();
    expect(freshInitialState.activeTab).toBe('team');
    expect(freshInitialState.pendingOpenAddPokemon).toBe(false);
  });

  it('loads the demo party via loadDemoSession while preserving the entered trainer name', () => {
    useGameStore.setState({
      pendingOpenAddPokemon: true,
      pendingInviteRoomCode: 'PIKA-1234',
      roomDialogOpen: true,
      roomDialogIntent: 'join',
    });

    useGameStore.getState().loadDemoSession('  Marco  ');

    const next = useGameStore.getState();
    expect(next.trainer.name).toBe('Marco');
    expect(next.team.map((p) => p.instanceId)).toEqual([
      'starter-bulbasaur',
      'starter-pikachu',
    ]);
    expect(next.team.map((p) => p.nickname)).toEqual(['Bulbasaur', 'Sparky']);
    expect(next.selectedTeamId).toBe('starter-bulbasaur');
    expect(next.wildRoster.map((p) => p.instanceId)).toEqual([
      'wild-pidgey-initial',
    ]);
    expect(next.uiRole).toBe('player');
    expect(next.activeTab).toBe('team');
    expect(next.pendingOpenAddPokemon).toBe(false);
    expect(next.roomDialogOpen).toBe(false);
    expect(next.roomDialogIntent).toBeNull();
    expect(next.pendingInviteRoomCode).toBeNull();
  });

  it('preserves an already-entered trainer name when loadDemoSession is called without arguments', () => {
    useGameStore.getState().updateTrainer({ name: 'Giulia' });
    useGameStore.getState().loadDemoSession();

    const next = useGameStore.getState();
    expect(next.trainer.name).toBe('Giulia');
    expect(next.team).toHaveLength(2);
    expect(next.wildRoster).toHaveLength(1);
    expect(next.uiRole).toBe('player');
    expect(next.activeTab).toBe('team');
    expect(next.pendingOpenAddPokemon).toBe(false);
  });

  it('keeps resetToDefaults and resetLocalSession behavior intact', () => {
    useGameStore.getState().resetToDefaults();
    const afterDefaults = useGameStore.getState();
    expect(afterDefaults.team.map((p) => p.instanceId)).toEqual([
      'starter-bulbasaur',
      'starter-pikachu',
    ]);
    expect(afterDefaults.selectedTeamId).toBe('starter-bulbasaur');
    expect(afterDefaults.wildRoster.map((p) => p.instanceId)).toEqual([
      'wild-pidgey-initial',
    ]);
    expect(afterDefaults.uiRole).toBeNull();

    useGameStore.getState().updateTrainer({ name: 'Marco' });
    const resetRes = useGameStore
      .getState()
      .resetLocalSession({ preserveTrainerName: true });
    expect(resetRes).toEqual({ ok: true });

    const afterLocalReset = useGameStore.getState();
    expect(afterLocalReset.trainer.name).toBe('Marco');
    expect(afterLocalReset.team).toEqual([]);
    expect(afterLocalReset.selectedTeamId).toBeNull();
    expect(afterLocalReset.wildRoster).toEqual([]);
    expect(afterLocalReset.uiRole).toBeNull();
  });

  it('preserves existing saved Pokemon through persist merge and JSON import', () => {
    useGameStore.getState().loadDemoSession('Marco');
    const savedState = useGameStore.getState();
    const exportedJson = savedState.exportStateJson();

    const persistOptions = useGameStore.persist.getOptions();
    const merged = persistOptions.merge?.(
      {
        trainer: savedState.trainer,
        team: savedState.team,
        selectedTeamId: savedState.selectedTeamId,
        wildRoster: savedState.wildRoster,
        uiRole: 'player',
      },
      freshInitialState,
    );
    expect(merged?.team.map((p) => p.instanceId)).toEqual([
      'starter-bulbasaur',
      'starter-pikachu',
    ]);
    expect(merged?.selectedTeamId).toBe('starter-bulbasaur');
    expect(merged?.wildRoster.map((p) => p.instanceId)).toEqual([
      'wild-pidgey-initial',
    ]);

    useGameStore.setState(freshInitialState, true);
    const importRes = useGameStore.getState().importStateJson(exportedJson);
    expect(importRes).toEqual({ ok: true, count: 2 });
    expect(useGameStore.getState().team.map((p) => p.instanceId)).toEqual([
      'starter-bulbasaur',
      'starter-pikachu',
    ]);
  });
});
