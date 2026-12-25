import { describe, expect, it, vi } from 'vitest';
import { syncArenaAutoSeenPokedex } from './useArenaFieldAndSession';

describe('syncArenaAutoSeenPokedex', () => {
  it('returns early when battle is inactive or activeArenaSpeciesIds is empty', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const session = new Set<string>();

    expect(
      syncArenaAutoSeenPokedex({
        battleStatus: 'idle',
        activeArenaSpeciesIds: ['pikachu'],
        isLive: true,
        isRoomMaster: true,
        roomCode: 'ROOM1',
        roomPlayers: { p1: { pokedex: { seenSpeciesIds: [] } } },
        localSeenSpeciesIds: [],
        seenPokedexSession: session,
        markRoomPokedexSeen,
        markLocalPokedexSeen,
      }),
    ).toEqual([]);

    expect(
      syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: [],
        isLive: true,
        isRoomMaster: true,
        roomCode: 'ROOM1',
        roomPlayers: { p1: { pokedex: { seenSpeciesIds: [] } } },
        localSeenSpeciesIds: [],
        seenPokedexSession: session,
        markRoomPokedexSeen,
        markLocalPokedexSeen,
      }),
    ).toEqual([]);

    expect(markRoomPokedexSeen).not.toHaveBeenCalled();
    expect(markLocalPokedexSeen).not.toHaveBeenCalled();
  });

  it('never writes from non-Master player clients in live rooms', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const session = new Set<string>();

    const marked = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu', 'eevee'],
      isLive: true,
      isRoomMaster: false,
      roomCode: 'ROOM1',
      roomPlayers: {
        p1: { pokedex: { seenSpeciesIds: [] } },
        p2: { pokedex: { seenSpeciesIds: [] } },
      },
      localSeenSpeciesIds: [],
      seenPokedexSession: session,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });

    expect(marked).toEqual([]);
    expect(markRoomPokedexSeen).not.toHaveBeenCalled();
    expect(markLocalPokedexSeen).not.toHaveBeenCalled();
  });

  it('skips redundant writes on Master reload when all players already saw the species', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const freshReloadSession = new Set<string>();

    const marked = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu', 'bulbasaur'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: {
        p1: { pokedex: { seenSpeciesIds: ['pikachu', 'bulbasaur'] } },
        p2: { pokedex: { seenSpeciesIds: ['bulbasaur', 'pikachu'] } },
      },
      localSeenSpeciesIds: [],
      seenPokedexSession: freshReloadSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });

    expect(marked).toEqual([]);
    expect(markRoomPokedexSeen).not.toHaveBeenCalled();
    expect(markLocalPokedexSeen).not.toHaveBeenCalled();
  });

  it('marks unseen species once on Master and still updates a late-joining player mid-battle', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const masterSession = new Set<string>();

    const initialPlayers = {
      p1: { pokedex: { seenSpeciesIds: ['pikachu'] } },
      p2: { pokedex: { seenSpeciesIds: [] } },
    };

    const first = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: initialPlayers,
      localSeenSpeciesIds: [],
      seenPokedexSession: masterSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(first).toEqual(['pikachu']);
    expect(markRoomPokedexSeen).toHaveBeenCalledTimes(1);
    expect(markRoomPokedexSeen).toHaveBeenCalledWith(['pikachu'], 'all');

    // Re-running before Firestore snapshot updates p2 does not duplicate writes.
    const inFlightRepeat = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: initialPlayers,
      localSeenSpeciesIds: [],
      seenPokedexSession: masterSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(inFlightRepeat).toEqual([]);
    expect(markRoomPokedexSeen).toHaveBeenCalledTimes(1);

    // Late-joining player p3 enters mid-battle lacking 'pikachu'.
    const withLateJoiner = {
      p1: { pokedex: { seenSpeciesIds: ['pikachu'] } },
      p2: { pokedex: { seenSpeciesIds: ['pikachu'] } },
      p3: { pokedex: { seenSpeciesIds: [] } },
    };
    const lateJoin = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: withLateJoiner,
      localSeenSpeciesIds: [],
      seenPokedexSession: masterSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(lateJoin).toEqual(['pikachu']);
    expect(markRoomPokedexSeen).toHaveBeenCalledTimes(2);
    expect(markRoomPokedexSeen).toHaveBeenLastCalledWith(['pikachu'], 'all');
  });

  it('preserves local solo-mode markLocalPokedexSeen behavior', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const session = new Set<string>();

    const first = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['charmander', 'squirtle'],
      isLive: false,
      isRoomMaster: false,
      roomCode: null,
      roomPlayers: undefined,
      localSeenSpeciesIds: ['squirtle'],
      seenPokedexSession: session,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(first).toEqual(['charmander']);
    expect(markLocalPokedexSeen).toHaveBeenCalledTimes(1);
    expect(markLocalPokedexSeen).toHaveBeenCalledWith(['charmander']);
    expect(markRoomPokedexSeen).not.toHaveBeenCalled();

    const second = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['charmander', 'squirtle'],
      isLive: false,
      isRoomMaster: false,
      roomCode: null,
      roomPlayers: undefined,
      localSeenSpeciesIds: ['squirtle'],
      seenPokedexSession: session,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(second).toEqual([]);
    expect(markLocalPokedexSeen).toHaveBeenCalledTimes(1);
  });
});
