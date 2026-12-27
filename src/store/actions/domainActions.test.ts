import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContestState } from '../../engine/contests';
import { DEFAULT_MANUAL_NEW_DAY_OPTIONS, type PokemonInstance } from '../../types';
import { useGameStore } from '../useGameStore';
import {
  clearArenaPendingReactions,
  completeBattleWithRewards,
  setArenaAttacker,
  setArenaDefender,
  setArenaPendingReactions,
} from './arenaActions';
import {
  awardLocalContestRibbon,
  rollLocalContestIntro,
} from './contestActions';
import { mutateLocalMapState } from './mapActions';
import {
  addCaughtOrObtainedPokemon,
  depositPokemonToPcBox,
  withdrawPokemonFromPcBox,
} from './pcBoxActions';
import {
  advanceLocalExtendedCheckRound,
  applyLocalGroupReward,
  applyLocalMedicineTreatment,
  closeLocalExtendedCheck,
  runLocalManualNewDayTick,
  startLocalExtendedCheck,
  submitLocalExtendedCheckContribution,
} from './progressionActions';

function makePokemon(id: string, nickname: string): PokemonInstance {
  const base = useGameStore.getState().team[0];
  return {
    ...base,
    instanceId: id,
    nickname,
  };
}

describe('Lazy store domain actions', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  it('arenaActions updates attacker, defender, and pending reactions', () => {
    setArenaAttacker('atk-1');
    setArenaDefender('def-1');
    expect(useGameStore.getState().arena.attackerId).toBe('atk-1');
    expect(useGameStore.getState().arena.defenderId).toBe('def-1');

    setArenaPendingReactions([
      {
        id: 'rx-1',
        createdAt: 1,
        attackerRefId: 'atk-1',
        attackerName: 'Bulbasaur',
        defenderRefId: 'def-1',
        defenderName: 'Charmander',
        moveId: 'azione',
        moveName: 'Azione',
        accuracySuccesses: 2,
        status: 'pending',
      },
    ]);
    expect(useGameStore.getState().arena.pendingReactions).toHaveLength(1);

    clearArenaPendingReactions();
    expect(useGameStore.getState().arena.pendingReactions).toEqual([]);
    expect(useGameStore.getState().arena.pendingReaction).toBeNull();
  });

  it('progressionActions handles group rewards and extended checks lifecycle', () => {
    const startMoney = useGameStore.getState().trainer.money;
    applyLocalGroupReward({ moneyDelta: 250, tpDelta: 1 });
    expect(useGameStore.getState().trainer.money).toBe(startMoney + 250);

    startLocalExtendedCheck({
      title: 'Scalata Monte Luna',
      targetSuccesses: 3,
      maxRounds: 4,
    });
    expect(useGameStore.getState().extendedCheck?.status).toBe('active');

    const contrib = submitLocalExtendedCheckContribution({
      playerId: 'local-player',
      playerName: 'Alex',
      actorName: 'Alex',
      diceRolled: 4,
      successes: 2,
      note: 'Buon appiglio',
    });
    expect(contrib).not.toBeNull();
    expect(useGameStore.getState().extendedCheck?.currentSuccesses).toBe(2);

    const adv = advanceLocalExtendedCheckRound();
    expect(adv).not.toBeNull();
    expect(useGameStore.getState().extendedCheck?.currentRound).toBe(2);

    const closed = closeLocalExtendedCheck('failed');
    expect(closed).not.toBeNull();
    expect(useGameStore.getState().extendedCheck?.status).toBe('failed');
  });

  it('pcBoxActions adds caught pokemon and deposits/withdraws with team guards', () => {
    const caught = makePokemon('caught-test-1', 'BulbaTest');
    const addRes = addCaughtOrObtainedPokemon(caught);
    expect(addRes.destination).toBe('added_to_team');
    expect(
      useGameStore.getState().team.some((p) => p.instanceId === 'caught-test-1'),
    ).toBe(true);

    const depRes = depositPokemonToPcBox('caught-test-1');
    expect(depRes.ok).toBe(true);
    expect(
      useGameStore.getState().box.some((p) => p.instanceId === 'caught-test-1'),
    ).toBe(true);

    const wdRes = withdrawPokemonFromPcBox('caught-test-1');
    expect(wdRes.ok).toBe(true);
    expect(
      useGameStore.getState().team.some((p) => p.instanceId === 'caught-test-1'),
    ).toBe(true);
  });

  it('contestActions rolls intro and awards ribbon to trainer', () => {
    const contest = createContestState({
      title: 'Gara Classe',
      category: 'cool',
      rank: 'starter',
      maxRounds: 2,
      participants: [
        {
          id: 'p-1',
          refId: 'starter-bulbasaur',
          name: 'Bulbasaur',
          speciesId: 'bulbasaur',
          ownerName: 'Alex',
          socialStats: {
            cool: 3,
            beauty: 2,
            cute: 2,
            clever: 2,
            tough: 2,
          },
          performSkill: 2,
        },
      ],
    });
    useGameStore.getState().setLocalActiveContest(contest);

    const intro = rollLocalContestIntro('p-1', 1);
    expect(intro).not.toBeNull();
    expect(
      useGameStore.getState().activeContest?.participants[0].introCompleted,
    ).toBe(true);

    const ribbon = awardLocalContestRibbon();
    expect(ribbon.ok).toBe(true);
    expect(ribbon.ribbonName).toBeTruthy();
    expect(useGameStore.getState().trainer.ribbons).toContain(
      ribbon.ribbonName,
    );
  });

  it('mapActions mutates local map state', () => {
    const beforeUpdatedAt = useGameStore.getState().mapState.updatedAt;
    const beforeFog = Boolean(
      useGameStore.getState().mapState.maps[0]?.fogEnabled,
    );
    mutateLocalMapState((prev) => ({
      ...prev,
      maps: prev.maps.map((m, idx) =>
        idx === 0 ? { ...m, fogEnabled: !beforeFog } : m,
      ),
    }));
    expect(useGameStore.getState().mapState.maps[0]?.fogEnabled).toBe(
      !beforeFog,
    );
    expect(useGameStore.getState().mapState.updatedAt).toBeGreaterThanOrEqual(
      beforeUpdatedAt,
    );
  });

  it('runLocalManualNewDayTick guards non-finite/negative days and normalizes sceneClock', () => {
    useGameStore.setState({
      sceneClock: {
        day: Number.NaN,
        timeOfDay: 'night',
        environment: 'water',
        sceneCount: -5,
      },
    });

    const infReport = runLocalManualNewDayTick({
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: Number.POSITIVE_INFINITY,
      },
      speciesMap: {},
    });
    expect(infReport.daysAdvanced).toBe(0);
    expect(useGameStore.getState().sceneClock).toEqual({
      day: 1,
      timeOfDay: 'night',
      environment: 'water',
      sceneCount: 1,
    });

    const nanReport = runLocalManualNewDayTick({
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: Number.NaN,
      },
      speciesMap: {},
    });
    expect(nanReport.daysAdvanced).toBe(0);
    expect(useGameStore.getState().sceneClock.day).toBe(1);

    const negReport = runLocalManualNewDayTick({
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: -4,
      },
      speciesMap: {},
    });
    expect(negReport.daysAdvanced).toBe(0);
    expect(useGameStore.getState().sceneClock.day).toBe(1);

    const validReport = runLocalManualNewDayTick({
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 2,
      },
      speciesMap: {},
    });
    expect(validReport.daysAdvanced).toBe(2);
    expect(useGameStore.getState().sceneClock.day).toBe(3);
  });

  it('completeBattleWithRewards ignores non-finite reward deltas while preserving arena cleanup', () => {
    for (const nonFinite of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      useGameStore.getState().resetToDefaults();
      const baseTeam = useGameStore.getState().team;
      const pkmn1 = {
        ...baseTeam[0],
        instanceId: 'battle-pkmn-1',
        trainingPoints: 4,
      };
      useGameStore.setState((prev) => ({
        trainer: { ...prev.trainer, money: 500 },
        team: [pkmn1],
        weather: 'rain',
        arena: {
          ...prev.arena,
          battleStatus: 'active',
          attackerId: pkmn1.instanceId,
          defenderId: 'wild-1',
          round: 3,
        },
      }));

      completeBattleWithRewards({
        grantRewards: true,
        cleanArena: true,
        moneyDelta: nonFinite,
        trainingPointsDelta: nonFinite,
      });

      const after = useGameStore.getState();
      expect(after.trainer.money).toBe(500);
      expect(Number.isFinite(after.trainer.money)).toBe(true);
      expect(after.team[0].trainingPoints).toBe(4);
      expect(Number.isFinite(after.team[0].trainingPoints)).toBe(true);
      expect(after.weather).toBe('none');
      expect(after.arena.battleStatus).toBe('idle');
      expect(after.arena.attackerId).toBeNull();
      expect(after.arena.defenderId).toBeNull();
      expect(after.arena.round).toBe(1);
    }
  });

  it('completeBattleWithRewards applies valid integer deltas, filters participants, and sanitizes non-finite base values', () => {
    const base = useGameStore.getState().team[0];
    const participant: PokemonInstance = {
      ...base,
      instanceId: 'participant-1',
      trainingPoints: Number.NaN,
    };
    const benched: PokemonInstance = {
      ...base,
      instanceId: 'benched-1',
      trainingPoints: 7,
    };
    useGameStore.setState((prev) => ({
      trainer: { ...prev.trainer, money: Number.NaN },
      team: [participant, benched],
      weather: 'harsh-sunlight',
      arena: {
        ...prev.arena,
        battleStatus: 'active',
        attackerId: participant.instanceId,
        defenderId: 'wild-2',
        round: 4,
      },
    }));

    completeBattleWithRewards({
      grantRewards: true,
      cleanArena: true,
      moneyDelta: 350.9,
      trainingPointsDelta: 2.7,
      participantPokemonIds: ['participant-1'],
    });

    const after = useGameStore.getState();
    expect(after.trainer.money).toBe(350);
    expect(after.team[0].trainingPoints).toBe(2);
    expect(after.team[1].trainingPoints).toBe(7);
    expect(after.weather).toBe('none');
    expect(after.arena.battleStatus).toBe('idle');
    expect(after.arena.attackerId).toBeNull();
    expect(after.arena.defenderId).toBeNull();
    expect(after.arena.round).toBe(1);
  });

  it('applyLocalMedicineTreatment forwards isReviveItem for custom revive items and caps recovery at 1 PS', () => {
    const base = useGameStore.getState().team[0];
    const faintedMon: PokemonInstance = {
      ...base,
      instanceId: 'ko-custom-revive',
      nickname: 'FaintedMon',
      currentHp: 0,
      lethalDamage: 1,
      lethalDamageStabilized: false,
    };
    useGameStore.setState((prev) => ({
      trainer: {
        ...prev.trainer,
        inventory: { 'erba-curativa-custom': 2 },
      },
      team: [faintedMon],
    }));

    const res = applyLocalMedicineTreatment({
      pokemonId: 'ko-custom-revive',
      targetMaxHp: 8,
      successes: 3,
      mode: 'hp',
      consumedItemId: 'erba-curativa-custom',
      isReviveItem: true,
    });

    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.team[0].currentHp).toBe(1);
    expect(after.team[0].lethalDamageStabilized).toBe(true);
    expect(after.trainer.inventory?.['erba-curativa-custom']).toBe(1);
  });

  it('completeBattleWithRewards triggers Raccattapalle, credits rank-appropriate Poké Ball, and logs the find', () => {
    const base = useGameStore.getState().team[0];
    const yamper: PokemonInstance = {
      ...base,
      instanceId: 'yamper-ball-fetch',
      nickname: 'Yamper',
      abilityId: 'raccattapalle',
      rank: 'expert',
      currentHp: 4,
    };
    useGameStore.setState((prev) => ({
      trainer: {
        ...prev.trainer,
        inventory: {},
      },
      team: [yamper],
      arena: {
        ...prev.arena,
        battleStatus: 'active',
        combatLog: [],
      },
    }));

    completeBattleWithRewards({
      grantRewards: true,
      cleanArena: true,
      moneyDelta: 0,
      trainingPointsDelta: 0,
    });

    const after = useGameStore.getState();
    expect(after.trainer.inventory?.['ultra-ball']).toBe(1);
    expect(
      after.arena.combatLog.some(
        (entry) =>
          entry.text.includes('Raccattapalle') &&
          entry.text.includes('Yamper') &&
          entry.text.includes('Ultra Ball'),
      ),
    ).toBe(true);
  });

  it('completeBattleWithRewards caps trainer.money at 999,999,999', () => {
    useGameStore.setState((prev) => ({
      trainer: { ...prev.trainer, money: 999_999_950 },
      arena: { ...prev.arena, battleStatus: 'active' },
    }));

    completeBattleWithRewards({
      grantRewards: true,
      cleanArena: true,
      moneyDelta: 500,
      trainingPointsDelta: 0,
    });

    expect(useGameStore.getState().trainer.money).toBe(999_999_999);
  });
});
