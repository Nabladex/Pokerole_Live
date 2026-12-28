import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdvancedOptionsDisclosure } from '../playerArena/ActionsMenuPanel';
import { useRoomStore } from '../../store/useRoomStore';
import type { PlayerArenaViewProps } from '../playerArena/types';
import type { PlayerArenaCtx } from '../playerArena/usePlayerArenaController';
import type { PokemonInstance } from '../../types';

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'p1',
    speciesId: 'nidoking',
    nickname: 'Nidoking',
    rank: 'starter',
    nature: 'Ardita',
    abilityId: 'forzabruta',
    currentHp: 6,
    currentWill: 4,
    lethalDamage: 0,
    statuses: [],
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeProps(attacker?: PokemonInstance): PlayerArenaViewProps {
  return {
    attacker,
    attackerRefId: 'player1:p1',
    defenderRefId: 'wild:w1',
    activeWeather: 'none',
    holdBackHalf: false,
    shieldActive: false,
    extraDice: 0,
    arena: {
      battleStatus: 'active',
      round: 1,
      attackerId: 'player1:p1',
      defenderId: 'wild:w1',
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      log: [],
    },
    onPatchBattle: vi.fn(),
    onWeather: vi.fn(),
    onModifier: vi.fn(),
    onResetModifiers: vi.fn(),
  } as unknown as PlayerArenaViewProps;
}

function makeCtx(isLiveNonMaster = false): PlayerArenaCtx {
  return {
    isLiveNonMaster,
    isRefOwnedByLocalPlayer: (refId: string | null) => refId === 'player1:p1',
    attackerSlotLabel: 'Attaccante',
    defenderSlotLabel: 'Difensore',
  } as unknown as PlayerArenaCtx;
}

describe('Forzabruta (Sheer Force) Arena toggle visibility', () => {
  beforeEach(() => {
    useRoomStore.setState({ roomDoc: null });
  });

  it('renders the Forzabruta checkbox in Player Arena when attacker has forzabruta', () => {
    const html = renderToStaticMarkup(
      <AdvancedOptionsDisclosure
        p={makeProps(makePokemon({ abilityId: 'forzabruta' }))}
        ctx={makeCtx(false)}
      />,
    );
    expect(html).toContain('Forzabruta (+2 dadi, no effetti)');
  });

  it('renders the Forzabruta checkbox for a Live non-Master player controlling the attacker', () => {
    const html = renderToStaticMarkup(
      <AdvancedOptionsDisclosure
        p={makeProps(makePokemon({ abilityId: 'forzabruta' }))}
        ctx={makeCtx(true)}
      />,
    );
    expect(html).toContain('Forzabruta (+2 dadi, no effetti)');
  });

  it('hides the Forzabruta checkbox when attacker does not have forzabruta', () => {
    const html = renderToStaticMarkup(
      <AdvancedOptionsDisclosure
        p={makeProps(makePokemon({ abilityId: 'prepotenza' }))}
        ctx={makeCtx(false)}
      />,
    );
    expect(html).not.toContain('Forzabruta (+2 dadi, no effetti)');
  });
});
