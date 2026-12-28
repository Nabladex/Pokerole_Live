import {
  createDefaultRoomMapState,
  normalizeRoomMapState,
} from '../../services/roomHelpers/map';
import type { RoomMapState } from '../../types';
import {
  registerRoomMapStateNormalizer,
  useGameStore,
} from '../useGameStore';

registerRoomMapStateNormalizer(normalizeRoomMapState);

export function mutateLocalMapState(
  mutator: (prev: RoomMapState) => RoomMapState,
): void {
  useGameStore.setState((state) => {
    const prev = state.mapState
      ? normalizeRoomMapState(state.mapState)
      : createDefaultRoomMapState(Date.now());
    const next = normalizeRoomMapState({
      ...mutator(prev),
      updatedAt: Date.now(),
    });
    return { mapState: next };
  });
}
