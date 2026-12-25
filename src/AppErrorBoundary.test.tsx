import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppErrorBoundary,
  type AppErrorBoundaryProps,
  type AppErrorBoundaryState,
} from './App';
import { startLocalExtendedCheck } from './store/actions/progressionActions';
import { performSafeUiRecovery } from './store/recoveryHelpers';
import { useGameStore } from './store/useGameStore';

type BoundaryStateUpdater =
  | Partial<AppErrorBoundaryState>
  | ((prev: AppErrorBoundaryState) => Partial<AppErrorBoundaryState>);

type TestableBoundary = Omit<AppErrorBoundary, 'setState'> & {
  state: AppErrorBoundaryState;
  setState: (updater: BoundaryStateUpdater) => void;
};

function createBoundaryInstance(props: AppErrorBoundaryProps): TestableBoundary {
  const instance = new AppErrorBoundary(props) as unknown as TestableBoundary;
  instance.setState = (updater: BoundaryStateUpdater) => {
    const patch =
      typeof updater === 'function' ? updater(instance.state) : updater;
    instance.state = { ...instance.state, ...patch };
  };
  return instance;
}

describe('AppErrorBoundary and non-looping recovery', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  it('derives Italian fallback state from thrown errors and renders recovery actions', () => {
    const onSafeRecover = vi.fn();
    const onExportBackup = vi.fn(() => true);
    const onResetDefaults = vi.fn();
    const boundary = createBoundaryInstance({
      children: createElement('div', null, 'Contenuto'),
      onSafeRecover,
      onExportBackup,
      onResetDefaults,
      scope: 'root',
    });

    const derived = AppErrorBoundary.getDerivedStateFromError(
      new Error('Crash in Navbar'),
    );
    boundary.setState(derived);
    boundary.componentDidCatch();

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(html).toContain('Si è verificato un errore imprevisto');
    expect(html).toContain('Crash in Navbar');
    expect(html).toContain('Ricarica');
    expect(html).toContain('Ripristina vista sicura');
    expect(html).toContain('Esporta backup JSON');
    expect(html).toContain('Ripristina dati predefiniti');
    // Automatic recovery must never call resetToDefaults
    expect(onResetDefaults).not.toHaveBeenCalled();
  });

  it('shows repeated-crash guidance when an error reoccurs after safe recovery', () => {
    const onSafeRecover = vi.fn();
    const onResetDefaults = vi.fn();
    const boundary = createBoundaryInstance({
      children: createElement('div', null, 'Contenuto'),
      onSafeRecover,
      onResetDefaults,
      scope: 'root',
    });

    // First crash
    boundary.setState(
      AppErrorBoundary.getDerivedStateFromError(new Error('Primo errore')),
    );
    boundary.componentDidCatch();

    // User clicks "Ripristina vista sicura"
    (boundary as unknown as { handleSafeRecover: () => void }).handleSafeRecover();
    expect(onSafeRecover).toHaveBeenCalledTimes(1);
    expect(boundary.state.hasError).toBe(false);
    expect(boundary.state.recoveryAttempted).toBe(true);
    expect(onResetDefaults).not.toHaveBeenCalled();

    // Second crash after safe recovery
    boundary.setState(
      AppErrorBoundary.getDerivedStateFromError(new Error('Errore ripetuto')),
    );
    boundary.componentDidCatch();

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(html).toContain('Errore ripetuto');
    expect(html).toContain('si è ripresentato anche dopo il ripristino');
    expect(onResetDefaults).not.toHaveBeenCalled();

    // Explicit click on "Ripristina dati predefiniti"
    (boundary as unknown as { handleResetDefaults: () => void }).handleResetDefaults();
    expect(onResetDefaults).toHaveBeenCalledTimes(1);
    expect(boundary.state.hasError).toBe(false);
    expect(boundary.state.recoveryAttempted).toBe(false);
  });

  it('performSafeUiRecovery clears transient UI state and switches away from crashing tab without wiping campaign data', () => {
    useGameStore.setState((s) => ({
      trainer: { ...s.trainer, name: 'Red' },
    }));
    useGameStore.getState().setActiveTab('team');
    useGameStore.getState().setRoomDialogOpen(true);
    startLocalExtendedCheck({
      title: 'Prova estesa attiva',
      targetSuccesses: 4,
    });

    expect(useGameStore.getState().activeTab).toBe('team');
    expect(useGameStore.getState().roomDialogOpen).toBe(true);
    expect(useGameStore.getState().extendedCheck).not.toBeNull();

    performSafeUiRecovery();

    const state = useGameStore.getState();
    // Switches away from 'team' so a crashing TeamTab cannot loop
    expect(state.activeTab).toBe('arena');
    expect(state.roomDialogOpen).toBe(false);
    expect(state.extendedCheck).toBeNull();
    // Campaign data is preserved intact
    expect(state.trainer.name).toBe('Red');

    // Calling safe recovery from another tab returns to 'team'
    performSafeUiRecovery();
    expect(useGameStore.getState().activeTab).toBe('team');
  });
});
