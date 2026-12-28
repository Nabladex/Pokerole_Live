import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PLAYER_BOUNDS } from '../../services/roomHelpers/shared';
import { useGameStore } from '../useGameStore';
import { completeBattleWithRewards } from './arenaActions';

function makeFullInventory(count: number): Record<string, number> {
  const inv: Record<string, number> = {};
  for (let i = 0; i < count; i += 1) {
    inv[`item-${i}`] = 1;
  }
  return inv;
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
});
