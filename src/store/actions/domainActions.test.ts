import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContestState } from '../../engine/contests';
import { MAX_MANUAL_NEW_DAY_DAYS } from '../../engine/outOfCombat';
import { PLAYER_BOUNDS } from '../../services/roomHelpers/shared';
import {
  DEFAULT_MANUAL_NEW_DAY_OPTIONS,
  type PokemonInstance,
  type PokemonSpecies,
} from '../../types';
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
  rollLocalContestAppeal,
  rollLocalContestIntro,
} from './contestActions';
import { mutateLocalMapState } from './mapActions';
import {
  addCaughtOrObtainedPokemon,
  depositPokemonToPcBox,
  giftLocalPokemon,
  withdrawPokemonFromPcBox,
} from './pcBoxActions';
import {
  addLocalEgg,
  advanceLocalExtendedCheckRound,
  applyLocalGroupReward,
  applyLocalMedicineTreatment,
  closeLocalExtendedCheck,
  evolveTeamPokemon,
  hatchLocalEgg,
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

    // Phase guard: cannot award ribbon outside 'results' phase
    const earlyRibbon = awardLocalContestRibbon();
    expect(earlyRibbon.ok).toBe(false);

    useGameStore.getState().setLocalActiveContest({
      ...useGameStore.getState().activeContest!,
      phase: 'results',
    });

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

    const cappedReport = runLocalManualNewDayTick({
      options: {
        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
        days: 1_000_000,
      },
      speciesMap: {},
    });
    expect(cappedReport.daysAdvanced).toBe(MAX_MANUAL_NEW_DAY_DAYS);
    expect(useGameStore.getState().sceneClock.day).toBe(
      3 + MAX_MANUAL_NEW_DAY_DAYS,
    );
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

  describe('progressionActions guards (addLocalEgg, hatchLocalEgg, evolveTeamPokemon)', () => {
    const mockOldSpecies: PokemonSpecies = {
      id: 'bulbasaur',
      dexNumber: 1,
      name: 'Bulbasaur',
      types: ['Grass', 'Poison'],
      baseHp: 4,
      suggestedRank: 'starter',
      evolutiveStage: 'First',
      evolutionInfoIt: 'Evolve in Ivysaur (Veloce).',
      heightM: 0.7,
      weightKg: 6.9,
      abilities: ['overgrow'],
      descriptionIt: 'Pokémon Seme.',
      attributes: {
        strength: { min: 1, max: 3 },
        dexterity: { min: 1, max: 3 },
        vitality: { min: 1, max: 3 },
        special: { min: 1, max: 4 },
        insight: { min: 1, max: 4 },
      },
      learnset: [],
    };

    const mockNewSpecies: PokemonSpecies = {
      id: 'ivysaur',
      dexNumber: 2,
      name: 'Ivysaur',
      types: ['Grass', 'Poison'],
      baseHp: 5,
      suggestedRank: 'rookie',
      evolutiveStage: 'Second',
      evolutionInfoIt: 'Evolve in Venusaur (Media).',
      heightM: 1.0,
      weightKg: 13.0,
      abilities: ['overgrow'],
      descriptionIt: 'Pokémon Seme.',
      attributes: {
        strength: { min: 2, max: 4 },
        dexterity: { min: 2, max: 4 },
        vitality: { min: 2, max: 4 },
        special: { min: 2, max: 5 },
        insight: { min: 2, max: 5 },
      },
      learnset: [],
    };

    it('addLocalEgg adds eggs below PLAYER_BOUNDS.eggs and rejects at cap', () => {
      const added = addLocalEgg({
        label: 'Uovo di Bulbasaur',
        speciesId: 'bulbasaur',
        totalDays: 4,
      });
      expect(added.ok).toBe(true);
      expect(added.label).toBe('Uovo di Bulbasaur');
      expect(useGameStore.getState().trainer.eggs).toHaveLength(1);

      const fullEggs = Array.from({ length: PLAYER_BOUNDS.eggs }, (_, i) => ({
        id: `egg-${i}`,
        label: `Uovo ${i}`,
        totalDays: 5,
        daysRemaining: 5,
        createdAt: 1,
      }));
      useGameStore.setState((prev) => ({
        trainer: { ...prev.trainer, eggs: fullEggs },
      }));

      const rejected = addLocalEgg({ label: 'Uovo Extra', totalDays: 3 });
      expect(rejected.ok).toBe(false);
      expect(rejected.reason).toContain(String(PLAYER_BOUNDS.eggs));
      expect(useGameStore.getState().trainer.eggs).toHaveLength(
        PLAYER_BOUNDS.eggs,
      );
    });

    it('hatchLocalEgg keeps egg and skips Pokedex when Team (6) and PC Box (300) are full', () => {
      const fullTeam = Array.from({ length: 6 }, (_, i) =>
        makePokemon(`team-${i}`, `Team${i}`),
      );
      const fullBox = Array.from({ length: PLAYER_BOUNDS.pcBox }, (_, i) =>
        makePokemon(`box-${i}`, `Box${i}`),
      );
      const egg = {
        id: 'egg-full-1',
        label: 'Uovo di Ivysaur',
        speciesId: 'ivysaur',
        totalDays: 5,
        daysRemaining: 0,
        createdAt: 1,
      };
      useGameStore.setState((prev) => ({
        team: fullTeam,
        box: fullBox,
        trainer: {
          ...prev.trainer,
          eggs: [egg],
          pcBox: fullBox,
          pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
        },
      }));

      const res = hatchLocalEgg('egg-full-1', mockNewSpecies);
      expect(res.ok).toBe(false);
      expect(res.reason).toContain(String(PLAYER_BOUNDS.pcBox));

      const after = useGameStore.getState();
      expect(after.trainer.eggs).toHaveLength(1);
      expect(after.trainer.eggs?.[0].id).toBe('egg-full-1');
      expect(after.trainer.pokedex?.caughtSpeciesIds ?? []).not.toContain('ivysaur');
      expect(after.team).toHaveLength(6);
      expect(after.box).toHaveLength(PLAYER_BOUNDS.pcBox);
    });

    it('hatchLocalEgg hatches into team or PC box when space is available and rejects missing eggs', () => {
      const missing = hatchLocalEgg('non-existent', mockNewSpecies);
      expect(missing.ok).toBe(false);

      const added = addLocalEgg({
        label: 'Uovo Pronto',
        speciesId: 'ivysaur',
        totalDays: 3,
      });
      const res = hatchLocalEgg(added.id, mockNewSpecies);
      expect(res.ok).toBe(true);
      expect(res.destination).toBe('added_to_team');
      expect(useGameStore.getState().trainer.eggs).toHaveLength(0);
      expect(useGameStore.getState().trainer.pokedex?.caughtSpeciesIds).toContain(
        'ivysaur',
      );
    });

    it('evolveTeamPokemon builds consumedNote strictly from actual held/inventory consumption', () => {
      const missingRes = evolveTeamPokemon({
        pokemonId: 'missing-id',
        oldSpecies: mockOldSpecies,
        newSpecies: mockNewSpecies,
      });
      expect(missingRes.ok).toBe(false);

      // 1. consumeHeldItem=true when Pokemon has NO heldItem -> no consumption note
      const base = useGameStore.getState().team[0];
      const noHeldMon: PokemonInstance = {
        ...base,
        instanceId: 'evo-no-held',
        nickname: 'Bulby',
        trainingPoints: 10,
        heldItem: undefined,
      };
      useGameStore.setState({ team: [noHeldMon] });

      const noHeldRes = evolveTeamPokemon({
        pokemonId: 'evo-no-held',
        oldSpecies: mockOldSpecies,
        newSpecies: mockNewSpecies,
        consumeHeldItem: true,
        freeRetrain: true,
      });
      expect(noHeldRes.ok).toBe(true);
      expect(noHeldRes.messageIt).not.toContain('strumento tenuto consumato');

      // 2. consumeHeldItem=true when Pokemon HAS heldItem -> consumes and logs note
      const withHeldMon: PokemonInstance = {
        ...base,
        instanceId: 'evo-with-held',
        nickname: 'BulbyHeld',
        trainingPoints: 10,
        heldItem: 'pietrafoglia',
      };
      useGameStore.setState({ team: [withHeldMon] });

      const withHeldRes = evolveTeamPokemon({
        pokemonId: 'evo-with-held',
        oldSpecies: mockOldSpecies,
        newSpecies: mockNewSpecies,
        consumeHeldItem: true,
        freeRetrain: true,
      });
      expect(withHeldRes.ok).toBe(true);
      expect(withHeldRes.messageIt).toContain('(strumento tenuto consumato)');
      expect(withHeldRes.updatedPokemon?.heldItem).toBeUndefined();

      // 3. consumeInventoryItemId consumes from trainer inventory and logs note
      const bagMon: PokemonInstance = {
        ...base,
        instanceId: 'evo-bag',
        nickname: 'BulbyBag',
        trainingPoints: 10,
        heldItem: undefined,
      };
      useGameStore.setState((prev) => ({
        team: [bagMon],
        trainer: { ...prev.trainer, inventory: { pietrafoglia: 1 } },
      }));

      const bagRes = evolveTeamPokemon({
        pokemonId: 'evo-bag',
        oldSpecies: mockOldSpecies,
        newSpecies: mockNewSpecies,
        consumeHeldItem: true,
        consumeInventoryItemId: 'pietrafoglia',
        freeRetrain: true,
      });
      expect(bagRes.ok).toBe(true);
      expect(bagRes.messageIt).toContain('(consumato pietrafoglia dallo Zaino)');
      expect(bagRes.messageIt).not.toContain('strumento tenuto consumato');
      expect(
        useGameStore.getState().trainer.inventory?.['pietrafoglia'],
      ).toBeUndefined();
    });
  });

  describe('pcBoxActions full-storage guards', () => {
    it('addCaughtOrObtainedPokemon and giftLocalPokemon leave store, Pokedex, and combatLog unchanged when storage is full', () => {
      const fullTeam = Array.from({ length: 6 }, (_, i) =>
        makePokemon(`full-team-${i}`, `Team${i}`),
      );
      const fullBox = Array.from({ length: PLAYER_BOUNDS.pcBox }, (_, i) =>
        makePokemon(`full-box-${i}`, `Box${i}`),
      );
      useGameStore.setState((prev) => ({
        team: fullTeam,
        box: fullBox,
        trainer: {
          ...prev.trainer,
          pcBox: fullBox,
          pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
        },
        arena: { ...prev.arena, combatLog: [] },
      }));

      const extraCaught: PokemonInstance = {
        ...makePokemon('extra-caught', 'Charmander'),
        speciesId: 'charmander',
      };
      const caughtRes = addCaughtOrObtainedPokemon(extraCaught);
      expect(caughtRes.ok).toBe(false);
      expect(caughtRes.reason).toContain(String(PLAYER_BOUNDS.pcBox));
      expect(caughtRes.destination).toBe('sent_to_pc');
      expect(useGameStore.getState().team).toHaveLength(6);
      expect(useGameStore.getState().box).toHaveLength(PLAYER_BOUNDS.pcBox);
      expect(
        useGameStore.getState().trainer.pokedex?.caughtSpeciesIds ?? [],
      ).not.toContain('charmander');

      const extraGift: PokemonInstance = {
        ...makePokemon('extra-gift', 'Squirtle'),
        speciesId: 'squirtle',
      };
      const giftRes = giftLocalPokemon(extraGift, 'Evento');
      expect(giftRes.ok).toBe(false);
      expect(giftRes.reason).toContain(String(PLAYER_BOUNDS.pcBox));
      expect(giftRes.destination).toBe('sent_to_pc');
      expect(useGameStore.getState().team).toHaveLength(6);
      expect(useGameStore.getState().box).toHaveLength(PLAYER_BOUNDS.pcBox);
      expect(
        useGameStore.getState().trainer.pokedex?.caughtSpeciesIds ?? [],
      ).not.toContain('squirtle');
      expect(useGameStore.getState().arena.combatLog).toHaveLength(0);
    });

    it('giftLocalPokemon succeeds and logs delivery when space is available', () => {
      const gift: PokemonInstance = {
        ...makePokemon('gift-ok-1', 'Eevee'),
        speciesId: 'eevee',
        isWild: true,
      };
      const res = giftLocalPokemon(gift, 'Premio');
      expect(res.ok).toBe(true);
      expect(res.destination).toBe('added_to_team');
      const after = useGameStore.getState();
      expect(after.team.some((p) => p.instanceId === 'gift-ok-1' && !p.isWild)).toBe(
        true,
      );
      expect(after.trainer.pokedex?.caughtSpeciesIds).toContain('eevee');
      expect(after.arena.combatLog[0]?.text).toContain('Eevee');
      expect(after.arena.combatLog[0]?.text).toContain('(Premio)');
    });
  });

  describe('contestActions room-parity guards', () => {
    function makeContest() {
      return createContestState({
        title: 'Gara Bellezza',
        category: 'beauty',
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
              cool: 2,
              beauty: 3,
              cute: 2,
              clever: 2,
              tough: 2,
            },
            performSkill: 2,
          },
          {
            id: 'p-2',
            refId: 'rival-eevee',
            name: 'Eevee',
            speciesId: 'eevee',
            ownerName: 'Rival',
            socialStats: {
              cool: 2,
              beauty: 2,
              cute: 3,
              clever: 2,
              tough: 2,
            },
            performSkill: 2,
          },
        ],
      });
    }

    it('rollLocalContestIntro rejects unknown participants, duplicate intro, and wrong phase without throwing', () => {
      expect(rollLocalContestIntro('p-1')).toBeNull();

      const contest = makeContest();
      const storedContest = useGameStore
        .getState()
        .setLocalActiveContest(contest);

      expect(rollLocalContestIntro('unknown-id')).toBeNull();
      expect(useGameStore.getState().activeContest).toEqual(storedContest);

      const rolled = rollLocalContestIntro('p-1', 0, false);
      expect(rolled).not.toBeNull();

      // Duplicate intro rejected
      expect(rollLocalContestIntro('p-1', 0, false)).toBeNull();

      // Wrong phase rejected
      useGameStore.getState().setLocalActiveContest({
        ...rolled!,
        phase: 'appeal',
      });
      expect(rollLocalContestIntro('p-2', 0, false)).toBeNull();
    });

    it('rollLocalContestAppeal rejects wrong phase, unknown participant, and duplicate turn in same round', () => {
      const sampleMove = {
        id: 'azione',
        name: 'Tackle',
        nameIt: 'Azione',
        type: 'Normal' as const,
        category: 'Physical' as const,
      };
      expect(
        rollLocalContestAppeal({ participantId: 'p-1', move: sampleMove }),
      ).toBeNull();

      const contest = makeContest();
      useGameStore.getState().setLocalActiveContest(contest);

      // Still in introduction phase
      expect(
        rollLocalContestAppeal({ participantId: 'p-1', move: sampleMove }),
      ).toBeNull();

      useGameStore.getState().setLocalActiveContest({
        ...contest,
        phase: 'appeal',
      });

      // Unknown participantId does not throw
      expect(
        rollLocalContestAppeal({ participantId: 'ghost-id', move: sampleMove }),
      ).toBeNull();

      const afterFirst = rollLocalContestAppeal({
        participantId: 'p-1',
        move: sampleMove,
        rng: () => 0.9,
      });
      expect(afterFirst).not.toBeNull();
      expect(afterFirst?.appeals).toHaveLength(1);

      // Duplicate appeal in the same round is rejected
      const duplicate = rollLocalContestAppeal({
        participantId: 'p-1',
        move: sampleMove,
        rng: () => 0.9,
      });
      expect(duplicate).toBeNull();
      expect(useGameStore.getState().activeContest?.appeals).toHaveLength(1);
    });

    it('awardLocalContestRibbon rejects wrong phase, duplicate award, and PLAYER_BOUNDS.ribbons cap', () => {
      expect(awardLocalContestRibbon().ok).toBe(false);

      const contest = makeContest();
      useGameStore.getState().setLocalActiveContest(contest);
      expect(awardLocalContestRibbon().ok).toBe(false);

      // At 100 ribbons cap in results phase
      const fullRibbons = Array.from(
        { length: PLAYER_BOUNDS.ribbons },
        (_, i) => `Fiocco ${i}`,
      );
      useGameStore.setState((prev) => ({
        trainer: { ...prev.trainer, ribbons: fullRibbons },
        activeContest: { ...contest, phase: 'results' },
      }));

      const cappedRes = awardLocalContestRibbon();
      expect(cappedRes.ok).toBe(false);
      expect(cappedRes.reason).toContain(String(PLAYER_BOUNDS.ribbons));
      expect(useGameStore.getState().trainer.ribbons).toHaveLength(
        PLAYER_BOUNDS.ribbons,
      );
      expect(useGameStore.getState().activeContest?.ribbonAwarded).toBeFalsy();

      // Below cap succeeds once, second call rejected as already awarded
      useGameStore.setState((prev) => ({
        trainer: { ...prev.trainer, ribbons: [] },
      }));
      const okRes = awardLocalContestRibbon();
      expect(okRes.ok).toBe(true);
      expect(useGameStore.getState().activeContest?.ribbonAwarded).toBe(true);

      const secondRes = awardLocalContestRibbon();
      expect(secondRes.ok).toBe(false);
    });
  });

  describe('useGameStore guards (addPokemonToBox, arena setters, importStateJson)', () => {
    it('addPokemonToBox enforces PLAYER_BOUNDS.pcBox (300)', () => {
      const fullBox = Array.from({ length: PLAYER_BOUNDS.pcBox }, (_, i) =>
        makePokemon(`cap-box-${i}`, `Box${i}`),
      );
      useGameStore.setState((prev) => ({
        box: fullBox,
        trainer: { ...prev.trainer, pcBox: fullBox },
      }));

      useGameStore
        .getState()
        .addPokemonToBox(makePokemon('overflow-box', 'Overflow'));

      expect(useGameStore.getState().box).toHaveLength(PLAYER_BOUNDS.pcBox);
      expect(
        useGameStore
          .getState()
          .box.some((p) => p.instanceId === 'overflow-box'),
      ).toBe(false);
    });

    it('setArenaActionNumber and setArenaModifier reject non-finite numbers and clamp finite values', () => {
      const store = useGameStore.getState();
      store.setArenaActionNumber('attacker', 3);
      store.setArenaModifier('attacker', 'strength', 2);

      for (const bad of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ]) {
        store.setArenaActionNumber('attacker', bad);
        store.setArenaModifier('attacker', 'strength', bad);
      }

      expect(useGameStore.getState().arena.attackerActionNumber).toBe(3);
      expect(useGameStore.getState().arena.attackerModifiers.strength).toBe(2);

      store.setArenaActionNumber('defender', 99);
      store.setArenaModifier('defender', 'dexterity', -99);
      expect(useGameStore.getState().arena.defenderActionNumber).toBe(5);
      expect(useGameStore.getState().arena.defenderModifiers.dexterity).toBe(
        -3,
      );
    });

    it('importStateJson normalizes malformed parsed.mapState via normalizeRoomMapState', () => {
      const baseTeam = useGameStore.getState().team;
      const payload = {
        version: 1,
        trainer: { name: 'Tester' },
        team: baseTeam,
        mapState: {
          activeMapId: 'invalid-id',
          maps: 'not-an-array',
          round: Number.NaN,
          updatedAt: -100,
        },
      };

      const res = useGameStore.getState().importStateJson(JSON.stringify(payload));
      expect(res.ok).toBe(true);
      const importedMap = useGameStore.getState().mapState;
      expect(Array.isArray(importedMap.maps)).toBe(true);
      expect(importedMap.maps.length).toBeGreaterThan(0);
      expect(importedMap.round).toBeGreaterThanOrEqual(1);
    });
  });
});
