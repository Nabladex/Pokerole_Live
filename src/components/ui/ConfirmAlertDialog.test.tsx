import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import liveRoomDialogSource from '../LiveRoomDialog.tsx?raw';
import { LiveRoomDialog } from '../LiveRoomDialog';
import { ConfirmAlertDialog } from './ConfirmAlertDialog';
import {
  handleAlertDialogCancelEvent,
  syncAlertDialogOpenState,
  type AlertDialogLike,
  type FocusableActionLike,
} from './confirmAlertDialogHelpers';

describe('ConfirmAlertDialog accessible primitive', () => {
  it('renders a native <dialog role="alertdialog"> with aria-modal, aria-labelledby, and aria-describedby', () => {
    const html = renderToStaticMarkup(
      <ConfirmAlertDialog
        open={true}
        title="Profilo disponibile per il recupero"
        titleId="conflict-title"
        descriptionId="conflict-desc"
        description="Vuoi riprendere questo profilo?"
        confirmLabel="Sì, riprendi il mio profilo"
        cancelLabel="No, cambio nome"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(html).toContain('<dialog');
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="conflict-title"');
    expect(html).toContain('aria-describedby="conflict-desc"');
    expect(html).toContain('id="conflict-title"');
    expect(html).toContain('id="conflict-desc"');
    expect(html).toContain('Sì, riprendi il mio profilo');
    expect(html).toContain('No, cambio nome');
  });

  it('disables actions and renders a spinner when busy', () => {
    const html = renderToStaticMarkup(
      <ConfirmAlertDialog
        open={true}
        title="Conferma"
        description="Attendere..."
        confirmLabel="Conferma"
        cancelLabel="Annulla"
        busy={true}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const disabledMatches = html.match(/disabled=""/g) ?? [];
    expect(disabledMatches.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('animate-spin');
  });

  it('invokes showModal() and transfers initial focus when opened, and closes when open becomes false', () => {
    const dialog: AlertDialogLike = {
      open: false,
      showModal: vi.fn(() => {
        dialog.open = true;
      }),
      close: vi.fn(() => {
        dialog.open = false;
      }),
      focus: vi.fn(),
    };
    const confirmBtn: FocusableActionLike = { disabled: false, focus: vi.fn() };
    const cancelBtn: FocusableActionLike = { disabled: false, focus: vi.fn() };

    syncAlertDialogOpenState(dialog, true, confirmBtn, cancelBtn);
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(confirmBtn.focus).toHaveBeenCalledTimes(1);
    expect(cancelBtn.focus).not.toHaveBeenCalled();

    // If primary target is disabled, falls back to secondary action
    const disabledConfirm: FocusableActionLike = { disabled: true, focus: vi.fn() };
    syncAlertDialogOpenState(dialog, true, disabledConfirm, cancelBtn);
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(disabledConfirm.focus).not.toHaveBeenCalled();
    expect(cancelBtn.focus).toHaveBeenCalledTimes(1);

    // Closing invokes dialog.close()
    syncAlertDialogOpenState(dialog, false, confirmBtn, cancelBtn);
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
  });

  it('intercepts Escape via onCancel with preventDefault + stopPropagation without closing parent dialog', () => {
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const onCancel = vi.fn();

    handleAlertDialogCancelEvent({ preventDefault, stopPropagation }, false, onCancel);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);

    // When busy, still intercepts and stops propagation, but does not invoke onCancel
    const busyPrevent = vi.fn();
    const busyStop = vi.fn();
    const busyCancel = vi.fn();
    handleAlertDialogCancelEvent({ preventDefault: busyPrevent, stopPropagation: busyStop }, true, busyCancel);
    expect(busyPrevent).toHaveBeenCalledTimes(1);
    expect(busyStop).toHaveBeenCalledTimes(1);
    expect(busyCancel).not.toHaveBeenCalled();
  });

  it('integrates into LiveRoomDialog with native alertdialog and preserves joinNameInputRef focus restoration', () => {
    const html = renderToStaticMarkup(
      <LiveRoomDialog open={true} onClose={vi.fn()} />,
    );

    expect(html).toContain('<dialog role="alertdialog" aria-modal="true"');
    expect(html).toContain('aria-labelledby="');
    expect(html).toContain('aria-describedby="');
    expect(html).toContain('Profilo disponibile per il recupero');
    expect(html).toContain('Sì, riprendi il mio profilo');
    expect(html).toContain('No, cambio nome');
    expect(html).not.toMatch(/<div[^>]*role="alertdialog"/);

    // Verify LiveRoomDialog delegates to ConfirmAlertDialog, renders conflict details,
    // and restores focus to joinNameInputRef on cancel
    expect(liveRoomDialogSource).toContain('<ConfirmAlertDialog');
    expect(liveRoomDialogSource).toContain('open={Boolean(pendingNameConflict)}');
    expect(liveRoomDialogSource).toContain('pendingNameConflict.existingName');
    expect(liveRoomDialogSource).toContain('pendingNameConflict.teamCount');
    expect(liveRoomDialogSource).toContain('onCancel={handleRejectReclaim}');
    expect(liveRoomDialogSource).toContain('joinNameInputRef.current?.focus()');
    expect(liveRoomDialogSource).not.toMatch(/<div[\s\S]*?role="alertdialog"/);
  });
});
