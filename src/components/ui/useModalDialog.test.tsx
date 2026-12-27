import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PokedexDialog } from '../PokedexDialog';
import { MasterPlayerInspectorDialog } from '../MasterPlayerInspectorDialog';
import { LiveRoomDialog } from '../LiveRoomDialog';
import {
  captureActiveTriggerElement,
  handleModalDialogCancelEvent,
  handleModalDialogCloseEvent,
  requestModalDialogClose,
  restoreTriggerFocus,
  syncModalDialogOpenState,
  type DocumentLike,
  type FocusableTriggerLike,
  type ModalDialogLike,
} from './useModalDialog';

function createMockDialog(
  initialOpen = false,
  onCloseEvent?: () => void,
): ModalDialogLike & {
  showModal: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  flushQueuedCloseEvents: () => void;
  readonly queuedCloseEventCount: number;
} {
  const queuedCloseEvents: Array<() => void> = [];
  const dialog = {
    open: initialOpen,
    showModal: vi.fn(() => {
      dialog.open = true;
    }),
    close: vi.fn(() => {
      const wasOpen = dialog.open;
      dialog.open = false;
      if (wasOpen && onCloseEvent) {
        queuedCloseEvents.push(onCloseEvent);
      }
    }),
    flushQueuedCloseEvents: () => {
      while (queuedCloseEvents.length > 0) {
        const dispatch = queuedCloseEvents.shift();
        dispatch?.();
      }
    },
    get queuedCloseEventCount() {
      return queuedCloseEvents.length;
    },
  };
  return dialog;
}

function createMockTrigger(
  connected = true,
  closestResult: unknown = null,
) {
  return {
    isConnected: connected,
    focus: vi.fn<(options?: FocusOptions) => void>(),
    closest: vi.fn<(selector: string) => unknown>(() => closestResult),
  };
}

describe('useModalDialog lifecycle & focus restoration (WCAG 2.2 SC 2.4.3)', () => {
  it('captures document.activeElement before showModal() and restores focus on native Escape dismissal', () => {
    const trigger = createMockTrigger(true);
    const body = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger, body };
    const dialog = createMockDialog(false);
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const onClose = vi.fn();

    const cleanup = syncModalDialogOpenState(
      dialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );

    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(triggerRef.current).toBe(trigger);

    // Native Escape fires cancel without preventDefault when not busy
    const preventDefault = vi.fn();
    handleModalDialogCancelEvent(
      { preventDefault, target: dialog, currentTarget: dialog },
      false,
    );
    expect(preventDefault).not.toHaveBeenCalled();

    // Browser closes dialog and fires close event
    dialog.open = false;
    doc.activeElement = body;
    handleModalDialogCloseEvent(
      { target: dialog, currentTarget: dialog },
      dialog,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );

    expect(trigger.focus).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Unmount cleanup after already closed is a no-op
    cleanup();
    expect(dialog.close).not.toHaveBeenCalled();
    expect(trigger.focus).toHaveBeenCalledTimes(1);
  });

  it('calls dialog.close() and restores focus before invoking onClose on button/backdrop requestClose without double-firing', () => {
    const trigger = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger };
    const dialog = createMockDialog(false);
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const callOrder: string[] = [];

    dialog.close.mockImplementation(() => {
      dialog.open = false;
      callOrder.push('dialog.close');
    });
    trigger.focus.mockImplementation(() => {
      callOrder.push('trigger.focus');
    });
    const onClose = vi.fn(() => {
      callOrder.push('onClose');
    });

    const cleanup = syncModalDialogOpenState(
      dialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );

    requestModalDialogClose(
      dialog,
      false,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );

    expect(callOrder).toEqual(['dialog.close', 'trigger.focus', 'onClose']);

    // Subsequent native close event from dialog.close() does not double-invoke onClose
    handleModalDialogCloseEvent(
      { target: dialog, currentTarget: dialog },
      dialog,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(trigger.focus).toHaveBeenCalledTimes(1);

    cleanup();
    expect(dialog.close).toHaveBeenCalledTimes(1);
  });

  it('blocks Escape dismissal and requestClose when busy is true', () => {
    const trigger = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger };
    const dialog = createMockDialog(false);
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const onClose = vi.fn();

    syncModalDialogOpenState(dialog, true, triggerRef, hasClosedSessionRef, doc);

    const preventDefault = vi.fn();
    handleModalDialogCancelEvent(
      { preventDefault, target: dialog, currentTarget: dialog },
      true,
    );
    expect(preventDefault).toHaveBeenCalledTimes(1);

    requestModalDialogClose(
      dialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );
    expect(dialog.open).toBe(true);
    expect(dialog.close).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(trigger.focus).not.toHaveBeenCalled();
  });

  it('calls dialog.close() and restores focus during unmount cleanup if component unmounts while open', () => {
    const trigger = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger };
    const dialog = createMockDialog(false);
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };

    const cleanup = syncModalDialogOpenState(
      dialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );
    expect(dialog.open).toBe(true);

    // Component unmounts while still open
    cleanup();
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    expect(trigger.focus).toHaveBeenCalledTimes(1);
    expect(triggerRef.current).toBeNull();
  });

  it('does not call focus() on disconnected triggers (e.g. deleted hotspot or player card)', () => {
    const trigger = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger };
    const dialog = createMockDialog(false);
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const onClose = vi.fn();

    syncModalDialogOpenState(dialog, true, triggerRef, hasClosedSessionRef, doc);

    // Trigger is removed from DOM before dialog closes
    trigger.isConnected = false;

    requestModalDialogClose(
      dialog,
      false,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );

    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(trigger.focus).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('preserves nested dialog isolation: ignores bubbled events and does not steal focus from another open dialog', () => {
    const trigger = createMockTrigger(true);
    const parentDialog = createMockDialog(true);
    const nestedAlertDialog = createMockDialog(true);
    const nestedConfirmBtn = createMockTrigger(true, nestedAlertDialog);
    const doc: DocumentLike = { activeElement: nestedConfirmBtn };

    // Bubbled cancel/close from nested dialog is ignored
    const preventDefault = vi.fn();
    handleModalDialogCancelEvent(
      { preventDefault, target: nestedAlertDialog, currentTarget: parentDialog },
      true,
    );
    expect(preventDefault).not.toHaveBeenCalled();

    const triggerRef = { current: trigger as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const onClose = vi.fn();
    handleModalDialogCloseEvent(
      { target: nestedAlertDialog, currentTarget: parentDialog },
      parentDialog,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(trigger.focus).not.toHaveBeenCalled();

    // Direct restoreTriggerFocus refuses to steal focus from an active nested dialog
    const restored = restoreTriggerFocus(trigger, parentDialog, doc);
    expect(restored).toBe(false);
    expect(trigger.focus).not.toHaveBeenCalled();
  });

  it('ignores document.body / documentElement capture and handles non-DOM dialog objects safely', () => {
    const body = createMockTrigger(true);
    const html = createMockTrigger(true);
    expect(
      captureActiveTriggerElement({ activeElement: body, body, documentElement: html }),
    ).toBeNull();
    expect(
      captureActiveTriggerElement({ activeElement: html, body, documentElement: html }),
    ).toBeNull();
    expect(captureActiveTriggerElement(null)).toBeNull();

    // Dialog without showModal/close methods (e.g. minimal jsdom) does not throw
    const minimalDialog: ModalDialogLike = { open: false };
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const cleanup = syncModalDialogOpenState(
      minimalDialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      null,
    );
    expect(() => cleanup()).not.toThrow();
  });

  it('ignores stale queued close events after a StrictMode mount-cleanup-remount cycle and still handles genuine Escape dismissal', () => {
    const trigger = createMockTrigger(true);
    const body = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger, body };
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const onClose = vi.fn();
    const dialog = createMockDialog(false, () => {
      handleModalDialogCloseEvent(
        { target: dialog, currentTarget: dialog },
        dialog,
        triggerRef,
        hasClosedSessionRef,
        onClose,
        doc,
      );
    });

    // 1. Initial mount
    const cleanupMount = syncModalDialogOpenState(
      dialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );
    expect(dialog.open).toBe(true);
    expect(triggerRef.current).toBe(trigger);

    // 2. React StrictMode runs cleanup synchronously, queueing an async native close event
    doc.activeElement = body;
    cleanupMount();
    expect(dialog.open).toBe(false);
    expect(dialog.queuedCloseEventCount).toBe(1);
    expect(trigger.focus).toHaveBeenCalledTimes(1);

    // Focus was restored to trigger before StrictMode remounts synchronously
    doc.activeElement = trigger;

    // 3. React StrictMode remounts synchronously before the queued close event fires
    const cleanupRemount = syncModalDialogOpenState(
      dialog,
      true,
      triggerRef,
      hasClosedSessionRef,
      doc,
    );
    expect(dialog.open).toBe(true);
    expect(hasClosedSessionRef.current).toBe(false);
    expect(triggerRef.current).toBe(trigger);

    // 4. Queued stale close event from step 2 fires while the dialog is open again
    dialog.flushQueuedCloseEvents();
    expect(dialog.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(hasClosedSessionRef.current).toBe(false);
    expect(triggerRef.current).toBe(trigger);
    expect(trigger.focus).toHaveBeenCalledTimes(1);

    // 5. Genuine Escape dismissal later still restores focus and invokes onClose once
    dialog.open = false;
    doc.activeElement = body;
    handleModalDialogCloseEvent(
      { target: dialog, currentTarget: dialog },
      dialog,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(trigger.focus).toHaveBeenCalledTimes(2);
    expect(triggerRef.current).toBeNull();

    cleanupRemount();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores stale queued close events across rapid close-and-reopen transitions while still firing onClose once on Escape', () => {
    const trigger = createMockTrigger(true);
    const body = createMockTrigger(true);
    const doc: DocumentLike = { activeElement: trigger, body };
    const triggerRef = { current: null as FocusableTriggerLike | null };
    const hasClosedSessionRef = { current: false };
    const onClose = vi.fn();
    const dialog = createMockDialog(false, () => {
      handleModalDialogCloseEvent(
        { target: dialog, currentTarget: dialog },
        dialog,
        triggerRef,
        hasClosedSessionRef,
        onClose,
        doc,
      );
    });

    // Rapid open -> close (open=false) -> reopen before queued close event fires
    syncModalDialogOpenState(dialog, true, triggerRef, hasClosedSessionRef, doc);
    syncModalDialogOpenState(dialog, false, triggerRef, hasClosedSessionRef, doc);
    expect(dialog.open).toBe(false);
    expect(dialog.queuedCloseEventCount).toBe(1);

    syncModalDialogOpenState(dialog, true, triggerRef, hasClosedSessionRef, doc);
    expect(dialog.open).toBe(true);

    dialog.flushQueuedCloseEvents();
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    expect(triggerRef.current).toBe(trigger);

    // Rapid requestClose -> reopen before queued close event fires
    requestModalDialogClose(
      dialog,
      false,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.queuedCloseEventCount).toBe(1);

    syncModalDialogOpenState(dialog, true, triggerRef, hasClosedSessionRef, doc);
    expect(dialog.open).toBe(true);

    dialog.flushQueuedCloseEvents();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(true);

    // Escape closes the dialog before an earlier stale close event fires: onClose runs once
    syncModalDialogOpenState(dialog, false, triggerRef, hasClosedSessionRef, doc);
    syncModalDialogOpenState(dialog, true, triggerRef, hasClosedSessionRef, doc);
    expect(dialog.queuedCloseEventCount).toBe(1);

    const focusCountBeforeEscape = trigger.focus.mock.calls.length;
    dialog.open = false;
    doc.activeElement = body;

    // First the earlier queued close event flushes, then the native Escape close event fires
    dialog.flushQueuedCloseEvents();
    handleModalDialogCloseEvent(
      { target: dialog, currentTarget: dialog },
      dialog,
      triggerRef,
      hasClosedSessionRef,
      onClose,
      doc,
    );

    expect(onClose).toHaveBeenCalledTimes(2);
    expect(trigger.focus).toHaveBeenCalledTimes(focusCountBeforeEscape + 1);

    // Null dialog is handled safely without throwing
    const nullOnClose = vi.fn();
    expect(() =>
      handleModalDialogCloseEvent(
        { target: undefined, currentTarget: undefined },
        null,
        { current: null },
        { current: false },
        nullOnClose,
        doc,
      ),
    ).not.toThrow();
    expect(nullOnClose).toHaveBeenCalledTimes(1);
  });

  it('renders migrated PokedexDialog, MasterPlayerInspectorDialog, and LiveRoomDialog cleanly in SSR', () => {
    const pokedexHtml = renderToStaticMarkup(
      <PokedexDialog open={true} onClose={vi.fn()} data={null} />,
    );
    expect(pokedexHtml).toContain('<dialog');

    const emptyInspectorHtml = renderToStaticMarkup(
      <MasterPlayerInspectorDialog
        open={true}
        onClose={vi.fn()}
        player={null}
        data={{
          pokedex: [],
          speciesMap: {},
          moves: [],
          movesMap: {},
          abilities: [],
          abilitiesMap: {},
          items: [],
          itemsMap: {},
          typeChart: {} as never,
        }}
        defenseMode="tabletop"
      />,
    );
    expect(emptyInspectorHtml).toContain('<dialog');

    const liveRoomHtml = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );
    expect(liveRoomHtml).toContain('<dialog');
    expect(liveRoomHtml).toContain('role="alertdialog"');
  });
});
