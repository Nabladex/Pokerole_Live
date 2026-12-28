import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Crown,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Radio,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildRoomInviteUrl,
  isPlaceholderTrainerName,
  normalizeRoomCode,
} from '../services/roomHelpers/shared';
import { compareLocalizedText, useI18n } from '../i18n';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { RankBadge } from './RankBadge';
import { PokeballIcon, RankIcon } from './icons';
import { StatusDotIndicator } from './icons/CorebookSymbols';
import { ConfirmAlertDialog } from './ui/ConfirmAlertDialog';
import { useModalDialog } from './ui/useModalDialog';

interface LiveRoomDialogProps {
  open: boolean;
  onClose: () => void;
}

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function LiveRoomDialog({
  open,
  onClose: onCloseProp,
}: LiveRoomDialogProps) {
  const { lang, t } = useI18n();
  const joinNameInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const joinCodeId = useId();
  const joinNameId = useId();
  const joinNameErrorId = `${joinNameId}-error`;
  const masterNameId = useId();
  const masterNameErrorId = `${masterNameId}-error`;
  const copyTimerRef = useRef<number | null>(null);
  const reclaimFocusTimerRef = useRef<number | null>(null);

  const trainer = useGameStore((s) => s.trainer);
  const roomDialogIntent = useGameStore((s) => s.roomDialogIntent);
  const setRoomDialogIntent = useGameStore((s) => s.setRoomDialogIntent);
  const pendingInviteRoomCode = useGameStore((s) => s.pendingInviteRoomCode);
  const setPendingInviteRoomCode = useGameStore(
    (s) => s.setPendingInviteRoomCode,
  );

  const status = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const role = useRoomStore((s) => s.role);
  const playerId = useRoomStore((s) => s.playerId);
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const roomHostId = useRoomStore((s) => s.roomDoc?.hostId);
  const isOnline = useRoomStore((s) => s.isOnline);
  const hostAuthMismatch = useRoomStore((s) => s.hostAuthMismatch);
  const errorMessage = useRoomStore((s) => s.errorMessage);
  const pendingNameConflict = useRoomStore((s) => s.pendingNameConflict);
  const clearError = useRoomStore((s) => s.clearError);
  const clearPendingNameConflict = useRoomStore(
    (s) => s.clearPendingNameConflict,
  );
  const createRoom = useRoomStore((s) => s.createRoom);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const releasePlayerSeat = useRoomStore((s) => s.releasePlayerSeat);

  const initialCleanName = isPlaceholderTrainerName(trainer.name)
    ? ''
    : trainer.name.trim();
  const [masterTrainerName, setMasterTrainerName] = useState(initialCleanName);
  const [joinCodeInput, setJoinCodeInput] = useState(
    () => pendingInviteRoomCode ?? '',
  );
  const [joinTrainerName, setJoinTrainerName] = useState(initialCleanName);
  const [wasOpen, setWasOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
  const [copyTarget, setCopyTarget] = useState<'link' | 'code' | null>(null);
  const [copyFeedbackSeq, setCopyFeedbackSeq] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [releasingPlayerId, setReleasingPlayerId] = useState<string | null>(
    null,
  );

  if (open && !wasOpen) {
    setWasOpen(true);
    const nextName = isPlaceholderTrainerName(trainer.name)
      ? ''
      : trainer.name.trim();
    setMasterTrainerName(nextName);
    setJoinTrainerName(nextName);
    if (pendingInviteRoomCode) {
      setJoinCodeInput(pendingInviteRoomCode);
    }
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    if (open && pendingInviteRoomCode) {
      setJoinCodeInput(pendingInviteRoomCode);
      setPendingInviteRoomCode(null);
    }
  }, [open, pendingInviteRoomCode, setPendingInviteRoomCode]);

  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose: handleDialogClose,
  } = useModalDialog({
    open,
    onClose: () => {
      clearError();
      clearPendingNameConflict();
      setRoomDialogIntent(null);
      onCloseProp();
    },
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (reclaimFocusTimerRef.current !== null) {
        window.clearTimeout(reclaimFocusTimerRef.current);
        reclaimFocusTimerRef.current = null;
      }
    };
  }, []);

  const handleClose = () => {
    clearError();
    clearPendingNameConflict();
    setRoomDialogIntent(null);
    onClose();
  };

  const showCreateForm = roomDialogIntent !== 'join';
  const showJoinForm = roomDialogIntent !== 'create';
  const isSingleFormIntent =
    roomDialogIntent === 'create' || roomDialogIntent === 'join';

  const isInRoom = Boolean(
    roomCode && (status === 'connected' || status === 'reconnecting'),
  );
  const isBusy = status === 'connecting';

  const cleanMasterName = masterTrainerName.trim();
  const isMasterNameInvalid = isPlaceholderTrainerName(cleanMasterName);
  const cleanJoinName = joinTrainerName.trim();
  const isJoinNameInvalid = isPlaceholderTrainerName(cleanJoinName);

  const handleCopyText = async (text: string, target: 'link' | 'code') => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = legacyCopyText(text);
    }
    setCopyTarget(target);
    setCopyStatus(ok ? 'copied' : 'failed');
    setCopyFeedbackSeq((n) => n + 1);
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      setCopyTarget(null);
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleCopyInviteLink = async () => {
    if (!roomCode) return;
    await handleCopyText(buildRoomInviteUrl(roomCode), 'link');
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    await handleCopyText(roomCode, 'code');
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isMasterNameInvalid) return;
    clearError();
    clearPendingNameConflict();
    await createRoom(cleanMasterName);
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isJoinNameInvalid || !joinCodeInput.trim()) return;
    clearError();
    await joinRoom(joinCodeInput, cleanJoinName);
  };

  const handleConfirmReclaim = async () => {
    if (isJoinNameInvalid || !joinCodeInput.trim()) return;
    clearError();
    await joinRoom(joinCodeInput, cleanJoinName, {
      confirmReclaimExistingName: true,
    });
  };

  const handleRejectReclaim = () => {
    clearPendingNameConflict();
    if (reclaimFocusTimerRef.current !== null) {
      window.clearTimeout(reclaimFocusTimerRef.current);
    }
    reclaimFocusTimerRef.current = window.setTimeout(() => {
      joinNameInputRef.current?.focus();
      joinNameInputRef.current?.select();
      reclaimFocusTimerRef.current = null;
    }, 0);
  };

  const handleReleaseSeat = async (targetPlayerId: string) => {
    if (releasingPlayerId) return;
    setReleasingPlayerId(targetPlayerId);
    try {
      clearError();
      await releasePlayerSeat(targetPlayerId);
    } finally {
      setReleasingPlayerId(null);
    }
  };

  const handleLeaveRoom = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      clearError();
      clearPendingNameConflict();
      await leaveRoom();
    } finally {
      setLeaving(false);
    }
  };

  const participants = roomPlayers
    ? Object.values(roomPlayers).sort((a, b) => {
        if (a.role === 'master' && b.role !== 'master') return -1;
        if (b.role === 'master' && a.role !== 'master') return 1;
        return compareLocalizedText(a.trainerName, b.trainerName, lang);
      })
    : [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleDialogClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="pr-dialog max-h-[90dvh] overflow-y-auto p-0"
    >
      <div
        className="h-[3px] w-full shrink-0"
        style={{
          background:
            'linear-gradient(90deg, var(--pr-accent-crimson) 0%, var(--pr-accent-gold) 52%, var(--pr-accent-sky) 100%)',
        }}
      />
      <div className="pr-sheet-header px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
            style={{
              borderColor: isInRoom
                ? status === 'reconnecting'
                  ? 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)'
                  : 'color-mix(in oklab, var(--pr-accent-emerald) 48%, transparent)'
                : 'color-mix(in oklab, var(--pr-accent-crimson) 42%, transparent)',
              backgroundColor: isInRoom
                ? status === 'reconnecting'
                  ? 'var(--pr-chip-gold-bg)'
                  : 'var(--pr-chip-emerald-bg)'
                : 'var(--pr-chip-crimson-bg)',
              color: isInRoom
                ? status === 'reconnecting'
                  ? 'var(--pr-accent-gold-text)'
                  : 'var(--pr-accent-emerald-text)'
                : 'var(--pr-accent-crimson-text)',
            }}
          >
            <PokeballIcon size={20} />
          </div>
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display truncate text-base font-bold text-[var(--pr-text)] sm:text-lg"
            >
              {t('liveRoom.title')}
            </h2>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--pr-text-muted)]">
              <Radio
                className="h-3.5 w-3.5 shrink-0"
                style={{
                  color: isInRoom
                    ? status === 'reconnecting'
                      ? 'var(--pr-accent-gold)'
                      : 'var(--pr-accent-emerald)'
                    : 'var(--pr-text-subtle)',
                }}
                aria-hidden="true"
              />
              <span>
                {isInRoom
                  ? status === 'reconnecting'
                    ? t('liveRoom.subtitleReconnecting')
                    : t('liveRoom.subtitleSyncActive')
                  : t('liveRoom.subtitleLocalMode')}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label={t('liveRoom.closeAria')}
          className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border p-3 text-xs font-medium"
            style={{
              borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
              backgroundColor: 'var(--pr-chip-crimson-bg)',
              color: 'var(--pr-accent-crimson-text)',
            }}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isInRoom && roomCode ? (
          <div className="space-y-4">
            {hostAuthMismatch && (
              <output
                className="flex items-start gap-2 rounded-xl border p-3 text-xs font-medium"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)',
                  backgroundColor: 'var(--pr-chip-gold-bg)',
                  color: 'var(--pr-text)',
                }}
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{ color: 'var(--pr-accent-gold-text)' }}
                  aria-hidden="true"
                />
                <span>{t('liveRoom.hostAuthMismatchWarning')}</span>
              </output>
            )}

            {/* Active Room Status Card */}
            <div className="pr-card-editorial">
              <div className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {isOnline && status === 'connected' ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-emerald-bg)',
                          color: 'var(--pr-accent-emerald-text)',
                        }}
                      >
                        <StatusDotIndicator
                          pulse
                          dotClassName="inline-flex h-2 w-2 shrink-0 rounded-full bg-[var(--pr-accent-emerald)] ring-2 ring-[var(--pr-accent-emerald)]/35"
                        />
                        {t('liveRoom.connectedLive')}
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-gold-bg)',
                          color: 'var(--pr-accent-gold-text)',
                        }}
                      >
                        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('liveRoom.reconnectingOffline')}
                      </span>
                    )}

                    <span
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold"
                      style={{
                        borderColor:
                          role === 'master'
                            ? 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)'
                            : 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                        backgroundColor:
                          role === 'master'
                            ? 'var(--pr-chip-gold-bg)'
                            : 'var(--pr-chip-sky-bg)',
                        color: role === 'master' ? 'var(--pr-accent-gold-text)' : 'var(--pr-accent-sky-text)',
                      }}
                    >
                      {role === 'master' ? (
                        <Crown className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <PokeballIcon size={12} />
                      )}
                      {role === 'master'
                        ? t('welcome.roleMaster')
                        : t('welcome.rolePlayer')}
                    </span>
                  </div>

                  <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                    {participants.length === 1
                      ? t('liveRoom.participantOne', {
                          count: participants.length,
                        })
                      : t('liveRoom.participantMany', {
                          count: participants.length,
                        })}
                  </span>
                </div>

                <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      {t('liveRoom.roomCodeLabel')}
                    </div>
                    <code className="font-mono-num text-xl font-bold tracking-wider text-[var(--pr-text)]">
                      {roomCode}
                    </code>
                  </div>

                  <div className="relative flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="pr-btn-primary pr-target-min min-h-8 px-3 py-1.5 text-xs"
                    >
                      {copyStatus === 'copied' && copyTarget === 'link' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copyStatus === 'copied' && copyTarget === 'link'
                          ? t('liveRoom.copied')
                          : copyStatus === 'failed' && copyTarget === 'link'
                            ? t('liveRoom.copyError')
                            : lang === 'en'
                              ? 'Copy invite link'
                              : 'Copia link invito'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="pr-btn-secondary pr-target-min min-h-8 min-w-8 px-3 py-1.5 text-xs"
                    >
                      {copyStatus === 'copied' && copyTarget === 'code' ? (
                        <Check
                          className="h-3.5 w-3.5"
                          style={{ color: 'var(--pr-accent-emerald)' }}
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copyStatus === 'copied' && copyTarget === 'code'
                          ? t('liveRoom.copied')
                          : copyStatus === 'failed' && copyTarget === 'code'
                            ? t('liveRoom.copyError')
                            : lang === 'en'
                              ? 'Copy code'
                              : 'Copia codice'}
                      </span>
                    </button>
                    <span
                      role="status"
                      className={`sr-only transition-opacity ${
                        copyStatus === 'idle' ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      {copyStatus === 'copied'
                        ? `${
                            copyTarget === 'link'
                              ? lang === 'en'
                                ? `Invite link for room ${roomCode} copied`
                                : `Link invito per stanza ${roomCode} copiato`
                              : t('liveRoom.srCodeCopied', { roomCode })
                          }${copyFeedbackSeq % 2 === 0 ? '' : '\u00A0'}`
                        : copyStatus === 'failed'
                          ? `${t('liveRoom.srCopyFailed')}${copyFeedbackSeq % 2 === 0 ? '' : '\u00A0'}`
                          : ''}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('liveRoom.shareHint')}
                </p>
              </div>
            </div>

            {/* Participants Roster */}
            <div className="space-y-2">
              <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {t('liveRoom.participantsHeading', {
                    count: participants.length,
                  })}
                </span>
              </h3>

              <ul className="space-y-2">
                {participants.map((p) => {
                  const isMe = p.playerId === playerId;
                  return (
                    <li
                      key={p.playerId}
                      className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                          style={{
                            borderColor:
                              p.role === 'master'
                                ? 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)'
                                : 'var(--pr-border)',
                            backgroundColor:
                              p.role === 'master'
                                ? 'var(--pr-chip-gold-bg)'
                                : 'var(--pr-surface-alt)',
                            color:
                              p.role === 'master'
                                ? 'var(--pr-accent-gold-text)'
                                : 'var(--pr-text-muted)',
                          }}
                        >
                          {p.role === 'master' ? (
                            <RankIcon rank={p.trainerRank} size={13} />
                          ) : (
                            <PokeballIcon size={13} />
                          )}
                        </span>
                        <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                          {p.trainerName}
                        </span>
                        {isMe && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: 'var(--pr-chip-emerald-bg)',
                              color: 'var(--pr-accent-emerald-text)',
                            }}
                          >
                            {t('liveRoom.youBadge')}
                          </span>
                        )}
                        <span
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor:
                              p.role === 'master'
                                ? 'var(--pr-chip-gold-bg)'
                                : 'var(--pr-surface-alt)',
                            color:
                              p.role === 'master'
                                ? 'var(--pr-accent-gold-text)'
                                : 'var(--pr-text-muted)',
                          }}
                        >
                          {p.role === 'master'
                            ? t('welcome.roleMaster')
                            : t('welcome.rolePlayer')}
                        </span>
                        <RankBadge rank={p.trainerRank} />
                      </div>

                      <div className="flex items-center gap-2">
                        {role === 'master' &&
                          p.role !== 'master' &&
                          p.playerId !== roomHostId &&
                          (p.authUid ? (
                            <button
                              type="button"
                              disabled={releasingPlayerId !== null || isBusy}
                              onClick={() => void handleReleaseSeat(p.playerId)}
                              title={t('liveRoom.releaseSeatTitle')}
                              className="pr-btn-secondary inline-flex min-h-7 items-center gap-1 px-2 py-1 text-[11px] font-semibold disabled:opacity-50"
                            >
                              {releasingPlayerId === p.playerId ? (
                                <Loader2
                                  className="h-3 w-3 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <KeyRound
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{t('liveRoom.releaseSeat')}</span>
                            </button>
                          ) : (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--pr-chip-gold-bg)',
                                color: 'var(--pr-accent-gold-text)',
                              }}
                            >
                              {t('liveRoom.seatOpen')}
                            </span>
                          ))}
                        <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                          {t('liveRoom.pokemonCount', { count: p.team.length })}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pr-border)] pt-4">
              <p className="text-xs text-[var(--pr-text-muted)]">
                {t('liveRoom.leaveHint')}
              </p>

              <button
                type="button"
                disabled={leaving || isBusy}
                onClick={() => void handleLeaveRoom()}
                className="inline-flex items-center gap-2 rounded-[var(--pr-radius-btn)] border px-4 py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 48%, transparent)',
                  backgroundColor: 'var(--pr-chip-crimson-bg)',
                  color: 'var(--pr-accent-crimson-text)',
                }}
              >
                {leaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {leaving ? t('liveRoom.leaving') : t('liveRoom.leaveRoom')}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <ConfirmAlertDialog
              open={Boolean(pendingNameConflict)}
              title={t('liveRoom.reclaimTitle')}
              titleId={`${joinNameId}-conflict-title`}
              descriptionId={`${joinNameId}-conflict-desc`}
              description={
                pendingNameConflict ? (
                  <>
                    {t('liveRoom.reclaimDescBefore')}{' '}
                    <strong className="font-bold text-[var(--pr-text)]">
                      {pendingNameConflict.existingName}
                    </strong>{' '}
                    {t('liveRoom.reclaimDescAfter', {
                      count: pendingNameConflict.teamCount,
                    })}
                  </>
                ) : null
              }
              confirmLabel={t('liveRoom.reclaimConfirm')}
              cancelLabel={t('liveRoom.reclaimCancel')}
              busy={isBusy}
              onConfirm={() => void handleConfirmReclaim()}
              onCancel={handleRejectReclaim}
            />

            <div
              className={
                isSingleFormIntent
                  ? 'grid grid-cols-1 gap-4'
                  : 'grid grid-cols-1 gap-4 md:grid-cols-2'
              }
            >
              {/* Option 1: Create Room (Master) */}
              {showCreateForm && (
              <form
                onSubmit={handleCreateRoom}
                className="pr-panel-inset flex flex-col justify-between space-y-4 p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Crown
                      className="h-5 w-5 shrink-0"
                      style={{ color: 'var(--pr-accent-gold)' }}
                      aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                      {t('liveRoom.createTitle')}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('liveRoom.createDescBefore')}{' '}
                    <code className="font-mono-num font-semibold text-[var(--pr-text)]">
                      PIKA-7K9M-2X4Q-8N3V
                    </code>
                    {t('liveRoom.createDescAfter')}
                  </p>

                  <div>
                    <label
                      htmlFor={masterNameId}
                      className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                    >
                      {t('liveRoom.masterNameLabel')}
                    </label>
                    <input
                      id={masterNameId}
                      type="text"
                      required
                      value={masterTrainerName}
                      onChange={(e) => {
                        setMasterTrainerName(e.target.value);
                        if (pendingNameConflict) clearPendingNameConflict();
                      }}
                      placeholder={t('liveRoom.masterNamePlaceholder')}
                      aria-invalid={isMasterNameInvalid}
                      aria-describedby={
                        isMasterNameInvalid ? masterNameErrorId : undefined
                      }
                      className="pr-input placeholder:text-[var(--pr-text-subtle)]"
                      style={
                        isMasterNameInvalid
                          ? { borderColor: 'var(--pr-accent-gold)' }
                          : undefined
                      }
                    />
                    {isMasterNameInvalid && (
                      <p
                        id={masterNameErrorId}
                        className="mt-1 text-[11px] font-medium"
                        style={{ color: 'var(--pr-accent-gold)' }}
                      >
                        {t('liveRoom.nameInvalidHint')}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || isMasterNameInvalid}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--pr-radius-btn)] px-4 py-2.5 text-sm font-bold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  style={{ backgroundColor: 'var(--pr-accent-gold)' }}
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Crown className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{t('welcome.createLiveRoom')}</span>
                </button>
              </form>
              )}

              {/* Option 2: Join Room (Player) */}
              {showJoinForm && (
              <form
                onSubmit={handleJoinRoom}
                className="pr-panel-inset flex flex-col justify-between space-y-4 p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <UserPlus
                      className="h-5 w-5 shrink-0"
                      style={{ color: 'var(--pr-accent-sky)' }}
                      aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                      {t('liveRoom.joinTitle')}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('liveRoom.joinDesc')}
                  </p>

                  <div>
                    <label
                      htmlFor={joinCodeId}
                      className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                    >
                      {t('liveRoom.roomCodeLabel')}
                    </label>
                    <input
                      id={joinCodeId}
                      type="text"
                      required
                      value={joinCodeInput}
                      onChange={(e) => {
                        setJoinCodeInput(normalizeRoomCode(e.target.value));
                        if (pendingNameConflict) clearPendingNameConflict();
                      }}
                      placeholder={t('liveRoom.joinCodePlaceholder')}
                      autoComplete="off"
                      className="pr-input font-mono-num uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal placeholder:text-[var(--pr-text-subtle)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={joinNameId}
                      className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                    >
                      {t('liveRoom.joinNameLabel')}
                    </label>
                    <input
                      ref={joinNameInputRef}
                      id={joinNameId}
                      type="text"
                      required
                      value={joinTrainerName}
                      onChange={(e) => {
                        setJoinTrainerName(e.target.value);
                        if (pendingNameConflict) clearPendingNameConflict();
                      }}
                      placeholder={t('liveRoom.joinNamePlaceholder')}
                      aria-invalid={isJoinNameInvalid}
                      aria-describedby={
                        isJoinNameInvalid ? joinNameErrorId : undefined
                      }
                      className="pr-input placeholder:text-[var(--pr-text-subtle)]"
                      style={
                        isJoinNameInvalid
                          ? { borderColor: 'var(--pr-accent-gold)' }
                          : undefined
                      }
                    />
                    {isJoinNameInvalid && (
                      <p
                        id={joinNameErrorId}
                        className="mt-1 text-[11px] font-medium"
                        style={{ color: 'var(--pr-accent-gold)' }}
                      >
                        {t('liveRoom.nameInvalidHint')}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || isJoinNameInvalid || !joinCodeInput.trim()}
                  className="pr-btn-primary w-full py-2.5 text-sm font-bold"
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{t('liveRoom.joinSubmit')}</span>
                </button>
              </form>
              )}
            </div>

            {isSingleFormIntent && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs text-[var(--pr-text-muted)]">
                <button
                  type="button"
                  onClick={() =>
                    setRoomDialogIntent(
                      roomDialogIntent === 'create' ? 'join' : 'create',
                    )
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                >
                  {roomDialogIntent === 'create' ? (
                    <>
                      <UserPlus
                        className="h-3.5 w-3.5 text-[var(--pr-accent-sky)]"
                        aria-hidden="true"
                      />
                      <span>{t('welcome.joinLiveRoom')}</span>
                    </>
                  ) : (
                    <>
                      <Crown
                        className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                        aria-hidden="true"
                      />
                      <span>{t('welcome.createLiveRoom')}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
