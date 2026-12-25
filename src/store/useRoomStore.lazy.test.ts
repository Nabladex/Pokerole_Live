import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('useRoomStore lazy Live Room runtime loader', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('does not load liveRoomRuntime on offline startup when savedRoomCode is null', async () => {
    const createRuntimeSpy = vi.fn();
    const cancelTimerSpy = vi.fn();

    vi.doMock('./liveRoomRuntime', () => ({
      createLiveRoomRuntimeActions: createRuntimeSpy,
      cancelReconnectRetryTimer: cancelTimerSpy,
    }));

    const { useRoomStore } = await import('./useRoomStore');
    useRoomStore.setState({
      savedRoomCode: null,
      roomCode: null,
      status: 'disconnected',
      errorMessage: null,
    });

    await useRoomStore.getState().reconnectSavedRoom();
    useRoomStore.getState().setOnlineStatus(false);
    useRoomStore.getState().setOnlineStatus(true);
    const flushRes = await useRoomStore.getState().flushPendingSync();

    expect(flushRes).toEqual({ ok: true });
    expect(createRuntimeSpy).not.toHaveBeenCalled();
    expect(cancelTimerSpy).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent loadLiveRoomRuntime calls into a single runtime initialization', async () => {
    let factoryCalls = 0;
    const mockCreateRoom = vi.fn(async () => true);

    vi.doMock('./liveRoomRuntime', () => ({
      cancelReconnectRetryTimer: vi.fn(),
      createLiveRoomRuntimeActions: () => {
        factoryCalls += 1;
        return {
          createRoom: mockCreateRoom,
        };
      },
    }));

    const { loadLiveRoomRuntime, useRoomStore } = await import('./useRoomStore');

    const [m1, m2, m3] = await Promise.all([
      loadLiveRoomRuntime(),
      loadLiveRoomRuntime(),
      loadLiveRoomRuntime(),
    ]);

    expect(m1).toBe(m2);
    expect(m2).toBe(m3);

    const [r1, r2] = await Promise.all([
      useRoomStore.getState().createRoom('Ash'),
      useRoomStore.getState().createRoom('Misty'),
    ]);

    expect(r1).toBe(true);
    expect(r2).toBe(true);
    expect(factoryCalls).toBe(1);
    expect(mockCreateRoom).toHaveBeenCalledTimes(2);
  });

  it('clears cached promise on chunk load failure, sets errorMessage, and succeeds on retry', async () => {
    let shouldFail = true;
    const mockCreateRoom = vi.fn(async () => true);

    vi.doMock('./liveRoomRuntime', () => {
      if (shouldFail) {
        throw new Error('Failed to fetch dynamically imported module');
      }
      return {
        cancelReconnectRetryTimer: vi.fn(),
        createLiveRoomRuntimeActions: () => ({
          createRoom: mockCreateRoom,
        }),
      };
    });

    const { LIVE_ROOM_RUNTIME_LOAD_ERROR, useRoomStore } = await import(
      './useRoomStore'
    );

    const firstAttempt = await useRoomStore.getState().createRoom('Ash');
    expect(firstAttempt).toBe(false);
    expect(useRoomStore.getState().status).toBe('error');
    expect(useRoomStore.getState().errorMessage).toContain(
      LIVE_ROOM_RUNTIME_LOAD_ERROR,
    );
    expect(mockCreateRoom).not.toHaveBeenCalled();

    // Retry succeeds after clearing the failed promise cache
    shouldFail = false;
    const secondAttempt = await useRoomStore.getState().createRoom('Ash');
    expect(secondAttempt).toBe(true);
    expect(mockCreateRoom).toHaveBeenCalledTimes(1);
  });
});
