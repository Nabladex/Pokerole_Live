import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Crown,
  KeyRound,
  Loader2,
  LogOut,
  Radio,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  isPlaceholderTrainerName,
  normalizeRoomCode,
} from '../services/roomHelpers/shared';
import { HOST_AUTH_MISMATCH_WARNING } from '../services/roomConstants';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { RankBadge } from './RankBadge';
import { PokeballIcon, RankIcon } from './icons';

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

export function LiveRoomDialog({ open, onClose }: LiveRoomDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const joinNameInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const joinCodeId = useId();
  const joinNameId = useId();
  const masterNameId = useId();
  const copyTimerRef = useRef<number | null>(null);
  const reclaimFocusTimerRef = useRef<number | null>(null);

  const trainer = useGameStore((s) => s.trainer);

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
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinTrainerName, setJoinTrainerName] = useState(initialCleanName);
  const [wasOpen, setWasOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  );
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
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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
    onClose();
  };

  const isInRoom = Boolean(
    roomCode && (status === 'connected' || status === 'reconnecting'),
  );
  const isBusy = status === 'connecting';

  const cleanMasterName = masterTrainerName.trim();
  const isMasterNameInvalid = isPlaceholderTrainerName(cleanMasterName);
  const cleanJoinName = joinTrainerName.trim();
  const isJoinNameInvalid = isPlaceholderTrainerName(cleanJoinName);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(roomCode);
      ok = true;
    } catch {
      ok = legacyCopyText(roomCode);
    }
    setCopyStatus(ok ? 'copied' : 'failed');
    setCopyFeedbackSeq((n) => n + 1);
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      copyTimerRef.current = null;
    }, 2000);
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
    await joinRoom(joinCodeInput, cleanJoinName, {
      requireReclaimConfirmation: true,
    });
  };

  const handleConfirmReclaim = async () => {
    if (isJoinNameInvalid || !joinCodeInput.trim()) return;
    clearError();
    await joinRoom(joinCodeInput, cleanJoinName, {
      requireReclaimConfirmation: true,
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
        return a.trainerName.localeCompare(b.trainerName, 'it');
      })
    : [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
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
                  ? 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)'
                  : 'color-mix(in oklab, var(--pr-accent-emerald) 14%, transparent)'
                : 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
              color: isInRoom
                ? status === 'reconnecting'
                  ? 'var(--pr-accent-gold)'
                  : 'var(--pr-accent-emerald)'
                : 'var(--pr-accent-crimson)',
            }}
          >
            <PokeballIcon size={20} />
          </div>
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display truncate text-base font-bold text-[var(--pr-text)] sm:text-lg"
            >
              Stanza Live Multiplayer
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
                    ? 'Riconnessione in corso...'
                    : 'Sincronizzazione attiva'
                  : 'Modalità locale'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Chiudi modale Stanza Live"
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
              backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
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
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border p-3 text-xs font-medium"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 12%, transparent)',
                  color: 'var(--pr-text)',
                }}
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{ color: 'var(--pr-accent-gold)' }}
                  aria-hidden="true"
                />
                <span>{HOST_AUTH_MISMATCH_WARNING}</span>
              </div>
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
                          backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 14%, transparent)',
                          color: 'var(--pr-accent-emerald)',
                        }}
                      >
                        <span
                          className="h-2 w-2 animate-pulse rounded-full"
                          style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
                          aria-hidden="true"
                        />
                        Connesso Live
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                          backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)',
                          color: 'var(--pr-accent-gold)',
                        }}
                      >
                        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Riconnessione / Offline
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
                            ? 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)'
                            : 'color-mix(in oklab, var(--pr-accent-sky) 14%, transparent)',
                        color: role === 'master' ? 'var(--pr-accent-gold)' : 'var(--pr-accent-sky)',
                      }}
                    >
                      {role === 'master' ? (
                        <Crown className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <PokeballIcon size={12} />
                      )}
                      {role === 'master' ? 'Master' : 'Giocatore'}
                    </span>
                  </div>

                  <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                    {participants.length}{' '}
                    {participants.length === 1 ? 'partecipante' : 'partecipanti'}
                  </span>
                </div>

                <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Codice Stanza
                    </div>
                    <code className="font-mono-num text-xl font-bold tracking-wider text-[var(--pr-text)]">
                      {roomCode}
                    </code>
                  </div>

                  <div className="relative flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      aria-label="Copia codice stanza"
                      className="pr-btn-secondary min-h-8 min-w-8 px-3 py-1.5 text-xs"
                    >
                      {copyStatus === 'copied' ? (
                        <Check
                          className="h-3.5 w-3.5"
                          style={{ color: 'var(--pr-accent-emerald)' }}
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copyStatus === 'copied'
                          ? 'Copiato'
                          : copyStatus === 'failed'
                            ? 'Errore'
                            : 'Copia'}
                      </span>
                    </button>
                    <span
                      role="status"
                      className={`sr-only transition-opacity ${
                        copyStatus === 'idle' ? 'opacity-0' : 'opacity-100'
                      }`}
                    >
                      {copyStatus === 'copied'
                        ? `Codice stanza ${roomCode} copiato${copyFeedbackSeq % 2 === 0 ? '' : '\u00A0'}`
                        : copyStatus === 'failed'
                          ? `Copia non riuscita${copyFeedbackSeq % 2 === 0 ? '' : '\u00A0'}`
                          : ''}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[var(--pr-text-muted)]">
                  Condividi questo codice con i tuoi amici per sincronizzare Arena,
                  squadre, tiri di dado e catture in tempo reale.
                </p>
              </div>
            </div>

            {/* Participants Roster */}
            <div className="space-y-2">
              <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Partecipanti nella Stanza ({participants.length})</span>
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
                                ? 'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)'
                                : 'var(--pr-surface-alt)',
                            color:
                              p.role === 'master'
                                ? 'var(--pr-accent-gold)'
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
                              backgroundColor: 'color-mix(in oklab, var(--pr-accent-emerald) 16%, transparent)',
                              color: 'var(--pr-accent-emerald)',
                            }}
                          >
                            Tu
                          </span>
                        )}
                        <span
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor:
                              p.role === 'master'
                                ? 'color-mix(in oklab, var(--pr-accent-gold) 16%, transparent)'
                                : 'var(--pr-surface-alt)',
                            color:
                              p.role === 'master'
                                ? 'var(--pr-accent-gold)'
                                : 'var(--pr-text-muted)',
                          }}
                        >
                          {p.role === 'master' ? 'Master' : 'Giocatore'}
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
                              title="Consenti a questo giocatore di rientrare da un altro dispositivo o browser"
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
                              <span>Libera posto</span>
                            </button>
                          ) : (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor:
                                  'color-mix(in oklab, var(--pr-accent-gold) 14%, transparent)',
                                color: 'var(--pr-accent-gold)',
                              }}
                            >
                              Posto libero
                            </span>
                          ))}
                        <span className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                          {p.team.length} Pokémon
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pr-border)] pt-4">
              <p className="text-xs text-[var(--pr-text-muted)]">
                Uscendo tornerai in modalità locale senza perdere la tua squadra.
              </p>

              <button
                type="button"
                disabled={leaving || isBusy}
                onClick={() => void handleLeaveRoom()}
                className="inline-flex items-center gap-2 rounded-[var(--pr-radius-btn)] border px-4 py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 48%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-crimson) 14%, transparent)',
                  color: 'var(--pr-accent-crimson-text)',
                }}
              >
                {leaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{leaving ? 'Uscita...' : 'Esci dalla Stanza'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingNameConflict && (
              <div
                role="alertdialog"
                aria-labelledby={`${joinNameId}-conflict-title`}
                className="space-y-3 rounded-xl border p-4 text-sm text-[var(--pr-text)]"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 58%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 12%, transparent)',
                }}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0"
                    style={{ color: 'var(--pr-accent-gold)' }}
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h3
                      id={`${joinNameId}-conflict-title`}
                      className="font-display text-sm font-bold text-[var(--pr-text)]"
                    >
                      Profilo disponibile per il recupero
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--pr-text-muted)]">
                      Il profilo{' '}
                      <strong className="font-bold text-[var(--pr-text)]">
                        {pendingNameConflict.existingName}
                      </strong>{' '}
                      ({pendingNameConflict.teamCount} Pokémon) è stato liberato
                      dal Master oppure appartiene già a questa sessione. Vuoi
                      riprendere questo profilo?
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleConfirmReclaim()}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] px-3.5 text-xs font-extrabold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--pr-accent-gold)' }}
                  >
                    {isBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>Sì, riprendi il mio profilo</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRejectReclaim}
                    className="pr-btn-secondary min-h-9 px-3.5 text-xs"
                  >
                    No, cambio nome
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Option 1: Create Room (Master) */}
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
                      1. Crea Stanza (Master)
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Genera un codice stanza univoco (es.{' '}
                    <code className="font-mono-num font-semibold text-[var(--pr-text)]">
                      PIKA-7K9M-2X4Q-8N3V
                    </code>
                    ) e condividilo con il gruppo.
                  </p>

                  <div>
                    <label
                      htmlFor={masterNameId}
                      className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                    >
                      Nome Master / Allenatore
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
                      placeholder="Es. Prof. Oak, Marco..."
                      aria-invalid={isMasterNameInvalid}
                      className="pr-input placeholder:text-[var(--pr-text-subtle)]"
                      style={
                        isMasterNameInvalid
                          ? { borderColor: 'var(--pr-accent-gold)' }
                          : undefined
                      }
                    />
                    {isMasterNameInvalid && (
                      <p
                        className="mt-1 text-[11px] font-medium"
                        style={{ color: 'var(--pr-accent-gold)' }}
                      >
                        Inserisci il tuo nome reale (min. 2 caratteri, evita
                        &apos;Alex&apos; o &apos;Allenatore&apos;).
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
                  <span>Crea Stanza Live</span>
                </button>
              </form>

              {/* Option 2: Join Room (Player) */}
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
                      2. Entra in Stanza (Giocatore)
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Inserisci il codice fornito dal Master per collegare la tua
                    squadra in tempo reale.
                  </p>

                  <div>
                    <label
                      htmlFor={joinCodeId}
                      className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                    >
                      Codice Stanza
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
                      placeholder="Es. PIKA-7K9M-2X4Q-8N3V"
                      autoComplete="off"
                      className="pr-input font-mono-num uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal placeholder:text-[var(--pr-text-subtle)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={joinNameId}
                      className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
                    >
                      Il tuo Nome Allenatore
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
                      placeholder="Es. Marco, Giulia..."
                      aria-invalid={isJoinNameInvalid}
                      className="pr-input placeholder:text-[var(--pr-text-subtle)]"
                      style={
                        isJoinNameInvalid
                          ? { borderColor: 'var(--pr-accent-gold)' }
                          : undefined
                      }
                    />
                    {isJoinNameInvalid && (
                      <p
                        className="mt-1 text-[11px] font-medium"
                        style={{ color: 'var(--pr-accent-gold)' }}
                      >
                        Inserisci il tuo nome reale (min. 2 caratteri, evita
                        &apos;Alex&apos; o &apos;Allenatore&apos;).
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
                  <span>Unisciti alla Stanza</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
