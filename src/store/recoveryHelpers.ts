import { useGameStore } from './useGameStore';

/**
 * Triggers a client-side JSON backup download of the current game state.
 * Returns true if the download link was triggered, false if unavailable.
 */
export function downloadGameBackupJson(): boolean {
  try {
    const json = useGameStore.getState().exportStateJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `pokerole-3-backup-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears transient UI state that can cause render crash loops (open dialogs,
 * active extended check banner, and the currently active tab) without touching
 * saved player/campaign data.
 */
export function performSafeUiRecovery(): void {
  const state = useGameStore.getState();
  state.setRoomDialogOpen(false);
  state.clearLocalExtendedCheck();
  const nextTab = state.activeTab === 'team' ? 'arena' : 'team';
  state.setActiveTab(nextTab);
}
