import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PLAYER_BOUNDS } from '../../services/roomHelpers/shared';
import type { NpcTrainer, PokemonInstance } from '../../types';
import { useGameStore } from '../useGameStore';
import {
  applyArenaMoveStatChange,
  applyEntryAbilityPrompt,
  applyLocalBatonPassSwitch,
  clearArenaPendingReactions,
  commitCombatHitResolution,
  commitLocalEndRound,
  commitMultiTargetCombatHit,
  completeBattleWithRewards,
  deployMultiKoReplacements,
  deployNpcReplacement,
  dismissEntryAbilityPrompt,
  enqueueEntryAbilityPrompts,
  recordLocalBallFetch,
  resolveArenaPendingReactionById,
  setArenaAttacker,
  setArenaBattleFormation,
  setArenaDefender,
  setArenaPendingReactions,
} from './arenaActions';

function makeFullInventory(count: number): Record<string, number> {
  const inv: Record<string, number> = {};
  for (let i = 0; i < count; i += 1) {
    inv[`item-${i}`] = 1;
  }
  return inv;
}

function makeMon(
  id: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  const base = useGameStore.getState().team[0];
  return {
    ...base,
    instanceId: id,
    nickname,
    currentHp: 6,
    ...overrides,
  };
}

describe('arenaActions completeBattleWithRewards Ball Fetch inventory bounds', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  it('skips inserting a new Ball Fetch key when inventory already has PLAYER_BOUNDS.inventory keys', () => {
    const state = useGameStore.getState();
    const yamper = {
      ...state.team[0],
      instanceId: 'yamper-1',
      nickname: 'Yamper',
      abilityId: 'ball-fetch',
      rank: 'starter' as const,
      currentHp: 4,
    };
    const fullInv = makeFullInventory(PLAYER_BOUNDS.inventory);
    useGameStore.setState({
      team: [yamper],
      trainer: {
        ...state.trainer,
        inventory: fullInv,
      },
    });

    completeBattleWithRewards({
      grantRewards: true,
      moneyDelta: 0,
      trainingPointsDelta: 0,
      cleanArena: true,
    });

    const nextInv = useGameStore.getState().trainer.inventory ?? {};
    expect(Object.keys(nextInv)).toHaveLength(PLAYER_BOUNDS.inventory);
    expect(Object.prototype.hasOwnProperty.call(nextInv, 'poke-ball')).toBe(false);
  });

  it('increments an existing Ball Fetch key even when inventory is at PLAYER_BOUNDS.inventory keys', () => {
    const state = useGameStore.getState();
    const yamper = {
      ...state.team[0],
      instanceId: 'yamper-2',
      nickname: 'Yamper',
      abilityId: 'ball-fetch',
      rank: 'starter' as const,
      currentHp: 4,
    };
    const fullInv = {
      ...makeFullInventory(PLAYER_BOUNDS.inventory - 1),
      'poke-ball': 2,
    };
    useGameStore.setState({
      team: [yamper],
      trainer: {
        ...state.trainer,
        inventory: fullInv,
      },
    });

    completeBattleWithRewards({
      grantRewards: true,
      moneyDelta: 0,
      trainingPointsDelta: 0,
      cleanArena: true,
    });

    const nextInv = useGameStore.getState().trainer.inventory ?? {};
    expect(Object.keys(nextInv)).toHaveLength(PLAYER_BOUNDS.inventory);
    expect(nextInv['poke-ball']).toBe(3);
  });

  it('adds a new Ball Fetch key when inventory has fewer than PLAYER_BOUNDS.inventory keys', () => {
    const state = useGameStore.getState();
    const yamper = {
      ...state.team[0],
      instanceId: 'yamper-3',
      nickname: 'Yamper',
      abilityId: 'ball-fetch',
      rank: 'starter' as const,
      currentHp: 4,
    };
    const belowCapInv = makeFullInventory(PLAYER_BOUNDS.inventory - 1);
    useGameStore.setState({
      team: [yamper],
      trainer: {
        ...state.trainer,
        inventory: belowCapInv,
      },
    });

    completeBattleWithRewards({
      grantRewards: true,
      moneyDelta: 0,
      trainingPointsDelta: 0,
      cleanArena: true,
    });

    const nextInv = useGameStore.getState().trainer.inventory ?? {};
    expect(Object.keys(nextInv)).toHaveLength(PLAYER_BOUNDS.inventory);
    expect(nextInv['poke-ball']).toBe(1);
  });

  it('sanitizes non-finite, negative, and fractional Ball Fetch inventory counts', () => {
    for (const [corruptCount, expected] of [
      [Number.NaN, 1],
      [Number.POSITIVE_INFINITY, 1],
      [Number.NEGATIVE_INFINITY, 1],
      [-5, 1],
      [2.9, 3],
    ] as const) {
      useGameStore.getState().resetToDefaults();
      const state = useGameStore.getState();
      const yamper = makeMon('yamper-sanitize', 'Yamper', {
        abilityId: 'ball-fetch',
        rank: 'starter',
        currentHp: 4,
      });
      useGameStore.setState({
        team: [yamper],
        trainer: {
          ...state.trainer,
          inventory: { 'poke-ball': corruptCount },
        },
      });

      completeBattleWithRewards({
        grantRewards: true,
        moneyDelta: 0,
        trainingPointsDelta: 0,
        cleanArena: true,
      });

      const count = useGameStore.getState().trainer.inventory?.['poke-ball'];
      expect(count).toBe(expected);
      expect(Number.isFinite(count)).toBe(true);
    }
  });
});

describe('arenaActions full export coverage', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  it('setArenaAttacker and setArenaDefender clean outgoing combatants on switch', () => {
    const atk1 = makeMon('atk-1', 'Bulba', { flinched: true });
    const atk2 = makeMon('atk-2', 'Ivysaur');
    const def1 = makeMon('def-1', 'Wild1', { isWild: true, flinched: true });
    const def2 = makeMon('def-2', 'Wild2', { isWild: true });
    useGameStore.setState({ team: [atk1, atk2], wildRoster: [def1, def2] });

    setArenaAttacker('atk-1');
    setArenaAttacker('atk-2');
    expect(useGameStore.getState().arena.attackerId).toBe('atk-2');
    expect(useGameStore.getState().team[0].flinched).toBeFalsy();

    setArenaDefender('def-1');
    setArenaDefender('def-2');
    expect(useGameStore.getState().arena.defenderId).toBe('def-2');
    expect(useGameStore.getState().wildRoster[0].flinched).toBeFalsy();
  });

  it('applyArenaMoveStatChange applies non-stacking stat changes on attacker and defender', () => {
    const buff = applyArenaMoveStatChange('attacker', 'strength', 2);
    expect(buff.changed).toBe(true);
    expect(buff.netValue).toBe(2);
    expect(buff.buff).toBe(2);
    expect(useGameStore.getState().arena.attackerModifiers.strength).toBe(2);

    const debuff = applyArenaMoveStatChange('defender', 'defense', -1);
    expect(debuff.changed).toBe(true);
    expect(debuff.netValue).toBe(-1);
    expect(debuff.debuff).toBe(1);
    expect(useGameStore.getState().arena.defenderModifiers.defense).toBe(-1);
  });

  it('resolveArenaPendingReactionById resolves matching prompt and ignores unknown ids', () => {
    setArenaPendingReactions([
      {
        id: 'rx-resolve-1',
        createdAt: 100,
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

    const miss = resolveArenaPendingReactionById({
      promptId: 'unknown-rx',
      status: 'resolved',
    });
    expect(miss.updated).toBe(false);

    const hit = resolveArenaPendingReactionById({
      promptId: 'rx-resolve-1',
      status: 'resolved',
      choice: 'dodge',
      reactionSuccesses: 2,
      reactionNegatedHit: true,
    });
    expect(hit.updated).toBe(true);
    expect(hit.prompt?.status).toBe('resolved');

    clearArenaPendingReactions();
    expect(useGameStore.getState().arena.pendingReactions).toEqual([]);
  });

  it('setArenaBattleFormation updates battlefield sides, format, and active slots', () => {
    setArenaBattleFormation({
      allySideIds: ['ally-1', 'ally-2'],
      foeSideIds: ['foe-1', 'foe-2'],
      battleFormat: '2v2',
      attackerId: 'ally-1',
      defenderId: 'foe-1',
    });

    const arena = useGameStore.getState().arena;
    expect(arena.attackerId).toBe('ally-1');
    expect(arena.defenderId).toBe('foe-1');
    expect(arena.battlefield?.battleFormat).toBe('2v2');
    expect(arena.battlefield?.allySideIds).toEqual(['ally-1', 'ally-2']);
    expect(arena.battlefield?.foeSideIds).toEqual(['foe-1', 'foe-2']);
  });

  it('commitMultiTargetCombatHit updates targets and prepends combat logs', () => {
    const atk = makeMon('multi-atk', 'Bulbasaur', { currentHp: 6 });
    const foe1 = makeMon('multi-foe-1', 'Foe1', { isWild: true, currentHp: 6 });
    const foe2 = makeMon('multi-foe-2', 'Foe2', { isWild: true, currentHp: 6 });
    useGameStore.setState({ team: [atk], wildRoster: [foe1, foe2] });

    commitMultiTargetCombatHit({
      attackerRefId: 'multi-atk',
      targetResolutions: [
        {
          targetRefId: 'multi-foe-1',
          updatedPokemon: { ...foe1, currentHp: 3 },
          damageDealt: 3,
          koTriggered: false,
        },
        {
          targetRefId: 'multi-foe-2',
          updatedPokemon: { ...foe2, currentHp: 2 },
          damageDealt: 4,
          koTriggered: false,
        },
      ],
      logEntries: [
        {
          id: 'log-multi-1',
          timestamp: '12:00:00',
          round: 1,
          kind: 'damage',
          text: 'Attacco ad area!',
        },
      ],
    });

    const after = useGameStore.getState();
    expect(after.wildRoster[0].currentHp).toBe(3);
    expect(after.wildRoster[1].currentHp).toBe(2);
    expect(after.arena.combatLog[0]?.text).toBe('Attacco ad area!');
  });

  it('deployMultiKoReplacements replaces fainted slots on battlefield', () => {
    const ally1 = makeMon('ko-ally-1', 'Ally1', { currentHp: 0 });
    const ally2 = makeMon('ko-ally-2', 'Ally2', { currentHp: 6 });
    const foe1 = makeMon('ko-foe-1', 'Foe1', { isWild: true, currentHp: 6 });
    useGameStore.setState({ team: [ally1, ally2], wildRoster: [foe1] });

    setArenaBattleFormation({
      allySideIds: ['ko-ally-1'],
      foeSideIds: ['ko-foe-1'],
      battleFormat: '1v1',
      attackerId: 'ko-ally-1',
      defenderId: 'ko-foe-1',
    });

    deployMultiKoReplacements({
      replacements: [
        {
          side: 'ally',
          replacedRefId: 'ko-ally-1',
          replacementRefId: 'ko-ally-2',
          replacementDisplayName: 'Ally2',
          replacementBaseInitiative: 2,
          updatedReplacementPokemon: ally2,
        },
      ],
    });

    const arena = useGameStore.getState().arena;
    expect(arena.attackerId).toBe('ko-ally-2');
    expect(arena.battlefield?.allySideIds).toEqual(['ko-ally-2']);
  });

  it('commitCombatHitResolution updates HP, weather, and unlocks baton pass boost lock on KO', () => {
    const atk = makeMon('hit-atk', 'Attacker', {
      currentHp: 6,
      batonPassBoostLockRecipientId: 'hit-def',
    });
    const def = makeMon('hit-def', 'Defender', { isWild: true, currentHp: 5 });
    useGameStore.setState({ team: [atk], wildRoster: [def] });

    commitCombatHitResolution({
      attackerPokemon: { ...atk, currentHp: 5 },
      defenderPokemon: { ...def, currentHp: 0 },
      weather: 'rain',
    });

    const after = useGameStore.getState();
    expect(after.team[0].currentHp).toBe(5);
    expect(after.team[0].batonPassBoostLockRecipientId).toBeUndefined();
    expect(after.wildRoster[0].currentHp).toBe(0);
    expect(after.weather).toBe('rain');
  });

  it('commitLocalEndRound advances round, updates weather, and applies updatedPokemons', () => {
    const mon = makeMon('end-round-1', 'Bulba', { currentHp: 5 });
    useGameStore.setState({ team: [mon], weather: 'rain' });

    const res = commitLocalEndRound({
      nextRound: 2,
      weather: 'none',
      updatedPokemons: [{ ...mon, currentHp: 4 }],
      logEntry: { kind: 'round', text: 'Fine round 1' },
    });

    expect(res.nextArena.round).toBe(2);
    expect(res.nextWeather).toBe('none');
    expect(useGameStore.getState().arena.round).toBe(2);
    expect(useGameStore.getState().weather).toBe('none');
    expect(useGameStore.getState().team[0].currentHp).toBe(4);
  });

  it('enqueueEntryAbilityPrompts, dismissEntryAbilityPrompt, and applyEntryAbilityPrompt manage entry queue', () => {
    const atk = makeMon('entry-atk', 'Growlithe', { abilityId: 'intimidate' });
    const def = makeMon('entry-def', 'Target', { isWild: true, abilityId: 'overgrow' });
    useGameStore.setState({ team: [atk], wildRoster: [def] });
    setArenaAttacker('entry-atk');
    setArenaDefender('entry-def');

    enqueueEntryAbilityPrompts([
      {
        id: 'entry-p1',
        combatantRefId: 'entry-atk',
        pokemonId: 'entry-atk',
        side: 'attacker',
        pokemonName: 'Growlithe',
        abilityId: 'intimidate',
        abilityNameIt: 'Prepotenza',
        effectKind: 'intimidate',
        summaryIt: 'Riduce Forza avversaria di 1.',
      },
      {
        id: 'entry-p2',
        combatantRefId: 'entry-atk',
        pokemonId: 'entry-atk',
        side: 'attacker',
        pokemonName: 'Growlithe',
        abilityId: 'drizzle',
        abilityNameIt: 'Piovischio',
        effectKind: 'weather',
        weather: 'rain',
        summaryIt: 'Evoca Pioggia.',
      },
    ]);
    expect(useGameStore.getState().arena.pendingEntryAbilities).toHaveLength(2);

    dismissEntryAbilityPrompt('entry-p1');
    expect(
      useGameStore.getState().arena.pendingEntryAbilities?.map((p) => p.id),
    ).toEqual(['entry-p2']);

    const applied = applyEntryAbilityPrompt('entry-p2');
    expect(applied).toBe(true);
    expect(useGameStore.getState().weather).toBe('rain');
    expect(useGameStore.getState().arena.pendingEntryAbilities).toEqual([]);
  });

  it('deployNpcReplacement validates NPC/Pokemon and deploys replacement into arena', () => {
    const npcMon1 = makeMon('npc-mon-1', 'Zubat', { flinched: true });
    const npcMon2 = makeMon('npc-mon-2', 'Golbat');
    const npc: NpcTrainer = {
      id: 'npc-1',
      name: 'Recluta',
      title: 'Team Rocket',
      rank: 'rookie',
      team: [npcMon1, npcMon2],
    };
    useGameStore.setState({ npcRoster: [npc] });

    expect(
      deployNpcReplacement({
        npcTrainerId: 'missing-npc',
        nextPokemonId: 'npc-mon-2',
        slot: 'defender',
      }).ok,
    ).toBe(false);

    expect(
      deployNpcReplacement({
        npcTrainerId: 'npc-1',
        nextPokemonId: 'missing-mon',
        slot: 'defender',
      }).ok,
    ).toBe(false);

    const ok = deployNpcReplacement({
      npcTrainerId: 'npc-1',
      nextPokemonId: 'npc-mon-2',
      slot: 'defender',
      replacedCombatantRefId: 'npc-mon-1',
    });
    expect(ok.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.arena.defenderId).toBe('npc-mon-2');
    expect(after.arena.activeNpcTrainerId).toBe('npc-1');
    expect(after.npcRoster[0].team[0].flinched).toBeFalsy();
  });

  it('applyLocalBatonPassSwitch switches active combatant and returns false for missing ids', () => {
    const outMon = makeMon('bp-out', 'Ninjask');
    const inMon = makeMon('bp-in', 'Scizor');
    useGameStore.setState({ team: [outMon, inMon] });
    setArenaAttacker('bp-out');

    expect(
      applyLocalBatonPassSwitch({
        side: 'attacker',
        outgoingPokemonId: 'missing-out',
        incomingPokemonId: 'bp-in',
        incomingRefId: 'bp-in',
      }),
    ).toBe(false);

    const switched = applyLocalBatonPassSwitch({
      side: 'attacker',
      outgoingPokemonId: 'bp-out',
      incomingPokemonId: 'bp-in',
      incomingRefId: 'bp-in',
    });
    expect(switched).toBe(true);
    expect(useGameStore.getState().arena.attackerId).toBe('bp-in');
  });

  it('recordLocalBallFetch records the combatant refId in arena state', () => {
    recordLocalBallFetch('starter-bulbasaur');
    expect(
      useGameStore.getState().arena.battlefield?.ballFetchTriggeredByRefIds,
    ).toContain('starter-bulbasaur');
  });
});
