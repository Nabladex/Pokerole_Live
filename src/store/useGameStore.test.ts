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

  it('resets active 2v2 arena state on local JSON import while preserving MasterBattleOptions and imported combatant IDs', () => {
    useGameStore.getState().loadDemoSession('Marco');
    const exportedJson = useGameStore.getState().exportStateJson();

    useGameStore.setState((state) => ({
      arena: {
        ...state.arena,
        battleStatus: 'active',
        attackerId: 'stale-ally-1',
        defenderId: 'stale-foe-1',
        round: 4,
        attackerActionNumber: 3,
        defenderActionNumber: 2,
        attackerModifiers: { strength: 2 },
        defenderModifiers: { defense: -1 },
        attackerModifierChannels: { strength: { buff: 2, debuff: 0 } },
        defenderModifierChannels: { defense: { buff: 0, debuff: -1 } },
        modifiersByRefId: {
          'stale-ally-1': { strength: 2, dexterity: 1 },
          'stale-foe-1': { defense: -2 },
        },
        modifierChannelsByRefId: {
          'stale-ally-1': { strength: { buff: 2, debuff: 0 } },
          'stale-foe-1': { defense: { buff: 0, debuff: -2 } },
        },
        battlefield: {
          terrain: 'electric',
          attackerHazards: ['stealth-rock', 'spikes'],
          defenderHazards: ['toxic-spikes'],
          attackerScreens: ['reflect'],
          defenderScreens: ['light-screen'],
          battleFormat: '2v2',
          allySideIds: ['stale-ally-1', 'stale-ally-2'],
          foeSideIds: ['stale-foe-1', 'stale-foe-2'],
          extraAttackerIds: ['stale-ally-2'],
          extraDefenderIds: ['stale-foe-2'],
          attackerChargingMoveId: 'solar-beam',
          defenderChargingMoveId: 'fly',
          attackerMustRecharge: true,
          defenderMustRecharge: true,
          attackerTransform: { kind: 'mega' },
          defenderTransform: { kind: 'terastallize', teraType: 'Electric' },
          transformsByRefId: {
            'stale-ally-1': { kind: 'mega' },
            'stale-foe-1': { kind: 'dynamax', roundsRemaining: 2 },
          },
          mustRechargeByRefId: { 'stale-ally-1': true },
          dynamaxUsedInBattle: true,
          teraUsedInBattle: true,
          zMoveUsedInBattle: true,
          attackerCover: 'half',
          defenderCover: 'quarter',
          envChallenge: 'on-fire',
          weatherRoundsLeft: 3,
          terrainRoundsLeft: 2,
          screenRoundsLeft: {
            attacker: { reflect: 3 },
            defender: { 'light-screen': 2 },
          },
          attackerTailwindRounds: 2,
          defenderTailwindRounds: 1,
          trickRoomActive: true,
          selectedTargetIds: ['stale-foe-1', 'stale-foe-2'],
          activeRedirections: [
            {
              refId: 'stale-ally-2',
              side: 'ally',
              kind: 'follow_me',
              sourceLabel: 'Clefairy',
              round: 4,
            },
          ],
          ballFetchTriggeredByRefIds: ['stale-ally-1'],
        },
        combatLog: [
          {
            id: 'log-stale-1',
            timestamp: '12:00:00',
            round: 4,
            kind: 'attack',
            text: 'Stale combat entry from previous 2v2 battle',
          },
        ],
        turnTracker: {
          ...state.arena.turnTracker!,
          active: true,
          round: 4,
        },
        activeNpcTrainerId: 'npc-rival',
        allowFreeTransformations: true,
        dynamaxSpotActive: true,
        hideMoveEffectiveness: true,
        freePokeballs: true,
        lockManualPokedexAdd: true,
      },
    }));

    const importRes = useGameStore.getState().importStateJson(exportedJson);
    expect(importRes).toEqual({ ok: true, count: 2 });

    const { arena } = useGameStore.getState();
    expect(arena.battleStatus).toBe('idle');
    expect(arena.attackerId).toBe('starter-bulbasaur');
    expect(arena.defenderId).toBe('wild-pidgey-initial');
    expect(arena.round).toBe(1);
    expect(arena.attackerActionNumber).toBe(1);
    expect(arena.defenderActionNumber).toBe(1);
    expect(arena.attackerModifiers).toEqual({});
    expect(arena.defenderModifiers).toEqual({});
    expect(arena.attackerModifierChannels).toEqual({});
    expect(arena.defenderModifierChannels).toEqual({});
    expect(arena.modifiersByRefId).toEqual({});
    expect(arena.modifierChannelsByRefId).toEqual({});
    expect(arena.combatLog).toEqual([]);
    expect(arena.turnTracker?.active).toBe(false);
    expect(arena.pendingReaction).toBeNull();
    expect(arena.pendingReactions).toEqual([]);
    expect(arena.activeNpcTrainerId).toBeNull();
    expect(arena.pendingEntryAbilities).toEqual([]);

    expect(arena.battlefield).toBeDefined();
    expect(arena.battlefield?.battleFormat).toBe('1v1');
    expect(arena.battlefield?.terrain).toBe('none');
    expect(arena.battlefield?.attackerHazards).toEqual([]);
    expect(arena.battlefield?.defenderHazards).toEqual([]);
    expect(arena.battlefield?.attackerScreens).toEqual([]);
    expect(arena.battlefield?.defenderScreens).toEqual([]);
    expect(arena.battlefield?.allySideIds).toEqual([]);
    expect(arena.battlefield?.foeSideIds).toEqual([]);
    expect(arena.battlefield?.extraAttackerIds).toEqual([]);
    expect(arena.battlefield?.extraDefenderIds).toEqual([]);
    expect(arena.battlefield?.selectedTargetIds).toEqual([]);
    expect(arena.battlefield?.activeRedirections).toEqual([]);
    expect(arena.battlefield?.ballFetchTriggeredByRefIds).toEqual([]);
    expect(arena.battlefield?.attackerChargingMoveId).toBeNull();
    expect(arena.battlefield?.defenderChargingMoveId).toBeNull();
    expect(arena.battlefield?.attackerMustRecharge).toBe(false);
    expect(arena.battlefield?.defenderMustRecharge).toBe(false);
    expect(arena.battlefield?.attackerTransform).toBeUndefined();
    expect(arena.battlefield?.defenderTransform).toBeUndefined();
    expect(arena.battlefield?.transformsByRefId).toBeUndefined();
    expect(arena.battlefield?.mustRechargeByRefId).toBeUndefined();
    expect(arena.battlefield?.dynamaxUsedInBattle).toBeUndefined();
    expect(arena.battlefield?.teraUsedInBattle).toBeUndefined();
    expect(arena.battlefield?.zMoveUsedInBattle).toBeUndefined();
    expect(arena.battlefield?.attackerCover).toBeUndefined();
    expect(arena.battlefield?.defenderCover).toBeUndefined();
    expect(arena.battlefield?.envChallenge).toBeUndefined();
    expect(arena.battlefield?.weatherRoundsLeft).toBeUndefined();
    expect(arena.battlefield?.terrainRoundsLeft).toBeUndefined();
    expect(arena.battlefield?.screenRoundsLeft).toBeUndefined();
    expect(arena.battlefield?.attackerTailwindRounds).toBeUndefined();
    expect(arena.battlefield?.defenderTailwindRounds).toBeUndefined();
    expect(arena.battlefield?.trickRoomActive).toBeUndefined();

    expect(arena.allowFreeTransformations).toBe(true);
    expect(arena.dynamaxSpotActive).toBe(true);
    expect(arena.hideMoveEffectiveness).toBe(true);
    expect(arena.freePokeballs).toBe(true);
    expect(arena.lockManualPokedexAdd).toBe(true);
  });
});
